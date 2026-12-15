# SoloDeveloper.pro — WhatsApp Outreach & Agentic AI Playbook

**Owner:** Suresh Kumar (Full-Stack Developer & AI-Automation Expert)  
**Office Address:** Plot No. 14, Tholkappiyar Cross Street, S. Alangkulam (Near Chakra Oil Mill, Sellur to Kulamangalam Main Road), Madurai  
**WhatsApp:** `+91 93615 99097` | **Website:** `https://solodeveloper.pro`  
**Live Server (GCP VM):** `https://wa.34.131.44.146.sslip.io` *(migrated from Render; `.baileys_auth` persists on disk)*

---

## 1. WhatsApp Outreach Templates

### A. Without Website Template (e.g., *DP Builders*, *Medha Construction*)

```text
Hi {Business Name} 👋

I’m *Suresh Kumar*, Full-Stack Developer & AI-Automation Expert from Madurai (SoloDeveloper.pro).
I came across *{Business Name}* on Google Maps — great to see your *{Rating}★ rating and {Reviews} review(s)*! I noticed you don’t have a website yet, while most builders today try to manage their site & office workflow manually on WhatsApp.

From working with construction firms, I see the same bottlenecks slowing down growth:

⚡ *No website = lost trust* – Clients check online before calling; without a professional digital presence, good leads go to competitors.
⚡ *Manual quotes & follow-ups* – Spending hours every day answering the same client questions.
⚡ *Scattered site tracking* – Labor attendance, materials, and project photos lost across chats and spreadsheets.
⚡ *Tool-switching headaches* – Hesitating to adopt automation because you don’t want to replace your existing Excel or accounting software.

*AI Adoption for Your Business — How SoloDeveloper Helps {Business Name}:*

• *Custom High-Trust Website (Done For You)* – Acts as your 24/7 digital visiting card to showcase your work, build instant credibility, and convert more Google Maps visitors into clients. Zero design or tech knowledge needed — I build everything for you.
• *24/7 AI Lead & Inquiry Assistant* – Instantly replies to client inquiries on WhatsApp, shares quotes, qualifies budgets, and books site visits while you’re on-site.
• *Site & Office Ops on WhatsApp* – Manage site bills, labor attendance, and materials right inside WhatsApp, cutting daily admin time by ~30%.
• *Works With Your Existing Software* – Already using Excel, Tally, or other software? *No need to change anything* — just adopt AI right on top of the tools you already use.
• *On-Site Photo Vault* – Upload field photos directly and share organized progress updates with clients anytime.

💬 *Have questions or want a quick demo?*
Just chat right here — *Suresh’s AI WhatsApp Assistant* will reply immediately inside WhatsApp to clear all your doubts, or reply *YES* to book a quick 15-minute call.

Thanks & talk soon!
– *Suresh Kumar*, SoloDeveloper.pro
```

---

### B. With Website Template (e.g., *A2K Builders*, *Sri Ranga builders*)

```text
Hi {Business Name} 👋

I’m *Suresh Kumar*, Full-Stack Developer & AI-Automation Expert from Madurai (SoloDeveloper.pro).
I came across *{Business Name}* on Google Maps — great to see your *{Rating}★ rating and {Reviews} review(s)*, and your website ({Website}) looks solid!

Your website and Google Maps are already helping clients find you — the only gap is what happens when leads message or call while you’re busy on-site:

⚡ *Delayed replies on WhatsApp* – Leads find your business online and message you, and if replies take hours, they move on.
⚡ *Manual quotes & follow-ups* – Spending hours every day answering the same client questions.
⚡ *Scattered site tracking* – Labor attendance, materials, and project photos lost across chats and spreadsheets.
⚡ *Tool-switching headaches* – Hesitating to adopt automation because you don’t want to replace your existing Excel or accounting software.

*AI Adoption for Your Business — How SoloDeveloper Multiplies Your Results:*

• *24/7 AI Lead & Inquiry Assistant* – Turns your website & Google Maps traffic into booked clients with instant WhatsApp replies, quotes, and qualification 24/7.
• *Site & Office Ops on WhatsApp* – Manage site bills, labor attendance, and materials right inside WhatsApp, cutting daily admin time by ~30%.
• *Works With Your Existing Software* – Already using Excel, Tally, or other software? *No need to change anything* — just adopt AI right on top of the tools you already use.
• *On-Site Photo Vault* – Upload field photos directly and share organized progress updates with clients anytime.

💬 *Have questions or want a quick demo?*
Just chat right here — *Suresh’s AI WhatsApp Assistant* will reply immediately inside WhatsApp to clear all your doubts, or reply *YES* to book a quick 15-minute call.

Thanks & talk soon!
– *Suresh Kumar*, SoloDeveloper.pro
```

