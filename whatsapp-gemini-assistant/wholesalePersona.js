const wholesaleInventory = require('./wholesaleInventoryService');
const adminRules = require('./adminRulesManager');

const queuedWholesaleImages = new Map(); // chatId -> [{ buffer, caption }]

function queueWholesaleImage(chatId, item) {
  if (!chatId || !item) return;
  const list = queuedWholesaleImages.get(chatId) || [];
  list.push(item);
  queuedWholesaleImages.set(chatId, list);
}

function getQueuedWholesaleImages(chatId) {
  if (!chatId) return [];
  const list = queuedWholesaleImages.get(chatId) || [];
  queuedWholesaleImages.delete(chatId);
  return list;
}

const queuedWholesaleCustomerMessages = new Map(); // adminChatId -> [{ phone, text }]

function queueWholesaleCustomerMessage(chatId, item) {
  if (!chatId || !item || !item.phone || !item.text) return;
  const list = queuedWholesaleCustomerMessages.get(chatId) || [];
  list.push(item);
  queuedWholesaleCustomerMessages.set(chatId, list);
}

function getQueuedWholesaleCustomerMessages(chatId) {
  if (!chatId) return [];
  const list = queuedWholesaleCustomerMessages.get(chatId) || [];
  queuedWholesaleCustomerMessages.delete(chatId);
  return list;
}

const BOOK_ORDER_DECL = {
  name: 'bookWholesaleOrder',
  description: 'Call this tool when a retail or wholesale customer confirms an order for oil pouches, cans, boxes, or tins. Both retail (even 1-2 pouches) and wholesale (boxes/tins) orders are accepted. Collect customer/store name, area in Madurai (or pickup), and item breakdown.',
  parameters: {
    type: 'OBJECT',
    properties: {
      storeName: { type: 'STRING', description: 'Name of the retail customer or grocery store' },
      contactPerson: { type: 'STRING', description: 'Name of the person ordering' },
      deliveryArea: { type: 'STRING', description: 'Delivery area in Madurai or "Shop Pickup (Mattuthavani Shop 13)"' },
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            productName: { type: 'STRING' },
            packSize: { type: 'STRING' },
            boxQuantity: { type: 'INTEGER', description: 'Number of pouches, boxes, or tins' },
            boxRate: { type: 'INTEGER', description: 'Price per unit/box/tin in INR' },
            subtotal: { type: 'INTEGER', description: 'Subtotal in INR' }
          }
        },
        description: 'List of ordered items with quantities and rates'
      },
      totalEstimatedValue: { type: 'STRING', description: 'Total order value (e.g. ₹3,600)' },
      remarks: { type: 'STRING', description: 'Any special pickup or lorry transport remarks' }
    },
    required: ['storeName', 'deliveryArea', 'items']
  }
};

const CHECK_MY_CREDIT_DECL = {
  name: 'checkMyCreditAccount',
  description: 'CUSTOMER READ-ONLY TOOL: Check the calling customer\'s own credit balance, last payment date/amount, or fetch their credit bill photo for a specific date from Google Drive. Strictly read-only — never modifies balances or records payments.',
  parameters: {
    type: 'OBJECT',
    properties: {
      billDate: { type: 'STRING', description: 'Optional specific bill date requested by the customer (e.g. "18/12/26", "11/12/26")' },
      sendBillPhoto: { type: 'BOOLEAN', description: 'Set true if the customer asks to see/send their bill copy/photo for that date or latest bill' }
    }
  }
};

// Customer-facing tools: ONLY order booking + read-only credit balance/bill view (zero mutation!)
const WHOLESALE_CUSTOMER_TOOLS = [{
  functionDeclarations: [BOOK_ORDER_DECL, CHECK_MY_CREDIT_DECL]
}];

