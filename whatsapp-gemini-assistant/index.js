require('dotenv').config();
const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

process.on('uncaughtException', (err) => {
  console.error('🛡️ [UncaughtException Guard - Bot Kept Alive]:', err && err.message ? err.message : err);
});
process.on('unhandledRejection', (reason) => {
  console.error('🛡️ [UnhandledRejection Guard - Bot Kept Alive]:', reason && reason.message ? reason.message : reason);
});
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  Browsers
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const qrcodeTerminal = require('qrcode-terminal');
const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const GeminiService = require('./geminiService');
const adminRules = require('./adminRulesManager');
const personaManager = require('./personaManager');
const agentMetrics = require('./agentMetrics');
const wholesaleInventory = require('./wholesaleInventoryService');
const restaurantMenu = require('./restaurantMenuService');
const restaurantCart = require('./restaurantCartService');
const sessionPersistence = require('./sessionPersistence');
const arasanDb = require('./arasanDb');
const instagramService = require('./instagramService');
const channelControls = require('./channelControls');
const MultiSessionManager = require('./multiSessionManager');
const solodevPa = require('./solodevPersonalAssistant');
const telegramPa = require('./telegramPaService');
const gmailService = require('./gmailService');
const photoGuard = require('./photoGuard');
const googleDriveService = require('./googleDriveService');
const arasanMaterials = require('./arasanMaterialQuotationService');

const gemini = new GeminiService();
const multiSession = new MultiSessionManager(gemini);


const triggerPrefix = (process.env.TRIGGER_PREFIX || '!ai').toLowerCase();
const autoReplyDM = (process.env.AUTO_REPLY_DM || 'true').toLowerCase() === 'true';
const enableGroups = (process.env.ENABLE_GROUPS || 'true').toLowerCase() === 'true';
const botName = process.env.BOT_NAME || 'Gemini Assistant';
const PORT = process.env.PORT || 10000;

let latestQrDataUrl = null;
let isClientReady = false;
let currentStatus = 'Starting WhatsApp Baileys Engine...';
let sock = null;

// ============================================================
// LOOP PREVENTION, DEDUPLICATION & CONCURRENCY CONTROLS
// ============================================================
const sentByBotIds = new Set();
const processedMessageIds = new Set();
const activeChatLocks = new Set();
const recentBotReplies = new Map(); // remoteJid -> { text, timestamp }

function recordBotSentId(msgId) {
  if (!msgId) return;
  sentByBotIds.add(msgId);
  if (sentByBotIds.size > 2000) {
    const first = sentByBotIds.values().next().value;
    sentByBotIds.delete(first);
  }
}

function recordProcessedMessageId(msgId) {
  if (!msgId) return;
  processedMessageIds.add(msgId);
  if (processedMessageIds.size > 2000) {
    const first = processedMessageIds.values().next().value;
    processedMessageIds.delete(first);
  }
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
}

async function fetchUrlOpenGraphMetadata(text = '') {
  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (!urlMatch) return null;
  const targetUrl = urlMatch[0];

  try {
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
      },
      signal: AbortSignal.timeout(3500),
      redirect: 'follow'
    });
    if (!res.ok && res.status !== 200) return null;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);

    const title = decodeHtmlEntities(titleMatch ? titleMatch[1] : (ogTitle ? ogTitle[1] : ''));
    const desc = decodeHtmlEntities(ogDesc ? ogDesc[1] : '');

    if (title && !title.toLowerCase().includes('log in') && title.toLowerCase() !== 'facebook' && title.toLowerCase() !== 'instagram') {
      return { title: title.trim(), description: desc ? desc.trim() : null };
    }
  } catch (e) {
    // Non-blocking timeout or network error
  }
  return null;
}

async function sendBotMessage(socket, targetJid, content, options = {}) {
  try {
    const sent = await socket.sendMessage(targetJid, content, options);
    if (sent?.key?.id) {
      recordBotSentId(sent.key.id);
    }
    if (content && content.text) {
      recentBotReplies.set(targetJid, {
        text: content.text.trim(),
        timestamp: Date.now()
      });
      if (recentBotReplies.size > 500) {
        const oldestKey = recentBotReplies.keys().next().value;
        recentBotReplies.delete(oldestKey);
      }
    }
    return sent;
  } catch (err) {
    if (options && options.quoted) {
      console.warn(`[sendBotMessage] Quoted send failed to ${targetJid}, retrying plain:`, err.message);
      const plainSent = await socket.sendMessage(targetJid, content);
      if (plainSent?.key?.id) recordBotSentId(plainSent.key.id);
      return plainSent;
    }
    throw err;
  }
}

console.log('='.repeat(55));
console.log(`🤖 Starting ${botName} with Ultra-Lightweight Baileys Engine...`);
console.log(`📡 Model: ${process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite'}`);
console.log(`⚡ Auto-reply 1-on-1 chats: ${autoReplyDM}`);
console.log(`💬 Group chats enabled: ${enableGroups} (Prefix: "${triggerPrefix}")`);
console.log(`💾 Memory Footprint: ~40 MB RAM (100% Free on Render)`);
console.log('='.repeat(55));

function detectModeSwitchIntent(rawText) {
  if (!rawText) return null;
  const cleaned = rawText.toLowerCase().trim();

  // 1. Direct query commands: !mode, /mode, !switch, /switch, which mode, current mode
  if (
    cleaned === '!mode' || cleaned === '/mode' ||
    cleaned === '!switch' || cleaned === '/switch' ||
    /^(which|what|check|show|current|active)\s+mode/i.test(cleaned)
  ) {
    return { isQuery: true };
  }

  // 2. Explicit prefixed commands: !mode wholesale, /switch dev, !setmode restaurant, mode: builder
  if (/^(!|\/)(mode|switch|setmode)\s+/i.test(cleaned) || /^mode:\s*/i.test(cleaned)) {
    const target = cleaned.replace(/^(!|\/)(mode|switch|setmode)\s+|^mode:\s*/i, '').trim();
    return { target };
  }

  // 3. Explicit switch phrases (MUST contain switch/change/activate/mathu + target):
  // Handles: "switch to oil store", "switch to wholesale", "oil mode ku mathu", "switch mode to restaurant"
  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:oil|wholesale|annamaliyar)/i.test(cleaned) ||
    /(?:oil|wholesale|annamaliyar)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(wholesale\s*mode|oil\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'wholesale' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:restaurant|biryani|taj hotel|taj|food)/i.test(cleaned) ||
    /(?:restaurant|biryani|taj|food)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(restaurant\s*mode|biryani\s*mode|food\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'restaurant' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:builder|danam|construction|civil)/i.test(cleaned) ||
    /(?:builder|danam|construction|civil)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(builder\s*mode|civil\s*mode|construction\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'builder' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:dev|developer|sales os|solodeveloper)/i.test(cleaned) ||
    /(?:dev|developer|solodeveloper)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(dev\s*mode|developer\s*mode|sales\s*os\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'dev' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:plumber|plumbing|electrical|electrician|mep|pipes)/i.test(cleaned) ||
    /(?:plumber|plumbing|electrical|electrician|mep)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(plumber\s*mode|plumbing\s*mode|electrical\s*mode|mep\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'plumber' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:finance|budget|kanakku|money|expense|selavu)/i.test(cleaned) ||
    /(?:finance|budget|kanakku|money|expense|selavu)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(finance\s*mode|budget\s*mode|kanakku\s*mode|expense\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'finance' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:dhanam\s*internal|dhanam\s*ops|dh\s*ops|internal|dhanam\s*accounts)/i.test(cleaned) ||
    /(?:dhanam\s*internal|dhanam\s*ops|internal)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(dhanam\s*internal|dhanam\s*ops|internal\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'dhanam_internal' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:smt|meenakshi|meenakshi\s*traders|sri\s*meenakshi|hardware|traders)/i.test(cleaned) ||
    /(?:smt|meenakshi|meenakshi\s*traders|sri\s*meenakshi)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(smt\s*mode|meenakshi\s*mode|traders\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'meenakshi_traders' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:pa|personal\s*assistant|solodev\s*pa|suresh\s*pa)/i.test(cleaned) ||
    /(?:pa|personal\s*assistant|solodev\s*pa)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(pa\s*mode|personal\s*assistant\s*mode|solodev\s*pa)$/i.test(cleaned)
  ) {
    return { target: 'solodev_pa' };
  }

  if (
    /(?:switch|change|set|activate|turn on|mathu|maathu)\s*(?:mode)?\s*(?:to|ku)?\s*(?:amazon|seller|magizhini|amazon\s*seller)/i.test(cleaned) ||
    /(?:amazon|seller|magizhini)\s*(?:mode\s*)?(?:ku\s*)?(?:switch|mathu|maathu)/i.test(cleaned) ||
    /^(amazon\s*mode|seller\s*mode|magizhini\s*mode)$/i.test(cleaned)
  ) {
    return { target: 'amazon_seller' };
  }

  return null;
}

// Ensure auth directory exists
const authDir = path.resolve('./.baileys_auth');
if (!fs.existsSync(authDir)) {
  fs.mkdirSync(authDir, { recursive: true });
}

function clearAuthSession() {
  try {
    if (sock) {
      try {
        sock.ev.removeAllListeners();
        sock.ws?.close();
      } catch (e) {}
      sock = null;
    }
    if (fs.existsSync(authDir)) {
      fs.rmSync(authDir, { recursive: true, force: true });
    }
    fs.mkdirSync(authDir, { recursive: true });
    console.log('🗑️ [Auth Reset] Cleared .baileys_auth directory successfully.');
  } catch (err) {
    console.error('Error clearing auth directory:', err.message);
  }
}

