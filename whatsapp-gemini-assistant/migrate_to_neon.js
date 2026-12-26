require('dotenv').config();
const fs = require('fs');
const path = require('path');
const wholesaleDb = require('./wholesaleDb');
const wholesaleInventory = require('./wholesaleInventoryService');

async function migrate() {
  if (!wholesaleDb.isConfigured()) {
    console.error('❌ DATABASE_URL is not set in .env! Add your Neon PostgreSQL connection string first.');
    process.exit(1);
  }

  const ready = await wholesaleDb.ensureReady();
  if (!ready) {
    console.error('❌ Could not connect to Neon PostgreSQL. Check your DATABASE_URL.');
    process.exit(1);
  }

  const items = wholesaleInventory.getAll();
  for (const item of items) {
    await wholesaleDb.upsertInventoryItem(item);
  }

  const bills = wholesaleInventory.loadPurchaseBills();
  for (const bill of bills) {
    await wholesaleDb.upsertPurchaseBill(bill);
  }

  const terms = wholesaleInventory.loadSupplierTerms();
  for (const [k, v] of Object.entries(terms)) {
    await wholesaleDb.upsertSupplierTerm(k, v.sellerName || k, v.creditDays || 0);
  }

  const ordersPath = path.resolve(__dirname, 'wholesale_orders.json');
  let orderCount = 0;
  if (fs.existsSync(ordersPath)) {
    try {
      const orders = JSON.parse(fs.readFileSync(ordersPath, 'utf-8'));
      if (Array.isArray(orders)) {
        for (const o of orders) {
          await wholesaleDb.insertOrder(o);
          orderCount++;
        }
      }
    } catch (e) {}
  }

  console.log(`✅ Migration complete! Synced to Neon PostgreSQL:
  • wholesale_inventory: ${items.length} items
  • wholesale_purchase_bills: ${bills.length} bills
  • wholesale_supplier_terms: ${Object.keys(terms).length} suppliers
  • wholesale_orders: ${orderCount} orders`);

  await wholesaleDb.close();
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
