import { supabase } from '../../../supabaseClient';

/**
 * Servicio Centralizado de Interacciones Sociales (Axon Market Social Engine)
 * Maneja: Seguidores de Tienda, Me Gusta (Likes), Comentarios y Guardados en Favoritos.
 * Diseñado con persistencia universal en Supabase, compatibilidad de tipos (UUID/TEXT)
 * y sincronización en tiempo real entre múltiples cuentas y dispositivos.
 */

const LOCAL_STORAGE_PREFIX = 'axon_social_';

export const isUuid = (val) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || '').trim());

// Helper para convertir cualquier ID (incluso 'CUS-123456') a un UUID determinista v4 válido
export const toSocialUuid = (id) => {
  if (!id) return '00000000-0000-0000-0000-000000000000';
  const str = String(id).trim();
  if (isUuid(str)) return str.toLowerCase();

  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const hex3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  const hex4 = ((h1 + h2) >>> 0).toString(16).padStart(8, '0');
  const full = hex1 + hex2 + hex3 + hex4;

  return `${full.slice(0, 8)}-${full.slice(8, 12)}-4${full.slice(13, 16)}-a${full.slice(17, 20)}-${full.slice(20, 32)}`;
};

// Helper para emitir cambios entre componentes
export const notifySocialUpdate = (eventType, detail) => {
  window.dispatchEvent(new CustomEvent('axon_social_updated', { detail: { eventType, ...detail } }));
};

// Helper universal para extraer y normalizar fotos de una publicación (soporta 1 foto o múltiples en carrusel)
export const resolvePostImages = (post) => {
  if (!post) return [];
  if (Array.isArray(post.image_urls) && post.image_urls.length > 0) {
    return post.image_urls.filter(Boolean);
  }
  if (Array.isArray(post.images) && post.images.length > 0) {
    return post.images.filter(Boolean);
  }
  const rawUrl = post.image_url || post.coverUrl || post.heroUrl || post.config?.coverUrl || post.config?.storefront?.heroUrl;
  if (typeof rawUrl === 'string' && rawUrl.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawUrl);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(Boolean);
      }
    } catch { }
  }
  if (rawUrl && typeof rawUrl === 'string') {
    return [rawUrl];
  }
  return [];
};

// Comprobadores síncronos desde cache local (para evitar parpadeos y animaciones repetidas en la carga inicial)
export const isPostLikedLocally = (postId, customerId) => {
  if (!postId || !customerId) return false;
  try {
    const rawId = String(customerId);
    const uuidId = toSocialUuid(customerId);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}likes_${postId}`);
    if (!raw) return false;
    const likes = JSON.parse(raw);
    return likes.includes(rawId) || likes.includes(uuidId);
  } catch (e) {
    return false;
  }
};

export const isStoreFollowedLocally = (workspaceId, customerId) => {
  if (!workspaceId || !customerId) return false;
  try {
    const rawId = String(customerId);
    const uuidId = toSocialUuid(customerId);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}followers_${workspaceId}`);
    if (!raw) return false;
    const followers = JSON.parse(raw);
    return followers.includes(rawId) || followers.includes(uuidId);
  } catch (e) {
    return false;
  }
};