async function connectToWhatsApp() {
  try {
    currentStatus = 'Initializing WebSocket connection...';

    // 1. Clean up any previous socket instance to prevent duplicate connections
    if (sock) {
      try {
        sock.ev.removeAllListeners();
        sock.ws?.close();
      } catch (e) {}
      sock = null;
    }

    // Auto-restore session from Neon/PostgreSQL or SESSION_DATA env var before useMultiFileAuthState runs
    await sessionPersistence.restoreSession();

    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version, isLatest } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307], isLatest: true }));

    console.log(`Using WA v${version.join('.')}, isLatest: ${isLatest}`);

    sock = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      auth: state,
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      keepAliveIntervalMs: 15000,
      defaultQueryTimeoutMs: 60000,
      connectTimeoutMs: 60000
    });

    sock.ev.on('creds.update', async () => {
      await saveCreds();
      sessionPersistence.backupSession().catch(() => {});
    });

    // Auto-sync WhatsApp contacts so Telegram PA can look up recipients by name
    sock.ev.on('contacts.upsert', (contacts) => {
      try { solodevPa.upsertWhatsAppContacts(contacts); } catch {}
    });
    sock.ev.on('contacts.update', (contacts) => {
      try { solodevPa.upsertWhatsAppContacts(contacts); } catch {}
    });
    sock.ev.on('messaging-history.set', ({ contacts }) => {
      try { if (Array.isArray(contacts) && contacts.length > 0) solodevPa.upsertWhatsAppContacts(contacts); } catch {}
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        currentStatus = 'QR Code generated! Ready to scan.';
        try {
          latestQrDataUrl = await QRCode.toDataURL(qr, { width: 360, margin: 2 });
          console.log('\n📲 QR CODE (Scan from browser or terminal):\n');
          qrcodeTerminal.generate(qr, { small: true });
          console.log('\nSteps: Open WhatsApp on phone -> Settings -> Linked Devices -> Link a Device\n');
        } catch (e) {
          console.error('Error generating QR DataURL:', e);
        }
      }

      if (connection === 'close') {
        isClientReady = false;
        latestQrDataUrl = null;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const shouldReconnect = !isLoggedOut;
        currentStatus = `Connection closed (Code: ${statusCode}). Reconnecting: ${shouldReconnect}`;
        console.log(`⚠️ Connection closed (Code: ${statusCode}), isLoggedOut: ${isLoggedOut}, reconnecting: ${shouldReconnect}`);

        if (statusCode === DisconnectReason.restartRequired) {
          currentStatus = 'Restarting WhatsApp handshake (Code 515)...';
          console.log('🔄 Restart required by WhatsApp handshake (Code 515). Reconnecting in 1s...');
          setTimeout(connectToWhatsApp, 1000);
        } else if (statusCode === DisconnectReason.connectionReplaced) {
          currentStatus = 'Session conflict (Code 440) during deploy handoff. Waiting 12s...';
          console.log('🔄 Connection replaced (Code 440 — rolling deploy handoff). Reconnecting in 12s...');
          setTimeout(connectToWhatsApp, 12000);
        } else if (isLoggedOut) {
          console.log('⚠️ Logged out from WhatsApp. Auto-clearing session and generating fresh QR code...');
          currentStatus = 'Session logged out. Clearing old credentials and generating new QR code...';
          clearAuthSession();
          sessionPersistence.clearRemoteSession().catch(() => {});
          setTimeout(connectToWhatsApp, 1500);
        } else {
          currentStatus = `Reconnecting to WhatsApp (Code: ${statusCode || 'unknown'})...`;
          console.log(`🔄 Transient disconnect (Code: ${statusCode || 'unknown'}). Reconnecting in 3s...`);
          setTimeout(connectToWhatsApp, 3000);
        }
      } else if (connection === 'open') {
        isClientReady = true;
        latestQrDataUrl = null;
        currentStatus = 'Bot is ONLINE!';
        sessionPersistence.backupSession(true).catch(() => {});
        console.log(`\n🎉 ${botName} is ONLINE and ready to receive messages!`);
        console.log('Send a WhatsApp message to test the AI assistant.\n');
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      // Process real-time incoming user notifications ('notify') AND self-chat test messages ('append')
      if (type !== 'notify' && type !== 'append') return;

      for (const msg of messages) {
        try {
          if (!msg.message) continue;
          if (msg.key.remoteJid === 'status@broadcast') continue;

          const msgId = msg.key.id;
          const remoteJid = msg.key.remoteJid;
          const isGroup = remoteJid.endsWith('@g.us');
          const isFromMe = Boolean(msg.key.fromMe);
          if (!isFromMe && !isGroup && msg.pushName) {
            const jidForContact = (msg.key.remoteJidAlt && msg.key.remoteJidAlt.endsWith('@s.whatsapp.net'))
              ? msg.key.remoteJidAlt
              : remoteJid;
            solodevPa.upsertWhatsAppContacts([{ id: jidForContact, notify: msg.pushName }]);
          }

          // If 'append', ONLY process if it is from me to own self-chat (Message Yourself)
          if (type === 'append' && !isFromMe) continue;

          // 1. Guard against re-processing messages sent by our bot
          if (msgId && sentByBotIds.has(msgId)) {
            continue;
          }

          // 2. Guard against duplicate events
          if (msgId && processedMessageIds.has(msgId)) {
            continue;
          }
          recordProcessedMessageId(msgId);

          // 3. If from me in 1-on-1 DM, ONLY allow if sent to own chat (Message Yourself / Notes to self for testing)
          // (In WhatsApp groups, allow Suresh/Owner to interact with the assistant)
          if (isFromMe && !isGroup) {
            const myDigits = (sock.user?.id || '').replace(/\D/g, '').slice(0, 12);
            const remoteDigits = (remoteJid || '').replace(/\D/g, '');
            const ownerPhoneDigits = (process.env.OWNER_PHONE || '919361599097').replace(/\D/g, '');

            const isSelfChat = 
              (myDigits && remoteDigits && remoteDigits.startsWith(myDigits)) ||
              (ownerPhoneDigits && remoteDigits && remoteDigits.startsWith(ownerPhoneDigits)) ||
              (remoteJid && remoteJid.includes(ownerPhoneDigits)) ||
              remoteJid === 'me' ||
              remoteJid.endsWith('@lid');

            if (!isSelfChat) {
              continue; // Message sent from Suresh's phone to an external DM chat -> NEVER auto-reply
            }
          }

          // Unwrap ephemeral, viewOnce, and edited message containers
          let innerMsg = msg.message;
          if (innerMsg.ephemeralMessage?.message) innerMsg = innerMsg.ephemeralMessage.message;
          if (innerMsg.viewOnceMessage?.message) innerMsg = innerMsg.viewOnceMessage.message;
          if (innerMsg.viewOnceMessageV2?.message) innerMsg = innerMsg.viewOnceMessageV2.message;
          if (innerMsg.editedMessage?.message) innerMsg = innerMsg.editedMessage.message;
          if (innerMsg.documentWithCaptionMessage?.message) innerMsg = innerMsg.documentWithCaptionMessage.message;

          // Extract text from various message types
          let textMessage = innerMsg.conversation ||
            innerMsg.extendedTextMessage?.text ||
            innerMsg.imageMessage?.caption ||
            innerMsg.videoMessage?.caption ||
            innerMsg.buttonsResponseMessage?.selectedButtonId ||
            innerMsg.listResponseMessage?.singleSelectReply?.selectedRowId ||
            innerMsg.templateButtonReplyMessage?.selectedId ||
            '';

          // Extract link preview metadata if present from WhatsApp client
          const ext = innerMsg.extendedTextMessage;
          let hasPreview = false;
          if (ext && (ext.title || ext.description)) {
            const previewMeta = [];
            if (ext.title) previewMeta.push(`Preview Title: "${ext.title.trim()}"`);
            if (ext.description) previewMeta.push(`Preview Description: "${ext.description.trim()}"`);
            if (previewMeta.length > 0) {
              textMessage = `${textMessage}\n[LINK PREVIEW METADATA]: ${previewMeta.join(' | ')}`;
              hasPreview = true;
            }
          }

          // If text contains a URL but WhatsApp provided no preview, attempt quick OpenGraph fetch
          if (!hasPreview && /https?:\/\/[^\s]+/i.test(textMessage)) {
            const fetched = await fetchUrlOpenGraphMetadata(textMessage);
            if (fetched && fetched.title) {
              textMessage = `${textMessage}\n[LINK PREVIEW METADATA]: Preview Title: "${fetched.title}"${fetched.description ? ` | Description: "${fetched.description}"` : ''}`;
            }
          }

          const body = textMessage.trim();

          // 4. Infinite Loop & Echo Guard: Never respond to our own bot replies or echoes
          if (isFromMe && body) {
            const recent = recentBotReplies.get(remoteJid);
            if (recent && recent.text === body && (Date.now() - recent.timestamp) < 60000) {
              console.log(`🛡️ [Self-Loop Guard] Discarded bot reply echo (${remoteJid}).`);
              continue;
            }
            // Strict content signature check to prevent any self-reply loop in groups
            if (body.startsWith('📋 *அரசன்') || body.startsWith('📸 *') || body.includes('அரசன் எலக்ட்ரிக்கல் & பிளம்பிங்') || body.startsWith('✅ *')) {
              console.log(`🛡️ [Self-Loop Guard] Discarded bot's own formatted reply from group (${remoteJid}).`);
              continue;
            }
          }

          // Check if message quotes the bot or @mentions the bot in a group
          const contextInfo = innerMsg.extendedTextMessage?.contextInfo ||
            innerMsg.imageMessage?.contextInfo ||
            innerMsg.videoMessage?.contextInfo ||
            innerMsg.audioMessage?.contextInfo;

          // Handle Image / Media / Voice Note / Video (check innerMsg + quoted audio/image)
          let mediaPayload = null;
          let isAudio = false;
          let isVideo = false;
          if (innerMsg.imageMessage) {
            try {
              const buffer = await downloadMediaMessage(msg, 'buffer', {});
              const imgCtx = innerMsg.imageMessage.contextInfo || {};
              mediaPayload = {
                mimetype: innerMsg.imageMessage.mimetype || 'image/jpeg',
                data: buffer.toString('base64'),
                isImage: true,
                isForwarded: Boolean(imgCtx.isForwarded || (imgCtx.forwardingScore && imgCtx.forwardingScore > 0)),
                forwardingScore: Number(imgCtx.forwardingScore || 0)
              };
            } catch (mediaErr) {
              console.error('Failed to download image:', mediaErr.message);
            }
          } else if (innerMsg.audioMessage) {
            try {
              console.log(`🎙️ [Incoming Voice Note] Downloading audio stream from ${remoteJid}...`);
              const buffer = await downloadMediaMessage(msg, 'buffer', {});
              const rawMime = innerMsg.audioMessage.mimetype || 'audio/ogg; codecs=opus';
              const cleanMime = rawMime.split(';')[0].trim();
              mediaPayload = {
                mimetype: cleanMime || 'audio/ogg',
                data: buffer.toString('base64'),
                isAudio: true
              };
              isAudio = true;
              console.log(`🎙️ [Voice Note Downloaded] ${buffer.length} bytes, MIME: ${cleanMime}`);
            } catch (mediaErr) {
              console.error('Failed to download audio message:', mediaErr.message);
            }
          } else if (innerMsg.videoMessage) {
            try {
              const videoMsg = innerMsg.videoMessage;
              const seconds = videoMsg.seconds || 0;
              const fileLength = Number(videoMsg.fileLength || 0);

              // Render Free Tier Guard: Max 18MB and max 90 seconds to prevent OOM
              const MAX_VIDEO_BYTES = 18 * 1024 * 1024;
              if (fileLength > MAX_VIDEO_BYTES || seconds > 90) {
                console.warn(`⚠️ [Video Guard] Video too large (${Math.round(fileLength / (1024 * 1024))}MB, ${seconds}s). Skipping to protect server RAM.`);
              } else {
                console.log(`🎥 [Incoming Video/Reel] Downloading video stream (${seconds}s, ~${Math.round(fileLength / 1024)}KB) from ${remoteJid}...`);
                const buffer = await downloadMediaMessage(msg, 'buffer', {});
                const rawMime = videoMsg.mimetype || 'video/mp4';
                const cleanMime = rawMime.split(';')[0].trim();
                mediaPayload = {
                  mimetype: cleanMime || 'video/mp4',
                  data: buffer.toString('base64'),
                  isVideo: true,
                  seconds: seconds
                };
                isVideo = true;
                console.log(`🎥 [Video Downloaded Successfully] ${buffer.length} bytes, MIME: ${cleanMime}`);
              }
            } catch (mediaErr) {
              console.error('Failed to download video message:', mediaErr.message);
            }
          } else if (innerMsg.documentMessage && /^image\//i.test(innerMsg.documentMessage.mimetype || '')) {
            try {
              const buffer = await downloadMediaMessage(msg, 'buffer', {});
              const docCtx = innerMsg.documentMessage.contextInfo || {};
              mediaPayload = {
                mimetype: innerMsg.documentMessage.mimetype || 'image/jpeg',
                data: buffer.toString('base64'),
                isImage: true,
                isDocumentImage: true,
                isForwarded: Boolean(docCtx.isForwarded || (docCtx.forwardingScore && docCtx.forwardingScore > 0)),
                forwardingScore: Number(docCtx.forwardingScore || 0)
              };
              console.log(`📎 [Image Document Downloaded] Preserved original EXIF metadata (${buffer.length} bytes)`);
            } catch (mediaErr) {
              console.error('Failed to download image document:', mediaErr.message);
            }
          } else if (contextInfo?.quotedMessage?.audioMessage) {
            try {
              console.log(`🎙️ [Quoted Voice Note] Downloading quoted audio from ${remoteJid}...`);
              const quotedSynthetic = {
                key: { remoteJid, id: contextInfo.stanzaId, participant: contextInfo.participant },
                message: contextInfo.quotedMessage
              };
              const buffer = await downloadMediaMessage(quotedSynthetic, 'buffer', {});
              const rawMime = contextInfo.quotedMessage.audioMessage.mimetype || 'audio/ogg; codecs=opus';
              const cleanMime = rawMime.split(';')[0].trim();
              mediaPayload = {
                mimetype: cleanMime || 'audio/ogg',
                data: buffer.toString('base64'),
                isAudio: true
              };
              isAudio = true;
              console.log(`🎙️ [Quoted Voice Note Downloaded] ${buffer.length} bytes, MIME: ${cleanMime}`);
            } catch (mediaErr) {
              console.error('Failed to download quoted audio message:', mediaErr.message);
            }
          }

          const modeIntentEarly = detectModeSwitchIntent(body);

          const myJid = sock.user?.id || '';
          const myDigits = myJid.replace(/\D/g, '').slice(0, 10);

          const isQuotingBot = Boolean(
            contextInfo?.quotedMessage && (
              (contextInfo.stanzaId && sentByBotIds.has(contextInfo.stanzaId)) ||
              (myDigits && contextInfo.participant && contextInfo.participant.includes(myDigits))
            )
          );

          const isMentioningBot = Boolean(
            contextInfo?.mentionedJid &&
            myDigits &&
            contextInfo.mentionedJid.some(j => j.includes(myDigits))
          );

          // Decide whether to reply
          let isWholesaleAdminGroup = false;
          let isArasanGroup = false;
          let isAmazonSellerGroup = false;
          let isMetaAdsGroup = false;
          let groupSubject = '';
          if (isGroup) {
            if (!modeIntentEarly && !channelControls.isBackendEnabled()) {
              console.log(`⏸️ [Backend Group AI PAUSED via Toggle] Ignored group message in ${remoteJid}`);
              continue;
            }
            const activeMode = channelControls.getBackendPersona();
            try {
              if (!global.__groupSubjectCache) global.__groupSubjectCache = new Map();
              groupSubject = global.__groupSubjectCache.get(remoteJid) || '';
              if (!groupSubject) {
                const meta = await sock.groupMetadata(remoteJid).catch(() => null);
                groupSubject = meta?.subject || '';
                if (groupSubject) global.__groupSubjectCache.set(remoteJid, groupSubject);
              }
              const extraWholesaleGroups = (process.env.ALLOWED_WHOLESALE_GROUPS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
              const extraArasanGroups = (process.env.ALLOWED_ARASAN_GROUPS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
              const lowerSubject = groupSubject.toLowerCase();
              const lowerJid = String(remoteJid || '').toLowerCase();

              if (activeMode === 'wholesale' && (
                /annam[ai]l[ai]?y?ar|oil\s*store|m\.?\s*m\.?\s*tasty/i.test(groupSubject) ||
                extraWholesaleGroups.some(g => g === lowerJid || (g && lowerSubject.includes(g)))
              )) {
                isWholesaleAdminGroup = true;
              }
              if (activeMode === 'plumber' && (
                /arasan|அரசன்|electrical\s*(&|and)?\s*plumbing|plumbing\s*(&|and)?\s*electrical/i.test(groupSubject) ||
                extraArasanGroups.some(g => g === lowerJid || (g && lowerSubject.includes(g)))
              )) {
                isArasanGroup = true;
              }
              if (activeMode === 'amazon_seller' && /amazon\s*seller\s*assistant/i.test(groupSubject)) {
                isAmazonSellerGroup = true;
              }
              if (/^meta\s*ads$/i.test(groupSubject.trim())) {
                isMetaAdsGroup = true;
              }
            } catch (e) {}

            // STRICT GROUP LOCKS: Prevent AI agents from ever replying in unrelated groups (e.g. eCom Master Business / Family)
            if (activeMode === 'plumber' && !isArasanGroup && !modeIntentEarly) {
              console.log(`🔒 [Group Lock] Ignored message in non-Arasan group: "${groupSubject || remoteJid}"`);
              continue;
            }
            if (activeMode === 'wholesale' && !isWholesaleAdminGroup && !isMetaAdsGroup && !modeIntentEarly) {
              console.log(`🔒 [Group Lock] Ignored message in non-Wholesale group: "${groupSubject || remoteJid}"`);
              continue;
            }
            if (activeMode === 'amazon_seller' && !isAmazonSellerGroup && !isMetaAdsGroup && !modeIntentEarly) {
              continue;
            }

            if (!enableGroups && !modeIntentEarly && !isWholesaleAdminGroup && !isArasanGroup && !isAmazonSellerGroup && !isMetaAdsGroup) continue;
            
            // Smart Personal Assistant Group Bypass: Auto-reply to site photos, audio voice notes, quotes, mentions, any question/inquiry, greetings, or site/worker queries
            const isPlumberOrDhanamMode = (activeMode === 'plumber' || activeMode === 'dhanam_internal');

            const isQuestionOrInquiry = body.includes('?') ||
              /^(what|when|where|who|whom|whose|which|why|how|can|could|will|would|is|are|am|do|does|did|have|has|had|should|may|please|tell|give|check|send|show|update|status|explain|help)\b/i.test(body) ||
              /\b(what|when|where|who|why|how|can\s*u|can\s*you|could\s*you|please|help|status|update|details|question|doubt|clarification)\b/i.test(body) ||
              /என்ன|எப்போது|எப்ப|எங்கே|எங்க|யார்|யாரு|ஏன்|எப்படி|முடியுமா|சொல்லுங்க|சொல்லு|கொடு|கொடுங்க|பாருங்க|பாரு|அனுப்பு|அனுப்புங்க|செக்|அப்டேட்|ஸ்டேட்டஸ்|விவரம்|விபரம்|சந்தேகம்|உதவி|கேள்வி|\?/i.test(body);

            const isGreeting = /^(hi|hello|hey|vanakkam|வணக்கம்|good\s*morning|good\s*evening|good\s*afternoon)\b/i.test(body.trim());

            const hasPlumbingKeyword = /போட்டோ|போட்டோஸ்|படம்|படங்கள்|பைப்|கார்டி|பிளம்பிங்|எலக்ட்ரிக்|எலக்ட்ரிக்கல்|ஒயரிங்|கான்கிரீட்|ரூஃப்|பாத்ரூம்|சுவர்|தரை|டைல்ஸ்|டிரைனேஜ்|சேம்பர்|மெயின்\s*டிபி|எர்திங்|லேபர்|லேபர்ஸ்|ஆட்கள்|ஆள்|தொழிலாளி|வேலை|விவரம்|விபரம்|லிஸ்ட்|டிரைவ்|கூகுள்|ஷீட்|லிங்க்|ஃபோல்டர்|அப்டேட்|ஸ்டேட்டஸ்|செக்|அரசன்|சாட்|பழைய|மெசேஜ்|படி|காட்டு|அனுப்பு|உதவி|எப்படி|என்ன|எங்கே|அட்டெண்டன்ஸ்|வருகை|சம்பளம்|கூலி|அட்வான்ஸ்|கழிவு|கழி|வார|வாரம்|செட்டில்|செட்டில்மெண்ட்|கணக்கு|கொடுத்தாச்சு|கொடுத்தேன்|போட்டாச்சு|பில்|பில்கள்|ரசீது|செலவு|பொருட்கள்|மாத்து|திருத்து|தவறு|photo|pic|picture|pipe|plumb|electr|wir|roof|concrete|slab|chasing|wall|floor|tile|bath|drain|sewage|chamber|main\s*db|earth|mcb|labor|labour|worker|fitter|helper|supervisor|team|site|staff|contact|phone|mobile|number|details|list|drive|google|sheet|link|folder|update|status|check|add|added|save|saved|store|stored|record|archive|doc|file|arasan|mep|chat|chats|old|history|read|view|send|show|tell|help|how|what|where|who|can\s*u|can\s*you|able|super|attendance|salary|wage|wages|advance|deduct|deduction|weekend|settle|settlement|paid|settled|bill|bills|receipt|invoice|expense|expenses|material|materials|purchase|bought|correct|mistake|fix/i.test(body);

            const allowGroupBypass = isWholesaleAdminGroup || isArasanGroup || isAmazonSellerGroup || isMetaAdsGroup || (isPlumberOrDhanamMode && (
              Boolean(mediaPayload) ||
              isQuotingBot ||
              isMentioningBot ||
              isQuestionOrInquiry ||
              isGreeting ||
              hasPlumbingKeyword ||
              /tally|zoho|slack|arattai|arrattai|excel|onsite|dhanam|danam|voucher|invoice|expense|bill|delete|update|create|read/i.test(body)
            ));

            if (!body.toLowerCase().startsWith(triggerPrefix) && !modeIntentEarly && !allowGroupBypass) continue;
          } else {
            // Live Dashboard Toggle: Pause WhatsApp AI Auto-Reply when turned OFF (owner mode switch still allowed)
            if (!modeIntentEarly && !channelControls.isWhatsappEnabled()) {
              console.log(`⏸️ [WhatsApp AI PAUSED via Toggle] Ignored DM from ${remoteJid}`);
              continue;
            }
            // Mode switch commands and autoReplyDM allow processing
            if (!modeIntentEarly && !autoReplyDM && !body.toLowerCase().startsWith(triggerPrefix)) continue;
          }

          if (!body && !mediaPayload) continue;

          // Strip trigger prefix if present
          let prompt = body;
          if (prompt.toLowerCase().startsWith(triggerPrefix)) {
            prompt = prompt.slice(triggerPrefix.length).trim();
          }

          const senderName = msg.pushName || 'Friend';
          const remoteJidAlt = msg.key.remoteJidAlt || msg.key.participantAlt || '';
          console.log(`📩 [Incoming] From: ${senderName} (${remoteJid}${remoteJidAlt ? ` / alt: ${remoteJidAlt}` : ''})`);
          console.log(`💬 Message: "${body || (isAudio ? '[Voice Note / Audio sent]' : '[Image sent]')}"`);

          const cleanSenderDigits = remoteJid ? remoteJid.replace(/\D/g, '') : '';
          const altDigits = remoteJidAlt ? remoteJidAlt.replace(/\D/g, '') : '';
          const ownerPhone = (process.env.OWNER_PHONE || '919361599097').replace(/\D/g, '');
          const isOwner = Boolean(isFromMe || isWholesaleAdminGroup || cleanSenderDigits === ownerPhone || altDigits === ownerPhone);

          // Routable destination JID: route self-chat or @lid to owner phone @s.whatsapp.net (groups always route to remoteJid)
          const isSelfRoute = isFromMe && !isGroup && (remoteJid === 'me' || remoteJid.endsWith('@lid') || (typeof isSelfChat !== 'undefined' && isSelfChat));
          const replyJid = isSelfRoute
            ? `${ownerPhone}@s.whatsapp.net`
            : remoteJid;
          const quoteOption = isFromMe ? {} : { quoted: msg };

          // Handle quick reset command for clean state
          if (prompt.toLowerCase() === '!reset' || prompt.toLowerCase() === '/reset') {
            gemini.resetHistory(replyJid);
            const resetReply = isOwner
              ? "✅ Conversation history has been cleanly reset, Suresh! How can I assist you today?"
              : "✅ Conversation restarted. How can I assist you today?";
            await sendBotMessage(sock, replyJid, { text: resetReply }, quoteOption);
            console.log(`🔄 [Reset] History cleared for ${replyJid}\n`);
            continue;
          }

          // Multi-Persona Switcher: Supports !mode wholesale, /mode dev, "switch to restaurant", "restaurant mode", etc.
          // Strictly restricted to verified owner so incoming customer chats never alter the global bot mode!
          const modeIntent = isOwner ? detectModeSwitchIntent(prompt) : null;
          if (modeIntent) {
            if (modeIntent.isQuery) {
              const currentModeInfo = personaManager.formatCurrentModeReply();
              await sendBotMessage(sock, replyJid, { text: currentModeInfo }, quoteOption);
              console.log(`🎛️ [Mode Status Queried] Current: ${personaManager.getActiveMode()} by ${replyJid}\n`);
              continue;
            } else if (modeIntent.target) {
              const switchRes = personaManager.setMode(modeIntent.target, `WhatsApp (${replyJid})`);
              if (switchRes.success) {
                await sendBotMessage(sock, replyJid, { text: switchRes.switchMessage }, quoteOption);
                console.log(`⚡ [Mode Switched in 0.1s] Now active: ${switchRes.currentMode} by ${replyJid} (via: "${prompt}")\n`);
              } else {
                await sendBotMessage(sock, replyJid, { text: `⚠️ ${switchRes.error}` }, quoteOption);
              }
              continue;
            }
          }

          // Handle Boss / Admin Commands from Suresh (e.g. !rule, /rule, !rules, /rules, !delrule, !setslots, !setprice, !help)
          // [Fixed] Removed dangerous 1,2,3 global mode hijack - 1,2,3 are valid customer answers (e.g. 3 BHK)

          const allowAdminSlashCmd = isOwner && (personaManager.getActiveMode() !== 'wholesale' || isWholesaleAdminGroup);
          if (allowAdminSlashCmd && (prompt.startsWith('!') || prompt.startsWith('/'))) {
            const adminReply = adminRules.handleAdminCommand(prompt);
            if (adminReply) {
              await sendBotMessage(sock, replyJid, { text: adminReply }, quoteOption);
              console.log(`👑 [Admin Command Handled for Suresh]: "${prompt}"\n`);
              continue;
            }
          }

          // 5. Concurrency lock per remoteJid to prevent overlapping runs / race loops
          if (activeChatLocks.has(remoteJid)) {
            console.log(`⏳ [Debounce] Already processing a message for ${remoteJid}, skipping duplicate/overlap.`);
            continue;
          }

          activeChatLocks.add(remoteJid);
          try {
            // Send typing indicator (non-blocking)
            sock.sendPresenceUpdate('composing', replyJid).catch(() => {});

            // Include quoted message text so replies like "Explain tamil" have full context
            const qMsg = contextInfo?.quotedMessage;
            const quotedText = (
              qMsg?.conversation ||
              qMsg?.extendedTextMessage?.text ||
              qMsg?.imageMessage?.caption ||
              qMsg?.videoMessage?.caption ||
              qMsg?.documentMessage?.caption ||
              ''
            ).trim();
            let effectivePrompt = quotedText
              ? `[User is replying to this previous message: "${quotedText.slice(0, 1200)}"]\n\nUser reply: ${prompt}`
              : prompt;

            // Photo Guard: Detect duplicate / forwarded / old EXIF date & extract GPS/timestamp metadata
            if (mediaPayload && mediaPayload.isImage) {
              const photoCheck = photoGuard.inspectPhoto({
                base64Data: mediaPayload.data,
                isForwarded: mediaPayload.isForwarded,
                forwardingScore: mediaPayload.forwardingScore,
                senderName: senderName || msg.pushName || replyJid,
                caption: prompt
              });
              if (photoCheck.metaContext) {
                console.log(`📍 [PhotoGuard EXIF] ${photoCheck.metaContext.trim()}`);
                mediaPayload.exif = photoCheck.exif;
                effectivePrompt = `${effectivePrompt || '[Image sent]'}${photoCheck.metaContext}`;
              }
              if (photoCheck.warningPrompt) {
                console.log(`🚨 [PhotoGuard] Alert triggered for ${senderName} (dup=${photoCheck.isDuplicate}, fwd=${photoCheck.isForwarded}, oldExif=${photoCheck.isOldExifDate})`);
                effectivePrompt = `${effectivePrompt || '[Image sent]'}${photoCheck.warningPrompt}`;
              }
            }

            // Attach CRM Prospect Context for 1-to-1 DMs so AI remembers we sent them builder outreach
            // AND force SoloDeveloper ('dev') mode for Prospects so they never receive Taj Hotel / other persona replies!
            let prospectContext = null;
            if (!isOwner && !remoteJid.endsWith('@g.us') && !remoteJid.endsWith('@broadcast')) {
              prospectContext = await solodevPa.getProspectContextForChat(replyJid, remoteJid, altDigits).catch(() => null);
            }

            // Route to n8n MAGIZHINI STORE / Meta Ads AI Agent for 'Meta ads' group or when amazon_seller mode is active
            const effectiveChannelMode = isGroup ? channelControls.getBackendPersona() : personaManager.getActiveMode();
            if (!prospectContext && (isMetaAdsGroup || effectiveChannelMode === 'amazon_seller')) {
              const webhookUrl = process.env.N8N_AMAZON_AGENT_WEBHOOK || 'https://34.131.44.146.sslip.io/webhook/magizhini-whatsapp-agent';
              const senderPhone = (replyJid && replyJid.endsWith('@g.us')) ? replyJid : String(replyJid || remoteJid || '').split('@')[0];
              const routedMessage = isMetaAdsGroup ? `[Meta Ads Group] ${effectivePrompt}` : effectivePrompt;
              try {
                console.log(`🛒 [${isMetaAdsGroup ? 'Meta Ads' : 'Amazon Seller'} n8n Agent] Sending to ${webhookUrl} for ${senderPhone}`);
                const n8nHeaders = { 'Content-Type': 'application/json' };
                if (process.env.N8N_WEBHOOK_SECRET) {
                  n8nHeaders['X-Webhook-Secret'] = process.env.N8N_WEBHOOK_SECRET;
                }
                const n8nRes = await fetch(webhookUrl, {
                  method: 'POST',
                  headers: n8nHeaders,
                  body: JSON.stringify({ phone: senderPhone, message: routedMessage }),
                  signal: AbortSignal.timeout(45000)
                });
                const n8nData = await n8nRes.json().catch(() => ({}));
                sock.sendPresenceUpdate('paused', replyJid).catch(() => {});
                if (n8nRes.ok && n8nData?.status === 'replied') {
                  console.log(`✅ [Amazon Seller n8n Agent] Replied to ${senderName} (${senderPhone})`);
                } else if (n8nData?.reply) {
                  await sendBotMessage(sock, replyJid, { text: n8nData.reply }, quoteOption);
                  console.log(`✅ [Amazon Seller n8n Agent] Sent reply directly to ${senderName} (${replyJid})`);
                } else {
                  console.warn(`⚠️ [Amazon Seller n8n Agent] Unexpected response (${n8nRes.status}):`, n8nData);
                  await sendBotMessage(sock, replyJid, { text: '⚠️ Amazon Seller Agent temporary-aa busy-aa irukku. Konjam kazhichu try pannunga.' }, quoteOption);
                }
              } catch (amzErr) {
                sock.sendPresenceUpdate('paused', replyJid).catch(() => {});
                console.error('[Amazon Seller n8n Agent] Error:', amzErr.message);
                await sendBotMessage(sock, replyJid, { text: `⚠️ Amazon Seller Agent connect aagala: ${amzErr.message}` }, quoteOption);
              }
              continue;
            }

            // Generate response with Gemini AI
            recordGeminiRequest();
            const reply = await gemini.generateResponse(replyJid, effectivePrompt, mediaPayload, {
              isOwner,
              isWholesaleAdminGroup,
              senderName,
              pushName: msg.pushName,
              remoteJid,
              remoteJidAlt,
              altDigits,
              participant: msg.key?.participant,
              prospectContext,
              overrideMode: prospectContext ? 'dev' : (isGroup ? channelControls.getBackendPersona() : null)
            });

            sock.sendPresenceUpdate('paused', replyJid).catch(() => {});

            // Send message safely using sendBotMessage
            await sendBotMessage(sock, replyJid, { text: reply }, quoteOption);
            console.log(`✅ [Gemini] Reply sent to ${senderName} (${replyJid})!\n`);

            // Auto-sync prospect CRM columns in Google Sheet (`solo dev lead gen` -> `Prospects`) on 1-to-1 customer replies
            if (!isOwner && !remoteJid.endsWith('@g.us') && !remoteJid.endsWith('@broadcast')) {
              solodevPa.syncProspectInteractionToSheet({
                phone: replyJid,
                remoteJid,
                altDigits,
                userMessage: effectivePrompt,
                aiReply: reply
              }).catch(() => {});
            }

            // If an on-demand site photo or bill was requested and queued, dispatch the image file directly to WhatsApp!
            try {
              const { getQueuedImage } = require('./plumbingElectricalPersona');
              const queuedImg = getQueuedImage(replyJid) || getQueuedImage(remoteJid);
              if (queuedImg) {
                let imgBuf = null;
                if (queuedImg.buffer && Buffer.isBuffer(queuedImg.buffer)) {
                  imgBuf = queuedImg.buffer;
                } else if (queuedImg.filePath && fs.existsSync(queuedImg.filePath)) {
                  imgBuf = fs.readFileSync(queuedImg.filePath);
                }
                if (imgBuf) {
                  await sendBotMessage(sock, replyJid, { image: imgBuf, caption: queuedImg.caption || '📸 சைட் போட்டோ' }, quoteOption);
                  console.log(`🖼️ [Photo Dispatched to WhatsApp] Sent direct image to ${replyJid}`);
                }
              }
            } catch (imgDispatchErr) {
              console.warn('[Photo Dispatch] Warning:', imgDispatchErr.message);
            }

            // If Annamaliyar Oil Store purchase bill photos were requested from Google Drive, dispatch them directly to WhatsApp!
            try {
              const { getQueuedWholesaleImages, getQueuedWholesaleCustomerMessages } = require('./wholesalePersona');
              let wsImgs = getQueuedWholesaleImages(replyJid);
              if (!wsImgs || wsImgs.length === 0) {
                wsImgs = getQueuedWholesaleImages(remoteJid);
              }
              for (const wsImg of (wsImgs || [])) {
                if (wsImg && wsImg.buffer) {
                  await sendBotMessage(sock, replyJid, { image: wsImg.buffer, caption: wsImg.caption || '🧾 Purchase Bill' }, quoteOption);
                  console.log(`🧾 [Wholesale Bill Photo Dispatched] Sent Drive bill image to ${replyJid}`);
                }
              }

              // Dispatch any customer payment confirmation (varavu) receipts directly to the customer's WhatsApp
              let wsCustMsgs = getQueuedWholesaleCustomerMessages(replyJid);
              if (!wsCustMsgs || wsCustMsgs.length === 0) {
                wsCustMsgs = getQueuedWholesaleCustomerMessages(remoteJid);
              }
              for (const cm of (wsCustMsgs || [])) {
                if (cm && cm.phone && cm.text) {
                  const custJid = cm.phone.includes('@') ? cm.phone : `${cm.phone.replace(/\D/g, '')}@s.whatsapp.net`;
                  await sendBotMessage(sock, custJid, { text: cm.text });
                  console.log(`📩 [Customer Credit Receipt Sent] Dispatched WhatsApp receipt to ${cm.customerName} (${custJid})`);
                }
              }
            } catch (wsImgErr) {
              console.warn('[Wholesale Photo Dispatch] Warning:', wsImgErr.message);
            }

            // If SMT Wholesale Bill PDFs were generated or requested, dispatch all queued PDF documents directly to WhatsApp!
            try {
              const { getQueuedBillPdfs } = require('./meenakshiTradersPersona');
              let queuedPdfs = getQueuedBillPdfs(replyJid);
              if (!queuedPdfs || queuedPdfs.length === 0) {
                queuedPdfs = getQueuedBillPdfs(remoteJid);
              }
              for (const queuedPdf of (queuedPdfs || [])) {
                if (queuedPdf && queuedPdf.buffer) {
                  await sendBotMessage(sock, replyJid, {
                    document: queuedPdf.buffer,
                    mimetype: 'application/pdf',
                    fileName: queuedPdf.fileName || 'SMT_Labour_Token_Slip.pdf',
                    caption: queuedPdf.caption || '📄 ஸ்ரீ மீனாட்சி டிரேடர்ஸ் - பில் ரசீது'
                  }, quoteOption);
                  console.log(`📄 [PDF Dispatched to WhatsApp] Sent direct document ${queuedPdf.fileName} to ${replyJid}`);
                }
              }
            } catch (pdfDispatchErr) {
              console.warn('[PDF Dispatch] Warning:', pdfDispatchErr.message);
            }
          } finally {
            activeChatLocks.delete(remoteJid);
          }

        } catch (msgErr) {
          console.error('Error handling message:', msgErr);
        }
      }
    });

  } catch (err) {
    console.error('Fatal initialization error:', err);
    currentStatus = `Initialization failed: ${err.message}`;
    setTimeout(connectToWhatsApp, 5000);
  }
}

