# ⚡🔧 Arasan Electrical & Plumbing — Complete WhatsApp AI Command Center Guide

**Last Updated:** December 9, 2026  
**Live Server:** [https://whatsapp-assistant-iqpi.onrender.com/](https://whatsapp-assistant-iqpi.onrender.com/)  
**Persona Mode:** `plumber` (`Arasan Electrical & Plumbing Site Assistant`)  
**Google Sheet ID:** `1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc`  
**Operating Cost:** ₹0 / month (100% Free Tier)  
**Note:** Tally Prime integration is intentionally **excluded** from Arasan Electrical & Plumbing (Tally is only active on `dhanam_internal` and `meenakshi_traders`).

---

## 🎯 1. Core Capabilities (அரசன் எலக்ட்ரிக்கல் & பிளம்பிங் ஏஜென்ட் செய்யும் அனைத்து வேலைகள்)

### 1. 📸 Smart Site Photo Vault & Computer Vision (`logSitePhotos`, `fetchSitePhotos`)
* Automatically classifies uploaded site photos (even without captions) into stages:
  - `Roof_Concrete_Pipes` (ரூஃப் கான்கிரீட் பைப்ஸ்)
  - `Wall_Chasing_Pipes` (சுவர் கார்டி & கன்சீல்டு பைப்ஸ்)
  - `Bathroom_Plumbing` (பாத்ரூம் பிளம்பிங்)
  - `Drainage_Sewage` (டிரைனேஜ் & கழிவுநீர் பைப்ஸ்)
  - `Main_DB_Wiring` (மெயின் டிபி & எர்திங்)
  - `Profile_LED_Work` / `False_Ceiling_Wiring`
* Saves physical high-res images to Google Drive (`Arasan electrical & plumbing` folder) and logs metadata in `Site_Photos_Log`.
* Dispatches actual image files directly to WhatsApp DM or Group on request (e.g., *"பொன்மேனி போட்டோ அனுப்பு"*).

---

### 2. 🛡️ 4-Layer Anti-Old-Photo & GPS Proof Guard (`photoGuard.js`)
Protects against workers submitting old photos, forwarded photos, or screenshots:
1. **SHA-256 Duplicate Fingerprint:** Blocks exact re-uploads of previously sent photos (`data/photo_hashes.json`).
2. **WhatsApp Forwarded Check:** Detects `isForwarded` / `forwardingScore > 0` and warns that forwarded photos are not accepted as live proof.
3. **Zero-Dependency EXIF Parser (📎 Document Photos):** When sent as a **WhatsApp Document**, extracts camera `DateTimeOriginal` and GPS coordinates (`https://maps.google.com/?q=lat,lon`). Rejects photos with an older camera date than today's IST date (`OLD_CAMERA_EXIF_DATE`) and auto-logs GPS + camera time into `Tools_Tracking_Log` / notes.
4. **GPS Map Camera Watermark & Screenshot Guard:** Reads visible **Date, Time & Location** watermarks on normal WhatsApp photos, rejects past dates or phone screenshots, and reminds workers to turn on Camera Watermark (or send as Document) if missing.

---

### 3. 👷 Daily Attendance, Half-Day, Advance & Weekly Salary (`Daily_Attendance_Site_Log`, `Weekly_Salary_Settlement`)
* Voice/Text attendance logging with **IST Timezone accuracy** (`Asia/Kolkata`).
* Tracks **Work_Type** (`Electrical` / `Plumbing`) per entry for accurate trade-wise labor cost splitting.
* Supports `Present` (1.0x), `Half Day` (0.5x), `Absent` (0x), and `Advance` deductions.
* Full CRUD: Create (`recordDailyAttendance`), Read (`queryDailyAttendance`), Update/Mark Paid (`markSalarySettlement`), Delete (`deleteDailyAttendance`).

---

### 4. 🧰 Tools & Equipment Tracking (`Tools_Tracking_Log`)
* **Checkout (`logToolsCheckout`):** Logs Drilling Machine, கடப்பாறை, மம்பட்டி, தும்புச்சாக்கர் கயிறு, Chaser Machine, Ladder with Site Name, Responsible Person, Quantity, Date, and GPS/Camera Time (when photo sent as Document) as `Out at Site`.
* **Return / Left at Site (`updateToolsReturn`):** Marks tools `Returned` or `Left at Site`.
* **Missing Tools Check (`queryToolsStatus`):** Lists all pending/unreturned tools and who is responsible.

---

### 5. ☕ Tea Cash Running Wallet + Designated Holder + Time Slots + Emergency Material Sync (`Site_Tea_Expense_Log` + `Site_Bills_Log`)
1. **Designated Person Only (`manageTeaCashHolder`):** Restricts tea cash per site (`set_site`) or globally (`set_global`) to authorized person(s) only (`data/tea_cash_holders.json`). Unauthorized requests are blocked automatically.
2. **Lump-Sum Top-Up (`Cash_Given`):** Records ₹500 / ₹1,000 given to a lead. If that person still has an unaccounted/remaining wallet balance (`> 0`), new top-ups are blocked until they account for the pending balance (unless boss explicitly overrides with `allowExtra`).
3. **Time-Slot Expense Tracking (`Expense_Spent`):** Tags expenses by `Morning`, `Afternoon`, `Evening`, `Night`, or `Lump-Sum` and calculates Running Balance (`Total Given - Total Spent = Balance`).
4. **Emergency Site Material from Tea Cash (`Site_Material_Bill`):** When contractor/owner materials run out on site and the lead buys urgent items using tea cash, **1 command updates 2 sheets automatically**:
   - Deducts from the lead's Tea Cash Wallet (`Site_Tea_Expense_Log`).
   - Logs a `Pending` recovery bill in `Site_Bills_Log` (`Paid Out By: Tea Cash (Lead)`, `Bill Owed By: Contractor / House Owner`).

---

### 6. 🧾 Site Bills, Payer Tagging & Collection (`Site_Bills_Log`)
* Tracks **Paid Out By** (`Owner`, `Contractor`, `Self`, `Tea Cash (...)`) vs **Bill Owed By** (`Contractor`, `House Owner`, `Self`).
* Full CRUD: `recordSiteBill`, `updateBillCollection` (`Pending` ➔ `Received`), `querySiteBillsAndBalances`, `fetchSiteBills` (dispatches bill images), `deleteSiteBill`.

---

### 7. 🏗️ 3 Work Types & Live Profit Tracker (`Sites_Master_Profit`, `Site_Payments_Received_Log`)
Supports all 3 business work models via `manageSiteMaster` & `getSiteProfitReport`:
1. **`Sqft_Contract`:** Builder/Engineer sq.ft rate (`Sqft_Area × Sqft_Rate`).
2. **`Daily_Salary`:** Local 1–2 day repair/maintenance work billed by per-day salary/bill amount.
3. **`Fixed_LumpSum`:** Fixed total package (e.g., ₹20,000) with **`Material_Paid_By`**:
   - `Buyer`: Contractor/Owner supplies material (`Net Profit = Fixed Budget - Labor - Tea`).
   - `Self`: We buy materials (`Material_Cost_By_Us` auto-deducts from `Site_Bills_Log` where `Bill Owed By = Self`).
* **Half-Day Consistent Labor Formula:** Counts `*Present*` at `1.0x` and `*Half*` at `0.5x` in `Sites_Master_Profit`, matching `Weekly_Salary_Settlement`.
* **Staged Payments (`recordSitePayment`):** Records contractor stage payments with multi-site split confirmation.

---

### 8. 👑 Live Behavior Rules (`manageLiveBehaviorRule`, `!rule`, `!rules`)
* Add, list, delete, or clear custom AI rules directly via WhatsApp voice/text without editing code (`adminRulesManager.js`).

---

## 📊 2. Verified Google Sheet Schemas (`1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc`)

* **`Site_Tea_Expense_Log` (11 Columns A–K):**  
  `Date | Entry_Type | Category | Time_Slot | Site_Name | Tea_Cash_Holder | Labor_Count | Workers_List | Cash_Given_INR | Expense_Spent_INR | Notes`
* **`Sites_Master_Profit` (20 Columns A–T):**  
  `Site_Name | Work_Type | Engineer_Contractor | Sqft_Area | Sqft_Rate | Fixed_Budget_Amount | Material_Paid_By | Total_Contract_Amount | Electrical_Labor_Cost | Plumbing_Labor_Cost | Other_Labor_Cost | Total_Labor_Cost | Tea_Expense | Material_Cost_By_Us | Net_Profit | Profit_Percent | Status | Amount_Received | Balance_Receivable | Cash_Balance_On_Site`
* **`Tools_Tracking_Log` (8 Columns A–H):**  
  `Date | Site_Name | Responsible_Person | Tool_Name | Quantity | Status | Return_Date | Notes`
* **`Site_Bills_Log` (12 Columns A–L):**  
  `Date | Site Name | Worker | Paid Out By | Bill Owed By | Bill Amount | Collection Status | Received Date | Bill Details | Bill Image Link | Drive File ID | Logged At`
* **`Daily_Attendance_Site_Log` (8 Columns A–H):**  
  `Date | Labor ID | Name | Site | Salary | Attendance | Advance | Work_Type`
* **`Weekly_Salary_Settlement` (10 Columns A–J):**  
  `Week Period | Labor ID | Name | Days Worked | Salary | Gross Salary | Total Advance | Net Salary | Payment Status | Paid Date`

---

## 👥 3. Registered Arasan Team (`plumbingElectricalPersona.js`)

| ID | Name | Role | Phone |
| :---: | :--- | :--- | :--- |
| **1** | Prabhu (பிரபு) | Fitter | 9600310448 |
| **2** | Pandi (பாண்டி) | Fitter | 8695410060 |
| **3** | Paal Pandi (பால் பாண்டி) | Helper | 8098287117 |
| **4** | Sanjay (சஞ்சய்) | Fitter | 7708123560 |
| **5** | Easwaren (ஈஸ்வரன்) | Helper | 8072842592 |
| **6** | Vicky (விக்கி) | Fitter | 9043205943 |
| **8** | Suresh (சுரேஷ்) | Helper | 8072239594 |
| **9** | Kumareson (குமரேசன்) | Fitter | 7010124382 |
| **10** | Aswin (அஸ்வின்) | Helper | 9159779787 |
| **11** | Muthu (முத்து) | Fitter | 6380895983 |
| **12** | Dhilip (திலீப்) | Supervisor | 8883332499 |

---

## ⚡ 4. Quick Switching & Sample WhatsApp Prompts

* **Switch to Arasan Mode:** Send `!mode plumber` or `switch to plumber`
* **Tools Checkout:** *"பொன்மேனி சைட்டுக்கு 1 Drilling Machine, 2 கடப்பாறை சஞ்சய் எடுத்துட்டு போறாரு"*
* **Tea Wallet Top-Up:** *"விக்கிக்கு ₹500 டீ காசு போட்டுட்டேன்"*
* **Tea Expense:** *"விக்கி: பொன்மேனி மார்னிங் டீ ₹80, ஈவினிங் டீ ₹70"*
* **Emergency Material from Tea Cash:** *"பொன்மேனி சைட்ல 2 பெண்ட் தீர்ந்துருச்சு, விக்கி கிட்ட இருந்த டீ காசுல ₹220 கொடுத்து வாங்கிட்டோம், கான்ட்ராக்டர் பில்லு"*
* **3 Work Types:**
  - *"புது சைட்: பொன்மேனி, இன்ஜினியர் ராமச்சந்திரன், 1500 sq.ft, ரேட் ₹120"*
  - *"சில்லறை வேலை: கே.புதூர் முருகன் வீடு, 2 நாள் சம்பள வேலை, பில் ₹4,500"*
  - *"அண்ணா நகர் பாத்ரூம் ஒர்க் ₹20,000 பிக்ஸ்டு, மெட்டீரியல் நம்மளுது"*