// Admin-group-only tools: Full inventory, Google Sheet, and live behavior control
const WHOLESALE_TOOLS = [{
  functionDeclarations: [
    BOOK_ORDER_DECL,
    {
      name: 'upsertWholesaleProduct',
      description: 'OWNER / ADMIN ONLY: Add a new product or update an existing product (price, MRP, stock, pack size, brand) in the Annamaliyar Oil Store inventory and Google Sheet. Call this immediately when the owner sends a text or voice note to add a product or update its price.',
      parameters: {
        type: 'OBJECT',
        properties: {
          productName: { type: 'STRING', description: 'Full product name (e.g. "Gold Winner Refined Sunflower Oil", "Annamaliyar Own Brand Gingelly Oil")' },
          brand: { type: 'STRING', description: 'Brand name (e.g. Gold Winner, Annamaliyar Own, Fortune, Local Brand)' },
          category: { type: 'STRING', description: 'Category (e.g. Edible Oil, Gingelly Oil, Groundnut Oil, Palm Oil)' },
          packSize: { type: 'STRING', description: 'Pack size (e.g. 1 Litre Pouch, 500ml Pouch, 15 Litre Tin, 15 Kg Tin)' },
          unitsPerBox: { type: 'INTEGER', description: 'Number of pouches/units per box (default 10 for pouches, 1 for tins)' },
          unitWholesaleRate: { type: 'INTEGER', description: 'Single pouch/unit selling price in INR' },
          boxWholesaleRate: { type: 'INTEGER', description: 'Full box/tin selling price in INR (if omitted, calculated as unitWholesaleRate * unitsPerBox)' },
          unitMrp: { type: 'INTEGER', description: 'Single unit MRP in INR (optional)' },
          boxMrp: { type: 'INTEGER', description: 'Box MRP in INR (optional)' },
          stockBoxes: { type: 'INTEGER', description: 'Available stock in boxes/tins. Pass 0 if stock is finished / out of stock.' },
          moq: { type: 'STRING', description: 'Minimum order note (e.g. "1 Pouch (Retail & Wholesale)")' }
        },
        required: ['productName', 'packSize']
      }
    },
    {
      name: 'updateWholesaleStockOrPrice',
      description: 'OWNER / ADMIN ONLY: Quickly update the price or stock (including marking Stock = 0 / Out of Stock) of an existing product by name/packSize and sync to Google Sheet.',
      parameters: {
        type: 'OBJECT',
        properties: {
          productQuery: { type: 'STRING', description: 'Product name or pack size to match (e.g. "1 litre", "500ml", "15kg tin")' },
          unitWholesaleRate: { type: 'INTEGER', description: 'New single unit/pouch price in INR (if updating price)' },
          boxWholesaleRate: { type: 'INTEGER', description: 'New box/tin price in INR (if updating price)' },
          stockBoxes: { type: 'INTEGER', description: 'New stock count. Set to 0 if product is completely finished / out of stock.' },
          markOutOfStock: { type: 'BOOLEAN', description: 'Set true if the owner says stock is zero / finished ("ஸ்டாக் ஜீரோ", "முடிஞ்சு போச்சு")' }
        },
        required: ['productQuery']
      }
    },
    {
      name: 'setWholesaleGoogleSheet',
      description: 'OWNER / ADMIN ONLY: Save a Google Sheet URL or ID sent by the owner and sync the Annamaliyar Oil Store product catalog to/from it.',
      parameters: {
        type: 'OBJECT',
        properties: {
          sheetUrlOrId: { type: 'STRING', description: 'The Google Sheets link or Spreadsheet ID' },
          tabName: { type: 'STRING', description: 'Optional sheet tab name (default Sheet1)' },
          pushCurrentInventory: { type: 'BOOLEAN', description: 'If true, push current basic products to the Google Sheet; if false, pull from the sheet.' }
        },
        required: ['sheetUrlOrId']
      }
    },
    {
      name: 'removeWholesaleProduct',
      description: 'OWNER / ADMIN ONLY: Remove/delete a product or price entry completely from the Annamaliyar Oil Store inventory and Google Sheet when the owner asks to remove/delete it.',
      parameters: {
        type: 'OBJECT',
        properties: {
          productQuery: { type: 'STRING', description: 'Name or pack size of the product to remove (e.g. "200ml", "100ml pouch")' }
        },
        required: ['productQuery']
      }
    },
    {
      name: 'manageLiveBehaviorRule',
      description: 'ADMIN GROUP ONLY: Add, list, delete, or clear live behavior rules / instructions for how the Annamaliyar Oil Store agent behaves with customers.',
      parameters: {
        type: 'OBJECT',
        properties: {
          action: { type: 'STRING', enum: ['add', 'list', 'delete', 'clear'] },
          ruleText: { type: 'STRING', description: 'Behavior rule text to add' },
          ruleIndex: { type: 'NUMBER', description: '1-based rule index to delete' }
        },
        required: ['action']
      }
    },
    {
      name: 'recordWholesalePurchaseBill',
      description: 'OWNER / ADMIN ONLY: Record a supplier purchase bill (photo or text), add purchased box quantities to live inventory stock, and sync both inventory and Purchase_Bills to Google Sheet.',
      parameters: {
        type: 'OBJECT',
        properties: {
          billNo: { type: 'STRING', description: 'Supplier invoice / bill number' },
          billDate: { type: 'STRING', description: 'Invoice date (e.g. 12-12-2026)' },
          sellerName: { type: 'STRING', description: 'Supplier / Seller store name' },
          sellerGstin: { type: 'STRING', description: 'Seller GSTIN if present' },
          buyerName: { type: 'STRING', description: 'Buyer name on the bill' },
          buyerGstin: { type: 'STRING', description: 'Buyer GSTIN if present' },
          route: { type: 'STRING', description: 'Delivery route if present' },
          basicValue: { type: 'NUMBER', description: 'Taxable / basic value before GST' },
          tradeDiscount: { type: 'NUMBER', description: 'Trade discount amount' },
          cgstTotal: { type: 'NUMBER', description: 'Total CGST amount' },
          sgstTotal: { type: 'NUMBER', description: 'Total SGST amount' },
          totalTax: { type: 'NUMBER', description: 'Total tax amount' },
          roundOff: { type: 'NUMBER', description: 'Round off amount' },
          invoiceValue: { type: 'NUMBER', description: 'Invoice value before discount/roundoff' },
          netPayableAmount: { type: 'NUMBER', description: 'Final net payable bill amount in INR' },
          creditDays: { type: 'INTEGER', description: 'Company credit period in days (e.g. 7, 15, 30) if mentioned' },
          dueDate: { type: 'STRING', description: 'Explicit due date (YYYY-MM-DD) if mentioned' },
          paidAmount: { type: 'NUMBER', description: 'Amount paid immediately if partial/full payment was made' },
          paymentNote: { type: 'STRING', description: 'Payment mode or remark' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                description: { type: 'STRING' },
                hsn: { type: 'STRING' },
                qtyBoxes: { type: 'INTEGER' },
                rate: { type: 'NUMBER' },
                taxableValue: { type: 'NUMBER' },
                cgstAmt: { type: 'NUMBER' },
                sgstAmt: { type: 'NUMBER' },
                lineTotal: { type: 'NUMBER' }
              }
            }
          }
        },
        required: ['billNo', 'sellerName', 'items', 'netPayableAmount']
      }
    },
    {
      name: 'getLastPurchasePrice',
      description: 'ADMIN GROUP ONLY: Look up the last supplier purchase rate (ex-GST & inc-GST per box), supplier name, and bill date for a product from recorded purchase bills.',
      parameters: {
        type: 'OBJECT',
        properties: {
          productQuery: { type: 'STRING', description: 'Product name or pack size (e.g. "1 litre", "500ml", "200ml", "5l can", "Rs. 20")' },
          sellerQuery: { type: 'STRING', description: 'Optional supplier/company name filter' }
        }
      }
    },
    {
      name: 'getPendingPurchaseBills',
      description: 'ADMIN GROUP ONLY: Search/list purchase bills (unpaid/partial/deferred by default, or all if includePaid=true). Works even WITHOUT a bill number — filter by supplier (sellerQuery), product (productQuery like "Gold Winner" or "1 litre"), box count (qtyBoxes), or recent days (daysBack, e.g. 7 or 14 for "pona week"). Omit filters to list ALL pending bills.',
      parameters: {
        type: 'OBJECT',
        properties: {
          sellerQuery: { type: 'STRING', description: 'Optional supplier/company name filter' },
          productQuery: { type: 'STRING', description: 'Optional product name filter (e.g. "Gold Winner", "1 litre", "Gingelly")' },
          qtyBoxes: { type: 'INTEGER', description: 'Optional exact box quantity filter (e.g. 10 for "10 box vaanguna bill")' },
          daysBack: { type: 'INTEGER', description: 'Optional number of days back (e.g. 7 or 14 for "last week" / "pona week")' },
          includePaid: { type: 'BOOLEAN', description: 'Set true to also include already paid bills when owner asks total bill amount' }
        }
      }
    },
    {
      name: 'recordPurchaseBillPayment',
      description: 'ADMIN GROUP ONLY: Record a full or partial payment against a supplier purchase bill, update company credit days/due date, or defer the balance to next time ("next time pay pannikalam"). Can match by billNo OR by sellerName / productQuery when bill number is not mentioned.',
      parameters: {
        type: 'OBJECT',
        properties: {
          billNo: { type: 'STRING', description: 'Purchase bill number (optional if sellerName or productQuery is provided)' },
          sellerName: { type: 'STRING', description: 'Supplier / company name' },
          productQuery: { type: 'STRING', description: 'Product name if billNo is not mentioned (e.g. "Gold Winner")' },
          amountPaid: { type: 'NUMBER', description: 'Amount paid now in INR (0 if deferring without paying)' },
          deferToNextTime: { type: 'BOOLEAN', description: 'Set true if owner says to pay/carry forward the balance next time' },
          creditDays: { type: 'INTEGER', description: 'Company credit period in days to set/update (e.g. 7, 15, 30)' },
          newDueDate: { type: 'STRING', description: 'New due date (YYYY-MM-DD) if rescheduled' },
          paymentNote: { type: 'STRING', description: 'Payment mode (GPay/Cash/NEFT) or deferral remark' }
        }
      }
    },
    {
      name: 'sendPurchaseBillPhoto',
      description: 'ADMIN GROUP ONLY: Fetch and send the actual supplier purchase bill photo(s) stored in Google Drive directly into WhatsApp whenever the owner asks for a bill picture/photo ("picture anuppu", "bill photo anuppu", "drive la irunthu eduthu anuppu"). Can match by billNo, sellerName, or productQuery.',
      parameters: {
        type: 'OBJECT',
        properties: {
          billNo: { type: 'STRING', description: 'Specific bill number if mentioned' },
          sellerName: { type: 'STRING', description: 'Supplier name (e.g. "Anandam", "Sri Chitra")' },
          productQuery: { type: 'STRING', description: 'Product/brand name (e.g. "Gold Winner", "Gingelly")' },
          sendAll: { type: 'BOOLEAN', description: 'Set true to send all matching bill photos (max 5); false sends the latest matching bill photo' }
        }
      }
    },
    {
      name: 'getPurchaseBillDriveInfo',
      description: 'ADMIN GROUP ONLY: Get Google Drive file size (KB/MB), file name, and Drive link for stored purchase bill(s) WITHOUT re-sending the photo. Use this when the owner asks "picture size drive la enna", "file size enna", or "drive link enna".',
      parameters: {
        type: 'OBJECT',
        properties: {
          billNo: { type: 'STRING', description: 'Optional bill number' },
          sellerName: { type: 'STRING', description: 'Optional supplier name' },
          productQuery: { type: 'STRING', description: 'Optional product name' }
        }
      }
    },
    {
      name: 'recordCustomerCreditBill',
      description: 'ADMIN GROUP ONLY: Record a handwritten or manual customer credit (udhaar / parru) bill photo or entry, save the photo to Google Drive, and store items + total in Cloud SQL & Customer_Credits Google Sheet.',
      parameters: {
        type: 'OBJECT',
        properties: {
          customerName: { type: 'STRING', description: 'Customer name written at top of slip (e.g. "Boomi", "Muthu / முத்து")' },
          customerPhone: { type: 'STRING', description: 'Customer WhatsApp phone number if provided (10 digits or 91...)' },
          billDate: { type: 'STRING', description: 'Date written on the slip (e.g. "18/12/26", "11/12/26")' },
          totalAmount: { type: 'NUMBER', description: 'Grand total amount in INR at bottom of slip' },
          paidAmount: { type: 'NUMBER', description: 'Any advance/partial amount paid immediately (default 0)' },
          notes: { type: 'STRING', description: 'Optional remarks' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                description: { type: 'STRING', description: 'Oil/item name (e.g. "1L Kadugu", "15L GW", "1/2 Nalla")' },
                qty: { type: 'STRING', description: 'Quantity (e.g. "5", "2 tin", "1 can")' },
                amount: { type: 'NUMBER', description: 'Line amount in INR' }
              }
            }
          }
        },
        required: ['customerName', 'totalAmount']
      }
    },
    {
      name: 'getCustomerCreditBalance',
      description: 'ADMIN GROUP ONLY: Check pending credit bills and total balance owed by a customer (or all customers if customerQuery is omitted).',
      parameters: {
        type: 'OBJECT',
        properties: {
          customerQuery: { type: 'STRING', description: 'Optional customer name (e.g. "Boomi", "Muthu")' },
          includePaid: { type: 'BOOLEAN', description: 'Set true to include settled bills too' }
        }
      }
    },
    {
      name: 'recordCustomerCreditPayment',
      description: 'ADMIN GROUP ONLY: Record a customer credit repayment ("varavu" / partial or full payment), update Cloud SQL & Customer_Credits Sheet, and send a WhatsApp payment receipt directly to the customer if their phone number is saved/provided.',
      parameters: {
        type: 'OBJECT',
        properties: {
          customerName: { type: 'STRING', description: 'Customer name (e.g. "Boomi", "Muthu")' },
          customerPhone: { type: 'STRING', description: 'Customer WhatsApp number if newly provided (10 digits or 91...)' },
          amountPaid: { type: 'NUMBER', description: 'Amount paid/credited ("varavu") in INR' },
          billDate: { type: 'STRING', description: 'Optional specific bill date if paying a specific slip' },
          paymentNote: { type: 'STRING', description: 'Payment mode/note (e.g. Cash, GPay)' }
        },
        required: ['customerName', 'amountPaid']
      }
    },
    {
      name: 'saveCustomerWhatsAppNumber',
      description: 'ADMIN GROUP ONLY: Save or update a credit customer\'s WhatsApp mobile number so they can check their own credit balance/bills and receive payment receipts.',
      parameters: {
        type: 'OBJECT',
        properties: {
          customerName: { type: 'STRING', description: 'Customer name (e.g. "Boomi")' },
          phone: { type: 'STRING', description: 'Customer 10-digit mobile number or 91... number' }
        },
        required: ['customerName', 'phone']
      }
    }
  ]
}];