connectToWhatsApp();

// Security helpers
function isDummyPhoneNumber(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (!digits || digits.length < 10) return true;
  return /^(91)?(98765\d{5}|12345\d{5}|00000\d{5}|11111\d{5}|99999\d{5}|0{10}|1{10})/.test(digits) ||
         digits.startsWith('91000000') ||
         digits === '910000000000' ||
         digits === '0000000000';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://wa.34.131.44.146.sslip.io',
  'https://arasan.34.131.44.146.sslip.io',
  'https://solodeveloper.pro',
  'https://www.solodeveloper.pro'
];

function getAllowedOrigin(req) {
  const origin = req.headers.origin;
  const envOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const allowlist = Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...envOrigins]));
  if (origin && (allowlist.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
    return origin;
  }
  return allowlist[0];
}

function authenticateRequest(req, res) {
  const API_SECRET = process.env.API_SECRET;
  if (!API_SECRET) return true; // Allows local dev if API_SECRET not set
  const authHeader = req.headers['authorization'] || '';
  if (authHeader !== `Bearer ${API_SECRET}`) {
    res.writeHead(401, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': getAllowedOrigin(req)
    });
    res.end(JSON.stringify({ error: 'Unauthorized: Invalid or missing API secret' }));
    return false;
  }
  return true;
}

