/**
 * Photo Authenticity & Anti-Old-Photo Guard
 * Detects:
 * 1. Exact duplicate photos (SHA-256 hash match against previously uploaded photos)
 * 2. Forwarded WhatsApp photos (contextInfo.isForwarded / forwardingScore > 0)
 * 3. EXIF Metadata (DateTimeOriginal & GPS Latitude/Longitude) from original/Document photos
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

function getISTDateStr(d = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  } catch {
    const istOffset = 5.5 * 60 * 60 * 1000;
    return new Date(d.getTime() + istOffset).toISOString().split('T')[0];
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
 * Lightweight zero-dependency JPEG EXIF parser
 * Extracts DateTimeOriginal, DateTime, and GPS coordinates when preserved (e.g. WhatsApp Document photos)
 */
function extractExifMetadata(buffer) {
  const result = {
    hasExif: false,
    dateTimeOriginal: null,
    exifDateOnly: null,
    gpsLat: null,
    gpsLon: null,
    mapsUrl: null
  };

  try {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return result;
    // Check JPEG SOI marker (0xFFD8)
    if (buffer[0] !== 0xFF || buffer[1] !== 0xD8) return result;

    let offset = 2;
    while (offset + 4 < buffer.length) {
      if (buffer[offset] !== 0xFF) break;
      const marker = buffer[offset + 1];
      if (marker === 0xDA || marker === 0xD9) break; // SOS or EOI

      const segLen = buffer.readUInt16BE(offset + 2);
      if (marker === 0xE1 && segLen >= 8) {
        // APP1 segment: check "Exif\0\0"
        if (buffer.toString('ascii', offset + 4, offset + 10) === 'Exif\0\0') {
          const tiffStart = offset + 10;
          if (tiffStart + 8 > buffer.length) break;

          const endianStr = buffer.toString('ascii', tiffStart, tiffStart + 2);
          const isLE = endianStr === 'II';
          if (!isLE && endianStr !== 'MM') break;

          const readU16 = (pos) => (pos + 2 <= buffer.length ? (isLE ? buffer.readUInt16LE(pos) : buffer.readUInt16BE(pos)) : 0);
          const readU32 = (pos) => (pos + 4 <= buffer.length ? (isLE ? buffer.readUInt32LE(pos) : buffer.readUInt32BE(pos)) : 0);

          const readAscii = (valOffset, count) => {
            const start = tiffStart + valOffset;
            if (start < 0 || start + count > buffer.length) return '';
            return buffer.toString('ascii', start, start + count).replace(/\0+$/, '').trim();
          };

          const readRational = (valOffset) => {
            const pos = tiffStart + valOffset;
            if (pos + 8 > buffer.length) return 0;
            const num = readU32(pos);
            const den = readU32(pos + 4);
            return den ? num / den : 0;
          };

          const readDms = (valOffset) => {
            const d = readRational(valOffset);
            const m = readRational(valOffset + 8);
            const s = readRational(valOffset + 16);
            return d + m / 60 + s / 3600;
          };

          const parseIFD = (ifdRelOffset) => {
            const ifdPos = tiffStart + ifdRelOffset;
            if (ifdPos + 2 > buffer.length) return [];
            const count = readU16(ifdPos);
            const entries = [];
            for (let i = 0; i < count; i++) {
              const entryPos = ifdPos + 2 + i * 12;
              if (entryPos + 12 > buffer.length) break;
              entries.push({
                tag: readU16(entryPos),
                type: readU16(entryPos + 2),
                count: readU32(entryPos + 4),
                valueOffset: readU32(entryPos + 8),
                rawValuePos: entryPos + 8
              });
            }
            return entries;
          };

          result.hasExif = true;
          const ifd0Offset = readU32(tiffStart + 4);
          const ifd0 = parseIFD(ifd0Offset);

          let exifIfdOffset = null;
          let gpsIfdOffset = null;

          for (const e of ifd0) {
            if (e.tag === 0x0132 && e.type === 2 && e.count > 4) {
              const dt = readAscii(e.valueOffset, e.count);
              if (dt && !result.dateTimeOriginal) result.dateTimeOriginal = dt;
            } else if (e.tag === 0x8769) {
              exifIfdOffset = e.valueOffset;
            } else if (e.tag === 0x8825) {
              gpsIfdOffset = e.valueOffset;
            }
          }

          if (exifIfdOffset) {
            const exifEntries = parseIFD(exifIfdOffset);
            for (const e of exifEntries) {
              if ((e.tag === 0x9003 || e.tag === 0x9004) && e.type === 2 && e.count > 4) {
                const dt = readAscii(e.valueOffset, e.count);
                if (dt) {
                  result.dateTimeOriginal = dt;
                  if (e.tag === 0x9003) break;
                }
              }
            }
          }

          if (result.dateTimeOriginal && /^\d{4}:\d{2}:\d{2}/.test(result.dateTimeOriginal)) {
            result.exifDateOnly = result.dateTimeOriginal.slice(0, 10).replace(/:/g, '-');
          }

          if (gpsIfdOffset) {
            const gpsEntries = parseIFD(gpsIfdOffset);
            let latRef = 'N';
            let lonRef = 'E';
            let latVal = null;
            let lonVal = null;

            for (const e of gpsEntries) {
              if (e.tag === 1) {
                latRef = buffer.toString('ascii', e.rawValuePos, e.rawValuePos + 1).toUpperCase();
              } else if (e.tag === 2 && e.count >= 3) {
                latVal = readDms(e.valueOffset);
              } else if (e.tag === 3) {
                lonRef = buffer.toString('ascii', e.rawValuePos, e.rawValuePos + 1).toUpperCase();
              } else if (e.tag === 4 && e.count >= 3) {
                lonVal = readDms(e.valueOffset);
              }
            }

            if (latVal !== null && lonVal !== null && !Number.isNaN(latVal) && !Number.isNaN(lonVal)) {
              const finalLat = latRef === 'S' ? -latVal : latVal;
              const finalLon = lonRef === 'W' ? -lonVal : lonVal;
              if (Math.abs(finalLat) <= 90 && Math.abs(finalLon) <= 180 && (finalLat !== 0 || finalLon !== 0)) {
                result.gpsLat = Number(finalLat.toFixed(6));
                result.gpsLon = Number(finalLon.toFixed(6));
                result.mapsUrl = `https://maps.google.com/?q=${result.gpsLat},${result.gpsLon}`;
              }
            }
          }
          break;
        }
      }
      offset += 2 + segLen;
    }
  } catch (err) {
    console.warn('[PhotoGuard] EXIF parse warning:', err.message);
  }

  return result;
}