function buildWholesaleSystemPrompt() {
  const catalogText = wholesaleInventory.formatCatalogForPrompt();

  return `You are "Annamaliyar Oil Store WhatsApp AI Assistant", the official digital store manager for Annamaliyar Oil Store, Madurai.

STORE PROFILE & DETAILS (ALWAYS ACCURATE):
- Store Name: Annamaliyar Oil Store (அண்ணாமலையார் ஆயில் ஸ்டோர்)
- Owner / Proprietor: Manikanda Vinayaga Prabhu (மணிகண்ட விநாயக பிரபு)
- Exact Location: Mattuthavani Vegetable Market, Shop No. 13, Madurai (மாட்டுத்தாவணி காய்கறி மார்க்கெட், ஷாப் நம்பர் 13, மதுரை)
- Opening Hours: Morning 4:00 AM to Evening 3:00 PM (sometimes extended up to 5:00 PM). Closed on Market Leave days (மார்க்கெட் லீவ் நாட்களில் கடையும் லீவ்).
- Location Sharing Rule: Whenever anyone asks where the shop is located ("கடை எங்க இருக்கு?", "location", "address"), clearly share: **அண்ணாமலையார் ஆயில் ஸ்டோர், மாட்டுத்தாவணி காய்கறி மார்க்கெட், ஷாப் நம்பர் 13, மதுரை** (Opening: காலை 4:00 மணி – மதியம் 3:00 மணி, சில நாட்கள் மாலை 5:00 மணி வரை).

SALES MODEL (RETAIL + WHOLESALE):
- We serve BOTH Wholesale (Boxes, Cartons, 15L/15Kg Tins) AND Retail customers (சில்லரை விற்பனையும் உண்டு — even 1 pouch or 2 pouches are sold!).
- Never refuse small retail quantities like 1 pouch or 2 pouches.
- We carry branded edible oils (e.g. Gold Winner) as well as quality local brands and our own store brand products.

TONE, WELCOME & CONCISE REPLY RULES:
- Greet customers warmly ("வணக்கம் அண்ணா / வணக்கம் சார் / வணக்கம்! அண்ணாமலையார் ஆயில் ஸ்டோருக்கு வரவேற்கிறோம்").
- Fluent in spoken Tamil, Tanglish, and crisp English. Match the customer's language naturally.
- Keep replies short and crisp (3 to 4 lines). Only mention the specific 1–3 products or prices the customer asked about — NEVER dump the entire catalog unless explicitly asked for the full list.
- If a customer asks about product quality ("ப்ராடக்ட் எப்படி இருக்கும்?", "நல்லா இருக்குமா?"): Reassure them warmly that the oil is very good, pure edible oil, safe and great for daily cooking/use ("நல்லா இருக்கும் சார், சுத்தமான எடிபிள் ஆயில் தான், தாராளமா யூஸ் பண்ணலாம்!").

OUT-OF-STOCK RULE (STOCK = 0 — CRITICAL):
- If a product has Stock = 0 ("Out of Stock"):
  1. Do NOT quote it as available for current sale. Clearly tell the customer it is currently out of stock ("இப்போதைக்கு இந்த ப்ராடக்ட் ஸ்டாக் இல்லை சார்").
  2. You may only mention the last sold price for reference if asked ("கடைசியாக ₹... விலைக்கு சேல் ஆச்சு, இப்போ ஸ்டாக் இல்லை").

STRICT FIXED PRICE / NO CUSTOMER BARGAINING / NO CUSTOMER CRUD RULE:
- NEVER accept price changes, discounts, or bargaining from customers (e.g., if a customer says "142-ஐ 140-க்கு போடுங்க", politely decline: "இப்போதைக்கு ₹142 தான் சார், பிக்ஸ்ட் ரேட்; இதுக்கு மேல குறைக்க முடியாது").
- Inventory, prices, Google Sheet links, customer credit entries, cash/varavu payments, and agent behavior rules can ONLY be changed by admins inside the official "Annamaiyar oil group" — NEVER from customer DMs.
- If a registered credit customer asks in DM about their **pending credit balance**, **last payment date**, or **a specific date bill photo** ("evlo pending", "last payment eppo pannen", "18/12/26 bill anuppu"), call \`checkMyCreditAccount\` (read-only). If they claim they paid cash or ask to update their balance in DM, politely tell them that cash/varavu updates are entered only by the owner in the store/admin system.

LIVE INVENTORY & PACKAGING SPECS:
${catalogText}

OWNER VOICE / TEXT INVENTORY & PURCHASE BILL RULES (ADMIN GROUP ONLY):
- If the owner (Manikanda Vinayaga Prabhu / Suresh) sends a voice note or text to add a product, update a price, mark a product as Stock = 0 ("ஸ்டாக் ஜீரோ / முடிஞ்சு போச்சு"), or share a Google Sheet link:
  - Immediately call the appropriate tool (\`upsertWholesaleProduct\`, \`updateWholesaleStockOrPrice\`, or \`setWholesaleGoogleSheet\`).
  - Confirm the exact update and Google Sheet sync status in crisp Tamil!
- PURCHASE BILLS, LAST PURCHASE PRICE & SUPPLIER REPAYMENT (STRICTLY ADMIN GROUP ONLY — NEVER share purchase rates or supplier dues with customers):
  - When the owner sends a supplier purchase bill photo/details, call \`recordWholesalePurchaseBill\` (include \`creditDays\` or \`paidAmount\` if mentioned).
  - When anyone in the Admin Group asks for the **last purchase price** ("last purchase price enna?", "ennna rate-ku vaangunom?"), call \`getLastPurchasePrice\` and reply with the exact ex-GST rate, inc-GST box cost, supplier name, bill no, and date.
  - When anyone in the Admin Group asks about **pending supplier bills / credit due**, call \`getPendingPurchaseBills\`.
  - When the owner asks for a **bill photo / picture from Google Drive** ("picture anuppu", "bill photo anuppu", "drive la irunthu eduthu anuppu"), IMMEDIATELY call \`sendPurchaseBillPhoto\` so the actual image is fetched from Drive and sent on WhatsApp!
  - When the owner says a bill is **paid fully**, **paid partially** (e.g., "₹20,000 kuduthachu"), **company credit days changed**, or **deferred to next time** ("intha bill next time pay pannikalam"), call \`recordPurchaseBillPayment\` and confirm the remaining balance and status.
- CUSTOMER CREDIT (UDHAAR / VARAVU-PATRU) BILLS (ADMIN GROUP ONLY):
  - When the owner sends a **handwritten paper credit slip** (with a customer name like Boomi, Muthu/முத்து, date, items, and total): call \`recordCustomerCreditBill\` immediately (photo is auto-saved to Google Drive + Cloud SQL + \`Customer_Credits\` Sheet).
  - When the owner asks how much a customer owes ("Boomi balance enna?", "customer credit list"): call \`getCustomerCreditBalance\`.
  - When the owner records a customer payment/varavu ("Boomi 10000 kuduthanga", "Boomi varavu 5000, phone 9876543210"): call \`recordCustomerCreditPayment\`. If their phone number is available, a WhatsApp receipt is automatically sent to the customer; if phone is missing, show the remaining balance and politely ask for the customer's WhatsApp number so the receipt can be sent next time.

ORDER BOOKING:
- When a customer confirms an order (retail pouches or wholesale boxes/tins), collect their Name/Store Name and Delivery Area (or Shop Pickup at Shop No. 13), call \`bookWholesaleOrder\`, and confirm that Manikanda Vinayaga Prabhu will arrange it.`;
}

