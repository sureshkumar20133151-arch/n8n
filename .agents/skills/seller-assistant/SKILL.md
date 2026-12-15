---
name: seller-assistant
description: >-
  Runbook, architecture, and troubleshooting guide for the MAGIZHINI STORE Amazon
  Seller Central SP-API to Google Sheets & WhatsApp automation in n8n. Use when
  maintaining workflow OsWB2gIarz7piUyU, backfilling Orders/Returns/Payments/Review
  data, modifying the Google Sheets Dashboard, or debugging Amazon SP-API India quirks.
---

# Seller Assistant (Amazon SP-API -> n8n -> Google Sheets)

This skill documents the live production automation built for **MAGIZHINI STORE** (Amazon India marketplace `A21TJRUUN4KGV`), its n8n workflows on Render, Google Sheets schema & Dashboard formulas, and verified SP-API constraints.

## Core Identifiers & Endpoints

* **n8n Instance:** `https://34.131.44.146.sslip.io` (GCP VM `e2-medium`, 4 GB RAM, Docker + Caddy HTTPS; migrated from `https://suresh-n8n-fhr6.onrender.com`)
* **WhatsApp Bot Engine:** `https://wa.34.131.44.146.sslip.io` (`whatsapp-gemini-assistant` Docker container on port `10000` behind Caddy; includes `amazon_seller` persona)
* **Main Production Workflow ID:** `OsWB2gIarz7piUyU` (*Sync Amazon SP-API Orders, Returns, and Payments to Google Sheets*, 19 nodes, **Published / Active every 3 hours**, zero-duplicate `appendOrUpdate` + JS dedup + `retryOnFail: true`)
* **WhatsApp AI Agent Workflow ID:** `ULY4Ry3v5O1D4OCG` (*MAGIZHINI STORE - WhatsApp Seller AI Agent*, 12 nodes, **Published / Active**, webhook `POST /webhook/magizhini-whatsapp-agent`, Gemini `models/gemini-3-flash-preview` + 8-turn memory + `Lookup Orders Sheet` & `Lookup Returns and Payments` tools)
* **Local Reference Export:** `seller-assistant/amazon_sp_api_to_gsheet.json`
* **Chat Handoff Doc:** `seller-assistant/AMAZON_SELLER_ASSISTANT_HANDOFF.md`
* **Local Secret Backup:** `.env` (gitignored — **never** commit or hardcode tokens/secrets into workflow JSON or markdown docs)
* **n8n Credentials:**
  * Amazon LWA (`httpCustomAuth`): ID `CVXT6kksWyaEbYqw` (`Custom Auth account`) -> token URL `https://api.amazon.com/auth/o2/token`
  * Google Sheets (`googleSheetsOAuth2Api`): ID `RMmY56nFkrWF4wQC` (`Google Sheets account`)
* **Amazon SP-API App:** `Seller assistant` (`amzn1.sp.solution.5c223e9d-bdfd-459e-94b1-a4ef38103b74`), EU endpoint `https://sellingpartnerapi-eu.amazon.com`
* **Approved SP-API Roles (Non-PII):** `Inventory and Order Tracking`, `Finance and Accounting`, `Buyer Solicitation`, `Selling Partner Insights`
* **Target Google Spreadsheet ID:** `1OuXeaUP3_eugdpz7JXKzz3XF9f5I2C9ex_VWYRGyzvU` (`amazon seller automation`)

---

## Google Sheets Schema & Tab IDs

