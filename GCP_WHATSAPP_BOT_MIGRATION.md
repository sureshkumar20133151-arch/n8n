# WhatsApp Bot (`whatsapp-gemini-assistant`) → GCP Migration Guide

This guide moves **`whatsapp-assistant-iqpi.onrender.com`** onto the existing **GCP VM** (`34.131.44.146`, `e2-medium`, 4 GB RAM) alongside n8n so WhatsApp runs **24×7 with zero Render sleep** and includes the **`MAGIZHINI STORE — Amazon Seller Assistant`** persona.

---

## 1. On GCP VM (SSH-in-browser) — Clone & Start Bot

```bash
# 1. Clone repo (or pull if already cloned)
cd ~
git clone https://github.com/sureshkumar20133151-arch/n8n.git n8n-repo
cd ~/n8n-repo/whatsapp-gemini-assistant

# 2. Create .env (copy values from Render Environment / local .env — NEVER commit to GitHub)
nano .env
# Required keys:
# PORT=10000
# GEMINI_API_KEY=...
# N8N_AMAZON_AGENT_WEBHOOK=https://34.131.44.146.sslip.io/webhook/magizhini-whatsapp-agent
# API_SECRET=... (if used)

# 3. Build & start container in background
docker compose up -d --build
docker compose logs -f --tail 30
```

---

## 2. Expose HTTPS via Existing Caddy (`~/n8n/Caddyfile`)

Add `wa.34.131.44.146.sslip.io` to `~/n8n/Caddyfile` (note `network_mode` or `extra_hosts` — using host gateway `172.17.0.1:10000` or `host.docker.internal:10000`):

```bash
cat << 'EOF' >> ~/n8n/Caddyfile

wa.34.131.44.146.sslip.io {
    reverse_proxy 172.17.0.1:10000
}
EOF

cd ~/n8n && docker compose restart caddy
```

*(Note: Ensure `~/n8n/docker-compose.yml` `caddy` service has `extra_hosts: ["host.docker.internal:host-gateway"]` or uses `172.17.0.1:10000` and the host binds `0.0.0.0:10000` or `172.17.0.1:10000` — if `127.0.0.1:10000` is blocked from Docker bridge, change `ports` in `whatsapp-gemini-assistant/docker-compose.yml` to `"172.17.0.1:10000:10000"` or join the `n8n_default` Docker network.)*

---

## 3. Scan QR & Switch to Amazon Seller Mode

1. Open **`https://wa.34.131.44.146.sslip.io`**
2. Scan the WhatsApp QR once (`.baileys_auth` persists on disk across restarts).
3. Click **Switch** on **`📦🛒 MAGIZHINI STORE — Amazon Seller Assistant`**.
4. Once verified live, update the `/api/send-message` URL in n8n workflows `OsWB2gIarz7piUyU` and `ULY4Ry3v5O1D4OCG` from `whatsapp-assistant-iqpi.onrender.com` to `https://wa.34.131.44.146.sslip.io/api/send-message`, and suspend the Render `whatsapp-assistant` service.