export const isPostSavedLocally = (postId, customerId) => {
  if (!postId || !customerId) return false;
  try {
    const rawId = String(customerId);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}saves_${rawId}`);
    if (!raw) return false;
    const saves = JSON.parse(raw);
    return saves.includes(String(postId));
  } catch (e) {
    return false;
  }
};

/**
 * Consulta de coincidencia para customer_id segura para Postgres (evita error 22P02 si la columna es UUID)
 */
const findRecordByCustomer = async (tableName, matchField, matchValue, customerId) => {
  if (!customerId) return null;
  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);

  // 1. Buscar primero con rawId (ID original de cliente: CUS-... o UUID)
  try {
    const { data: d1, error: err1 } = await supabase.from(tableName).select('id').eq(matchField, String(matchValue)).eq('customer_id', rawId).maybeSingle();
    if (!err1 && d1) return d1;
  } catch (e) { }

  // 2. Si no encontró y no es UUID nativo, probar también con uuidId determinista
  if (!isUuid(rawId)) {
    try {
      const { data: d2, error: err2 } = await supabase.from(tableName).select('id').eq(matchField, String(matchValue)).eq('customer_id', uuidId).maybeSingle();
      if (!err2 && d2) return d2;
    } catch (e) { }
  }

  return null;
};

/**
 * Inserción con fallback inteligente (usa rawId o uuidId según el tipo de columna en la BD)
 */
const insertWithCustomerFallback = async (tableName, record, customerId) => {
  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);

  // 1. Intentar primero con rawId directo (las columnas customer_id en las tablas son TEXT)
  try {
    const { data: dRaw, error: errRaw } = await supabase.from(tableName).insert([{ ...record, customer_id: rawId }]).select().maybeSingle();
    if (!errRaw && dRaw) return dRaw;
  } catch (e) { }

  // 2. Si falló por restricción estricta de UUID en Postgres, intentar con uuidId determinista
  try {
    const { data: dUuid, error: errUuid } = await supabase.from(tableName).insert([{ ...record, customer_id: uuidId }]).select().maybeSingle();
    if (!errUuid && dUuid) return dUuid;
    if (errUuid) throw errUuid;
  } catch (err) {
    throw err;
  }
};

// Suscripción Realtime en Supabase para sincronización entre diferentes navegadores y cuentas
if (typeof window !== 'undefined' && supabase?.channel) {
  try {
    supabase.channel('axon_social_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ecommerce_post_likes' }, (payload) => {
        const postId = payload.new?.post_id || payload.old?.post_id;
        if (postId) {
          getPostLikeState(postId).then(res => {
            notifySocialUpdate('like', { postId, count: res.count, isLiked: res.isLiked });
          });
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ecommerce_post_comments' }, (payload) => {
        if (payload.new) {
          const parsed = unpackCommentData(payload.new);
          notifySocialUpdate('comment_added', { postId: parsed.post_id, comment: parsed });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ecommerce_store_followers' }, (payload) => {
        const wsId = payload.new?.workspace_id || payload.old?.workspace_id;
        if (wsId) {
          getStoreFollowState(wsId).then(res => {
            notifySocialUpdate('follow', { workspaceId: wsId, count: res.count });
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ecommerce_post_saves' }, (payload) => {
        const postId = payload.new?.post_id || payload.old?.post_id;
        if (postId) {
          notifySocialUpdate('save_sync', { postId });
        }
      })
      .subscribe();
  } catch (err) {
    console.warn('Realtime subscription skipped:', err);
  }
}

// ==========================================
// 1. SISTEMA DE SEGUIDORES (FOLLOW / UNFOLLOW)
// ==========================================

export const getStoreFollowState = async (workspaceId, customerId) => {
  if (!workspaceId) return { isFollowing: false, count: 0 };

  try {
    const { count, error: countErr } = await supabase
      .from('ecommerce_store_followers')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId);

    if (countErr) throw countErr;

    let isFollowing = false;
    if (customerId) {
      const existing = await findRecordByCustomer('ecommerce_store_followers', 'workspace_id', workspaceId, customerId);
      if (existing) isFollowing = true;

      // Sincronizar cache local para cargas estáticas inmediatas
      const key = `${LOCAL_STORAGE_PREFIX}followers_${workspaceId}`;
      const raw = localStorage.getItem(key);
      let followers = raw ? JSON.parse(raw) : [];
      const rawId = String(customerId);
      if (isFollowing && !followers.includes(rawId)) {
        followers.push(rawId);
        localStorage.setItem(key, JSON.stringify(followers));
      } else if (!isFollowing && (followers.includes(rawId) || followers.includes(toSocialUuid(customerId)))) {
        followers = followers.filter(id => id !== rawId && id !== toSocialUuid(customerId));
        localStorage.setItem(key, JSON.stringify(followers));
      }
    }

    return { isFollowing, count: count || 0, followersCount: count || 0 };
  } catch (err) {
    const rawId = String(customerId || '');
    const uuidId = toSocialUuid(customerId);
    const key = `${LOCAL_STORAGE_PREFIX}followers_${workspaceId}`;
    const raw = localStorage.getItem(key);
    const followers = raw ? JSON.parse(raw) : [];
    const isFollowing = customerId ? (followers.includes(rawId) || followers.includes(uuidId)) : false;
    return { isFollowing, count: followers.length, followersCount: followers.length };
  }
};

export const toggleFollowStore = async (workspaceId, customerId, storeMeta = {}) => {
  if (!workspaceId || !customerId) throw new Error('workspaceId y customerId son requeridos');

  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);
  let isFollowing = false;
  let finalCount = 0;

  try {
    const existing = await findRecordByCustomer('ecommerce_store_followers', 'workspace_id', workspaceId, customerId);

    if (existing) {
      await supabase
        .from('ecommerce_store_followers')
        .delete()
        .eq('id', existing.id);
      isFollowing = false;
    } else {
      await insertWithCustomerFallback('ecommerce_store_followers', { workspace_id: workspaceId }, customerId);
      isFollowing = true;
    }

    const { count } = await supabase
      .from('ecommerce_store_followers')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId);

    finalCount = count || 0;
    notifySocialUpdate('follow', { workspaceId, customerId, isFollowing, count: finalCount });
  } catch (err) {
    console.warn('Error en toggleFollowStore Supabase, usando respaldo local:', err);
    const key = `${LOCAL_STORAGE_PREFIX}followers_${workspaceId}`;
    const raw = localStorage.getItem(key);
    let followers = raw ? JSON.parse(raw) : [];

    if (followers.includes(rawId) || followers.includes(uuidId)) {
      followers = followers.filter(id => id !== rawId && id !== uuidId);
      isFollowing = false;
    } else {
      followers.push(rawId);
      isFollowing = true;
    }
    localStorage.setItem(key, JSON.stringify(followers));
    finalCount = followers.length;
    notifySocialUpdate('follow', { workspaceId, customerId, isFollowing, count: finalCount });
  }

  // Sincronizar también con customer.following para el perfil del cliente
  try {
    const savedCustomerStr = localStorage.getItem('ecommerce_current_customer');
    if (savedCustomerStr) {
      const customerObj = JSON.parse(savedCustomerStr);
      let currentFollowing = Array.isArray(customerObj.following) ? [...customerObj.following] : [];
      const strWsId = String(workspaceId);
      const existsIdx = currentFollowing.findIndex(f => {
        if (!f) return false;
        if (typeof f === 'string') return f === strWsId;
        return String(f.id) === strWsId || String(f.workspace_id) === strWsId || (storeMeta.store_slug && String(f.slug) === String(storeMeta.store_slug));
      });

      if (isFollowing && existsIdx === -1) {
        currentFollowing.push({
          id: strWsId,
          workspace_id: strWsId,
          slug: storeMeta.store_slug || storeMeta.slug || '',
          store_slug: storeMeta.store_slug || storeMeta.slug || '',
          name: storeMeta.store_name || storeMeta.name || 'Tienda',
          store_name: storeMeta.store_name || storeMeta.name || 'Tienda',
          logo: storeMeta.store_logo || storeMeta.logo || null,
          followedAt: new Date().toISOString()
        });
      } else if (!isFollowing && existsIdx >= 0) {
        currentFollowing.splice(existsIdx, 1);
      }

      customerObj.following = currentFollowing;
      localStorage.setItem('ecommerce_current_customer', JSON.stringify(customerObj));

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('customer_updated', { detail: customerObj }));
      }

      await supabase
        .from('ecommerce_customers')
        .update({ following: currentFollowing })
        .eq('id', customerId);
    }
  } catch (folErr) {
    console.warn('Error sincronizando following en customer:', folErr);
  }

  return { isFollowing, count: finalCount, followersCount: finalCount };
};

// ==========================================
// 2. SISTEMA DE ME GUSTA (LIKES)
// ==========================================

export const getPostLikeState = async (postId, customerId) => {
  if (!postId) return { isLiked: false, count: 0, likesCount: 0 };

  try {
    const { count, error: countErr } = await supabase
      .from('ecommerce_post_likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', String(postId));

    if (countErr) throw countErr;

    let isLiked = false;
    if (customerId) {
      const existing = await findRecordByCustomer('ecommerce_post_likes', 'post_id', postId, customerId);
      if (existing) isLiked = true;

      // Sincronizar cache local para cargas estáticas inmediatas
      const key = `${LOCAL_STORAGE_PREFIX}likes_${postId}`;
      const raw = localStorage.getItem(key);
      let likes = raw ? JSON.parse(raw) : [];
      const rawId = String(customerId);
      if (isLiked && !likes.includes(rawId)) {
        likes.push(rawId);
        localStorage.setItem(key, JSON.stringify(likes));
      } else if (!isLiked && (likes.includes(rawId) || likes.includes(toSocialUuid(customerId)))) {
        likes = likes.filter(id => id !== rawId && id !== toSocialUuid(customerId));
        localStorage.setItem(key, JSON.stringify(likes));
      }
    }

    const finalCount = count || 0;
    return { isLiked, count: finalCount, likesCount: finalCount };
  } catch (err) {
    const rawId = String(customerId || '');
    const uuidId = toSocialUuid(customerId);
    const key = `${LOCAL_STORAGE_PREFIX}likes_${postId}`;
    const raw = localStorage.getItem(key);
    const likes = raw ? JSON.parse(raw) : [];
    const isLiked = customerId ? (likes.includes(rawId) || likes.includes(uuidId)) : false;
    return { isLiked, count: likes.length, likesCount: likes.length };
  }
};

export const toggleLikePost = async (postId, workspaceId, customerId) => {
  if (!postId || !customerId) throw new Error('postId y customerId son requeridos');

  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);

  try {
    const existing = await findRecordByCustomer('ecommerce_post_likes', 'post_id', postId, customerId);

    let isLiked = false;
    if (existing) {
      await supabase
        .from('ecommerce_post_likes')
        .delete()
        .eq('id', existing.id);
      isLiked = false;
    } else {
      await insertWithCustomerFallback('ecommerce_post_likes', {
        post_id: String(postId),
        workspace_id: workspaceId ? String(workspaceId) : null
      }, customerId);
      isLiked = true;
    }

    const { count } = await supabase
      .from('ecommerce_post_likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', String(postId));

    const finalCount = count || 0;

    // Sincronizar cache de likes personales del cliente
    try {
      const customerLikesKey = `${LOCAL_STORAGE_PREFIX}customer_likes_${rawId}`;
      const rawCustomerLikes = localStorage.getItem(customerLikesKey);
      let customerLikes = rawCustomerLikes ? JSON.parse(rawCustomerLikes) : [];
      const strPostId = String(postId);
      if (isLiked && !customerLikes.includes(strPostId)) {
        customerLikes.push(strPostId);
      } else if (!isLiked && customerLikes.includes(strPostId)) {
        customerLikes = customerLikes.filter(id => id !== strPostId);
      }
      localStorage.setItem(customerLikesKey, JSON.stringify(customerLikes));
    } catch (e) { }

    notifySocialUpdate('like', { postId, customerId, isLiked, count: finalCount });
    return { isLiked, count: finalCount };
  } catch (err) {
    console.warn('Error en toggleLikePost Supabase, usando respaldo local:', err);
    const key = `${LOCAL_STORAGE_PREFIX}likes_${postId}`;
    const raw = localStorage.getItem(key);
    let likes = raw ? JSON.parse(raw) : [];

    let isLiked = false;
    if (likes.includes(rawId) || likes.includes(uuidId)) {
      likes = likes.filter(id => id !== rawId && id !== uuidId);
      isLiked = false;
    } else {
      likes.push(rawId);
      isLiked = true;
    }
    localStorage.setItem(key, JSON.stringify(likes));

    // Sincronizar cache de likes personales del cliente en fallback
    try {
      const customerLikesKey = `${LOCAL_STORAGE_PREFIX}customer_likes_${rawId}`;
      const rawCustomerLikes = localStorage.getItem(customerLikesKey);
      let customerLikes = rawCustomerLikes ? JSON.parse(rawCustomerLikes) : [];
      const strPostId = String(postId);
      if (isLiked && !customerLikes.includes(strPostId)) {
        customerLikes.push(strPostId);
      } else if (!isLiked && customerLikes.includes(strPostId)) {
        customerLikes = customerLikes.filter(id => id !== strPostId);
      }
      localStorage.setItem(customerLikesKey, JSON.stringify(customerLikes));
    } catch (e) { }

    notifySocialUpdate('like', { postId, customerId, isLiked, count: likes.length });
    return { isLiked, count: likes.length };
  }
};

// ==========================================
// 3. SISTEMA DE COMENTARIOS
// ==========================================

export const getPostComments = async (postId, workspaceId) => {
  if (!postId && !workspaceId) return [];

  const parseReactions = (rawReactions) => {
    let reactions = {};
    if (typeof rawReactions === 'string') {
      try { reactions = JSON.parse(rawReactions); } catch { reactions = {}; }
    } else if (rawReactions && typeof rawReactions === 'object') {
      reactions = { ...rawReactions };
    }
    return reactions;
  };

  const parseCommentItem = (item, reactionsMap = {}) => {
    const unpacked = unpackCommentData(item, parseReactions);
    const serverMap = reactionsMap[String(item.id)];
    if (serverMap) {
      unpacked.reactions = serverMap;
    }
    return unpacked;
  };

  try {
    let query = supabase
      .from('ecommerce_post_comments')
      .select('*')
      .order('created_at', { ascending: true });

    if (postId && postId !== 'all') {
      query = query.eq('post_id', String(postId));
    } else if (workspaceId) {
      query = query.eq('workspace_id', String(workspaceId));
    }

    const { data, error } = await query;
    if (error) throw error;

    const commentsList = data || [];
    const reactionsByComment = {};
    const commentIds = commentsList.map(c => String(c.id)).filter(Boolean);

    if (commentIds.length > 0) {
      try {
        const { data: rxRows } = await supabase
          .from('ecommerce_comment_reactions')
          .select('comment_id, user_key, reaction_type')
          .in('comment_id', commentIds);

        (rxRows || []).forEach((rx) => {
          const cid = String(rx.comment_id);
          if (!reactionsByComment[cid]) reactionsByComment[cid] = {};
          reactionsByComment[cid][rx.user_key] = rx.reaction_type;
        });
      } catch { }
    }

    return commentsList.map(item => parseCommentItem(item, reactionsByComment));
  } catch (err) {
    console.warn('Error al obtener comentarios de Supabase, usando respaldo local:', err);
    const key = `${LOCAL_STORAGE_PREFIX}comments_${postId || workspaceId}`;
    const raw = localStorage.getItem(key);
    const localComments = raw ? JSON.parse(raw) : [];
    return localComments.map(item => parseCommentItem(item, {}));
  }
};

export const unpackCommentData = (item, customParseReactions = null) => {
  if (!item) return item;
  let finalContent = item.content || '';
  let parentId = item.parent_id || null;
  let replyToName = item.reply_to_name || null;

  // Si tiene metadatos de respuesta empaquetados en content: [[reply:parentId|replyToName]]texto
  const replyMatch = finalContent.match(/^\[\[reply:([^|\]]+)\|?([^\]]*)\]\]([\s\S]*)$/);
  if (replyMatch) {
    parentId = replyMatch[1];
    replyToName = replyMatch[2] || null;
    finalContent = replyMatch[3];
  }

  const parseFn = customParseReactions || parseReactions;
  return {
    ...item,
    content: finalContent,
    parent_id: parentId,
    reply_to_name: replyToName,
    is_merchant: Boolean(item.is_merchant || String(item.customer_id).startsWith('merch_') || (item.customer_name && item.customer_name.includes('Oficial'))),
    reactions: parseFn ? parseFn(item.reactions, item.id) : (item.reactions || {})
  };
};

export const addPostComment = async ({ postId, workspaceId, customerId, customerName, customerAvatar, content, parentId = null, replyToName = null, isMerchant = false }) => {
  if (!postId || !customerId || !content?.trim()) {
    throw new Error('Datos de comentario incompletos');
  }

  const rawId = String(customerId);
  const cleanContent = content.trim();

  // Empaquetar metadatos de respuesta si es reply para que persista en Supabase
  const dbContent = parentId
    ? `[[reply:${parentId}|${replyToName || ''}]]${cleanContent}`
    : cleanContent;

  // Columnas estrictas existentes en el esquema de la tabla ecommerce_post_comments de Supabase
  const dbRecord = {
    post_id: String(postId),
    workspace_id: workspaceId ? String(workspaceId) : null,
    customer_name: customerName || (isMerchant ? 'Tienda Oficial' : 'Cliente Axon'),
    customer_avatar: customerAvatar || '',
    content: dbContent
  };

  try {
    const data = await insertWithCustomerFallback('ecommerce_post_comments', dbRecord, customerId);
    const completeComment = {
      ...data,
      content: cleanContent,
      is_merchant: Boolean(isMerchant || String(data.customer_id).startsWith('merch_') || (data.customer_name && data.customer_name.includes('Oficial'))),
      reactions: {},
      parent_id: parentId || null,
      reply_to_name: replyToName || null
    };
    notifySocialUpdate('comment_added', { postId, comment: completeComment });
    try {
      const chName = `social_comments_${postId}`;
      const existing = typeof supabase.getChannels === 'function'
        ? supabase.getChannels().find((c) => c.topic === `realtime:${chName}`)
        : null;
      if (existing) {
        existing.send({
          type: 'broadcast',
          event: 'comment_added',
          payload: { postId: String(postId), comment: completeComment }
        }).catch(() => { });
      } else {
        const ch = supabase.channel(chName);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            ch.send({
              type: 'broadcast',
              event: 'comment_added',
              payload: { postId: String(postId), comment: completeComment }
            }).finally(() => {
              setTimeout(() => supabase.removeChannel(ch), 400);
            });
          }
        });
      }
    } catch { }
    return completeComment;
  } catch (err) {
    console.warn('Error en addPostComment Supabase, guardando respaldo local:', err);
    const key = `${LOCAL_STORAGE_PREFIX}comments_${postId}`;
    const raw = localStorage.getItem(key);
    const comments = raw ? JSON.parse(raw) : [];
    const localComment = {
      ...dbRecord,
      content: cleanContent,
      customer_id: rawId,
      id: `local_${Date.now()}`,
      created_at: new Date().toISOString(),
      is_merchant: Boolean(isMerchant),
      reactions: {},
      parent_id: parentId || null,
      reply_to_name: replyToName || null
    };
    comments.push(localComment);
    localStorage.setItem(key, JSON.stringify(comments));
    notifySocialUpdate('comment_added', { postId, comment: localComment });
    return localComment;
  }
};

export const deletePostComment = async (commentId, postId, workspaceId) => {
  if (!commentId) return;
  try {
    await supabase.from('ecommerce_post_comments').delete().eq('id', commentId);
  } catch (err) {
    console.warn('Error borrando comentario en Supabase, aplicando local:', err);
  }

  // Borrar del respaldo local si existe
  try {
    const targetKey = postId ? `${LOCAL_STORAGE_PREFIX}comments_${postId}` : null;
    if (targetKey) {
      const raw = localStorage.getItem(targetKey);
      if (raw) {
        const comments = JSON.parse(raw);
        const filtered = comments.filter(c => String(c.id) !== String(commentId) && String(c.parent_id) !== String(commentId));
        localStorage.setItem(targetKey, JSON.stringify(filtered));
      }
    }
  } catch (e) {
    console.error('Error actualizando almacenamiento local de comentarios:', e);
  }

  notifySocialUpdate('comment_deleted', { commentId, postId });
  return true;
};

export const toggleCommentReaction = async ({ commentId, postId, reactionType = 'like', userKey }) => {
  if (!commentId || !userKey || String(userKey).startsWith('guest_')) return null;
  const cid = String(commentId);
  const pid = String(postId || '');
  const ukey = String(userKey);
  const storageKey = `${LOCAL_STORAGE_PREFIX}comment_reactions_${cid}`;
  let currentReactions = {};

  try {
    // 1. Verificar si ya existe la reacción de este usuario en ecommerce_comment_reactions
    const { data: existingRx, error: selErr } = await supabase
      .from('ecommerce_comment_reactions')
      .select('id, reaction_type')
      .eq('comment_id', cid)
      .eq('user_key', ukey)
      .maybeSingle();

    if (!selErr) {
      if (existingRx?.reaction_type === reactionType) {
        await supabase
          .from('ecommerce_comment_reactions')
          .delete()
          .eq('comment_id', cid)
          .eq('user_key', ukey);
      } else {
        await supabase
          .from('ecommerce_comment_reactions')
          .upsert(
            {
              comment_id: cid,
              post_id: pid,
              user_key: ukey,
              reaction_type: reactionType
            },
            { onConflict: 'comment_id,user_key' }
          );
      }

      // 2. Leer mapa completo actualizado desde Postgres (fuente única de verdad)
      const { data: allRows } = await supabase
        .from('ecommerce_comment_reactions')
        .select('user_key, reaction_type')
        .eq('comment_id', cid);

      (allRows || []).forEach((r) => {
        currentReactions[r.user_key] = r.reaction_type;
      });
    } else {
      throw selErr;
    }
  } catch (err) {
    console.warn('Error sincronizando reacción con Supabase, usando respaldo local:', err);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) currentReactions = JSON.parse(raw);
    } catch { }
    if (currentReactions[ukey] === reactionType) {
      delete currentReactions[ukey];
    } else {
      currentReactions[ukey] = reactionType;
    }
  }

  try {
    localStorage.setItem(storageKey, JSON.stringify(currentReactions));
  } catch { }

  // 3. Emitir por Realtime Broadcast para actualización instantánea en otros dispositivos
  if (pid) {
    try {
      const ch = supabase.channel(`social_comments_${pid}`);
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          ch.send({
            type: 'broadcast',
            event: 'reaction_updated',
            payload: { commentId: cid, reactions: currentReactions }
          }).finally(() => {
            setTimeout(() => supabase.removeChannel(ch), 400);
          });
        }
      });
    } catch { }
  }

  notifySocialUpdate('comment_reaction_updated', { commentId: cid, reactions: currentReactions });
  return currentReactions;
};

// ==========================================
// 4. SISTEMA DE GUARDADOS EN FAVORITOS
// ==========================================

export const getPostSaveState = async (postId, customerId) => {
  if (!postId || !customerId) return { isSaved: false };

  const rawId = String(customerId);
  const key = `${LOCAL_STORAGE_PREFIX}saves_${rawId}`;

  try {
    const existing = await findRecordByCustomer('ecommerce_post_saves', 'post_id', postId, customerId);
    const isSaved = Boolean(existing);

    // Sincronizar cache local para lecturas síncronas instantáneas
    const raw = localStorage.getItem(key);
    let saves = raw ? JSON.parse(raw) : [];
    const strPostId = String(postId);
    if (isSaved && !saves.includes(strPostId)) {
      saves.push(strPostId);
      localStorage.setItem(key, JSON.stringify(saves));
    } else if (!isSaved && saves.includes(strPostId)) {
      saves = saves.filter(id => id !== strPostId);
      localStorage.setItem(key, JSON.stringify(saves));
    }

    return { isSaved };
  } catch (err) {
    const raw = localStorage.getItem(key);
    const saves = raw ? JSON.parse(raw) : [];
    return { isSaved: saves.includes(String(postId)) };
  }
};

export const toggleSavePost = async (postId, workspaceId, customerId, storeMeta = {}) => {
  if (!postId || !customerId) throw new Error('postId y customerId son requeridos');

  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);

  let isSaved = false;

  try {
    const existing = await findRecordByCustomer('ecommerce_post_saves', 'post_id', postId, customerId);

    if (existing) {
      await supabase
        .from('ecommerce_post_saves')
        .delete()
        .eq('id', existing.id);
      isSaved = false;
    } else {
      await insertWithCustomerFallback('ecommerce_post_saves', {
        post_id: String(postId),
        workspace_id: workspaceId ? String(workspaceId) : null
      }, customerId);
      isSaved = true;
    }

    // Actualizar cache local síncrono
    const key = `${LOCAL_STORAGE_PREFIX}saves_${rawId}`;
    const raw = localStorage.getItem(key);
    let saves = raw ? JSON.parse(raw) : [];
    const strPostId = String(postId);
    if (isSaved) {
      if (!saves.includes(strPostId)) saves.push(strPostId);
    } else {
      saves = saves.filter(id => id !== strPostId);
    }
    localStorage.setItem(key, JSON.stringify(saves));
  } catch (err) {
    console.warn('Error en toggleSavePost Supabase:', err);
    const key = `${LOCAL_STORAGE_PREFIX}saves_${rawId}`;
    const raw = localStorage.getItem(key);
    let saves = raw ? JSON.parse(raw) : [];
    const strPostId = String(postId);

    if (saves.includes(strPostId)) {
      saves = saves.filter(id => id !== strPostId);
      isSaved = false;
    } else {
      saves.push(strPostId);
      isSaved = true;
    }
    localStorage.setItem(key, JSON.stringify(saves));
  }

  // Sincronizar también con customer.favorites guardando la PUBLICACIÓN individual (no la tienda completa)
  try {
    const savedCustomerStr = localStorage.getItem('ecommerce_current_customer');
    if (savedCustomerStr) {
      const customerObj = JSON.parse(savedCustomerStr);
      let currentFavs = Array.isArray(customerObj.favorites) ? [...customerObj.favorites] : [];
      const strPostId = String(postId);

      // Buscar si ya existe por el ID de la publicación
      const existsIdx = currentFavs.findIndex(f => (typeof f === 'object' && (String(f.id) === strPostId || String(f.postId) === strPostId)));
      if (isSaved && existsIdx === -1) {
        currentFavs.push({
          id: strPostId,
          postId: strPostId,
          type: 'post',
          title: storeMeta.title || storeMeta.name || 'Publicación Guardada',
          name: storeMeta.name || storeMeta.store_name || 'Publicación',
          caption: storeMeta.caption || storeMeta.content || '',
          cover: storeMeta.cover || storeMeta.image_url || '',
          image_url: storeMeta.cover || storeMeta.image_url || '',
          store_slug: storeMeta.store_slug || storeMeta.slug || '',
          store_name: storeMeta.store_name || storeMeta.name || '',
          workspace_id: workspaceId,
          savedAt: new Date().toISOString()
        });
      } else if (!isSaved && existsIdx >= 0) {
        currentFavs.splice(existsIdx, 1);
      }

      customerObj.favorites = currentFavs;
      localStorage.setItem('ecommerce_current_customer', JSON.stringify(customerObj));

      // Notificar a todos los componentes del cliente que se actualizaron los favoritos
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('customer_updated', { detail: customerObj }));
      }

      // Guardar en Supabase ecommerce_customers
      await supabase
        .from('ecommerce_customers')
        .update({ favorites: currentFavs })
        .eq('id', customerId);
    }
  } catch (favErr) {
    console.warn('Error sincronizando favorites en customer:', favErr);
  }

  notifySocialUpdate('save', { postId, customerId, isSaved });
  return { isSaved };
};

export const getCustomerSavedPosts = async (customerId) => {
  if (!customerId) return [];
  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);

  try {
    // 1. Buscar primero por rawId directo
    const { data: rawData, error: rawErr } = await supabase.from('ecommerce_post_saves').select('*').eq('customer_id', rawId).order('created_at', { ascending: false });
    if (!rawErr && rawData && rawData.length > 0) return rawData;

    // 2. Si no es UUID y no trajo nada por rawId, verificar por uuidId determinista
    if (!isUuid(rawId)) {
      const { data: uuidData, error: uuidErr } = await supabase.from('ecommerce_post_saves').select('*').eq('customer_id', uuidId).order('created_at', { ascending: false });
      if (!uuidErr && uuidData && uuidData.length > 0) return uuidData;
    }

    return rawData || [];
  } catch (err) {
    console.warn('Error fetching customer saved posts:', err);
    return [];
  }
};

/**
 * Consulta las publicaciones a las que el cliente dio "Me Encanta" / Like
 */
export const getCustomerLikedPosts = async (customerId) => {
  if (!customerId) return [];
  const rawId = String(customerId);
  const uuidId = toSocialUuid(customerId);
  const localKey = `${LOCAL_STORAGE_PREFIX}customer_likes_${rawId}`;

  let likedPostIds = [];
  try {
    const rawLocal = localStorage.getItem(localKey);
    if (rawLocal) {
      likedPostIds = JSON.parse(rawLocal);
    }
  } catch (e) { }

  try {
    let dbLikes = [];
    const { data: d1 } = await supabase
      .from('ecommerce_post_likes')
      .select('post_id, workspace_id, created_at')
      .eq('customer_id', rawId)
      .order('created_at', { ascending: false });
    if (d1 && d1.length > 0) dbLikes = d1;

    if (!isUuid(rawId)) {
      const { data: d2 } = await supabase
        .from('ecommerce_post_likes')
        .select('post_id, workspace_id, created_at')
        .eq('customer_id', uuidId)
        .order('created_at', { ascending: false });
      if (d2 && d2.length > 0) {
        dbLikes = [...dbLikes, ...d2];
      }
    }

    const setIds = new Set([...likedPostIds, ...dbLikes.map(l => l.post_id)]);
    const allIds = Array.from(setIds).filter(Boolean);
    if (allIds.length === 0) return [];

    // Buscar detalles en ecommerce_store_news
    const validNewsIds = allIds.filter(id => isUuid(id));
    let newsData = [];
    if (validNewsIds.length > 0) {
      const { data: news } = await supabase
        .from('ecommerce_store_news')
        .select('*')
        .in('id', validNewsIds);
      newsData = news || [];
    }

    return allIds.map(postId => {
      const foundNews = newsData.find(n => String(n.id) === String(postId));
      const foundDb = dbLikes.find(l => String(l.post_id) === String(postId));
      const postImages = resolvePostImages(foundNews);
      const cover = postImages[0] || foundNews?.image_url || foundNews?.image || '';
      return {
        id: postId,
        postId: postId,
        workspaceId: foundNews?.workspace_id || foundDb?.workspace_id,
        title: foundNews?.title || 'Publicación Destacada',
        content: foundNews?.content || '',
        image_url: cover,
        images: postImages,
        media_type: foundNews?.media_type || (cover && /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(cover) ? 'video' : 'image'),
        store_name: foundNews?.store_name || 'Comercio',
        store_slug: foundNews?.store_slug || '',
        likes_count: foundNews?.likes_count || 1,
        created_at: foundDb?.created_at || foundNews?.created_at || new Date().toISOString()
      };
    });
  } catch (err) {
    console.warn('Error fetching customer liked posts:', err);
    return [];
  }
};

/**
 * =========================================================================
 * 5. SISTEMA DE HISTORIAL DE VITRINAS VISITADAS ("LUGARES RECORRIDOS")
 * =========================================================================
 */
export const recordStoreVisit = (storeObj, wsId, customerId = null) => {
  if (!storeObj) return;
  try {
    const rawCustomer = typeof localStorage !== 'undefined' ? localStorage.getItem('ecommerce_current_customer') : null;
    const customer = rawCustomer ? JSON.parse(rawCustomer) : null;
    const custId = customerId || customer?.id || 'guest';
    const key = `axon_visited_stores_${custId}`;
    const raw = localStorage.getItem(key);
    let visits = raw ? JSON.parse(raw) : [];

    const storeSlug = storeObj.store_slug || storeObj.slug || storeObj.storeSlug;
    if (!storeSlug && !wsId) return;

    const baseConf = typeof storeObj.config === 'object' && storeObj.config !== null ? storeObj.config : {};
    const storefrontConf = baseConf.storefront || {};

    const visitEntry = {
      workspaceId: wsId || storeObj.id,
      slug: storeSlug,
      name: storeObj.name || storeObj.business_name || baseConf.business_name || 'Comercio',
      logo: storeObj.logo || storeObj.logoUrl || storefrontConf.logoUrl || baseConf.logoUrl || '',
      banner: storeObj.bannerUrl || storeObj.coverUrl || storefrontConf.heroUrl || baseConf.coverUrl || '',
      category: storeObj.category || storeObj.rubro || baseConf.category || 'Comercio Aliado',
      visitedAt: new Date().toISOString()
    };

    // Quitar si ya existía para colocar la visita al inicio (orden cronológico reciente)
    visits = visits.filter(v =>
      (visitEntry.slug ? v.slug !== visitEntry.slug : true) &&
      (visitEntry.workspaceId ? v.workspaceId !== visitEntry.workspaceId : true)
    );
    visits.unshift(visitEntry);
    if (visits.length > 50) visits = visits.slice(0, 50);

    localStorage.setItem(key, JSON.stringify(visits));
    localStorage.setItem('axon_visited_stores_universal', JSON.stringify(visits));

    notifySocialUpdate('store_visited', { visit: visitEntry, customerId: custId });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('axon_store_visited', { detail: visitEntry }));
    }
  } catch (e) {
    console.warn('Error recording store visit:', e);
  }
};

export const getVisitedStores = (customerId = null) => {
  try {
    const rawCustomer = typeof localStorage !== 'undefined' ? localStorage.getItem('ecommerce_current_customer') : null;
    const customer = rawCustomer ? JSON.parse(rawCustomer) : null;
    const custId = customerId || customer?.id || 'guest';

    const key = `axon_visited_stores_${custId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }

    const universal = localStorage.getItem('axon_visited_stores_universal');
    if (universal) {
      const parsedUniv = JSON.parse(universal);
      if (Array.isArray(parsedUniv)) return parsedUniv;
    }
    return [];
  } catch (e) {
    return [];
  }
};