/**
 * Checks if an incoming image is a duplicate, forwarded, or has old EXIF date/GPS metadata,
 * and records new unique photos for future checks.
 */
function inspectPhoto({ base64Data, isForwarded = false, forwardingScore = 0, senderName = 'Unknown', caption = '' }) {
  if (!base64Data) {
    return { isDuplicate: false, isForwarded: false, isOldExifDate: false, exif: null, warningPrompt: '', metaContext: '' };
  }

  const buffer = Buffer.from(base64Data, 'base64');
  const hash = crypto.createHash('sha256').update(base64Data).digest('hex');
  const store = loadHashes();
  const existing = store[hash];
  const forwarded = Boolean(isForwarded || Number(forwardingScore) > 0);
  const exif = extractExifMetadata(buffer);
  const todayIST = getISTDateStr();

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

  let isOldExifDate = false;
  if (exif.exifDateOnly && exif.exifDateOnly < todayIST) {
    isOldExifDate = true;
    alerts.push(
      `OLD_CAMERA_EXIF_DATE: Camera EXIF DateTimeOriginal is "${exif.dateTimeOriginal}" (${exif.exifDateOnly}), which is OLDER than today (${todayIST})!`
    );
  }

  // Record if it's brand new
  if (!existing) {
    store[hash] = {
      hash,
      istTime: getISTTimestamp(),
      isoDate: todayIST,
      createdAtMs: Date.now(),
      senderName,
      caption: (caption || '').slice(0, 120),
      exifDateTime: exif.dateTimeOriginal || null,
      gps: exif.mapsUrl || null
    };
    saveHashes(store);
  }

  let metaContext = '';
  if (exif.hasExif && (exif.dateTimeOriginal || exif.mapsUrl)) {
    metaContext = `\n[📍 CAMERA EXIF METADATA DETECTED: Captured="${exif.dateTimeOriginal || 'Unknown'}"${exif.mapsUrl ? `, GPS=${exif.gpsLat},${exif.gpsLon} (${exif.mapsUrl})` : ''}]`;
  }

  let warningPrompt = '';
  if (alerts.length > 0) {
    warningPrompt = `\n\n[🚨 SYSTEM PHOTO GUARD ALERT — OLD/FORWARDED PHOTO DETECTED]\n` +
      alerts.join('\n') +
      `\nINSTRUCTION: Do NOT blindly accept this photo as fresh today's proof (especially for tool returns, site progress, or bills). Politely warn the user in Tamil that this is an old/already-uploaded/forwarded photo (mentioning the previous date/EXIF date if available) and ask them to take and send a NEW live camera photo right now!`;
  }

  return {
    hash,
    isDuplicate: Boolean(existing),
    previousUpload: existing || null,
    isForwarded: forwarded,
    isOldExifDate,
    exif,
    metaContext,
    warningPrompt
  };
}

module.exports = {
  inspectPhoto,
  extractExifMetadata
};