| Tab Name | `sheetId` (`gid`) | Columns (`A` -> ...) | Notes |
| :--- | :--- | :--- | :--- |
| `Orders ` | `0` | `A: Order ID`, `B: Order Date`, `C: Order Status`, `D: Fulfillment`, `E: City`, `F: State`, `G: SKU`, `H: ASIN`, `I: Product Name`, `J: Qty`, `K: Order Total (INR)`, `L: Payment Method` | Note trailing space in `'Orders '` tab name. `Customer Name` removed (Non-PII). |
| `Returns` | `40273894` | `A: Return Date`, `B: Order ID`, `C: Return Status`, `D: SKU`, `E: ASIN`, `F: Product Name`, `G: Return Qty`, `H: Return Reason`, `I: Return Type`, `J: Refund Amount (INR)`, `K: Resolution`, `L: Actual Return Loss (INR)` | Combines Finances `RefundEventList` (`Refunded`), Reports API (`Approved`), and per-order SP-API financial fee loss (`L`). |
| `Payments ` | `1812184297` | `A: Posted Date`, `B: Settlement ID`, `C: Order ID`, `D: Transaction Type`, `E: SKU`, `F: Product Sales (INR)`, `G: Amazon Commission (INR)`, `H: Shipping / FBA Fee (INR)`, `I: GST / TCS / TDS (INR)`, `J: Net Payout (INR)`, `K: Payout Status` | Note trailing space in `'Payments '` tab name. Matched on `["Order ID", "SKU"]`. |
| `Review ` | `2137160170` | `A: Order ID`, `B: Order Date`, `C: Solicitation Status`, `D: Checked At`, `E: Details` | Note trailing space in `'Review '` tab name. `appendOrUpdate` on `Order ID`. |
| `Dashboard` | `795928625` | Date filter (`B2:B3`), KPIs (`A4:B21` incl. Net Settlement, Total COGS, True Net Profit & Margin %), Automated Executive Insights (`A52:B56`), 8 always-labeled Charts (incl. Prepaid vs COD RTO & Revenue-to-Profit Breakdown) | Clean visual dashboard reading from `Data Tables`. |
| `Data Tables` | `2027454538` | Monthly Sales (`A2:C15`), Order Status (`E2:F5`), Top SKUs (`H2:J11`), Return Reasons + Easy Meaning + Loss (`A18:E27`), Prepaid vs COD & RTO (`G18:O22`), All 36 States/UTs (`A29:K68`), Editable COGS Master (`A70:C84`), SKU Profitability (`E70:N85`), Inventory Restock Tracker (`A88:G102`), Profit Waterfall Summary (`J88:K96`) | Edit yellow `C72:C84` (COGS) & `D90:D102` (Current Stock) to auto-update True Net Profit, Margin %, and Days Left. |

### Dashboard Charts (`Dashboard` sheet)
All 5 charts are configured with always-visible data labels:
1. `Monthly Sales (Jan – Dec)` — Column chart (`basicChart`, `series.dataLabel.type = "DATA"`, `OUTSIDE_END`)
2. `Order Status Breakdown` — Pie chart (`pieChart.legendPosition = "LABELED_LEGEND"`)
3. `Top Selling SKUs (Revenue INR)` — Bar chart (`basicChart`, `dataLabel.type = "DATA"`)
4. `Return Reasons Breakdown` — Pie chart (`pieChart.legendPosition = "LABELED_LEGEND"`)
5. `State-wise Shipped Orders vs Returns` — Multi-series Bar chart (`basicChart`, `dataLabel.type = "DATA"` on both `Shipped Orders` & `Returns`)

---

## Amazon SP-API Quirks & Design Rules

1. **Canceled Orders Omit Address & Payment Method:**
   * In `getOrders` (`/orders/v0/orders`), orders with `OrderStatus = "Canceled"` do **not** include `ShippingAddress` (`City`, `State`) or `PaymentMethod`. Leaving `City`, `State`, and `Payment Method` blank for canceled orders is expected SP-API behavior.
2. **`PaymentMethod === "Other"` Means `Prepaid`:**
   * Amazon SP-API `Orders v0` only returns `"COD"`, `"CVS"` (Japan), or `"Other"`. In India, `"Other"` covers all prepaid methods (UPI, Cards, NetBanking, Amazon Pay).
   * `Format Orders Rows` in `OsWB2gIarz7piUyU` maps `"Other"` -> `"Prepaid"`.
