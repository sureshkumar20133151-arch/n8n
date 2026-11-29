/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  SoloDeveloper Super PA - Gmail Service (Zero-Dependency HTTPS + OAuth2)
 *  Reads, searches, sends, replies, drafts, and organizes Suresh's Gmail inbox.
 *  Auth priority:
 *   1. Env vars: GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN
 *   2. Local OAuth token file: data/gmail_oauth_tokens.json (via /auth/gmail)
 *   3. Optional n8n send fallback: N8N_GMAIL_WEBHOOK_URL (send-only)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, 'data');
const TOKEN_STORE_PATH = path.join(DATA_DIR, 'gmail_oauth_tokens.json');

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.compose'
];

class GmailService {
  constructor() {
    this.cachedAccessToken = null;
    this.tokenExpiry = 0;
    this.cachedProfileEmail = null;
  }

  getClientId() {
    return (process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim();
  }

  getClientSecret() {
    return (process.env.GMAIL_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim();
  }

  loadSavedTokenStore() {
    try {
      if (fs.existsSync(TOKEN_STORE_PATH)) {
        return JSON.parse(fs.readFileSync(TOKEN_STORE_PATH, 'utf-8')) || {};
      }
    } catch (err) {
      console.warn('[GmailService] Failed to read token file:', err.message);
    }
    return {};
  }

  saveTokenStore(data = {}) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const prev = this.loadSavedTokenStore();
      const merged = { ...prev, ...data, updatedAt: new Date().toISOString() };
      fs.writeFileSync(TOKEN_STORE_PATH, JSON.stringify(merged, null, 2), 'utf-8');
      return true;
    } catch (err) {
      console.error('[GmailService] Failed to save token file:', err.message);
      return false;
    }
  }

  getRefreshToken() {
    const envToken = (process.env.GMAIL_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN || '').trim();
    if (envToken) return envToken;
    return (this.loadSavedTokenStore().refresh_token || '').trim();
  }

  getOwnerEmail() {
    return (
      process.env.GMAIL_USER_EMAIL ||
      this.cachedProfileEmail ||
      this.loadSavedTokenStore().email ||
      'sureshkumar20133151@gmail.com'
    ).trim();
  }

  getN8nWebhookUrl() {
    return (process.env.N8N_GMAIL_WEBHOOK_URL || '').trim();
  }

  hasOAuthClient() {
    return Boolean(this.getClientId() && this.getClientSecret());
  }

  isConfigured() {
    return Boolean(this.hasOAuthClient() && this.getRefreshToken());
  }

  resolveRedirectUri(req = null) {
    if (process.env.GMAIL_REDIRECT_URI) return process.env.GMAIL_REDIRECT_URI.trim();
    if (process.env.RENDER_EXTERNAL_URL) {
      return `${process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '')}/auth/gmail/callback`;
    }
    if (req && req.headers?.host) {
      const proto = (req.headers['x-forwarded-proto'] || 'http').toString().split(',')[0].trim();
      return `${proto}://${req.headers.host}/auth/gmail/callback`;
    }
    const port = process.env.PORT || 3000;
    return `http://localhost:${port}/auth/gmail/callback`;
  }

