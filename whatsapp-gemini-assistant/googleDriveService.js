const crypto = require('crypto');
const https = require('https');
const path = require('path');
const fs = require('fs');
let arasanDb = null;
try { arasanDb = require('./arasanDb'); } catch (_) {}

const KEY_FILE = path.resolve(__dirname, 'google_drive_key.json');

// Dedicated Google Service Account for Arasan Electrical & Plumbing Drive Automation
const BUILTIN_SERVICE_ACCOUNT = {
  type: "service_account",
  project_id: "n8n-whatsapp-491418",
  private_key_id: "1b6e755b09f93e559c9c26f0d828a5391b71a9bf",
  private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDLJTy7VcTsk3Uj\nkHTk0imxEKAH8ktn8KAqLxo9BFmCc1A2St5M20hYkySB05r5Sy/yNE3aG7CHgpl1\nt5rHQnaZxyjjrUOu7mCQYEL0r5KMdAbi46OfgtlRklAKrYOpN//XGDr1M3gO9brM\nQsXDPANpotKqZ99t99BMP7jJ3Sn1tk2rBd91+sgNaC/CsGuV/OyLDYN+gcIm6Q+e\n4UHM3cMZlqWxmj2/huEN2+CU6Ow+n2yedlpFp3S2akD4znQOrAp5pOVqKpbTJV6g\nRgpneCz3mYBA7x7ZkCwKt1NY3NdvIBCYdFbOAzgBZ69bcMzXTibCinrkgxDiHvvN\n24OobXlhAgMBAAECggEADrEs68WVE6EfNd5tkzEJ9+GNGWtc0xx0O6jNcSqeiKXr\nYAnZJbOET3emNRzclqQT8ySfmXiAM29uxt9BD/aOxP9s8HkoWH9VYjZmu/NIxOS4\nAh0sSSM5sWxvYoj7E+LWG4ndQGejtWfwmx5HLErBBRj+uyP+ZPcpIaKdgZKqcA1J\naWo+qvwPYe/pftc6JmvCr6Ao4gs/qCV93dizSTcxsBlhhPep+G4hsLGiYG013Spz\n6t6wgPvi8B220Btw/Op9a7F6EcKm7qm5mSF4+c14KTOCzlOIHY126s7z3boRY8TD\nlcGoJK/qDqvDdbAZi+48lxA8/NnIOeXh9nO/c4KsmwKBgQDyGTzq95TvaG48dfYm\nS19+U+m/hXpoBB5MCPhsz1doPKB7CayBphOO9fc1niDapckLNT0J8oKYeKotRhJ6\naruid6tBq7kNuhh0Un+Nnxji8EmruEFL8DPgNdLaCS+fyuPd4HhY3cMw2NLcLw01\nVLvymg1SSfijdig54JjEzIYEnwKBgQDWz2b+a1QxKuNZx5keKXdpFODkKTLmjOoS\nQFp/o/oM39ai3ToZiD9GdFwCRLa3OfXNEC6byS41VMS8E3iXlVSasg3soIceydqS\nkBQFw9s3xdncu/h4JIP6Oaov8k4pb8hmG8FgzceG1ZhbAxOwWmh6yZfPWMcPEu5U\nl3+6eq3B/wKBgQDBrissFzHRbgxy1jQ8YqRc3ijsjY5l1JWgYrTL5/yXaZlBlXWq\nqwCOqHxDKuRBx8vU6ZyRbq/H5xDN83co9GZ0DaS2fvkm4DBcLvvYguVX+MAXXuru\nI5Z80tKCmEK/ZYNyp/ffsFpNo8jdWc8JUWajKVdq8760lvyLgQD2wGCfJQKBgQCe\nEez2V0CTFb5LOKeiHF10hBqhiveb1CIC4Dw4JRBCHQ0yt5yjYTE+xS1XtfzGg+4u\nwjOqC7bnI8PJqoJY+VhSpae9crs7msoug7tYKrHMLtmMpv3GWwiLP5fOxH1j3JAZ\nI19/vq2OuOruPitk4IJ1qJb/y5Jfs0ySDxG8xb3LPQKBgDgcYmpEAJNYPZamF+ze\n+w29wIm1L3RcYOuUT1jLQDbrTbqL1w2YxHtrX0AwjivNdzVj1p3yUMxymxt+xU/G\nKvj6FjbVWk3uDMcZimwtL6CuFzt8gXNq5u9LU/35hVLHCDeH4OsJxEBm3HvDNObM\nDLHEi3+IFD3PvSa9co4tD2zB\n-----END PRIVATE KEY-----\n",
  client_email: "drive-automation@n8n-whatsapp-491418.iam.gserviceaccount.com"
};

class GoogleDriveService {
  constructor() {
    this.keyData = null;
    this.cachedToken = null;
    this.tokenExpiry = 0;
    this.loadKey();
  }

  loadKey() {
    try {
      if (process.env.GOOGLE_DRIVE_KEY_JSON) {
        this.keyData = JSON.parse(process.env.GOOGLE_DRIVE_KEY_JSON);
        console.log(`🔑 [GoogleDriveService] Loaded service account from ENV: ${this.keyData.client_email}`);
        return;
      }
      if (fs.existsSync(KEY_FILE)) {
        this.keyData = JSON.parse(fs.readFileSync(KEY_FILE, 'utf-8'));
        console.log(`🔑 [GoogleDriveService] Loaded service account from file: ${this.keyData.client_email}`);
        return;
      }
      // Built-in fallback
      if (BUILTIN_SERVICE_ACCOUNT && BUILTIN_SERVICE_ACCOUNT.private_key) {
        this.keyData = BUILTIN_SERVICE_ACCOUNT;
        console.log(`🔑 [GoogleDriveService] Loaded built-in service account: ${this.keyData.client_email}`);
      }
    } catch (e) {
      console.warn(`[GoogleDriveService] Could not load key:`, e.message);
    }
  }