---

## 2. Agentic AI Behavior & Guardrails

1. **Default Language (Tamil + English Business Terms):**
   - Short/opening messages (`Hi`, `Hello`, `Good morning`, `Yes`, `Ok`, `Demo`) ALWAYS stay in Tamil script (`தமிழ்`) with English business/tech terms (`AI`, `Automation`, `Business`, `Builder`, `Website`, `WhatsApp`, `Demo`, `Excel`, `Tally`).
   - Switches to full English only when the customer writes a clear multi-word English sentence.
2. **Outreach Context Awareness & Persona Lock:**
   - Every `Prospects` sheet lead is hard-locked to `dev` mode (`SoloDeveloper.pro Sales OS`).
   - Stale Taj Hotel / Wholesale / Danam chat history is automatically cleared before replying.
   - AI receives the prospect's Business Name, Website status, Stage, and Outreach Summary so it never asks *"What kind of business are you running?"* and never pitches a new website to `With Website` leads.
3. **Autonomous Follow-Ups (`09:30 AM – 08:30 PM IST`):**
   - **2-Hour Mid-Chat Drop-Off Nudge:** If a builder stops replying mid-chat (and isn't `Call booked` / `Rejected`), sends 1 natural human-like check-in after 2 hours (24h anti-spam cooldown):
     > *"Hi {Business Name} 👋 Sir, looks like you stepped away while we were chatting — totally understand site work gets busy! If you have any other doubts or questions, just drop them here and I’ll clear them right away."*
   - **Multi-Day Sequence:** Automatically advances `Cold outreach` → `Follow up 1` (+3 days) → `Follow up 2` (+4 days) → `Follow up 3` (+7 days) based on `Next follow-up date`.
4. **Autonomous CRM Sync (`solo dev lead gen` → `Prospects`):**
   - Automatically fills `Channel used`, `Contacted Date`, `Stage`, `pain point`, `Ticket size`, `Deal value`, `Need`, `Objection Reason`, and `Next follow-up date`.
   - `bookStrategyDemo` deterministically updates `Stage` → `Call booked`.
5. **Packages & Real Limits:**
   - **Starter (`₹9,999`):** Basic Website, Contact Form, SEO & Front-End WhatsApp AI Customer Support.
   - **Pro (`₹24,999`):** Premium Business Website, SEO, Customer WhatsApp AI, Backend Daily Attendance & AI Photo/Document Vault.
   - **Enterprise (`₹49,999`):** Everything in Pro + Full Business Automation (Tally Prime / Zoho Books / Excel Sync, Site Stocks, Machines Handling, Customer Payment Invoice & Reminders).
   - **Milestone Split (if requested):** 50% advance to start, 50% on delivery. Never promises guaranteed ad lead counts or native mobile apps.

---

## 3. Tested Sandbox Conversation Examples

### Scenario 1: Without Website — Price Objection (*Dp builders*)
* **Builder:** `Hi`
  * **AI:** `Hi! வணக்கம் Dp builders. நாங்கள் அனுப்பியிருந்த Custom Website, WhatsApp AI Lead Assistant மற்றும் Business Automation தகவல்களைப் பார்த்திருப்பீர்கள் என்று நினைக்கிறேன். இதில் உங்களுக்கு Website பற்றி அல்லது WhatsApp AI Automation பற்றி ஏதேனும் கேள்விகள் இருக்கிறதா?`
* **Builder:** `Website ethukku bro, Google Maps la already leads varuthu`
  * **AI:** `முழுமையாகப் புரிந்துகொள்கிறேன் சார். Google Maps மூலம் Leads வருவது உங்கள் Business-க்கு ஒரு பெரிய Plus. ஆனால், ஒரு Professional Website இருந்தால், உங்கள் Projects-ன் Portfolio, Customer Testimonials, மற்றும் உங்கள் Construction Quality போன்றவற்றை தெளிவாகக் காட்டி, வரும் Leads-ஐ இன்னும் உறுதியான Customers-ஆக மாற்ற முடியும். தற்போது உங்களுக்கு வரும் Leads-ல் எத்தனை பேர் Website இல்லாததால் வேறு Builders-ஐ நாடுகிறார்கள் என்று தெரியுமா?`
* **Builder:** `Rate romba athigama irukku, 5000 ku website panni tharuveengala?`
  * **AI:** `சார், எங்கள் Starter Website Package ₹9,999-ல் தொடங்குகிறது. இதில் Basic Website, Contact Form, SEO மற்றும் Front-End WhatsApp AI Customer Support ஆகியவை அடங்கும். ₹5,000-க்கு Website செய்ய முடியாது, ஏனெனில் நாங்கள் Custom Design, Performance மற்றும் AI Integration போன்றவற்றுக்கு முக்கியத்துவம் கொடுக்கிறோம்...`

### Scenario 2: With Website — Skeptical Builder (*A2K Builders*)
* **Builder:** `Yaar neenga? En number epdi kedaichuthu?`
  * **AI:** `Hi! நான் SoloDeveloper.pro-வில் இருந்து Autonomous AI Sales Assistant. உங்கள் Google Maps profile மற்றும் website-ல் (a2kbuilders.com) இருந்து உங்கள் contact details கிடைத்தது. உங்கள் A2K Builders-க்கு WhatsApp AI Lead Assistant, Site & Office Automation பற்றி நாங்கள் அனுப்பிய தகவலில், உங்களுக்கு என்ன சந்தேகம் உள்ளது அல்லது எந்தப் பகுதியை பற்றி மேலும் தெரிந்து கொள்ள விரும்புகிறீர்கள்?`
* **Builder:** `Oh okay, ippo website irukku, WhatsApp AI epdi work aagum?`
  * **AI:** `உங்கள் Website இருப்பது நல்லது. எங்கள் WhatsApp AI, உங்கள் வாடிக்கையாளர் கேள்விகளுக்கு 24/7 தானாகவே பதிலளிக்கும், மேலும் Site-ல் நடக்கும் வேலைகள், பில்கள், ஸ்டாக் போன்ற Office Operations-ஐயும் WhatsApp மூலமாகவே automate செய்யும். தற்போது, உங்கள் வாடிக்கையாளர்களிடமிருந்து வரும் WhatsApp inquiries-ஐ உங்கள் டீம் எப்படி கையாள்கிறது?`

### Scenario 3: Tamil Voice Notes from Site Supervisors (*Banyan Engineering*)
* **Builder:** `Site supervisors Tamil voice note anuppuna AI purinjikittu Excel la update pannuma?`
  * **AI:** `கண்டிப்பாக சார்! எங்கள் AI சிஸ்டம் சைட் சூப்பர்வைசர்கள் அனுப்பும் தமிழ் வாய்ஸ் நோட்களைப் புரிந்துகொண்டு, அதை தானாகவே Excel-இல் அப்டேட் செய்யும். உங்கள் Construction Business-ல் வேறு என்னென்ன வேலைகளை Automation செய்ய விரும்புகிறீர்கள்?`

### Scenario 4: Local Madurai Office Visit (*Lakshmi Builders*)
* **Builder:** `Neenga Madurai la enga irukeenga? Exact address sollunga, naalaiku vanthu paakuren`
  * **AI:** `வணக்கம்! கண்டிப்பா, எங்கள் SoloDeveloper.pro அலுவலகம் Plot No. 14, Tholkappiyar Cross Street, S. Alangkulam (Near Chakra Oil Mill, Sellur to Kulamangalam Main Road), Madurai என்ற முகவரியில் உள்ளது. நாளைக்கு நீங்கள் வருவதற்கு முன், எங்கள் Website, WhatsApp AI அல்லது Site Operations Automation பற்றி உங்களுக்கு இருக்கும் சந்தேகங்களை இங்கே கேட்கலாம்.`

### Scenario 5: Demo Link Request (*SB Builders*)
* **Builder:** `Okay demo paakanum, link anuppunga`
  * **AI:** `கண்டிப்பா சார்! Demo பார்க்கலாம். நீங்கள் Construction Company-க்கான AI Automation System-ஐ உங்கள் போனில் நேரடியாக டெஸ்ட் செய்ய, இந்த Live Bot Sandbox Link-ஐ பயன்படுத்தலாம்: 1. Open *https://wa.34.131.44.146.sslip.io/demo* 2. Select the *Construction Company Bot* 3. Scan the QR code using WhatsApp → *Linked Devices* on your mobile to test it live!`

### Scenario 6: Full English Commercial Builder (*MAK Ventures*)
* **Builder:** `Hello, we are a commercial construction firm in Madurai. Can you explain how your system integrates with Zoho Books?`
  * **AI:** `Hello MAK Ventures! Great to connect with you. Our WhatsApp AI system integrates directly with Zoho Books via automated webhooks — when your team confirms an order, receives a payment, or updates a project milestone on WhatsApp, the AI instantly creates the corresponding invoice or payment entry in Zoho Books without manual data entry. Since you already have a website at makassets.in, are you looking to connect this Zoho Books sync primarily for customer invoices, or for tracking site expenses and bills?`

---

## 4. Google Sheet CRM (`solo dev lead gen` → `Prospects`)

* **Spreadsheet ID:** `1dQF6zWA3NrOt21gRQnDcCR6eKsGFZCvz3WEx80uLdrw`
* **Tab:** `Prospects` (`sheetId: 1687208303`, 432+ builder leads)
* **Columns Auto-Updated by AI:**
  * `Channel used`: `WhatsApp`
  * `Contacted Date`: `YYYY-MM-DD`
  * `Stage` *(Dropdown + Color-Coded, L2:L500)*: `Pending`, `Cold outreach` (Blue), `Follow up 1` / `Follow up 2` / `Follow up 3` (Amber), `Call booked` (Green), `Rejected` / `No WhatsApp` (Red), `Maybe later` (Purple)
  * `pain point`: Concise summary of customer's stated pain point
  * `Ticket size (Low / Med / High / Dream client)` *(Dropdown, N2:N500)*: `Low`, `Mid`, `Med`, `High`, `Dream client`
  * `Deal value` *(Dropdown, O2:O500)*: `10-20k`, `20-30k`, `30-50k`
  * `Need` *(Dropdown, P2:P500)*: `Website`, `Ai automation for Buissnes`, `Whatsapp agent`
  * `Objection Reason`: Reason if hesitant/declined
  * `Next follow-up date`: `YYYY-MM-DD`

---

## 5. Deployment & Operations Reference

* **Primary Host (GCP VM — 24×7, Persistent `.baileys_auth`):**
  * VM IP: `34.131.44.146` (`e2-medium`, 4 GB RAM)
  * Bot URL: `https://wa.34.131.44.146.sslip.io` (see [GCP_WHATSAPP_BOT_MIGRATION.md](GCP_WHATSAPP_BOT_MIGRATION.md))
  * Update & restart on GCP VM:
    ```bash
    cd ~/n8n-repo && git pull && cd whatsapp-gemini-assistant && docker compose up -d --build
    ```
* **Git Remotes:**
  * `origin`: `https://github.com/sureshkumar20133151-arch/n8n.git` (`main`)
  * `render-bot` *(legacy subtree mirror)*: `https://github.com/rosygopal123/whatsapp-bot-.git` (`main`)
* **Key Endpoints:**
  * `GET /healthz` — WhatsApp connection status
  * `GET /api/qr-data` — Live QR data URL
  * `POST /api/send-message` — Send WhatsApp message (`{ phone, message }`)
  * `POST /api/pa/outreach` — Run/dry-run outreach batch (`{ count, websiteFilter, targetBusiness, dryRun }`)
  * `POST /api/pa/followup-run` — Trigger/dry-run autonomous follow-up cycle (`{ dryRun, force }`)
* **Portfolio Projects Location:** `C:\Users\Suresh\Documents\Antigravity\Portfolio` (`3d portfolio`, `space portfoloio`, `uniqcraft-portfolio`)
