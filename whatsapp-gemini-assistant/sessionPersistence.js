const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const authDir = path.resolve(__dirname, '.baileys_auth');
const credsFilePath = path.join(authDir, 'creds.json');
const BUNDLE_SESSION_ID = process.env.SESSION_BUNDLE_ID || 'baileys_auth_bundle_v1';
const LEGACY_SESSION_ID = 'default_session';

class SessionPersistence {
  constructor() {
    this.isRestored = false;
    this.databaseUrl = process.env.DATABASE_URL || null;
    this.pgClient = null;
    this.lastBackupAt = 0;
    this.pendingBackupTimer = null;
  }

  // Get PostgreSQL client if DATABASE_URL (e.g. Neon) is provided
  async getDbClient() {
    if (!this.databaseUrl) return null;
    if (this.pgClient) return this.pgClient;

    try {
      const { Client } = require('pg');
      const client = new Client({
        connectionString: this.databaseUrl,
        ssl: /@(localhost|127\.0\.0\.1)[:/]/i.test(this.databaseUrl) ? false : { rejectUnauthorized: false }
      });
      client.on('error', (err) => {
        console.warn('⚠️ [Postgres Session Client Error]:', err.message);
        this.pgClient = null;
      });
      await client.connect();
      await client.query(`
        CREATE TABLE IF NOT EXISTS baileys_sessions (
          session_id TEXT PRIMARY KEY,
          creds_data TEXT NOT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);
      this.pgClient = client;
      console.log('🐘 [Neon/Postgres] Session persistence connected successfully!');
      return this.pgClient;
    } catch (err) {
      console.warn('⚠️ [Postgres Connection Skipped]:', err.message);
      return null;
    }
  }

  async saveKvState(sessionId, obj) {
    try {
      const db = await this.getDbClient();
      if (!db) return false;
      const serialized = JSON.stringify(obj);
      await db.query(`
        INSERT INTO baileys_sessions (session_id, creds_data, updated_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (session_id)
        DO UPDATE SET creds_data = EXCLUDED.creds_data, updated_at = NOW();
      `, [String(sessionId), serialized]);
      return true;
    } catch (err) {
      console.warn(`⚠️ [KV Save Error] ${sessionId}:`, err.message);
      return false;
    }
  }

  async loadKvState(sessionId) {
    try {
      const db = await this.getDbClient();
      if (!db) return null;
      const res = await db.query(
        'SELECT creds_data FROM baileys_sessions WHERE session_id = $1 LIMIT 1',
        [String(sessionId)]
      );
      if (res.rows && res.rows[0]?.creds_data) {
        return JSON.parse(res.rows[0].creds_data);
      }
    } catch (err) {
      console.warn(`⚠️ [KV Load Error] ${sessionId}:`, err.message);
    }
    return null;
  }

  // Auto-restore full .baileys_auth folder from DB or SESSION_DATA env var on server boot
  async restoreSession() {
    try {
      if (!fs.existsSync(authDir)) {
        fs.mkdirSync(authDir, { recursive: true });
      }

      if (fs.existsSync(credsFilePath) && fs.statSync(credsFilePath).size > 50) {
        console.log('✅ [Session] Local creds.json found and loaded from disk.');
        this.isRestored = true;
        return true;
      }

      const isCustomBundle = Boolean(process.env.SESSION_BUNDLE_ID && process.env.SESSION_BUNDLE_ID !== 'baileys_auth_bundle_v1');

      // 1. Try restoring from SESSION_DATA environment variable (primary instance only)
      if (!isCustomBundle && process.env.SESSION_DATA && process.env.SESSION_DATA.trim().length > 20) {
        try {
          const raw = Buffer.from(process.env.SESSION_DATA.trim(), 'base64').toString('utf8');
          JSON.parse(raw);
          fs.writeFileSync(credsFilePath, raw, 'utf8');
          console.log('⚡ [Session Restore] Restored creds.json from SESSION_DATA env var.');
          this.isRestored = true;
          return true;
        } catch (e) {
          console.warn('⚠️ [Session Restore] Failed to parse SESSION_DATA env var:', e.message);
        }
      }

      // 2. Restore FULL .baileys_auth bundle (creds + Signal pre-keys/sessions/app-state) from Neon DB
      const db = await this.getDbClient();
      if (db) {
        const bundleRes = await db.query(
          'SELECT creds_data FROM baileys_sessions WHERE session_id = $1 LIMIT 1',
          [BUNDLE_SESSION_ID]
        );
        if (bundleRes.rows?.[0]?.creds_data) {
          try {
            const jsonStr = zlib.gunzipSync(Buffer.from(bundleRes.rows[0].creds_data, 'base64')).toString('utf8');
            const filesMap = JSON.parse(jsonStr);
            let fileCount = 0;
            for (const [fname, content] of Object.entries(filesMap)) {
              const safeName = path.basename(fname);
              if (!safeName.endsWith('.json')) continue;
              fs.writeFileSync(path.join(authDir, safeName), String(content), 'utf8');
              fileCount++;
            }
            if (fileCount > 0 && fs.existsSync(credsFilePath)) {
              console.log(`🐘 [Session Restore] Restored full Baileys auth bundle (${fileCount} key files) from Neon PostgreSQL!`);
              this.isRestored = true;
              return true;
            }
          } catch (e) {
            console.warn('⚠️ [Session Restore] Bundle unzip failed, trying legacy creds:', e.message);
          }
        }

        // 3. Fallback to legacy creds.json row (primary instance only)
        if (!isCustomBundle) {
          const res = await db.query(
            'SELECT creds_data FROM baileys_sessions WHERE session_id = $1 LIMIT 1',
            [LEGACY_SESSION_ID]
          );
          if (res.rows?.[0]?.creds_data) {
            fs.writeFileSync(credsFilePath, res.rows[0].creds_data, 'utf8');
            console.log('🐘 [Session Restore] Restored legacy creds.json from Neon PostgreSQL.');
            this.isRestored = true;
            return true;
          }
        }
      }

      console.log('ℹ️ [Session] No existing saved session found. Ready for first-time QR scan.');
      return false;
    } catch (err) {
      console.error('Error in restoreSession:', err.message);
      return false;
    }
  }

  // Backup full .baileys_auth folder (throttled every 5s unless force=true)
  async backupSession(force = false) {
    const now = Date.now();
    if (!force && now - this.lastBackupAt < 5000) {
      if (!this.pendingBackupTimer) {
        this.pendingBackupTimer = setTimeout(() => {
          this.pendingBackupTimer = null;
          this.backupSession(true).catch(() => {});
        }, 5000);
      }
      return;
    }
    this.lastBackupAt = now;

    try {
      if (!fs.existsSync(credsFilePath)) return;
      const credsRaw = fs.readFileSync(credsFilePath, 'utf8');
      if (!credsRaw || credsRaw.length < 50) return;

      const filesMap = {};
      let totalBytes = 0;
      for (const fname of fs.readdirSync(authDir)) {
        if (!fname.endsWith('.json')) continue;
        const fullPath = path.join(authDir, fname);
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile() || stat.size > 512 * 1024) continue;
          if (totalBytes + stat.size > 4 * 1024 * 1024) continue;
          filesMap[fname] = fs.readFileSync(fullPath, 'utf8');
          totalBytes += stat.size;
        } catch {}
      }

      const db = await this.getDbClient();
      if (db) {
        const compressedBundle = zlib.gzipSync(Buffer.from(JSON.stringify(filesMap), 'utf8')).toString('base64');
        await db.query(`
          INSERT INTO baileys_sessions (session_id, creds_data, updated_at)
          VALUES ($1, $2, NOW())
          ON CONFLICT (session_id)
          DO UPDATE SET creds_data = EXCLUDED.creds_data, updated_at = NOW();
        `, [BUNDLE_SESSION_ID, compressedBundle]);

        await db.query(`
          INSERT INTO baileys_sessions (session_id, creds_data, updated_at)
          VALUES ($1, $2, NOW())
          ON CONFLICT (session_id)
          DO UPDATE SET creds_data = EXCLUDED.creds_data, updated_at = NOW();
        `, [LEGACY_SESSION_ID, credsRaw]);

        console.log(`🐘 [Session Backup] Saved ${Object.keys(filesMap).length} auth files (${Math.round(compressedBundle.length / 1024)}KB) to Neon DB.`);
      }

      this.latestBase64 = Buffer.from(credsRaw, 'utf8').toString('base64');
    } catch (err) {
      console.warn('Session backup warning:', err.message);
    }
  }

  async clearRemoteSession() {
    try {
      const db = await this.getDbClient();
      if (!db) return;
      await db.query('DELETE FROM baileys_sessions WHERE session_id IN ($1, $2)', [BUNDLE_SESSION_ID, LEGACY_SESSION_ID]);
      console.log('🗑️ [Session Clear] Cleared logged-out WhatsApp session from Neon DB.');
    } catch (err) {
      console.warn('Clear remote session warning:', err.message);
    }
  }

  getSessionBase64() {
    if (this.latestBase64) return this.latestBase64;
    try {
      if (fs.existsSync(credsFilePath)) {
        const raw = fs.readFileSync(credsFilePath, 'utf8');
        return Buffer.from(raw, 'utf8').toString('base64');
      }
    } catch (_) {}
    return null;
  }
}

module.exports = new SessionPersistence();