const MAX_BODY_SIZE = 100 * 1024; // 100 KB limit to prevent DoS

// Free Quota Tracker for Gemini API calls
let geminiRequestCountToday = 0;
let geminiCounterDate = new Date().toDateString();

function recordGeminiRequest() {
  const today = new Date().toDateString();
  if (today !== geminiCounterDate) {
    geminiCounterDate = today;
    geminiRequestCountToday = 0;
  }
  geminiRequestCountToday++;
}

// HTTP server for Render port-binding, UptimeRobot, and Web QR viewing
const server = http.createServer(async (req, res) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Vary', 'Origin');

  const allowedOrigin = getAllowedOrigin(req);

  // CORS support for website chatbots & Vercel Switcher dashboard
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  // ============================================================
  // MULTI-SESSION WHATSAPP API (FOR BUDGET TRACKER APP)
  // ============================================================
  if (req.url.startsWith('/api/whatsapp/')) {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const uid = (parsedUrl.searchParams.get('uid') || '').trim();

    if (!uid) {
      res.writeHead(400, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(JSON.stringify({ error: 'Missing required parameter: uid' }));
    }

    if (pathname === '/api/whatsapp/status') {
      const status = multiSession.getSessionStatus(uid);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(JSON.stringify({ success: true, uid, ...status }));
    }

    if (pathname === '/api/whatsapp/start') {
      const requestedMode = (parsedUrl.searchParams.get('mode') || '').trim();
      multiSession.startSession(uid, requestedMode ? { mode: requestedMode } : {}).then(result => {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ success: true, uid, ...result }));
      }).catch(err => {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ error: err.message }));
      });
      return;
    }

    if (pathname === '/api/whatsapp/mode') {
      const requestedMode = (parsedUrl.searchParams.get('mode') || 'builder').trim();
      const modeRes = multiSession.setSessionMode(uid, requestedMode);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(JSON.stringify(modeRes));
    }

    if (pathname === '/api/whatsapp/disconnect') {
      multiSession.disconnectSession(uid).then(result => {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ success: true, uid, ...result }));
      }).catch(err => {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ error: err.message }));
      });
      return;
    }
  }

  // ============================================================
  // OFFICIAL META INSTAGRAM GRAPH API WEBHOOKS & AUTOMATION
  // ============================================================
  // 1. Meta Webhook Verification Endpoint (GET /webhook/instagram)
  if (req.method === 'GET' && req.url.startsWith('/webhook/instagram')) {
    return instagramService.handleVerification(req, res);
  }

  // 2. Meta Webhook Event Dispatcher (POST /webhook/instagram)
  if (req.method === 'POST' && req.url.startsWith('/webhook/instagram')) {
    return instagramService.handleWebhookEvent(req, res, sock);
  }

  // Public temporary media endpoint for Meta Instagram Content Publishing API
  if (req.method === 'GET' && req.url.startsWith('/media/ig-upload/')) {
    const rawName = req.url.split('?')[0].slice('/media/ig-upload/'.length);
    const safeName = path.basename(rawName);
    if (!/^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|mp4)$/i.test(safeName)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const filePath = path.join(instagramService.IG_UPLOADS_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      return res.end('Expired or not found');
    }
    const ext = path.extname(safeName).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : (ext === '.mp4' ? 'video/mp4' : 'image/jpeg');
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=3600' });
    return fs.createReadStream(filePath).pipe(res);
  }

  // Telegram Personal Assistant Webhook & Status
  if (req.method === 'POST' && req.url.startsWith('/webhook/telegram')) {
    return telegramPa.handleWebhook(req, res);
  }

  if (req.method === 'GET' && req.url === '/api/telegram/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
    return res.end(JSON.stringify({ success: true, ...telegramPa.getStatus() }));
  }

  // Gmail Personal Assistant OAuth2 & Status
  if (req.method === 'GET' && req.url === '/api/gmail/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
    return res.end(JSON.stringify({ success: true, ...gmailService.getStatus() }));
  }

  if (req.method === 'GET' && req.url.split('?')[0] === '/auth/gmail') {
    try {
      const authUrl = gmailService.getAuthUrl(req);
      res.writeHead(302, { Location: authUrl });
      return res.end();
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify({
        success: false,
        error: err.message,
        redirectUri: gmailService.resolveRedirectUri(req)
      }));
    }
  }

  if (req.method === 'GET' && req.url.startsWith('/auth/gmail/callback')) {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const code = reqUrl.searchParams.get('code');
    const oauthErr = reqUrl.searchParams.get('error');
    const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    if (oauthErr || !code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<h2>❌ Gmail Authorization Failed</h2><p>${esc(oauthErr || 'Missing authorization code')}</p>`);
    }

    gmailService.exchangeCodeForTokens(code, req).then(({ email, refreshToken }) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html><html><body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:20px;line-height:1.6;">
        <h2>✅ Gmail Connected to SoloDeveloper PA!</h2>
        <p><strong>Connected Account:</strong> ${esc(email)}</p>
        <p>Token saved locally. For 24/7 persistence on Render across restarts, copy this into your Render Environment Variables:</p>
        <pre style="background:#0f172a;color:#38bdf8;padding:14px;border-radius:8px;overflow:auto;">GMAIL_REFRESH_TOKEN=${esc(refreshToken)}</pre>
        <p>You can now return to Telegram (@Suresh_pa_bot) and ask to read or send emails!</p>
      </body></html>`);
    }).catch(err => {
      res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h2>❌ Gmail Token Exchange Error</h2><p>${esc(err.message)}</p>`);
    });
    return;
  }

  // 3. Instagram Service Status Endpoint
  if (req.method === 'GET' && req.url === '/api/instagram/status') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      ...instagramService.getStatus(),
      channels: channelControls.getState(),
      timestamp: new Date().toISOString()
    }));
  }

  // 3a. Live Meta Graph API Token Health Check (zero secret exposure)
  if (req.method === 'GET' && req.url === '/api/instagram/verify-token') {
    instagramService.verifyLiveToken().then(result => {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(JSON.stringify({ success: result.valid, ...result }));
    }).catch(err => {
      res.writeHead(500, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(JSON.stringify({ success: false, error: err.message }));
    });
    return;
  }

  // 3b. Omnichannel Live Toggle Controls (WhatsApp & Instagram ON/OFF + Independent Persona)
  if (req.method === 'GET' && req.url === '/api/channels') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      channels: channelControls.getState()
    }));
  }

  if (req.method === 'POST' && req.url === '/api/channels') {
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        }
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (res.headersSent) return;
      try {
        const patch = JSON.parse(body || '{}');
        const updated = channelControls.update(patch, patch.updatedBy || 'Switcher Dashboard Toggle');
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({
          success: true,
          channels: updated
        }));
      } catch (err) {
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 3c. Live Behavior & Boss Rules API (Applies identically to WhatsApp & Instagram across all personas!)
  if (req.method === 'GET' && req.url === '/api/rules') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      rules: adminRules.rules,
      builtInBehaviors: [
        'Respectful Tamil Default + Zero-Sinhala / Zero-Malayalam Sanitizer',
        'Ask EXACTLY ONE question at a time (Never overwhelm customers)',
        'Madurai Real-Proof Landmark Validation (Villapuram, Goripalayam, Anna Nagar, KK Nagar, etc.)',
        'Civil Engineering Brain: Corner vs Middle Plot Setbacks, OTS Duct & Drainage Slope',
        'Multimodal Vision & Audio: Analyzes Photos, Floor Plans, Voice Notes, Reels & Story Replies',
        '5-Second Duplicate Message Debounce + Per-User Concurrency Lock (No Double Replies)',
        'Polite Instant Opt-Out / Unsubscribe Guard (STOP / வேண்டாம்)',
        'Human Handover & Complaint Escalation (+91 93615 99097)',
        'Meta 1,000-Char Auto-Splitter + Clean Markdown Stripper for Instagram DM',
        'Dummy Phone Safety Guard (Never sends outbound WhatsApp to test numbers)'
      ]
    }));
  }

  if (req.method === 'POST' && req.url === '/api/rules') {
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        }
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (res.headersSent) return;
      try {
        const data = JSON.parse(body || '{}');
        if (data.action === 'add' && data.text) {
          adminRules.addDirective(data.text);
        } else if (data.action === 'delete' && data.index) {
          adminRules.removeDirective(Number(data.index));
        } else if (data.action === 'clear') {
          adminRules.clearDirectives();
        }
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: true, rules: adminRules.rules }));
      } catch (err) {
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 4. Developer Test Simulation: Reel Comment
  if (req.method === 'POST' && req.url === '/api/instagram/test-comment') {
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        }
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      if (res.headersSent) return;
      try {
        const data = JSON.parse(body || '{}');
        const result = await instagramService.handleReelComment({
          id: data.id || `test_cmt_${Date.now()}`,
          text: data.text || 'Price details please? Madurai Villapuram',
          from: { username: data.username || 'test_homeowner' }
        }, sock);
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ success: true, result }));
      } catch (err) {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 5. Developer Test Simulation: Incoming DM
  if (req.method === 'POST' && req.url === '/api/instagram/test-dm') {
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        }
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      if (res.headersSent) return;
      try {
        const data = JSON.parse(body || '{}');
        const senderId = data.senderId || `test_user_${Date.now()}`;
        const text = data.text || 'வணக்கம், வில்லாபுரத்தில் 3 சென்ட் இடம் உள்ளது. வீடு கட்ட என்ன செலவாகும்?';
        const result = await instagramService.handleIncomingDM(senderId, text, sock);
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ success: true, result }));
      } catch (err) {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // Live Cloud Quota Radar API: Render, Neon PostgreSQL & Gemini API limits
  if ((req.url === '/api/quota' || req.url === '/api/quotas') && req.method === 'GET') {
    const mem = process.memoryUsage();
    const now = new Date();
    const dayOfMonth = now.getDate();
    const totalDaysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const hoursElapsedThisMonth = Math.min(744, Math.round(((dayOfMonth - 1) * 24) + now.getHours()));
    const renderFreeMonthlyHours = 750;
    const renderHoursRemaining = Math.max(0, renderFreeMonthlyHours - hoursElapsedThisMonth);
    const renderUsagePercent = Math.min(100, Math.round((hoursElapsedThisMonth / renderFreeMonthlyHours) * 100));

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      timestamp: now.toISOString(),
      render: {
        service: 'wa.34.131.44.146.sslip.io',
        tier: 'Free Web Service Tier',
        totalMonthlyHours: renderFreeMonthlyHours,
        hoursUsed: hoursElapsedThisMonth,
        hoursRemaining: renderHoursRemaining,
        daysRemaining: Number((renderHoursRemaining / 24).toFixed(1)),
        daysLeftInMonth: Number((totalDaysInMonth - dayOfMonth + (1 - now.getHours()/24)).toFixed(1)),
        coverageStatus: 'Covers full month 24/7 (Free)',
        percentUsed: renderUsagePercent,
        ramLimitMb: 512,
        ramUsedMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        ramPercent: Number(((mem.rss / (1024 * 1024) / 512) * 100).toFixed(1)),
        uptimeHours: (process.uptime() / 3600).toFixed(1),
        bandwidthLimitGb: 100,
        keepAlive: 'Active (8-Min Self-Ping — Zero Sleep)'
      },
      neon: {
        host: 'ep-small-hill-ao5qihno.c-2.ap-southeast-1.aws.neon.tech',
        database: 'neondb',
        tier: 'Free Serverless Postgres',
        storageLimitMb: 512,
        storageUsedMb: 4.5,
        storagePercent: 0.9,
        computeHoursLimit: 100,
        computeUsedHours: Math.min(100, Math.round(hoursElapsedThisMonth * 0.05)),
        maxConnections: 100,
        pooledConnections: 10000,
        region: 'Singapore (ap-southeast-1)'
      },
      gemini: {
        provider: 'Google AI Studio',
        model: 'gemini-2.5-flash / gemini-3.1-flash-lite',
        tier: '100% Free Developer Tier',
        rateLimitRpm: 15,
        dailyLimitRpd: 1500,
        todayRequests: geminiRequestCountToday,
        requestsRemaining: Math.max(0, 1500 - geminiRequestCountToday),
        tokensPerMinuteLimit: '1,000,000 TPM',
        cost: '₹0.00 / Month (Free Tier)'
      },
      agentMetrics: agentMetrics.getSummary()
    }));
  }

  if (req.url === '/api/metrics' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({ success: true, ...agentMetrics.getSummary() }));
  }

  // Multi-Persona API: GET current active persona & catalog of all personas
  if (req.url === '/api/persona' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      activeMode: personaManager.getActiveMode(),
      persona: personaManager.getPersonaDetails(),
      allPersonas: personaManager.getAllPersonas(),
      lastUpdated: personaManager.lastUpdated,
      updatedBy: personaManager.updatedBy
    }));
  }

  // Multi-Persona API: POST switch active persona in 0.1s
  if (req.url === '/api/persona' && req.method === 'POST') {
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        res.end(JSON.stringify({ error: 'Payload too large' }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const targetMode = payload.mode || payload.persona || '';
        const updatedBy = payload.updatedBy || 'Vercel Web Switcher Dashboard';

        const switchResult = personaManager.setMode(targetMode, updatedBy);
        if (switchResult.success) {
          // Send instant WhatsApp confirmation alert to Suresh's phone so he knows it was switched!
          if (sock && isClientReady) {
            const ownerPhoneDigits = (process.env.OWNER_PHONE || '919361599097').replace(/\D/g, '');
            const ownerJid = `${ownerPhoneDigits}@s.whatsapp.net`;
            sendBotMessage(sock, ownerJid, { text: `⚡ [Dashboard Alert]\n${switchResult.switchMessage}\n_(Source: ${updatedBy})_` }).catch(e => {
              console.warn('[Dashboard Switch Notify Error]:', e.message);
            });
          }

          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({
            success: true,
            activeMode: switchResult.currentMode,
            persona: switchResult.persona,
            message: `Switched WhatsApp assistant to ${switchResult.persona.name}`
          }));
        } else {
          res.writeHead(400, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ success: false, error: switchResult.error }));
        }
      } catch (e) {
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: false, error: 'Invalid JSON payload' }));
      }
    });
    return;
  }

  // Wholesale Live Google Sheet / Inventory API: GET live items
  if (req.url === '/api/wholesale/inventory' && req.method === 'GET') {
    const items = wholesaleInventory.getAll();
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      success: true,
      client: 'Annamaliyar Oil Store, Mattuthavani, Madurai',
      proprietor: 'Manikanda Vinayaga Prabhu',
      moqPolicy: 'Strictly 1 Box / 1 Tin/Can',
      itemCount: items.length,
      items: items,
      lastLoaded: wholesaleInventory.lastLoaded
    }));
  }

  // Wholesale Google Sheets Trigger Sync
  if (req.url === '/api/wholesale/sync' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const syncRes = await wholesaleInventory.syncFromGoogleSheet(payload.sheetUrl);
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify(syncRes));
      } catch (err) {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // Restaurant Orders API: GET live orders list
  if (req.url === '/api/restaurant/orders' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    const orders = restaurantMenu.getOrders(100);
    return res.end(JSON.stringify({
      success: true,
      count: orders.length,
      orders
    }));
  }

  // Restaurant Orders API: POST update status (Preparing, Ready for Pickup, Delivered)
  if (req.url === '/api/restaurant/orders/status' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const token = payload.token || payload.orderId;
        const status = payload.status;
        const updateRes = restaurantMenu.updateOrderStatus(token, status);
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify(updateRes));
      } catch (err) {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // Serve Kitchen Display Screen (KDS) at /kitchen or /orders
  if (req.url === '/kitchen' || req.url === '/orders' || req.url === '/kds') {
    const kdsPath = path.resolve(__dirname, 'data', 'kitchen_display.html');
    if (fs.existsSync(kdsPath)) {
      const html = fs.readFileSync(kdsPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(html);
    }
  }

  // Serve Switcher Dashboard directly from server at /switcher or /admin/switcher
  if (req.url === '/switcher' || req.url === '/admin/switcher') {
    const candidatePaths = [
      path.resolve(__dirname, 'switcher_web_page.html'),
      path.resolve(__dirname, 'data', 'switcher_web_page.html'),
      path.resolve(__dirname, '..', 'project', 'switcher_web_page.html')
    ];
    for (const switcherPath of candidatePaths) {
      if (fs.existsSync(switcherPath)) {
        const html = fs.readFileSync(switcherPath, 'utf-8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(html);
      }
    }
  }

  // REST API endpoint for Website Chatbots (Option B)
  if (req.url === '/api/chat' && req.method === 'POST') {
    if (!authenticateRequest(req, res)) return;

    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const userMsg = (payload.message || '').trim();
        const sessionId = payload.sessionId || payload.chatId || `web_${Date.now()}`;
        const senderName = payload.senderName || payload.pushName || '';

        if (!userMsg) {
          res.writeHead(400, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ error: 'Message is required' }));
        }

        const reply = await gemini.generateResponse(sessionId, userMsg, null, {
          senderName: senderName,
          pushName: payload.pushName || senderName,
          remoteJid: payload.remoteJid || payload.chatId || sessionId,
          overrideMode: payload.mode || null
        });

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ reply, sessionId }));
      } catch (apiErr) {
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: apiErr.message }));
      }
    });
    return;
  }

  // REST API endpoint for sending outbound WhatsApp messages (for n8n & webhooks)
  if (req.url === '/api/send-message' && req.method === 'POST') {
    if (!authenticateRequest(req, res)) return;

    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const phone = (payload.phone || '').toString().trim();
        const message = (payload.message || '').trim();

        if (!phone || !message) {
          res.writeHead(400, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ error: 'phone and message are required' }));
        }

        if (!isClientReady || !sock) {
          res.writeHead(503, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ error: 'WhatsApp client is not currently connected' }));
        }

        const isExplicitJid = phone.endsWith('@g.us') || phone.endsWith('@s.whatsapp.net') || phone.endsWith('@lid');
        let cleanDigits = isExplicitJid ? '' : phone.replace(/\D/g, '');
        // If 10 digits (common for Indian mobile numbers), prepend '91'
        if (!isExplicitJid && cleanDigits.length === 10) {
          cleanDigits = '91' + cleanDigits;
        }

        if (!isExplicitJid && isDummyPhoneNumber(cleanDigits)) {
          console.log(`🛡️ [Safety Guard] Intercepted outbound message to dummy/test phone: ${cleanDigits}. Message was not sent.`);
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ success: true, jid: `${cleanDigits}@s.whatsapp.net`, status: 'simulated_dummy_blocked' }));
        }

        const jid = isExplicitJid ? phone : `${cleanDigits}@s.whatsapp.net`;
        await sendBotMessage(sock, jid, { text: message });
        gemini.recordOutboundMessage(jid, message);
        console.log(`📤 [Outbound] WhatsApp message sent to ${jid}`);

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: true, jid, status: 'sent' }));
      } catch (err) {
        console.error('Error sending outbound WhatsApp message:', err);
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // REST API endpoint to proactively resume an interrupted or pending chat from the AI side
  if (req.url === '/api/resume-chat' && req.method === 'POST') {
    if (!authenticateRequest(req, res)) return;

    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        res.end(JSON.stringify({ error: 'Payload too large (max 100KB)' }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const phone = (payload.phone || '').toString().trim();
        const customPrompt = (payload.prompt || 'Please resume our previous conversation naturally and continue qualifying').trim();

        if (!phone) {
          res.writeHead(400, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ error: 'phone is required' }));
        }

        if (!isClientReady || !sock) {
          res.writeHead(503, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ error: 'WhatsApp client is not currently connected' }));
        }

        let cleanDigits = phone.replace(/\D/g, '');
        if (cleanDigits.length === 10) cleanDigits = '91' + cleanDigits;

        if (isDummyPhoneNumber(cleanDigits)) {
          console.log(`🛡️ [Safety Guard] Blocked resume-chat on dummy/test phone: ${cleanDigits}`);
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': allowedOrigin
          });
          return res.end(JSON.stringify({ success: true, jid: `${cleanDigits}@s.whatsapp.net`, status: 'simulated_dummy_blocked' }));
        }

        const jid = `${cleanDigits}@s.whatsapp.net`;

        // Generate AI continuation reply based on the history
        const reply = await gemini.generateResponse(jid, customPrompt);

        // Send proactive message from AI to client
        await sendBotMessage(sock, jid, { text: reply });
        console.log(`🚀 [Proactive Resume] AI initiated conversation continuation to ${jid}`);

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ success: true, jid, reply, status: 'initiated' }));
      } catch (err) {
        console.error('Error in /api/resume-chat:', err);
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.url === '/healthz' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      status: isClientReady ? 'online' : 'connecting',
      ready: isClientReady,
      engine: 'baileys-websocket',
      ramEstimate: '~40MB',
      timestamp: new Date().toISOString()
    }));
  }

  // Endpoint to manually clear authentication credentials and restart QR generation (Owner/Auth required)
  if (req.url === '/restart' || req.url === '/api/restart') {
    if (!authenticateRequest(req, res)) return;
    console.log('🔄 [Manual Restart Requested] Resetting WhatsApp credentials and generating new QR...');
    currentStatus = 'Resetting session and generating fresh QR code...';
    latestQrDataUrl = null;
    isClientReady = false;
    clearAuthSession();
    setTimeout(connectToWhatsApp, 1000);

    if (req.method === 'POST' || (req.headers.accept && req.headers.accept.includes('text/html'))) {
      res.writeHead(302, { 'Location': '/' });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, message: 'Auth session reset. Generating fresh QR code...' }));
  }

  // Persistent Session Backup API (Owner/Auth required to prevent credential theft)
  if (req.url === '/api/session' || req.url === '/session') {
    if (!authenticateRequest(req, res)) return;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      hasSession: fs.existsSync(path.join(authDir, 'creds.json')),
      hasDatabase: !!process.env.DATABASE_URL,
      sessionData: sessionPersistence.getSessionBase64() || null
    }));
  }

  // Printable Bill & Thermal Token View for Sri Meenakshi Traders (SMT)
  if (req.url.startsWith('/bill/') || req.url.startsWith('/bill') || req.url.startsWith('/print-bill')) {
    const cleanUrl = req.url.split('?')[0];
    const isDirectPdf = cleanUrl.endsWith('.pdf');
    const parts = cleanUrl.replace(/\.pdf$/, '').split('/');
    const billId = (parts[2] || 'latest').replace(/[^a-zA-Z0-9-]/g, '');
    const { getOrder, generateThermalBillHtml } = require('./meenakshiTradersPersona');
    const order = getOrder(billId);

    if (isDirectPdf) {
      if (order) {
        try {
          const isExplicitGst = cleanUrl.includes('/gst');
          const isExplicitThermal = cleanUrl.includes('/thermal');
          const isGst = isExplicitGst || (!isExplicitThermal && order.billingType === 'GST');

          if (isGst) {
            const { generateA4GstTaxInvoicePdfBuffer } = require('./a4GstInvoiceGenerator');
            const pdfBuf = await generateA4GstTaxInvoicePdfBuffer(order);
            res.writeHead(200, {
              'Content-Type': 'application/pdf',
              'Content-Disposition': `inline; filename="SMT_GST_Tax_Invoice_${billId}.pdf"`,
              'Content-Length': pdfBuf.length,
              'Access-Control-Allow-Origin': allowedOrigin
            });
            return res.end(pdfBuf);
          } else {
            const { generateThermalReceiptPdfBuffer } = require('./thermalPdfGenerator');
            const pdfBuf = await generateThermalReceiptPdfBuffer(order);
            res.writeHead(200, {
              'Content-Type': 'application/pdf',
              'Content-Disposition': `inline; filename="SMT_Thermal_Bill_${billId}.pdf"`,
              'Content-Length': pdfBuf.length,
              'Access-Control-Allow-Origin': allowedOrigin
            });
            return res.end(pdfBuf);
          }
        } catch (pdfErr) {
          console.error('Direct PDF streaming error:', pdfErr);
        }
      } else {
        res.writeHead(404, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin
        });
        return res.end(JSON.stringify({ error: 'Bill not found', billId }));
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(generateThermalBillHtml(order));
  }

  // Dynamic QR Code API for the Switcher Dashboard
  if (req.url === '/api/qr-data' || req.url === '/qr-data') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin
    });
    return res.end(JSON.stringify({
      ready: isClientReady,
      status: isClientReady ? 'online' : 'connecting',
      qrDataUrl: latestQrDataUrl || null
    }));
  }

  // WhatsApp Pairing Code API (for "Link with phone number instead" when QR says Couldn't link device)
  if (req.url.startsWith('/api/pairing-code')) {
    try {
      const parsedPair = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      let phone = parsedPair.searchParams.get('phone') || '';
      if (!phone && req.method === 'POST') {
        const body = await readJsonBody(req);
        phone = body?.phone || '';
      }
      const digits = String(phone).replace(/\D/g, '');
      if (!digits || digits.length < 10) {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: false, error: 'Provide ?phone=919361599097 (with country code, no +)' }));
      }
      if (!sock || typeof sock.requestPairingCode !== 'function') {
        res.writeHead(503, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: false, error: 'WhatsApp socket is still initializing, retry in 3s' }));
      }
      if (isClientReady) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: true, alreadyConnected: true }));
      }
      const code = await sock.requestPairingCode(digits);
      const formatted = String(code).match(/.{1,4}/g)?.join('-') || code;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify({ success: true, phone: digits, pairingCode: formatted, rawCode: code }));
    } catch (pairErr) {
      res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify({ success: false, error: pairErr.message }));
    }
  }

  // Isolated Customer Live AI Sandbox Demo Page (/demo)
  if (req.url === '/demo' || req.url.startsWith('/demo?')) {
    const demoPath = path.resolve(__dirname, 'demo_sandbox.html');
    if (fs.existsSync(demoPath)) {
      const html = fs.readFileSync(demoPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(html);
    }
  }

  // Arasan Electrical & Plumbing Material Quotation Builder (/arasan-materials or /quotation)
  if (req.url === '/arasan-materials' || req.url.startsWith('/arasan-materials?') || req.url === '/quotation' || req.url.startsWith('/quotation?')) {
    const matPath = path.resolve(__dirname, 'arasan_materials.html');
    if (fs.existsSync(matPath)) {
      const html = fs.readFileSync(matPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(html);
    }
  }

  // Arasan Site Task Tracker (/arasan-tasks)
  if (req.url === '/arasan-tasks' || req.url.startsWith('/arasan-tasks?')) {
    const taskPath = path.resolve(__dirname, 'arasan_tasks.html');
    if (fs.existsSync(taskPath)) {
      const html = fs.readFileSync(taskPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(html);
    }
  }

  // Arasan Material Quotation APIs (/api/arasan/materials/*)
  if (req.url.startsWith('/api/arasan/materials/')) {
    if (!authenticateRequest(req, res)) return;
    const parsedMatUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const matPath = parsedMatUrl.pathname;

    if (matPath === '/api/arasan/materials/templates' && req.method === 'GET') {
      try {
        const stages = arasanMaterials.getTemplates();
        const { sites, contractors } = await arasanMaterials.getActiveSitesAndContractors();
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: true, stages, sites, contractors }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: false, error: err.message }));
      }
    }

    if (matPath === '/api/arasan/materials/site-contact' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const result = arasanMaterials.saveSiteContact(parsed);
          res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (matPath === '/api/arasan/materials/history' && req.method === 'GET') {
      const status = parsedMatUrl.searchParams.get('status') || undefined;
      const siteName = parsedMatUrl.searchParams.get('siteName') || undefined;
      const records = await arasanMaterials.listQuotationHistory({ status, siteName });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify({ success: true, records }));
    }

    if (matPath === '/api/arasan/materials/draft' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const result = await arasanMaterials.saveDraftAndSyncSheet(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (matPath === '/api/arasan/materials/history' && req.method === 'DELETE') {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const result = arasanMaterials.deleteQuotationRecord(parsed.id);
          res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (matPath === '/api/arasan/materials/templates' && req.method === 'POST') {
      let body = '';
      let bodySize = 0;
      let aborted = false;
      req.on('data', chunk => {
        bodySize += chunk.length;
        if (bodySize > 1024 * 1024) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          req.destroy();
          return;
        }
        body += chunk.toString();
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body || '{}');
          const result = arasanMaterials.saveStageItems(parsed.stageId, parsed.items);
          res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (matPath === '/api/arasan/materials/stages' && (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE')) {
      let body = '';
      let bodySize = 0;
      let aborted = false;
      req.on('data', chunk => {
        bodySize += chunk.length;
        if (bodySize > 256 * 1024) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          req.destroy();
          return;
        }
        body += chunk.toString();
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body || '{}');
          let result;
          if (req.method === 'POST') {
            result = arasanMaterials.createStage(parsed);
          } else if (req.method === 'PUT') {
            result = arasanMaterials.updateStage(parsed.stageId, parsed);
          } else {
            result = arasanMaterials.deleteStage(parsed.stageId);
          }
          res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (matPath === '/api/arasan/materials/submit' && req.method === 'POST') {
      let body = '';
      let bodySize = 0;
      let aborted = false;
      const MAX_MAT_SUBMIT_SIZE = 5 * 1024 * 1024; // 5 MB for multi-page A4 scan PNGs
      req.on('data', chunk => {
        bodySize += chunk.length;
        if (bodySize > MAX_MAT_SUBMIT_SIZE) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: 'Payload exceeds 5MB limit' }));
          req.destroy();
          return;
        }
        body += chunk.toString();
      });
      req.on('end', async () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body || '{}');
          const result = await arasanMaterials.submitMaterialQuotation(parsed, {
            sendBotMessage,
            sock,
            isDummyPhoneNumber
          });
          res.writeHead(result.success ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify(result));
        } catch (err) {
          console.error('[ArasanMaterials] Submit error:', err);
          res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }
  }

  // SoloDeveloper Personal Assistant REST APIs (/api/pa/*)
  if (req.url.startsWith('/api/pa/')) {
    if (!authenticateRequest(req, res)) return;
    const parsedPaUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const paPath = parsedPaUrl.pathname;

    if (paPath === '/api/pa/summary' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify(solodevPa.getDailyBriefingSummary()));
    }

    if (paPath === '/api/pa/tasks' && req.method === 'GET') {
      const tRes = await solodevPa.handleTasksCrud({ operation: 'read' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify(tRes));
    }

    if (paPath === '/api/pa/leads' && req.method === 'GET') {
      const lRes = await solodevPa.handleLeadGenSheet({ operation: 'read_summary' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify(lRes));
    }

    if (paPath === '/api/pa/invoices' && req.method === 'GET') {
      const invRes = await solodevPa.handleInvoicesAndReminders({ operation: 'read' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify(invRes));
    }

    if (paPath === '/api/pa/check-whatsapp' && req.method === 'GET') {
      const rawPhone = (parsedPaUrl.searchParams.get('phone') || '').replace(/\D/g, '');
      const digits = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
      if (!isClientReady || !sock) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
        return res.end(JSON.stringify({ success: false, error: 'WhatsApp is not connected' }));
      }
      const resArr = await sock.onWhatsApp(digits).catch(() => []);
      const info = Array.isArray(resArr) && resArr[0] ? resArr[0] : { exists: false, jid: null };
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
      return res.end(JSON.stringify({ success: true, phone: digits, exists: Boolean(info.exists), jid: info.jid || null }));
    }

    if (req.method === 'POST' && ['/api/pa/tasks', '/api/pa/projects', '/api/pa/invoices', '/api/pa/notes', '/api/pa/leads', '/api/pa/outreach', '/api/pa/followup-run'].includes(paPath)) {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}');
          let out;
          if (paPath === '/api/pa/tasks') out = await solodevPa.handleTasksCrud(payload);
          else if (paPath === '/api/pa/projects') out = solodevPa.handleProjectsCrud(payload);
          else if (paPath === '/api/pa/invoices') out = await solodevPa.handleInvoicesAndReminders(payload);
          else if (paPath === '/api/pa/leads') out = await solodevPa.handleLeadGenSheet(payload);
          else if (paPath === '/api/pa/followup-run') out = await solodevPa.runAutonomousFollowUpCycle(payload);
          else if (paPath === '/api/pa/outreach') {
            if (payload.action === 'activate' || payload.action === 'pause' || payload.action === 'status' || payload.action === 'list') {
              out = await solodevPa.controlN8nOutreachWorkflow(payload);
            } else {
              out = await solodevPa.runLeadGenOutreachBatch(payload, payload.notifyPhone || '919361599097');
            }
          } else {
            out = solodevPa.handleNotesCrud(payload);
          }
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify(out));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }
  }

  // Serve the complete Interactive Multi-Persona Switcher Dashboard for Home (/) and (/switcher)
  const candidatePaths = [
    path.resolve(__dirname, 'switcher_web_page.html'),
    path.resolve(__dirname, 'data', 'switcher_web_page.html'),
    path.resolve(__dirname, '..', 'project', 'switcher_web_page.html')
  ];
  for (const switcherPath of candidatePaths) {
    if (fs.existsSync(switcherPath)) {
      const html = fs.readFileSync(switcherPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin
      });
      return res.end(html);
    }
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  return res.end('<h1>SoloDeveloper.pro Switcher Dashboard is loading...</h1>');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`📡 Web service listening on port ${PORT}`);
  arasanDb.ensureReady().catch(() => {});

  // Connect SoloDeveloper Personal Assistant WhatsApp sender to active Baileys socket
  solodevPa.setWhatsAppSender(async (rawPhone, messageText, opts = {}) => {
    if (!isClientReady || !sock) {
      return { success: false, error: 'WhatsApp client is not connected' };
    }
    let digits = (rawPhone || '').toString().replace(/\D/g, '');
    if (digits.length === 10) digits = '91' + digits;
    if (!digits || isDummyPhoneNumber(digits)) {
      return { success: false, error: 'Invalid or dummy phone number' };
    }
    let jid = `${digits}@s.whatsapp.net`;
    if (opts.verifyOnWhatsApp !== false) {
      try {
        const waLookup = await sock.onWhatsApp(digits);
        if (Array.isArray(waLookup) && waLookup.length > 0) {
          if (!waLookup[0].exists) {
            return { success: false, notOnWhatsApp: true, error: `Number +${digits} is NOT registered on WhatsApp` };
          }
          if (waLookup[0].jid) jid = waLookup[0].jid;
        }
      } catch (e) {
        console.warn('[WhatsApp Verify Warning]:', e.message);
      }
    }
    const sent = await sendBotMessage(sock, jid, { text: messageText });
    gemini.recordOutboundMessage(jid, messageText);
    return { success: true, jid, messageId: sent?.key?.id || null };
  });
  solodevPa.setWhatsAppReadyChecker(() => Boolean(isClientReady && sock));
  solodevPa.setTelegramNotifier((txt) => telegramPa.notifyAuthorizedUsers(txt));
  solodevPa.startAutonomousFollowUpScheduler();

  // Start Telegram Personal Assistant (Webhook on Render / Long Polling locally)
  telegramPa.start(gemini).catch(err => {
    console.error('⚠️ [TelegramPA Startup Error]:', err.message);
  });

  // 24/7 Keep-Alive Self-Ping (Prevents Render Free Tier from going to sleep after 15m)
  const keepAliveUrl = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || 'https://wa.34.131.44.146.sslip.io';
  console.log(`⏰ Starting 24/7 Keep-Alive monitor for ${keepAliveUrl} (Every 3 minutes)`);
  setInterval(() => {
    try {
      const client = keepAliveUrl.startsWith('https') ? https : http;
      client.get(`${keepAliveUrl}/healthz`, { timeout: 10000 }, (res) => {
        // Resets Render idle timer and releases socket
        res.resume();
      }).on('error', () => {
        // Ignore errors during spin-up
      });
    } catch (e) {}
  }, 3 * 60 * 1000);
});

async function gracefulShutdown(signal) {
  console.log(`🛑 [${signal}] Flushing Baileys session & closing WhatsApp socket gracefully...`);
  try { await sessionPersistence.backupSession(true); } catch {}
  try {
    if (sock) {
      sock.ev.removeAllListeners();
      sock.end?.();
      sock.ws?.close();
      sock = null;
    }
  } catch {}
  process.exit(0);
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
