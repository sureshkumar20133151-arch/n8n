/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  SoloDeveloper Super PA - Telegram Bot Service (Zero-Dependency HTTPS Bridge)
 *  Connects Suresh's 26-tool Super PA (Todoist + Budget Tracker + 432-Lead Sheet
 *  + Outreach Controller + Invoices + Notes) directly to Telegram 24/7.
 *  - Zero QR disconnects, Official Bot API, Inline Action Buttons, Voice & GPay!
 * ─────────────────────────────────────────────────────────────────────────────
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const sessionPersistence = require('./sessionPersistence');

const DATA_DIR = path.resolve(__dirname, 'data');
const AUTH_STORE_PATH = path.join(DATA_DIR, 'telegram_pa_auth.json');
const TG_KV_KEY = 'telegram_pa_auth_v1';

const MAIN_MENU_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '📋 Todoist Tasks', callback_data: 'cmd:todoist' },
      { text: '👤 Personal Works', callback_data: 'cmd:personal_works' }
    ],
    [
      { text: '📧 Gmail Inbox', callback_data: 'cmd:gmail' },
      { text: '💼 LinkedIn Queue', callback_data: 'cmd:linkedin' }
    ],
    [
      { text: '📸 Instagram', callback_data: 'cmd:instagram' },
      { text: '📘 Facebook', callback_data: 'cmd:facebook' }
    ],
    [
      { text: '💰 Budget Balance', callback_data: 'cmd:balance' },
      { text: '📇 My Contacts', callback_data: 'cmd:contacts' }
    ],
    [
      { text: '📊 Leads Summary', callback_data: 'cmd:leads' },
      { text: '🚀 Daily Briefing', callback_data: 'cmd:briefing' }
    ],
    [
      { text: '📤 Send 5 Outreach', callback_data: 'cmd:outreach5' },
      { text: '⏸️ Pause Outreach', callback_data: 'cmd:pause_outreach' }
    ],
    [
      { text: '▶️ Activate Outreach', callback_data: 'cmd:activate_outreach' },
      { text: '🔄 Reset Chat', callback_data: 'cmd:reset' }
    ]
  ]
};

class TelegramPaService {
  constructor() {
    this.gemini = null;
    this.pollingOffset = 0;
    this.isPolling = false;
    this.activeChatLocks = new Set();
    this.lastPhotoByChat = new Map();
    this.botInfo = null;
    this.mode = 'inactive'; // 'webhook' | 'polling' | 'inactive'
    this.lastError = null;
  }

