/**
 * Photo Authenticity & Anti-Old-Photo Guard
 * Detects:
 * 1. Exact duplicate photos (SHA-256 hash match against previously uploaded photos)
 * 2. Forwarded WhatsApp photos (contextInfo.isForwarded / forwardingScore > 0)
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, 'data');
const HASH_STORE_FILE = path.resolve(DATA_DIR, 'photo_hashes.json');
const MAX_STORED_HASHES = 2000;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getISTTimestamp() {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

function loadHashes() {
  try {
    if (fs.existsSync(HASH_STORE_FILE)) {
      const raw = fs.readFileSync(HASH_STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw || '{}');
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    }
  } catch (err) {
    console.warn('[PhotoGuard] Failed to read hash store:', err.message);
  }
  return {};
}

function saveHashes(store) {
  try {
    ensureDataDir();
    const keys = Object.keys(store);
    if (keys.length > MAX_STORED_HASHES) {
      // Keep the most recent entries
      const sorted = keys.sort((a, b) => (store[a].createdAtMs || 0) - (store[b].createdAtMs || 0));
      const toDelete = sorted.slice(0, keys.length - MAX_STORED_HASHES);
      for (const k of toDelete) delete store[k];
    }
    fs.writeFileSync(HASH_STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[PhotoGuard] Failed to save hash store:', err.message);
  }
}

/**
 * Checks if an incoming image is a duplicate or forwarded old photo,
 * and records new unique photos for future checks.
 */
function inspectPhoto({ base64Data, isForwarded = false, forwardingScore = 0, senderName = 'Unknown', caption = '' }) {
  if (!base64Data) {
    return { isDuplicate: false, isForwarded: false, warningPrompt: '' };
  }

  const hash = crypto.createHash('sha256').update(base64Data).digest('hex');
  const store = loadHashes();
  const existing = store[hash];
  const forwarded = Boolean(isForwarded || Number(forwardingScore) > 0);

  const alerts = [];

  if (existing) {
    alerts.push(
      `DUPLICATE_OLD_PHOTO: This exact image was ALREADY uploaded earlier on ${existing.istTime || existing.isoDate} by ${existing.senderName || 'someone'} (caption: "${existing.caption || 'none'}").`
    );
  }

  if (forwarded) {
    alerts.push(
      `FORWARDED_PHOTO: This image was FORWARDED in WhatsApp (forwardingScore=${forwardingScore || 1}), meaning it may be an old photo rather than a live camera photo.`
    );
  }

  // Record if it's brand new
  if (!existing) {
    store[hash] = {
      hash,
      istTime: getISTTimestamp(),
      isoDate: new Date().toISOString().split('T')[0],
      createdAtMs: Date.now(),
      senderName,
      caption: (caption || '').slice(0, 120)
    };
    saveHashes(store);
  }

  let warningPrompt = '';
  if (alerts.length > 0) {
    warningPrompt = `\n\n[🚨 SYSTEM PHOTO GUARD ALERT — OLD/FORWARDED PHOTO DETECTED]\n` +
      alerts.join('\n') +
      `\nINSTRUCTION: Do NOT blindly accept this photo as fresh today's proof (especially for tool returns, site progress, or bills). Politely warn the user in Tamil that this looks like an old/already-uploaded/forwarded photo (mentioning the previous date/sender if duplicate) and ask them to take and send a NEW live camera photo right now!`;
  }

  return {
    hash,
    isDuplicate: Boolean(existing),
    previousUpload: existing || null,
    isForwarded: forwarded,
    warningPrompt
  };
}

module.exports = {
  inspectPhoto
};