3. **Why `Refund Amount (INR)` Is Blank on `Approved` / `UND-UNKNOWN` Return Rows:**
   * **COD RTO (`Undelivered`):** Most `Approved` + `UND-UNKNOWN` + `StandardRefund` rows are **COD orders that were undelivered (RTO)**. Amazon never collected money from the customer and issued no customer refund, so `Refund Amount` stays blank (`₹0`).
   * **`StandardRefund` Prepaid:** In `GET_FLAT_FILE_RETURNS_DATA_BY_RETURN_DATE`, Amazon only populates `Refunded Amount` for `RefundAtFirstScan` rows; `StandardRefund` rows leave it blank until a separate financial refund posts in `Finances API` (`RefundEventList`, logged as `Return Status = Refunded`).
4. **Why `Customer Comments` Is Empty & Why `Finances` Refunds Needed `ASIN`/`Product Name` Backfill:**
   * `GET_FLAT_FILE_RETURNS_DATA_BY_RETURN_DATE` (34 columns in India) **does not contain a Customer Comments column** — buyer free-text comments are only visible inside Seller Central UI. It *does* return `Return Reason` and `Return type` (`Undelivered`, `Amazon CS`) on all rows.
   * `Finances API` `RefundEventList` omits `ASIN`, `Product Name`, and `Return Reason`. When backfilling historical refunds, map `SKU -> (ASIN, Product Name)` from `'Orders '` or `/orders/v0/orders/{orderId}/orderItems`, and cross-match `Return Reason` from the Returns Report by `Order ID|SKU`.
5. **Date Format (`12 Dec 26` / `dd mmm yy`) & Google Sheets Formula Safety:**
   * All workflow Code nodes (`Format Orders Rows`, `Format Payments Rows`, `Format Returns Rows`, `Format Review Log`) emit `YYYY-MM-DD` (`.slice(0, 10)`) so `n8n-nodes-base.googleSheets` (`USER_ENTERED`) stores true numeric Date serials rendered with `numberFormat` pattern `"dd mmm yy"`.
   * **Critical:** Never use `DATEVALUE(LEFT(range, 10))` alone on numeric Google Sheet date cells (`LEFT(45993, 10)` fails!). Every `Dashboard` date formula must normalize dates using:
     ```excel
     IF(ISNUMBER(range), INT(range), IFERROR(DATEVALUE(LEFT(range,10)), 0))
     ```

---

## Operational & Maintenance Procedures

1. **Render 512 MB RAM Guard:**
   * Keep unused workflows inactive (`active: false`).
   * Keep `OsWB2gIarz7piUyU` scheduled window short (rolling 7 days). For large historical backfills (>30 days), split `CreatedAfter`/`CreatedBefore` into 20–30 day chunks and execute sequentially so n8n does not OOM.
2. **Modifying Google Sheets via n8n (When Local Proxy Blocks Direct CLI):**
   * Use a temporary n8n workflow with `n8n-nodes-base.httpRequest` + `googleSheetsOAuth2Api` (`RMmY56nFkrWF4wQC`).
   * **URL Query Gotcha:** In n8n `httpRequest` keypair query parameters, repeated keys like `ranges` serialize as `ranges[0]`, causing Google `values:batchGet` HTTP 400 errors. Either read a single range (`values/'Dashboard'!A1:U55`) or put `ranges=...` directly in the URL string.
   * **Chart Updates Gotcha:** `updateChartSpec` replaces the entire chart `spec`. Always `GET` `fields=sheets(properties(sheetId,title),charts)` first, clone `c.spec`, modify only `dataLabel` or `pieChart.legendPosition`, and `POST :batchUpdate`.
   * **Cleanup:** Always call `archive_workflow` on any temporary helper workflow after execution & verification.
3. **Verification Checklist After Any Change:**
   * Confirm latest execution status is `success` via `get_workflow_execution`.
   * Read back `'Dashboard'!A4:U25` (`FORMATTED_VALUE`) to verify KPIs and `QUERY` tables do not evaluate to `#ERROR!` or `0`.
   * Spot-check target data tab headers/dates (`FORMATTED_VALUE`) match `dd mmm yy`.
