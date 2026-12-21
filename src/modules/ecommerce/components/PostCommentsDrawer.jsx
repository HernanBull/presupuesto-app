import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Send, MessageCircle, Loader2, Trash2, CornerDownRight, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import { getPostComments, addPostComment, deletePostComment, unpackCommentData } from '../services/socialService';
import { supabase } from '../../../supabaseClient';

const formatRelativeTime = (timestamp) => {
  if (!timestamp) return 'Hace un momento';
  const now = new Date();
  const date = new Date(timestamp);
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return 'Hace unos segundos';
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `Hace ${diffInMinutes} min`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `Hace ${diffInHours} h`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `Hace ${diffInDays} d`;
  return date.toLocaleDateString();
};

export default function PostCommentsDrawer({
  isOpen,
  onClose,
  postId,
  postTitle,
  workspaceId,
  post,
  currentCustomer,
  currentMerchant,
  onRequireAuth
}) {
  const effectivePostId = postId || post?.id || post?.postId;
  const effectiveWorkspaceId = workspaceId || post?.workspaceId || post?.workspace_id;
  const effectivePostTitle = postTitle || post?.title || post?.postTitle || '';

  const activeWorkspace = typeof window !== 'undefined' 
    ? (localStorage.getItem('activeWorkspace') || localStorage.getItem('workspace_id') || localStorage.getItem('currentWorkspaceId')) 
    : null;
  const isMerchantAuth = Boolean(
    (currentMerchant && currentMerchant.id) ||
    (activeWorkspace && 
      activeWorkspace !== 'default_workspace' && 
      activeWorkspace !== 'null' && 
      activeWorkspace !== 'undefined' && 
      activeWorkspace.trim() !== '')
  );
  const isMerchantSession = isMerchantAuth;
  const isMerchantOwner = Boolean(isMerchantSession && effectiveWorkspaceId && String(activeWorkspace) === String(effectiveWorkspaceId));
  const isCustomerAuth = Boolean(
    currentCustomer &&
    (currentCustomer.id || currentCustomer.uid) &&
    !String(currentCustomer.id || currentCustomer.uid).startsWith('guest_')
  );
  const isUserAuthenticated = isCustomerAuth || isMerchantAuth;

  // Datos de la tienda si el usuario conectado es comerciante
  const [merchantStoreData, setMerchantStoreData] = useState(() => {
    if (currentMerchant) {
      return {
        id: currentMerchant.id || activeWorkspace,
        name: currentMerchant.name || 'Tienda Oficial',
        logo: currentMerchant.logo || ''
      };
    }
    if (activeWorkspace) {
      try {
        const cached = localStorage.getItem('ecommerce_marketplace_stores');
        if (cached) {
          const stores = JSON.parse(cached);
          const found = stores.find(s => String(s.id) === String(activeWorkspace));
          if (found) {
            return {
              id: activeWorkspace,
              name: found.name || 'Tienda Oficial',
              logo: found.config?.logoUrl || found.config?.storefront?.logoUrl || ''
            };
          }
        }
      } catch {}
      return {
        id: activeWorkspace,
        name: localStorage.getItem('storeName') || 'Tienda Oficial',
        logo: ''
      };
    }
    return null;
  });

  useEffect(() => {
    if (isMerchantSession && (!merchantStoreData || !merchantStoreData.logo)) {
      const wsId = currentMerchant?.id || activeWorkspace;
      if (wsId) {
        supabase.from('workspaces').select('name, config').eq('id', wsId).maybeSingle().then(({ data }) => {
          if (data) {
            setMerchantStoreData({
              id: wsId,
              name: data.name,
              logo: data.config?.logoUrl || data.config?.storefront?.logoUrl || ''
            });
          }
        });
      }
    }
  }, [isMerchantSession, activeWorkspace, currentMerchant]);

  const currentUserKey = useMemo(() => {
    if (isCustomerAuth) return `cust_${currentCustomer.id || currentCustomer.uid}`;
    if (isMerchantAuth) return `merch_${activeWorkspace || currentMerchant?.id}`;
    return null;
  }, [isCustomerAuth, currentCustomer, isMerchantAuth, activeWorkspace, currentMerchant]);

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const commentsEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen && (effectivePostId || effectiveWorkspaceId)) {
      loadComments();
    }
  }, [isOpen, effectivePostId, effectiveWorkspaceId]);

  // Escuchar actualizaciones de comentarios y respuestas en tiempo real automático
  useEffect(() => {
    const handleSocialUpdate = (e) => {
      const detail = e.detail;
      if (detail?.eventType === 'comment_added' && String(detail.postId) === String(effectivePostId)) {
        if (detail.comment) {
          setComments(prev => {
            if (prev.some(c => String(c.id) === String(detail.comment.id))) return prev;
            const next = [...prev, detail.comment];
            try {
              localStorage.setItem(`axon_cached_comments_${effectivePostId}`, JSON.stringify(next));
            } catch {}
            return next;
          });
        }
      } else if (detail?.eventType === 'comment_deleted' && detail.commentId) {
        setComments(prev => {
          const next = prev.filter(c => String(c.id) !== String(detail.commentId) && String(c.parent_id) !== String(detail.commentId));
          try {
            localStorage.setItem(`axon_cached_comments_${effectivePostId}`, JSON.stringify(next));
          } catch {}
          return next;
        });
      }
    };

    window.addEventListener('axon_social_updated', handleSocialUpdate);

    let channel = null;
    if (isOpen && effectivePostId) {
      const postFilter = effectivePostId !== 'all' ? `post_id=eq.${effectivePostId}` : undefined;
      channel = supabase
        .channel(`social_comments_${effectivePostId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'ecommerce_post_comments',
            ...(postFilter ? { filter: postFilter } : {})
          },
          (payload) => {
            if (payload.eventType === 'INSERT' && payload.new) {
              const unpacked = unpackCommentData(payload.new);
              setComments(prev => {
                if (prev.some(c => String(c.id) === String(unpacked.id))) return prev;
                const next = [...prev, unpacked];
                try {
                  localStorage.setItem(`axon_cached_comments_${effectivePostId}`, JSON.stringify(next));
                } catch {}
                return next;
              });
              setTimeout(() => commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
            } else if (payload.eventType === 'DELETE') {
              const deletedId = payload.old?.id;
              if (deletedId) {
                setComments(prev => prev.filter(c => String(c.id) !== String(deletedId) && String(c.parent_id) !== String(deletedId)));
              } else {
                loadComments({ silent: true });
              }
            }
          }
        )
        .on('broadcast', { event: 'comment_added' }, ({ payload }) => {
          if (payload?.comment && String(payload.postId) === String(effectivePostId)) {
            setComments(prev => {
              if (prev.some(c => String(c.id) === String(payload.comment.id))) return prev;
              const next = [...prev, payload.comment];
              try {
                localStorage.setItem(`axon_cached_comments_${effectivePostId}`, JSON.stringify(next));
              } catch {}
              return next;
            });
            setTimeout(() => commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
          }
        })
        .on('broadcast', { event: 'comment_deleted' }, ({ payload }) => {
          if (payload?.commentId) {
            setComments(prev => prev.filter(c => String(c.id) !== String(payload.commentId) && String(c.parent_id) !== String(payload.commentId)));
          }
        })
        .subscribe();
    }

    const pollTimer = (isOpen && effectivePostId)
      ? setInterval(() => { loadComments({ silent: true }); }, 4000)
      : null;

    return () => {
      window.removeEventListener('axon_social_updated', handleSocialUpdate);
      if (pollTimer) clearInterval(pollTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [isOpen, effectivePostId]);

  const loadComments = async ({ silent = false } = {}) => {
    const cacheKey = `axon_cached_comments_${effectivePostId || effectiveWorkspaceId}`;
    let hasCached = false;
    if (!silent) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            setComments(parsed);
            hasCached = true;
          }
        }
      } catch {}
      if (!hasCached) setLoading(true);
    }
    try {
      const data = await getPostComments(effectivePostId, effectiveWorkspaceId);
      const list = Array.isArray(data) ? data : [];
      setComments(list);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(list));
      } catch {}
    } catch (err) {
      console.error('Error cargando comentarios:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSendComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    if (!isUserAuthenticated || !currentUserKey) {
      toast.error('Debes registrarte o iniciar sesión para comentar', { icon: '🔒' });
      if (onRequireAuth) onRequireAuth();
      return;
    }

    const targetPostId = effectivePostId || (effectiveWorkspaceId ? `store_${effectiveWorkspaceId}` : null);
    if (!targetPostId) return;

    setIsSubmitting(true);
    try {
      const isMerchantPosting = !currentCustomer && isMerchantSession;
      const authorName = currentCustomer
        ? (currentCustomer.name || currentCustomer.email?.split('@')[0] || 'Cliente')
        : (merchantStoreData?.name || 'Tienda Oficial');

      const authorAvatar = currentCustomer
        ? (currentCustomer.profile_pic || currentCustomer.profilePic || '')
        : (merchantStoreData?.logo || '');

      const authorId = currentCustomer
        ? currentCustomer.id
        : `merch_${activeWorkspace || currentMerchant?.id || 'store'}`;

      const saved = await addPostComment({
        postId: targetPostId,
        workspaceId: effectiveWorkspaceId,
        customerId: authorId,
        customerName: authorName,
        customerAvatar: authorAvatar,
        content: newComment.trim(),
        parentId: replyingTo?.id || null,
        replyToName: replyingTo?.customer_name || null,
        isMerchant: isMerchantPosting
      });

      // Deduplicar estrictamente por id para prevenir comentarios duplicados
      setComments(prev => {
        if (!saved || !saved.id) return prev;
        if (prev.some(c => String(c.id) === String(saved.id))) return prev;
        return [...prev, saved];
      });
      setNewComment('');
      setReplyingTo(null);
      setTimeout(() => {
        commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } catch (err) {
      console.error('Error publicando comentario:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!window.confirm('¿Deseas eliminar este comentario?')) return;
    setDeletingId(commentId);
    try {
      await deletePostComment(commentId, effectivePostId, effectiveWorkspaceId);
      setComments(prev => prev.filter(c => c.id !== commentId && c.parent_id !== commentId));
    } catch (err) {
      console.error('Error eliminando comentario:', err);
    } finally {
      setDeletingId(null);
    }
  };

  // Separar comentarios principales de sus respuestas
  const { rootComments, repliesMap } = useMemo(() => {
    const roots = [];
    const replies = {};
    comments.forEach(c => {
      if (c.parent_id) {
        if (!replies[c.parent_id]) replies[c.parent_id] = [];
        replies[c.parent_id].push(c);
      } else {
        roots.push(c);
      }
    });
    return { rootComments: roots, repliesMap: replies };
  }, [comments]);

  if (!isOpen) return null;

  const canDeleteComment = (c) => {
    if (isMerchantOwner) return true;
    if (currentCustomer && String(c.customer_id) === String(currentCustomer.id)) return true;
    if (isMerchantSession && activeWorkspace && (
      String(c.customer_id) === String(activeWorkspace) ||
      String(c.customer_id) === `merch_${activeWorkspace}`
    )) return true;
    return false;
  };

  const renderSingleComment = (c, isReply = false) => {
    const isCommentMerchant = c.is_merchant || String(c.customer_id).startsWith('merch_') || (effectiveWorkspaceId && String(c.customer_id) === String(effectiveWorkspaceId));

    return (
      <div key={c.id} className={`flex gap-2.5 items-start group relative ${isReply ? 'ml-8 mt-2' : ''}`}>
        {/* Avatar */}
        {c.customer_avatar ? (
          <img 
            src={c.customer_avatar} 
            alt={c.customer_name} 
            className={`w-8 h-8 rounded-full object-cover shrink-0 ${
              isCommentMerchant ? 'border-2 border-amber-400 ring-1 ring-amber-400/40' : 'border border-slate-200 dark:border-white/10'
            }`} 
          />
        ) : (
          <div className={`w-8 h-8 rounded-full text-white font-black text-xs flex items-center justify-center shrink-0 shadow-2xs ${
            isCommentMerchant ? 'bg-gradient-to-tr from-amber-500 to-orange-500 ring-1 ring-amber-400' : 'bg-gradient-to-tr from-slate-600 to-zinc-700'
          }`}>
            {isCommentMerchant ? <Store size={14} /> : (c.customer_name || 'U').charAt(0).toUpperCase()}
          </div>
        )}

        {/* Cuerpo del comentario */}
        <div className="flex-1 min-w-0">
          <div className="bg-slate-100/90 dark:bg-zinc-900/80 px-3.5 py-2.5 rounded-2xl rounded-tl-xs border border-slate-200/50 dark:border-white/5 relative">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-xs text-slate-900 dark:text-white">
                  {c.customer_name}
                </span>

                {/* Badge Oficial para Comercios */}
                {isCommentMerchant && (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-0.5 shadow-2xs">
                    <span>🏬 Tienda Oficial</span>
                  </span>
                )}

                {c.reply_to_name && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-0.5">
                    <CornerDownRight size={10} /> @{c.reply_to_name}
                  </span>
                )}
              </div>
              <span className="text-[9px] text-slate-400 dark:text-zinc-500 font-medium shrink-0">
                {formatRelativeTime(c.created_at)}
              </span>
            </div>

            <p className="text-xs text-slate-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line break-words">
              {c.content}
            </p>
          </div>

          {/* Fila de Acciones: Responder y Eliminar */}
          <div className="flex items-center gap-3 mt-1.5 ml-2 text-[11px] font-bold text-slate-500 dark:text-zinc-400 relative">

            {/* Botón Responder */}
            <button
              type="button"
              onClick={() => {
                if (!isUserAuthenticated || !currentUserKey) {
                  toast.error('Debes iniciar sesión para responder a los comentarios', { icon: '🔒' });
                  if (onRequireAuth) onRequireAuth();
                  return;
                }
                // Si el comentario ya es una respuesta, enlazamos al comentario raíz para mantener el hilo ordenado
                const targetParentId = c.parent_id || c.id;
                setReplyingTo({
                  id: targetParentId,
                  customer_name: c.customer_name
                });
                setTimeout(() => {
                  inputRef.current?.focus();
                  inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 60);
              }}
              className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1 transition-colors cursor-pointer font-medium"
            >
              Responder
            </button>

            {/* Botón Eliminar si corresponde */}
            {canDeleteComment(c) && (
              <button
                type="button"
                onClick={() => handleDeleteComment(c.id)}
                disabled={deletingId === c.id}
                className="hover:text-rose-600 text-slate-400 dark:text-zinc-500 flex items-center gap-0.5 transition-colors cursor-pointer"
                title="Eliminar este comentario"
              >
                <Trash2 size={11} />
                <span>Borrar</span>
              </button>
            )}
          </div>

          {/* Respuestas anidadas */}
          {repliesMap[c.id] && repliesMap[c.id].map(reply => renderSingleComment(reply, true))}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center font-sans">
      {/* Backdrop */}
      <div 
        onClick={onClose} 
        className="absolute inset-0 bg-black/60 transition-opacity backdrop-blur-2xs" 
      />

      {/* Drawer Container */}
      <div 
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white dark:bg-zinc-950 w-full sm:max-w-lg h-[82vh] sm:h-[650px] max-h-[92vh] rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden z-10 border border-slate-200/80 dark:border-white/10"
      >
        {/* Mobile Drag Pill */}
        <div className="w-full flex justify-center pt-3 pb-1 sm:hidden">
          <div className="w-12 h-1.5 bg-slate-200 dark:bg-zinc-800 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <MessageCircle size={18} className="text-amber-500" />
            <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Comentarios</h3>
            <span className="text-xs bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 font-bold px-2 py-0.5 rounded-full">
              {comments.length}
            </span>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white bg-slate-50 hover:bg-slate-100 dark:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-48 gap-2 text-slate-400">
              <Loader2 className="animate-spin text-amber-500" size={24} />
              <span className="text-xs">Cargando comentarios...</span>
            </div>
          ) : rootComments.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center px-4">
              <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-500 flex items-center justify-center">
                <MessageCircle size={24} />
              </div>
              <p className="font-bold text-slate-800 dark:text-white text-sm">Aún no hay comentarios</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs">
                Sé el primero en compartir tu opinión o interactuar con este comercio.
              </p>
            </div>
          ) : (
            rootComments.map(c => renderSingleComment(c, false))
          )}
          <div ref={commentsEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 bg-white dark:bg-zinc-950 border-t border-slate-100 dark:border-white/10 shrink-0">
          {/* Banner si está respondiendo a alguien */}
          {replyingTo && (
            <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 border border-amber-500/40 rounded-xl mb-2 text-xs shadow-xs animate-in fade-in duration-150">
              <span className="text-amber-800 dark:text-amber-300 font-bold flex items-center gap-1.5 truncate">
                <CornerDownRight size={14} className="text-amber-500 shrink-0" />
                <span>Respondiendo a: <strong className="text-amber-600 dark:text-amber-400">@{replyingTo.customer_name}</strong></span>
              </span>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-amber-700 dark:text-amber-400 hover:text-rose-500 p-1 font-bold cursor-pointer rounded-lg hover:bg-amber-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
                title="Cancelar respuesta"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Si está comentando como Comercio Oficial */}
          {!currentCustomer && isMerchantSession && (
            <div className="flex items-center gap-1.5 mb-1.5 px-2 text-[10px] text-amber-600 dark:text-amber-400 font-bold">
              <Store size={12} />
              <span>Publicando como Tienda Oficial: <strong>@{merchantStoreData?.name || 'Mi Tienda'}</strong></span>
            </div>
          )}

          {(currentCustomer || isMerchantSession) ? (
            <form onSubmit={handleSendComment} className="flex items-center gap-2">
              {currentCustomer?.profile_pic ? (
                <img 
                  src={currentCustomer.profile_pic} 
                  alt="Avatar" 
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200" 
                />
              ) : merchantStoreData?.logo ? (
                <img 
                  src={merchantStoreData.logo} 
                  alt="Logo Tienda" 
                  className="w-8 h-8 rounded-full object-cover shrink-0 border-2 border-amber-400" 
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                  {currentCustomer ? (
                    ((currentCustomer.name || currentCustomer.email || 'U')).charAt(0).toUpperCase()
                  ) : (
                    <Store size={14} />
                  )}
                </div>
              )}
              <input
                ref={inputRef}
                type="text"
                placeholder={
                  replyingTo 
                    ? `Responde a @${replyingTo.customer_name}...` 
                    : isMerchantSession && !currentCustomer
                      ? `Comentar como @${merchantStoreData?.name || 'Tienda'}...`
                      : "Escribe un comentario..."
                }
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className={`flex-1 bg-slate-100 dark:bg-zinc-900 border rounded-full px-4 py-2 text-xs text-slate-900 dark:text-white focus:outline-none transition-all ${
                  replyingTo 
                    ? 'border-amber-500 ring-2 ring-amber-500/25 bg-amber-50/30 dark:bg-amber-950/20' 
                    : 'border-slate-200 dark:border-white/10 focus:border-amber-500'
                }`}
              />
              <button
                type="submit"
                disabled={!newComment.trim() || isSubmitting}
                className="w-8 h-8 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 text-white disabled:opacity-40 flex items-center justify-center transition-colors shadow-xs shrink-0 cursor-pointer"
              >
                {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-white/10">
              <span className="text-xs text-slate-500 dark:text-zinc-400">Inicia sesión para comentar</span>
              <button
                type="button"
                onClick={() => { onClose(); if (onRequireAuth) onRequireAuth(); }}
                className="px-3 py-1 bg-amber-500 text-slate-950 font-bold text-xs rounded-lg hover:bg-amber-600 transition-colors cursor-pointer"
              >
                Ingresar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
