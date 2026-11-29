# Standalone WhatsApp AI Agent Switcher Website

Completely separate frontend website containing **only the 6 client industry WhatsApp Agents** (Wholesale Oil, Restaurant Biryani, Builder Construction, Electrical & Plumbing, Dhanam Internal Ops, Sri Meenakshi Traders) connected to your existing Render backend (`https://whatsapp-assistant-iqpi.onrender.com`). Internal Agency & Personal Assistant modes are excluded from this public/Vercel site.

## 1. Change Brand Name / Website Title
Edit `config.js` lines 9–17:
- `brandName`: Your new website/brand name
- `brandSubtitle`: Tagline
- `brandShortCode`: 2-letter logo badge
- `whatsappNumber`: Your WhatsApp number
- `agents`: Rename or reorder any WhatsApp agent card

## 2. Database Needed?
**No new database needed.** This static site calls your live Render API (`/api/persona`, `/api/channels`, `/api/qr-data`, `/api/restart`) with CORS enabled. Render keeps running untouched.

## 3. Deploy to Vercel / Custom GoDaddy Domain (Free)
1. Upload the `whatsapp-switcher-site` folder to Vercel (or push to a GitHub repo and import only `whatsapp-switcher-site` as Root Directory in Vercel).
2. In Vercel -> **Settings -> Domains**, add your GoDaddy domain and set the CNAME / A record shown by Vercel in GoDaddy DNS.