  getToken() {
    const raw = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!raw) return '';
    // Extract valid BotFather token even if pasted with surrounding text/newlines/quotes
    const match = raw.match(/\b(\d{6,15}:[A-Za-z0-9_-]{20,})\b/);
    return match ? match[1] : raw.replace(/[\r\n"'\s]+/g, '');
  }

  isConfigured() {
    return Boolean(this.getToken());
  }

  loadAuthorizedChats() {
    const allowed = new Set();
    const envIds = (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
    envIds.forEach(id => allowed.add(String(id)));

    try {
      if (fs.existsSync(AUTH_STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_PATH, 'utf-8'));
        (parsed.chatIds || []).forEach(id => allowed.add(String(id)));
      }
    } catch (e) {
      console.warn('[TelegramPA] Auth load error:', e.message);
    }
    return allowed;
  }

  saveAuthorizedChat(chatId) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const existing = Array.from(this.loadAuthorizedChats());
      if (!existing.includes(String(chatId))) existing.push(String(chatId));
      const payload = { chatIds: existing, updatedAt: new Date().toISOString() };
      fs.writeFileSync(AUTH_STORE_PATH, JSON.stringify(payload, null, 2), 'utf-8');
      sessionPersistence.saveKvState(TG_KV_KEY, payload).catch(() => {});
      return true;
    } catch (e) {
      console.error('[TelegramPA] Auth save error:', e.message);
      return false;
    }
  }

  async restoreAuthorizedChatsFromDb() {
    try {
      const saved = await sessionPersistence.loadKvState(TG_KV_KEY);
      if (saved && Array.isArray(saved.chatIds) && saved.chatIds.length > 0) {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const merged = Array.from(new Set([...this.loadAuthorizedChats(), ...saved.chatIds.map(String)]));
        fs.writeFileSync(AUTH_STORE_PATH, JSON.stringify({ chatIds: merged, updatedAt: new Date().toISOString() }, null, 2), 'utf-8');
        console.log(`🐘 [TelegramPA] Restored ${merged.length} paired chat ID(s) from Neon DB.`);
      }
    } catch (e) {
      console.warn('[TelegramPA] Restore auth warning:', e.message);
    }
  }

  isAuthorized(chatId) {
    return this.loadAuthorizedChats().has(String(chatId));
  }

  apiCall(method, body = null) {
    const token = this.getToken();
    if (!token) return Promise.resolve({ ok: false, description: 'TELEGRAM_BOT_TOKEN not set' });

    return new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : null;
      const headers = { 'User-Agent': 'SoloDev-Telegram-PA/1.0' };
      if (payload) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }

      const req = https.request(`https://api.telegram.org/bot${token}/${method}`, {
        method: payload ? 'POST' : 'GET',
        headers,
        family: 4, // Force IPv4 on cloud containers (prevents Node 20 IPv6 AggregateError)
        timeout: 35000
      }, (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data || '{}'));
          } catch {
            resolve({ ok: false, description: `HTTP ${res.statusCode}: ${data.slice(0, 180)}`, raw: data });
          }
        });
      });

      req.on('error', (err) => {
        const msg = err?.message || err?.code || (Array.isArray(err?.errors) ? err.errors.map(x => x.message || x.code).filter(Boolean).join('; ') : '') || String(err);
        reject(new Error(msg || 'HTTPS request failed'));
      });
      req.on('timeout', () => req.destroy(new Error('Telegram API timeout')));
      if (payload) req.write(payload);
      req.end();
    });
  }

  downloadFileBuffer(fileId) {
    return new Promise(async (resolve, reject) => {
      try {
        const fileRes = await this.apiCall('getFile', { file_id: fileId });
        if (!fileRes.ok || !fileRes.result?.file_path) {
          return reject(new Error(fileRes.description || 'Failed to get Telegram file path'));
        }
        const token = this.getToken();
        const fileUrl = `https://api.telegram.org/file/bot${token}/${fileRes.result.file_path}`;
        https.get(fileUrl, { family: 4, timeout: 20000 }, (res) => {
          const chunks = [];
          res.on('data', d => chunks.push(d));
          res.on('end', () => resolve({ buffer: Buffer.concat(chunks), filePath: fileRes.result.file_path }));
        }).on('error', reject);
      } catch (err) {
        reject(err);
      }
    });
  }

  async sendMessage(chatId, text, extra = {}) {
    const cleanText = (text || '').toString().trim();
    if (!cleanText) return { ok: false };

    // Split long messages cleanly under Telegram's 4096-char limit
    const chunks = [];
    for (let i = 0; i < cleanText.length; i += 3900) {
      chunks.push(cleanText.slice(i, i + 3900));
    }

    let lastRes = null;
    for (let idx = 0; idx < chunks.length; idx++) {
      const isLast = idx === chunks.length - 1;
      const body = {
        chat_id: chatId,
        text: chunks[idx],
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
        ...(isLast ? extra : {})
      };
      let res = await this.apiCall('sendMessage', body).catch(e => ({ ok: false, description: e.message }));
      // If Markdown fails due to unmatched * or _, retry cleanly as plain text
      if (!res.ok && /parse entities|can't parse/i.test(res.description || '')) {
        delete body.parse_mode;
        res = await this.apiCall('sendMessage', body).catch(e => ({ ok: false, description: e.message }));
      }
      lastRes = res;
    }
    return lastRes;
  }

  async sendTyping(chatId) {
    await this.apiCall('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  }

  async notifyAuthorizedUsers(text) {
    if (!this.isConfigured()) return;
    const ids = Array.from(this.loadAuthorizedChats());
    for (const id of ids) {
      await this.sendMessage(id, text).catch(() => {});
    }
  }

  async start(geminiService, attempt = 1) {
    this.gemini = geminiService;
    if (!this.isConfigured()) {
      console.log('ℹ️ [TelegramPA] TELEGRAM_BOT_TOKEN not set — Telegram PA disabled.');
      this.mode = 'inactive';
      return;
    }

    this.lastError = null;
    const me = await this.apiCall('getMe').catch(e => ({ ok: false, description: e.message }));
    if (!me.ok) {
      this.lastError = me.description || `getMe failed (status: ${me.error_code || 'unknown'})`;
      console.error(`❌ [TelegramPA] Telegram getMe failed (attempt ${attempt}):`, this.lastError);
      if (attempt < 3) {
        setTimeout(() => this.start(geminiService, attempt + 1).catch(() => {}), 10000);
      }
      return;
    }
    this.botInfo = me.result;
    console.log(`🤖 [TelegramPA] Bot verified: @${this.botInfo.username} (${this.botInfo.first_name})`);
    await this.restoreAuthorizedChatsFromDb();

    const isRender = Boolean(process.env.RENDER === 'true' || process.env.RENDER_EXTERNAL_URL);
    const webhookBase = (process.env.TELEGRAM_WEBHOOK_URL || process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || (isRender ? 'https://wa.34.131.44.146.sslip.io' : '')).replace(/\/+$/, '');

    if (webhookBase && process.env.TELEGRAM_POLLING !== 'true') {
      const webhookUrl = `${webhookBase}/webhook/telegram`;
      const hookPayload = {
        url: webhookUrl,
        allowed_updates: ['message', 'callback_query']
      };
      if (process.env.TELEGRAM_WEBHOOK_SECRET) {
        hookPayload.secret_token = process.env.TELEGRAM_WEBHOOK_SECRET;
      }
      const setRes = await this.apiCall('setWebhook', hookPayload).catch(e => ({ ok: false, description: e.message }));
      if (setRes.ok) {
        this.mode = 'webhook';
        console.log(`📡 [TelegramPA] Webhook registered: ${webhookUrl}`);
      } else {
        console.warn('⚠️ [TelegramPA] setWebhook failed, falling back to polling:', setRes.description);
        this.startPolling();
      }
    } else {
      await this.apiCall('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
      this.startPolling();
    }

    this.startAgenticAutopilot();
  }

  startAgenticAutopilot() {
    if (this.autopilotStarted || process.env.TELEGRAM_AUTOPILOT === 'false' || !this.isConfigured()) return;
    this.autopilotStarted = true;
    console.log('🤖 [TelegramPA] Agentic Autopilot active (Morning Briefing 8:30 AM IST + Smart Email Watcher)');

    const initialTimer = setTimeout(() => {
      this.runAutopilotTick().catch(e => console.warn('[TelegramPA Autopilot]:', e.message));
    }, 45000);
    if (typeof initialTimer.unref === 'function') initialTimer.unref();

    const loopTimer = setInterval(() => {
      this.runAutopilotTick().catch(e => console.warn('[TelegramPA Autopilot]:', e.message));
    }, 15 * 60 * 1000);
    if (typeof loopTimer.unref === 'function') loopTimer.unref();
  }

  async runAutopilotTick() {
    if (!this.isConfigured() || this.loadAuthorizedChats().size === 0) return;

    const solodevPa = require('./solodevPersonalAssistant');
    const gmailService = require('./gmailService');
    const store = solodevPa.loadStore();
    if (!store.autopilotEnabled) return;

    // 1. Daily 8:30 AM IST Executive Briefing (runs once per IST day at/after 08:30)
    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const pad = n => String(n).padStart(2, '0');
    const todayIst = `${nowIst.getFullYear()}-${pad(nowIst.getMonth() + 1)}-${pad(nowIst.getDate())}`;
    const istMinutes = nowIst.getHours() * 60 + nowIst.getMinutes();

    if (istMinutes >= 8 * 60 + 30 && store.lastBriefingDate !== todayIst) {
      store.lastBriefingDate = todayIst;
      solodevPa.saveStore(store);
      const briefText = await solodevPa.buildProactiveMorningBriefingText().catch(() => '');
      if (briefText) {
        await this.notifyAuthorizedUsers(briefText);
      }
    }

    // 2. Smart Urgent Email Watcher (alerts only on NEW non-automated unread emails)
    if (gmailService.isConfigured()) {
      const listRes = await gmailService.listMessages({ query: 'in:inbox is:unread', maxResults: 10 }).catch(() => null);
      const msgs = listRes?.messages || [];
      if (msgs.length === 0) return;

      const seenSet = new Set(store.seenEmailIds || []);
      // First-run seed: record current unread IDs silently so we never flood old emails
      if (seenSet.size === 0) {
        store.seenEmailIds = msgs.map(m => m.id).slice(0, 200);
        solodevPa.saveStore(store);
        return;
      }

      const freshImportant = [];
      for (const m of msgs) {
        if (seenSet.has(m.id)) continue;
        seenSet.add(m.id);
        const fromLower = (m.from || '').toLowerCase();
        const isBulk = /(no-?reply|notifications?@|mailer-daemon|newsletter|promotions|digest@|updates?@)/i.test(fromLower);
        if (!isBulk) freshImportant.push(m);
      }

      store.seenEmailIds = Array.from(seenSet).slice(-200);
      solodevPa.saveStore(store);

      for (const m of freshImportant.slice(0, 3)) {
        const alertText = [
          '📩 *New Email Alert*',
          `• *From:* ${m.from}`,
          `• *Subject:* ${m.subject}`,
          m.snippet ? `• *Preview:* ${m.snippet.slice(0, 160)}` : '',
          '',
          `_Reply "Read email ${m.id}" or "Draft reply to ${(m.from || '').split('<')[0].trim()}"!_`
        ].filter(Boolean).join('\n');
        await this.notifyAuthorizedUsers(alertText);
      }
    }
  }

  startPolling() {
    if (this.isPolling || !this.isConfigured()) return;
    this.isPolling = true;
    this.mode = 'polling';
    console.log('🔄 [TelegramPA] Long polling started...');

    const poll = async () => {
      while (this.isPolling) {
        try {
          const res = await this.apiCall('getUpdates', {
            offset: this.pollingOffset,
            timeout: 25,
            allowed_updates: ['message', 'callback_query']
          });
          if (res.ok && Array.isArray(res.result)) {
            for (const upd of res.result) {
              this.pollingOffset = Math.max(this.pollingOffset, (upd.update_id || 0) + 1);
              this.processUpdate(upd).catch(err => console.error('[TelegramPA Poll Error]:', err.message));
            }
          } else if (res.error_code === 409) {
            console.warn('⚠️ [TelegramPA] 409 Conflict (another instance active) — pausing local polling.');
            this.isPolling = false;
            break;
          }
        } catch (err) {
          await new Promise(r => setTimeout(r, 3000));
        }
      }
    };
    poll();
  }

  handleWebhook(req, res) {
    if (process.env.TELEGRAM_WEBHOOK_SECRET) {
      const hdr = req.headers['x-telegram-bot-api-secret-token'] || '';
      if (hdr !== process.env.TELEGRAM_WEBHOOK_SECRET) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Invalid Telegram secret token' }));
      }
    }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      try {
        const update = JSON.parse(body || '{}');
        this.processUpdate(update).catch(err => console.error('[TelegramPA Webhook Error]:', err.message));
      } catch (e) {
        console.warn('[TelegramPA Webhook Parse Error]:', e.message);
      }
    });
  }

  async processUpdate(update) {
    if (!update || !this.gemini) return;

    // 1. Handle Inline Button Clicks
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message?.chat?.id;
      await this.apiCall('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
      if (!chatId) return;

      if (!this.isAuthorized(chatId)) {
        return this.sendMessage(chatId, '🔒 Unauthorized. Send `/pair <last 4 digits of owner phone>` to authorize.');
      }

      const cmdMap = {
        'cmd:todoist': 'Show all my active Todoist tasks',
        'cmd:personal_works': 'Show all my pending Personal Works from Personal Works workflow',
        'cmd:gmail': 'Check my Gmail connection status and show my latest unread or inbox emails',
        'cmd:linkedin': 'Show my Scheduled LinkedIn Post Queue summary and pending ideas',
        'cmd:instagram': 'Check my Instagram connection status and show my recent Instagram posts',
        'cmd:facebook': 'Check my Facebook Page connection status and show my recent Facebook posts',
        'cmd:balance': 'Check my Budget Tracker balance and monthly summary',
        'cmd:contacts': 'List my saved Personal Contacts and total synced WhatsApp contacts count',
        'cmd:leads': 'Give me the Prospects summary from solo dev lead gen Google Sheet',
        'cmd:briefing': 'Give me my full daily briefing',
        'cmd:outreach5': 'Send outreach to the next 5 Pending leads from solo dev lead gen sheet',
        'cmd:pause_outreach': 'Pause outreach workflow',
        'cmd:activate_outreach': 'Activate outreach workflow'
      };

      if (cq.data === 'cmd:reset') {
        this.gemini.resetHistory(`tg_${chatId}`);
        return this.sendMessage(chatId, '🔄 Telegram PA conversation memory cleared!', { reply_markup: MAIN_MENU_KEYBOARD });
      }

      const promptText = cmdMap[cq.data];
      if (promptText) {
        return this.runAiTurn(chatId, promptText, null);
      }
      return;
    }

    // 2. Handle Standard Messages (Text, Voice, Photo)
    const msg = update.message;
    if (!msg || !msg.chat?.id) return;

    const chatId = msg.chat.id;
    const text = (msg.text || msg.caption || '').trim();

    // Pairing command: `/pair 9097` or `/start 9097` (last 4 digits of OWNER_PHONE)
    const ownerPhone = (process.env.OWNER_PHONE || '919361599097').replace(/\D/g, '');
    const expectedCode = ownerPhone.slice(-4);
    const pairMatch = text.match(/^\/(?:pair|start)\s+(\d{4})$/i);
    if (pairMatch) {
      if (pairMatch[1] === expectedCode) {
        this.saveAuthorizedChat(chatId);
        return this.sendMessage(
          chatId,
          `✅ *Authorized, Suresh!*\n\nYour *SoloDeveloper Super PA + Budget Tracker* is now connected 24/7 on Telegram (Zero QR disconnects!).\n\nTap any quick action below or send text, voice notes, or GPay/bill photos:`,
          { reply_markup: MAIN_MENU_KEYBOARD }
        );
      }
      return this.sendMessage(chatId, '❌ Invalid pairing code.');
    }

    if (!this.isAuthorized(chatId)) {
      return this.sendMessage(
        chatId,
        '🔒 *SoloDeveloper Private Personal Assistant*\n\nSend `/pair <last 4 digits of owner phone>` to authorize this Telegram account.'
      );
    }

    // Quick slash commands
    if (/^\/(start|menu|help)$/i.test(text)) {
      return this.sendMessage(
        chatId,
        '🧠 *SoloDeveloper Super PA + Budget Tracker*\n\nSend any text, voice note, or GPay/bill photo — or use a quick action below:',
        { reply_markup: MAIN_MENU_KEYBOARD }
      );
    }

    if (/^\/reset$/i.test(text)) {
      this.gemini.resetHistory(`tg_${chatId}`);
      return this.sendMessage(chatId, '🔄 Conversation memory cleared!', { reply_markup: MAIN_MENU_KEYBOARD });
    }

    const slashAlias = {
      '/todoist': 'Show all my active Todoist tasks',
      '/personal': 'Show all my pending Personal Works from Personal Works workflow',
      '/gmail': 'Check my Gmail connection status and show my latest unread or inbox emails',
      '/linkedin': 'Show my Scheduled LinkedIn Post Queue summary and pending ideas',
      '/ig': 'Check my Instagram connection status and show my recent Instagram posts',
      '/fb': 'Check my Facebook Page connection status and show my recent Facebook posts',
      '/contacts': 'List my saved Personal Contacts and synced WhatsApp contacts count',
      '/balance': 'Check my Budget Tracker balance and monthly summary',
      '/leads': 'Give me the Prospects summary from solo dev lead gen Google Sheet',
      '/briefing': 'Give me my full daily briefing',
      '/autopilot': 'Check my Agentic Autopilot status (morning briefing and email watcher)',
      '/autopilot on': 'Enable Agentic Autopilot',
      '/autopilot off': 'Disable Agentic Autopilot'
    }[text.toLowerCase()];

    // Handle Voice / Audio / Photo downloads
    let mediaPayload = null;
    let publicPhotoNote = '';
    try {
      if (msg.voice) {
        const { buffer } = await this.downloadFileBuffer(msg.voice.file_id);
        mediaPayload = { mimetype: msg.voice.mime_type || 'audio/ogg', data: buffer.toString('base64'), isAudio: true };
      } else if (msg.audio) {
        const { buffer } = await this.downloadFileBuffer(msg.audio.file_id);
        mediaPayload = { mimetype: msg.audio.mime_type || 'audio/mpeg', data: buffer.toString('base64'), isAudio: true };
      } else if (Array.isArray(msg.photo) && msg.photo.length > 0) {
        const largest = msg.photo[msg.photo.length - 1];
        const { buffer } = await this.downloadFileBuffer(largest.file_id);
        mediaPayload = { mimetype: 'image/jpeg', data: buffer.toString('base64'), isImage: true };
        try {
          const igSvc = require('./instagramService');
          const saved = igSvc.saveUploadedMediaBuffer(buffer, 'jpg');
          if (saved.publicUrl && saved.isPublicHttps) {
            this.lastPhotoByChat.set(String(chatId), { publicUrl: saved.publicUrl, savedAt: Date.now() });
            if (this.lastPhotoByChat.size > 50) {
              const oldest = this.lastPhotoByChat.keys().next().value;
              this.lastPhotoByChat.delete(oldest);
            }
            publicPhotoNote = `\n[TELEGRAM_PHOTO_PUBLIC_URL: ${saved.publicUrl}]`;
          } else {
            publicPhotoNote = '\n[TELEGRAM_PHOTO_ATTACHED_LOCAL: Server is running locally without public HTTPS URL; ask for a public imageUrl or deploy on Render to publish attached Telegram photos to Instagram/Facebook.]';
          }
        } catch {}
      }
    } catch (dlErr) {
      console.warn('[TelegramPA Media Download Error]:', dlErr.message);
    }

    if (!publicPhotoNote) {
      const recentPhoto = this.lastPhotoByChat.get(String(chatId));
      if (recentPhoto && (Date.now() - recentPhoto.savedAt) < 30 * 60 * 1000) {
        publicPhotoNote = `\n[RECENT_TELEGRAM_PHOTO_PUBLIC_URL: ${recentPhoto.publicUrl}]`;
      }
    }

    const finalPrompt = `${slashAlias || text}${publicPhotoNote}`.trim();
    if (!finalPrompt && !mediaPayload) return;

    return this.runAiTurn(chatId, finalPrompt, mediaPayload);
  }

  async runAiTurn(chatId, promptText, mediaPayload) {
    const lockKey = String(chatId);
    if (this.activeChatLocks.has(lockKey)) {
      return this.sendMessage(chatId, '⏳ Processing your previous command...');
    }

    this.activeChatLocks.add(lockKey);
    try {
      await this.sendTyping(chatId);
      const reply = await this.gemini.generateResponse(`tg_${chatId}`, promptText, mediaPayload, {
        isOwner: true,
        overrideMode: 'solodev_pa',
        platform: 'telegram'
      });
      await this.sendMessage(chatId, reply || '✅ Done!');
    } catch (err) {
      console.error('[TelegramPA AI Error]:', err.message);
      await this.sendMessage(chatId, `⚠️ Error: ${err.message}`);
    } finally {
      this.activeChatLocks.delete(lockKey);
    }
  }

  getStatus() {
    const token = this.getToken();
    return {
      configured: this.isConfigured(),
      tokenFormatValid: /^\d{6,15}:[A-Za-z0-9_-]{20,}$/.test(token),
      mode: this.mode,
      botUsername: this.botInfo?.username || null,
      authorizedChatsCount: this.loadAuthorizedChats().size,
      lastError: this.lastError
    };
  }
}

module.exports = new TelegramPaService();