export const clearVisitedStores = (customerId = null) => {
  try {
    const rawCustomer = typeof localStorage !== 'undefined' ? localStorage.getItem('ecommerce_current_customer') : null;
    const customer = rawCustomer ? JSON.parse(rawCustomer) : null;
    const custId = customerId || customer?.id || 'guest';
    localStorage.removeItem(`axon_visited_stores_${custId}`);
    localStorage.removeItem('axon_visited_stores_universal');
    notifySocialUpdate('store_visited', { cleared: true });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('axon_store_visited', { detail: { cleared: true } }));
    }
    return true;
  } catch (e) {
    return false;
  }
};

export const getStoreRealMetrics = async (workspaceId, storeSlug) => {
  if (!workspaceId) return { followersCount: 0, likesCount: 0, commentsCount: 0, savesCount: 0 };

  try {
    // 1. Conteo real de seguidores
    const { count: followersCount } = await supabase
      .from('ecommerce_store_followers')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId);

    // 2. Conteo real de me gusta (en la vitrina y sus publicaciones)
    let likesCount = 0;
    try {
      const targetSlug = storeSlug || workspaceId;
      const { count } = await supabase
        .from('ecommerce_post_likes')
        .select('*', { count: 'exact', head: true })
        .or(`workspace_id.eq.${workspaceId},post_id.eq.${targetSlug}`);
      likesCount = count || 0;
    } catch (e) {
      const { count: cFallback } = await supabase
        .from('ecommerce_post_likes')
        .select('*', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId);
      likesCount = cFallback || 0;
    }

    // 3. Conteo real de comentarios en el comercio y sus posts
    let commentsCount = 0;
    try {
      const { count } = await supabase
        .from('ecommerce_post_comments')
        .select('*', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId);
      commentsCount = count || 0;
    } catch (e) {
      commentsCount = 0;
    }

    // 4. Conteo real de guardados
    let savesCount = 0;
    try {
      const { count } = await supabase
        .from('ecommerce_post_saves')
        .select('*', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId);
      savesCount = count || 0;
    } catch (e) {
      savesCount = 0;
    }

    return {
      followersCount: followersCount || 0,
      likesCount: likesCount || 0,
      commentsCount: commentsCount || 0,
      savesCount: savesCount || 0
    };
  } catch (err) {
    console.warn('Error fetching store real metrics:', err);
    return { followersCount: 0, likesCount: 0, commentsCount: 0, savesCount: 0 };
  }
};

