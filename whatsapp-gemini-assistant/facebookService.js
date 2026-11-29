/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  SoloDeveloper Super PA - Facebook Page Graph API Service (v21.0)
 *  Publishes text, link, photo, and video posts to Suresh's Facebook Page,
 *  lists recent Page posts, and verifies Facebook Page Access Token health.
 *  Auth: FB_PAGE_ACCESS_TOKEN (or INSTA_PAGE_ACCESS_TOKEN if it starts with EAA)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const GRAPH_VERSION = 'v21.0';
const DEFAULT_FB_PAGE_ID = '524523260748621';

function getFbToken() {
  const explicit = (process.env.FB_PAGE_ACCESS_TOKEN || '').replace(/\s+/g, '');
  if (explicit && !explicit.includes('your_')) return explicit;

  // An EAA... token is a Facebook Page Access Token (IG... is Instagram-Login only)
  const instaToken = (process.env.INSTA_PAGE_ACCESS_TOKEN || '').replace(/\s+/g, '');
  if (instaToken.startsWith('EAA') && !instaToken.includes('your_')) return instaToken;

  return '';
}

function getFbPageId() {
  const id = (process.env.FB_PAGE_ID || DEFAULT_FB_PAGE_ID).trim();
  return id || DEFAULT_FB_PAGE_ID;
}

async function fbGraphRequest(endpoint, method = 'GET', payload = null) {
  const token = getFbToken();
  if (!token) {
    return {
      success: false,
      needsToken: true,
      error: 'Facebook Page Access Token missing. Set FB_PAGE_ACCESS_TOKEN (or an EAA... Page token in INSTA_PAGE_ACCESS_TOKEN).'
    };
  }

  const url = `https://graph.facebook.com/${GRAPH_VERSION}${endpoint}`;
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(15000)
  };
  if (payload && method !== 'GET') {
    opts.body = JSON.stringify(payload);
  }

  try {
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        statusCode: res.status,
        error: data.error?.message || `Facebook Graph API HTTP ${res.status}`,
        details: data.error || data
      };
    }
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function getStatus() {
  const token = getFbToken();
  const pageId = getFbPageId();
  if (!token) {
    return {
      configured: false,
      pageId,
      tokenSource: null,
      error: 'Set FB_PAGE_ACCESS_TOKEN (EAA... token with pages_manage_posts & pages_read_engagement).'
    };
  }

  const meRes = await fbGraphRequest(`/${encodeURIComponent(pageId)}?fields=id,name,link,fan_count`);
  return {
    configured: true,
    pageId,
    tokenSource: process.env.FB_PAGE_ACCESS_TOKEN ? 'FB_PAGE_ACCESS_TOKEN' : 'INSTA_PAGE_ACCESS_TOKEN',
    valid: meRes.success,
    page: meRes.success ? meRes.data : null,
    error: meRes.success ? null : meRes.error
  };
}

async function listRecentPosts(limit = 10) {
  const pageId = getFbPageId();
  const cap = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 25);
  const res = await fbGraphRequest(
    `/${encodeURIComponent(pageId)}/posts?fields=id,message,created_time,permalink_url,shares&limit=${cap}`
  );
  if (!res.success) return res;
  return {
    success: true,
    pageId,
    count: (res.data?.data || []).length,
    posts: res.data?.data || []
  };
}

async function publishPost({ message = '', imageUrl = '', videoUrl = '', link = '', autoGenerateImagePrompt = '' } = {}) {
  const token = getFbToken();
  if (!token) {
    return {
      success: false,
      needsToken: true,
      error: 'Facebook Page Access Token not configured. Set FB_PAGE_ACCESS_TOKEN (EAA... token with pages_manage_posts).'
    };
  }

  const pageId = getFbPageId();
  let finalImageUrl = (imageUrl || '').trim();
  const finalVideoUrl = (videoUrl || '').trim();
  const cleanMessage = (message || '').trim();

  if (!finalImageUrl && !finalVideoUrl && autoGenerateImagePrompt) {
    const genUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(autoGenerateImagePrompt)}?width=1200&height=1200&model=flux&nologo=true&seed=${Date.now()}`;
    finalImageUrl = genUrl;
  }

  if (!cleanMessage && !finalImageUrl && !finalVideoUrl && !link) {
    return { success: false, error: 'At least message, imageUrl, videoUrl, or link is required to post on Facebook.' };
  }

  let res;
  let postType = 'text';

  if (finalVideoUrl) {
    postType = 'video';
    res = await fbGraphRequest(`/${encodeURIComponent(pageId)}/videos`, 'POST', {
      file_url: finalVideoUrl,
      ...(cleanMessage ? { description: cleanMessage } : {})
    });
  } else if (finalImageUrl) {
    postType = 'photo';
    res = await fbGraphRequest(`/${encodeURIComponent(pageId)}/photos`, 'POST', {
      url: finalImageUrl,
      ...(cleanMessage ? { caption: cleanMessage } : {}),
      published: true
    });
  } else {
    postType = link ? 'link' : 'text';
    res = await fbGraphRequest(`/${encodeURIComponent(pageId)}/feed`, 'POST', {
      ...(cleanMessage ? { message: cleanMessage } : {}),
      ...(link ? { link: link.trim() } : {})
    });
  }

  if (!res.success) return res;

  const postId = res.data?.post_id || res.data?.id;
  let permalinkUrl = null;
  if (postId) {
    const metaRes = await fbGraphRequest(`/${encodeURIComponent(postId)}?fields=permalink_url`).catch(() => null);
    permalinkUrl = metaRes?.success ? (metaRes.data?.permalink_url || null) : null;
  }

  return {
    success: true,
    pageId,
    postType,
    postId,
    permalinkUrl: permalinkUrl || (postId ? `https://www.facebook.com/${postId}` : null)
  };
}

module.exports = {
  getFbToken,
  getFbPageId,
  getStatus,
  listRecentPosts,
  publishPost
};
