// ==============================================================================
// CACHÉ LOCAL TIPO WHATSAPP PARA CHAT INTERNO (AxonMarket Delivery)
// Capa 1: Memoria RAM + localStorage (lista de tickets, texto y resúmenes)
// Capa 2: Cache API persistente 'axon-chat-media-v1' (fotos y audios por media_path)
// ==============================================================================

const LIST_PREFIX = 'axon_chat_list_v1_';
const THREAD_PREFIX = 'axon_chat_thread_v1_';
const MEDIA_CACHE_NAME = 'axon-chat-media-v1';
const MAX_MEDIA_ENTRIES = 60;

// Caché en RAM para ObjectURLs (acceso 0 ms sin repetir fetch ni Cache.match)
const ramMediaUrls = new Map();

function safeJsonParse(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function normalizeMediaCacheKey(mediaPath) {
  const clean = String(mediaPath || '').replace(/^\/+/, '');
  return clean ? `/__axon_chat_media__/${clean}` : '';
}

// ------------------------------------------------------------------------------
// CAPA 1: LISTA DE CONVERSACIONES
// ------------------------------------------------------------------------------
export function getCachedChatList(scopeKey) {
  if (!scopeKey) return null;
  try {
    return safeJsonParse(localStorage.getItem(LIST_PREFIX + scopeKey), null);
  } catch {
    return null;
  }
}

export function setCachedChatList(scopeKey, items, extra = {}) {
  if (!scopeKey) return;
  try {
    const compact = (Array.isArray(items) ? items : []).slice(0, 120);
    localStorage.setItem(LIST_PREFIX + scopeKey, JSON.stringify({
      items: compact,
      ...extra,
      savedAt: Date.now()
    }));
  } catch {}
}

// ------------------------------------------------------------------------------
// CAPA 1: HILOS (RESPUESTAS DE TEXTO + METADATA DE MEDIA)
// ------------------------------------------------------------------------------
export function getCachedThread(messageId) {
  if (!messageId) return null;
  try {
    return safeJsonParse(localStorage.getItem(THREAD_PREFIX + messageId), null);
  } catch {
    return null;
  }
}

export function setCachedThread(messageId, replies) {
  if (!messageId) return;
  try {
    const list = Array.isArray(replies) ? replies : [];
    // Guardar sin URL firmada efímera (se resuelve desde Cache API o nueva firma si falta)
    const stripped = list.map(r => ({
      id: r.id,
      message_id: r.message_id,
      agency_id: r.agency_id,
      sender_role: r.sender_role,
      sender_name: r.sender_name,
      body: r.body || null,
      media_type: r.media_type || null,
      media_path: r.media_path || null,
      media_mime: r.media_mime || null,
      media_duration_sec: r.media_duration_sec ?? null,
      media_deleted: Boolean(r.media_deleted),
      created_at: r.created_at
    }));
    const lastCreatedAt = stripped.length > 0 ? stripped[stripped.length - 1].created_at : null;
    localStorage.setItem(THREAD_PREFIX + messageId, JSON.stringify({
      replies: stripped,
      lastCreatedAt,
      savedAt: Date.now()
    }));
  } catch {}
}

export function mergeThreadReplies(existing = [], incoming = []) {
  const byId = new Map();
  (existing || []).forEach(r => byId.set(String(r.id), r));
  (incoming || []).forEach(r => {
    const key = String(r.id);
    const prev = byId.get(key);
    if (prev && prev.media_path && prev.media_path === r.media_path && prev.media_url && !r.media_url && !r.media_deleted) {
      byId.set(key, { ...prev, ...r, media_url: prev.media_url });
    } else if (prev && prev.media_path && prev.media_path === r.media_path && prev.media_url && !r.media_deleted) {
      byId.set(key, { ...prev, ...r, media_url: prev.media_url });
    } else {
      byId.set(key, r);
    }
  });
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  );
}

// ------------------------------------------------------------------------------
// CAPA 2: FOTOS Y AUDIOS PERSISTENTES (Cache API + RAM)
// ------------------------------------------------------------------------------
export async function getCachedMediaObjectUrl(mediaPath, remoteUrl = '') {
  const key = mediaPath || remoteUrl;
  if (!key) return '';
  if (ramMediaUrls.has(key)) return ramMediaUrls.get(key);

  const cacheUrl = normalizeMediaCacheKey(mediaPath);
  if (cacheUrl && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const hit = await cache.match(cacheUrl);
      if (hit) {
        const blob = await hit.blob();
        if (blob && blob.size > 50) {
          const objUrl = URL.createObjectURL(blob);
          ramMediaUrls.set(key, objUrl);
          return objUrl;
        }
      }
    } catch {}
  }

  if (!remoteUrl) return '';

  // Descargar una sola vez y persistir en Cache API
  try {
    const res = await fetch(remoteUrl);
    if (!res.ok) throw new Error('media fetch failed');
    const blob = await res.blob();
    if (!blob || blob.size < 50) throw new Error('media empty');

    if (cacheUrl && typeof window !== 'undefined' && 'caches' in window) {
      try {
        const cache = await caches.open(MEDIA_CACHE_NAME);
        await cache.put(cacheUrl, new Response(blob, {
          headers: { 'Content-Type': blob.type || 'application/octet-stream' }
        }));
        trimMediaCache(cache).catch(() => {});
      } catch {}
    }

    const objUrl = URL.createObjectURL(blob);
    ramMediaUrls.set(key, objUrl);
    return objUrl;
  } catch {
    return '';
  }
}

export async function hasMediaInCache(mediaPath) {
  const key = mediaPath || '';
  if (!key) return false;
  if (ramMediaUrls.has(key)) return true;
  const cacheUrl = normalizeMediaCacheKey(key);
  if (cacheUrl && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const hit = await cache.match(cacheUrl);
      return Boolean(hit);
    } catch {}
  }
  return false;
}

export async function hasUncachedMedia(replies = []) {
  const pending = (replies || []).filter(r => r && !r.media_deleted && r.media_path && (r.media_type === 'image' || r.media_type === 'audio'));
  if (pending.length === 0) return false;
  const checks = await Promise.all(pending.map(r => hasMediaInCache(r.media_path)));
  return checks.some(ok => !ok);
}

async function trimMediaCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_MEDIA_ENTRIES) return;
    const toRemove = keys.slice(0, keys.length - MAX_MEDIA_ENTRIES);
    await Promise.all(toRemove.map(k => cache.delete(k)));
  } catch {}
}

// ------------------------------------------------------------------------------
// PURGA AUTOMÁTICA AL RESOLVER UN TICKET (espejo local del borrado en servidor)
// ------------------------------------------------------------------------------
export async function purgeTicketCache(messageId, repliesHint = []) {
  if (!messageId) return;
  const cached = getCachedThread(messageId);
  const allReplies = [...(cached?.replies || []), ...(repliesHint || [])];
  const paths = Array.from(new Set(allReplies.map(r => r?.media_path).filter(Boolean)));

  try { localStorage.removeItem(THREAD_PREFIX + messageId); } catch {}

  if (paths.length > 0) {
    paths.forEach(p => {
      const objUrl = ramMediaUrls.get(p);
      if (objUrl) {
        try { URL.revokeObjectURL(objUrl); } catch {}
        ramMediaUrls.delete(p);
      }
    });
    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const cache = await caches.open(MEDIA_CACHE_NAME);
        await Promise.all(paths.map(p => cache.delete(normalizeMediaCacheKey(p))));
      } catch {}
    }
  }
}
