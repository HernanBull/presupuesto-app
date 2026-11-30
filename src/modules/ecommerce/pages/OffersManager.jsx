import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Tag, Search, Save, Zap, X, CheckCircle, AlertTriangle, Package, Edit2, Plus, UploadCloud, Image as ImageIcon, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../../../supabaseClient';
import ComboBuilderModal from '../components/ComboBuilderModal';

// ─── Toast simple local (evita dependencia extra) ─────────────────────────────
function useToast() {
  const [toasts, setToasts] = useState([]);
  const add = (msg, type = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  };
  return { 
    toasts, 
    success: (m) => add(m, 'success'), 
    error: (m) => add(m, 'error'),
    loading: (m) => add(m, 'info')
  };
}

function ToastContainer({ toasts }) {
  return (
    <div className="fixed bottom-6 right-6 z-[999] flex flex-col gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className={`flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl text-sm font-bold pointer-events-auto
              ${t.type === 'success'
                ? 'bg-emerald-500 text-white'
                : t.type === 'info'
                ? 'bg-amber-600 text-white'
                : 'bg-red-500 text-white'}`}
          >
            {t.type === 'success' ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
            {t.msg}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ─── Componente Principal ─────────────────────────────────────────────────────
export default function OffersManager() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [discountPrice, setDiscountPrice] = useState('');

  // Estados de Combos Promocionales
  const [isComboModalOpen, setIsComboModalOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();

  const handleCloseComboModal = () => {
    setIsComboModalOpen(false);
    setEditingCombo(null);
    const params = new URLSearchParams(location.search);
    if (params.get('action') === 'new_combo' || params.get('tab') === 'combos') {
      navigate('/more');
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('action') === 'new_combo' || params.get('tab') === 'combos') {
      setEditingCombo(null);
      setIsComboModalOpen(true);
    }
  }, [location.search]);

  // Estados de Estrategia de Marketing
  const [selectedBadge, setSelectedBadge] = useState('🔥 Oferta Flash');
  const [unitType, setUnitType] = useState('unidad');
  const [limitQty, setLimitQty] = useState('');
  const [offerDuration, setOfferDuration] = useState('indefinite');
  const [customEndDate, setCustomEndDate] = useState('');
  const [offerBannerUrl, setOfferBannerUrl] = useState('');
  const [customBadges, setCustomBadges] = useState(() => {
    try {
      const wsId = localStorage.getItem('activeWorkspace') || 'default';
      const saved = localStorage.getItem(`merchant_custom_offer_badges_${wsId}`);
      return saved ? JSON.parse(saved) : [];
    } catch(e) { return []; }
  });
  const [isAddingBadge, setIsAddingBadge] = useState(false);
  const [newBadgeInput, setNewBadgeInput] = useState('');

  // Cuadro Indicador de Superficie de la Foto de Portada (2:1)
  const [bannerCropModalOpen, setBannerCropModalOpen] = useState(false);
  const [pendingBannerFile, setPendingBannerFile] = useState(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState('');
  const [bannerDims, setBannerDims] = useState({ width: 0, height: 0 });

  const fileToBase64 = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.readAsDataURL(file);
    });
  };

  const handleSelectBannerFile = (file) => {
    if (!file) return;
    setPendingBannerFile(file);
    const pUrl = URL.createObjectURL(file);
    setBannerPreviewUrl(pUrl);
    const img = new Image();
    img.onload = () => {
      setBannerDims({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = pUrl;
    setBannerCropModalOpen(true);
  };

  const handleUploadBanner = async (file) => {
    if (!file) return;
    try {
      toast.loading('Subiendo imagen de portada...');
      const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExt}`;
      const filePath = `offers/${workspaceId || 'general'}/${fileName}`;

      const { error: upErr } = await supabase.storage.from('ecommerce').upload(filePath, file, { upsert: true });
      if (!upErr) {
        const { data: pubData } = supabase.storage.from('ecommerce').getPublicUrl(filePath);
        if (pubData?.publicUrl) {
          setOfferBannerUrl(pubData.publicUrl);
          toast.success('¡Portada de oferta cargada!');
          return;
        }
      }
      const base64 = await fileToBase64(file);
      setOfferBannerUrl(base64);
      toast.success('¡Portada de oferta cargada!');
    } catch (err) {
      console.error(err);
      try {
        const base64 = await fileToBase64(file);
        setOfferBannerUrl(base64);
        toast.success('¡Portada de oferta cargada!');
      } catch (e) {
        toast.error('Error al subir imagen: ' + (err.message || ''));
      }
    }
  };

  const handleCreateCustomBadge = (e) => {
    e?.preventDefault();
    if (!newBadgeInput || !newBadgeInput.trim()) {
      setIsAddingBadge(false);
      return;
    }
    const tag = newBadgeInput.trim();
    if (!customBadges.includes(tag)) {
      const updated = [...customBadges, tag];
      setCustomBadges(updated);
      try {
        const wsId = localStorage.getItem('activeWorkspace') || 'default';
        localStorage.setItem(`merchant_custom_offer_badges_${wsId}`, JSON.stringify(updated));
      } catch (err) {}
      setSelectedBadge(tag);
      toast.success(`Etiqueta "${tag}" creada y seleccionada`);
    } else {
      setSelectedBadge(tag);
    }
    setNewBadgeInput('');
    setIsAddingBadge(false);
  };

  const handleDeleteCustomBadge = (badgeToDelete, e) => {
    e?.stopPropagation();
    const updated = customBadges.filter(b => b !== badgeToDelete);
    setCustomBadges(updated);
    try {
      const wsId = localStorage.getItem('activeWorkspace') || 'default';
      localStorage.setItem(`merchant_custom_offer_badges_${wsId}`, JSON.stringify(updated));
    } catch (err) {}
    if (selectedBadge === badgeToDelete) {
      setSelectedBadge('🔥 Oferta Flash');
    }
    toast.success(`Etiqueta "${badgeToDelete}" eliminada`);
  };

  const toast = useToast();
  const workspaceId = localStorage.getItem('activeWorkspace');

  // ── Carga productos directamente de Supabase con metadata y unidades ────────
  const fetchProducts = async () => {
    if (!workspaceId) return;
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('ecommerce_products')
        .select('id, name, price, image_url, images, is_offer, discount_price, publish_status, unit_type, step_size, metadata')
        .eq('workspace_id', workspaceId)
        .eq('publish_status', 'Publicado')
        .order('name', { ascending: true });

      if (error) throw error;
      setProducts(data || []);
    } catch (err) {
      console.error('Error cargando productos:', err);
      toast.error('No se pudieron cargar los productos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [workspaceId]);

  // ── Apagar oferta ─────────────────────────────────────────────────────────
  const handleDisableOffer = async (product) => {
    try {
      const cleanMetadata = { ...(product.metadata || {}) };
      delete cleanMetadata.offer_badge;
      delete cleanMetadata.offer_limit_qty;
      delete cleanMetadata.offer_end_date;
      delete cleanMetadata.offer_banner_url;

      const { error } = await supabase
        .from('ecommerce_products')
        .update({ 
          is_offer: 0, 
          discount_price: 0,
          metadata: cleanMetadata
        })
        .eq('id', product.id);

      if (error) throw error;
      // Actualización optimista
      setProducts(prev => prev.map(p =>
        p.id === product.id ? { ...p, is_offer: 0, discount_price: 0, metadata: cleanMetadata } : p
      ));
      toast.success('📦 Oferta desactivada.');
    } catch (err) {
      console.error(err);
      toast.error('Error al desactivar la oferta: ' + err.message);
    }
  };

  // ── Abrir modal para activar oferta ───────────────────────────────────────
  const handleOpenOfferModal = (product) => {
    setEditingProduct(product);
    setDiscountPrice(product.price > 0 ? (product.price * 0.8).toFixed(2) : '');
    setSelectedBadge(product.metadata?.offer_badge || '🔥 Oferta Flash');
    setOfferBannerUrl(product.metadata?.offer_banner_url || '');
    setUnitType(product.unit_type || product.metadata?.unit_type || 'unidad');
    setLimitQty(product.metadata?.offer_limit_qty ? String(product.metadata.offer_limit_qty) : '');
    
    if (product.metadata?.offer_end_date) {
      setOfferDuration('custom');
      setCustomEndDate(product.metadata.offer_end_date.slice(0, 16));
    } else {
      setOfferDuration('indefinite');
      setCustomEndDate('');
    }
  };

  // Preset rápido de porcentaje de descuento
  const handleApplyPreset = (pct) => {
    if (!editingProduct || !editingProduct.price) return;
    const calculated = (editingProduct.price * (1 - pct / 100)).toFixed(2);
    setDiscountPrice(calculated);
  };

  // ── Guardar oferta en Supabase con Estrategia de Marketing ────────────────
  const handleSaveOffer = async () => {
    if (!editingProduct) return;
    const priceNum = Number(discountPrice);

    if (isNaN(priceNum) || priceNum <= 0) {
      toast.error('Ingresa un precio de oferta válido.');
      return;
    }
    if (priceNum >= editingProduct.price) {
      toast.error('El precio de oferta debe ser menor al precio original.');
      return;
    }

    // Calcular fecha límite
    let computedEndDate = null;
    if (offerDuration === '24h') {
      computedEndDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    } else if (offerDuration === 'weekend') {
      const now = new Date();
      const daysUntilSunday = (7 - now.getDay()) % 7 || 7;
      const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntilSunday, 23, 59, 59);
      computedEndDate = sunday.toISOString();
    } else if (offerDuration === 'custom' && customEndDate) {
      computedEndDate = new Date(customEndDate).toISOString();
    }

    const offerMetadata = {
      ...(editingProduct.metadata || {}),
      offer_badge: selectedBadge,
      offer_limit_qty: limitQty && Number(limitQty) > 0 ? Number(limitQty) : null,
      offer_end_date: computedEndDate,
      offer_banner_url: offerBannerUrl || null,
      unit_type: unitType,
      discount_pct: discountPct
    };

    try {
      setSaving(true);
      const { error } = await supabase
        .from('ecommerce_products')
        .update({ 
          is_offer: 1, 
          discount_price: priceNum,
          unit_type: unitType,
          metadata: offerMetadata
        })
        .eq('id', editingProduct.id);

      if (error) throw error;

      // Actualización optimista
      setProducts(prev => prev.map(p =>
        p.id === editingProduct.id
          ? { ...p, is_offer: 1, discount_price: priceNum, unit_type: unitType, metadata: offerMetadata }
          : p
      ));
      toast.success('⚡ ¡Oferta publicada con estrategia de marketing!');
      setEditingProduct(null);
    } catch (err) {
      console.error(err);
      toast.error('Error al guardar la oferta: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // ── Filtrado ──────────────────────────────────────────────────────────────
  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const activeOffers  = filteredProducts.filter(p => Number(p.is_offer) === 1 || p.is_offer === true);
  const inactiveOffers = filteredProducts.filter(p => !p.is_offer || Number(p.is_offer) === 0);

  const discountPct = editingProduct && editingProduct.price > 0
    ? Math.round((1 - Number(discountPrice) / editingProduct.price) * 100)
    : 0;

  const marketingBadges = [
    { label: '🔥 Oferta Flash', bg: 'bg-amber-100 text-amber-700 border-amber-300' },
    { label: '⚡ Liquidación', bg: 'bg-red-100 text-red-700 border-red-300' },
    { label: '💥 Super Ahorro', bg: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
    { label: '🏷️ Precio Especial', bg: 'bg-blue-100 text-blue-700 border-blue-300' },
    { label: '🎯 2x1 Promoción', bg: 'bg-purple-100 text-purple-700 border-purple-300' }
  ];

  const unitOptions = [
    { value: 'unidad', label: 'Unidad (und)' },
    { value: 'kg', label: 'Kilogramo (kg) / Granel' },
    { value: 'g', label: 'Gramo (g)' },
    { value: 'L', label: 'Litro (L)' },
    { value: 'metro', label: 'Metro (m)' },
    { value: 'pieza', label: 'Pieza (pz)' }
  ];

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8 pb-24 md:pb-8">
      <ToastContainer toasts={toast.toasts} />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <Zap className="text-amber-500 fill-amber-500" /> Ofertas Flash & Combos
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Destaca productos con descuentos por porcentaje y precios por unidad o medida en tu vitrina.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setEditingCombo(null);
              setIsComboModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 px-4 py-2 rounded-xl text-sm font-black transition-all shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer shrink-0"
            title="Crear un nuevo combo o kit de productos con descuento"
          >
            <Package size={17} className="stroke-[2.5]" />
            <span>+ Crear Combo</span>
          </button>
          <div className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar producto o combo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-40 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
          ))}
        </div>
      )}

      {!loading && !workspaceId && (
        <div className="p-8 text-center text-slate-500">
          No hay una tienda activa seleccionada.
        </div>
      )}

      {!loading && workspaceId && (
        <>
          {/* ── Ofertas Activas ── */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center gap-2">
              <span className="w-2 h-2 bg-amber-400 rounded-full animate-pulse inline-block" />
              Ofertas Activas ({activeOffers.length})
            </h3>

            {activeOffers.length === 0 ? (
              <div className="p-10 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                <Zap size={32} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                <p className="font-medium">No tienes ofertas activas.</p>
                <p className="text-sm mt-1">Selecciona un producto de abajo para crear una oferta flash.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {activeOffers.map(p => {
                  const badgeText = p.metadata?.offer_badge || '🔥 Oferta Flash';
                  const uType = p.unit_type || p.metadata?.unit_type || 'und';
                  const limit = p.metadata?.offer_limit_qty;
                  const endDate = p.metadata?.offer_end_date;

                  return (
                    <motion.div
                      key={p.id}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-500/10 dark:to-orange-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 flex flex-col relative overflow-hidden"
                    >
                      <div className="absolute -right-4 -top-4 opacity-10 text-amber-500 rotate-12 pointer-events-none">
                        <Zap size={100} />
                      </div>
                      <div className="flex gap-3 mb-3 relative z-10">
                        <div className="w-14 h-14 bg-white dark:bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center border border-amber-100 dark:border-amber-500/20 shrink-0">
                          {(p.image_url || p.images?.[0] || p.metadata?.images?.[0])
                            ? <img src={p.image_url || p.images?.[0] || p.metadata?.images?.[0]} alt={p.name} className="w-full h-full object-cover" />
                            : <Tag size={22} className="text-amber-300" />
                          }
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-800 dark:text-amber-50 text-sm line-clamp-2">{p.name}</h4>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="text-[10px] text-amber-700 dark:text-amber-300 uppercase tracking-wider font-extrabold bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 rounded-md inline-block">
                              {badgeText}
                            </span>
                            {limit && (
                              <span className="text-[10px] text-red-600 dark:text-red-400 font-bold bg-red-100 dark:bg-red-500/20 px-1.5 py-0.5 rounded-md">
                                Máx: {limit} {uType}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {endDate && (
                        <div className="relative z-10 mb-2 text-[10px] text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1">
                          <span>⏱️ Expira: {new Date(endDate).toLocaleDateString()}</span>
                        </div>
                      )}

                      {/* Desglose si es combo */}
                      {p.metadata?.is_combo && Array.isArray(p.metadata?.combo_items) && (
                        <div className="relative z-10 my-1 p-2 bg-black/5 dark:bg-white/5 rounded-xl text-[10px] text-slate-600 dark:text-slate-300">
                          <span className="font-extrabold text-amber-700 dark:text-amber-400 block mb-0.5">
                            📦 Incluye {p.metadata.combo_items.length} productos:
                          </span>
                          <span className="line-clamp-2">
                            {p.metadata.combo_items.map(ci => `${ci.qty}x ${ci.name}`).join(' • ')}
                          </span>
                        </div>
                      )}

                      <div className="mt-auto flex items-center justify-between relative z-10 bg-white/60 dark:bg-black/20 p-2.5 rounded-xl backdrop-blur-sm gap-2">
                        <div className="flex flex-col">
                          <span className="text-xs text-slate-400 line-through">${Number(p.price).toFixed(2)}</span>
                          <span className="text-base font-black text-amber-600 dark:text-amber-400">
                            ${Number(p.discount_price).toFixed(2)} <span className="text-[11px] font-semibold text-slate-500">/ {uType}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.metadata?.is_combo && (
                            <button
                              onClick={() => {
                                setEditingCombo(p);
                                setIsComboModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 rounded-lg text-xs font-bold transition-colors"
                              title="Editar este combo"
                            >
                              Editar
                            </button>
                          )}
                          <button
                            onClick={() => handleDisableOffer(p)}
                            className="px-2.5 py-1.5 bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-500/20 dark:text-red-400 dark:hover:bg-red-500/30 rounded-lg text-xs font-bold transition-colors"
                          >
                            Apagar
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Inventario Regular ── */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
              Inventario Publicado ({inactiveOffers.length})
            </h3>

            {inactiveOffers.length === 0 && (
              <div className="p-8 text-center text-slate-400">
                {products.length === 0
                  ? 'No tienes productos publicados aún. Ve a Inventario y publica tus productos primero.'
                  : 'Todos tus productos publicados están en oferta.'}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {inactiveOffers.map(p => (
                <motion.div
                  key={p.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col transition-all hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md"
                >
                  <div className="flex gap-3 mb-3">
                    <div className="w-12 h-12 bg-slate-50 dark:bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center border border-slate-100 dark:border-slate-800 shrink-0">
                      {(p.image_url || p.images?.[0] || p.metadata?.images?.[0])
                        ? <img src={p.image_url || p.images?.[0] || p.metadata?.images?.[0]} alt={p.name} className="w-full h-full object-cover" />
                        : <Tag size={20} className="text-slate-300" />
                      }
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm line-clamp-2">{p.name}</h4>
                      <p className="text-xs text-slate-500 mt-0.5 font-medium">${Number(p.price).toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="mt-auto">
                    <button
                      onClick={() => handleOpenOfferModal(p)}
                      className="w-full py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-500/20 dark:hover:text-amber-400 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Zap size={13} className="fill-current" /> Convertir en Oferta
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Modal: Nueva Oferta Flash con Marketing Avanzado ── */}
      <AnimatePresence>
        {editingProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 overflow-hidden my-6"
            >
              {/* Modal header */}
              <div className="bg-gradient-to-r from-amber-400 to-orange-500 p-5 relative">
                <button
                  onClick={() => setEditingProduct(null)}
                  className="absolute top-4 right-4 text-white/70 hover:text-white transition-colors"
                >
                  <X size={20} />
                </button>
                <div className="flex items-center gap-2 text-white">
                  <Zap size={22} className="fill-white" />
                  <h3 className="text-lg font-black">Estrategia de Oferta Flash</h3>
                </div>
                <p className="text-white/80 text-xs mt-1">Configura precios por peso/unidad, límites y badges para tu vitrina.</p>
              </div>

              <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                {/* Resumen del Producto */}
                <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800 rounded-xl p-3 border border-slate-200/60 dark:border-slate-700/60">
                  <div className="w-12 h-12 bg-white dark:bg-slate-700 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border border-slate-200">
                    {(editingProduct.image_url || editingProduct.images?.[0] || editingProduct.metadata?.images?.[0])
                      ? <img src={editingProduct.image_url || editingProduct.images?.[0] || editingProduct.metadata?.images?.[0]} alt={editingProduct.name} className="w-full h-full object-cover" />
                      : <Tag size={20} className="text-slate-300" />
                    }
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-800 dark:text-white text-sm truncate">{editingProduct.name}</p>
                    <p className="text-xs text-slate-500">
                      Precio original: <strong className="text-slate-700 dark:text-slate-300">${Number(editingProduct.price).toFixed(2)}</strong>
                    </p>
                  </div>
                </div>

                {/* Presets Rápidos de Descuento */}
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">
                    Accesos Rápidos de Descuento:
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[10, 15, 20, 30, 50].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleApplyPreset(pct)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-black transition-all border ${
                          discountPct === pct
                            ? 'bg-amber-500 text-black border-amber-600 shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-100'
                        }`}
                      >
                        -{pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* Input Precio de Oferta */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                      Precio de Oferta ($) *
                    </label>
                    <span className="text-[11px] text-slate-400 font-semibold">por {unitType}</span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      autoFocus
                      min="0.01"
                      step="0.01"
                      value={discountPrice}
                      onChange={(e) => setDiscountPrice(e.target.value)}
                      placeholder="Ej. 2.24"
                      className="w-full px-4 py-2.5 bg-white dark:bg-slate-950 border-2 border-amber-200 dark:border-amber-500/40 rounded-xl text-xl font-black text-slate-800 dark:text-white focus:outline-none focus:border-amber-500 shadow-inner"
                    />
                  </div>

                  {/* Indicador dinámico de descuento */}
                  {discountPrice && Number(discountPrice) > 0 && Number(discountPrice) < editingProduct.price && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1.5 flex items-center gap-1">
                      <CheckCircle size={13} />
                      {discountPct}% de ahorro — cliente ahorra ${(editingProduct.price - Number(discountPrice)).toFixed(2)} por {unitType}
                    </p>
                  )}
                  {discountPrice && Number(discountPrice) >= editingProduct.price && (
                    <p className="text-xs text-red-500 font-bold mt-1.5 flex items-center gap-1">
                      <AlertTriangle size={13} />
                      El precio de oferta debe ser menor a ${Number(editingProduct.price).toFixed(2)}
                    </p>
                  )}
                </div>

                {/* Selector de Unidad de Venta (kg, und, metro, pieza, etc.) */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 block">
                    Unidad de Medida / Presentación
                  </label>
                  <select
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {unitOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Badges de Marketing (Predefinidos + Personalizados) */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 block">
                    Etiqueta / Badge Promocional en Vitrina
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {marketingBadges.map((badge) => (
                      <button
                        key={badge.label}
                        type="button"
                        onClick={() => setSelectedBadge(badge.label)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg font-bold border transition-all cursor-pointer ${
                          selectedBadge === badge.label
                            ? 'ring-2 ring-amber-500 shadow-xs ' + badge.bg
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {badge.label}
                      </button>
                    ))}

                    {/* Etiquetas personalizadas creadas por el comerciante */}
                    {customBadges.map((badgeText) => (
                      <div
                        key={badgeText}
                        className={`inline-flex items-center text-xs rounded-lg font-bold border transition-all ${
                          selectedBadge === badgeText
                            ? 'ring-2 ring-amber-500 bg-amber-100 text-amber-900 border-amber-300 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedBadge(badgeText)}
                          className="px-2.5 py-1.5 hover:underline cursor-pointer"
                        >
                          {badgeText}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCustomBadge(badgeText, e)}
                          className="pr-1.5 pl-0.5 text-slate-400 hover:text-red-500 cursor-pointer"
                          title="Eliminar esta etiqueta"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}

                    {/* Botón o Input para agregar nueva etiqueta */}
                    {isAddingBadge ? (
                      <form onSubmit={handleCreateCustomBadge} className="flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={newBadgeInput}
                          onChange={(e) => setNewBadgeInput(e.target.value)}
                          placeholder="Ej: 🎄 Especial Navidad"
                          className="text-xs px-2.5 py-1.5 rounded-lg border border-amber-400 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none w-36"
                        />
                        <button
                          type="submit"
                          className="text-xs px-2 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer"
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          onClick={() => { setIsAddingBadge(false); setNewBadgeInput(''); }}
                          className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsAddingBadge(true)}
                        className="text-xs px-2.5 py-1.5 rounded-lg border border-dashed border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20 flex items-center gap-1 font-bold transition-all cursor-pointer"
                        title="Crear nueva etiqueta personalizada"
                      >
                        <Plus size={13} />
                        <span>Nueva Etiqueta</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Imagen de Portada / Banner de la Oferta (Ocupa la mitad superior del widget en la vitrina) */}
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                      <ImageIcon size={14} className="text-amber-500" />
                      <span>Imagen de Portada de Oferta (Mitad Superior del Widget)</span>
                    </label>
                    <span className="text-[10px] font-black text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded-md border border-amber-300">
                      Recomendado: 800 x 400 px (2:1)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Esta imagen se mostrará en la mitad superior de la tarjeta de la oferta en la vitrina para darle máxima presencia visual sin tapar los precios ni detalles.
                  </p>

                  {offerBannerUrl ? (
                    <div className="relative w-full h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 group shadow-inner">
                      <img src={offerBannerUrl} alt="Portada de Oferta" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setOfferBannerUrl('')}
                        className="absolute top-2 right-2 p-1.5 bg-red-600/90 hover:bg-red-700 text-white rounded-lg transition-colors shadow-md cursor-pointer"
                        title="Quitar portada"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Pega la URL de la imagen de portada o sube un archivo..."
                        value={offerBannerUrl}
                        onChange={(e) => setOfferBannerUrl(e.target.value)}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500 text-slate-800 dark:text-white"
                      />
                      <label className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs rounded-xl cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-xs shrink-0 active:scale-95">
                        <UploadCloud size={14} />
                        <span>Subir Imagen</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleSelectBannerFile(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Límite de Compra por Cliente (Anti-acaparamiento) */}
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Límite Máximo por Cliente (Opcional)
                    </label>
                    <span className="text-[10px] text-slate-400 font-semibold">Anti-acaparamiento</span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    placeholder={`Sin límite (o ej. 2 ${unitType})`}
                    value={limitQty}
                    onChange={(e) => setLimitQty(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Protege tu stock permitiendo comprar máximo esta cantidad por pedido.
                  </p>
                </div>

                {/* Vigencia / Duración de la Oferta */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 block">
                    Vigencia de la Oferta
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {[
                      { id: 'indefinite', label: 'Sin límite (Agotar stock)' },
                      { id: '24h', label: '⏱️ Próximas 24 Horas' },
                      { id: 'weekend', label: '📅 Fin de Semana' },
                      { id: 'custom', label: '🎯 Fecha Límite...' }
                    ].map((dur) => (
                      <button
                        key={dur.id}
                        type="button"
                        onClick={() => setOfferDuration(dur.id)}
                        className={`text-xs py-1.5 px-2 rounded-lg font-bold border transition-all text-center ${
                          offerDuration === dur.id
                            ? 'bg-amber-500 text-black border-amber-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {dur.label}
                      </button>
                    ))}
                  </div>

                  {offerDuration === 'custom' && (
                    <input
                      type="datetime-local"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none"
                    />
                  )}
                </div>

                {/* Botones de Acción */}
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setEditingProduct(null)}
                    className="flex-1 py-2.5 px-4 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl font-bold text-sm transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSaveOffer}
                    disabled={saving || !discountPrice || Number(discountPrice) <= 0 || Number(discountPrice) >= editingProduct.price}
                    className="flex-1 py-2.5 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-black rounded-xl font-bold text-sm transition-all shadow-lg shadow-amber-500/30 flex items-center justify-center gap-2"
                  >
                    {saving ? (
                      <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                    ) : (
                      <><Save size={15} /> Publicar Oferta</>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Creador y Editor de Combos */}
      <ComboBuilderModal
        isOpen={isComboModalOpen}
        onClose={handleCloseComboModal}
        onComboSaved={() => {
          fetchProducts();
          handleCloseComboModal();
          toast.success('🎁 ¡Combo promocional publicado exitosamente!');
        }}
        existingCombo={editingCombo}
        availableProducts={products}
      />

      {/* Modal / Cuadro de Superficie de Portada de Oferta (2:1) */}
      {bannerCropModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-amber-500/10 text-amber-600 rounded-xl">
                  <ImageIcon size={18} />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-800 dark:text-white">
                    Superficie de Portada de Oferta
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Así se mostrará en la mitad superior del widget en vitrina
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBannerCropModalOpen(false);
                  setPendingBannerFile(null);
                  if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
                }}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Cuadro Indicando la Superficie Exacta (2:1 Proporción) */}
            <div className="relative w-full max-w-sm h-40 sm:h-44 mx-auto rounded-2xl overflow-hidden border-2 border-amber-500 shadow-2xl bg-black select-none">
              {bannerPreviewUrl && (
                <img
                  src={bannerPreviewUrl}
                  alt="Superficie de portada"
                  className="w-full h-full object-cover"
                />
              )}

              {/* Guías de Encuadre de la Superficie */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-2 border border-white/20">
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-b border-white/20" />
                <div className="border-r border-white/20" />
                <div className="border-r border-white/20" />
                <div />
              </div>

              {/* Badge Flotante de Superficie */}
              <div className="absolute bottom-2 left-2 bg-black/75 backdrop-blur-xs text-white text-[10px] font-black px-2.5 py-1 rounded-lg border border-white/20 flex items-center gap-1.5 shadow-md">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                <span>Superficie 2:1 Widget Oferta</span>
              </div>
            </div>

            {/* Dimensiones */}
            {bannerDims.width > 0 && (
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center">
                Resolución detectada: <span className="text-slate-800 dark:text-slate-200">{bannerDims.width} × {bannerDims.height} px</span>
                <span className="block text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">Recomendado: 800 × 400 px</span>
              </p>
            )}

            {/* Botones de Confirmación */}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setBannerCropModalOpen(false);
                  setPendingBannerFile(null);
                  if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  setBannerCropModalOpen(false);
                  if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
                  await handleUploadBanner(pendingBannerFile);
                  setPendingBannerFile(null);
                }}
                className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 rounded-xl text-xs font-black shadow-md shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
              >
                ✓ Confirmar y Subir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
