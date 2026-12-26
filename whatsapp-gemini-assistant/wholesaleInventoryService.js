const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const wholesaleDb = require('./wholesaleDb');
const agentMetrics = require('./agentMetrics');

// Paths to CSV file (supports both running from repo root or whatsapp-gemini-assistant dir)
const CSV_PATHS = [
  path.resolve(__dirname, '..', 'project', '05_wholesale_whatsapp_agent', 'annamaliyar_oil_store_inventory.csv'),
  path.resolve(__dirname, 'data', 'annamaliyar_oil_store_inventory.csv'),
  path.resolve(__dirname, 'annamaliyar_oil_store_inventory.csv')
];

const ORDERS_LOG_PATH = path.resolve(__dirname, 'wholesale_orders.json');
const PURCHASE_BILLS_PATH = path.resolve(__dirname, 'wholesale_purchase_bills.json');
const CUSTOMER_CREDITS_PATH = path.resolve(__dirname, 'wholesale_customer_credits.json');
const CUSTOMER_CONTACTS_PATH = path.resolve(__dirname, 'wholesale_customer_contacts.json');
const SUPPLIER_TERMS_PATH = path.resolve(__dirname, 'wholesale_supplier_terms.json');
const SHEET_CONFIG_PATH = path.resolve(__dirname, 'wholesale_sheet_config.json');

const N8N_HOST = process.env.N8N_WEBHOOK_HOST || '34.131.44.146.sslip.io';
const OWNER_PHONE = (process.env.OWNER_PHONE || '919361599097').replace(/\D/g, '');

function extractSheetId(urlOrId = '') {
  const str = String(urlOrId).trim();
  const match = str.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(str)) return str;
  return null;
}

class WholesaleInventoryService {
  constructor() {
    this.inventory = [];
    this.lastLoaded = null;
    this.sheetCsvUrl = process.env.WHOLESALE_SHEET_CSV_URL || 'https://docs.google.com/spreadsheets/d/157UsO4SU9AQaIE3x-O-uiP-H2f95TR29r5P7dHRRkKQ/export?format=csv';
    this.sheetId = process.env.WHOLESALE_SHEET_ID || '157UsO4SU9AQaIE3x-O-uiP-H2f95TR29r5P7dHRRkKQ';
    this.sheetTab = process.env.WHOLESALE_SHEET_TAB || 'Sheet1';
    this.loadSheetConfig();
    this.loadInventory();
    if (wholesaleDb.isConfigured()) {
      this.initNeonSync().catch(() => {});
    } else if (this.sheetCsvUrl) {
      this.syncFromGoogleSheet().catch(() => {});
    }
  }

  /**
   * Initialize Neon Postgres tables, seed from local files if empty, or hydrate local cache from Neon.
   */
  async initNeonSync() {
    if (!(await wholesaleDb.ensureReady())) return { success: false, skipped: true };
    const dbItems = await wholesaleDb.getInventory();
    if (dbItems && dbItems.length > 0) {
      this.inventory = dbItems;
      this.lastLoaded = new Date().toISOString();
      this.saveCsv();
      console.log(`🐘 [Neon Sync] Loaded ${dbItems.length} inventory items from Neon Postgres`);
    } else {
      for (const item of this.getAll()) {
        await wholesaleDb.upsertInventoryItem(item);
      }
      console.log(`🐘 [Neon Sync] Seeded ${this.getAll().length} inventory items to Neon Postgres`);
    }

    const dbBills = await wholesaleDb.getPurchaseBills();
    const localBills = this.loadPurchaseBills();
    if (dbBills && dbBills.length > 0) {
      this.savePurchaseBills(dbBills);
    } else if (localBills.length > 0) {
      for (const b of localBills) {
        await wholesaleDb.upsertPurchaseBill(b);
      }
      console.log(`🐘 [Neon Sync] Seeded ${localBills.length} purchase bills to Neon Postgres`);
    }

    const terms = this.loadSupplierTerms();
    for (const [k, v] of Object.entries(terms)) {
      await wholesaleDb.upsertSupplierTerm(k, v.sellerName || k, v.creditDays || 0);
    }

    const dbCredits = await wholesaleDb.getCustomerCredits();
    const localCredits = this.loadCustomerCredits();
    if (dbCredits && dbCredits.length > 0) {
      this.saveCustomerCredits(dbCredits);
    } else if (localCredits.length > 0) {
      for (const c of localCredits) {
        await wholesaleDb.upsertCustomerCredit(c);
      }
      console.log(`🐘 [Neon Sync] Seeded ${localCredits.length} customer credit bills to Cloud SQL`);
    }
    return { success: true };
  }

  loadSheetConfig() {
    try {
      if (fs.existsSync(SHEET_CONFIG_PATH)) {
        const cfg = JSON.parse(fs.readFileSync(SHEET_CONFIG_PATH, 'utf-8'));
        if (cfg.sheetId) this.sheetId = cfg.sheetId;
        if (cfg.sheetTab) this.sheetTab = cfg.sheetTab;
        if (cfg.sheetCsvUrl) this.sheetCsvUrl = cfg.sheetCsvUrl;
      }
    } catch (e) {
      console.warn(`[Wholesale Inventory] Could not load sheet config: ${e.message}`);
    }
  }

  setSheetConfig(urlOrId, tabName = 'Sheet1') {
    const parsedId = extractSheetId(urlOrId);
    if (!parsedId) {
      return { success: false, message: 'Invalid Google Sheet URL or ID' };
    }
    this.sheetId = parsedId;
    this.sheetTab = tabName || this.sheetTab || 'Sheet1';
    this.sheetCsvUrl = `https://docs.google.com/spreadsheets/d/${parsedId}/export?format=csv`;
    try {
      fs.writeFileSync(SHEET_CONFIG_PATH, JSON.stringify({
        sheetId: this.sheetId,
        sheetTab: this.sheetTab,
        sheetCsvUrl: this.sheetCsvUrl,
        updatedAt: new Date().toISOString()
      }, null, 2), 'utf-8');
    } catch (e) {
      console.warn(`[Wholesale Inventory] Failed to save sheet config: ${e.message}`);
    }
    return { success: true, sheetId: this.sheetId, sheetTab: this.sheetTab, sheetCsvUrl: this.sheetCsvUrl };
  }

  getResolvedCsvPath() {
    for (const p of CSV_PATHS) {
      if (fs.existsSync(p)) return p;
    }
    return CSV_PATHS[0];
  }

  parseCsv(content) {
    const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) return [];

    const headers = lines[0].split(',').map(h => h.trim());
    const items = [];
    const isSimple3Col = headers.some(h => h.toLowerCase() === 'products') && headers.some(h => h.toLowerCase() === 'price');