export const getStoreFollowersList = async (workspaceId) => {
  if (!workspaceId) return [];

  try {
    const { data: followers, error: fErr } = await supabase
      .from('ecommerce_store_followers')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (fErr || !followers || followers.length === 0) return [];

    const customerIds = followers.map(f => f.customer_id).filter(Boolean);
    let customers = [];
    if (customerIds.length > 0) {
      const { data: custData } = await supabase
        .from('ecommerce_customers')
        .select('id, name, email, profile_pic, status');
      customers = custData || [];
    }

    const result = followers.map(f => {
      const found = customers.find(c =>
        String(c.id) === String(f.customer_id) ||
        toSocialUuid(c.id) === String(f.customer_id)
      );

      return {
        id: f.id,
        customerId: f.customer_id,
        name: found?.name || (found?.email ? found.email.split('@')[0] : 'Cliente Axon'),
        email: found?.email || '',
        profilePic: found?.profile_pic || null,
        created_at: f.created_at
      };
    });

    return result;
  } catch (err) {
    console.warn('Error fetching store followers list:', err);
    return [];
  }
};

export const getPostSavesCount = async (postId) => {
  if (!postId) return 0;
  try {
    const { count, error } = await supabase
      .from('ecommerce_post_saves')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', String(postId));
    if (error) throw error;
    return count || 0;
  } catch (err) {
    return 0;
  }
};