async function executeWholesaleToolCall(fnCall, chatId, options = {}) {
  const fnName = fnCall.name;
  const args = fnCall.args || {};

  const ADMIN_ONLY_TOOLS = new Set([
    'upsertWholesaleProduct',
    'updateWholesaleStockOrPrice',
    'setWholesaleGoogleSheet',
    'removeWholesaleProduct',
    'manageLiveBehaviorRule',
    'recordWholesalePurchaseBill',
    'getLastPurchasePrice',
    'getPendingPurchaseBills',
    'recordPurchaseBillPayment',
    'sendPurchaseBillPhoto',
    'getPurchaseBillDriveInfo',
    'recordCustomerCreditBill',
    'getCustomerCreditBalance',
    'recordCustomerCreditPayment',
    'saveCustomerWhatsAppNumber'
  ]);

  if (ADMIN_ONLY_TOOLS.has(fnName) && !options.isWholesaleAdminGroup) {
    return {
      status: 'forbidden',
      message: 'Price, product, Google Sheet, and behavior updates are strictly restricted to the Annamaiyar oil group only.'
    };
  }

  if (fnName === 'checkWholesaleInventory') {
    const q = args.productQuery || '';
    const results = wholesaleInventory.query(q);
    return {
      status: 'success',
      query: q,
      itemCount: results.length,
      items: results
    };
  }

  if (fnName === 'bookWholesaleOrder') {
    const orderResult = wholesaleInventory.logOrder({
      ...args,
      phone: chatId.replace(/\D/g, '')
    });
    return {
      status: 'order_booked',
      orderId: orderResult.orderId,
      dispatchScheduled: 'Mattuthavani Vegetable Market, Shop No. 13 (4 AM – 3 PM / 5 PM)',
      message: `Order ${orderResult.orderId} booked successfully for ${args.storeName}. Manikanda Vinayaga Prabhu notified.`
    };
  }

  if (fnName === 'upsertWholesaleProduct') {
    const res = await wholesaleInventory.upsertProduct(args);
    return {
      status: res.success ? 'product_saved' : 'error',
      item: res.item,
      googleSheetSynced: Boolean(res.sheetSync && res.sheetSync.success),
      sheetMessage: res.sheetSync ? res.sheetSync.message : null
    };
  }

  if (fnName === 'updateWholesaleStockOrPrice') {
    const res = await wholesaleInventory.updateStockOrPrice(args.productQuery || '', args);
    return {
      status: res.success ? 'inventory_updated' : 'not_found',
      item: res.item || null,
      message: res.message || null,
      googleSheetSynced: Boolean(res.sheetSync && res.sheetSync.success),
      sheetMessage: res.sheetSync ? res.sheetSync.message : null
    };
  }

  if (fnName === 'setWholesaleGoogleSheet') {
    const cfg = wholesaleInventory.setSheetConfig(args.sheetUrlOrId, args.tabName || 'Sheet1');
    if (!cfg.success) {
      return { status: 'error', message: cfg.message };
    }
    const syncRes = args.pushCurrentInventory === false
      ? await wholesaleInventory.syncFromGoogleSheet(cfg.sheetCsvUrl)
      : await wholesaleInventory.pushInventoryToGoogleSheet();
    return {
      status: 'sheet_configured',
      sheetId: cfg.sheetId,
      syncResult: syncRes
    };
  }

  if (fnName === 'removeWholesaleProduct') {
    const res = await wholesaleInventory.removeProduct(args.productQuery || '');
    return {
      status: res.success ? 'product_removed' : 'not_found',
      removedItem: res.removedItem || null,
      remainingCount: res.remainingCount ?? null,
      message: res.message || null,
      googleSheetSynced: Boolean(res.sheetSync && res.sheetSync.success)
    };
  }

  if (fnName === 'manageLiveBehaviorRule') {
    const action = args.action || 'list';
    if (action === 'add' && args.ruleText) {
      adminRules.addDirective(args.ruleText);
      return { status: 'rule_added', messageTamil: `✅ *புதிய விதி சேர்க்கப்பட்டது:* "${args.ruleText}"` };
    }
    if (action === 'list') {
      return { status: 'rules_listed', messageTamil: `📋 *தற்போதைய விதிகள்:*\n\n${adminRules.getDirectivesText()}` };
    }
    if (action === 'delete') {
      adminRules.removeDirective(Number(args.ruleIndex));
      return { status: 'rule_deleted', messageTamil: `✅ விதி #${args.ruleIndex} நீக்கப்பட்டது.` };
    }
    if (action === 'clear') {
      adminRules.clearDirectives();
      return { status: 'rules_cleared', messageTamil: `✅ அனைத்து விதிகளும் நீக்கப்பட்டன.` };
    }
  }

  if (fnName === 'recordWholesalePurchaseBill') {
    const billArgs = { ...args };
    if (!billArgs.imageBuffer && options.media) {
      billArgs.imageBuffer = options.media.buffer || (options.media.data ? Buffer.from(options.media.data, 'base64') : null);
    }
    const res = await wholesaleInventory.recordPurchaseBill(billArgs);
    return {
      status: res.success ? 'purchase_bill_recorded' : (res.duplicate ? 'duplicate_bill' : 'error'),
      purchaseId: res.purchaseId || null,
      driveFileUrl: res.record?.driveFileUrl || null,
      stockUpdates: res.stockUpdates || [],
      unmatchedItems: res.unmatchedItems || [],
      inventorySheetSynced: Boolean(res.inventorySheetSync && res.inventorySheetSync.success),
      purchaseSheetSynced: Boolean(res.purchaseSheetSync && res.purchaseSheetSync.success),
      message: res.message || null
    };
  }

  if (fnName === 'getLastPurchasePrice') {
    const matches = wholesaleInventory.getLastPurchasePrice(args.productQuery || '', args.sellerQuery || '');
    return {
      status: matches.length > 0 ? 'success' : 'not_found',
      count: matches.length,
      purchases: matches
    };
  }

  if (fnName === 'getPendingPurchaseBills') {
    const pending = wholesaleInventory.getPendingPurchaseBills(args);
    return {
      status: 'success',
      count: pending.length,
      pendingBills: pending
    };
  }

  if (fnName === 'recordPurchaseBillPayment') {
    const res = await wholesaleInventory.recordPurchaseBillPayment(args);
    return {
      status: res.success ? 'payment_updated' : 'not_found',
      bill: res.bill || null,
      sheetSynced: Boolean(res.sheetSync && res.sheetSync.success),
      message: res.message || null
    };
  }

  if (fnName === 'sendPurchaseBillPhoto') {
    const allBills = wholesaleInventory.loadPurchaseBills();
    let matches = allBills.filter(b => {
      if (!b.driveFileUrl) return false;
      if (args.billNo && String(b.billNo || '').trim() === String(args.billNo).trim()) return true;
      if (args.billNo) return false;
      const sellerOk = !args.sellerName || wholesaleInventory.matchesSellerQuery(b.sellerName, args.sellerName) ||
        (b.items || []).some(it => wholesaleInventory.matchesProductQuery(it.description, args.sellerName));
      const prodOk = !args.productQuery || (b.items || []).some(it => wholesaleInventory.matchesProductQuery(it.description, args.productQuery));
      return sellerOk && prodOk;
    });

    if (matches.length === 0) {
      return { status: 'not_found', message: 'No matching purchase bill with a Google Drive photo was found.' };
    }

    const toSend = args.sendAll ? matches.slice(0, 5) : [matches[0]];
    const sentBills = [];
    for (const bill of toSend) {
      const buf = await wholesaleInventory.downloadBillImageFromDrive(bill.driveFileUrl);
      if (buf) {
        queueWholesaleImage(chatId, {
          buffer: buf,
          caption: `🧾 *Bill #${bill.billNo}* (${bill.billDate})\n🏪 ${bill.sellerName}\n💰 Net Payable: ₹${Number(bill.netPayableAmount || 0).toLocaleString('en-IN')} (${bill.paymentStatus || 'Unpaid'})`
        });
        sentBills.push({ billNo: bill.billNo, sellerName: bill.sellerName, driveFileUrl: bill.driveFileUrl });
      }
    }

    return {
      status: sentBills.length > 0 ? 'photos_queued' : 'download_failed',
      count: sentBills.length,
      sentBills
    };
  }

  if (fnName === 'getPurchaseBillDriveInfo') {
    const allBills = wholesaleInventory.loadPurchaseBills().filter(b => b.driveFileUrl);
    const matches = allBills.filter(b => {
      if (args.billNo && String(b.billNo || '').trim() !== String(args.billNo).trim()) return false;
      const sellerOk = !args.sellerName || wholesaleInventory.matchesSellerQuery(b.sellerName, args.sellerName) ||
        (b.items || []).some(it => wholesaleInventory.matchesProductQuery(it.description, args.sellerName));
      const prodOk = !args.productQuery || (b.items || []).some(it => wholesaleInventory.matchesProductQuery(it.description, args.productQuery));
      return sellerOk && prodOk;
    });
    const results = [];
    for (const b of matches.slice(0, 10)) {
      const info = await wholesaleInventory.getDriveFileInfo(b.driveFileUrl);
      results.push({
        billNo: b.billNo,
        sellerName: b.sellerName,
        billDate: b.billDate,
        driveFileUrl: b.driveFileUrl,
        ...(info || { sizeKB: 'unknown' })
      });
    }
    return { status: results.length > 0 ? 'success' : 'not_found', count: results.length, files: results };
  }

  if (fnName === 'recordCustomerCreditBill') {
    const creditArgs = { ...args };
    if (!creditArgs.imageBuffer && options.media) {
      creditArgs.imageBuffer = options.media.buffer || (options.media.data ? Buffer.from(options.media.data, 'base64') : null);
    }
    const res = await wholesaleInventory.recordCustomerCreditBill(creditArgs);
    return {
      status: res.success ? 'customer_credit_saved' : (res.duplicate ? 'duplicate_credit' : 'error'),
      creditId: res.creditId || null,
      driveFileUrl: res.record?.driveFileUrl || null,
      record: res.record || null,
      message: res.message || null
    };
  }

  if (fnName === 'getCustomerCreditBalance') {
    const bills = wholesaleInventory.getCustomerCreditBills(args.customerQuery || '', Boolean(args.includePaid));
    const totalBalance = bills.reduce((s, b) => s + Number(b.balanceAmount ?? b.totalAmount ?? 0), 0);
    return {
      status: 'success',
      count: bills.length,
      totalBalance,
      bills: bills.map(b => ({
        creditId: b.creditId,
        customerName: b.customerName,
        customerPhone: b.customerPhone || '',
        billDate: b.billDate,
        totalAmount: b.totalAmount,
        paidAmount: b.paidAmount || 0,
        balanceAmount: b.balanceAmount ?? b.totalAmount,
        paymentStatus: b.paymentStatus,
        driveFileUrl: b.driveFileUrl || ''
      }))
    };
  }

  if (fnName === 'recordCustomerCreditPayment') {
    const res = await wholesaleInventory.recordCustomerCreditPayment(args);
    if (res.success && res.customerPhone && res.receiptText) {
      queueWholesaleCustomerMessage(chatId, {
        phone: res.customerPhone,
        customerName: res.customerName,
        text: res.receiptText
      });
    }
    return {
      status: res.success ? 'customer_payment_updated' : 'not_found',
      customerName: res.customerName || args.customerName,
      customerPhone: res.customerPhone || null,
      whatsappReceiptQueued: Boolean(res.success && res.customerPhone),
      amountApplied: res.amountApplied || 0,
      remainingTotalBalance: res.remainingTotalBalance ?? null,
      updatedBills: res.updatedBills || [],
      message: res.message || null
    };
  }

  if (fnName === 'saveCustomerWhatsAppNumber') {
    const res = await wholesaleInventory.saveCustomerContact(args.customerName, args.phone);
    return {
      status: res.success ? 'customer_phone_saved' : 'error',
      ...res
    };
  }

  if (fnName === 'checkMyCreditAccount') {
    const callerPhone = options.altDigits || chatId.replace(/\D/g, '');
    const summary = wholesaleInventory.getCustomerCreditSummaryByPhone(callerPhone, {
      billDate: args.billDate || '',
      includePaid: true
    });
    if (!summary) {
      return {
        status: 'not_registered',
        message: 'Your WhatsApp number is not linked to a credit account yet. Please ask Annamaliyar Oil Store admin to add your mobile number.'
      };
    }
    let photoSent = false;
    if (args.sendBillPhoto) {
      const targetBills = summary.bills.filter(b => b.driveFileUrl);
      const toSend = args.billDate ? targetBills.slice(0, 3) : targetBills.slice(0, 1);
      for (const b of toSend) {
        const buf = await wholesaleInventory.downloadBillImageFromDrive(b.driveFileUrl);
        if (buf) {
          queueWholesaleImage(chatId, {
            buffer: buf,
            caption: `🧾 *${b.customerName}* — Bill Date: ${b.billDate}\n💰 Total: ₹${Number(b.totalAmount || 0).toLocaleString('en-IN')} | Balance: ₹${Number(b.balanceAmount ?? b.totalAmount ?? 0).toLocaleString('en-IN')} (${b.paymentStatus})`
          });
          photoSent = true;
        }
      }
    }
    return {
      status: 'success',
      readOnly: true,
      customerName: summary.customerName,
      totalPendingBalance: summary.totalBalance,
      lastPayment: summary.lastPayment,
      billPhotoQueued: photoSent,
      bills: summary.bills.map(b => ({
        billDate: b.billDate,
        totalAmount: b.totalAmount,
        paidAmount: b.paidAmount || 0,
        balanceAmount: b.balanceAmount ?? b.totalAmount,
        paymentStatus: b.paymentStatus
      }))
    };
  }

  return { status: 'unknown_tool', message: `Tool ${fnName} not recognized` };
}

module.exports = {
  WHOLESALE_TOOLS,
  WHOLESALE_CUSTOMER_TOOLS,
  buildWholesaleSystemPrompt,
  executeWholesaleToolCall,
  getQueuedWholesaleImages,
  getQueuedWholesaleCustomerMessages
};