    for (let i = 1; i < lines.length; i++) {
      // Split on comma while preserving simple values
      const cols = lines[i].split(',').map(c => c.trim());
      if (cols.length < 2) continue;

      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] !== undefined ? cols[idx] : '';
      });

      if (isSimple3Col) {
        const prodName = row.Products || row.products || '';
        if (!prodName) continue;
        const catName = row.Category || row.category || 'Edible Oil';
        const priceNum = parseInt((row.Price || row.price || '').replace(/\D/g, ''), 10) || 0;
        const stockNum = parseInt((row.Stock || row.stock || '0').replace(/\D/g, ''), 10) || 0;
        items.push({
          productId: `OIL-${i}`,
          category: catName,
          brand: prodName.toLowerCase().includes('gold winner') ? 'Gold Winner' : (prodName.toLowerCase().includes('nalan') ? 'Nalan' : 'Annamaliyar / Local'),
          name: prodName,
          packSize: '',
          unitsPerBox: 1,
          unitWholesaleRate: priceNum,
          boxWholesaleRate: priceNum,
          unitMrp: 0,
          boxMrp: 0,
          stockBoxes: stockNum,
          status: stockNum > 0 ? 'In Stock' : 'Out of Stock',
          moq: '1 Unit / 1 Box',
          lastUpdated: new Date().toISOString()
        });
        continue;
      }

      if (cols.length < headers.length) continue;

      // Parse and normalize numeric rates
      const unitRateNum = parseInt((row.Unit_Wholesale_Rate || '').replace(/\D/g, ''), 10) || 0;
      const boxRateNum = parseInt((row.Box_Wholesale_Rate || '').replace(/\D/g, ''), 10) || 0;
      const unitMrpNum = parseInt((row.Unit_MRP || '').replace(/\D/g, ''), 10) || 0;
      const boxMrpNum = parseInt((row.Box_MRP || '').replace(/\D/g, ''), 10) || 0;
      const unitsPerBox = parseInt((row.Units_Per_Box || '').replace(/\D/g, ''), 10) || 1;
      const stockBoxes = parseInt((row.Stock_Boxes || '').replace(/\D/g, ''), 10) || 0;

      items.push({
        productId: row.Product_ID,
        category: row.Category || 'Edible Oil',
        brand: row.Brand || 'Gold Winner',
        name: row.Product_Name || 'Gold Winner Refined Sunflower Oil',
        packSize: row.Pack_Size,
        unitsPerBox: unitsPerBox,
        unitWholesaleRate: unitRateNum,
        boxWholesaleRate: boxRateNum,
        unitMrp: unitMrpNum,
        boxMrp: boxMrpNum,
        stockBoxes: stockBoxes,
        status: row.Stock_Status || (stockBoxes > 0 ? 'In Stock' : 'Out of Stock'),
        moq: row.MOQ || '1 Box',
        lastUpdated: row.Last_Updated || new Date().toISOString()
      });
    }

    return items;
  }

  loadInventory() {
    try {
      const csvPath = this.getResolvedCsvPath();
      if (fs.existsSync(csvPath)) {
        const raw = fs.readFileSync(csvPath, 'utf-8');
        this.inventory = this.parseCsv(raw);
        this.lastLoaded = new Date().toISOString();
        console.log(`📦 [Wholesale Inventory] Loaded ${this.inventory.length} items from ${csvPath}`);
        return this.inventory;
      }
    } catch (err) {
      console.error(`[Wholesale Inventory Error]: Failed to load CSV: ${err.message}`);
    }

    // Fallback embedded data if file reading fails
    this.inventory = [
      {
        productId: 'OIL-GW-1000',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '1 Litre Pouch',
        unitsPerBox: 10,
        unitWholesaleRate: 142,
        boxWholesaleRate: 1420,
        unitMrp: 165,
        boxMrp: 1650,
        stockBoxes: 150,
        status: 'In Stock',
        moq: '1 Box'
      },
      {
        productId: 'OIL-GW-500',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '500ml (1/2 Litre) Pouch',
        unitsPerBox: 10,
        unitWholesaleRate: 74,
        boxWholesaleRate: 740,
        unitMrp: 88,
        boxMrp: 880,
        stockBoxes: 85,
        status: 'In Stock',
        moq: '1 Box'
      },
      {
        productId: 'OIL-GW-200',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '200ml Pouch',
        unitsPerBox: 48,
        unitWholesaleRate: 32,
        boxWholesaleRate: 1536,
        unitMrp: 39,
        boxMrp: 1872,
        stockBoxes: 60,
        status: 'In Stock',
        moq: '1 Box'
      },
      {
        productId: 'OIL-GW-100',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '100ml Pouch',
        unitsPerBox: 96,
        unitWholesaleRate: 17,
        boxWholesaleRate: 1632,
        unitMrp: 22,
        boxMrp: 2112,
        stockBoxes: 45,
        status: 'In Stock',
        moq: '1 Box'
      },
      {
        productId: 'OIL-GW-5000',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '5 Litre Can',
        unitsPerBox: 4,
        unitWholesaleRate: 740,
        boxWholesaleRate: 2960,
        unitMrp: 850,
        boxMrp: 3400,
        stockBoxes: 30,
        status: 'In Stock',
        moq: '1 Can'
      },
      {
        productId: 'OIL-GW-15LTR',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '15 Litre Commercial Tin',
        unitsPerBox: 1,
        unitWholesaleRate: 2180,
        boxWholesaleRate: 2180,
        unitMrp: 2450,
        boxMrp: 2450,
        stockBoxes: 25,
        status: 'In Stock',
        moq: '1 Tin'
      },
      {
        productId: 'OIL-GW-15KG',
        brand: 'Gold Winner',
        name: 'Gold Winner Refined Sunflower Oil',
        packSize: '15 Kilogram (Kg) Bulk Tin',
        unitsPerBox: 1,
        unitWholesaleRate: 2420,
        boxWholesaleRate: 2420,
        unitMrp: 2690,
        boxMrp: 2690,
        stockBoxes: 20,
        status: 'In Stock',
        moq: '1 Tin'
      }
    ];
    return this.inventory;
  }

  /**
   * Sync directly from live Google Sheets CSV publish link
   */
  async syncFromGoogleSheet(url = this.sheetCsvUrl) {
    if (!url) return { success: false, message: 'No Google Sheet CSV URL configured' };

    return new Promise((resolve) => {
      const client = url.startsWith('https') ? https : http;
      client.get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return resolve(this.syncFromGoogleSheet(res.headers.location));
        }
        if (res.statusCode !== 200) {
          return resolve({ success: false, status: res.statusCode, message: `HTTP ${res.statusCode}` });
        }
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = this.parseCsv(data);
            if (parsed.length > 0) {
              this.inventory = parsed;
              this.lastLoaded = new Date().toISOString();
              const csvPath = this.getResolvedCsvPath();
              fs.writeFileSync(csvPath, data, 'utf-8');
              console.log(`🔄 [Google Sheet Sync] Successfully updated ${parsed.length} inventory records!`);
              resolve({ success: true, count: parsed.length, timestamp: this.lastLoaded });
            } else {
              resolve({ success: false, message: 'Empty sheet or invalid CSV structure' });
            }
          } catch (e) {
            resolve({ success: false, error: e.message });
          }
        });
      }).on('error', (e) => {
        resolve({ success: false, error: e.message });
      });
    });
  }

  getAll() {
    if (!this.inventory || this.inventory.length === 0) {
      this.loadInventory();
    }
    return this.inventory;
  }

  query(searchTerm = '') {
    const list = this.getAll();
    const q = (searchTerm || '').toLowerCase().trim();
    if (!q) return list;

    return list.filter(item => {
      const text = `${item.productId} ${item.name} ${item.packSize} ${item.brand} ${item.unitsPerBox}`.toLowerCase();
      if (q.includes('15') && q.includes('kg') && item.packSize.toLowerCase().includes('kg')) return true;
      if (q.includes('15') && (q.includes('ltr') || q.includes('litre') || q.includes('liter')) && item.packSize.toLowerCase().includes('litre')) return true;
      if ((q.includes('1/2') || q.includes('half') || q.includes('500')) && item.packSize.includes('500ml')) return true;
      if ((q.includes('1 l') || q.includes('1l') || q.includes('1 litre') || q.includes('1000')) && item.packSize.includes('1 Litre')) return true;
      if (q.includes('200') && item.packSize.includes('200ml')) return true;
      if (q.includes('100') && !q.includes('1000') && item.packSize.includes('100ml')) return true;
      if (q.includes('5l') || q.includes('5 litre') || q.includes('can')) {
        if (item.packSize.includes('5 Litre')) return true;
      }
      return text.includes(q);
    });
  }

  formatCatalogForPrompt() {
    const items = this.getAll();
    return items.map((it, idx) => {
      const isOutOfStock = it.stockBoxes <= 0 || String(it.status).toLowerCase().includes('out');
      if (isOutOfStock) {
        return `${idx + 1}. ${it.name} - ${it.packSize} [OUT OF STOCK]:
   • Status: OUT OF STOCK (Stock: 0) — DO NOT quote as available for sale.
   • Last Sold Reference Price: ₹${it.unitWholesaleRate} / unit | ₹${it.boxWholesaleRate} per Box (mention ONLY if customer asks for last price)`;
      }
      return `${idx + 1}. ${it.name}${it.packSize && !it.name.toLowerCase().includes(it.packSize.toLowerCase()) ? ` - ${it.packSize}` : ''} [Category: ${it.category || 'Edible Oil'}]:
   • Units per Box: ${it.unitsPerBox} ${it.unitsPerBox === 1 ? 'Tin/Can' : 'Pouches'}
   • Retail / Single Unit Rate: ₹${it.unitWholesaleRate} / unit | Box Rate: ₹${it.boxWholesaleRate} per Box
   • MRP: ₹${it.unitMrp} / unit | ₹${it.boxMrp} per Box
   • Stock Available: ${it.stockBoxes} ${it.unitsPerBox === 1 ? 'Tins/Cans' : 'Boxes'} (In Stock — Retail 1-2 pouches & Wholesale both available)`;
    }).join('\n\n');
  }

  saveCsv() {
    try {
      const csvPath = this.getResolvedCsvPath();
      const headers = 'Product_ID,Category,Brand,Product_Name,Pack_Size,Units_Per_Box,Unit_Wholesale_Rate,Box_Wholesale_Rate,Unit_MRP,Box_MRP,Stock_Boxes,Stock_Status,MOQ,Last_Updated';
      const rows = this.getAll().map(it => [
        it.productId,
        it.category || 'Edible Oil',
        it.brand || 'Local Brand',
        (it.name || '').replace(/,/g, ' '),
        (it.packSize || '').replace(/,/g, ' '),
        it.unitsPerBox || 1,
        `₹${it.unitWholesaleRate || 0}`,
        `₹${it.boxWholesaleRate || 0}`,
        `₹${it.unitMrp || 0}`,
        `₹${it.boxMrp || 0}`,
        it.stockBoxes ?? 0,
        (it.stockBoxes <= 0 ? 'Out of Stock' : (it.status || 'In Stock')),
        (it.moq || '1 Pouch / 1 Box').replace(/,/g, ' '),
        it.lastUpdated || new Date().toISOString()
      ].join(','));
      fs.writeFileSync(csvPath, [headers, ...rows].join('\n'), 'utf-8');
      return true;
    } catch (err) {
      console.error(`[Wholesale Inventory] Failed to save CSV: ${err.message}`);
      return false;
    }
  }

  async pushInventoryToGoogleSheet() {
    if (!this.sheetId) {
      return { success: false, skipped: true, message: 'No Google Sheet ID configured yet' };
    }
    try {
      const googleDrive = require('./googleDriveService');
      if (!googleDrive || !googleDrive.isConfigured()) {
        return { success: false, message: 'Google service account not configured' };
      }
      const token = await googleDrive.getAccessToken();
      const headers = ['Products', 'Category', 'Price', 'Stock'];
      const rows = this.getAll().map(it => {
        const displayPrice = (it.unitWholesaleRate && it.unitWholesaleRate > 0)
          ? it.unitWholesaleRate
          : (it.boxWholesaleRate || 0);
        return [
          it.packSize && !it.name.toLowerCase().includes(it.packSize.toLowerCase())
            ? `${it.name} (${it.packSize})`
            : it.name,
          it.category || 'Edible Oil',
          displayPrice,
          it.stockBoxes ?? 0
        ];
      });
      // Pad empty rows to clear any previously removed / stale rows in Sheet1
      const emptyPad = Array.from({ length: Math.max(0, 50 - rows.length) }, () => ['', '', '', '']);
      const values = [headers, ...rows, ...emptyPad];

      const payload = JSON.stringify({ range: `${this.sheetTab}!A1:D${values.length}`, majorDimension: 'ROWS', values });

      return await new Promise((resolve) => {
        const req = https.request({
          hostname: 'sheets.googleapis.com',
          path: `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${this.sheetTab}!A1:D${values.length}`)}?valueInputOption=USER_ENTERED`,
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          },
          timeout: 10000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              console.log(`✅ [Wholesale Google Sheet] Synced ${this.inventory.length} products to Sheet ${this.sheetId}`);
              resolve({ success: true, count: this.inventory.length, sheetId: this.sheetId });
            } else {
              console.warn(`⚠️ [Wholesale Google Sheet] Sync HTTP ${res.statusCode}: ${body}`);
              resolve({ success: false, status: res.statusCode, message: body });
            }
          });
        });
        req.on('error', (err) => resolve({ success: false, message: err.message }));
        req.write(payload);
        req.end();
      });
    } catch (err) {
      return { success: false, message: err.message };
    }
  }

  async upsertProduct(data = {}) {
    const list = this.getAll();
    const nameLower = (data.productName || '').toLowerCase().trim();
    const packLower = (data.packSize || '').toLowerCase().trim();

    let existing = list.find(it =>
      it.name.toLowerCase() === nameLower && it.packSize.toLowerCase() === packLower
    );

    const unitsPerBox = Number.isFinite(Number(data.unitsPerBox)) && Number(data.unitsPerBox) > 0
      ? Number(data.unitsPerBox)
      : (existing ? existing.unitsPerBox : (packLower.includes('tin') || packLower.includes('can') ? 1 : 10));

    const unitRate = Number.isFinite(Number(data.unitWholesaleRate))
      ? Number(data.unitWholesaleRate)
      : (existing ? existing.unitWholesaleRate : 0);

    const boxRate = Number.isFinite(Number(data.boxWholesaleRate))
      ? Number(data.boxWholesaleRate)
      : (unitRate > 0 ? unitRate * unitsPerBox : (existing ? existing.boxWholesaleRate : 0));

    const stockBoxes = data.stockBoxes !== undefined && data.stockBoxes !== null
      ? Math.max(0, parseInt(data.stockBoxes, 10) || 0)
      : (existing ? existing.stockBoxes : 20);

    const nowStr = new Date().toISOString();

    if (existing) {
      if (data.brand) existing.brand = data.brand;
      if (data.category) existing.category = data.category;
      existing.unitsPerBox = unitsPerBox;
      if (unitRate > 0) existing.unitWholesaleRate = unitRate;
      if (boxRate > 0) existing.boxWholesaleRate = boxRate;
      if (Number.isFinite(Number(data.unitMrp))) existing.unitMrp = Number(data.unitMrp);
      if (Number.isFinite(Number(data.boxMrp))) existing.boxMrp = Number(data.boxMrp);
      existing.stockBoxes = stockBoxes;
      existing.status = stockBoxes <= 0 ? 'Out of Stock' : 'In Stock';
      if (data.moq) existing.moq = data.moq;
      existing.lastUpdated = nowStr;
    } else {
      const slug = `${(data.brand || 'OIL').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase()}-${Date.now().toString().slice(-4)}`;
      existing = {
        productId: `OIL-${slug}`,
        category: data.category || 'Edible Oil',
        brand: data.brand || 'Local / Own Brand',
        name: data.productName || 'Edible Oil',
        packSize: data.packSize || '1 Litre Pouch',
        unitsPerBox,
        unitWholesaleRate: unitRate,
        boxWholesaleRate: boxRate,
        unitMrp: Number(data.unitMrp) || (unitRate > 0 ? Math.round(unitRate * 1.15) : 0),
        boxMrp: Number(data.boxMrp) || (boxRate > 0 ? Math.round(boxRate * 1.15) : 0),
        stockBoxes,
        status: stockBoxes <= 0 ? 'Out of Stock' : 'In Stock',
        moq: data.moq || '1 Pouch / 1 Box',
        lastUpdated: nowStr
      };
      list.push(existing);
    }

    this.saveCsv();
    await wholesaleDb.upsertInventoryItem(existing).catch(() => {});
    const sheetSync = await this.pushInventoryToGoogleSheet();
    return { success: true, item: existing, sheetSync };
  }

  async updateStockOrPrice(productQuery = '', updates = {}) {
    const matches = this.query(productQuery);
    if (!matches || matches.length === 0) {
      return { success: false, message: `No matching product found for "${productQuery}"` };
    }
    const target = matches[0];
    if (Number.isFinite(Number(updates.unitWholesaleRate)) && Number(updates.unitWholesaleRate) > 0) {
      target.unitWholesaleRate = Number(updates.unitWholesaleRate);
      if (!updates.boxWholesaleRate) {
        target.boxWholesaleRate = target.unitWholesaleRate * (target.unitsPerBox || 1);
      }
    }
    if (Number.isFinite(Number(updates.boxWholesaleRate)) && Number(updates.boxWholesaleRate) > 0) {
      target.boxWholesaleRate = Number(updates.boxWholesaleRate);
    }
    if (updates.markOutOfStock === true || updates.stockBoxes === 0) {
      target.stockBoxes = 0;
      target.status = 'Out of Stock';
    } else if (updates.stockBoxes !== undefined && updates.stockBoxes !== null) {
      const s = Math.max(0, parseInt(updates.stockBoxes, 10) || 0);
      target.stockBoxes = s;
      target.status = s <= 0 ? 'Out of Stock' : 'In Stock';
    }
    target.lastUpdated = new Date().toISOString();

    this.saveCsv();
    await wholesaleDb.upsertInventoryItem(target).catch(() => {});
    const sheetSync = await this.pushInventoryToGoogleSheet();
    return { success: true, item: target, sheetSync };
  }

  async removeProduct(productQuery = '') {
    const matches = this.query(productQuery);
    if (!matches || matches.length === 0) {
      return { success: false, message: `No matching product found for "${productQuery}"` };
    }
    const target = matches[0];
    this.inventory = this.getAll().filter(it => it.productId !== target.productId);
    this.saveCsv();
    await wholesaleDb.deleteInventoryItem(target.productId).catch(() => {});
    const sheetSync = await this.pushInventoryToGoogleSheet();
    return { success: true, removedItem: target, remainingCount: this.inventory.length, sheetSync };
  }

  logOrder(orderData) {
    try {
      const orderId = `AOS-${Date.now().toString().slice(-6)}`;
      const cleanPhone = (orderData.contactPhone || orderData.phone || '').replace(/\D/g, '');
      
      const record = {
        orderId,
        createdAt: new Date().toISOString(),
        storeName: orderData.storeName || 'Grocery Store',
        contactPerson: orderData.contactPerson || 'Store Owner',
        phone: cleanPhone,
        deliveryArea: orderData.deliveryArea || 'Madurai Market Area',
        items: orderData.items || [],
        totalEstimatedValue: orderData.totalEstimatedValue || '₹0',
        dispatchTime: '2:00 PM Daily Lorry Loading (Mattuthavani)',
        status: 'Pending Dispatch Confirmation'
      };

      // Save locally
      let orders = [];
      if (fs.existsSync(ORDERS_LOG_PATH)) {
        try {
          orders = JSON.parse(fs.readFileSync(ORDERS_LOG_PATH, 'utf-8'));
        } catch (e) {}
      }
      orders.unshift(record);
      fs.writeFileSync(ORDERS_LOG_PATH, JSON.stringify(orders.slice(0, 100), null, 2), 'utf-8');
      console.log(`📦 [Wholesale Order Saved]: ${orderId} from ${record.storeName} (${record.deliveryArea})`);

      wholesaleDb.insertOrder(record).catch(() => {});
      // Dispatch to n8n webhook
      this.dispatchOrderToN8n(record);

      return {
        success: true,
        orderId,
        record
      };
    } catch (err) {
      console.error(`[Wholesale Order Log Error]: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  /**
   * Match a purchase bill line item description to an existing inventory item.
   */
  matchInventoryItemForBill(description = '') {
    const d = String(description).toLowerCase();
    const list = this.getAll();
    if (d.includes('1lit') || d.includes('1 lit') || d.includes('1ltr') || d.includes('1000ml')) {
      return list.find(it => it.packSize.toLowerCase().includes('1 litre')) || null;
    }
    if (d.includes('500ml') || d.includes('500 ml')) {
      return list.find(it => it.packSize.toLowerCase().includes('500ml')) || null;
    }
    if (d.includes('200 ml') || d.includes('200ml')) {
      return list.find(it => it.packSize.toLowerCase().includes('200ml')) || null;
    }
    if (d.includes('100 ml') || d.includes('100ml')) {
      return list.find(it => it.packSize.toLowerCase().includes('100ml')) || null;
    }
    if (d.includes('5lit') || d.includes('5 lit') || d.includes('5ltr') || d.includes('5 l')) {
      return list.find(it => it.packSize.toLowerCase().includes('5 litre')) || null;
    }
    if (d.includes('15') && d.includes('kg')) {
      return list.find(it => it.packSize.toLowerCase().includes('15 kilogram')) || null;
    }
    if (d.includes('15') && (d.includes('lit') || d.includes('ltr'))) {
      return list.find(it => it.packSize.toLowerCase().includes('15 litre')) || null;
    }
    return null;
  }

  async sheetsApiRequest(method, apiPath, bodyObj = null) {
    const googleDrive = require('./googleDriveService');
    if (!googleDrive || !googleDrive.isConfigured()) {
      return { success: false, message: 'Google service account not configured' };
    }
    const token = await googleDrive.getAccessToken();
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    return await new Promise((resolve) => {
      const headers = { Authorization: `Bearer ${token}` };
      if (payload) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }
      const req = https.request({
        hostname: 'sheets.googleapis.com',
        path: apiPath,
        method,
        headers,
        timeout: 10000
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(data); } catch (e) {}
          resolve({
            success: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            data: parsed,
            raw: data
          });
        });
      });
      req.on('error', err => resolve({ success: false, message: err.message }));
      if (payload) req.write(payload);
      req.end();
    });
  }

  async pushPurchaseBillToGoogleSheet(billRecord) {
    if (!this.sheetId) {
      return { success: false, skipped: true, message: 'No Google Sheet ID configured' };
    }
    const tabName = 'Purchase_Bills';
    const meta = await this.sheetsApiRequest('GET', `/v4/spreadsheets/${this.sheetId}?fields=sheets.properties.title`);
    if (!meta.success) {
      return { success: false, message: meta.raw || meta.message || 'Failed to inspect spreadsheet' };
    }
    const existingTabs = (meta.data?.sheets || []).map(s => s.properties?.title);
    if (!existingTabs.includes(tabName)) {
      const createRes = await this.sheetsApiRequest('POST', `/v4/spreadsheets/${this.sheetId}:batchUpdate`, {
        requests: [{ addSheet: { properties: { title: tabName } } }]
      });
      if (!createRes.success) {
        return { success: false, message: createRes.raw || 'Failed to create Purchase_Bills tab' };
      }
      const headers = [[
        'Recorded_At', 'Bill_No', 'Bill_Date', 'Seller_Name', 'Seller_GSTIN',
        'Buyer_Name', 'Item_Description', 'HSN', 'Qty_Boxes', 'Rate_Ex_GST',
        'Taxable_Value', 'CGST', 'SGST', 'Line_Total', 'Bill_Net_Payable', 'Drive_Bill_Link'
      ]];
      await this.sheetsApiRequest(
        'PUT',
        `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A1:P1`)}?valueInputOption=USER_ENTERED`,
        { range: `${tabName}!A1:P1`, majorDimension: 'ROWS', values: headers }
      );
    }

    const rows = (billRecord.items || []).map(it => [
      billRecord.recordedAt,
      billRecord.billNo || '',
      billRecord.billDate || '',
      billRecord.sellerName || '',
      billRecord.sellerGstin || '',
      billRecord.buyerName || '',
      it.description || '',
      it.hsn || '',
      it.qtyBoxes ?? 0,
      it.rate ?? 0,
      it.taxableValue ?? 0,
      it.cgstAmt ?? 0,
      it.sgstAmt ?? 0,
      it.lineTotal ?? 0,
      billRecord.netPayableAmount ?? 0,
      billRecord.driveFileUrl || ''
    ]);

    if (rows.length === 0) {
      rows.push([
        billRecord.recordedAt,
        billRecord.billNo || '',
        billRecord.billDate || '',
        billRecord.sellerName || '',
        billRecord.sellerGstin || '',
        billRecord.buyerName || '',
        'Summary Only',
        '',
        0,
        0,
        billRecord.basicValue ?? 0,
        billRecord.cgstTotal ?? 0,
        billRecord.sgstTotal ?? 0,
        billRecord.invoiceValue ?? 0,
        billRecord.netPayableAmount ?? 0,
        billRecord.driveFileUrl || ''
      ]);
    }

    const appendRes = await this.sheetsApiRequest(
      'POST',
      `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A:P`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { majorDimension: 'ROWS', values: rows }
    );
    return {
      success: appendRes.success,
      tabName,
      rowsAppended: rows.length,
      message: appendRes.success ? `Appended ${rows.length} rows to ${tabName}` : (appendRes.raw || appendRes.message)
    };
  }

  loadPurchaseBills() {
    if (!fs.existsSync(PURCHASE_BILLS_PATH)) return [];
    try {
      const data = JSON.parse(fs.readFileSync(PURCHASE_BILLS_PATH, 'utf-8'));
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  savePurchaseBills(bills) {
    fs.writeFileSync(PURCHASE_BILLS_PATH, JSON.stringify(bills.slice(0, 200), null, 2), 'utf-8');
  }

  loadSupplierTerms() {
    if (!fs.existsSync(SUPPLIER_TERMS_PATH)) return {};
    try {
      return JSON.parse(fs.readFileSync(SUPPLIER_TERMS_PATH, 'utf-8')) || {};
    } catch (e) {
      return {};
    }
  }

  saveSupplierTerms(terms) {
    fs.writeFileSync(SUPPLIER_TERMS_PATH, JSON.stringify(terms, null, 2), 'utf-8');
  }

  computeDueDate(billDateStr = '', creditDays = 0) {
    const days = parseInt(creditDays, 10) || 0;
    if (days <= 0) return '';
    let base = new Date();
    const dmy = String(billDateStr).trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      base = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    } else if (/^\d{4}-\d{2}-\d{2}/.test(String(billDateStr).trim())) {
      base = new Date(billDateStr);
    }
    if (Number.isNaN(base.getTime())) base = new Date();
    base.setDate(base.getDate() + days);
    return base.toISOString().slice(0, 10);
  }

  /**
   * Record a supplier purchase bill, increment matching inventory stock, and sync to Google Sheets.
   */
  async recordPurchaseBill(billData = {}) {
    const bills = this.loadPurchaseBills();

    const billNo = String(billData.billNo || '').trim();
    const sellerName = String(billData.sellerName || '').trim();
    const duplicate = billNo && bills.find(b =>
      String(b.billNo || '').trim() === billNo &&
      String(b.sellerName || '').trim().toLowerCase() === sellerName.toLowerCase()
    );
    if (duplicate && !billData.force) {
      return {
        success: false,
        duplicate: true,
        message: `Purchase Bill #${billNo} from "${sellerName}" is already recorded.`,
        existingBill: duplicate
      };
    }

    const terms = this.loadSupplierTerms();
    const sellerKey = sellerName.toLowerCase();
    const creditDays = Number.isFinite(Number(billData.creditDays)) && Number(billData.creditDays) > 0
      ? Number(billData.creditDays)
      : (terms[sellerKey]?.creditDays || 0);
    if (Number.isFinite(Number(billData.creditDays)) && Number(billData.creditDays) > 0 && sellerKey) {
      terms[sellerKey] = { sellerName, creditDays, updatedAt: new Date().toISOString() };
      this.saveSupplierTerms(terms);
      await wholesaleDb.upsertSupplierTerm(sellerKey, sellerName, creditDays).catch(() => {});
    }

    const netPayable = Number(billData.netPayableAmount) || 0;
    const paidAmount = Math.max(0, Number(billData.paidAmount) || 0);
    const balanceAmount = Math.max(0, Number((netPayable - paidAmount).toFixed(2)));
    const dueDate = billData.dueDate || (creditDays > 0 ? this.computeDueDate(billData.billDate, creditDays) : '');
    const paymentStatus = balanceAmount <= 0
      ? 'Paid'
      : (paidAmount > 0 ? 'Partial' : (billData.paymentStatus || 'Unpaid'));

    const record = {
      purchaseId: `PUR-${Date.now().toString().slice(-6)}`,
      recordedAt: new Date().toISOString(),
      billNo,
      billDate: billData.billDate || '',
      sellerName,
      sellerGstin: billData.sellerGstin || '',
      buyerName: billData.buyerName || 'Annamaliyar Oil Store',
      buyerGstin: billData.buyerGstin || '',
      route: billData.route || '',
      irn: billData.irn || '',
      irnAckNo: billData.irnAckNo || '',
      items: Array.isArray(billData.items) ? billData.items : [],
      basicValue: Number(billData.basicValue) || 0,
      tradeDiscount: Number(billData.tradeDiscount) || 0,
      cgstTotal: Number(billData.cgstTotal) || 0,
      sgstTotal: Number(billData.sgstTotal) || 0,
      totalTax: Number(billData.totalTax) || 0,
      roundOff: Number(billData.roundOff) || 0,
      invoiceValue: Number(billData.invoiceValue) || 0,
      netPayableAmount: netPayable,
      creditDays,
      dueDate,
      paidAmount,
      balanceAmount,
      paymentStatus,
      payments: paidAmount > 0 ? [{ date: new Date().toISOString(), amount: paidAmount, note: billData.paymentNote || 'Initial payment' }] : [],
      notes: billData.notes || '',
      driveFileUrl: billData.driveFileUrl || ''
    };

    if (!record.driveFileUrl && (billData.imageBuffer || billData.imagePath)) {
      const uploadRes = await this.uploadPurchaseBillToDrive(record, billData.imageBuffer, billData.imagePath);
      if (uploadRes && uploadRes.success && uploadRes.fileUrl) {
        record.driveFileUrl = uploadRes.fileUrl;
      }
    }

    const stockUpdates = [];
    const unmatchedItems = [];
    if (billData.updateStock !== false) {
      for (const item of record.items) {
        const qty = parseInt(item.qtyBoxes, 10) || 0;
        if (qty <= 0) continue;
        const match = this.matchInventoryItemForBill(item.description);
        if (match) {
          const prevStock = match.stockBoxes || 0;
          match.stockBoxes = prevStock + qty;
          match.status = match.stockBoxes > 0 ? 'In Stock' : 'Out of Stock';
          match.lastUpdated = record.recordedAt;
          stockUpdates.push({
            productId: match.productId,
            name: `${match.name} (${match.packSize})`,
            addedBoxes: qty,
            prevStock,
            newStock: match.stockBoxes
          });
        } else {
          unmatchedItems.push({
            description: item.description,
            qtyBoxes: qty,
            lineTotal: item.lineTotal
          });
        }
      }
      if (stockUpdates.length > 0) {
        this.saveCsv();
        for (const u of stockUpdates) {
          const updatedItem = this.getAll().find(it => it.productId === u.productId);
          if (updatedItem) await wholesaleDb.upsertInventoryItem(updatedItem).catch(() => {});
        }
      }
    }

    bills.unshift(record);
    this.savePurchaseBills(bills);
    await wholesaleDb.upsertPurchaseBill(record).catch(() => {});
    console.log(`🧾 [Wholesale Purchase Bill Saved]: #${record.billNo} from ${record.sellerName} (₹${record.netPayableAmount})`);

    const inventorySheetSync = stockUpdates.length > 0 ? await this.pushInventoryToGoogleSheet() : { skipped: true };
    const purchaseSheetSync = await this.pushPurchaseBillToGoogleSheet(record);

    return {
      success: true,
      purchaseId: record.purchaseId,
      record,
      stockUpdates,
      unmatchedItems,
      inventorySheetSync,
      purchaseSheetSync
    };
  }

  matchesSellerQuery(sellerName = '', sellerQuery = '') {
    const q = String(sellerQuery || '').toLowerCase().trim();
    if (!q) return true;
    const s = String(sellerName || '').toLowerCase();
    if (s.includes(q)) return true;
    const norm = str => str.toLowerCase()
      .replace(/bh/g, 'b').replace(/gh/g, 'g').replace(/kh/g, 'k').replace(/ph/g, 'f').replace(/sh/g, 's')
      .replace(/th/g, 't').replace(/dh/g, 'd').replace(/d/g, 't')
      .replace(/[^a-z0-9]/g, '');
    const ns = norm(s);
    const nq = norm(q);
    if (nq && ns.includes(nq)) return true;
    const words = q.split(/\s+/).filter(w => w.length >= 3);
    return words.some(w => s.includes(w) || ns.includes(norm(w)));
  }

  matchesProductQuery(description = '', productQuery = '') {
    const pq = String(productQuery || '').toLowerCase().trim();
    if (!pq) return true;
    const desc = String(description || '').toLowerCase();
    if (desc.includes(pq)) return true;
    if ((pq.includes('1 l') || pq.includes('1l') || pq.includes('1000') || pq.includes('1 lit') || pq.includes('1 lytr')) && (desc.includes('1lit') || desc.includes('1 lit'))) return true;
    if ((pq.includes('500') || pq.includes('half')) && desc.includes('500ml')) return true;
    if (pq.includes('200') && desc.includes('200')) return true;
    if ((pq.includes('5 l') || pq.includes('5l') || pq.includes('5 lit') || pq.includes('can')) && desc.includes('5lit')) return true;
    if (pq.includes('20') && desc.includes('20')) return true;
    if (pq.includes('10') && !pq.includes('100') && desc.includes('10')) return true;
    const words = pq.split(/\s+/).filter(w => w.length >= 3);
    return words.some(w => desc.includes(w));
  }

  parseBillDate(billDateStr = '') {
    const s = String(billDateStr || '').trim();
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    const dmMon = s.match(/^(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{2,4})$/);
    if (dmMon) {
      const yr = dmMon[3].length === 2 ? `20${dmMon[3]}` : dmMon[3];
      const d = new Date(`${dmMon[1]} ${dmMon[2]} ${yr}`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  /**
   * Look up last purchase price(s) from recorded purchase bills (Admin Group Only).
   */
  getLastPurchasePrice(productQuery = '', sellerQuery = '') {
    agentMetrics.recordDbOp('wholesale', 'get', 1);
    const bills = this.loadPurchaseBills();
    const matches = [];

    for (const bill of bills) {
      if (sellerQuery && !this.matchesSellerQuery(bill.sellerName, sellerQuery)) continue;
      for (const it of (bill.items || [])) {
        if (productQuery && !this.matchesProductQuery(it.description, productQuery)) continue;
        const qty = Number(it.qtyBoxes) || 1;
        const incGstPerBox = it.lineTotal ? Number((Number(it.lineTotal) / qty).toFixed(2)) : Number(it.rate) || 0;
        matches.push({
          billNo: bill.billNo,
          billDate: bill.billDate,
          sellerName: bill.sellerName,
          description: it.description,
          qtyBoxes: qty,
          rateExGst: Number(it.rate) || 0,
          incGstPerBox,
          lineTotal: Number(it.lineTotal) || 0,
          billNetPayable: Number(bill.netPayableAmount) || 0,
          paymentStatus: bill.paymentStatus || 'Unpaid',
          balanceAmount: bill.balanceAmount ?? bill.netPayableAmount ?? 0
        });
      }
    }
    return matches.slice(0, 10);
  }

  /**
   * List/search purchase bills (unpaid by default, or all if includePaid=true) by supplier, product, qty, or daysBack.
   */
  getPendingPurchaseBills(filterOrSeller = '') {
    agentMetrics.recordDbOp('wholesale', 'get', 1);
    const opts = (typeof filterOrSeller === 'string')
      ? { sellerQuery: filterOrSeller }
      : (filterOrSeller || {});
    const bills = this.loadPurchaseBills();
    const now = new Date();
    const daysBack = parseInt(opts.daysBack, 10) || 0;
    const minBoxes = parseInt(opts.qtyBoxes, 10) || 0;

    return bills
      .filter(b => {
        const bal = b.balanceAmount !== undefined ? Number(b.balanceAmount) : Number(b.netPayableAmount || 0);
        const isPending = bal > 0 && String(b.paymentStatus || '').toLowerCase() !== 'paid';
        if (!opts.includePaid && !isPending) return false;
        if (opts.sellerQuery) {
          const sellerMatch = this.matchesSellerQuery(b.sellerName, opts.sellerQuery);
          const itemBrandMatch = (b.items || []).some(it => this.matchesProductQuery(it.description, opts.sellerQuery));
          if (!sellerMatch && !itemBrandMatch) return false;
        }
        if (opts.productQuery) {
          const hasProd = (b.items || []).some(it =>
            this.matchesProductQuery(it.description, opts.productQuery) &&
            (!minBoxes || Number(it.qtyBoxes) === minBoxes)
          );
          if (!hasProd) return false;
        }
        if (daysBack > 0) {
          const bd = this.parseBillDate(b.billDate) || new Date(b.recordedAt);
          if (bd && !Number.isNaN(bd.getTime())) {
            const diffDays = (now - bd) / (1000 * 60 * 60 * 24);
            if (diffDays > daysBack) return false;
          }
        }
        return true;
      })
      .map(b => ({
        purchaseId: b.purchaseId,
        billNo: b.billNo,
        billDate: b.billDate,
        sellerName: b.sellerName,
        netPayableAmount: b.netPayableAmount,
        paidAmount: b.paidAmount || 0,
        balanceAmount: b.balanceAmount !== undefined ? b.balanceAmount : b.netPayableAmount,
        creditDays: b.creditDays || 0,
        dueDate: b.dueDate || 'Not set',
        paymentStatus: b.paymentStatus || 'Unpaid',
        itemsSummary: (b.items || []).map(it => `${it.description} (${it.qtyBoxes} box, ₹${it.lineTotal})`),
        payments: b.payments || []
      }));
  }

  /**
   * Record a full/partial payment, set company credit days, or defer a bill to next visit.
   */
  async recordPurchaseBillPayment({ billNo = '', sellerName = '', productQuery = '', amountPaid = 0, paymentNote = '', deferToNextTime = false, newDueDate = '', creditDays = 0 } = {}) {
    const bills = this.loadPurchaseBills();
    const bNo = String(billNo || '').trim();

    const target = bills.find(b => {
      const bal = b.balanceAmount === undefined ? Number(b.netPayableAmount || 0) : Number(b.balanceAmount);
      if (bNo && String(b.billNo || '').trim() === bNo) {
        return !sellerName || this.matchesSellerQuery(b.sellerName, sellerName);
      }
      if (!bNo && bal > 0) {
        const sellerOk = !sellerName || this.matchesSellerQuery(b.sellerName, sellerName);
        const prodOk = !productQuery || (b.items || []).some(it => this.matchesProductQuery(it.description, productQuery));
        return sellerOk && prodOk && (sellerName || productQuery);
      }
      return false;
    });

    if (!target) {
      return { success: false, message: `No matching purchase bill found for Bill #${billNo || 'any'} (${sellerName || 'any supplier'}).` };
    }

    const terms = this.loadSupplierTerms();
    const sellerKey = String(target.sellerName || '').toLowerCase();
    if (Number(creditDays) > 0) {
      target.creditDays = Number(creditDays);
      target.dueDate = this.computeDueDate(target.billDate, target.creditDays);
      if (sellerKey) {
        terms[sellerKey] = { sellerName: target.sellerName, creditDays: target.creditDays, updatedAt: new Date().toISOString() };
        this.saveSupplierTerms(terms);
        await wholesaleDb.upsertSupplierTerm(sellerKey, target.sellerName, target.creditDays).catch(() => {});
      }
    }
    if (newDueDate) {
      target.dueDate = newDueDate;
    }

    const payAmt = Math.max(0, Number(amountPaid) || 0);
    target.paidAmount = Number(((Number(target.paidAmount) || 0) + payAmt).toFixed(2));
    target.balanceAmount = Math.max(0, Number((Number(target.netPayableAmount || 0) - target.paidAmount).toFixed(2)));
    if (!Array.isArray(target.payments)) target.payments = [];

    if (payAmt > 0) {
      target.payments.push({
        date: new Date().toISOString(),
        amount: payAmt,
        note: paymentNote || (target.balanceAmount <= 0 ? 'Full settlement' : 'Partial payment')
      });
    }

    if (target.balanceAmount <= 0) {
      target.paymentStatus = 'Paid';
    } else if (deferToNextTime) {
      target.paymentStatus = target.paidAmount > 0 ? 'Partial (Deferred)' : 'Deferred / Next Visit';
      if (paymentNote) target.notes = `${target.notes ? target.notes + ' | ' : ''}Deferred: ${paymentNote}`;
    } else if (target.paidAmount > 0) {
      target.paymentStatus = 'Partial';
    } else {
      target.paymentStatus = target.paymentStatus || 'Unpaid';
    }

    this.savePurchaseBills(bills);
    await wholesaleDb.upsertPurchaseBill(target).catch(() => {});
    const sheetSync = await this.pushPurchasePaymentToGoogleSheet(target, payAmt, paymentNote);

    return {
      success: true,
      bill: target,
      sheetSync
    };
  }

  async pushPurchasePaymentToGoogleSheet(bill, amountPaid = 0, note = '') {
    if (!this.sheetId) return { success: false, skipped: true };
    const tabName = 'Purchase_Payments';
    const meta = await this.sheetsApiRequest('GET', `/v4/spreadsheets/${this.sheetId}?fields=sheets.properties.title`);
    if (!meta.success) return { success: false, message: meta.raw || 'Failed to inspect spreadsheet' };
    const existingTabs = (meta.data?.sheets || []).map(s => s.properties?.title);
    if (!existingTabs.includes(tabName)) {
      const createRes = await this.sheetsApiRequest('POST', `/v4/spreadsheets/${this.sheetId}:batchUpdate`, {
        requests: [{ addSheet: { properties: { title: tabName } } }]
      });
      if (!createRes.success) return { success: false, message: createRes.raw || 'Failed to create Purchase_Payments tab' };
      const headers = [['Updated_At', 'Bill_No', 'Seller_Name', 'Bill_Total', 'Paid_Now', 'Total_Paid', 'Balance', 'Status', 'Due_Date', 'Note']];
      await this.sheetsApiRequest(
        'PUT',
        `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A1:J1`)}?valueInputOption=USER_ENTERED`,
        { range: `${tabName}!A1:J1`, majorDimension: 'ROWS', values: headers }
      );
    }
    const row = [[
      new Date().toISOString(),
      bill.billNo || '',
      bill.sellerName || '',
      bill.netPayableAmount ?? 0,
      amountPaid,
      bill.paidAmount ?? 0,
      bill.balanceAmount ?? 0,
      bill.paymentStatus || 'Unpaid',
      bill.dueDate || '',
      note || ''
    ]];
    const appendRes = await this.sheetsApiRequest(
      'POST',
      `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A:J`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { majorDimension: 'ROWS', values: row }
    );
    return { success: appendRes.success, tabName };
  }

  /**
   * Upload a purchase bill image/PDF to Suresh's Google Drive via GoogleDriveService Apps Script.
   */
  async uploadPurchaseBillToDrive(billRecord, imageBuffer = null, imagePath = null) {
    try {
      const buf = imageBuffer || (imagePath && fs.existsSync(imagePath) ? fs.readFileSync(imagePath) : null);
      if (!buf) return { success: false, message: 'No image buffer or path provided' };
      const safeSeller = String(billRecord.sellerName || 'Supplier').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Supplier';
      const safeBill = String(billRecord.billNo || billRecord.purchaseId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
      const fileName = `Bill_${safeBill}_${billRecord.billDate || 'photo'}.jpg`;

      const scriptUrl = process.env.WHOLESALE_BILLS_APPS_SCRIPT_URL;
      if (!scriptUrl) {
        const googleDrive = require('./googleDriveService');
        return await googleDrive.uploadSitePhotoViaAppsScript('Annamaliyar_Oil_Store_Bills', safeSeller, fileName, buf);
      }

      const payload = JSON.stringify({
        folderName: 'Annamaliyar_Oil_Store_Bills',
        subFolder: safeSeller,
        fileName,
        mimeType: 'image/jpeg',
        fileBase64: buf.toString('base64')
      });

      return await new Promise((resolve) => {
        const parsed = new URL(scriptUrl);
        const req = https.request({
          hostname: parsed.hostname,
          path: parsed.pathname + parsed.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          },
          timeout: 15000
        }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            https.get(res.headers.location, (rRes) => {
              let b = '';
              rRes.on('data', d => b += d);
              rRes.on('end', () => { try { resolve(JSON.parse(b)); } catch { resolve({ success: false, raw: b }); } });
            }).on('error', e => resolve({ success: false, error: e.message }));
            return;
          }
          let b = '';
          res.on('data', d => b += d);
          res.on('end', () => { try { resolve(JSON.parse(b)); } catch { resolve({ success: false, raw: b }); } });
        });
        req.on('error', e => resolve({ success: false, error: e.message }));
        req.write(payload);
        req.end();
      });
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  dispatchOrderToN8n(orderRecord) {
    try {
      const postData = JSON.stringify(orderRecord);
      const options = {
        hostname: N8N_HOST,
        port: 443,
        path: '/webhook/annamaliyar-order',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 8000
      };

      const req = https.request(options, (res) => {
        console.log(`📡 [n8n Wholesale Webhook] Order dispatched! HTTP ${res.statusCode}`);
      });
      req.on('error', (e) => {
        console.warn(`⚠️ [n8n Webhook Notice] ${e.message} (Order saved locally in wholesale_orders.json)`);
      });
      req.write(postData);
      req.end();
    } catch (err) {
      console.warn(`[Wholesale Dispatch Error]: ${err.message}`);
    }
  }

  /**
   * Download a purchase bill image from Google Drive as a Buffer using its driveFileUrl.
   */
  async downloadBillImageFromDrive(driveFileUrl = '') {
    try {
      const m = String(driveFileUrl || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || String(driveFileUrl || '').match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (!m || !m[1]) return null;
      const fileId = m[1];
      const googleDrive = require('./googleDriveService');
      const token = await googleDrive.getAccessToken();

      const fetchUrl = (url, headers = {}) => new Promise((resolve, reject) => {
        https.get(url, { headers, timeout: 15000 }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            return resolve(fetchUrl(res.headers.location, {}));
          }
          if (res.statusCode !== 200) {
            return reject(new Error(`Drive download HTTP ${res.statusCode}`));
          }
          const chunks = [];
          res.on('data', c => chunks.push(c));
          res.on('end', () => resolve(Buffer.concat(chunks)));
        }).on('error', reject);
      });

      return await fetchUrl(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        Authorization: `Bearer ${token}`
      });
    } catch (err) {
      console.warn(`[Drive Bill Download Error]: ${err.message}`);
      return null;
    }
  }

  /**
   * Fetch Google Drive file metadata (name, size in bytes/KB, webViewLink) for a bill.
   */
  async getDriveFileInfo(driveFileUrl = '') {
    try {
      const m = String(driveFileUrl || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || String(driveFileUrl || '').match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (!m || !m[1]) return null;
      const fileId = m[1];
      const googleDrive = require('./googleDriveService');
      const token = await googleDrive.getAccessToken();
      return await new Promise((resolve) => {
        https.get(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,size,mimeType,webViewLink`, {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 10000
        }, (res) => {
          let b = '';
          res.on('data', c => b += c);
          res.on('end', () => {
            try {
              const info = JSON.parse(b);
              const bytes = Number(info.size) || 0;
              resolve({
                fileId: info.id,
                fileName: info.name,
                sizeBytes: bytes,
                sizeKB: Number((bytes / 1024).toFixed(1)),
                sizeMB: Number((bytes / (1024 * 1024)).toFixed(2)),
                mimeType: info.mimeType,
                webViewLink: info.webViewLink || driveFileUrl
              });
            } catch {
              resolve(null);
            }
          });
        }).on('error', () => resolve(null));
      });
    } catch {
      return null;
    }
  }

  // =========================================================================
  // CUSTOMER CREDIT (UDHAAR / VARAVU-PATRU) LEDGER + DRIVE + WHATSAPP RECEIPT
  // =========================================================================

  loadCustomerCredits() {
    if (!fs.existsSync(CUSTOMER_CREDITS_PATH)) return [];
    try {
      const d = JSON.parse(fs.readFileSync(CUSTOMER_CREDITS_PATH, 'utf-8'));
      return Array.isArray(d) ? d : [];
    } catch {
      return [];
    }
  }

  saveCustomerCredits(list) {
    fs.writeFileSync(CUSTOMER_CREDITS_PATH, JSON.stringify(list.slice(0, 500), null, 2), 'utf-8');
  }

  loadCustomerContacts() {
    if (!fs.existsSync(CUSTOMER_CONTACTS_PATH)) return {};
    try {
      return JSON.parse(fs.readFileSync(CUSTOMER_CONTACTS_PATH, 'utf-8')) || {};
    } catch {
      return {};
    }
  }

  saveCustomerContacts(map) {
    fs.writeFileSync(CUSTOMER_CONTACTS_PATH, JSON.stringify(map, null, 2), 'utf-8');
  }

  normalizePhone(raw = '') {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  async saveCustomerContact(customerName = '', phone = '') {
    const cleanName = String(customerName || '').trim();
    const normPhone = this.normalizePhone(phone);
    if (!cleanName || !normPhone) return { success: false, message: 'Customer name and phone are required' };
    const contacts = this.loadCustomerContacts();
    const key = cleanName.toLowerCase();
    contacts[key] = { customerName: cleanName, phone: normPhone, updatedAt: new Date().toISOString() };
    this.saveCustomerContacts(contacts);
    await wholesaleDb.upsertCustomerContact(key, cleanName, normPhone).catch(() => {});

    // Also backfill phone on any existing credit bills for this customer
    const credits = this.loadCustomerCredits();
    let updatedCount = 0;
    for (const c of credits) {
      if (this.matchesSellerQuery(c.customerName, cleanName) && !c.customerPhone) {
        c.customerPhone = normPhone;
        await wholesaleDb.upsertCustomerCredit(c).catch(() => {});
        updatedCount++;
      }
    }
    if (updatedCount > 0) this.saveCustomerCredits(credits);
    return { success: true, customerName: cleanName, phone: normPhone, updatedBills: updatedCount };
  }

  resolveCustomerPhone(customerName = '') {
    const contacts = this.loadCustomerContacts();
    for (const v of Object.values(contacts)) {
      if (this.matchesSellerQuery(v.customerName, customerName) && v.phone) return v.phone;
    }
    const credits = this.loadCustomerCredits();
    const found = credits.find(c => this.matchesSellerQuery(c.customerName, customerName) && c.customerPhone);
    return found ? found.customerPhone : '';
  }

  findCustomerNameByPhone(rawPhone = '') {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const last10 = digits.slice(-10);

    const contacts = this.loadCustomerContacts();
    for (const v of Object.values(contacts)) {
      const p = String(v.phone || '').replace(/\D/g, '');
      if (p && p.slice(-10) === last10) return v.customerName;
    }
    const credits = this.loadCustomerCredits();
    const found = credits.find(c => String(c.customerPhone || '').replace(/\D/g, '').slice(-10) === last10);
    return found ? found.customerName : null;
  }

  getCustomerCreditSummaryByPhone(rawPhone = '', { billDate = '', includePaid = true } = {}) {
    agentMetrics.recordDbOp('wholesale', 'get', 1);
    const customerName = this.findCustomerNameByPhone(rawPhone);
    if (!customerName) return null;

    const allBills = this.getCustomerCreditBills(customerName, includePaid);
    const totalBalance = allBills.reduce((s, b) => s + Number(b.balanceAmount ?? b.totalAmount ?? 0), 0);

    // Find latest payment across all bills
    let lastPayment = null;
    for (const b of allBills) {
      for (const p of (b.payments || [])) {
        if (!lastPayment || new Date(p.date) > new Date(lastPayment.date)) {
          lastPayment = { ...p, billDate: b.billDate, creditId: b.creditId };
        }
      }
    }

    const normDate = d => String(d || '').replace(/[-.]/g, '/').replace(/\b0(\d)\//g, '$1/').trim();
    const filteredBills = billDate
      ? allBills.filter(b => normDate(b.billDate) === normDate(billDate) || String(b.billDate || '').includes(billDate.trim()))
      : allBills;

    return {
      customerName,
      totalBalance,
      totalBillsCount: allBills.length,
      lastPayment,
      bills: filteredBills
    };
  }

  async uploadCustomerCreditToDrive(creditRecord, imageBuffer = null, imagePath = null) {
    try {
      const buf = imageBuffer || (imagePath && fs.existsSync(imagePath) ? fs.readFileSync(imagePath) : null);
      if (!buf) return { success: false, message: 'No image buffer or path provided' };
      const safeCust = String(creditRecord.customerName || 'Customer').replace(/[^a-zA-Z0-9 _\u0B80-\u0BFF-]/g, '').trim() || 'Customer';
      const safeDate = String(creditRecord.billDate || 'credit').replace(/[^a-zA-Z0-9_-]/g, '-');
      const fileName = `Credit_${safeCust}_${safeDate}_Rs${Math.round(creditRecord.totalAmount || 0)}.jpg`;
      const googleDrive = require('./googleDriveService');
      return await googleDrive.uploadSitePhotoViaAppsScript('Annamaliyar_Oil_Store_Customer_Credits', safeCust, fileName, buf);
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  async pushCustomerCreditToGoogleSheet(credit) {
    if (!this.sheetId) return { success: false, skipped: true };
    const tabName = 'Customer_Credits';
    const meta = await this.sheetsApiRequest('GET', `/v4/spreadsheets/${this.sheetId}?fields=sheets.properties.title`);
    if (!meta.success) return { success: false, message: meta.raw || 'Failed to inspect spreadsheet' };
    const existingTabs = (meta.data?.sheets || []).map(s => s.properties?.title);
    if (!existingTabs.includes(tabName)) {
      const createRes = await this.sheetsApiRequest('POST', `/v4/spreadsheets/${this.sheetId}:batchUpdate`, {
        requests: [{ addSheet: { properties: { title: tabName } } }]
      });
      if (!createRes.success) return { success: false, message: createRes.raw || 'Failed to create Customer_Credits tab' };
      const headers = [['Recorded_At', 'Credit_ID', 'Customer_Name', 'Phone', 'Bill_Date', 'Items', 'Total_Amount', 'Paid_Amount', 'Balance_Amount', 'Status', 'Drive_Bill_Link', 'Notes']];
      await this.sheetsApiRequest(
        'PUT',
        `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A1:L1`)}?valueInputOption=USER_ENTERED`,
        { range: `${tabName}!A1:L1`, majorDimension: 'ROWS', values: headers }
      );
    }
    const itemsText = (credit.items || []).map(it => `${it.description}${it.qty ? ` (${it.qty})` : ''}: ₹${it.amount || 0}`).join(' | ');
    const row = [[
      credit.recordedAt || new Date().toISOString(),
      credit.creditId || '',
      credit.customerName || '',
      credit.customerPhone || '',
      credit.billDate || '',
      itemsText,
      credit.totalAmount ?? 0,
      credit.paidAmount ?? 0,
      credit.balanceAmount ?? 0,
      credit.paymentStatus || 'Unpaid',
      credit.driveFileUrl || '',
      credit.notes || ''
    ]];
    const appendRes = await this.sheetsApiRequest(
      'POST',
      `/v4/spreadsheets/${this.sheetId}/values/${encodeURIComponent(`${tabName}!A:L`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { majorDimension: 'ROWS', values: row }
    );
    return { success: appendRes.success, tabName };
  }

  async recordCustomerCreditBill(data = {}) {
    const credits = this.loadCustomerCredits();
    const customerName = String(data.customerName || '').trim();
    const billDate = String(data.billDate || '').trim();
    const totalAmount = Number(data.totalAmount) || 0;

    if (!customerName || totalAmount <= 0) {
      return { success: false, message: 'customerName and positive totalAmount are required.' };
    }

    const dup = credits.find(c =>
      this.matchesSellerQuery(c.customerName, customerName) &&
      String(c.billDate || '').trim() === billDate &&
      Number(c.totalAmount) === totalAmount
    );
    if (dup && !data.force) {
      return { success: false, duplicate: true, message: `Credit bill for ${customerName} (${billDate}, ₹${totalAmount}) already recorded.`, existing: dup };
    }

    const phone = this.normalizePhone(data.customerPhone) || this.resolveCustomerPhone(customerName);
    if (phone) {
      await this.saveCustomerContact(customerName, phone);
    }

    const paidAmount = Math.max(0, Number(data.paidAmount) || 0);
    const balanceAmount = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));
    const record = {
      creditId: `CRD-${Date.now().toString().slice(-6)}`,
      recordedAt: new Date().toISOString(),
      customerName,
      customerPhone: phone,
      billDate,
      items: Array.isArray(data.items) ? data.items : [],
      totalAmount,
      paidAmount,
      balanceAmount,
      paymentStatus: balanceAmount <= 0 ? 'Paid' : (paidAmount > 0 ? 'Partial' : 'Unpaid'),
      payments: paidAmount > 0 ? [{ date: new Date().toISOString(), amount: paidAmount, note: data.paymentNote || 'Initial payment' }] : [],
      driveFileUrl: data.driveFileUrl || '',
      notes: data.notes || ''
    };

    if (!record.driveFileUrl && (data.imageBuffer || data.imagePath)) {
      const up = await this.uploadCustomerCreditToDrive(record, data.imageBuffer, data.imagePath);
      if (up && up.success && up.fileUrl) {
        record.driveFileUrl = up.fileUrl;
      }
    }

    credits.unshift(record);
    this.saveCustomerCredits(credits);
    await wholesaleDb.upsertCustomerCredit(record).catch(() => {});
    const sheetSync = await this.pushCustomerCreditToGoogleSheet(record);
    console.log(`📒 [Customer Credit Saved]: ${record.creditId} ${record.customerName} (${record.billDate}) ₹${record.totalAmount}`);

    return { success: true, creditId: record.creditId, record, sheetSync };
  }

  getCustomerCreditBills(customerQuery = '', includePaid = false) {
    agentMetrics.recordDbOp('wholesale', 'get', 1);
    const credits = this.loadCustomerCredits();
    return credits.filter(c => {
      const bal = c.balanceAmount !== undefined ? Number(c.balanceAmount) : Number(c.totalAmount || 0);
      if (!includePaid && bal <= 0) return false;
      if (customerQuery && !this.matchesSellerQuery(c.customerName, customerQuery)) return false;
      return true;
    });
  }

  async recordCustomerCreditPayment({ customerName = '', creditId = '', billDate = '', amountPaid = 0, paymentNote = '', customerPhone = '' } = {}) {
    const credits = this.loadCustomerCredits();
    if (customerPhone) {
      await this.saveCustomerContact(customerName, customerPhone);
    }

    let matching = credits.filter(c => {
      const bal = Number(c.balanceAmount ?? c.totalAmount ?? 0);
      if (bal <= 0) return false;
      if (creditId && c.creditId === creditId) return true;
      if (creditId) return false;
      const nameOk = !customerName || this.matchesSellerQuery(c.customerName, customerName);
      const dateOk = !billDate || String(c.billDate || '').trim() === String(billDate).trim();
      return nameOk && dateOk;
    });

    if (matching.length === 0 && billDate && !creditId) {
      matching = credits.filter(c => {
        const bal = Number(c.balanceAmount ?? c.totalAmount ?? 0);
        return bal > 0 && (!customerName || this.matchesSellerQuery(c.customerName, customerName));
      });
    }

    if (matching.length === 0) {
      return { success: false, message: `No pending credit bills found for "${customerName || creditId}".` };
    }

    // Allocate payment oldest-first (FIFO)
    matching.sort((a, b) => new Date(a.recordedAt || 0) - new Date(b.recordedAt || 0));
    let remainingToApply = Math.max(0, Number(amountPaid) || 0);
    if (remainingToApply <= 0) {
      return { success: false, message: 'amountPaid must be greater than 0.' };
    }

    const updatedBills = [];
    for (const bill of matching) {
      if (remainingToApply <= 0) break;
      const curBal = Number(bill.balanceAmount ?? bill.totalAmount ?? 0);
      const apply = Math.min(curBal, remainingToApply);
      bill.paidAmount = Number(((Number(bill.paidAmount) || 0) + apply).toFixed(2));
      bill.balanceAmount = Math.max(0, Number((Number(bill.totalAmount) - bill.paidAmount).toFixed(2)));
      bill.paymentStatus = bill.balanceAmount <= 0 ? 'Paid' : 'Partial';
      if (!Array.isArray(bill.payments)) bill.payments = [];
      bill.payments.push({ date: new Date().toISOString(), amount: apply, note: paymentNote || 'Varavu / Customer payment' });
      remainingToApply = Number((remainingToApply - apply).toFixed(2));
      await wholesaleDb.upsertCustomerCredit(bill).catch(() => {});
      await this.pushCustomerCreditToGoogleSheet(bill).catch(() => {});
      updatedBills.push({ creditId: bill.creditId, billDate: bill.billDate, applied: apply, balance: bill.balanceAmount, status: bill.paymentStatus });
    }

    this.saveCustomerCredits(credits);
    const resolvedName = matching[0].customerName;
    const phone = this.normalizePhone(customerPhone) || this.resolveCustomerPhone(resolvedName);
    const remainingTotalBalance = this.getCustomerCreditBills(resolvedName, false)
      .reduce((sum, b) => sum + Number(b.balanceAmount || 0), 0);

    const receiptText = `வணக்கம் *${resolvedName}* அண்ணா! 🙏\n\n*அண்ணாமலையார் ஆயில் ஸ்டோர்* (மாட்டுத்தாவணி, மதுரை)\n✅ வரவு (Payment Received): *₹${Number(amountPaid).toLocaleString('en-IN')}*\n📅 தேதி: ${new Date().toLocaleDateString('en-IN')}\n💰 மீதி பாக்கி (Remaining Balance): *₹${remainingTotalBalance.toLocaleString('en-IN')}*\n\nநன்றி அண்ணா! 🙏`;

    return {
      success: true,
      customerName: resolvedName,
      customerPhone: phone,
      amountApplied: Number((Number(amountPaid) - remainingToApply).toFixed(2)),
      excessAmount: remainingToApply,
      remainingTotalBalance,
      updatedBills,
      receiptText
    };
  }
}

const wholesaleInventoryService = new WholesaleInventoryService();
module.exports = wholesaleInventoryService;