export const getPostLikesList = async (postId) => {
  if (!postId) return [];
  try {
    const { data: likes, error } = await supabase
      .from('ecommerce_post_likes')
      .select('*')
      .eq('post_id', String(postId))
      .order('created_at', { ascending: false });

    if (error || !likes || likes.length === 0) return [];

    const customerIds = likes.map(l => l.customer_id).filter(Boolean);
    let customers = [];
    if (customerIds.length > 0) {
      const { data: custData } = await supabase
        .from('ecommerce_customers')
        .select('id, name, email, profile_pic');
      customers = custData || [];
    }

    return likes.map(l => {
      const found = customers.find(c =>
        String(c.id) === String(l.customer_id) ||
        toSocialUuid(c.id) === String(l.customer_id)
      );
      return {
        id: l.id,
        customerId: l.customer_id,
        name: found?.name || (found?.email ? found.email.split('@')[0] : 'Cliente Axon'),
        email: found?.email || '',
        profilePic: found?.profile_pic || null,
        created_at: l.created_at
      };
    });
  } catch (err) {
    console.warn('Error fetching post likes list:', err);
    return [];
  }
};

export const getStoreLikesList = async (workspaceId) => {
  if (!workspaceId) return [];
  try {
    const { data: likes, error } = await supabase
      .from('ecommerce_post_likes')
      .select('*')
      .eq('workspace_id', String(workspaceId))
      .order('created_at', { ascending: false });

    if (error || !likes || likes.length === 0) return [];

    const customerIds = likes.map(l => l.customer_id).filter(Boolean);
    let customers = [];
    if (customerIds.length > 0) {
      const { data: custData } = await supabase
        .from('ecommerce_customers')
        .select('id, name, email, profile_pic');
      customers = custData || [];
    }

    return likes.map(l => {
      const found = customers.find(c =>
        String(c.id) === String(l.customer_id) ||
        toSocialUuid(c.id) === String(l.customer_id)
      );
      return {
        id: l.id,
        customerId: l.customer_id,
        postId: l.post_id,
        name: found?.name || (found?.email ? found.email.split('@')[0] : 'Cliente Axon'),
        email: found?.email || '',
        profilePic: found?.profile_pic || null,
        created_at: l.created_at
      };
    });
  } catch (err) {
    console.warn('Error fetching store likes list:', err);
    return [];
  }
};

