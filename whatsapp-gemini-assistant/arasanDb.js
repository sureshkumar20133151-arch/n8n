const { Pool } = require('pg');
const agentMetrics = require('./agentMetrics');

class ArasanDb {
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
          console.warn(`⚠️ [Arasan DB Pool Error]: ${err.message}`);
        });
        const rawQuery = this.pool.query.bind(this.pool);
        this.pool.query = async (...args) => {
          const sql = String(args[0] || '').trim().toUpperCase();
          if (sql.startsWith('SELECT')) agentMetrics.recordDbOp('arasan', 'read', 1);
          else if (/^(INSERT|UPDATE|DELETE)/.test(sql)) agentMetrics.recordDbOp('arasan', 'write', 1);
          return rawQuery(...args);
        };
        await this.createSchema();
        this.initialized = true;
        console.log('🐘 [Neon/Postgres] Arasan Electrical & Plumbing DB schema ready!');
        return true;
      } catch (err) {
        console.warn(`⚠️ [Neon/Postgres] Arasan DB init skipped: ${err.message}`);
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
      CREATE TABLE IF NOT EXISTS arasan_sites_master (
        site_name TEXT PRIMARY KEY,
        work_type TEXT DEFAULT 'Sqft_Contract',
        engineer_contractor TEXT DEFAULT '',
        sqft_area NUMERIC DEFAULT 0,
        sqft_rate NUMERIC DEFAULT 0,
        fixed_budget_amount NUMERIC DEFAULT 0,
        material_paid_by TEXT DEFAULT 'Buyer',
        status TEXT DEFAULT 'Active',
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_site_payments (
        id SERIAL PRIMARY KEY,
        payment_date DATE NOT NULL,
        engineer_contractor TEXT NOT NULL,
        site_name TEXT NOT NULL,
        amount_inr NUMERIC NOT NULL DEFAULT 0,
        payment_mode TEXT DEFAULT 'Cash/UPI',
        stage_notes TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_daily_attendance (
        id SERIAL PRIMARY KEY,
        att_date DATE NOT NULL,
        labor_id TEXT DEFAULT '',
        worker_name TEXT NOT NULL,
        site_name TEXT NOT NULL,
        daily_salary NUMERIC DEFAULT 850,
        attendance_status TEXT DEFAULT 'Present',
        advance_inr NUMERIC DEFAULT 0,
        work_type TEXT DEFAULT 'Electrical',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_weekly_salary (
        id SERIAL PRIMARY KEY,
        week_period TEXT NOT NULL,
        labor_id TEXT DEFAULT '',
        worker_name TEXT NOT NULL,
        days_worked NUMERIC DEFAULT 0,
        daily_rate NUMERIC DEFAULT 850,
        gross_salary NUMERIC DEFAULT 0,
        total_advance NUMERIC DEFAULT 0,
        net_salary NUMERIC DEFAULT 0,
        payment_status TEXT DEFAULT 'Pending',
        paid_date TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_general_expenses (
        id SERIAL PRIMARY KEY,
        exp_date DATE NOT NULL,
        category TEXT DEFAULT 'Petrol',
        worker_name TEXT DEFAULT 'Team',
        site_name TEXT DEFAULT 'General',
        amount_inr NUMERIC NOT NULL DEFAULT 0,
        paid_by TEXT DEFAULT 'Self',
        notes TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_site_bills (
        id SERIAL PRIMARY KEY,
        bill_date DATE NOT NULL,
        site_name TEXT NOT NULL,
        worker_name TEXT DEFAULT '',
        paid_out_by TEXT DEFAULT 'Self',
        bill_owed_by TEXT DEFAULT 'Contractor',
        bill_amount NUMERIC NOT NULL DEFAULT 0,
        collection_status TEXT DEFAULT 'Pending Collection',
        received_date TEXT DEFAULT '',
        bill_details TEXT DEFAULT '',
        drive_url TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_tea_expenses (
        id SERIAL PRIMARY KEY,
        exp_date DATE NOT NULL,
        entry_type TEXT NOT NULL,
        category TEXT DEFAULT 'Tea_Snacks',
        time_slot TEXT DEFAULT 'Morning',
        site_name TEXT DEFAULT 'General',
        holder_name TEXT DEFAULT '',
        cash_given_inr NUMERIC DEFAULT 0,
        expense_spent_inr NUMERIC DEFAULT 0,
        notes TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS arasan_tools_log (
        id SERIAL PRIMARY KEY,
        log_date DATE NOT NULL,
        site_name TEXT NOT NULL,
        responsible_person TEXT DEFAULT '',
        tool_name TEXT NOT NULL,
        quantity INTEGER DEFAULT 1,
        status TEXT DEFAULT 'Out at Site',
        return_date TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE arasan_sites_master ADD COLUMN IF NOT EXISTS electrical_contract NUMERIC DEFAULT 0;
      ALTER TABLE arasan_sites_master ADD COLUMN IF NOT EXISTS plumbing_contract NUMERIC DEFAULT 0;
      ALTER TABLE arasan_general_expenses ADD COLUMN IF NOT EXISTS trade TEXT DEFAULT 'Common';
      ALTER TABLE arasan_site_bills ADD COLUMN IF NOT EXISTS trade TEXT DEFAULT 'Common';
      ALTER TABLE arasan_tea_expenses ADD COLUMN IF NOT EXISTS trade TEXT DEFAULT 'Common';
      ALTER TABLE arasan_site_payments ADD COLUMN IF NOT EXISTS trade TEXT DEFAULT 'Common';
    `);
  }

  async upsertSiteMaster({ siteName, workType, engineerName, sqftArea, sqftRate, fixedBudgetAmount, materialPaidBy, status, electricalContract = 0, plumbingContract = 0 }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_sites_master (site_name, work_type, engineer_contractor, sqft_area, sqft_rate, fixed_budget_amount, material_paid_by, status, electrical_contract, plumbing_contract, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       ON CONFLICT (site_name) DO UPDATE SET
         work_type = EXCLUDED.work_type,
         engineer_contractor = EXCLUDED.engineer_contractor,
         sqft_area = EXCLUDED.sqft_area,
         sqft_rate = EXCLUDED.sqft_rate,
         fixed_budget_amount = EXCLUDED.fixed_budget_amount,
         material_paid_by = EXCLUDED.material_paid_by,
         status = EXCLUDED.status,
         electrical_contract = EXCLUDED.electrical_contract,
         plumbing_contract = EXCLUDED.plumbing_contract,
         updated_at = NOW()`,
      [siteName, workType || 'Sqft_Contract', engineerName || '', Number(sqftArea) || 0, Number(sqftRate) || 0, Number(fixedBudgetAmount) || 0, materialPaidBy || 'Buyer', status || 'Active', Number(electricalContract) || 0, Number(plumbingContract) || 0]
    );
    return true;
  }

  async insertSitePayment({ date, engineerName, siteName, amount, paymentMode, stageNotes, trade = 'Common' }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_site_payments (payment_date, engineer_contractor, site_name, amount_inr, payment_mode, stage_notes, trade)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [date, engineerName || 'Contractor', siteName, Number(amount) || 0, paymentMode || 'Cash/UPI', stageNotes || '', trade || 'Common']
    );
    return true;
  }

  async insertGeneralExpense({ date, category, workerName, siteName, amount, paidBy, notes, trade = 'Common' }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_general_expenses (exp_date, category, worker_name, site_name, amount_inr, paid_by, notes, trade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [date, category || 'Petrol', workerName || 'Team', siteName || 'General', Number(amount) || 0, paidBy || 'Self', notes || '', trade || 'Common']
    );
    return true;
  }

  async insertWeeklySalary({ weekPeriod, laborId, name, daysWorked, dailyRate, grossSalary, totalAdvanceDeducted, netPayable, paymentStatus, paidDate }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_weekly_salary (week_period, labor_id, worker_name, days_worked, daily_rate, gross_salary, total_advance, net_salary, payment_status, paid_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [weekPeriod || 'This Week', String(laborId || ''), name || 'Worker', Number(daysWorked) || 0, Number(dailyRate) || 850, Number(grossSalary) || 0, Number(totalAdvanceDeducted) || 0, Number(netPayable) || 0, paymentStatus || 'Pending', paidDate || '']
    );
    return true;
  }

  async markWeeklySalaryPaid(workerName, paidDate) {
    if (!(await this.ensureReady())) return false;
    if (!workerName || workerName.toLowerCase() === 'all') {
      await this.pool.query(
        `UPDATE arasan_weekly_salary SET payment_status = 'Paid', paid_date = $1 WHERE payment_status <> 'Paid'`,
        [paidDate]
      );
    } else {
      await this.pool.query(
        `UPDATE arasan_weekly_salary SET payment_status = 'Paid', paid_date = $1 WHERE LOWER(worker_name) LIKE $2 AND payment_status <> 'Paid'`,
        [paidDate, `%${workerName.toLowerCase()}%`]
      );
    }
    return true;
  }

  async insertAttendance({ date, laborId, name, siteAllocated, dailyRate, attendanceStatus, advanceAmount, workType }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_daily_attendance (att_date, labor_id, worker_name, site_name, daily_salary, attendance_status, advance_inr, work_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [date, String(laborId || ''), name || 'Worker', siteAllocated || 'General Site', Number(dailyRate) || 0, attendanceStatus || 'Present', Number(advanceAmount) || 0, workType || 'General']
    );
    return true;
  }

  async insertSiteBill({ date, siteName, workerName, paidOutBy, billOwedBy, amount, collectionStatus, receivedDate, details, driveLink, trade = 'Common' }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_site_bills (bill_date, site_name, worker_name, paid_out_by, bill_owed_by, bill_amount, collection_status, received_date, bill_details, drive_url, trade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [date, siteName || 'General Site', workerName || 'Worker', paidOutBy || 'Arasan Owner', billOwedBy || 'Contractor', Number(amount) || 0, collectionStatus || 'Pending Collection', receivedDate || '', details || '', driveLink || '', trade || 'Common']
    );
    return true;
  }

  async insertTeaExpense({ date, entryType, category, timeSlot, siteName, holderName, cashGiven, expenseSpent, notes, trade = 'Common' }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_tea_expenses (exp_date, entry_type, category, time_slot, site_name, holder_name, cash_given_inr, expense_spent_inr, notes, trade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [date, entryType || 'Expense_Spent', category || 'Tea_Snacks', timeSlot || 'Morning', siteName || 'General', holderName || '', Number(cashGiven) || 0, Number(expenseSpent) || 0, notes || '', trade || 'Common']
    );
    return true;
  }

  async insertToolLog({ date, siteName, responsiblePerson, toolName, quantity, status, returnDate, notes }) {
    if (!(await this.ensureReady())) return false;
    await this.pool.query(
      `INSERT INTO arasan_tools_log (log_date, site_name, responsible_person, tool_name, quantity, status, return_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [date, siteName || 'General Site', responsiblePerson || '', toolName || 'Tool', Number(quantity) || 1, status || 'Out at Site', returnDate || '', notes || '']
    );
    return true;
  }

  async getGeneralExpenses({ category = null, workerName = null, siteName = null, days = 7 } = {}) {
    if (!(await this.ensureReady())) return null;
    const params = [];
    const clauses = [];
    if (days > 0) {
      params.push(days - 1);
      clauses.push(`exp_date >= ((NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($${params.length} * INTERVAL '1 day'))`);
    }
    if (category) {
      params.push(category.toLowerCase());
      clauses.push(`LOWER(category) = $${params.length}`);
    }
    if (workerName) {
      params.push(`%${workerName.toLowerCase()}%`);
      clauses.push(`LOWER(worker_name) LIKE $${params.length}`);
    }
    if (siteName) {
      params.push(`%${siteName.toLowerCase()}%`);
      clauses.push(`LOWER(site_name) LIKE $${params.length}`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.pool.query(
      `SELECT to_char(exp_date, 'YYYY-MM-DD') AS date, category, worker_name AS "workerName", site_name AS "siteName", amount_inr::float AS amount, paid_by AS "paidBy", notes
       FROM arasan_general_expenses ${where} ORDER BY exp_date DESC, id DESC`,
      params
    );
    const expenses = res.rows || [];
    const totalAmount = expenses.reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
    return { success: true, expenses, totalAmount, source: 'postgres' };
  }
}

module.exports = new ArasanDb();