  getISTDateString(d = new Date()) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    } catch {
      const istOffset = 5.5 * 60 * 60 * 1000;
      return new Date(d.getTime() + istOffset).toISOString().split('T')[0];
    }
  }

  isConfigured() {
    return Boolean(this.keyData && this.keyData.client_email && this.keyData.private_key);
  }

  async getAccessToken() {
    const now = Math.floor(Date.now() / 1000);
    if (this.cachedToken && this.tokenExpiry > now + 300) {
      return this.cachedToken;
    }

    if (!this.isConfigured()) {
      throw new Error('Google Drive service account key not configured.');
    }

    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claimSet = Buffer.from(JSON.stringify({
      iss: this.keyData.client_email,
      scope: 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    })).toString('base64url');

    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${header}.${claimSet}`);
    const signature = signer.sign(this.keyData.private_key, 'base64url');
    const jwt = `${header}.${claimSet}.${signature}`;
    const postData = 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + jwt;

    const resData = await this._makeHttpRequest('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, postData);

    const parsed = JSON.parse(resData);
    if (!parsed.access_token) {
      throw new Error(`Failed to get Google OAuth2 token: ${resData}`);
    }

    this.cachedToken = parsed.access_token;
    this.tokenExpiry = now + 3500;
    return this.cachedToken;
  }

  async findFolder(folderName, parentId = null) {
    const token = await this.getAccessToken();
    let q = `mimeType = 'application/vnd.google-apps.folder' and name = '${folderName.replace(/'/g, "\\'")}' and trashed = false`;
    if (parentId) {
      q += ` and '${parentId}' in parents`;
    }

    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)`;
    const resData = await this._makeHttpRequest(url, {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    const parsed = JSON.parse(resData);
    if (parsed.files && parsed.files.length > 0) {
      return parsed.files[0];
    }
    return null;
  }

  async createFolder(folderName, parentId = null) {
    const token = await this.getAccessToken();
    const metadata = {
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder'
    };
    if (parentId) {
      metadata.parents = [parentId];
    }

    const body = JSON.stringify(metadata);
    const resData = await this._makeHttpRequest('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, body);

    const folder = JSON.parse(resData);
    await this.makePublicReadable(folder.id);
    return folder;
  }

  async getOrCreateSiteFolder(siteName, stageName) {
    try {
      // 1. Root Folder: Use Arasan electrical & plumbing folder shared by Suresh
      const rootFolderId = '1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';

      // 2. Site Folder inside Arasan electrical & plumbing
      const sanitizedSite = siteName.trim();
      let siteFolder = await this.findFolder(sanitizedSite, rootFolderId);
      if (!siteFolder) {
        siteFolder = await this.createFolder(sanitizedSite, rootFolderId);
      }

      // 3. Stage Subfolder inside Site Folder
      const sanitizedStage = stageName.trim();
      let stageFolder = await this.findFolder(sanitizedStage, siteFolder.id);
      if (!stageFolder) {
        stageFolder = await this.createFolder(sanitizedStage, siteFolder.id);
      }

      return {
        folderId: stageFolder.id,
        folderName: stageFolder.name,
        webViewLink: stageFolder.webViewLink || `https://drive.google.com/drive/folders/${stageFolder.id}`
      };
    } catch (e) {
      console.warn(`[GoogleDriveService] Error setting up site folder: ${e.message}`);
      return {
        folderId: null,
        webViewLink: `https://drive.google.com/drive/folders/1kFr-vNqFYDBbraiu11YD1Marn2siMcFo`
      };
    }
  }

  async renameSiteFolder(siteName, oldStageName, newStageName) {
    try {
      const token = await this.getAccessToken();
      const rootFolderId = '1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';
      
      const siteFolder = await this.findFolder(siteName.trim(), rootFolderId);
      if (!siteFolder) {
        return { success: false, error: `Site folder "${siteName}" not found in Google Drive.` };
      }

      const oldClean = oldStageName.trim();
      const newClean = newStageName.trim().replace(/\s+/g, '_');

      // Search for folders under siteFolder
      const q = `mimeType = 'application/vnd.google-apps.folder' and '${siteFolder.id}' in parents and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)`;
      const resData = await this._makeHttpRequest(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const parsed = JSON.parse(resData);
      const targetFolder = (parsed.files || []).find(f => 
        f.name.toLowerCase() === oldClean.toLowerCase() ||
        f.name.toLowerCase() === oldClean.replace(/\s+/g, '_').toLowerCase() ||
        f.name.toLowerCase().includes(oldClean.toLowerCase())
      );

      if (!targetFolder) {
        return { success: false, error: `Folder matching "${oldStageName}" not found under ${siteName}.` };
      }

      // Rename the physical folder
      const renameBody = JSON.stringify({ name: newClean });
      await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files/${targetFolder.id}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(renameBody)
        }
      }, renameBody);

      // Rename files inside folder
      try {
        const fileListRes = await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files?q='${targetFolder.id}'+in+parents+and+trashed=false&fields=files(id,name)`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const files = JSON.parse(fileListRes).files || [];
        for (const f of files) {
          if (f.name.includes(oldClean) || f.name.includes(oldClean.replace(/\s+/g, '_'))) {
            const newFileName = f.name.replace(oldClean, newClean).replace(oldClean.replace(/\s+/g, '_'), newClean);
            const patchBody = JSON.stringify({ name: newFileName });
            await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
              method: 'PATCH',
              headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(patchBody)
              }
            }, patchBody);
          }
        }
      } catch (fileErr) {
        console.warn('[renameSiteFolder] Error updating file names:', fileErr.message);
      }

      return {
        success: true,
        siteName,
        oldStage: oldStageName,
        newStage: newClean,
        folderId: targetFolder.id,
        folderUrl: `https://drive.google.com/drive/folders/${targetFolder.id}`
      };
    } catch (err) {
      console.error('[renameSiteFolder] Error:', err.message);
      return { success: false, error: err.message };
    }
  }

  async fetchLatestSitePhotoFromDrive(siteQuery, stageQuery = 'All') {
    try {
      const token = await this.getAccessToken();
      const rootId = '1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';

      // 1. Find site folder matching siteQuery
      const listRes = await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files?q='${rootId}'+in+parents+and+mimeType='application/vnd.google-apps.folder'+and+trashed=false&fields=files(id,name,webViewLink)`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const folders = JSON.parse(listRes).files || [];
      const cleanSite = (siteQuery || '').trim().toLowerCase();
      const targetSite = folders.find(f => {
        const name = f.name.toLowerCase();
        return name.includes(cleanSite) || cleanSite.includes(name);
      });

      if (!targetSite) {
        console.log(`[fetchLatestSitePhotoFromDrive] Site "${siteQuery}" not found among folders:`, folders.map(f => f.name));
        return null;
      }

      // 2. Find subfolders & images
      const subRes = await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files?q='${targetSite.id}'+in+parents+and+trashed=false&fields=files(id,name,mimeType,webViewLink)`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const children = JSON.parse(subRes).files || [];

      let targetFile = null;
      let stageName = 'General_Work';
      let stageFolderLink = targetSite.webViewLink || `https://drive.google.com/drive/folders/${targetSite.id}`;

      // Check subfolders matching stageQuery
      const subfolders = children.filter(c => c.mimeType === 'application/vnd.google-apps.folder');
      for (const sub of subfolders) {
        if (stageQuery && stageQuery !== 'all' && stageQuery !== 'general') {
          const matchStage = sub.name.toLowerCase().includes(stageQuery.toLowerCase());
          if (!matchStage) continue;
        }
        const imgRes = await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files?q='${sub.id}'+in+parents+and+mimeType+contains+'image/'+and+trashed=false&fields=files(id,name,createdTime,webViewLink)&orderBy=createdTime+desc`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const imgs = JSON.parse(imgRes).files || [];
        if (imgs.length > 0) {
          targetFile = imgs[0];
          stageName = sub.name;
          stageFolderLink = sub.webViewLink || `https://drive.google.com/drive/folders/${sub.id}`;
          break;
        }
      }

      // If no image found in specific subfolder, search all subfolders
      if (!targetFile) {
        for (const sub of subfolders) {
          const imgRes = await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files?q='${sub.id}'+in+parents+and+mimeType+contains+'image/'+and+trashed=false&fields=files(id,name,createdTime,webViewLink)&orderBy=createdTime+desc`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          const imgs = JSON.parse(imgRes).files || [];
          if (imgs.length > 0) {
            targetFile = imgs[0];
            stageName = sub.name;
            stageFolderLink = sub.webViewLink || `https://drive.google.com/drive/folders/${sub.id}`;
            break;
          }
        }
      }

      if (!targetFile) {
        return null;
      }

      // 3. Download binary to local cache
      const mediaDir = path.resolve(__dirname, 'data', 'site_media');
      if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
      const localPath = path.join(mediaDir, targetFile.name);

      await new Promise((resolve, reject) => {
        const fileStream = fs.createWriteStream(localPath);
        https.get(`https://www.googleapis.com/drive/v3/files/${targetFile.id}?alt=media`, {
          headers: { 'Authorization': `Bearer ${token}` }
        }, res => {
          res.pipe(fileStream);
          fileStream.on('finish', () => {
            fileStream.close();
            resolve();
          });
        }).on('error', reject);
      });

      console.log(`📸 [Live Drive Download] Downloaded ${targetFile.name} (${fs.statSync(localPath).size} bytes) for ${targetSite.name}`);
      return {
        siteName: targetSite.name,
        stage: stageName,
        fileName: targetFile.name,
        localFilePath: localPath,
        driveFolderUrl: stageFolderLink
      };
    } catch (err) {
      console.warn('[fetchLatestSitePhotoFromDrive] Error:', err.message);
      return null;
    }
  }

  async uploadSitePhotoViaAppsScript(siteName, stage, fileName, imageBuffer) {
    const url = process.env.APPS_SCRIPT_WEBAPP_URL || 'https://script.google.com/macros/s/AKfycbwQvR4FHoG1abqy7pJDYlfAlkS1lcS0CNrFEPy9KwfOIjsJKTDYmdKIYI6DjqHWwrIa/exec';
    const payload = JSON.stringify({
      siteName,
      stage,
      fileName,
      imageBase64: imageBuffer.toString('base64')
    });

    return new Promise((resolve) => {
      try {
        const parsed = new URL(url);
        const req = https.request({
          hostname: parsed.hostname,
          path: parsed.pathname + parsed.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          }
        }, res => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            https.get(res.headers.location, rRes => {
              let rBody = '';
              rRes.on('data', d => rBody += d);
              rRes.on('end', () => {
                try {
                  const parsed = JSON.parse(rBody);
                  console.log('☁️ [GoogleAppsScript] Uploaded image to Drive:', parsed.fileUrl || parsed.folderUrl);
                  resolve(parsed);
                } catch(e) {
                  resolve({ success: false, error: rBody });
                }
              });
            }).on('error', err => {
              console.warn('[AppsScript Redirect Error]:', err.message);
              resolve({ success: false, error: err.message });
            });
            return;
          }

          let body = '';
          res.on('data', d => body += d);
          res.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              resolve(parsed);
            } catch(e) {
              resolve({ success: false, error: body });
            }
          });
        });

        req.on('error', err => {
          console.warn('[AppsScript Request Error]:', err.message);
          resolve({ success: false, error: err.message });
        });

        req.write(payload);
        req.end();
      } catch (err) {
        console.warn('[AppsScript Error]:', err.message);
        resolve({ success: false, error: err.message });
      }
    });
  }

  async appendPhotoLogToSheet(record) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const row = [
        record.timestamp || new Date().toISOString(),
        record.date || this.getISTDateString(),
        record.siteName || 'Site',
        record.workType || 'Roof Concrete Electrical Pipes',
        'Arasan MEP Team',
        record.loggedByChat || 'WhatsApp Group',
        record.driveFolderUrl || 'https://drive.google.com/drive/folders/1kFr-vNqFYDBbraiu11YD1Marn2siMcFo',
        String(record.photoCount || 1),
        record.notes || 'Site photo archive',
        'Verified & Archived'
      ];
      const appendBody = JSON.stringify({ values: [row] });
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Photos_Log!A:J:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);
      console.log('📊 [GoogleSheet] Appended site photo log to sheet:', record.siteName);
      return JSON.parse(res);
    } catch (e) {
      console.warn('[GoogleSheet] Error appending to sheet:', e.message);
      return null;
    }
  }

  async recordDailyAttendanceAndAdvance(entry) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const dateStr = entry.date || this.getISTDateString();
      const row = [
        dateStr,
        String(entry.laborId || ''),
        entry.name || 'Worker',
        entry.siteAllocated || 'General Site',
        String(entry.dailyRate || 850),
        entry.attendanceStatus || 'Present',
        String(entry.advanceAmount || 0),
        entry.workType || 'General'
      ];
      const appendBody = JSON.stringify({ values: [row] });
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A:H:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);
      console.log(`📋 [GoogleSheet] Appended attendance/site log for ${entry.name} (${entry.siteAllocated})`);
      if (arasanDb) {
        arasanDb.insertAttendance({
          date: dateStr,
          laborId: entry.laborId,
          name: entry.name,
          siteAllocated: entry.siteAllocated,
          dailyRate: entry.dailyRate,
          attendanceStatus: entry.attendanceStatus,
          advanceAmount: entry.advanceAmount,
          workType: entry.workType
        }).catch(() => {});
      }
      return JSON.parse(res);
    } catch (e) {
      console.warn('[GoogleSheet] Error appending attendance:', e.message);
      return null;
    }
  }

  async getAttendanceAndAdvanceSummary(laborName = null, days = 7) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const resData = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(resData).values || [];

      const cutoffDate = days > 0 ? (() => {
        const d = new Date(Date.now() + 5.5 * 3600 * 1000);
        d.setUTCDate(d.getUTCDate() - (days - 1));
        return d.toISOString().split('T')[0];
      })() : null;

      // Group by laborer
      const summaryMap = new Map();
      const cleanTarget = (laborName || '').toLowerCase().trim();

      for (const r of rows) {
        const [date, laborId, name, site, rateStr, status, advanceStr] = r;
        if (!name) continue;
        const rDate = String(date || '').trim();
        if (cutoffDate && rDate && rDate < cutoffDate) continue;
        const normName = name.trim();
        if (cleanTarget === 'pandi' && normName.toLowerCase().includes('paal')) continue;
        if (cleanTarget && cleanTarget !== 'all' && !normName.toLowerCase().includes(cleanTarget) && !cleanTarget.includes(normName.toLowerCase())) {
          continue;
        }

        if (!summaryMap.has(normName)) {
          summaryMap.set(normName, {
            name: normName,
            laborId: laborId || '',
            daysWorked: 0,
            dailyRate: Number(rateStr) || 850,
            totalGross: 0,
            totalAdvance: 0,
            sitesVisited: new Set(),
            advanceDetails: []
          });
        }

        const item = summaryMap.get(normName);
        if (site && !site.toLowerCase().includes('leave') && !site.toLowerCase().includes('off') && site !== '-') {
          item.sitesVisited.add(site);
        }
        const dailyRate = Number(rateStr) || item.dailyRate || 850;
        item.dailyRate = dailyRate;

        // Attendance day weight
        const st = (status || '').toLowerCase();
        let dayWeight = 0;
        if (st.includes('present') || st.includes('on') || st.includes('முழு நாள்')) {
          dayWeight = 1;
        } else if (st.includes('half') || st.includes('அரை')) {
          dayWeight = 0.5;
        } else if (st.includes('leave') || st.includes('absent') || st.includes('off')) {
          dayWeight = 0;
        }

        item.daysWorked += dayWeight;
        item.totalGross += (dayWeight * dailyRate);

        const adv = Number(advanceStr) || 0;
        if (adv > 0) {
          item.totalAdvance += adv;
          item.advanceDetails.push({ date, amount: adv, notes: (status && status !== 'Present' ? status : 'Advance') });
        }
      }

      // Compute Net Payable for each worker
      const results = [];
      for (const [name, data] of summaryMap.entries()) {
        const netPayable = Math.max(0, data.totalGross - data.totalAdvance);
        results.push({
          name: data.name,
          laborId: data.laborId,
          daysWorked: data.daysWorked,
          dailyRate: data.dailyRate,
          grossSalary: data.totalGross,
          totalAdvanceDeducted: data.totalAdvance,
          netPayable: netPayable,
          sitesVisited: Array.from(data.sitesVisited).join(', ') || '-',
          advanceDetails: data.advanceDetails
        });
      }

      return results;
    } catch (e) {
      console.warn('[GoogleSheet] Error reading attendance summary:', e.message);
      return [];
    }
  }

  async recordWeeklySalarySettlement(record) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const row = [
        record.weekPeriod || 'This Week',
        String(record.laborId || ''),
        record.name || 'Worker',
        String(record.daysWorked || 0),
        String(record.dailyRate || 850),
        String(record.grossSalary || 0),
        String(record.totalAdvanceDeducted || 0),
        String(record.netPayable || 0),
        record.paymentStatus || 'Pending',
        record.paidDate || ''
      ];
      const appendBody = JSON.stringify({ values: [row] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Weekly_Salary_Settlement!A:J:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);
      console.log(`💰 [GoogleSheet] Appended weekly salary settlement for ${record.name}: Net ₹${record.netPayable}`);
      if (arasanDb) arasanDb.insertWeeklySalary(record).catch(() => {});
      return true;
    } catch (e) {
      console.warn('[GoogleSheet] Error recording salary settlement:', e.message);
      return false;
    }
  }

  async recordGeneralExpense({ date, category = 'Petrol', workerName = 'Team', siteName = 'General', amount = 0, paidBy = 'Self', notes = '', trade = 'Common' }) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const headers = ['Date', 'Category', 'Worker_Or_Person', 'Site_Name', 'Amount_INR', 'Paid_By', 'Notes', 'Logged_At', 'Trade'];
      await this.ensureSheetTab('General_Expenses_Log', headers);

      const dateStr = date || this.getISTDateString();
      const loggedAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      const cleanTrade = trade || 'Common';
      const row = [
        dateStr,
        String(category || 'Petrol'),
        String(workerName || 'Team'),
        String(siteName || 'General'),
        Number(amount) || 0,
        String(paidBy || 'Self'),
        String(notes || ''),
        loggedAt,
        String(cleanTrade)
      ];

      const appendBody = JSON.stringify({ values: [row] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/General_Expenses_Log!A:I:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);
      console.log(`⛽ [GoogleSheet] Logged ${category} expense: ₹${amount} (${workerName} / ${siteName} / ${cleanTrade})`);
      if (arasanDb) arasanDb.insertGeneralExpense({ date: dateStr, category, workerName, siteName, amount, paidBy, notes, trade: cleanTrade }).catch(() => {});
      return { success: true, date: dateStr, category, workerName, siteName, amount: Number(amount) || 0, paidBy, notes, trade: cleanTrade };
    } catch (e) {
      console.warn('[GoogleSheet] Error recording general expense:', e.message);
      return { success: false, error: e.message };
    }
  }

  async getGeneralExpenses({ category = null, workerName = null, siteName = null, days = 7 } = {}) {
    try {
      if (arasanDb && arasanDb.isConfigured()) {
        const sqlRes = await arasanDb.getGeneralExpenses({ category, workerName, siteName, days });
        if (sqlRes && sqlRes.success && sqlRes.expenses.length > 0) {
          return sqlRes;
        }
      }
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const headers = ['Date', 'Category', 'Worker_Or_Person', 'Site_Name', 'Amount_INR', 'Paid_By', 'Notes', 'Logged_At'];
      await this.ensureSheetTab('General_Expenses_Log', headers);

      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/General_Expenses_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];

      const cutoffDate = days > 0 ? (() => {
        const d = new Date(Date.now() + 5.5 * 3600 * 1000);
        d.setUTCDate(d.getUTCDate() - (days - 1));
        return d.toISOString().split('T')[0];
      })() : null;

      const filtered = [];
      for (const r of rows) {
        const rDate = String(r[0] || '').trim();
        const rCat = String(r[1] || '').trim();
        const rWorker = String(r[2] || '').trim();
        const rSite = String(r[3] || '').trim();
        const rAmt = Number(String(r[4] || '0').replace(/[^\d.-]/g, '')) || 0;
        const rPaidBy = String(r[5] || '').trim();
        const rNotes = String(r[6] || '').trim();

        if (cutoffDate && rDate && rDate < cutoffDate) continue;
        if (category && rCat.toLowerCase() !== category.toLowerCase()) continue;
        if (workerName && !rWorker.toLowerCase().includes(workerName.toLowerCase())) continue;
        if (siteName && !rSite.toLowerCase().includes(siteName.toLowerCase())) continue;

        filtered.push({ date: rDate, category: rCat, workerName: rWorker, siteName: rSite, amount: rAmt, paidBy: rPaidBy, notes: rNotes });
      }

      const totalAmount = filtered.reduce((sum, x) => sum + x.amount, 0);
      return { success: true, expenses: filtered, totalAmount };
    } catch (e) {
      console.warn('[GoogleSheet] Error reading general expenses:', e.message);
      return { success: false, expenses: [], totalAmount: 0, error: e.message };
    }
  }

  async markWeeklySalaryPaid(workerName = 'All', paidDate = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const actualPaidDate = paidDate || this.getISTDateString();

      // Read current rows from Weekly_Salary_Settlement
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Weekly_Salary_Settlement!A2:J`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanTarget = (workerName || '').toLowerCase().trim();

      const updatedStatusList = [];
      let updatedCount = 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const name = (row[2] || '').trim();
        const currentStatus = (row[8] || 'Pending').trim();
        if (cleanTarget === 'pandi' && name.toLowerCase().includes('paal')) continue;
        const isMatch = (cleanTarget === 'all' || cleanTarget === '' || name.toLowerCase().includes(cleanTarget) || cleanTarget.includes(name.toLowerCase()));

        if (isMatch && currentStatus !== 'Leave' && currentStatus !== 'Paid') {
          const rowIndex = i + 2; // 1-based, skipping header
          const updateBody = JSON.stringify({ values: [['Paid', actualPaidDate]] });
          await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Weekly_Salary_Settlement!I${rowIndex}:J${rowIndex}?valueInputOption=USER_ENTERED`, {
            method: 'PUT',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(updateBody)
            }
          }, updateBody);
          updatedStatusList.push({ name, paidDate: actualPaidDate });
          updatedCount++;
        }
      }

      console.log(`✅ [GoogleSheet] Marked ${updatedCount} worker(s) salary as Paid on ${actualPaidDate}`);
      if (arasanDb && updatedCount > 0) {
        arasanDb.markWeeklySalaryPaid(workerName, actualPaidDate).catch(() => {});
      }
      return { success: true, updatedCount, updatedStatusList, paidDate: actualPaidDate };
    } catch (e) {
      console.warn('[GoogleSheet] Error marking salary paid:', e.message);
      return { success: false, error: e.message };
    }
  }

  async getDailyAttendanceLogs(date = null, workerName = null, siteName = null, statusFilter = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];

      const cleanDate = (date || '').trim();
      const cleanWorker = (workerName || '').toLowerCase().trim();
      const cleanSite = (siteName || '').toLowerCase().trim();
      const cleanStatus = (statusFilter || '').toLowerCase().trim();

      const matchedRows = [];
      for (const r of rows) {
        const [rDate, laborId, name, site, salary, status, advance, workType] = r;
        if (!name) continue;

        if (cleanDate && cleanDate !== 'all' && rDate !== cleanDate) {
          continue;
        }
        if (cleanWorker === 'pandi' && name.toLowerCase().includes('paal')) {
          continue;
        }
        if (cleanWorker && cleanWorker !== 'all' && !name.toLowerCase().includes(cleanWorker) && !cleanWorker.includes(name.toLowerCase())) {
          continue;
        }
        if (cleanSite && cleanSite !== 'all' && !(site || '').toLowerCase().includes(cleanSite)) {
          continue;
        }
        if (cleanStatus && cleanStatus !== 'all' && !(status || '').toLowerCase().includes(cleanStatus)) {
          continue;
        }

        matchedRows.push({
          date: rDate,
          laborId,
          name: (name || '').trim(),
          site: (site || '-').trim(),
          salary: salary || '0',
          status: (status || 'Present').trim(),
          advance: advance || '0',
          workType: (workType || 'General').trim()
        });
      }

      return matchedRows;
    } catch (e) {
      console.warn('[GoogleSheet] Error reading daily attendance logs:', e.message);
      return [];
    }
  }

  async updateDailyAttendanceRecord(date, targetWorker, updates = {}) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const cleanDate = date || this.getISTDateString();
      const cleanTarget = (targetWorker || '').toLowerCase().trim();

      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];

      let updatedRowIndex = -1;
      let existingRow = null;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const rDate = (r[0] || '').trim();
        const rName = (r[2] || '').trim().toLowerCase();
        if (cleanTarget === 'pandi' && rName.includes('paal')) continue;

        if (rDate === cleanDate && (rName.includes(cleanTarget) || cleanTarget.includes(rName))) {
          updatedRowIndex = i + 2; // 1-based, skipping header
          existingRow = r;
          break;
        }
      }

      if (updatedRowIndex === -1) {
        return { success: false, error: `Row not found for ${targetWorker} on ${cleanDate}` };
      }

      const newRow = [
        updates.date || existingRow[0],
        String(updates.laborId !== undefined ? updates.laborId : existingRow[1]),
        updates.name || existingRow[2],
        updates.site || existingRow[3],
        String(updates.dailyRate !== undefined ? updates.dailyRate : existingRow[4]),
        updates.status || existingRow[5],
        String(updates.advance !== undefined ? updates.advance : existingRow[6]),
        updates.workType || existingRow[7] || 'General'
      ];

      const putBody = JSON.stringify({ values: [newRow] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A${updatedRowIndex}:H${updatedRowIndex}?valueInputOption=USER_ENTERED`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(putBody)
        }
      }, putBody);

      console.log(`✅ [GoogleSheet] Corrected attendance row ${updatedRowIndex} for ${newRow[2]} on ${cleanDate}`);
      return { success: true, rowIndex: updatedRowIndex, updatedRow: newRow };
    } catch (e) {
      console.warn('[GoogleSheet] Error updating attendance record:', e.message);
      return { success: false, error: e.message };
    }
  }

  async recordSiteBill(entry, imageBuffer = null, fileName = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const dateStr = entry.date || this.getISTDateString();

      let driveLink = '';
      let fileId = '';

      if (imageBuffer && fileName) {
        try {
          const uploadRes = await this.uploadSitePhotoViaAppsScript(entry.siteName || 'General', 'Bills', fileName, imageBuffer);
          if (uploadRes && uploadRes.success) {
            driveLink = uploadRes.fileUrl || uploadRes.folderUrl || '';
            fileId = uploadRes.fileId || '';
          }
        } catch (upErr) {
          console.warn('[GoogleDriveService] Bill image upload warning:', upErr.message);
        }
      }

      const cleanTrade = entry.trade || 'Common';
      const row = [
        dateStr,
        entry.siteName || 'General Site',
        entry.workerName || 'Worker',
        entry.paidOutBy || entry.paidBy || 'Arasan Owner',
        entry.billOwedBy || 'Contractor',
        String(entry.amount || 0),
        entry.collectionStatus || 'Pending Collection',
        entry.receivedDate || (entry.collectionStatus === 'Received' ? dateStr : ''),
        entry.details || 'Site materials purchase',
        driveLink || entry.driveLink || '',
        fileId || entry.fileId || '',
        new Date().toISOString(),
        cleanTrade
      ];

      const appendBody = JSON.stringify({ values: [row] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!A:M:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);

      console.log(`🧾 [GoogleSheet] Appended bill of ₹${entry.amount} for ${entry.siteName} (${cleanTrade}, Paid out: ${entry.paidOutBy || entry.paidBy}, Owed by: ${entry.billOwedBy}, Status: ${entry.collectionStatus || 'Pending Collection'})`);
      if (arasanDb) {
        arasanDb.insertSiteBill({
          date: dateStr,
          siteName: entry.siteName,
          workerName: entry.workerName,
          paidOutBy: entry.paidOutBy || entry.paidBy,
          billOwedBy: entry.billOwedBy,
          amount: entry.amount,
          collectionStatus: entry.collectionStatus || 'Pending Collection',
          receivedDate: entry.receivedDate || (entry.collectionStatus === 'Received' ? dateStr : ''),
          details: entry.details,
          driveLink: driveLink || entry.driveLink || '',
          trade: cleanTrade
        }).catch(() => {});
      }
      return { success: true, row, driveLink, fileId, status: entry.collectionStatus || 'Pending Collection' };
    } catch (e) {
      console.warn('[GoogleSheet] Error recording bill:', e.message);
      return { success: false, error: e.message };
    }
  }

  async updateBillCollectionStatus(siteName, billOwedBy = '', amount = null, newStatus = 'Received') {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!A2:L`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = (siteName || '').toLowerCase().trim();
      const cleanOwed = (billOwedBy || '').toLowerCase().trim();
      const targetAmount = amount ? Number(amount) : null;

      let targetRowIndex = -1;
      let matchedBill = null;

      // Look backwards for most recent matching pending bill
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        const [rDate, rSite, rWorker, rPaidOut, rOwedBy, rAmount, rStatus] = r;
        const statusLower = (rStatus || '').toLowerCase();
        if (!statusLower.includes('pending')) continue; // already received

        const siteMatch = !cleanSite || cleanSite === 'all' || (rSite || '').toLowerCase().includes(cleanSite);
        const owedMatch = !cleanOwed || (rOwedBy || '').toLowerCase().includes(cleanOwed) || (rPaidOut || '').toLowerCase().includes(cleanOwed);
        const amtMatch = !targetAmount || Math.abs((Number(rAmount) || 0) - targetAmount) < 10;

        if (siteMatch && (owedMatch || amtMatch)) {
          targetRowIndex = i + 2;
          matchedBill = {
            date: rDate,
            site: rSite,
            worker: rWorker,
            paidOutBy: rPaidOut,
            owedBy: rOwedBy,
            amount: rAmount,
            details: r[8] || ''
          };
          break;
        }
      }

      // Fallback: match by site if only 1 pending bill exists for that site
      if (targetRowIndex === -1 && cleanSite && cleanSite !== 'all') {
        for (let i = rows.length - 1; i >= 0; i--) {
          const r = rows[i];
          const [rDate, rSite, rWorker, rPaidOut, rOwedBy, rAmount, rStatus] = r;
          if ((rStatus || '').toLowerCase().includes('pending') && (rSite || '').toLowerCase().includes(cleanSite)) {
            targetRowIndex = i + 2;
            matchedBill = { date: rDate, site: rSite, worker: rWorker, paidOutBy: rPaidOut, owedBy: rOwedBy, amount: rAmount, details: r[8] || '' };
            break;
          }
        }
      }

      if (targetRowIndex === -1) {
        return { success: false, error: 'பொருத்தமான நிலுவையில் உள்ள பில் (Pending Bill) எதுவும் காணப்படவில்லை.' };
      }

      const todayStr = this.getISTDateString();
      const updateBody = JSON.stringify({
        values: [[newStatus, todayStr]]
      });

      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!G${targetRowIndex}:H${targetRowIndex}?valueInputOption=USER_ENTERED`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(updateBody)
        }
      }, updateBody);

      console.log(`✅ [GoogleSheet] Marked bill in row ${targetRowIndex} as ${newStatus} (₹${matchedBill.amount})`);
      return { success: true, matchedBill, targetRowIndex, newStatus, receivedDate: todayStr };
    } catch (err) {
      console.warn('[GoogleSheet] Error updating bill collection status:', err.message);
      return { success: false, error: err.message };
    }
  }

  async getPendingBillsSummary(siteName = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!A2:L`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = (siteName || '').toLowerCase().trim();

      let totalPendingContractor = 0;
      let totalPendingHouseOwner = 0;
      let totalPendingOther = 0;
      const pendingList = [];

      for (const r of rows) {
        const [rDate, rSite, rWorker, rPaidOut, rOwedBy, rAmount, rStatus, rRecDate, rDetails, rLink] = r;
        if (!rSite && !rAmount) continue;
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;

        const status = (rStatus || 'Pending Collection').trim();
        const amt = Number(rAmount) || 0;
        const owed = (rOwedBy || 'Contractor').trim();

        if (status.toLowerCase().includes('pending')) {
          if (owed.toLowerCase().includes('contractor')) {
            totalPendingContractor += amt;
          } else if (owed.toLowerCase().includes('house') || owed.toLowerCase().includes('owner')) {
            totalPendingHouseOwner += amt;
          } else {
            totalPendingOther += amt;
          }
          pendingList.push({
            date: rDate,
            site: rSite,
            worker: rWorker,
            paidOutBy: rPaidOut,
            owedBy: owed,
            amount: amt,
            details: rDetails,
            driveLink: rLink
          });
        }
      }

      return {
        success: true,
        siteName: siteName || 'All Sites',
        totalPendingContractor,
        totalPendingHouseOwner,
        totalPendingOther,
        grandTotalPending: totalPendingContractor + totalPendingHouseOwner + totalPendingOther,
        pendingCount: pendingList.length,
        pendingList
      };
    } catch (err) {
      console.warn('[GoogleSheet] Error summarizing pending bills:', err.message);
      return { success: false, error: err.message, pendingList: [] };
    }
  }

  async getSiteBills(siteName = null, date = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!A2:L`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];

      const cleanSite = (siteName || '').toLowerCase().trim();
      const cleanDate = (date || '').trim();

      const results = [];
      for (const r of rows) {
        const [rDate, rSite, rWorker, rPaidOut, rOwedBy, rAmount, rStatus, rRecDate, rDetails, rLink, rFileId, rLogged] = r;
        if (!rSite && !rAmount) continue;

        if (cleanDate && cleanDate !== 'all' && rDate !== cleanDate) continue;
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;

        results.push({
          date: rDate,
          siteName: rSite,
          worker: rWorker,
          paidOutBy: rPaidOut,
          billOwedBy: rOwedBy,
          amount: Number(rAmount) || 0,
          collectionStatus: rStatus || 'Pending Collection',
          receivedDate: rRecDate || '',
          details: rDetails,
          driveLink: rLink,
          fileId: rFileId,
          loggedAt: rLogged
        });
      }

      return results;
    } catch (e) {
      console.warn('[GoogleSheet] Error fetching bills:', e.message);
      return [];
    }
  }

  async makePublicReadable(fileId) {
    try {
      const token = await this.getAccessToken();
      const body = JSON.stringify({
        role: 'reader',
        type: 'anyone'
      });
      await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        }
      }, body);
    } catch (e) {
      // Non-blocking
    }
  }

  async uploadFile(buffer, fileName, mimeType = 'image/jpeg', parentFolderId = null) {
    const token = await this.getAccessToken();
    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelim = `\r\n--${boundary}--`;

    const metadata = {
      name: fileName,
      mimeType: mimeType
    };
    if (parentFolderId) {
      metadata.parents = [parentFolderId];
    }

    const multipartRequestBody = Buffer.concat([
      Buffer.from(delimiter + 'Content-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + delimiter),
      Buffer.from(`Content-Type: ${mimeType}\r\nContent-Transfer-Encoding: base64\r\n\r\n`),
      Buffer.from(buffer.toString('base64')),
      Buffer.from(closeDelim)
    ]);

    const resData = await this._makeHttpRequest('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': multipartRequestBody.length
      }
    }, multipartRequestBody);

    const uploaded = JSON.parse(resData);
    if (uploaded && uploaded.id) {
      await this.makePublicReadable(uploaded.id);
    }
    return uploaded;
  }

  _makeHttpRequest(urlStr, options, data = null) {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(urlStr);
      const reqOptions = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 443,
        path: parsedUrl.pathname + parsedUrl.search,
        method: options.method || 'GET',
        headers: options.headers || {}
      };

      if (data && !reqOptions.headers['Content-Length'] && !reqOptions.headers['content-length']) {
        reqOptions.headers['Content-Length'] = Buffer.byteLength(data);
      }

      const req = https.request(reqOptions, res => {
        let responseBody = '';
        res.on('data', chunk => responseBody += chunk);
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(responseBody);
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${responseBody}`));
          }
        });
      });

      req.on('error', reject);
      if (data) {
        req.write(data);
      }
      req.end();
    });
  }
  async trashDriveFile(fileId) {
    try {
      const token = await this.getAccessToken();
      const body = JSON.stringify({ trashed: true });
      await this._makeHttpRequest(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        }
      }, body);
      console.log(`🗑️ [GoogleDrive] Moved file ${fileId} to trash.`);
      return { success: true };
    } catch (err) {
      console.warn('[GoogleDrive] Error trashing file:', err.message);
      return { success: false, error: err.message };
    }
  }

  async deleteRowFromSheet(sheetTitle, zeroBasedRowIndex) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const metaRes = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const meta = JSON.parse(metaRes);
      const cleanTitle = (sheetTitle || '').trim().toLowerCase();
      const sheetObj = meta.sheets.find(s => s.properties.title.trim().toLowerCase() === cleanTitle);
      if (!sheetObj) {
        return { success: false, error: `Sheet tab "${sheetTitle}" not found.` };
      }
      const numericSheetId = sheetObj.properties.sheetId;

      const batchBody = JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: numericSheetId,
                dimension: 'ROWS',
                startIndex: zeroBasedRowIndex,
                endIndex: zeroBasedRowIndex + 1
              }
            }
          }
        ]
      });

      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(batchBody)
        }
      }, batchBody);

      console.log(`🗑️ [GoogleSheet] Successfully deleted row ${zeroBasedRowIndex + 1} from ${sheetTitle}`);
      return { success: true };
    } catch (err) {
      console.warn('[GoogleSheet] Error deleting row from sheet:', err.message);
      return { success: false, error: err.message };
    }
  }

  async deleteDailyAttendanceRecord(date, workerName) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Daily_Attendance_Site_Log!A2:G`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanDate = (date || this.getISTDateString()).trim();
      const cleanWorker = (workerName || '').trim().toLowerCase();

      let targetZeroIndex = -1;
      let matchedRow = null;

      for (let i = 0; i < rows.length; i++) {
        const [rDate, rLaborId, rName, rSite, rSalary, rAttendance, rAdvance] = rows[i];
        if (cleanDate && rDate !== cleanDate) continue;
        if (cleanWorker && !(rName || '').toLowerCase().includes(cleanWorker)) continue;

        targetZeroIndex = i + 1; // +1 because row 1 is headers
        matchedRow = { date: rDate, name: rName, site: rSite };
        break;
      }

      if (targetZeroIndex === -1) {
        return { success: false, error: `${cleanDate}-ல் ${workerName}-க்கான வருகைப் பதிவு கிடைக்கவில்லை.` };
      }

      const delRes = await this.deleteRowFromSheet('Daily_Attendance_Site_Log', targetZeroIndex);
      if (delRes && delRes.success) {
        return { success: true, matchedRow };
      }
      return delRes;
    } catch (err) {
      console.warn('[GoogleSheet] Error deleting attendance record:', err.message);
      return { success: false, error: err.message };
    }
  }

  async deleteSiteBill(siteName, amount = null, date = null) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Bills_Log!A2:L`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = (siteName || '').trim().toLowerCase();
      const cleanDate = date ? date.trim() : null;
      const targetAmt = amount ? Number(amount) : null;

      let targetZeroIndex = -1;
      let matchedBill = null;

      for (let i = rows.length - 1; i >= 0; i--) {
        const [rDate, rSite, rWorker, rPaidOut, rOwedBy, rAmount, rStatus, rRecDate, rDetails, rLink, rFileId] = rows[i];
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;
        if (cleanDate && rDate !== cleanDate) continue;
        if (targetAmt && Math.abs((Number(rAmount) || 0) - targetAmt) > 10) continue;

        targetZeroIndex = i + 1;
        matchedBill = { date: rDate, site: rSite, amount: rAmount, details: rDetails, fileId: rFileId };
        break;
      }

      if (targetZeroIndex === -1) {
        return { success: false, error: `பொருத்தமான பில் எதுவும் கிடைக்கவில்லை.` };
      }

      if (matchedBill.fileId) {
        await this.trashDriveFile(matchedBill.fileId).catch(() => {});
      }

      const delRes = await this.deleteRowFromSheet('Site_Bills_Log', targetZeroIndex);
      if (delRes && delRes.success) {
        return { success: true, matchedBill };
      }
      return delRes;
    } catch (err) {
      console.warn('[GoogleSheet] Error deleting bill:', err.message);
      return { success: false, error: err.message };
    }
  }

  async ensureSheetTab(tabTitle, headers = []) {
    try {
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const metaRes = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const meta = JSON.parse(metaRes);
      const exists = (meta.sheets || []).some(
        s => s.properties.title.trim().toLowerCase() === tabTitle.trim().toLowerCase()
      );
      if (exists) {
        return { success: true, created: false };
      }

      const batchBody = JSON.stringify({
        requests: [{ addSheet: { properties: { title: tabTitle } } }]
      });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(batchBody)
        }
      }, batchBody);

      if (headers.length > 0) {
        const headerBody = JSON.stringify({ values: [headers] });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(tabTitle)}!A1:append?valueInputOption=USER_ENTERED`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(headerBody)
          }
        }, headerBody);
      }

      console.log(`📊 [GoogleSheet] Created new tab "${tabTitle}" with headers`);
      return { success: true, created: true };
    } catch (err) {
      console.warn(`[GoogleSheet] Error ensuring tab ${tabTitle}:`, err.message);
      return { success: false, error: err.message };
    }
  }

  async recordToolsCheckout(entry) {
    try {
      await this.ensureSheetTab('Tools_Tracking_Log', [
        'Date', 'Site_Name', 'Responsible_Person', 'Tool_Name', 'Quantity', 'Status', 'Return_Date', 'Notes'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const dateStr = entry.date || this.getISTDateString();
      const tools = Array.isArray(entry.tools) && entry.tools.length > 0
        ? entry.tools
        : [{ toolName: entry.toolName || 'General Tool', quantity: entry.quantity || 1 }];

      const rows = tools.map(t => [
        dateStr,
        entry.siteName || 'General Site',
        entry.responsiblePerson || 'Site Lead',
        t.toolName || 'Tool',
        String(t.quantity || 1),
        'Out at Site',
        '-',
        entry.notes || 'Morning site dispatch'
      ]);

      const appendBody = JSON.stringify({ values: rows });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Tools_Tracking_Log!A:H:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);

      console.log(`🧰 [GoogleSheet] Logged ${rows.length} tool(s) for ${entry.siteName} (${entry.responsiblePerson})`);
      if (arasanDb) {
        for (const r of rows) {
          arasanDb.insertToolLog({
            date: r[0],
            siteName: r[1],
            responsiblePerson: r[2],
            toolName: r[3],
            quantity: r[4],
            status: r[5],
            returnDate: r[6],
            notes: r[7]
          }).catch(() => {});
        }
      }
      return { success: true, count: rows.length };
    } catch (err) {
      console.warn('[GoogleSheet] Error logging tools checkout:', err.message);
      return { success: false, error: err.message };
    }
  }

  async updateToolsReturnStatus({ siteName, toolNames = [], status = 'Returned', notes = '', returnDate = null }) {
    try {
      await this.ensureSheetTab('Tools_Tracking_Log', [
        'Date', 'Site_Name', 'Responsible_Person', 'Tool_Name', 'Quantity', 'Status', 'Return_Date', 'Notes'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Tools_Tracking_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = (siteName || '').trim().toLowerCase();
      const cleanTools = (Array.isArray(toolNames) ? toolNames : []).map(t => String(t).trim().toLowerCase()).filter(Boolean);
      const actualReturnDate = status === 'Returned' ? (returnDate || this.getISTDateString()) : '-';

      const updates = [];
      const matchedItems = [];

      for (let i = 0; i < rows.length; i++) {
        const [rDate, rSite, rPerson, rTool, rQty, rStatus, rRetDate, rNotes] = rows[i];
        const currentStatus = (rStatus || '').trim().toLowerCase();
        if (currentStatus === 'returned') continue;
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;

        if (cleanTools.length > 0) {
          const toolLower = (rTool || '').toLowerCase();
          const toolMatch = cleanTools.some(ct => toolLower.includes(ct) || ct.includes(toolLower));
          if (!toolMatch) continue;
        }

        const rowNum = i + 2;
        const newNotes = notes ? `${rNotes ? rNotes + ' | ' : ''}${notes}` : (rNotes || '');
        updates.push({
          range: `Tools_Tracking_Log!F${rowNum}:H${rowNum}`,
          values: [[status, actualReturnDate, newNotes]]
        });
        matchedItems.push({ date: rDate, site: rSite, person: rPerson, tool: rTool, qty: rQty || '1' });
      }

      if (updates.length === 0) {
        return { success: false, matchedItems: [] };
      }

      const batchBody = JSON.stringify({ valueInputOption: 'USER_ENTERED', data: updates });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values:batchUpdate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(batchBody)
        }
      }, batchBody);

      console.log(`🧰 [GoogleSheet] Updated ${matchedItems.length} tool(s) at ${siteName} to "${status}"`);
      return { success: true, matchedItems };
    } catch (err) {
      console.warn('[GoogleSheet] Error updating tools return status:', err.message);
      return { success: false, error: err.message };
    }
  }

  async queryToolsStatus({ siteName = null, toolName = null, responsiblePerson = null, statusFilter = 'pending' } = {}) {
    try {
      await this.ensureSheetTab('Tools_Tracking_Log', [
        'Date', 'Site_Name', 'Responsible_Person', 'Tool_Name', 'Quantity', 'Status', 'Return_Date', 'Notes'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Tools_Tracking_Log!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = siteName ? siteName.trim().toLowerCase() : null;
      const cleanTool = toolName ? toolName.trim().toLowerCase() : null;
      const cleanPerson = responsiblePerson ? responsiblePerson.trim().toLowerCase() : null;
      const cleanStatus = (statusFilter || 'pending').trim().toLowerCase();

      const records = [];
      for (const row of rows) {
        const [rDate, rSite, rPerson, rTool, rQty, rStatus, rRetDate, rNotes] = row;
        const stLower = (rStatus || '').trim().toLowerCase();
        if (cleanStatus === 'pending' && stLower === 'returned') continue;
        if (cleanStatus === 'returned' && stLower !== 'returned') continue;
        if (cleanStatus === 'left' && !stLower.includes('left')) continue;
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;
        if (cleanTool && !(rTool || '').toLowerCase().includes(cleanTool)) continue;
        if (cleanPerson && !(rPerson || '').toLowerCase().includes(cleanPerson)) continue;

        records.push({
          date: rDate || '-',
          siteName: rSite || '-',
          responsiblePerson: rPerson || '-',
          toolName: rTool || '-',
          quantity: rQty || '1',
          status: rStatus || 'Out at Site',
          returnDate: rRetDate || '-',
          notes: rNotes || ''
        });
      }
      return { success: true, records };
    } catch (err) {
      console.warn('[GoogleSheet] Error querying tools status:', err.message);
      return { success: false, error: err.message, records: [] };
    }
  }

  async recordSiteTeaExpense(entry) {
    try {
      const headers = [
        'Date', 'Entry_Type', 'Category', 'Time_Slot', 'Site_Name',
        'Tea_Cash_Holder', 'Labor_Count', 'Workers_List',
        'Cash_Given_INR', 'Expense_Spent_INR', 'Notes'
      ];
      await this.ensureSheetTab('Site_Tea_Expense_Log', headers);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const dateStr = entry.date || this.getISTDateString();
      const cleanSite = (entry.siteName || 'General Site').trim();
      const cleanHolder = (entry.teaCashHolder || 'Site Lead').trim();
      const entryType = entry.entryType === 'Cash_Given' ? 'Cash_Given' : 'Expense_Spent';
      const category = entry.category || (entryType === 'Cash_Given' ? 'Top_Up' : 'Tea_Snacks');
      const timeSlot = entry.timeSlot || (entryType === 'Cash_Given' ? 'Lump-Sum' : 'Morning');
      const amount = Number(entry.amount) || 0;

      // Read existing rows to compute running wallet balance for this holder
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Tea_Expense_Log!A2:K`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];

      let totalGiven = 0;
      let totalSpent = 0;
      let totalTeaSpent = 0;
      let totalMaterialSpent = 0;

      for (const r of rows) {
        const rHolder = (r[5] || '').trim().toLowerCase();
        if (rHolder && (rHolder.includes(cleanHolder.toLowerCase()) || cleanHolder.toLowerCase().includes(rHolder))) {
          const g = Number(r[8]) || 0;
          const s = Number(r[9]) || 0;
          totalGiven += g;
          totalSpent += s;
          if ((r[2] || '') === 'Site_Material_Bill') totalMaterialSpent += s;
          else totalTeaSpent += s;
        }
      }

      const currentBalance = totalGiven - totalSpent;

      // Block new Cash_Given top-up if holder still has unaccounted/remaining balance > 0 (unless allowExtra=true)
      if (entryType === 'Cash_Given' && currentBalance > 0 && !entry.allowExtra) {
        return {
          success: false,
          unaccountedBalanceBlocked: true,
          wallet: {
            holder: cleanHolder,
            totalGiven,
            totalSpent,
            totalTeaSpent,
            totalMaterialSpent,
            balance: currentBalance
          }
        };
      }

      const cashGivenVal = entryType === 'Cash_Given' ? amount : 0;
      const expenseSpentVal = entryType === 'Expense_Spent' ? amount : 0;

      const cleanTrade = entry.trade || 'Common';
      const row = [
        dateStr,
        entryType,
        category,
        timeSlot,
        cleanSite,
        cleanHolder,
        String(entry.laborCount || 1),
        entry.workersList || cleanHolder,
        String(cashGivenVal),
        String(expenseSpentVal),
        entry.notes || (entryType === 'Cash_Given' ? 'Petty Cash Top-Up' : 'Tea & Snacks'),
        cleanTrade
      ];
      const appendBody = JSON.stringify({ values: [row] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Tea_Expense_Log!A:L:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);

      const newGiven = totalGiven + cashGivenVal;
      const newSpent = totalSpent + expenseSpentVal;
      const newBalance = newGiven - newSpent;

      // If emergency material bill was paid out of Tea Cash, also log to Site_Bills_Log as Pending recovery!
      if (arasanDb) {
        arasanDb.insertTeaExpense({
          date: dateStr,
          entryType,
          category,
          timeSlot,
          siteName: cleanSite,
          holderName: cleanHolder,
          cashGiven: cashGivenVal,
          expenseSpent: expenseSpentVal,
          notes: row[10],
          trade: cleanTrade
        }).catch(() => {});
      }
      let billSynced = false;
      if (entryType === 'Expense_Spent' && category === 'Site_Material_Bill' && amount > 0) {
        const billRes = await this.recordSiteBill({
          date: dateStr,
          siteName: cleanSite,
          workerName: cleanHolder,
          paidOutBy: `Tea Cash (${cleanHolder})`,
          billOwedBy: entry.billOwedBy || 'Contractor',
          amount,
          collectionStatus: 'Pending Collection',
          details: entry.notes || 'Emergency site material paid from tea petty cash',
          trade: cleanTrade
        });
        billSynced = Boolean(billRes && billRes.success);
      }

      console.log(`☕ [GoogleSheet] Logged ${entryType}/${category}: ${cleanSite} -> ${cleanHolder} (₹${amount}, New Balance: ₹${newBalance})`);
      return {
        success: true,
        entryType,
        category,
        timeSlot,
        billSynced,
        wallet: {
          holder: cleanHolder,
          totalGiven: newGiven,
          totalSpent: newSpent,
          balance: newBalance
        }
      };
    } catch (err) {
      console.warn('[GoogleSheet] Error recording site tea expense:', err.message);
      return { success: false, error: err.message };
    }
  }

  async querySiteTeaExpenses({ date = null, siteName = null, holderName = null } = {}) {
    try {
      await this.ensureSheetTab('Site_Tea_Expense_Log', [
        'Date', 'Entry_Type', 'Category', 'Time_Slot', 'Site_Name',
        'Tea_Cash_Holder', 'Labor_Count', 'Workers_List',
        'Cash_Given_INR', 'Expense_Spent_INR', 'Notes'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Tea_Expense_Log!A2:K`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanDate = date ? date.trim() : null;
      const cleanSite = siteName ? siteName.trim().toLowerCase() : null;
      const cleanHolder = holderName ? holderName.trim().toLowerCase() : null;

      const records = [];
      const wallets = {};
      let totalGiven = 0;
      let totalSpent = 0;

      for (const row of rows) {
        const [rDate, rType, rCat, rSlot, rSite, rHolder, rCount, rWorkers, rGiven, rSpent, rNotes] = row;
        const holderKey = (rHolder || 'Site Lead').trim();
        const g = Number(rGiven) || 0;
        const s = Number(rSpent) || 0;

        if (!wallets[holderKey]) {
          wallets[holderKey] = { holder: holderKey, totalGiven: 0, totalSpent: 0, teaSpent: 0, materialSpent: 0, balance: 0 };
        }
        wallets[holderKey].totalGiven += g;
        wallets[holderKey].totalSpent += s;
        if (rCat === 'Site_Material_Bill') wallets[holderKey].materialSpent += s;
        else wallets[holderKey].teaSpent += s;
        wallets[holderKey].balance = wallets[holderKey].totalGiven - wallets[holderKey].totalSpent;

        if (cleanDate && rDate !== cleanDate) continue;
        if (cleanSite && cleanSite !== 'all' && !(rSite || '').toLowerCase().includes(cleanSite)) continue;
        if (cleanHolder && !holderKey.toLowerCase().includes(cleanHolder)) continue;

        totalGiven += g;
        totalSpent += s;
        records.push({
          date: rDate || '-',
          entryType: rType || '-',
          category: rCat || '-',
          timeSlot: rSlot || '-',
          siteName: rSite || '-',
          teaCashHolder: holderKey,
          laborCount: rCount || '-',
          workersList: rWorkers || '-',
          cashGiven: g,
          expenseSpent: s,
          notes: rNotes || ''
        });
      }

      const walletList = Object.values(wallets).filter(w =>
        !cleanHolder || w.holder.toLowerCase().includes(cleanHolder)
      );

      return { success: true, records, totalGiven, totalSpent, walletList };
    } catch (err) {
      console.warn('[GoogleSheet] Error querying site tea expenses:', err.message);
      return { success: false, error: err.message, records: [], totalGiven: 0, totalSpent: 0, walletList: [] };
    }
  }

  async upsertSiteMaster({
    siteName,
    workType = 'Sqft_Contract',
    engineerName = 'Arasan Team',
    sqftArea = 0,
    sqftRate = 0,
    fixedBudgetAmount = 0,
    materialPaidBy = 'Buyer',
    status = 'Active',
    electricalContract = 0,
    plumbingContract = 0
  }) {
    try {
      const headers = [
        'Site_Name', 'Work_Type', 'Engineer_Contractor', 'Sqft_Area', 'Sqft_Rate',
        'Fixed_Budget_Amount', 'Material_Paid_By', 'Total_Contract_Amount',
        'Electrical_Labor_Cost', 'Plumbing_Labor_Cost', 'Other_Labor_Cost',
        'Total_Labor_Cost', 'Tea_Expense', 'Material_Cost_By_Us',
        'Net_Profit', 'Profit_Percent', 'Status',
        'Amount_Received', 'Balance_Receivable', 'Cash_Balance_On_Site',
        'Petrol_General_Expense',
        'Electrical_Contract', 'Plumbing_Contract',
        'Electrical_Expense', 'Plumbing_Expense',
        'Electrical_Profit', 'Plumbing_Profit'
      ];
      await this.ensureSheetTab('Sites_Master_Profit', headers);
      await this.ensureSheetTab('Site_Payments_Received_Log', [
        'Date', 'Site_Name', 'Engineer_Contractor', 'Amount_Received', 'Payment_Mode', 'Stage_Notes', 'Trade'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';

      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Sites_Master_Profit!A2:AA`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = (siteName || '').trim();
      const existingIdx = rows.findIndex(r => (r[0] || '').trim().toLowerCase() === cleanSite.toLowerCase());

      if (existingIdx !== -1) {
        const rowNum = existingIdx + 2;
        const existingRow = rows[existingIdx];
        const finalWorkType = workType || existingRow[1] || 'Sqft_Contract';
        const finalEng = engineerName && engineerName !== 'Arasan Team' ? engineerName : (existingRow[2] || 'Arasan Team');
        const finalSqft = Number(sqftArea) > 0 ? Number(sqftArea) : (Number(existingRow[3]) || 0);
        const finalRate = Number(sqftRate) > 0 ? Number(sqftRate) : (Number(existingRow[4]) || 0);
        const finalBudget = Number(fixedBudgetAmount) > 0 ? Number(fixedBudgetAmount) : (Number(existingRow[5]) || 0);
        const finalMatPaidBy = materialPaidBy || existingRow[6] || 'Buyer';
        const finalStatus = status || existingRow[16] || 'Active';
        const finalElecContract = Number(electricalContract) > 0 ? Number(electricalContract) : (Number(existingRow[21]) || 0);
        const finalPlumbContract = Number(plumbingContract) > 0 ? Number(plumbingContract) : (Number(existingRow[22]) || 0);

        const updateBody = JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: [
            { range: `Sites_Master_Profit!B${rowNum}:G${rowNum}`, values: [[finalWorkType, finalEng, finalSqft, finalRate, finalBudget, finalMatPaidBy]] },
            { range: `Sites_Master_Profit!Q${rowNum}`, values: [[finalStatus]] },
            { range: `Sites_Master_Profit!V${rowNum}:W${rowNum}`, values: [[finalElecContract, finalPlumbContract]] }
          ]
        });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values:batchUpdate`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(updateBody)
          }
        }, updateBody);

        const totalContract = finalWorkType === 'Sqft_Contract'
          ? (finalSqft * finalRate > 0 ? finalSqft * finalRate : (finalElecContract + finalPlumbContract))
          : (finalBudget > 0 ? finalBudget : (finalElecContract + finalPlumbContract));
        console.log(`🏗️ [GoogleSheet] Updated site "${cleanSite}" (${finalWorkType}) in Sites_Master_Profit (row ${rowNum})`);
        if (arasanDb) {
          arasanDb.upsertSiteMaster({
            siteName: cleanSite,
            workType: finalWorkType,
            engineerName: finalEng,
            sqftArea: finalSqft,
            sqftRate: finalRate,
            fixedBudgetAmount: finalBudget,
            materialPaidBy: finalMatPaidBy,
            status: finalStatus,
            electricalContract: finalElecContract,
            plumbingContract: finalPlumbContract
          }).catch(() => {});
        }
        return {
          success: true,
          action: 'updated',
          siteName: cleanSite,
          workType: finalWorkType,
          engineerName: finalEng,
          sqftArea: finalSqft,
          sqftRate: finalRate,
          fixedBudgetAmount: finalBudget,
          materialPaidBy: finalMatPaidBy,
          electricalContract: finalElecContract,
          plumbingContract: finalPlumbContract,
          totalContract
        };
      }

      const nextRow = rows.length + 2;
      const elecVal = Number(electricalContract) || 0;
      const plumbVal = Number(plumbingContract) || 0;
      const newRow = [
        cleanSite,
        workType || 'Sqft_Contract',
        engineerName || 'Arasan Team',
        Number(sqftArea) || 0,
        Number(sqftRate) || 0,
        Number(fixedBudgetAmount) || 0,
        materialPaidBy || 'Buyer',
        `=IF(B${nextRow}="Sqft_Contract", IF(D${nextRow}*E${nextRow}>0, D${nextRow}*E${nextRow}, V${nextRow}+W${nextRow}), IF(F${nextRow}>0, F${nextRow}, IF(V${nextRow}+W${nextRow}>0, V${nextRow}+W${nextRow}, L${nextRow})))`,
        `=SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Present*", Daily_Attendance_Site_Log!H:H, "Electrical")+0.5*SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Half*", Daily_Attendance_Site_Log!H:H, "Electrical")`,
        `=SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Present*", Daily_Attendance_Site_Log!H:H, "Plumbing")+0.5*SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Half*", Daily_Attendance_Site_Log!H:H, "Plumbing")`,
        `=SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Present*")+0.5*SUMIFS(Daily_Attendance_Site_Log!E:E, Daily_Attendance_Site_Log!D:D, "*"&A${nextRow}&"*", Daily_Attendance_Site_Log!F:F, "*Half*")-I${nextRow}-J${nextRow}`,
        `=I${nextRow}+J${nextRow}+K${nextRow}`,
        `=SUMIFS(Site_Tea_Expense_Log!J:J, Site_Tea_Expense_Log!E:E, "*"&A${nextRow}&"*", Site_Tea_Expense_Log!B:B, "Expense_Spent", Site_Tea_Expense_Log!C:C, "Tea_Snacks")`,
        `=IF(G${nextRow}="Self", SUMIFS(Site_Bills_Log!F:F, Site_Bills_Log!B:B, "*"&A${nextRow}&"*", Site_Bills_Log!E:E, "*Self*"), 0)`,
        `=H${nextRow}-L${nextRow}-M${nextRow}-N${nextRow}-U${nextRow}`,
        `=IF(H${nextRow}>0, ROUND((O${nextRow}/H${nextRow})*100, 1), 0)`,
        status || 'Active',
        `=SUMIFS(Site_Payments_Received_Log!D:D, Site_Payments_Received_Log!B:B, "*"&A${nextRow}&"*")`,
        `=H${nextRow}-R${nextRow}`,
        `=R${nextRow}-L${nextRow}-M${nextRow}-N${nextRow}-U${nextRow}`,
        `=SUMIFS(General_Expenses_Log!E:E, General_Expenses_Log!D:D, "*"&A${nextRow}&"*")`,
        elecVal,
        plumbVal,
        `=IF(G${nextRow}="Self", SUMIFS(Site_Bills_Log!F:F, Site_Bills_Log!B:B, "*"&A${nextRow}&"*", Site_Bills_Log!E:E, "*Self*", Site_Bills_Log!M:M, "Electrical"), 0)+SUMIFS(General_Expenses_Log!E:E, General_Expenses_Log!D:D, "*"&A${nextRow}&"*", General_Expenses_Log!I:I, "Electrical")+SUMIFS(Site_Tea_Expense_Log!J:J, Site_Tea_Expense_Log!E:E, "*"&A${nextRow}&"*", Site_Tea_Expense_Log!B:B, "Expense_Spent", Site_Tea_Expense_Log!C:C, "Tea_Snacks", Site_Tea_Expense_Log!L:L, "Electrical")`,
        `=IF(G${nextRow}="Self", SUMIFS(Site_Bills_Log!F:F, Site_Bills_Log!B:B, "*"&A${nextRow}&"*", Site_Bills_Log!E:E, "*Self*", Site_Bills_Log!M:M, "Plumbing"), 0)+SUMIFS(General_Expenses_Log!E:E, General_Expenses_Log!D:D, "*"&A${nextRow}&"*", General_Expenses_Log!I:I, "Plumbing")+SUMIFS(Site_Tea_Expense_Log!J:J, Site_Tea_Expense_Log!E:E, "*"&A${nextRow}&"*", Site_Tea_Expense_Log!B:B, "Expense_Spent", Site_Tea_Expense_Log!C:C, "Tea_Snacks", Site_Tea_Expense_Log!L:L, "Plumbing")`,
        `=IF(V${nextRow}>0, V${nextRow}-I${nextRow}-X${nextRow}, 0)`,
        `=IF(W${nextRow}>0, W${nextRow}-J${nextRow}-Y${nextRow}, 0)`
      ];

      const appendBody = JSON.stringify({ values: [newRow] });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Sites_Master_Profit!A:AA:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);

      const totalContract = (workType === 'Sqft_Contract')
        ? ((Number(sqftArea) || 0) * (Number(sqftRate) || 0) > 0 ? (Number(sqftArea) || 0) * (Number(sqftRate) || 0) : (elecVal + plumbVal))
        : ((Number(fixedBudgetAmount) || 0) > 0 ? (Number(fixedBudgetAmount) || 0) : (elecVal + plumbVal));
      console.log(`🏗️ [GoogleSheet] Added new site "${cleanSite}" (${workType}) to Sites_Master_Profit (row ${nextRow})`);
      if (arasanDb) {
        arasanDb.upsertSiteMaster({
          siteName: cleanSite,
          workType,
          engineerName,
          sqftArea,
          sqftRate,
          fixedBudgetAmount,
          materialPaidBy,
          status,
          electricalContract: elecVal,
          plumbingContract: plumbVal
        }).catch(() => {});
      }
      return {
        success: true,
        action: 'created',
        siteName: cleanSite,
        workType,
        engineerName,
        sqftArea: Number(sqftArea) || 0,
        sqftRate: Number(sqftRate) || 0,
        fixedBudgetAmount: Number(fixedBudgetAmount) || 0,
        materialPaidBy,
        totalContract
      };
    } catch (err) {
      console.warn('[GoogleSheet] Error upserting site master:', err.message);
      return { success: false, error: err.message };
    }
  }

  async getSiteProfitReport(siteName = null, engineerName = null) {
    try {
      const headers = [
        'Site_Name', 'Work_Type', 'Engineer_Contractor', 'Sqft_Area', 'Sqft_Rate',
        'Fixed_Budget_Amount', 'Material_Paid_By', 'Total_Contract_Amount',
        'Electrical_Labor_Cost', 'Plumbing_Labor_Cost', 'Other_Labor_Cost',
        'Total_Labor_Cost', 'Tea_Expense', 'Material_Cost_By_Us',
        'Net_Profit', 'Profit_Percent', 'Status',
        'Amount_Received', 'Balance_Receivable', 'Cash_Balance_On_Site', 'Petrol_General_Expense',
        'Electrical_Contract', 'Plumbing_Contract', 'Electrical_Expense', 'Plumbing_Expense',
        'Electrical_Profit', 'Plumbing_Profit'
      ];
      await this.ensureSheetTab('Sites_Master_Profit', headers);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';

      const res = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Sites_Master_Profit!A2:AA`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(res).values || [];
      const cleanSite = siteName ? siteName.trim().toLowerCase() : null;
      const cleanEng = engineerName ? engineerName.trim().toLowerCase() : null;

      const sites = [];
      for (const r of rows) {
        const sName = (r[0] || '').trim();
        if (!sName) continue;
        if (cleanSite && cleanSite !== 'all' && !sName.toLowerCase().includes(cleanSite)) continue;
        if (cleanEng && !(r[2] || '').toLowerCase().includes(cleanEng)) continue;

        sites.push({
          siteName: sName,
          workType: r[1] || 'Sqft_Contract',
          engineerName: r[2] || '-',
          sqftArea: Number(r[3]) || 0,
          sqftRate: Number(r[4]) || 0,
          fixedBudgetAmount: Number(r[5]) || 0,
          materialPaidBy: r[6] || 'Buyer',
          totalContractAmount: Number(r[7]) || 0,
          electricalLaborCost: Number(r[8]) || 0,
          plumbingLaborCost: Number(r[9]) || 0,
          otherLaborCost: Number(r[10]) || 0,
          totalLaborCost: Number(r[11]) || 0,
          teaExpense: Number(r[12]) || 0,
          materialCostByUs: Number(r[13]) || 0,
          netProfit: Number(r[14]) || 0,
          profitPercent: Number(r[15]) || 0,
          status: r[16] || 'Active',
          amountReceived: Number(r[17]) || 0,
          balanceReceivable: Number(r[18]) || 0,
          cashBalanceOnSite: Number(r[19]) || 0,
          petrolExpense: Number(r[20]) || 0,
          electricalContract: Number(r[21]) || 0,
          plumbingContract: Number(r[22]) || 0,
          electricalExpense: Number(r[23]) || 0,
          plumbingExpense: Number(r[24]) || 0,
          electricalProfit: Number(r[25]) || 0,
          plumbingProfit: Number(r[26]) || 0
        });
      }
      return { success: true, sites };
    } catch (err) {
      console.warn('[GoogleSheet] Error reading site profit report:', err.message);
      return { success: false, error: err.message, sites: [] };
    }
  }

  async recordSitePaymentSplits({ engineerName = 'Contractor', splits = [], paymentMode = 'Cash/UPI', stageNotes = 'Stage payment', date = null, trade = 'Common' }) {
    try {
      await this.ensureSheetTab('Site_Payments_Received_Log', [
        'Date', 'Site_Name', 'Engineer_Contractor', 'Amount_Received', 'Payment_Mode', 'Stage_Notes', 'Trade'
      ]);
      const token = await this.getAccessToken();
      const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
      const dateStr = date || this.getISTDateString();
      const cleanTrade = trade || 'Common';

      const rows = (Array.isArray(splits) ? splits : [])
        .filter(s => s && s.siteName && Number(s.amount) > 0)
        .map(s => [
          dateStr,
          s.siteName.trim(),
          engineerName,
          String(Number(s.amount)),
          paymentMode,
          stageNotes,
          s.trade || cleanTrade
        ]);

      if (rows.length === 0) {
        return { success: false, error: 'No valid site payment splits provided.' };
      }

      const appendBody = JSON.stringify({ values: rows });
      await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/Site_Payments_Received_Log!A:G:append?valueInputOption=USER_ENTERED`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(appendBody)
        }
      }, appendBody);

      console.log(`💰 [GoogleSheet] Logged ${rows.length} site payment split(s) from ${engineerName}`);
      if (arasanDb) {
        for (const s of splits) {
          if (s && s.siteName && Number(s.amount) > 0) {
            arasanDb.insertSitePayment({ date, engineerName, siteName: s.siteName, amount: s.amount, paymentMode, stageNotes, trade: s.trade || cleanTrade }).catch(() => {});
          }
        }
      }
      return { success: true, count: rows.length };
    } catch (err) {
      console.warn('[GoogleSheet] Error logging site payment splits:', err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Dhanam Holdings Monthly Attendance & Petrol Allowance CRUD (Dhanam_Monthly_Attendance tab)
   */
  async dhanamAttendanceCrud({
    operation,
    date = null,
    month = null,
    staffName = '',
    siteName = '',
    status = 'Present',
    petrolAllowance = 0,
    notes = ''
  }) {
    const sheetId = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';
    const tabName = 'Dhanam_Monthly_Attendance';
    const op = (operation || 'read').toLowerCase();
    const dateStr = date || this.getISTDateString();
    const monthStr = month || dateStr.slice(0, 7);

    try {
      const token = await this.getAccessToken();

      // Ensure tab exists
      const metaRaw = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=sheets.properties`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const meta = JSON.parse(metaRaw);
      const exists = (meta.sheets || []).some((s) => s.properties && s.properties.title === tabName);
      if (!exists) {
        const addBody = JSON.stringify({ requests: [{ addSheet: { properties: { title: tabName } } }] });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(addBody) }
        }, addBody);
        const headerBody = JSON.stringify({
          values: [['Date', 'Month', 'Staff_Name', 'Site_Visited', 'Attendance_Status', 'Petrol_Allowance_INR', 'Notes', 'Logged_At']]
        });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tabName}!A1:H1?valueInputOption=USER_ENTERED`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(headerBody) }
        }, headerBody);
      }

      if (op === 'create') {
        const row = [
          dateStr,
          monthStr,
          staffName || 'Supervisor',
          siteName || 'General Site',
          status || 'Present',
          String(Number(petrolAllowance) || 0),
          notes || '-',
          new Date().toISOString()
        ];
        const appendBody = JSON.stringify({ values: [row] });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tabName}!A:H:append?valueInputOption=USER_ENTERED`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(appendBody) }
        }, appendBody);
        return {
          success: true,
          operation: 'create',
          tabName,
          sheetUrl: `https://docs.google.com/spreadsheets/d/${sheetId}`,
          entry: { date: dateStr, month: monthStr, staffName: row[2], siteName: row[3], status: row[4], petrolAllowance: Number(row[5]), notes: row[6] }
        };
      }

      const raw = await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tabName}!A2:H`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rows = JSON.parse(raw).values || [];
      const sFilter = (staffName || '').toLowerCase().trim();
      const siteFilter = (siteName || '').toLowerCase().trim();

      if (op === 'read' || op === 'list' || op === 'get') {
        const matched = [];
        const summaryByStaff = {};
        for (const r of rows) {
          const [rDate, rMonth, rStaff, rSite, rStatus, rPetrol, rNotes] = r;
          if (!rDate && !rStaff) continue;
          if (month && rMonth !== month) continue;
          if (date && rDate !== date) continue;
          if (sFilter && !(rStaff || '').toLowerCase().includes(sFilter)) continue;
          if (siteFilter && !(rSite || '').toLowerCase().includes(siteFilter)) continue;

          const pAmt = Number(rPetrol) || 0;
          const dayWeight = (rStatus || '').toLowerCase().includes('half') ? 0.5 : ((rStatus || '').toLowerCase().includes('absent') ? 0 : 1);
          matched.push({ date: rDate, month: rMonth, staffName: rStaff, siteName: rSite, status: rStatus, petrolAllowance: pAmt, notes: rNotes || '' });
          if (!summaryByStaff[rStaff]) summaryByStaff[rStaff] = { totalDays: 0, totalPetrolAllowance: 0 };
          summaryByStaff[rStaff].totalDays += dayWeight;
          summaryByStaff[rStaff].totalPetrolAllowance += pAmt;
        }
        return { success: true, operation: 'read', tabName, count: matched.length, summaryByStaff, logs: matched.slice(-25) };
      }

      // Find latest matching row for update or delete
      let targetIdx = -1;
      for (let i = rows.length - 1; i >= 0; i--) {
        const [rDate, , rStaff, rSite] = rows[i];
        const dateOk = !date || rDate === date;
        const staffOk = !sFilter || (rStaff || '').toLowerCase().includes(sFilter);
        const siteOk = !siteFilter || (rSite || '').toLowerCase().includes(siteFilter);
        if (dateOk && staffOk && siteOk) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx === -1) {
        return { success: false, error: 'Matching Dhanam attendance row not found.' };
      }

      if (op === 'update') {
        const cur = rows[targetIdx];
        const updatedRow = [
          date || cur[0],
          (date || cur[0]).slice(0, 7),
          staffName || cur[2],
          siteName || cur[3],
          status || cur[4],
          petrolAllowance !== undefined && petrolAllowance !== null ? String(Number(petrolAllowance)) : (cur[5] || '0'),
          notes || cur[6] || '-',
          new Date().toISOString()
        ];
        const rowNum = targetIdx + 2;
        const putBody = JSON.stringify({ values: [updatedRow] });
        await this._makeHttpRequest(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tabName}!A${rowNum}:H${rowNum}?valueInputOption=USER_ENTERED`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(putBody) }
        }, putBody);
        return { success: true, operation: 'update', tabName, rowNumber: rowNum, entry: { date: updatedRow[0], staffName: updatedRow[2], siteName: updatedRow[3], status: updatedRow[4], petrolAllowance: Number(updatedRow[5]) } };
      }

      if (op === 'delete') {
        const delRes = await this.deleteRowFromSheet(tabName, targetIdx + 2);
        return { success: Boolean(delRes && delRes.success), operation: 'delete', tabName, deletedStaff: rows[targetIdx][2], deletedDate: rows[targetIdx][0] };
      }

      return { success: false, error: `Unsupported operation: ${operation}` };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}

const googleDriveService = new GoogleDriveService();
module.exports = googleDriveService;
