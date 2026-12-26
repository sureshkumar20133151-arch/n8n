const { Pool } = require('pg');
const agentMetrics = require('./agentMetrics');

class WholesaleDb {
  constructor() {
    this.pool = null;
    this.initialized = false;
    this.initPromise = null;
  }

  isConfigured() {
    return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
  }

  async ensureReady() {
    if (!this.isConfigured()) return false;
    if (this.initialized && this.pool) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const dbUrl = process.env.DATABASE_URL || '';
        const isLocalProxy = /@(localhost|127\.0\.0\.1)[:/]/i.test(dbUrl);
        this.pool = new Pool({
          connectionString: dbUrl,
          ssl: isLocalProxy ? false : { rejectUnauthorized: false },
          max: 5,
          idleTimeoutMillis: 30000
        });
        this.pool.on('error', (err) => {
          console.warn(`⚠️ [Wholesale DB Pool Error]: ${err.message}`);
        });
        const rawQuery = this.pool.query.bind(this.pool);
        this.pool.query = async (...args) => {
          const sql = String(args[0] || '').trim().toUpperCase();
          if (sql.startsWith('SELECT')) agentMetrics.recordDbOp('wholesale', 'read', 1);
          else if (/^(INSERT|UPDATE|DELETE)/.test(sql)) agentMetrics.recordDbOp('wholesale', 'write', 1);
          return rawQuery(...args);
        };
        await this.createSchema();
        this.initialized = true;
        console.log('🐘 [Neon/Postgres] Annamaliyar Oil Store DB schema ready!');
        return true;
      } catch (err) {
        console.warn(`⚠️ [Neon/Postgres] Wholesale DB init skipped: ${err.message}`);
        this.pool = null;
        this.initialized = false;
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async createSchema() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wholesale_inventory (
        product_id TEXT PRIMARY KEY,
        category TEXT DEFAULT 'Edible Oil',
        brand TEXT DEFAULT 'Gold Winner',
        name TEXT NOT NULL,
        pack_size TEXT DEFAULT '',
        units_per_box INTEGER DEFAULT 1,
        unit_wholesale_rate NUMERIC DEFAULT 0,
        box_wholesale_rate NUMERIC DEFAULT 0,
        unit_mrp NUMERIC DEFAULT 0,
        box_mrp NUMERIC DEFAULT 0,
        stock_boxes INTEGER DEFAULT 0,
        status TEXT DEFAULT 'In Stock',
        moq TEXT DEFAULT '1 Box',
        last_updated TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wholesale_orders (
        order_id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        store_name TEXT,
        contact_person TEXT,
        phone TEXT,
        delivery_area TEXT,
        items JSONB NOT NULL DEFAULT '[]'::jsonb,
        total_estimated_value TEXT,
        dispatch_time TEXT,
        status TEXT
      );

      CREATE TABLE IF NOT EXISTS wholesale_supplier_terms (
        seller_key TEXT PRIMARY KEY,
        seller_name TEXT NOT NULL,
        credit_days INTEGER DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wholesale_purchase_bills (
        purchase_id TEXT PRIMARY KEY,
        recorded_at TIMESTAMPTZ DEFAULT NOW(),
        bill_no TEXT NOT NULL,
        bill_date TEXT DEFAULT '',
        seller_name TEXT NOT NULL,
        seller_gstin TEXT DEFAULT '',
        buyer_name TEXT DEFAULT 'Annamaliyar Oil Store',
        buyer_gstin TEXT DEFAULT '',
        route TEXT DEFAULT '',
        irn TEXT DEFAULT '',
        irn_ack_no TEXT DEFAULT '',
        items JSONB NOT NULL DEFAULT '[]'::jsonb,
        basic_value NUMERIC DEFAULT 0,
        trade_discount NUMERIC DEFAULT 0,
        cgst_total NUMERIC DEFAULT 0,
        sgst_total NUMERIC DEFAULT 0,
        total_tax NUMERIC DEFAULT 0,
        round_off NUMERIC DEFAULT 0,
        invoice_value NUMERIC DEFAULT 0,
        net_payable_amount NUMERIC DEFAULT 0,
        credit_days INTEGER DEFAULT 0,
        due_date TEXT DEFAULT '',
        paid_amount NUMERIC DEFAULT 0,
        balance_amount NUMERIC DEFAULT 0,
        payment_status TEXT DEFAULT 'Unpaid',
        payments JSONB NOT NULL DEFAULT '[]'::jsonb,
        notes TEXT DEFAULT '',
        drive_file_url TEXT DEFAULT '',
        UNIQUE (bill_no, seller_name)
      );
      ALTER TABLE wholesale_purchase_bills ADD COLUMN IF NOT EXISTS drive_file_url TEXT DEFAULT '';

      CREATE TABLE IF NOT EXISTS wholesale_customer_contacts (
        customer_key TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wholesale_customer_credits (
        credit_id TEXT PRIMARY KEY,
        recorded_at TIMESTAMPTZ DEFAULT NOW(),
        customer_name TEXT NOT NULL,
        customer_phone TEXT DEFAULT '',
        bill_date TEXT DEFAULT '',
        items JSONB NOT NULL DEFAULT '[]'::jsonb,
        total_amount NUMERIC DEFAULT 0,
        paid_amount NUMERIC DEFAULT 0,
        balance_amount NUMERIC DEFAULT 0,
        payment_status TEXT DEFAULT 'Unpaid',
        payments JSONB NOT NULL DEFAULT '[]'::jsonb,
        drive_file_url TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        UNIQUE (customer_name, bill_date, total_amount)
      );
    `);
  }

  async getInventory() {
    if (!(await this.ensureReady())) return null;
    const res = await this.pool.query('SELECT * FROM wholesale_inventory ORDER BY product_id ASC');
    return res.rows.map(r => ({
      productId: r.product_id,
      category: r.category,
      brand: r.brand,
      name: r.name,
      packSize: r.pack_size,
      unitsPerBox: Number(r.units_per_box) || 1,
      unitWholesaleRate: Number(r.unit_wholesale_rate) || 0,
      boxWholesaleRate: Number(r.box_wholesale_rate) || 0,
      unitMrp: Number(r.unit_mrp) || 0,
      boxMrp: Number(r.box_mrp) || 0,
      stockBoxes: Number(r.stock_boxes) || 0,
      status: r.status,
      moq: r.moq,
      lastUpdated: r.last_updated ? new Date(r.last_updated).toISOString() : new Date().toISOString()
    }));
  }

  async upsertInventoryItem(item) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(`
      INSERT INTO wholesale_inventory (
        product_id, category, brand, name, pack_size, units_per_box,
        unit_wholesale_rate, box_wholesale_rate, unit_mrp, box_mrp,
        stock_boxes, status, moq, last_updated
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (product_id) DO UPDATE SET
        category = EXCLUDED.category,
        brand = EXCLUDED.brand,
        name = EXCLUDED.name,
        pack_size = EXCLUDED.pack_size,
        units_per_box = EXCLUDED.units_per_box,
        unit_wholesale_rate = EXCLUDED.unit_wholesale_rate,
        box_wholesale_rate = EXCLUDED.box_wholesale_rate,
        unit_mrp = EXCLUDED.unit_mrp,
        box_mrp = EXCLUDED.box_mrp,
        stock_boxes = EXCLUDED.stock_boxes,
        status = EXCLUDED.status,
        moq = EXCLUDED.moq,
        last_updated = EXCLUDED.last_updated;
    `, [
      item.productId,
      item.category || 'Edible Oil',
      item.brand || 'Gold Winner',
      item.name,
      item.packSize || '',
      item.unitsPerBox || 1,
      item.unitWholesaleRate || 0,
      item.boxWholesaleRate || 0,
      item.unitMrp || 0,
      item.boxMrp || 0,
      item.stockBoxes ?? 0,
      item.status || ((item.stockBoxes ?? 0) > 0 ? 'In Stock' : 'Out of Stock'),
      item.moq || '1 Box',
      item.lastUpdated || new Date().toISOString()
    ]);
    return true;
  }

  async deleteInventoryItem(productId) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query('DELETE FROM wholesale_inventory WHERE product_id = $1', [productId]);
    return true;
  }

  async insertOrder(record) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(`
      INSERT INTO wholesale_orders (
        order_id, created_at, store_name, contact_person, phone,
        delivery_area, items, total_estimated_value, dispatch_time, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (order_id) DO NOTHING;
    `, [
      record.orderId,
      record.createdAt || new Date().toISOString(),
      record.storeName || '',
      record.contactPerson || '',
      record.phone || '',
      record.deliveryArea || '',
      JSON.stringify(record.items || []),
      record.totalEstimatedValue || '₹0',
      record.dispatchTime || '',
      record.status || 'Pending Dispatch Confirmation'
    ]);
    return true;
  }

  async upsertSupplierTerm(sellerKey, sellerName, creditDays) {
    if (!(await this.ensureReady()) || !sellerKey) return false;
    await this.pool.query(`
      INSERT INTO wholesale_supplier_terms (seller_key, seller_name, credit_days, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (seller_key) DO UPDATE SET
        seller_name = EXCLUDED.seller_name,
        credit_days = EXCLUDED.credit_days,
        updated_at = NOW();
    `, [sellerKey, sellerName, Number(creditDays) || 0]);
    return true;
  }

  async upsertPurchaseBill(bill) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(`
      INSERT INTO wholesale_purchase_bills (
        purchase_id, recorded_at, bill_no, bill_date, seller_name, seller_gstin,
        buyer_name, buyer_gstin, route, irn, irn_ack_no, items,
        basic_value, trade_discount, cgst_total, sgst_total, total_tax,
        round_off, invoice_value, net_payable_amount, credit_days, due_date,
        paid_amount, balance_amount, payment_status, payments, notes, drive_file_url
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
        $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28
      )
      ON CONFLICT (bill_no, seller_name) DO UPDATE SET
        credit_days = EXCLUDED.credit_days,
        due_date = EXCLUDED.due_date,
        paid_amount = EXCLUDED.paid_amount,
        balance_amount = EXCLUDED.balance_amount,
        payment_status = EXCLUDED.payment_status,
        payments = EXCLUDED.payments,
        notes = EXCLUDED.notes,
        drive_file_url = COALESCE(NULLIF(EXCLUDED.drive_file_url, ''), wholesale_purchase_bills.drive_file_url);
    `, [
      bill.purchaseId,
      bill.recordedAt || new Date().toISOString(),
      bill.billNo || '',
      bill.billDate || '',
      bill.sellerName || '',
      bill.sellerGstin || '',
      bill.buyerName || 'Annamaliyar Oil Store',
      bill.buyerGstin || '',
      bill.route || '',
      bill.irn || '',
      bill.irnAckNo || '',
      JSON.stringify(bill.items || []),
      bill.basicValue || 0,
      bill.tradeDiscount || 0,
      bill.cgstTotal || 0,
      bill.sgstTotal || 0,
      bill.totalTax || 0,
      bill.roundOff || 0,
      bill.invoiceValue || 0,
      bill.netPayableAmount || 0,
      bill.creditDays || 0,
      bill.dueDate || '',
      bill.paidAmount || 0,
      bill.balanceAmount ?? bill.netPayableAmount ?? 0,
      bill.paymentStatus || 'Unpaid',
      JSON.stringify(bill.payments || []),
      bill.notes || '',
      bill.driveFileUrl || ''
    ]);
    return true;
  }

  async getPurchaseBills() {
    if (!(await this.ensureReady())) return null;
    const res = await this.pool.query('SELECT * FROM wholesale_purchase_bills ORDER BY recorded_at DESC');
    return res.rows.map(r => ({
      purchaseId: r.purchase_id,
      recordedAt: r.recorded_at ? new Date(r.recorded_at).toISOString() : '',
      billNo: r.bill_no,
      billDate: r.bill_date,
      sellerName: r.seller_name,
      sellerGstin: r.seller_gstin,
      buyerName: r.buyer_name,
      buyerGstin: r.buyer_gstin,
      route: r.route,
      irn: r.irn,
      irnAckNo: r.irn_ack_no,
      items: r.items || [],
      basicValue: Number(r.basic_value) || 0,
      tradeDiscount: Number(r.trade_discount) || 0,
      cgstTotal: Number(r.cgst_total) || 0,
      sgstTotal: Number(r.sgst_total) || 0,
      totalTax: Number(r.total_tax) || 0,
      roundOff: Number(r.round_off) || 0,
      invoiceValue: Number(r.invoice_value) || 0,
      netPayableAmount: Number(r.net_payable_amount) || 0,
      creditDays: Number(r.credit_days) || 0,
      dueDate: r.due_date || '',
      paidAmount: Number(r.paid_amount) || 0,
      balanceAmount: Number(r.balance_amount) || 0,
      paymentStatus: r.payment_status || 'Unpaid',
      payments: r.payments || [],
      notes: r.notes || '',
      driveFileUrl: r.drive_file_url || ''
    }));
  }

  async upsertCustomerContact(customerKey, customerName, phone) {
    if (!(await this.ensureReady()) || !customerKey) return false;
    await this.pool.query(`
      INSERT INTO wholesale_customer_contacts (customer_key, customer_name, phone, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (customer_key) DO UPDATE SET
        customer_name = EXCLUDED.customer_name,
        phone = COALESCE(NULLIF(EXCLUDED.phone, ''), wholesale_customer_contacts.phone),
        updated_at = NOW();
    `, [customerKey, customerName, phone || '']);
    return true;
  }

  async upsertCustomerCredit(credit) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(`
      INSERT INTO wholesale_customer_credits (
        credit_id, recorded_at, customer_name, customer_phone, bill_date,
        items, total_amount, paid_amount, balance_amount, payment_status,
        payments, drive_file_url, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (customer_name, bill_date, total_amount) DO UPDATE SET
        customer_phone = COALESCE(NULLIF(EXCLUDED.customer_phone, ''), wholesale_customer_credits.customer_phone),
        paid_amount = EXCLUDED.paid_amount,
        balance_amount = EXCLUDED.balance_amount,
        payment_status = EXCLUDED.payment_status,
        payments = EXCLUDED.payments,
        drive_file_url = COALESCE(NULLIF(EXCLUDED.drive_file_url, ''), wholesale_customer_credits.drive_file_url),
        notes = EXCLUDED.notes;
    `, [
      credit.creditId,
      credit.recordedAt || new Date().toISOString(),
      credit.customerName || '',
      credit.customerPhone || '',
      credit.billDate || '',
      JSON.stringify(credit.items || []),
      credit.totalAmount || 0,
      credit.paidAmount || 0,
      credit.balanceAmount ?? credit.totalAmount ?? 0,
      credit.paymentStatus || 'Unpaid',
      JSON.stringify(credit.payments || []),
      credit.driveFileUrl || '',
      credit.notes || ''
    ]);
    return true;
  }

  async getCustomerCredits() {
    if (!(await this.ensureReady())) return null;
    const res = await this.pool.query('SELECT * FROM wholesale_customer_credits ORDER BY recorded_at DESC');
    return res.rows.map(r => ({
      creditId: r.credit_id,
      recordedAt: r.recorded_at ? new Date(r.recorded_at).toISOString() : '',
      customerName: r.customer_name,
      customerPhone: r.customer_phone || '',
      billDate: r.bill_date || '',
      items: r.items || [],
      totalAmount: Number(r.total_amount) || 0,
      paidAmount: Number(r.paid_amount) || 0,
      balanceAmount: Number(r.balance_amount) || 0,
      paymentStatus: r.payment_status || 'Unpaid',
      payments: r.payments || [],
      driveFileUrl: r.drive_file_url || '',
      notes: r.notes || ''
    }));
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.initialized = false;
    }
  }
}

module.exports = new WholesaleDb();
