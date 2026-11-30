import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../../supabaseClient';
import { 
  Plus, Edit2, Trash2, Eye, EyeOff, Search, Loader2, Image as ImageIcon, 
  X, Heart, MessageSquare, Bookmark, Users, Sparkles, Share2, 
  ExternalLink, Check, ShoppingBag, ArrowUpRight, Flame, Megaphone, Star, Tag, Send,
  Video, Camera, Volume2, VolumeX, Play, Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import { 
  getPostLikeState, 
  getPostComments, 
  getPostSaveState, 
  getStoreFollowState,
  addPostComment,
  getStoreRealMetrics,
  getPostSavesCount,
  getPostLikesList,
  getStoreLikesList,
  resolvePostImages
} from '../services/socialService';
import PostCommentsDrawer from '../components/PostCommentsDrawer';
import ResponsiveModal from '../components/ResponsiveModal';

const resolveImageUrl = (url) => {
  if (!url) return '';
  if (typeof url !== 'string') return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) return url;
  if (url.startsWith('/')) return `https://axonmarket-api.onrender.com${url}`;
  return `https://axonmarket-api.onrender.com/${url}`;
};

const POST_BADGES = [
  { id: 'oferta', label: '🔥 Oferta Exclusiva', color: 'bg-red-500/10 text-red-600 border-red-500/20' },
  { id: 'nuevo', label: '✨ Nuevo Ingreso', color: 'bg-amber-500/10 text-amber-600 border-amber-500/20' },
  { id: 'aviso', label: '📢 Comunicado', color: 'bg-blue-500/10 text-blue-600 border-blue-500/20' },
  { id: 'destacado', label: '⭐ Recomendado', color: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' },
];

const SUGGESTED_HASHTAGS = [
  '#Oferta', '#NuevoIngreso', '#Promocion', '#Calidad', '#FinDeSemana', '#AxonMarket'
];

export default function MerchantSocialFeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilterTab, setActiveFilterTab] = useState('all'); // 'all' | 'posts' | 'statuses'
  const [customHashtags, setCustomHashtags] = useState(() => {
    try {
      const wsId = currentWorkspaceId || localStorage.getItem('activeWorkspace') || 'default';
      const saved = localStorage.getItem(`merchant_custom_hashtags_${wsId}`);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [isAddingHashtag, setIsAddingHashtag] = useState(false);
  const [newHashtagInput, setNewHashtagInput] = useState('');

  const handleCreateCustomHashtag = (e) => {
    e?.preventDefault();
    if (!newHashtagInput || !newHashtagInput.trim()) {
      setIsAddingHashtag(false);
      return;
    }
    let tag = newHashtagInput.trim().replace(/\s+/g, '');
    if (!tag.startsWith('#')) {
      tag = `#${tag}`;
    }
    if (tag.length < 2) return;

    if (!customHashtags.includes(tag) && !SUGGESTED_HASHTAGS.includes(tag)) {
      const updated = [...customHashtags, tag];
      setCustomHashtags(updated);
      try {
        const wsId = currentWorkspaceId || localStorage.getItem('activeWorkspace') || 'default';
        localStorage.setItem(`merchant_custom_hashtags_${wsId}`, JSON.stringify(updated));
      } catch (err) {}
      addHashtag(tag);
      toast.success(`Hashtag ${tag} creado y agregado`);
    } else {
      addHashtag(tag);
    }
    setNewHashtagInput('');
    setIsAddingHashtag(false);
  };

  const handleDeleteCustomHashtag = (tagToDelete, e) => {
    e?.stopPropagation();
    const updated = customHashtags.filter(t => t !== tagToDelete);
    setCustomHashtags(updated);
    try {
      const wsId = currentWorkspaceId || localStorage.getItem('activeWorkspace') || 'default';
      localStorage.setItem(`merchant_custom_hashtags_${wsId}`, JSON.stringify(updated));
    } catch (err) {}
    toast.success(`Hashtag ${tagToDelete} eliminado`);
  };
  const [storeData, setStoreData] = useState(null);
  const [storeProducts, setStoreProducts] = useState([]);
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);

  // Stats
  const [followerCount, setFollowerCount] = useState(0);
  const [storeTotalLikes, setStoreTotalLikes] = useState(0);
  const [storeTotalComments, setStoreTotalComments] = useState(0);
  const [postInteractions, setPostInteractions] = useState({});

  // Likes Details Modal
  const [likesModal, setLikesModal] = useState({ isOpen: false, title: '', likes: [], loading: false });

  // Active Comments Drawer
  const [activeCommentsPost, setActiveCommentsPost] = useState(null);

  // Modal / Creator State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef(null);
  const videoFileInputRef = useRef(null);
  const videoRecordInputRef = useRef(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [previewPhotoIndex, setPreviewPhotoIndex] = useState(0);

  const [formData, setFormData] = useState({
    id: null,
    title: '',
    content: '',
    image_url: '',
    images: [],
    media_type: 'image',
    status: 'Publicado',
    badge: '🔥 Oferta Exclusiva',
    post_type: 'post', // 'post' o 'status'
    is_permanent: false,
    fit_mode: 'contain' // 'contain' (fondo blur TikTok) o 'cover' (pantalla vertical completa)
  });

  const workspaceId = localStorage.getItem('activeWorkspace');
  const storeSlug = localStorage.getItem('storeSlug');

  // Cargar datos de la tienda y productos
  const fetchStoreInfo = async () => {
    if (!workspaceId) return;
    try {
      const { data, error } = await supabase
        .from('workspaces')
        .select('*')
        .eq('id', workspaceId)
        .single();
      if (!error && data) {
        setStoreData(data);
      }

      // Cargar productos para selección rápida de fotos
      const { data: prods } = await supabase
        .from('ecommerce_products')
        .select('id, name, price, images, image_url')
        .eq('workspace_id', workspaceId)
        .limit(20);
      if (prods) setStoreProducts(prods);

      // Cargar métricas reales de la tienda (seguidores, me gusta y comentarios)
      const metrics = await getStoreRealMetrics(workspaceId, storeSlug);
      setFollowerCount(metrics.followersCount || 0);
      setStoreTotalLikes(metrics.likesCount || 0);
      setStoreTotalComments(metrics.commentsCount || 0);
    } catch (e) {
      console.error('Error fetching store info:', e);
    }
  };

  // Cargar publicaciones
  const fetchNews = async () => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('ecommerce_store_news')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Error fetching news from DB, loading fallback:', error);
      }
      
      const loadedNews = data || [];

      // Auto-limpieza y depuración estricta de estados efímeros mayores a 24 horas
      const now = Date.now();
      const expiredStatuses = loadedNews.filter(n => {
        const isPermanent = n.is_permanent === true || (typeof n.title === 'string' && (n.title.startsWith('[ESTADO_PERMANENTE]') || n.title.startsWith('[ESTADO_FIJO]')));
        if (isPermanent) return false;
        const isStatus = n.post_type === 'status' || (typeof n.title === 'string' && n.title.startsWith('[ESTADO]'));
        if (!isStatus) return false;
        const createdAt = new Date(n.created_at || now).getTime();
        return (now - createdAt) > (24 * 60 * 60 * 1000);
      });

      if (expiredStatuses.length > 0) {
        const expiredIds = expiredStatuses.map(s => s.id).filter(Boolean);
        // Borrar archivos multimedia de Supabase Storage
        expiredStatuses.forEach(item => {
          const mediaUrls = [];
          if (item.image_url) {
            try {
              const parsed = JSON.parse(item.image_url);
              if (Array.isArray(parsed)) mediaUrls.push(...parsed);
              else mediaUrls.push(item.image_url);
            } catch (e) {
              mediaUrls.push(item.image_url);
            }
          }
          if (item.video_url) mediaUrls.push(item.video_url);

          mediaUrls.forEach(url => {
            if (typeof url === 'string' && url.includes('/storage/v1/object/public/')) {
              const parts = url.split('/object/public/');
              if (parts[1]) {
                const subParts = parts[1].split('/');
                const bucket = subParts[0];
                const filePath = subParts.slice(1).join('/');
                if (bucket && filePath) {
                  supabase.storage.from(bucket).remove([filePath]).catch(() => {});
                }
              }
            }
          });
        });

        // Borrar registros caducados de la base de datos
        supabase.from('ecommerce_store_news').delete().in('id', expiredIds).catch(() => {});
      }

      const activeNews = loadedNews.filter(n => !expiredStatuses.some(exp => exp.id === n.id));
      setNews(activeNews);

      // Cargar interacciones individuales de cada post
      const interactions = {};
      for (const item of loadedNews) {
        const likeState = await getPostLikeState(item.id);
        const comments = await getPostComments(item.id);
        const savesCount = await getPostSavesCount(item.id);
        interactions[item.id] = {
          likes: likeState.likesCount || likeState.count || 0,
          commentsCount: comments.length,
          savedCount: savesCount
        };
      }
      setPostInteractions(interactions);
    } catch (error) {
      console.error('Error in fetchNews:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStoreInfo();
    fetchNews();

    const handleSocialUpdate = () => {
      fetchNews();
      fetchStoreInfo();
    };
    window.addEventListener('axon_social_updated', handleSocialUpdate);
    return () => window.removeEventListener('axon_social_updated', handleSocialUpdate);
  }, [workspaceId]);

  // Centrado y Recorte Automático 9:16 Inteligente (Sin fricción ni arrastre manual)
  const processAndCenterImage916 = async (source, silent = false) => {
    if (!source) return null;
    let toastId = null;
    if (!silent) {
      setUploadingImage(true);
      toastId = toast.loading('Centrando y optimizando foto a formato 9:16...');
    }
    try {
      // 1. Obtener DataURL si es un objeto File o Blob
      let src = source;
      if (source instanceof File || source instanceof Blob) {
        src = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(source);
        });
      }

      // 2. Cargar objeto Image nativo
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
      });

      // 3. Crear canvas 1080 x 1920 (proporción 9:16 estándar vertical)
      const targetWidth = 1080;
      const targetHeight = 1920;
      const targetAspect = targetWidth / targetHeight; // 9/16 = 0.5625
      const imgAspect = img.width / img.height;

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // 4. Calcular recorte centrado perfecto automáticamente
      let sWidth, sHeight, sx, sy;
      if (imgAspect > targetAspect) {
        sHeight = img.height;
        sWidth = img.height * targetAspect;
        sx = (img.width - sWidth) / 2;
        sy = 0;
      } else {
        sWidth = img.width;
        sHeight = img.width / targetAspect;
        sx = 0;
        sy = (img.height - sHeight) / 2;
      }

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);

      // 5. Convertir a Blob y subir a Supabase Storage con File nativo a la raíz del bucket
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      const uniqueName = `${Date.now()}_social_${Math.random().toString(36).substring(2, 8)}.jpg`;
      const fileToUpload = new File([blob], uniqueName, { type: 'image/jpeg' });

      const { error: uploadError } = await supabase.storage
        .from('ecommerce')
        .upload(uniqueName, fileToUpload, { upsert: true, contentType: 'image/jpeg' });

      if (uploadError) {
        console.error('Error al subir imagen a Supabase Storage:', uploadError);
        if (!silent) toast.error(`Error al almacenar imagen: ${uploadError.message || 'Error en servidor'}`, { id: toastId });
        return null;
      }

      const { data } = supabase.storage.from('ecommerce').getPublicUrl(uniqueName);
      if (data?.publicUrl) {
        if (!silent) {
          setFormData(prev => {
            const list = [...(prev.images || []), data.publicUrl];
            return {
              ...prev,
              images: list,
              image_url: list.length > 1 ? JSON.stringify(list) : list[0],
              media_type: 'image'
            };
          });
          toast.success('¡Foto agregada y centrada a 9:16!', { id: toastId });
        }
        return data.publicUrl;
      } else {
        throw new Error('No se pudo generar la URL de la imagen');
      }
    } catch (err) {
      console.warn('Error en auto-centrado:', err);
      if (!silent) toast.error('No se pudo procesar la imagen seleccionada', { id: toastId });
      return null;
    } finally {
      if (!silent) {
        setUploadingImage(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  // Manejar selección de múltiples fotos del comerciante (hasta 10 fotos)
  const handleImageFileSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const currentCount = (formData.images || []).length;
    if (currentCount + files.length > 10) {
      toast.error(`Puedes subir un máximo de 10 fotos por publicación (tienes ${currentCount})`);
      return;
    }

    setUploadingImage(true);
    const toastId = toast.loading(`Procesando ${files.length} foto${files.length > 1 ? 's' : ''} a formato 9:16...`);
    try {
      const uploadedUrls = [];
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`"${file.name}" supera los 25 MB y fue omitida`);
          continue;
        }
        const url = await processAndCenterImage916(file, true);
        if (url) uploadedUrls.push(url);
      }

      if (uploadedUrls.length > 0) {
        setFormData(prev => {
          const updated = [...(prev.images || []), ...uploadedUrls];
          return {
            ...prev,
            images: updated,
            image_url: updated.length > 1 ? JSON.stringify(updated) : (updated[0] || ''),
            media_type: 'image'
          };
        });
        toast.success(`¡${uploadedUrls.length} foto${uploadedUrls.length > 1 ? 's agregadas' : ' agregada'} exitosamente!`, { id: toastId });
      } else {
        toast.error('No se pudieron procesar las fotos seleccionadas', { id: toastId });
      }
    } catch (err) {
      console.error(err);
      toast.error('Error al procesar las imágenes', { id: toastId });
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = (indexToRemove) => {
    setFormData(prev => {
      const updated = (prev.images || []).filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        images: updated,
        image_url: updated.length > 1 ? JSON.stringify(updated) : (updated[0] || '')
      };
    });
    setPreviewPhotoIndex(prev => Math.max(0, Math.min(prev, (formData.images?.length || 1) - 2)));
  };

  const handleSetCoverPhoto = (indexToCover) => {
    setFormData(prev => {
      const list = [...(prev.images || [])];
      const [item] = list.splice(indexToCover, 1);
      list.unshift(item);
      return {
        ...prev,
        images: list,
        image_url: list.length > 1 ? JSON.stringify(list) : (list[0] || '')
      };
    });
    setPreviewPhotoIndex(0);
    toast.success('Foto establecida como Portada');
  };

  // Manejar subida y grabación de Video
  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error('El video no debe superar los 50 MB');
      return;
    }
    setUploadingVideo(true);
    const toastId = toast.loading('Subiendo video a Axon Market...');
    try {
      const ext = file.name.split('.').pop() || 'mp4';
      const uniqueName = `${Date.now()}_video_${Math.random().toString(36).substring(2, 8)}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('ecommerce')
        .upload(uniqueName, file, { upsert: true, contentType: file.type || 'video/mp4' });

      if (uploadError) {
        console.error('Error al subir video a Supabase Storage:', uploadError);
        toast.error(`Error al subir video: ${uploadError.message || 'Error de almacenamiento'}`, { id: toastId });
        return;
      }

      const { data } = supabase.storage.from('ecommerce').getPublicUrl(uniqueName);
      if (data?.publicUrl) {
        setFormData(prev => ({ ...prev, image_url: data.publicUrl, media_type: 'video' }));
        toast.success('¡Video subido exitosamente!', { id: toastId });
      }
    } catch (err) {
      console.error(err);
      toast.error('Error al procesar el video', { id: toastId });
    } finally {
      setUploadingVideo(false);
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
      if (videoRecordInputRef.current) videoRecordInputRef.current.value = '';
    }
  };

  // Manejar subida directa fallback
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      toast.error('La imagen no debe superar los 8 MB');
      return;
    }

    setUploadingImage(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const fileName = `social_posts/${workspaceId}/${Date.now()}_post.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('ecommerce')
        .upload(fileName, file, { upsert: true });

      if (uploadError) {
        // Fallback FileReader base64
        const reader = new FileReader();
        reader.onload = (event) => {
          setFormData(prev => ({ ...prev, image_url: event.target.result }));
          toast.success('Imagen cargada localmente');
        };
        reader.readAsDataURL(file);
      } else {
        const { data } = supabase.storage.from('ecommerce').getPublicUrl(fileName);
        if (data?.publicUrl) {
          setFormData(prev => ({ ...prev, image_url: data.publicUrl }));
          toast.success('Imagen subida con éxito');
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Error al subir la imagen');
    } finally {
      setUploadingImage(false);
    }
  };

  // Auto-apertura si se accede desde "Nuevo estado" en la Vitrina
  useEffect(() => {
    const shouldCreate = searchParams.get('create') === 'true';
    const reqType = searchParams.get('type') || 'post';
    const reqPermanent = searchParams.get('permanent') === 'true';
    if (shouldCreate) {
      handleOpenModal(null, reqType, reqPermanent);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  const handleOpenModal = (newsItem = null, defaultType = 'post', defaultPermanent = false) => {
    setPreviewPhotoIndex(0);
    if (newsItem) {
      const isVid = newsItem.media_type === 'video' || (newsItem.image_url && /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(newsItem.image_url));
      const isPermanent = newsItem.is_permanent === true || (typeof newsItem.title === 'string' && (newsItem.title.startsWith('[ESTADO_PERMANENTE]') || newsItem.title.startsWith('[ESTADO_FIJO]')));
      const isStatus = newsItem.post_type === 'status' || (newsItem.title && newsItem.title.startsWith('[ESTADO'));
      const cleanTitle = (newsItem.title || '')
        .replace(/^\[ESTADO_PERMANENTE\]\s*/i, '')
        .replace(/^\[ESTADO_FIJO\]\s*/i, '')
        .replace(/^\[ESTADO\]\s*/i, '')
        .trim();
      const existingImages = resolvePostImages(newsItem);

      setFormData({
        id: newsItem.id,
        title: cleanTitle,
        content: newsItem.content || '',
        image_url: newsItem.image_url || '',
        images: existingImages,
        media_type: isVid ? 'video' : 'image',
        status: newsItem.status || 'Publicado',
        badge: newsItem.badge || '🔥 Oferta Exclusiva',
        post_type: isStatus ? 'status' : 'post',
        is_permanent: isPermanent
      });
    } else {
      setFormData({
        id: null,
        title: '',
        content: '',
        image_url: '',
        images: [],
        media_type: 'image',
        status: 'Publicado',
        badge: '🔥 Oferta Exclusiva',
        post_type: defaultType,
        is_permanent: defaultPermanent
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.content.trim()) {
      toast.error('El título y contenido son obligatorios');
      return;
    }
    if (!workspaceId) {
      toast.error('No se detectó la tienda activa. Por favor recarga la página.');
      return;
    }

    setIsSubmitting(true);
    try {
      const isVideo = Boolean(formData.media_type === 'video' || (formData.image_url && /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(formData.image_url)));
      const isStatus = formData.post_type === 'status';
      const isPermanent = Boolean(formData.is_permanent);
      const cleanTitle = formData.title.trim()
        .replace(/^\[ESTADO_PERMANENTE\]\s*/i, '')
        .replace(/^\[ESTADO_FIJO\]\s*/i, '')
        .replace(/^\[ESTADO\]\s*/i, '');
      const finalTitle = isStatus 
        ? (isPermanent ? `[ESTADO_PERMANENTE] ${cleanTitle}` : `[ESTADO] ${cleanTitle}`)
        : cleanTitle;

      const finalImages = (formData.images || []).filter(Boolean);
      let finalImageUrl = null;
      if (finalImages.length > 1) {
        finalImageUrl = JSON.stringify(finalImages);
      } else if (finalImages.length === 1) {
        finalImageUrl = finalImages[0];
      } else if (formData.image_url) {
        finalImageUrl = formData.image_url.trim();
      }

      const payload = {
        workspace_id: workspaceId,
        title: finalTitle,
        content: formData.content.trim(),
        image_url: finalImageUrl,
        media_type: isVideo ? 'video' : 'image',
        status: formData.status || 'Publicado',
        post_type: isStatus ? 'status' : 'post',
        is_permanent: isStatus ? isPermanent : false
      };

      let opError = null;
      if (formData.id) {
        const { error } = await supabase
          .from('ecommerce_store_news')
          .update(payload)
          .eq('id', formData.id);
        opError = error;
      } else {
        const { error } = await supabase
          .from('ecommerce_store_news')
          .insert([payload]);
        opError = error;
      }

      // Si falla por columna is_permanent inexistente en BD, reintentar sin ella
      if (opError && opError.message?.toLowerCase().includes('is_permanent')) {
        delete payload.is_permanent;
        if (formData.id) {
          const { error } = await supabase.from('ecommerce_store_news').update(payload).eq('id', formData.id);
          opError = error;
        } else {
          const { error } = await supabase.from('ecommerce_store_news').insert([payload]);
          opError = error;
        }
      }

      // Si falla por columna post_type inexistente en BD, reintentar sin ella
      if (opError && opError.message?.toLowerCase().includes('post_type')) {
        delete payload.post_type;
        if (formData.id) {
          const { error } = await supabase.from('ecommerce_store_news').update(payload).eq('id', formData.id);
          opError = error;
        } else {
          const { error } = await supabase.from('ecommerce_store_news').insert([payload]);
          opError = error;
        }
      }

      // Si falla por columna media_type inexistente en BD no migrada, reintentar sin ella
      if (opError && opError.message?.toLowerCase().includes('media_type')) {
        delete payload.media_type;
        if (formData.id) {
          const { error } = await supabase.from('ecommerce_store_news').update(payload).eq('id', formData.id);
          opError = error;
        } else {
          const { error } = await supabase.from('ecommerce_store_news').insert([payload]);
          opError = error;
        }
      }

      if (opError) throw opError;

      toast.success(
        formData.id 
          ? (isStatus ? (isPermanent ? 'Estado permanente actualizado' : 'Estado de 24h actualizado') : 'Publicación actualizada en el feed') 
          : (isStatus ? (isPermanent ? '¡Estado permanente fijado en tu vitrina!' : '¡Estado publicado con vigencia de 24 horas!') : '¡Publicado en Axon Market exitosamente!')
      );

      // Notificar al feed global para actualización instantánea
      window.dispatchEvent(new CustomEvent('axon_social_updated'));

      setIsModalOpen(false);
      fetchNews();
    } catch (error) {
      console.error('Error saving news:', error);
      toast.error(error.message || 'Error al guardar');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('¿Deseas eliminar esta publicación del feed de Axon Market?')) {
      try {
        const { error } = await supabase
          .from('ecommerce_store_news')
          .delete()
          .eq('id', id);
        if (error) throw error;
        toast.success('Publicación eliminada');
        window.dispatchEvent(new CustomEvent('axon_social_updated'));
        fetchNews();
      } catch (error) {
        console.error('Error deleting:', error);
        toast.error('Error al eliminar');
      }
    }
  };

  const toggleStatus = async (item) => {
    const newStatus = item.status === 'Publicado' ? 'Borrador' : 'Publicado';
    try {
      const { error } = await supabase
        .from('ecommerce_store_news')
        .update({ status: newStatus })
        .eq('id', item.id);
      if (error) throw error;
      toast.success(newStatus === 'Publicado' ? 'Visible en el feed principal' : 'Oculto (Borrador)');
      window.dispatchEvent(new CustomEvent('axon_social_updated'));
      fetchNews();
    } catch (error) {
      console.error('Error toggling status:', error);
      toast.error('Error al cambiar el estado');
    }
  };

  const addHashtag = (tag) => {
    setFormData(prev => ({
      ...prev,
      content: prev.content ? `${prev.content} ${tag}` : tag
    }));
  };

  // Métricas agregadas
  const totalLikes = useMemo(() => {
    const postSum = Object.values(postInteractions).reduce((acc, curr) => acc + (curr.likes || 0), 0);
    return Math.max(postSum, storeTotalLikes);
  }, [postInteractions, storeTotalLikes]);

  const totalComments = useMemo(() => {
    const postSum = Object.values(postInteractions).reduce((acc, curr) => acc + (curr.commentsCount || 0), 0);
    return Math.max(postSum, storeTotalComments);
  }, [postInteractions, storeTotalComments]);

  const isItemStatus = (item) => item.post_type === 'status' || (item.title && item.title.startsWith('[ESTADO]'));

  const postsCount = useMemo(() => news.filter(n => !isItemStatus(n)).length, [news]);
  const statusesCount = useMemo(() => news.filter(n => isItemStatus(n)).length, [news]);

  const filteredNews = useMemo(() => {
    return news.filter(n => {
      const isStatus = isItemStatus(n);
      if (activeFilterTab === 'posts' && isStatus) return false;
      if (activeFilterTab === 'statuses' && !isStatus) return false;

      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      const cleanTitle = (n.title || '').replace(/^\[ESTADO\]\s*/i, '').toLowerCase();
      const cleanContent = (n.content || '').toLowerCase();
      return cleanTitle.includes(term) || cleanContent.includes(term);
    });
  }, [news, activeFilterTab, searchTerm]);

  const storeLogo = storeData?.config?.logoUrl || storeData?.config?.storefront?.logoUrl;
  const storeName = storeData?.name || 'Mi Comercio';

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      
      {/* Cabecera Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent p-6 rounded-3xl border border-amber-500/20">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 rounded-lg bg-amber-500 text-black">
              <Share2 size={18} />
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Módulo Social
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight">
            Anuncios y Estados de tu Vitrina
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-2xl leading-relaxed">
            Publica <span className="font-bold text-amber-600 dark:text-amber-400">Anuncios exclusivos en tu Vitrina Digital</span> o crea <span className="font-bold text-emerald-600 dark:text-emerald-400">Estados e Historias para el carrusel de tu tienda</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => window.open(storeSlug ? `/${storeSlug}` : '/', '_blank')}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-gray-50 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-200 text-xs sm:text-sm font-semibold transition-all shadow-xs"
            title="Abrir mi Vitrina Digital"
          >
            <ExternalLink size={16} />
            Ver mi Vitrina
          </button>
          
          <button
            onClick={() => handleOpenModal(null, 'status')}
            className="flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold px-4 py-2.5 rounded-xl transition-all shadow-lg shadow-emerald-500/20 active:scale-95 text-xs sm:text-sm"
            title="Crear un estado que se muestra en el carrusel de historias de tu vitrina pública"
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            + Nuevo Estado
          </button>

          <button
            onClick={() => handleOpenModal(null, 'post')}
            className="flex items-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-bold px-4 py-2.5 rounded-xl transition-all shadow-lg shadow-amber-500/20 active:scale-95 text-xs sm:text-sm"
            title="Crear una publicación que aparece en el feed principal de clientes de Axon Market"
          >
            <Plus size={18} strokeWidth={2.5} />
            Nueva Publicación
          </button>
        </div>
      </div>

      {/* Tarjetas de Métricas Sociales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Seguidores */}
        <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/5 p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-zinc-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Seguidores</span>
            <Users size={18} className="text-amber-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {followerCount}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Compradores que siguen tu tienda</span>
        </div>

        {/* Me Gusta */}
        <div 
          onClick={async () => {
            setLikesModal({ isOpen: true, title: 'Reacciones de Me Gusta (Tienda y Publicaciones)', likes: [], loading: true });
            const list = await getStoreLikesList(workspaceId);
            setLikesModal(prev => ({ ...prev, likes: list, loading: false }));
          }}
          className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/5 p-5 rounded-2xl shadow-xs cursor-pointer hover:border-red-500/40 hover:shadow-md transition-all group"
          title="Ver quiénes dieron like a tu tienda y publicaciones"
        >
          <div className="flex items-center justify-between text-gray-500 dark:text-zinc-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider group-hover:text-red-500 transition-colors">Me Gusta</span>
            <Heart size={18} className="text-red-500 fill-red-500 group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {totalLikes}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Toca para ver quiénes dieron like</span>
        </div>

        {/* Comentarios */}
        <div 
          onClick={() => setActiveCommentsPost({
            id: 'all',
            postId: 'all',
            title: 'Todos los Comentarios',
            store_name: storeName,
            store_logo: storeLogo,
            workspaceId
          })}
          className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/5 p-5 rounded-2xl shadow-xs cursor-pointer hover:border-indigo-500/40 hover:shadow-md transition-all group"
          title="Ver y responder comentarios"
        >
          <div className="flex items-center justify-between text-gray-500 dark:text-zinc-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider group-hover:text-indigo-500 transition-colors">Comentarios</span>
            <MessageSquare size={18} className="text-indigo-500 group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {totalComments}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Toca para ver y responder</span>
        </div>

        {/* Publicaciones */}
        <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/5 p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-zinc-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">En el Feed</span>
            <Sparkles size={18} className="text-amber-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {news.filter(n => n.status === 'Publicado').length}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">Posts activos en Axon Market</span>
        </div>
      </div>

      {/* Barra de Búsqueda y Filtros de Pestaña */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/5 p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Pestañas de Filtro */}
        <div className="flex items-center gap-1.5 p-1 bg-gray-100 dark:bg-zinc-800/80 rounded-xl w-full md:w-auto">
          <button
            onClick={() => setActiveFilterTab('all')}
            className={`flex-1 md:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeFilterTab === 'all'
                ? 'bg-white dark:bg-zinc-900 text-gray-900 dark:text-white shadow-xs'
                : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            Todos ({news.length})
          </button>
          <button
            onClick={() => setActiveFilterTab('posts')}
            className={`flex-1 md:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'posts'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'text-gray-500 dark:text-zinc-400 hover:text-amber-500'
            }`}
          >
            <Share2 size={12} />
            Publicaciones ({postsCount})
          </button>
          <button
            onClick={() => setActiveFilterTab('statuses')}
            className={`flex-1 md:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'statuses'
                ? 'bg-emerald-500 text-white shadow-xs'
                : 'text-gray-500 dark:text-zinc-400 hover:text-emerald-500'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Estados Vitrina ({statusesCount})
          </button>
        </div>

        {/* Búsqueda */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Buscar por título o texto..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-200 dark:border-zinc-800 rounded-xl bg-gray-50 dark:bg-zinc-800/60 text-gray-900 dark:text-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div className="text-xs text-gray-500 dark:text-zinc-400 whitespace-nowrap hidden sm:block">
            <span className="font-bold text-gray-900 dark:text-white">{filteredNews.length}</span> elemento(s)
          </div>
        </div>
      </div>

      {/* Lista / Galería de Publicaciones */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400">
          <Loader2 className="animate-spin text-amber-500 mb-3" size={36} />
          <p className="text-sm">Cargando contenido social y estados...</p>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-zinc-900 rounded-3xl border border-gray-200 dark:border-white/5 p-8">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-4">
            <Share2 size={32} />
          </div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
            {activeFilterTab === 'statuses'
              ? 'Aún no tienes estados en tu vitrina'
              : activeFilterTab === 'posts'
              ? 'Aún no has creado publicaciones en el feed'
              : 'Aún no has creado publicaciones ni estados'}
          </h3>
          <p className="text-sm text-gray-500 dark:text-zinc-400 max-w-md mx-auto mb-6">
            {activeFilterTab === 'statuses'
              ? 'Los estados aparecen en el carrusel superior de tu vitrina pública para mostrar ofertas rápidas a tus visitantes.'
              : 'Comparte tus ofertas y productos. Llegarás a miles de clientes en el feed principal de Axon Market.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => handleOpenModal(null, 'status')}
              className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-white font-bold px-5 py-2.5 rounded-xl transition-all shadow-md active:scale-95 text-xs sm:text-sm"
            >
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              Crear Nuevo Estado
            </button>
            <button
              onClick={() => handleOpenModal(null, 'post')}
              className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold px-5 py-2.5 rounded-xl transition-all shadow-md active:scale-95 text-xs sm:text-sm"
            >
              <Plus size={18} />
              Crear Publicación
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredNews.map((item) => {
            const stats = postInteractions[item.id] || { likes: 0, commentsCount: 0, savedCount: 0 };
            const isStatus = isItemStatus(item);
            const cleanTitle = (item.title || '').replace(/^\[ESTADO\]\s*/i, '').trim();

            const postImages = resolvePostImages(item);
            const isVideo = Boolean(item.media_type === 'video' || (typeof item.image_url === 'string' && /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(item.image_url)));
            const primaryImage = postImages[0] || (typeof item.image_url === 'string' && !item.image_url.startsWith('[') ? item.image_url : '');
            const hasMultipleImages = postImages.length > 1;

            return (
              <div 
                key={item.id} 
                className="bg-white dark:bg-zinc-900 rounded-3xl border border-gray-200 dark:border-white/5 overflow-hidden flex flex-col shadow-xs hover:border-amber-500/30 transition-all group"
              >
                {/* Imagen o Video del Post (Proporción vertical móvil 4:5 estilo TikTok) */}
                <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                  {isVideo && item.image_url ? (
                    <>
                      <video 
                        src={resolveImageUrl(item.image_url)} 
                        muted 
                        playsInline 
                        loop 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                      />
                      <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] text-white flex items-center gap-1.5 font-bold z-10 border border-white/10">
                        <Video size={12} className="text-amber-400" /> Video MP4
                      </div>
                    </>
                  ) : primaryImage ? (
                    <>
                      <img 
                        src={resolveImageUrl(primaryImage)} 
                        alt={cleanTitle} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                      />
                      {hasMultipleImages && (
                        <>
                          <div className="absolute top-3 right-3 bg-black/75 backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] text-white flex items-center gap-1.5 font-bold z-10 border border-white/15 shadow-sm">
                            <Layers size={12} className="text-amber-400" />
                            <span>1/{postImages.length} fotos</span>
                          </div>
                          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 bg-black/55 backdrop-blur-md px-2 py-0.5 rounded-full border border-white/10">
                            {postImages.map((_, idx) => (
                              <div 
                                key={idx} 
                                className={`h-1 rounded-full transition-all ${idx === 0 ? 'w-3.5 bg-amber-400' : 'w-1 bg-white/50'}`} 
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 p-4 text-center">
                      <ImageIcon size={36} className="opacity-40 mb-1" />
                      <span className="text-xs">Sin multimedia adjunta</span>
                    </div>
                  )}

                  {/* Badges de Tipo y Estado */}
                  <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start z-10">
                    {isStatus ? (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold backdrop-blur-md shadow-sm flex items-center gap-1.5 bg-emerald-500/95 text-white">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        Estado Vitrina
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold backdrop-blur-md shadow-sm flex items-center gap-1.5 bg-amber-500/95 text-zinc-950">
                        <Share2 size={11} strokeWidth={2.5} />
                        Anuncio Vitrina
                      </span>
                    )}

                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md shadow-sm ${
                      item.status === 'Publicado' 
                        ? 'bg-black/60 text-white' 
                        : 'bg-zinc-800/80 text-zinc-300'
                    }`}>
                      {item.status === 'Publicado' ? 'Visible' : 'Borrador'}
                    </span>
                  </div>

                  {/* Fecha (Solo si no hay carrusel para no chocar) */}
                  {!hasMultipleImages && (
                    <div className="absolute top-3 right-3 z-10">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-black/60 text-white backdrop-blur-md">
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Contenido */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-base text-gray-900 dark:text-white line-clamp-1 mb-1.5">
                      {cleanTitle}
                    </h3>
                    <p className="text-xs text-gray-600 dark:text-zinc-400 line-clamp-3 leading-relaxed mb-4">
                      {item.content}
                    </p>
                  </div>

                    {/* Métricas Interactivas del Post */}
                    <div>
                      <div className="flex items-center justify-between py-3 border-y border-gray-100 dark:border-white/5 text-xs text-gray-600 dark:text-zinc-400 mb-4">
                        <button 
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            setLikesModal({ 
                              isOpen: true, 
                              title: `Personas a las que les gustó "${item.title}"`, 
                              likes: [], 
                              loading: true 
                            });
                            const list = await getPostLikesList(item.id);
                            setLikesModal(prev => ({ ...prev, likes: list, loading: false }));
                          }}
                          className="flex items-center gap-1.5 hover:text-red-500 transition-colors cursor-pointer group/like"
                          title="Ver clientes que le dieron like"
                        >
                          <Heart size={15} className={stats.likes > 0 ? "text-red-500 fill-red-500 group-hover/like:scale-110 transition-transform" : "text-gray-400 group-hover/like:text-red-400"} />
                          <span className="font-bold text-gray-900 dark:text-white group-hover/like:text-red-500">{stats.likes}</span> likes
                        </button>
                        
                        <button 
                          onClick={() => setActiveCommentsPost({
                            id: item.id,
                            postId: item.id,
                            title: item.title,
                            store_name: storeName,
                            store_logo: storeLogo,
                            workspaceId
                          })}
                          className="flex items-center gap-1.5 hover:text-amber-500 transition-colors cursor-pointer"
                          title="Ver y responder comentarios"
                        >
                          <MessageSquare size={15} className="text-indigo-500" />
                          <span className="font-bold text-gray-900 dark:text-white">{stats.commentsCount}</span> comentarios
                        </button>

                        <div className="flex items-center gap-1.5" title="Veces guardado por clientes">
                          <Bookmark size={15} className={stats.savedCount > 0 ? "text-amber-500 fill-amber-500" : "text-gray-400"} />
                          <span className="font-bold text-gray-900 dark:text-white">{stats.savedCount}</span> guardados
                        </div>
                      </div>

                    {/* Botones de Acción */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() => toggleStatus(item)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          item.status === 'Publicado'
                            ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
                            : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 hover:bg-emerald-100'
                        }`}
                      >
                        {item.status === 'Publicado' ? <EyeOff size={14} /> : <Eye size={14} />}
                        {item.status === 'Publicado' ? 'Ocultar' : 'Publicar'}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleOpenModal(item)}
                          className="p-2 text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-xl transition-colors"
                          title="Editar"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(item.id)}
                          className="p-2 text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition-colors"
                          title="Eliminar"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal / Creador con Live Preview Estilo Instagram */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-gray-200 dark:border-white/10 w-full max-w-5xl overflow-hidden shadow-2xl my-auto animate-in zoom-in-95 duration-200">
            
            {/* Header del Modal */}
            <div className="p-5 border-b border-gray-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  formData.post_type === 'status'
                    ? 'bg-emerald-500/20 text-emerald-500'
                    : 'bg-amber-500/20 text-amber-500'
                }`}>
                  {formData.post_type === 'status' ? (
                    <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
                  ) : (
                    <Share2 size={18} />
                  )}
                </div>
                <div>
                  <h2 className="font-bold text-lg text-gray-900 dark:text-white flex items-center gap-2">
                    {formData.id 
                      ? (formData.post_type === 'status' ? 'Editar Estado de Vitrina' : 'Editar Anuncio de Vitrina') 
                      : (formData.post_type === 'status' ? 'Nuevo Estado para tu Vitrina' : 'Nuevo Anuncio para tu Vitrina')
                    }
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      formData.post_type === 'status'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                    }`}>
                      {formData.post_type === 'status' ? 'Carrusel Vitrina' : 'Sección Anuncios'}
                    </span>
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-zinc-400">
                    {formData.post_type === 'status'
                      ? 'Se mostrará en la sección de Historias y Estados de tu vitrina digital'
                      : 'Tu publicación aparecerá directamente en la pestaña Anuncios de tu vitrina'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-white rounded-xl hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Contenido dividido: Formulario a la izquierda, Live Preview a la derecha */}
            <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[80vh] overflow-y-auto">
              
              {/* Formulario */}
              <form onSubmit={handleSubmit} className="lg:col-span-7 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-zinc-800">
                {/* Selector de Tipo: Publicación vs Estado de Vitrina */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-gray-700 dark:text-zinc-300 uppercase tracking-wider">
                    ¿Dónde deseas mostrar este contenido?
                  </label>
                  <div className="grid grid-cols-2 gap-2 bg-gray-100 dark:bg-zinc-800/80 p-1.5 rounded-2xl border border-gray-200/80 dark:border-white/5">
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, post_type: 'post' }))}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                        formData.post_type === 'post'
                          ? 'bg-amber-500 text-zinc-950 shadow-md font-extrabold'
                          : 'text-gray-600 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
                      }`}
                    >
                      <Share2 size={14} />
                      Anuncio (Vitrina)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, post_type: 'status' }))}
                      className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                        formData.post_type === 'status'
                          ? 'bg-emerald-500 text-white shadow-md font-extrabold'
                          : 'text-gray-600 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                      Estado (Carrusel Vitrina)
                    </button>
                  </div>
                  <div className="text-[11px] px-1">
                    {formData.post_type === 'status' ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        🟢 Se publicará en tu Vitrina comercial con soporte multi-foto y video.
                      </span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">
                        🌐 Se mostrará en el feed principal de clientes de Axon Market para captar nuevos compradores.
                      </span>
                    )}
                  </div>
                </div>

                {/* Modalidad de Estado: 24 Horas Efímero vs Permanente Destacado */}
                {formData.post_type === 'status' && (
                  <div className="space-y-2 p-3 bg-emerald-50/50 dark:bg-zinc-800/60 rounded-2xl border border-emerald-500/20">
                    <label className="block text-[11px] font-black text-gray-800 dark:text-zinc-200 uppercase tracking-wider">
                      Modalidad y Duración del Estado:
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, is_permanent: false }))}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          !formData.is_permanent
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-500/30'
                            : 'bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:border-emerald-400'
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center gap-1.5">
                          <span>⏳ 24 Horas (WhatsApp)</span>
                        </div>
                        <p className={`text-[10px] mt-1 leading-snug ${!formData.is_permanent ? 'text-emerald-100' : 'text-gray-500 dark:text-zinc-400'}`}>
                          Desaparece automáticamente a las 24h. Se muestra en la pestaña "Estados".
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, is_permanent: true }))}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          formData.is_permanent
                            ? 'bg-orange-600 text-white border-orange-500 shadow-md ring-2 ring-orange-500/30'
                            : 'bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:border-orange-400'
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center gap-1.5">
                          <span>📌 Permanente Fijo</span>
                        </div>
                        <p className={`text-[10px] mt-1 leading-snug ${formData.is_permanent ? 'text-orange-100' : 'text-gray-500 dark:text-zinc-400'}`}>
                          No se borra. Se muestra arriba en "Estados y Promociones".
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* Título */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-zinc-300 uppercase tracking-wider mb-1.5">
                    {formData.post_type === 'status' ? 'Título del Estado / Promo *' : 'Título de la Publicación *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder={formData.post_type === 'status' ? 'Ej: ¡Solo por hoy 2x1 en frutas frescas!' : 'Ej: ¡Nuevo cargamento de víveres y 20% off en combos!'}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {/* Contenido / Caption */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-gray-700 dark:text-zinc-300 uppercase tracking-wider">
                      Descripción / Mensaje para los Clientes *
                    </label>
                    <span className="text-[11px] text-gray-400">{formData.content.length} caracteres</span>
                  </div>
                  <textarea
                    required
                    rows={4}
                    value={formData.content}
                    onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                    placeholder="Escribe los detalles de tu publicación, precios, horario de entrega o invitación a visitar tu tienda..."
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                  />
                  
                  {/* Hashtags sugeridos y personalizados */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[10px] text-gray-400 font-semibold mr-1">Hashtags rápidos:</span>
                    {SUGGESTED_HASHTAGS.map(tag => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => addHashtag(tag)}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 font-medium transition-colors cursor-pointer"
                      >
                        {tag}
                      </button>
                    ))}

                    {/* Etiquetas creadas por el comerciante */}
                    {customHashtags.map(tag => (
                      <div
                        key={tag}
                        className="group relative flex items-center bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-300/40 rounded-md text-[11px] font-medium transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => addHashtag(tag)}
                          className="px-2 py-0.5 hover:underline cursor-pointer"
                        >
                          {tag}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCustomHashtag(tag, e)}
                          className="pr-1.5 pl-0.5 text-orange-400 hover:text-red-500 transition-colors cursor-pointer"
                          title="Eliminar este hashtag"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}

                    {/* Botón e Input para agregar nueva etiqueta */}
                    {isAddingHashtag ? (
                      <form onSubmit={handleCreateCustomHashtag} className="flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={newHashtagInput}
                          onChange={(e) => setNewHashtagInput(e.target.value)}
                          placeholder="#MiPromo"
                          className="text-[11px] px-2 py-0.5 rounded-md border border-amber-400 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white outline-none w-28"
                        />
                        <button
                          type="submit"
                          className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer"
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          onClick={() => { setIsAddingHashtag(false); setNewHashtagInput(''); }}
                          className="text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsAddingHashtag(true)}
                        className="text-[11px] px-2 py-0.5 rounded-md border border-dashed border-gray-300 dark:border-zinc-700 text-gray-500 hover:text-amber-500 hover:border-amber-400 flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                        title="Crear tu propia etiqueta o hashtag"
                      >
                        <Plus size={12} />
                        <span>Etiqueta</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Imagen del Post */}
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-gray-700 dark:text-zinc-300 uppercase tracking-wider">
                    Fotografía de la Publicación
                  </label>
                  
                  <div className="flex flex-wrap gap-2">
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      multiple
                      onChange={handleImageFileSelect} 
                      accept="image/*" 
                      className="hidden" 
                    />
                    <input 
                      type="file" 
                      ref={videoRecordInputRef} 
                      onChange={handleVideoUpload} 
                      accept="video/*" 
                      capture="environment" 
                      className="hidden" 
                    />
                    <input 
                      type="file" 
                      ref={videoFileInputRef} 
                      onChange={handleVideoUpload} 
                      accept="video/mp4,video/webm,video/quicktime" 
                      className="hidden" 
                    />

                    {/* Botón Subir Foto con Auto-centrado 9:16 (Carrusel múltiple) */}
                    <button
                      type="button"
                      disabled={uploadingImage || uploadingVideo}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                    >
                      {uploadingImage ? <Loader2 size={14} className="animate-spin text-amber-500" /> : <ImageIcon size={14} className="text-amber-500" />}
                      Subir Fotos (Carrusel / Hasta 10)
                    </button>

                    {/* Botón Grabar Video desde Cámara */}
                    <button
                      type="button"
                      disabled={uploadingImage || uploadingVideo}
                      onClick={() => videoRecordInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                    >
                      <Camera size={14} />
                      Grabar Video
                    </button>

                    {/* Botón Subir Video MP4 */}
                    <button
                      type="button"
                      disabled={uploadingImage || uploadingVideo}
                      onClick={() => videoFileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-500/30 bg-blue-500/10 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-colors cursor-pointer"
                    >
                      {uploadingVideo ? <Loader2 size={14} className="animate-spin text-blue-500" /> : <Video size={14} />}
                      Subir Video MP4
                    </button>

                    {storeProducts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsProductPickerOpen(!isProductPickerOpen)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer"
                      >
                        <ShoppingBag size={14} />
                        Foto de Catálogo ({storeProducts.length})
                      </button>
                    )}
                  </div>

                  {/* Tira de previsualización de imágenes agregadas al Carrusel */}
                  {formData.images && formData.images.length > 0 && (
                    <div className="p-3 bg-gray-50 dark:bg-zinc-800/80 rounded-2xl border border-gray-200 dark:border-zinc-700 space-y-2 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between text-[11px] font-bold text-gray-700 dark:text-zinc-300">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          Fotos en carrusel ({formData.images.length}/10):
                        </span>
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                          La #1 es la portada
                        </span>
                      </div>
                      <div className="flex gap-2.5 overflow-x-auto pb-1.5 scrollbar-thin">
                        {formData.images.map((imgUrl, idx) => (
                          <div 
                            key={idx} 
                            onClick={() => setPreviewPhotoIndex(idx)}
                            className={`relative group shrink-0 w-20 h-28 rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                              idx === 0 
                                ? 'border-amber-500 ring-2 ring-amber-500/30 shadow-md' 
                                : previewPhotoIndex === idx 
                                ? 'border-amber-400' 
                                : 'border-gray-200 dark:border-zinc-700 hover:border-gray-400'
                            }`}
                          >
                            <img src={imgUrl} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                            
                            <span className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[9px] font-black shadow-xs ${
                              idx === 0 ? 'bg-amber-500 text-zinc-950' : 'bg-black/70 text-white'
                            }`}>
                              {idx === 0 ? 'Portada' : `#${idx + 1}`}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleRemovePhoto(idx); }}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center text-xs shadow-md opacity-90 hover:opacity-100 hover:scale-110 active:scale-95 transition-all cursor-pointer"
                              title="Eliminar foto"
                            >
                              ✕
                            </button>

                            {idx !== 0 && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleSetCoverPhoto(idx); }}
                                className="absolute bottom-1 inset-x-1 py-0.5 rounded bg-black/80 hover:bg-amber-500 hover:text-zinc-950 text-white text-[9px] font-bold text-center transition-colors cursor-pointer"
                                title="Definir como foto de portada"
                              >
                                Portada
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Selector desplegable de productos del catálogo con centrado automático */}
                  {isProductPickerOpen && storeProducts.length > 0 && (
                    <div className="p-3 bg-gray-50 dark:bg-zinc-800/80 rounded-2xl border border-gray-200 dark:border-zinc-700 space-y-2">
                      <p className="text-[11px] font-bold text-gray-500 dark:text-zinc-400 uppercase">
                        Selecciona un producto para usar su foto:
                      </p>
                      <div className="grid grid-cols-4 gap-2 max-h-36 overflow-y-auto">
                        {storeProducts.map(p => {
                          const img = p.images?.[0] || p.image_url;
                          if (!img) return null;
                          return (
                            <div
                              key={p.id}
                              onClick={async () => {
                                setFormData(prev => ({ 
                                  ...prev, 
                                  title: prev.title || `¡Disponible: ${p.name}!`,
                                  content: prev.content || `Aprovecha nuestro producto ${p.name} a tan solo ${p.price}. Disponible para entrega inmediata.`
                                }));
                                setIsProductPickerOpen(false);
                                const url = await processAndCenterImage916(img, true);
                                if (url) {
                                  setFormData(prev => {
                                    const list = [...(prev.images || []), url];
                                    return {
                                      ...prev,
                                      images: list,
                                      image_url: list.length > 1 ? JSON.stringify(list) : list[0]
                                    };
                                  });
                                  toast.success(`Foto de "${p.name}" agregada al carrusel`);
                                }
                              }}
                              className="cursor-pointer border border-transparent hover:border-amber-500 rounded-xl overflow-hidden group relative bg-white dark:bg-zinc-900"
                            >
                              <img src={img} alt={p.name} className="w-full h-14 object-cover" />
                              <div className="p-1 text-[10px] font-medium truncate text-gray-700 dark:text-zinc-300">
                                {p.name}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Indicador de video cargado si aplica */}
                  {formData.media_type === 'video' && formData.image_url && (
                    <div className="flex items-center justify-between p-3 bg-blue-500/10 border border-blue-500/30 rounded-2xl text-xs font-bold text-blue-600 dark:text-blue-400">
                      <div className="flex items-center gap-2 min-w-0">
                        <Video size={16} className="shrink-0 text-blue-500" />
                        <span className="truncate">Video vertical cargado listo para publicar</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, image_url: '', media_type: 'image' }))}
                        className="px-2 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer shrink-0"
                        title="Quitar video"
                      >
                        ✕ Quitar
                      </button>
                    </div>
                  )}

                  {/* Guía informativa de formato y centrado 9:16 */}
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start gap-2.5 mt-2">
                    <Sparkles size={16} className="text-amber-500 shrink-0 mt-0.5" />
                    <div className="text-[11px] text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      <span className="font-bold text-amber-600 dark:text-amber-400 block mb-0.5">Encuadre Automático Inteligente (9:16)</span>
                      Cualquier foto que subas o elijas de tu catálogo se centra y adapta automáticamente a la pantalla completa de tus clientes en proporción vertical 9:16 (1080 × 1920 px) sin cortes manuales ni necesidad de arrastrar.
                    </div>
                  </div>
                </div>

                {/* Publicar inmediatamente check */}
                <div className="flex items-center gap-3 pt-2">
                  <input
                    type="checkbox"
                    id="modal-status"
                    checked={formData.status === 'Publicado'}
                    onChange={(e) => setFormData({ ...formData, status: e.target.checked ? 'Publicado' : 'Borrador' })}
                    className="w-4 h-4 text-amber-500 rounded border-gray-300 focus:ring-amber-500"
                  />
                  <label htmlFor="modal-status" className="text-xs font-semibold text-gray-700 dark:text-zinc-300 select-none">
                    {formData.post_type === 'status'
                      ? 'Activar inmediatamente en el carrusel de mi vitrina'
                      : 'Transmitir en vivo inmediatamente en el feed de Axon Market'}
                  </label>
                </div>

                {/* Botones de Envío */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2.5 text-xs font-bold text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`flex items-center gap-2 px-6 py-2.5 font-bold text-xs rounded-xl shadow-md transition-all disabled:opacity-50 active:scale-95 ${
                      formData.post_type === 'status'
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                    }`}
                  >
                    {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                    {formData.id 
                      ? 'Guardar Cambios' 
                      : formData.post_type === 'status' 
                      ? 'Publicar Estado en Vitrina' 
                      : 'Publicar en Axon Market'}
                  </button>
                </div>
              </form>

              {/* Live Preview Estilo Feed Dinámico a la derecha */}
              <div className="lg:col-span-5 bg-zinc-950 p-6 flex flex-col items-center justify-center border-l border-zinc-800">
                <div className="w-full max-w-[280px]">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Eye size={13} className="text-amber-400" />
                      Vista Previa {formData.post_type === 'status' ? 'Estado' : 'Publicación'} (9:16)
                    </span>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                      formData.post_type === 'status'
                        ? 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30'
                        : 'text-amber-400 bg-amber-400/10 border-amber-400/30'
                    }`}>
                      {formData.post_type === 'status' ? 'Vitrina Pública' : 'Feed AxonMarket'}
                    </span>
                  </div>

                  {/* Teléfono Mockup Feed Vertical (100% Pantalla Completa) */}
                  <div className="relative w-full aspect-[9/16] bg-black border-4 border-zinc-800 rounded-[2.5rem] overflow-hidden shadow-2xl select-none">
                    
                    {/* Isla Dinámica / Parlante Superior */}
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-20 h-4 bg-zinc-900 rounded-full z-30 flex items-center justify-center">
                      <div className="w-2.5 h-2.5 rounded-full bg-zinc-950 border border-zinc-800 mr-2"></div>
                      <div className="w-2 h-2 rounded-full bg-zinc-800"></div>
                    </div>

                    {/* Background Media 100% Pantalla Completa TikTok */}
                    {Boolean(formData.image_url && (formData.media_type === 'video' || /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(formData.image_url))) ? (
                      <video 
                        src={formData.image_url} 
                        autoPlay 
                        loop 
                        muted 
                        playsInline 
                        className="absolute inset-0 w-full h-full object-cover z-0" 
                      />
                    ) : (formData.images && formData.images.length > 0) ? (
                      <div className="absolute inset-0 w-full h-full">
                        <div className="absolute inset-0 w-full h-full overflow-hidden select-none">
                          <img 
                            src={formData.images[previewPhotoIndex] || formData.images[0]} 
                            alt="" 
                            className="w-full h-full object-cover blur-2xl opacity-40 scale-110" 
                            aria-hidden="true"
                          />
                          <div className="absolute inset-0 flex items-center justify-center p-0">
                            <img 
                              src={formData.images[previewPhotoIndex] || formData.images[0]} 
                              alt="Preview" 
                              className="w-full h-full max-h-[85vh] object-contain drop-shadow-2xl" 
                              onError={(e) => { e.target.onerror = null; e.target.src = ''; }}
                            />
                          </div>
                        </div>
                        {formData.images.length > 1 && (
                          <>
                            {previewPhotoIndex > 0 && (
                              <button 
                                type="button" 
                                onClick={(e) => { e.stopPropagation(); setPreviewPhotoIndex(prev => prev - 1); }} 
                                className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center text-xs font-bold z-30 cursor-pointer"
                              >
                                ‹
                              </button>
                            )}
                            {previewPhotoIndex < formData.images.length - 1 && (
                              <button 
                                type="button" 
                                onClick={(e) => { e.stopPropagation(); setPreviewPhotoIndex(prev => prev + 1); }} 
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center text-xs font-bold z-30 cursor-pointer"
                              >
                                ›
                              </button>
                            )}
                            <div className="absolute top-8 left-1/2 -translate-x-1/2 z-20 flex gap-1">
                              {formData.images.map((_, i) => (
                                <div 
                                  key={i} 
                                  className={`h-1 rounded-full transition-all ${i === previewPhotoIndex ? 'w-3.5 bg-amber-400' : 'w-1 bg-white/40'}`} 
                                />
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    ) : formData.image_url ? (
                      <div className="absolute inset-0 w-full h-full overflow-hidden z-0">
                        <img 
                          src={formData.image_url} 
                          alt="" 
                          className="w-full h-full object-cover blur-2xl opacity-40 scale-110" 
                          aria-hidden="true"
                        />
                        <div className="absolute inset-0 flex items-center justify-center p-0">
                          <img 
                            src={formData.image_url} 
                            alt="Preview" 
                            className="w-full h-full max-h-[85vh] object-contain drop-shadow-2xl" 
                            onError={(e) => { e.target.onerror = null; e.target.src = ''; }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 z-0 gap-2 p-4 text-center">
                        <ImageIcon size={36} className="opacity-40 text-amber-500" />
                        <span className="text-xs font-semibold text-zinc-400">Sube o selecciona una foto para verla aquí</span>
                        <span className="text-[10px] text-amber-400 font-bold">📱 Formato TikTok: 9:16 Vertical (1080×1920 px)</span>
                      </div>
                    )}

                    {/* Degradado inferior cinematográfico */}
                    <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/95 via-black/40 to-transparent pointer-events-none z-10" />

                    {/* Top Overlay: Pager */}
                    <div className="absolute top-8 right-3 z-20">
                      <div className="bg-black/50 backdrop-blur-md px-2 py-0.5 rounded-full text-[9px] text-white/90 border border-white/15 font-semibold">
                        {formData.images?.length > 1 ? `${previewPhotoIndex + 1}/${formData.images.length}` : (formData.media_type === 'video' ? 'VIDEO' : '1/1')}
                      </div>
                    </div>

                    {/* TikTok Right Action Column */}
                    <div className="absolute right-2.5 bottom-8 z-20 flex flex-col items-center gap-3">
                      <div className="flex flex-col items-center gap-0.5">
                        <div className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-white border border-white/20">
                          <Heart size={16} className="text-red-500 fill-red-500" />
                        </div>
                        <span className="text-[9px] font-bold text-white drop-shadow-sm">1</span>
                      </div>

                      <div className="flex flex-col items-center gap-0.5">
                        <div className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-white border border-white/20">
                          <MessageSquare size={15} className="text-white" />
                        </div>
                        <span className="text-[9px] font-bold text-white drop-shadow-sm">0</span>
                      </div>

                      <div className="flex flex-col items-center gap-0.5">
                        <div className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-white border border-white/20">
                          <Send size={14} className="text-white -ml-0.5" />
                        </div>
                        <span className="text-[8px] font-bold text-white drop-shadow-sm">Enviar</span>
                      </div>

                      <div className="flex flex-col items-center gap-0.5">
                        <div className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-white border border-white/20">
                          <Bookmark size={15} className="text-amber-400 fill-amber-400" />
                        </div>
                        <span className="text-[8px] font-bold text-white drop-shadow-sm">Guardar</span>
                      </div>
                    </div>

                    {/* TikTok Bottom Left Info Overlay Flotante */}
                    <div className="absolute bottom-0 left-0 right-14 z-20 p-3.5 pb-6 flex flex-col gap-1 pointer-events-none">
                      <div className="flex items-center gap-1.5">
                        <div className="w-6 h-6 rounded-full bg-amber-500 overflow-hidden border border-white/80 shrink-0">
                          {storeLogo ? (
                            <img src={storeLogo} alt="Logo" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center font-bold text-[9px] text-black">
                              {(storeName || 'A').charAt(0)}
                            </div>
                          )}
                        </div>
                        <span className="text-white font-extrabold text-xs truncate drop-shadow-md">
                          @{storeName}
                        </span>
                        <span className="bg-amber-500 text-black text-[9px] font-black px-1.5 py-0.2 rounded-full ml-0.5">
                          Seguir
                        </span>
                      </div>

                      {formData.title && (
                        <p className="text-white font-bold text-[11px] leading-tight line-clamp-1 drop-shadow-md">
                          {formData.title}
                        </p>
                      )}

                      <p className="text-zinc-200 text-[10px] leading-tight line-clamp-2 drop-shadow-md">
                        {formData.content || 'Escribe los detalles de tu publicación en el formulario...'}
                      </p>
                    </div>

                  </div>

                  <p className="text-[10px] text-zinc-500 text-center mt-2.5">
                    ✨ Vista previa idéntica a la pantalla del cliente en el feed interactivo.
                  </p>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Drawer de Comentarios para Moderar / Responder */}
      <PostCommentsDrawer
        isOpen={!!activeCommentsPost}
        onClose={() => setActiveCommentsPost(null)}
        postId={activeCommentsPost?.id !== 'all' ? (activeCommentsPost?.id || activeCommentsPost?.postId) : null}
        postTitle={activeCommentsPost?.title}
        workspaceId={workspaceId}
        post={activeCommentsPost}
        currentCustomer={{
          id: workspaceId || 'merchant_author',
          name: `${storeName} (Comercio)`,
          profile_pic: storeLogo
        }}
        onRequireAuth={() => {}}
      />

      {/* Modal de Personas a las que les gustó (Likes) */}
      <ResponsiveModal
        isOpen={likesModal.isOpen}
        onClose={() => setLikesModal(prev => ({ ...prev, isOpen: false }))}
        className="md:max-w-sm bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/10 p-0 overflow-hidden"
        contentClassName="p-0"
      >
        <div className="p-4 border-b border-gray-100 dark:border-white/10 flex justify-between items-center sticky top-0 bg-white dark:bg-zinc-950 z-10">
          <div className="flex items-center gap-2">
            <Heart size={18} className="text-red-500 fill-red-500" />
            <h2 className="text-sm font-bold text-gray-900 dark:text-white truncate max-w-[240px]">
              {likesModal.title || 'Me Gusta'}
            </h2>
          </div>
          <button 
            onClick={() => setLikesModal(prev => ({ ...prev, isOpen: false }))}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-white p-1 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-4 custom-scrollbar flex flex-col gap-3">
          {likesModal.loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-gray-400">
              <Loader2 className="animate-spin text-red-500" size={24} />
              <span className="text-xs">Cargando reacciones...</span>
            </div>
          ) : likesModal.likes.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center px-4">
              <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mb-3">
                <Heart size={24} />
              </div>
              <p className="text-sm font-semibold text-gray-800 dark:text-zinc-200">Aún no hay reacciones</p>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 max-w-[220px]">
                Cuando los compradores pulsen Me Gusta, aparecerán listados aquí.
              </p>
            </div>
          ) : (
            likesModal.likes.map((like) => {
              const initials = (like.name || 'C').slice(0, 2).toUpperCase();
              return (
                <div key={like.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                  {like.profilePic ? (
                    <img 
                      src={like.profilePic} 
                      alt={like.name} 
                      className="w-10 h-10 rounded-full object-cover border border-gray-200 dark:border-white/10" 
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 flex items-center justify-center font-bold text-xs">
                      {initials}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-sm text-gray-900 dark:text-white truncate block">
                      {like.name}
                    </span>
                    <span className="text-[11px] text-gray-400 dark:text-zinc-500 block truncate">
                      {like.email ? like.email : (like.created_at ? new Date(like.created_at).toLocaleDateString() : 'Cliente verificado')}
                    </span>
                  </div>
                  <Heart size={14} className="text-red-500 fill-red-500 shrink-0" />
                </div>
              );
            })
          )}
        </div>
      </ResponsiveModal>
    </div>
  );
}