// Obtener identificador persistente del espectador para garantizar 1 usuario = 1 vista
const getViewerFingerprint = (viewerId) => {
  if (viewerId && viewerId !== 'guest' && viewerId !== 'anonymous') {
    return String(viewerId);
  }
  if (typeof localStorage !== 'undefined') {
    let guestId = localStorage.getItem('axon_guest_viewer_id');
    if (!guestId) {
      guestId = 'guest_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      localStorage.setItem('axon_guest_viewer_id', guestId);
    }
    return guestId;
  }
  return 'guest_user';
};

/**
 * Conteo y Registro de Visualizaciones REALES de Publicaciones, Videos y Estados
 * Lógica ESTRICTA: 1 Usuario / Dispositivo = 1 Sola Vista Única por anuncio.
 */
export const recordPostView = async (postId, workspaceId, viewerId = 'guest') => {
  if (!postId) return;
  try {
    const finalViewerId = getViewerFingerprint(viewerId);
    const viewKey = `axon_viewed_${finalViewerId}_${postId}`;

    // Si este usuario ya vio este anuncio previamente, NO incrementar vistas (1 usuario = 1 vista)
    if (typeof localStorage !== 'undefined') {
      if (localStorage.getItem(viewKey)) {
        return; // Ya registrado previamente para este usuario
      }
      localStorage.setItem(viewKey, '1');
    }

    // Registrar en caché local acumulativa
    const localViewsKey = `axon_views_${postId}`;
    const currentViews = parseInt((typeof localStorage !== 'undefined' ? localStorage.getItem(localViewsKey) : '0') || '0', 10) + 1;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(localViewsKey, String(currentViews));
    }

    // Notificar actualización de vistas en tiempo real
    notifySocialUpdate('post_viewed', { postId, workspaceId, views: currentViews });

    // Persistir atómicamente en Supabase asegurando que no se dupliquen IDs de visualizadores
    if (workspaceId && isUuid(workspaceId)) {
      try {
        const { data: ws } = await supabase
          .from('workspaces')
          .select('config')
          .eq('id', workspaceId)
          .maybeSingle();

        if (ws) {
          const cfg = ws.config || {};
          const postViewers = cfg.post_viewers || {};
          const viewersList = Array.isArray(postViewers[postId]) ? postViewers[postId] : [];

          if (!viewersList.includes(finalViewerId)) {
            viewersList.push(finalViewerId);
            postViewers[postId] = viewersList;

            const postViews = cfg.post_views || {};
            postViews[postId] = viewersList.length;

            await supabase
              .from('workspaces')
              .update({ config: { ...cfg, post_views: postViews, post_viewers: postViewers } })
              .eq('id', workspaceId);
          }
        }
      } catch (err) {
        // En caso de RLS, la caché local mantiene la reactividad
      }
    }
  } catch (e) {
    console.warn('Error recording view:', e);
  }
};

export const getPostRealViews = async (postId, workspaceId) => {
  if (!postId) return 0;
  let serverViews = 0;
  try {
    if (workspaceId && isUuid(workspaceId)) {
      const { data: ws } = await supabase
        .from('workspaces')
        .select('config')
        .eq('id', workspaceId)
        .maybeSingle();
      if (ws?.config?.post_views?.[postId] !== undefined) {
        serverViews = Number(ws.config.post_views[postId]) || 0;
      }
    }
  } catch (e) { }

  const localViews = typeof localStorage !== 'undefined'
    ? parseInt(localStorage.getItem(`axon_views_${postId}`) || '0', 10)
    : 0;

  return Math.max(serverViews, localViews);
};

export const formatRealViews = (count) => {
  const n = Number(count) || 0;
  if (n === 0) return '0';
  if (n === 1) return '1';
  if (n < 1000) return `${n}`;
  if (n < 1000000) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
};