  httpRequest(urlString, options = {}, bodyStr = null) {
    return new Promise((resolve, reject) => {
      const parsed = new URL(urlString);
      const client = parsed.protocol === 'https:' ? https : http;
      const headers = {
        'User-Agent': 'SoloDeveloper-Gmail-PA/1.0',
        ...(options.headers || {})
      };
      if (bodyStr !== null && !headers['Content-Length']) {
        headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }

      const req = client.request(urlString, {
        method: options.method || 'GET',
        headers,
        family: 4,
        timeout: options.timeout || 20000
      }, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          let json = null;
          try { json = data ? JSON.parse(data) : {}; } catch { json = { raw: data }; }
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, data: json, raw: data });
        });
      });

      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('Gmail API request timed out')));
      if (bodyStr !== null) req.write(bodyStr);
      req.end();
    });
  }

  getAuthUrl(req = null) {
    const clientId = this.getClientId();
    if (!clientId) {
      throw new Error('GMAIL_CLIENT_ID is not configured in environment variables.');
    }
    const redirectUri = this.resolveRedirectUri(req);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GMAIL_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent'
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCodeForTokens(code, req = null) {
    if (!this.hasOAuthClient()) {
      throw new Error('GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET must be set.');
    }
    const redirectUri = this.resolveRedirectUri(req);
    const body = new URLSearchParams({
      code,
      client_id: this.getClientId(),
      client_secret: this.getClientSecret(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    }).toString();

    const res = await this.httpRequest('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    }, body);

    if (!res.ok || !res.data?.access_token) {
      throw new Error(res.data?.error_description || res.data?.error || 'Failed to exchange OAuth code');
    }

    const { access_token, refresh_token, expires_in } = res.data;
    this.cachedAccessToken = access_token;
    this.tokenExpiry = Math.floor(Date.now() / 1000) + (Number(expires_in) || 3600);

    // Fetch Gmail profile email
    let profileEmail = this.getOwnerEmail();
    const profRes = await this.httpRequest('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${access_token}` }
    }).catch(() => null);
    if (profRes?.ok && profRes.data?.emailAddress) {
      profileEmail = profRes.data.emailAddress;
      this.cachedProfileEmail = profileEmail;
    }

    const finalRefresh = refresh_token || this.getRefreshToken();
    if (finalRefresh) {
      this.saveTokenStore({ refresh_token: finalRefresh, email: profileEmail });
    }

    return { email: profileEmail, refreshToken: finalRefresh };
  }

  async getAccessToken() {
    const now = Math.floor(Date.now() / 1000);
    if (this.cachedAccessToken && this.tokenExpiry > now + 180) {
      return this.cachedAccessToken;
    }

    if (!this.isConfigured()) {
      throw new Error('Gmail OAuth2 is not configured. Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN (or authorize at /auth/gmail).');
    }

    const body = new URLSearchParams({
      client_id: this.getClientId(),
      client_secret: this.getClientSecret(),
      refresh_token: this.getRefreshToken(),
      grant_type: 'refresh_token'
    }).toString();

    const res = await this.httpRequest('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    }, body);

    if (!res.ok || !res.data?.access_token) {
      throw new Error(res.data?.error_description || res.data?.error || 'Failed to refresh Gmail access token');
    }

    this.cachedAccessToken = res.data.access_token;
    this.tokenExpiry = now + (Number(res.data.expires_in) || 3600);
    return this.cachedAccessToken;
  }

  async gmailApi(endpoint, method = 'GET', bodyObj = null) {
    const token = await this.getAccessToken();
    const headers = { Authorization: `Bearer ${token}` };
    let bodyStr = null;
    if (bodyObj !== null) {
      headers['Content-Type'] = 'application/json';
      bodyStr = JSON.stringify(bodyObj);
    }
    const url = `https://gmail.googleapis.com/gmail/v1/users/me${endpoint}`;
    const res = await this.httpRequest(url, { method, headers }, bodyStr);
    if (!res.ok) {
      const msg = res.data?.error?.message || `Gmail API HTTP ${res.status}`;
      throw new Error(msg);
    }
    return res.data;
  }

  extractHeader(headers = [], name = '') {
    const target = name.toLowerCase();
    const found = (headers || []).find(h => (h.name || '').toLowerCase() === target);
    return found ? found.value : '';
  }

  decodeBase64Url(str = '') {
    if (!str) return '';
    const norm = str.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(norm, 'base64').toString('utf-8');
  }

  extractBodyFromPayload(payload) {
    if (!payload) return { text: '', attachments: [] };
    let plainText = '';
    let htmlText = '';
    const attachments = [];

    const walk = (part) => {
      if (!part) return;
      if (part.filename && part.filename.trim()) {
        attachments.push({ filename: part.filename, mimeType: part.mimeType || '' });
      }
      const mime = (part.mimeType || '').toLowerCase();
      if (part.body?.data) {
        const decoded = this.decodeBase64Url(part.body.data);
        if (mime === 'text/plain' && !plainText) plainText = decoded;
        else if (mime === 'text/html' && !htmlText) htmlText = decoded;
      }
      if (Array.isArray(part.parts)) {
        part.parts.forEach(walk);
      }
    };

    walk(payload);

    let text = plainText.trim();
    if (!text && htmlText) {
      text = htmlText
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    return { text, attachments };
  }

  encodeMimeSubject(subject = '') {
    if (!/[^\x20-\x7E]/.test(subject)) return subject;
    return `=?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`;
  }

  buildRawMimeEmail({ to, subject, body, cc = '', bcc = '', inReplyTo = '', references = '' }) {
    const lines = [
      `From: ${this.getOwnerEmail()}`,
      `To: ${to}`
    ];
    if (cc) lines.push(`Cc: ${cc}`);
    if (bcc) lines.push(`Bcc: ${bcc}`);
    lines.push(`Subject: ${this.encodeMimeSubject(subject || '(No Subject)')}`);
    if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`);
    if (references) lines.push(`References: ${references}`);
    lines.push('MIME-Version: 1.0');
    lines.push('Content-Type: text/plain; charset="UTF-8"');
    lines.push('Content-Transfer-Encoding: base64');
    lines.push('');
    lines.push(Buffer.from(body || '', 'utf-8').toString('base64'));

    return Buffer.from(lines.join('\r\n'), 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  async listMessages({ query = 'in:inbox', maxResults = 10, labelIds = [] } = {}) {
    const cap = Math.min(Math.max(parseInt(maxResults, 10) || 10, 1), 25);
    const params = new URLSearchParams({ maxResults: String(cap) });
    if (query) params.set('q', query);
    if (Array.isArray(labelIds)) {
      labelIds.forEach(l => params.append('labelIds', l));
    }

    const listData = await this.gmailApi(`/messages?${params.toString()}`);
    const refs = listData.messages || [];
    if (refs.length === 0) {
      return { success: true, count: 0, totalEstimate: listData.resultSizeEstimate || 0, messages: [] };
    }

    const details = await Promise.all(
      refs.map(m =>
        this.gmailApi(`/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`)
          .catch(() => null)
      )
    );

    const messages = details.filter(Boolean).map(d => {
      const hdrs = d.payload?.headers || [];
      return {
        id: d.id,
        threadId: d.threadId,
        from: this.extractHeader(hdrs, 'From'),
        to: this.extractHeader(hdrs, 'To'),
        subject: this.extractHeader(hdrs, 'Subject') || '(No Subject)',
        date: this.extractHeader(hdrs, 'Date'),
        unread: Array.isArray(d.labelIds) && d.labelIds.includes('UNREAD'),
        snippet: (d.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      };
    });

    return {
      success: true,
      count: messages.length,
      totalEstimate: listData.resultSizeEstimate || messages.length,
      messages
    };
  }

  async readMessage(messageId) {
    if (!messageId) throw new Error('messageId is required');
    const msg = await this.gmailApi(`/messages/${encodeURIComponent(messageId)}?format=full`);
    const hdrs = msg.payload?.headers || [];
    const { text, attachments } = this.extractBodyFromPayload(msg.payload);

    return {
      success: true,
      id: msg.id,
      threadId: msg.threadId,
      from: this.extractHeader(hdrs, 'From'),
      to: this.extractHeader(hdrs, 'To'),
      cc: this.extractHeader(hdrs, 'Cc'),
      subject: this.extractHeader(hdrs, 'Subject') || '(No Subject)',
      date: this.extractHeader(hdrs, 'Date'),
      messageIdHeader: this.extractHeader(hdrs, 'Message-ID'),
      references: this.extractHeader(hdrs, 'References'),
      unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
      attachments,
      body: text.slice(0, 6000)
    };
  }

  async sendEmail({ to, subject, body, cc = '', bcc = '', replyToMessageId = '' }) {
    if (!to || !body) throw new Error('Both "to" email address and "body" are required.');

    // Optional n8n webhook fallback if OAuth2 is not configured yet
    if (!this.isConfigured() && this.getN8nWebhookUrl()) {
      const res = await this.httpRequest(this.getN8nWebhookUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }, JSON.stringify({ to, subject: subject || '(No Subject)', body, cc, bcc }));
      if (!res.ok) throw new Error(`n8n Gmail webhook failed (${res.status})`);
      return { success: true, via: 'n8n_webhook', to, subject };
    }

    let threadId = null;
    let inReplyTo = '';
    let references = '';
    let finalSubject = subject || '';

    if (replyToMessageId) {
      const orig = await this.readMessage(replyToMessageId);
      threadId = orig.threadId;
      inReplyTo = orig.messageIdHeader || '';
      references = [orig.references, orig.messageIdHeader].filter(Boolean).join(' ').trim();
      if (!finalSubject) {
        finalSubject = /^re:/i.test(orig.subject) ? orig.subject : `Re: ${orig.subject}`;
      }
    }

    const raw = this.buildRawMimeEmail({ to, subject: finalSubject, body, cc, bcc, inReplyTo, references });
    const payload = threadId ? { raw, threadId } : { raw };
    const sent = await this.gmailApi('/messages/send', 'POST', payload);
    return {
      success: true,
      via: 'gmail_oauth2',
      id: sent.id,
      threadId: sent.threadId,
      to,
      subject: finalSubject
    };
  }

  async createDraft({ to, subject, body, cc = '', bcc = '' }) {
    const raw = this.buildRawMimeEmail({ to: to || '', subject: subject || '(Draft)', body: body || '', cc, bcc });
    const draft = await this.gmailApi('/drafts', 'POST', { message: { raw } });
    return { success: true, draftId: draft.id, messageId: draft.message?.id };
  }

  async modifyMessage({ messageId, action }) {
    if (!messageId) throw new Error('messageId is required');
    const id = encodeURIComponent(messageId);
    if (action === 'mark_read') {
      await this.gmailApi(`/messages/${id}/modify`, 'POST', { removeLabelIds: ['UNREAD'] });
      return { success: true, action: 'marked_read', messageId };
    }
    if (action === 'mark_unread') {
      await this.gmailApi(`/messages/${id}/modify`, 'POST', { addLabelIds: ['UNREAD'] });
      return { success: true, action: 'marked_unread', messageId };
    }
    if (action === 'archive') {
      await this.gmailApi(`/messages/${id}/modify`, 'POST', { removeLabelIds: ['INBOX'] });
      return { success: true, action: 'archived', messageId };
    }
    if (action === 'star') {
      await this.gmailApi(`/messages/${id}/modify`, 'POST', { addLabelIds: ['STARRED'] });
      return { success: true, action: 'starred', messageId };
    }
    if (action === 'trash') {
      await this.gmailApi(`/messages/${id}/trash`, 'POST', {});
      return { success: true, action: 'trashed', messageId };
    }
    throw new Error(`Unsupported Gmail modify action: ${action}`);
  }

  async getUnreadSummary() {
    if (!this.isConfigured()) {
      return { configured: false };
    }
    const [labelInfo, unreadList] = await Promise.all([
      this.gmailApi('/labels/UNREAD').catch(() => null),
      this.listMessages({ query: 'in:inbox is:unread', maxResults: 5 }).catch(() => ({ messages: [] }))
    ]);
    return {
      configured: true,
      email: this.getOwnerEmail(),
      unreadCount: labelInfo?.messagesUnread ?? unreadList.messages?.length ?? 0,
      recentUnread: unreadList.messages || []
    };
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      hasOAuthClient: this.hasOAuthClient(),
      hasRefreshToken: Boolean(this.getRefreshToken()),
      hasN8nWebhookFallback: Boolean(this.getN8nWebhookUrl()),
      email: this.getOwnerEmail()
    };
  }
}

module.exports = new GmailService();
