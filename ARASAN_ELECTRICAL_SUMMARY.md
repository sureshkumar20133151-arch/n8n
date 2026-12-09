# ⚡🔧 Arasan Electrical & Plumbing — Complete Session & Feature Summary

*(Synced with [`project/13_electrical_plumbing_whatsapp_agent/README.md`](file:///c:/Users/Suresh/Documents/Antigravity/5.%20N8n/project/13_electrical_plumbing_whatsapp_agent/README.md))*

**Date:** December 9, 2026  
**Live Bot:** [https://whatsapp-assistant-iqpi.onrender.com/](https://whatsapp-assistant-iqpi.onrender.com/) (`plumber` mode)  
**Google Sheet ID:** `1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc`

## ✅ Summary of All Implemented Arasan Electrical & Plumbing Features

1. **Site Photos & Drive Vault (`logSitePhotos`, `fetchSitePhotos`):**
   - AI stage classification (Roof Concrete, Wall Chasing, Bathroom Plumbing, Drainage, Main DB).
   - Saves to Google Drive + `Site_Photos_Log`; dispatches real photos back into WhatsApp DM/Group.
2. **4-Layer Anti-Old-Photo & GPS Proof Guard (`photoGuard.js` + `index.js`):**
   - SHA-256 duplicate photo detection (`data/photo_hashes.json`).
   - WhatsApp forwarded photo detection (`isForwarded` / `forwardingScore`).
   - Zero-dependency JPEG EXIF parser for Document photos (`DateTimeOriginal` + Google Maps GPS link).
   - Phone Camera / GPS Map Camera Watermark verification & screenshot rejection.
3. **Daily Attendance, Half-Day, Advance & Weekly Salary (`Daily_Attendance_Site_Log`, `Weekly_Salary_Settlement`):**
   - IST timezone (`Asia/Kolkata`) accuracy, `Electrical` vs `Plumbing` workType split, Present (1x) / Half Day (0.5x), full CRUD.
4. **Tools & Equipment Tracking (`Tools_Tracking_Log`):**
   - Checkout (`Out at Site`), Return (`Returned` / `Left at Site`), Pending/Missing tools query, auto EXIF GPS/time logging.
5. **Tea Cash Running Wallet + Designated Holder + Time Slots + Material Sync (`Site_Tea_Expense_Log` + `Site_Bills_Log`):**
   - `manageTeaCashHolder`: Restricts tea cash to authorized person(s) only (`data/tea_cash_holders.json`).
   - `Cash_Given` (₹500/₹1,000 top-up) vs `Expense_Spent` (`Morning`, `Afternoon`, `Evening`, `Night`) with running balance & unaccounted-balance block.
   - `Site_Material_Bill`: Buying emergency site material from tea cash deducts from the tea wallet AND automatically logs a `Pending` bill in `Site_Bills_Log` for Contractor/Owner recovery.
6. **Site Bills & Payer Tagging (`Site_Bills_Log`):**
   - Tracks `Paid Out By`, `Bill Owed By`, `Pending` vs `Received`, and bill photo archiving/dispatch.
7. **3 Work Types & Live Profit Tracker (`Sites_Master_Profit`, `Site_Payments_Received_Log`):**
   - `Sqft_Contract`, `Daily_Salary`, `Fixed_LumpSum` (`Buyer` vs `Self` material).
   - Half-day 0.5x consistent `SUMIFS` formulas, Net Profit (₹ & %), and multi-site staged payment splits.
8. **Live Rules (`!rule`, `!rules`, `manageLiveBehaviorRule`):**
   - Natural language behavior updates via WhatsApp.
9. **Tally Excluded from Arasan:**
   - `createTallyVoucher` removed from `plumbingElectricalPersona.js` per Suresh's instruction (Tally remains active only on `dhanam_internal` & `meenakshi_traders`).
