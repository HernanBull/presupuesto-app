import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  MapPin, Save, Loader2, Search, Plus, Trash2, Pentagon,
  Navigation, CheckCircle2, AlertTriangle, Undo2,
  Radio, CloudRain, Moon, Clock, Copy, Check, Bike, Car, Sparkles,
  Users, MessageCircle, Lock, X, Store, Ruler, Flame, ShieldCheck, Eye, EyeOff
} from 'lucide-react';
import toast from 'react-hot-toast';
import CoverageMapCanvas from '../components/CoverageMapCanvas';
import {
  DEFAULT_HUB,
  DEFAULT_DISTANCE_RINGS,
  COVERAGE_TEMPLATES,
  RING_COLORS,
  BASE_COLORS,
  STORE_PRIORITY_META,
  HOT_ZONE_META,
  TIME_BANDS,
  extractAgencyBases,
  extractAgencyPublicCoverage,
  findNearestBase,
  hasGoogleMapsKey,
  searchAddressSuggestions,
  resolveSuggestionCoords,
  computeRouteDistance,
  computePolygonMetrics,
  computeHotZones,
  computeHotZoneSummary,
  quoteDeliveryFromConfig,
  fetchLiveAgencyTracking,
  fetchAgencyAlliedStoresWithMetrics,
  saveAgencyCoverage
} from '../services/mapsService';
import { fetchBcvRate, fetchAgencyDrivers, formatWhatsAppUrl } from '../services/agencyService';
import {
  fetchAgencyCoverageAreas,
  upsertAgencyCoverageArea,
  deleteAgencyCoverageArea,
  toggleCoverageAreaVisibility
} from '../services/coverageStorageService';

export default function AgencyCoveragePage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [saving, setSaving] = useState(false);
  const [bcvRate, setBcvRate] = useState(null);

  const [hub, setHub] = useState(() => ({
    lat: Number(agency?.hub_lat) || DEFAULT_HUB.lat,
    lng: Number(agency?.hub_lng) || DEFAULT_HUB.lng,
    address: agency?.hub_address || DEFAULT_HUB.address
  }));
  const [maxRadiusKm, setMaxRadiusKm] = useState(Number(agency?.max_radius_km) || 10);
  const [pricingMode, setPricingMode] = useState(agency?.pricing_mode || 'polygons');
  const [rings, setRings] = useState(() =>
    Array.isArray(agency?.distance_rings) ? agency.distance_rings : []
  );
  const [polygons, setPolygons] = useState(() =>
    Array.isArray(agency?.coverage_polygons) ? agency.coverage_polygons : []
  );

  // Áreas de cobertura pública sombreadas (trazadas pin por pin — sin círculo verde)
  const [publicCoverage, setPublicCoverage] = useState(() => extractAgencyPublicCoverage(agency));
  const [publicCovDraft, setPublicCovDraft] = useState({ name: '', color: '#10B981' });
  const [editingPublicCovId, setEditingPublicCovId] = useState(null);
  // Vista previa bajo demanda: el mapa de la agencia arranca limpio y solo sombrea la zona que presiones
  const [previewPublicCovId, setPreviewPublicCovId] = useState(null);
  const [savingAreaCloud, setSavingAreaCloud] = useState(false);
  const [cloudSource, setCloudSource] = useState('');
  const [focusBounds, setFocusBounds] = useState({ points: null, key: 0 });

  // Múltiples bases / puntos de reunión con colores y motorizados asignados
  const [bases, setBases] = useState(() => extractAgencyBases(agency));
  const [selectedBaseId, setSelectedBaseId] = useState(() => extractAgencyBases(agency)[0]?.id || null);
  const [drivers, setDrivers] = useState([]);
  const [baseDraft, setBaseDraft] = useState({ name: '', color: BASE_COLORS[0].hex });

  // Modos seguros y explícitos: 'explore' (solo lectura, por defecto) | 'quote' | 'add_base' | 'draw'
  const [mapMode, setMapMode] = useState('explore');
  const [quoteMode, setQuoteMode] = useState('hub'); // 'hub' | 'a2b'
  const [pickupPoint, setPickupPoint] = useState(null);
  const [quotePoint, setQuotePoint] = useState(null);
  const [routePath, setRoutePath] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [quoting, setQuoting] = useState(false);

  // Recargos rápidos en vivo
  const [activeConditions, setActiveConditions] = useState({ rain: false, night: false, wait: false, contingency: false });
  const [copiedQuote, setCopiedQuote] = useState(false);

  // Capa On-Time en vivo
  const [showLive, setShowLive] = useState(false);
  const [liveTrips, setLiveTrips] = useState([]);

  // Capa de Tiendas Aliadas con prioridad por volumen de pedidos
  const [showStores, setShowStores] = useState(false);
  const [storeDays, setStoreDays] = useState(30); // 1 | 7 | 30
  const [storePriorityFilter, setStorePriorityFilter] = useState('all'); // 'all' | 'high' | 'medium' | 'low' | 'idle'
  const [alliedStores, setAlliedStores] = useState([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [focusCenter, setFocusCenter] = useState(null);

  // Capa de Zonas Calientes Pro (clustering real + inteligencia horaria)
  const [showHotZones, setShowHotZones] = useState(false);
  const [hotZoneCellKm, setHotZoneCellKm] = useState(1.0); // radio de proximidad: 0.6 | 1.0 | 1.8 km
  const [hotZoneStyle, setHotZoneStyle] = useState('both'); // 'halos' | 'hull' | 'both'
  const [hotZoneTimeBand, setHotZoneTimeBand] = useState('all'); // 'all' | 'morning' | 'lunch' | 'evening'
  const [hotZoneIncludeIdle, setHotZoneIncludeIdle] = useState(false);

  // Capa de Medidas / Ejes de referencia por zona
  const [showMeasures, setShowMeasures] = useState(false);
  const [selectedPolygonId, setSelectedPolygonId] = useState(null);
  const [measuringZoneId, setMeasuringZoneId] = useState(null);

  // Dibujo de polígonos (con km extra, lluvia, nocturno y contingencia por zona)
  const makeDefaultZoneDraft = (color = '#2F81F7') => ({
    name: '',
    moto_price: '2.50',
    moto_km_incl: '3',
    moto_extra_per_km: '0.50',
    car_price: '5.00',
    car_km_incl: '3',
    car_extra_per_km: '1.00',
    rain_usd: String(agency?.surcharges?.rain_usd ?? '0.50'),
    night_usd: String(agency?.surcharges?.night_usd ?? '0.50'),
    contingency_usd: String(agency?.surcharges?.contingency_usd ?? '1.00'),
    estimated_min: '25',
    color
  });
  const [drawingPoints, setDrawingPoints] = useState([]);
  const [zoneDraft, setZoneDraft] = useState(() => makeDefaultZoneDraft('#2F81F7'));

  // Buscador de base
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);

  const splitKey = `agency_driver_pct_${agency?.id || 'default'}`;
  const driverPct = (() => {
    try {
      const raw = localStorage.getItem(splitKey);
      if (raw !== null && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
      }
    } catch {}
    return 75;
  })();

  useEffect(() => {
    fetchBcvRate().then(r => { if (r) setBcvRate(r); });
    if (agency?.id) {
      fetchAgencyDrivers(agency.id).then(list => setDrivers(list || [])).catch(() => {});
      // Carga fresca de zonas de cobertura propias de esta agencia (aisladas por agency_id)
      fetchAgencyCoverageAreas(agency.id)
        .then(({ areas, source }) => {
          setPublicCoverage(areas || []);
          setCloudSource(source || '');
        })
        .catch(() => {});
    }
  }, [agency?.id]);

  const activeBase = bases.find(b => String(b.id) === String(selectedBaseId)) || bases[0] || null;
  const activeOrigin = activeBase ? { lat: Number(activeBase.lat), lng: Number(activeBase.lng) } : hub;

  // Poll de viajes en vivo cuando el usuario activa On-Time
  useEffect(() => {
    if (!showLive || !agency?.id) return;
    const loadLive = async () => {
      try {
        const list = await fetchLiveAgencyTracking(agency.id);
        setLiveTrips(list);
      } catch {}
    };
    loadLive();
    const t = setInterval(loadLive, 20000);
    return () => clearInterval(t);
  }, [showLive, agency?.id]);

  // Cargar tiendas aliadas y métricas cuando se activa Tiendas o Zonas Calientes
  useEffect(() => {
    if ((!showStores && !showHotZones) || !agency?.id) return;
    const loadStores = async () => {
      setLoadingStores(true);
      try {
        const list = await fetchAgencyAlliedStoresWithMetrics(agency.id, storeDays);
        setAlliedStores(list);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingStores(false);
      }
    };
    loadStores();
  }, [showStores, showHotZones, storeDays, agency?.id]);

  const hotZones = showHotZones
    ? computeHotZones(alliedStores, {
        clusterRadiusKm: hotZoneCellKm,
        includeIdle: hotZoneIncludeIdle,
        timeBand: hotZoneTimeBand,
        days: storeDays,
        bases
      })
    : [];

  const hotZoneSummary = showHotZones ? computeHotZoneSummary(hotZones) : null;

  const handleConvertHotZoneToPolygon = (zone) => {
    if (!zone?.hullPoints || zone.hullPoints.length < 3) return;
    const baseName = `Zona ${zone.sectorName || `Caliente ${polygons.length + 1}`}`;
    const newPoly = {
      id: `poly-${Date.now()}`,
      name: baseName,
      moto_price: 2.5,
      moto_km_incl: 3,
      moto_extra_per_km: 0.5,
      car_price: 5,
      car_km_incl: 3,
      car_extra_per_km: 1,
      rain_usd: Number(agency?.surcharges?.rain_usd ?? 0.5),
      night_usd: Number(agency?.surcharges?.night_usd ?? 0.5),
      contingency_usd: Number(agency?.surcharges?.contingency_usd ?? 1),
      estimated_min: 25,
      color: zone.level === 'peak' ? '#EA580C' : zone.level === 'hot' ? '#F59E0B' : '#2563EB',
      active: true,
      points: zone.hullPoints
    };
    setPolygons(prev => [...prev, newPoly]);
    setSelectedPolygonId(newPoly.id);
    setShowMeasures(true);
    setFocusCenter({ lat: zone.centroid.lat, lng: zone.centroid.lng });
    toast.success(`"${baseName}" creada en Zonas Dibujadas. Ajusta su tarifa y pulsa Guardar Cobertura.`);
  };

  const handleCreateBaseFromHotZone = (zone) => {
    if (!zone?.centroid) return;
    const nextName = `Base ${zone.sectorName || `Caliente ${bases.length + 1}`}`;
    const newBase = {
      id: `base-${Date.now()}`,
      name: nextName,
      color: '#EA580C',
      lat: zone.centroid.lat,
      lng: zone.centroid.lng,
      driver_ids: []
    };
    setBases(prev => [...prev, newBase]);
    setSelectedBaseId(newBase.id);
    setFocusCenter({ lat: zone.centroid.lat, lng: zone.centroid.lng });
    toast.success(`"${nextName}" agregada en la zona caliente. Asigna motorizados y pulsa Guardar Cobertura.`);
  };

  const filteredStores = alliedStores.filter(s =>
    storePriorityFilter === 'all' || s.priority === storePriorityFilter
  );
  const storesWithGpsCount = alliedStores.filter(s => s.lat != null && s.lng != null).length;
  const storesNoGpsCount = alliedStores.length - storesWithGpsCount;

  const handleQuoteFromStore = (store) => {
    if (store.lat == null || store.lng == null) return;
    setQuoteMode('a2b');
    setMapMode('quote');
    setPickupPoint({ lat: store.lat, lng: store.lng });
    setQuotePoint(null);
    setRouteInfo(null);
    setRoutePath([]);
    setFocusCenter({ lat: store.lat, lng: store.lng });
    toast.success(`Tienda "${store.name}" fijada como recogida (A). Ahora toca el destino ($).`);
  };

  // Calcular cotización derivada reactivamente cuando cambian recargos, anillos o polígonos
  const quoteResult = routeInfo && quotePoint
    ? {
        ...routeInfo,
        ...quoteDeliveryFromConfig({
          point: quotePoint,
          distanceKm: routeInfo.distanceKm,
          maxRadiusKm,
          pricingMode,
          distanceRings: rings,
          coveragePolygons: polygons,
          surcharges: agency?.surcharges || {},
          activeConditions,
          driverPct
        })
      }
    : null;

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const toBs = (usd) => {
    const n = Number(usd);
    if (!bcvRate || !Number.isFinite(n) || n <= 0) return null;
    return `Bs. ${(n * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const runRouteQuote = async (origin, destination) => {
    setQuoting(true);
    try {
      const route = await computeRouteDistance(origin, destination);
      setRouteInfo(route);
      setRoutePath(route.routePath || [origin, destination]);
    } finally {
      setQuoting(false);
    }
  };

  const handleSearch = async () => {
    if (searchQuery.trim().length < 3) return;
    setSearching(true);
    try {
      const list = await searchAddressSuggestions(searchQuery);
      setSuggestions(list);
      if (list.length === 0) toast.error('No se encontraron direcciones en Venezuela.');
    } finally {
      setSearching(false);
    }
  };

  const handlePickSuggestion = async (s) => {
    const coords = await resolveSuggestionCoords(s);
    if (!coords) return toast.error('No se pudo obtener coordenadas.');
    setHub(coords);
    setFocusCenter(null);
    setSuggestions([]);
    setSearchQuery('');
    if (quotePoint && quoteMode === 'hub') runRouteQuote(coords, quotePoint);
    toast.success('Base operativa actualizada.');
  };

  const handleMapClick = async (point) => {
    // En modo Explorar (por defecto) el mapa está bloqueado: no cotiza ni crea puntos por accidente
    if (mapMode === 'explore') {
      return;
    }
    if (mapMode === 'add_base') {
      const nextName = baseDraft.name.trim() || `Base ${bases.length + 1}`;
      const newBase = {
        id: `base-${Date.now()}`,
        name: nextName,
        color: baseDraft.color || BASE_COLORS[bases.length % BASE_COLORS.length].hex,
        lat: point.lat,
        lng: point.lng,
        driver_ids: []
      };
      setBases(prev => [...prev, newBase]);
      setSelectedBaseId(newBase.id);
      setBaseDraft({ name: '', color: BASE_COLORS[(bases.length + 1) % BASE_COLORS.length].hex });
      setMapMode('explore');
      toast.success(`Base "${newBase.name}" fijada. Mapa bloqueado en Explorar.`);
      return;
    }
    if (mapMode === 'draw' || mapMode === 'draw_public_coverage') {
      setDrawingPoints(prev => [...prev, point]);
      return;
    }
    if (mapMode !== 'quote') return;

    if (quoteMode === 'a2b') {
      if (!pickupPoint || (pickupPoint && quotePoint)) {
        setPickupPoint(point);
        setQuotePoint(null);
        setRouteInfo(null);
        setRoutePath([]);
        toast('Ahora toca el destino ($) en el mapa.');
      } else {
        setQuotePoint(point);
        await runRouteQuote(pickupPoint, point);
      }
      return;
    }

    setQuotePoint(point);
    await runRouteQuote(activeOrigin, point);
  };

  const handleClearQuote = () => {
    setPickupPoint(null);
    setQuotePoint(null);
    setRouteInfo(null);
    setRoutePath([]);
  };

  const handleToggleDriverInBase = (baseId, driverId) => {
    const dId = String(driverId);
    setBases(prev => prev.map(b => {
      if (b.id !== baseId) return b;
      const list = Array.isArray(b.driver_ids) ? b.driver_ids.map(String) : [];
      const nextList = list.includes(dId) ? list.filter(x => x !== dId) : [...list, dId];
      return { ...b, driver_ids: nextList };
    }));
  };

  const handleUpdateBaseField = (baseId, field, value) => {
    setBases(prev => prev.map(b => (b.id === baseId ? { ...b, [field]: value } : b)));
  };

  const handleApplyTemplate = (tpl) => {
    setMaxRadiusKm(tpl.maxRadiusKm);
    setRings(tpl.rings.map(r => ({ ...r, id: `${r.id}-${Date.now()}` })));
    if (pricingMode === 'polygons') setPricingMode('hybrid');
    toast.success(`Plantilla "${tpl.label}" aplicada. Pulsa Guardar Cobertura.`);
  };

  const handleFinishPolygon = () => {
    if (drawingPoints.length < 3) return toast.error('Marca al menos 3 puntos en el mapa.');
    if (!zoneDraft.name.trim()) return toast.error('Escribe el nombre del sector.');
    const newPoly = {
      id: `poly-${Date.now()}`,
      name: zoneDraft.name.trim(),
      moto_price: Number(zoneDraft.moto_price) || 0,
      moto_km_incl: Number(zoneDraft.moto_km_incl) || 0,
      moto_extra_per_km: Number(zoneDraft.moto_extra_per_km) || 0,
      car_price: Number(zoneDraft.car_price) || 0,
      car_km_incl: Number(zoneDraft.car_km_incl) || 0,
      car_extra_per_km: Number(zoneDraft.car_extra_per_km) || 0,
      rain_usd: zoneDraft.rain_usd === '' ? null : (Number(zoneDraft.rain_usd) || 0),
      night_usd: zoneDraft.night_usd === '' ? null : (Number(zoneDraft.night_usd) || 0),
      contingency_usd: zoneDraft.contingency_usd === '' ? null : (Number(zoneDraft.contingency_usd) || 0),
      estimated_min: Number(zoneDraft.estimated_min) || 25,
      color: zoneDraft.color || '#2F81F7',
      active: true,
      points: drawingPoints
    };
    setPolygons(prev => [...prev, newPoly]);
    setDrawingPoints([]);
    setZoneDraft(makeDefaultZoneDraft(RING_COLORS[(polygons.length + 1) % RING_COLORS.length]));
    setMapMode('explore');
    toast.success(`Zona "${newPoly.name}" creada. Mapa bloqueado en Explorar.`);
  };

  const handleUpdatePolygonField = (id, field, val) => {
    setPolygons(prev => prev.map(p => (p.id === id ? { ...p, [field]: field === 'name' ? val : (val === '' ? '' : Number(val)) } : p)));
  };

  const handleMeasureZoneRoad = async (poly) => {
    const refBase = findNearestBase(
      { lat: poly.points.reduce((a, b) => a + Number(b.lat), 0) / poly.points.length, lng: poly.points.reduce((a, b) => a + Number(b.lng), 0) / poly.points.length },
      bases
    )?.base || (activeOrigin?.lat ? activeOrigin : null);
    const m = computePolygonMetrics(poly.points, refBase);
    if (!m) return;
    setMeasuringZoneId(poly.id);
    try {
      const [maxRoute, baseRoute] = await Promise.all([
        computeRouteDistance(m.farthestPair[0], m.farthestPair[1]),
        m.basePoint && m.farthestFromBasePoint
          ? computeRouteDistance(m.basePoint, m.farthestFromBasePoint)
          : Promise.resolve(null)
      ]);
      setPolygons(prev => prev.map(p => (p.id === poly.id ? {
        ...p,
        road_max_km: maxRoute?.distanceKm ?? null,
        road_from_base_km: baseRoute?.distanceKm ?? null,
        road_provider: maxRoute?.provider || 'estimate'
      } : p)));
      setSelectedPolygonId(poly.id);
      setShowMeasures(true);
      toast.success(`Medición vial lista (${maxRoute?.provider === 'google' ? 'Google Routes' : maxRoute?.provider === 'osrm' ? 'OSRM Vial' : 'Estimado'}): máx. ${maxRoute?.distanceKm ?? m.maxSpanKm} km.`);
    } catch {
      toast.error('No se pudo calcular la ruta vial real.');
    } finally {
      setMeasuringZoneId(null);
    }
  };

  const handleFocusZoneAxes = (poly) => {
    const m = computePolygonMetrics(poly.points, activeOrigin);
    setSelectedPolygonId(poly.id);
    setShowMeasures(true);
    if (m?.centroid) {
      setFocusCenter({ lat: m.centroid.lat, lng: m.centroid.lng });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddRing = () => {
    const lastMax = rings.length > 0 ? Math.max(...rings.map(r => Number(r.max_km) || 0)) : 0;
    const nextMax = lastMax + 3;
    setRings(prev => [
      ...prev,
      {
        id: `ring-${Date.now()}`,
        label: `Anillo ${prev.length + 1}`,
        min_km: lastMax,
        max_km: nextMax,
        moto_price: Number(((rings[rings.length - 1]?.moto_price || 2) + 1.5).toFixed(2)),
        car_price: Number(((rings[rings.length - 1]?.car_price || 4) + 2.5).toFixed(2)),
        color: RING_COLORS[prev.length % RING_COLORS.length]
      }
    ]);
    if (nextMax > maxRadiusKm) setMaxRadiusKm(nextMax);
  };

  const handleUpdateRing = (idx, field, val) => {
    setRings(prev => prev.map((r, i) => (i === idx ? { ...r, [field]: field === 'label' || field === 'color' ? val : Number(val) } : r)));
  };

  const handleCopyQuote = () => {
    if (!quoteResult || !quoteResult.inCoverage) return;
    const origin = quoteMode === 'a2b' && pickupPoint ? pickupPoint : hub;
    const lines = [
      `🚚 *COTIZACIÓN DE ENVÍO — ${agency?.name || 'AXONMARKET'}*`,
      `📍 ${quoteResult.tier.label} (${quoteResult.distanceKm} km)`,
      `━━━━━━━━━━━━━━━━━━`,
      `🏍️ *Moto:* $${quoteResult.motoPrice.toFixed(2)} USD${toBs(quoteResult.motoPrice) ? ` (${toBs(quoteResult.motoPrice)})` : ''} · ~${quoteResult.motoDurationMin || quoteResult.durationMin} min${quoteResult.motoExtraKmCharge > 0 ? ` (incl. +$${quoteResult.motoExtraKmCharge.toFixed(2)} por ${quoteResult.motoExtraDist} km extra)` : ''}`,
      `🚗 *Carro:* $${quoteResult.carPrice.toFixed(2)} USD${toBs(quoteResult.carPrice) ? ` (${toBs(quoteResult.carPrice)})` : ''} · ~${quoteResult.carDurationMin || quoteResult.durationMin} min${quoteResult.carExtraKmCharge > 0 ? ` (incl. +$${quoteResult.carExtraKmCharge.toFixed(2)} por ${quoteResult.carExtraDist} km extra)` : ''}`,
      ...(quoteResult.extrasList.length > 0 ? [`➕ Incluye: ${quoteResult.extrasList.map(e => `${e.label} (+$${e.amount.toFixed(2)})`).join(', ')}`] : []),
      `🗺️ Origen: https://maps.google.com/?q=${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`,
      `🏁 Destino: https://maps.google.com/?q=${quotePoint.lat.toFixed(5)},${quotePoint.lng.toFixed(5)}`
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedQuote(true);
    toast.success('Cotización copiada para WhatsApp.');
    setTimeout(() => setCopiedQuote(false), 2500);
  };

  const handleFinishPublicCoverage = async () => {
    if (drawingPoints.length < 3) {
      toast.error('Coloca al menos 3 pines en el mapa para cerrar y sombrear tu zona.');
      return;
    }
    const cleanPoints = drawingPoints.map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lng) }));
    let targetArea;
    let nextList;

    if (editingPublicCovId) {
      const updatedName = publicCovDraft.name.trim() || 'Área de cobertura';
      const existing = publicCoverage.find(a => a.id === editingPublicCovId);
      targetArea = {
        ...(existing || {}),
        id: editingPublicCovId,
        name: updatedName,
        color: publicCovDraft.color || existing?.color || '#10B981',
        visible: existing ? existing.visible !== false : true,
        points: cleanPoints
      };
      nextList = publicCoverage.map(a => (a.id === editingPublicCovId ? targetArea : a));
    } else {
      const areaName = publicCovDraft.name.trim() || `Cobertura ${publicCoverage.length + 1}`;
      targetArea = {
        id: `pubcov-${agency?.id ? String(agency.id).slice(0, 8) : 'ag'}-${Date.now()}`,
        name: areaName,
        color: publicCovDraft.color || '#10B981',
        visible: true,
        points: cleanPoints
      };
      nextList = [...publicCoverage, targetArea];
    }

    setPublicCoverage(nextList);
    setEditingPublicCovId(null);
    setPreviewPublicCovId(null);
    setDrawingPoints([]);
    setPublicCovDraft({ name: '', color: '#10B981' });
    setMapMode('explore');

    if (agency?.id) {
      setSavingAreaCloud(true);
      try {
        const res = await upsertAgencyCoverageArea(agency.id, targetArea, nextList);
        setCloudSource(res.savedTo || 'cloud');
        toast.success(`"${targetArea.name}" guardada en la nube. Toca el ojo para verla en tu mapa.`);
      } catch (err) {
        toast.error('Error guardando zona en la nube: ' + (err.message || err));
      } finally {
        setSavingAreaCloud(false);
      }
    }
  };

  const handleEditPublicCoveragePins = (area) => {
    setEditingPublicCovId(area.id);
    setPublicCovDraft({ name: area.name || '', color: area.color || '#10B981' });
    setDrawingPoints(Array.isArray(area.points) ? area.points.map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lng) })) : []);
    setMapMode('draw_public_coverage');
    const m = computePolygonMetrics(area.points);
    if (m?.center) setFocusCenter({ lat: m.center.lat, lng: m.center.lng });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('Arrastra los pines, agrega nuevos o clic derecho para quitar.');
  };

  const handleSave = async () => {
    if (!agency?.id) return;
    setSaving(true);
    try {
      const updated = await saveAgencyCoverage(agency.id, {
        hub_lat: activeOrigin.lat,
        hub_lng: activeOrigin.lng,
        hub_address: activeBase?.name || hub.address,
        max_radius_km: maxRadiusKm,
        pricing_mode: pricingMode,
        distance_rings: rings,
        coverage_polygons: polygons,
        public_coverage: publicCoverage,
        bases,
        working_hours: agency?.working_hours || {}
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      toast.success('Alcance y tarifas por zona guardados.');
    } catch (err) {
      toast.error('Error guardando cobertura: ' + (err.message || 'Verifica supabase/fase_agency_coverage.sql'));
    } finally {
      setSaving(false);
    }
  };

  const onTimeCount = liveTrips.filter(t => t.slaStatus === 'on_time').length;
  const lateCount = liveTrips.filter(t => t.slaStatus === 'late').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <MapPin size={24} className="text-blue-500" />
            <span>Torre Logística: Alcance y Rutas</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Rutas reales calle por calle, precios Moto/Carro, zonas personalizadas y control <b>On-Time</b>.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          <span>Guardar Cobertura</span>
        </button>
      </div>

      {/* Panel principal del mapa */}
      <div className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 ${card}`}>
        {/* Row 1: Buscador amplio + Modos principales */}
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  placeholder="Buscar base o sector (ej. Fundacagua, Turmero)..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleSearch(); } }}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border text-sm focus:outline-none ${input}`}
                />
              </div>
              <button type="button" onClick={handleSearch} disabled={searching} className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer shrink-0 ${sub}`}>
                {searching ? <Loader2 size={14} className="animate-spin" /> : 'Buscar'}
              </button>
            </div>
            {suggestions.length > 0 && (
              <div className={`absolute left-0 right-0 mt-1.5 rounded-xl border shadow-xl z-50 overflow-hidden ${card}`}>
                {suggestions.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handlePickSuggestion(s)}
                    className={`w-full text-left px-3.5 py-2.5 text-xs border-b last:border-b-0 cursor-pointer ${isDark ? 'border-[#30363D] hover:bg-[#262C36]' : 'border-[#E5E9F0] hover:bg-[#EBEEF2]'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 shrink-0">
            {[
              { id: 'explore', label: 'Explorar', icon: Lock },
              { id: 'quote', label: 'Cotizar', icon: Navigation },
              { id: 'add_base', label: '+ Base', icon: MapPin },
              { id: 'draw', label: 'Dibujar Zona', icon: Pentagon },
              { id: 'draw_public_coverage', label: 'Cobertura Pública', icon: ShieldCheck }
            ].map(({ id, label, icon: Icon }) => {
              const active = mapMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    const nextMode = (active && id !== 'explore') ? 'explore' : id;
                    setMapMode(nextMode);
                    if (nextMode === 'quote') { setQuoteMode('hub'); setPickupPoint(null); }
                    if (nextMode !== 'draw' && nextMode !== 'draw_public_coverage') {
                      setDrawingPoints([]);
                      setEditingPublicCovId(null);
                    }
                    if (nextMode === 'draw_public_coverage') {
                      setDrawingPoints([]);
                      setEditingPublicCovId(null);
                      toast('Coloca pines en el borde de tu zona real. Toca el pin 1 para cerrarla.');
                    }
                    if (nextMode === 'add_base') toast('Elige nombre y color, luego toca el mapa para fijar el puntero.');
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                    active
                      ? (id === 'explore'
                          ? 'bg-slate-800 text-white border-slate-700'
                          : id === 'draw_public_coverage'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-[#2F81F7] text-white border-[#2F81F7]')
                      : (id === 'draw_public_coverage'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : sub)
                  }`}
                >
                  <Icon size={14} /> <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Capas del mapa + Recargos rápidos */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowMeasures(v => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                showMeasures ? 'bg-indigo-600 text-white border-indigo-600' : sub
              }`}
              title="Mostrar ejes Largo/Ancho y distancia desde tu base"
            >
              <Ruler size={13} />
              <span>Medidas</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHotZones(v => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                showHotZones ? 'bg-orange-600 text-white border-orange-600' : sub
              }`}
              title="Detectar zonas calientes por proximidad real y rotación de pedidos"
            >
              <Flame size={13} />
              <span>Zonas Calientes</span>
            </button>
            <button
              type="button"
              onClick={() => setShowStores(v => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                showStores ? 'bg-blue-600 text-white border-blue-600' : sub
              }`}
            >
              <Store size={13} />
              <span>Tiendas</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLive(v => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                showLive ? 'bg-emerald-600 text-white border-emerald-600' : sub
              }`}
            >
              <Radio size={13} className={showLive ? 'animate-pulse' : ''} />
              <span>En Vivo</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'rain', icon: CloudRain, label: 'Lluvia' },
              { key: 'night', icon: Moon, label: 'Nocturno' },
              { key: 'wait', icon: Clock, label: 'Espera' },
              { key: 'contingency', icon: AlertTriangle, label: 'Contingencia' }
            ].map(({ key, icon: Icon, label }) => {
              const on = activeConditions[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveConditions(prev => ({ ...prev, [key]: !prev[key] }))}
                  className={`px-2.5 py-1.5 rounded-lg border font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    on ? 'bg-blue-500/15 text-blue-500 border-blue-500/40' : `${sub} ${muted}`
                  }`}
                >
                  <Icon size={12} /> <span>{label}</span>
                </button>
              );
            })}
            <span className={`text-[11px] font-mono px-2 py-1 rounded-lg border ${sub} ${muted}`}>
              {hasGoogleMapsKey() ? 'Google Routes' : 'OSRM Vial'}
            </span>
          </div>
        </div>

        {/* Row 3 UNIFICADA: filtros compartidos para Zonas Calientes y Tiendas (cero barras duplicadas) */}
        {(showHotZones || showStores) && (
          <div className={`border rounded-xl px-3.5 py-2.5 space-y-2 text-xs ${showHotZones ? 'border-orange-500/35 bg-orange-500/5' : sub}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold flex items-center gap-1.5 mr-1 text-orange-600 dark:text-orange-400">
                  {showHotZones ? <Flame size={13} /> : <Store size={13} />}
                  {loadingStores
                    ? 'Analizando...'
                    : `${showHotZones ? `${hotZones.length} zona(s)` : ''}${showHotZones && showStores ? ' · ' : ''}${showStores ? `${storesWithGpsCount} tienda(s)` : ''}`}
                </span>
                {[
                  { d: 1, label: 'Hoy' },
                  { d: 7, label: '7d' },
                  { d: 30, label: '30d' }
                ].map(p => (
                  <button
                    key={p.d}
                    type="button"
                    onClick={() => setStoreDays(p.d)}
                    className={`px-2 py-1 rounded-lg font-bold cursor-pointer border ${storeDays === p.d ? 'bg-orange-600 text-white border-orange-600' : `${card} ${muted}`}`}
                  >
                    {p.label}
                  </button>
                ))}
                {showHotZones && (
                  <label className={`ml-1 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border cursor-pointer ${card}`}>
                    <input
                      type="checkbox"
                      checked={hotZoneIncludeIdle}
                      onChange={e => setHotZoneIncludeIdle(e.target.checked)}
                      className="accent-orange-600 w-3.5 h-3.5"
                    />
                    <span className="font-semibold">Incluir sin pedidos</span>
                  </label>
                )}
              </div>

              {showStores && (
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: 'all', label: 'Todas' },
                    { id: 'high', label: 'Alta' },
                    { id: 'medium', label: 'Media' },
                    { id: 'low', label: 'Baja' }
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStorePriorityFilter(f.id)}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer border ${
                        storePriorityFilter === f.id ? 'bg-blue-600 text-white border-blue-600' : `${card} ${muted}`
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showHotZones && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-orange-500/20">
                <div className="flex flex-wrap items-center gap-1">
                  <span className={`text-[10px] font-bold uppercase mr-1 ${muted}`}>Franja:</span>
                  {TIME_BANDS.map(tb => (
                    <button
                      key={tb.id}
                      type="button"
                      onClick={() => setHotZoneTimeBand(tb.id)}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer border ${hotZoneTimeBand === tb.id ? 'bg-indigo-600 text-white border-indigo-600' : `${card} ${muted}`}`}
                      title={tb.sub || '24 horas'}
                    >
                      {tb.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className={`text-[10px] font-bold uppercase ${muted}`}>Radio:</span>
                  {[
                    { k: 0.6, label: '0.6 km' },
                    { k: 1.0, label: '1.0 km' },
                    { k: 1.8, label: '1.8 km' }
                  ].map(sz => (
                    <button
                      key={sz.k}
                      type="button"
                      onClick={() => setHotZoneCellKm(sz.k)}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer border ${hotZoneCellKm === sz.k ? 'bg-slate-800 text-white border-slate-700' : `${card} ${muted}`}`}
                    >
                      {sz.label}
                    </button>
                  ))}
                  <span className={`text-[10px] font-bold uppercase ml-1 ${muted}`}>Vista:</span>
                  {[
                    { id: 'halos', label: 'Calor' },
                    { id: 'hull', label: 'Envolvente' },
                    { id: 'both', label: 'Ambos' }
                  ].map(st => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setHotZoneStyle(st.id)}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer border ${hotZoneStyle === st.id ? 'bg-amber-600 text-white border-amber-600' : `${card} ${muted}`}`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Barra de estado En Vivo On-Time */}
        {showLive && (
          <div className={`border rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
            <span className="font-bold flex items-center gap-2">
              <Radio size={14} className="text-emerald-500 animate-pulse" />
              {liveTrips.length} viaje(s) activos · <span className="text-emerald-500">{onTimeCount} a tiempo</span>
              {lateCount > 0 && <span className="text-red-500">· {lateCount} retrasado(s)</span>}
            </span>
            <span className={muted}>Los pines aparecen cuando el chofer comparte GPS por Telegram.</span>
          </div>
        )}

        {/* Indicador explícito de herramienta activa + botón rápido Terminar/Bloquear */}
        {mapMode !== 'explore' ? (
          <div className="border border-blue-500/40 bg-blue-500/10 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-blue-600 dark:text-blue-400">
              {mapMode === 'quote' && 'Modo activo: Cotizar — toca el mapa para calcular la ruta.'}
              {mapMode === 'add_base' && 'Modo activo: Colocar / mover Bases — toca el mapa o arrastra un puntero.'}
              {mapMode === 'draw' && 'Modo activo: Dibujar Zona Tarifada — marca los vértices en el mapa.'}
              {mapMode === 'draw_public_coverage' && 'Modo activo: Cobertura Pública Sombreada — marca el contorno exacto donde SÍ entregas.'}
            </span>
            <button
              type="button"
              onClick={() => { setMapMode('explore'); setDrawingPoints([]); setEditingPublicCovId(null); }}
              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Lock size={12} /> Terminar y Bloquear
            </button>
          </div>
        ) : (
          <div className={`border rounded-xl px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${sub} ${muted}`}>
            <span className="flex items-center gap-1.5">
              <Lock size={12} /> Mapa protegido en modo <b>Explorar</b> (no cotiza ni mueve bases por accidente).
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {previewPublicCovId && (() => {
                const pv = publicCoverage.find(a => a.id === previewPublicCovId);
                if (!pv) return null;
                return (
                  <button
                    type="button"
                    onClick={() => setPreviewPublicCovId(null)}
                    className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <X size={12} /> Ocultar "{pv.name}"
                  </button>
                );
              })()}
              {(quotePoint || routePath.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearQuote}
                  className="font-bold text-blue-500 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <X size={12} /> Limpiar ruta
                </button>
              )}
            </div>
          </div>
        )}

        {/* Barra contextual para crear nueva Base / Punto de Reunión */}
        {mapMode === 'add_base' && (
          <div className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 ${sub}`}>
            <input
              type="text"
              placeholder="Nombre del punto (ej. Plaza Bolívar, CC Cagua)"
              value={baseDraft.name}
              onChange={e => setBaseDraft(prev => ({ ...prev, name: e.target.value }))}
              className={`flex-1 px-3 py-2 rounded-lg border text-xs ${input}`}
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-[11px] font-bold ${muted}`}>Color:</span>
              {BASE_COLORS.map(c => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setBaseDraft(prev => ({ ...prev, color: c.hex }))}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${baseDraft.color === c.hex ? 'scale-115 ring-2 ring-offset-1 ring-blue-500' : 'opacity-80 hover:opacity-100'}`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                />
              ))}
            </div>
            <span className="text-[11px] font-bold text-blue-500 shrink-0">
              👆 Haz clic en el mapa para fijar
            </span>
          </div>
        )}

        {/* Barra contextual para trazar o editar Cobertura Pública con pines */}
        {mapMode === 'draw_public_coverage' && (
          <div className="border border-emerald-500/40 bg-emerald-500/10 rounded-xl p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-4">
                <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${muted}`}>
                  {editingPublicCovId ? 'Editando área sombreada' : 'Nombre del área sombreada'}
                </label>
                <input
                  type="text"
                  placeholder="Ej. Cagua y Santa Cruz, Todo Turmero..."
                  value={publicCovDraft.name}
                  onChange={e => setPublicCovDraft(prev => ({ ...prev, name: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border text-xs ${input}`}
                />
              </div>
              <div className="sm:col-span-3 flex items-center gap-1.5 pb-1.5">
                <span className={`text-[10px] font-bold uppercase ${muted}`}>Color:</span>
                {['#10B981', '#2F81F7', '#0891B2', '#7C3AED', '#D97706'].map(hex => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setPublicCovDraft(prev => ({ ...prev, color: hex }))}
                    className={`w-5 h-5 rounded-full cursor-pointer ${publicCovDraft.color === hex ? 'ring-2 ring-offset-1 ring-emerald-500 scale-110' : 'opacity-75'}`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrawingPoints(p => p.slice(0, -1))}
                disabled={drawingPoints.length === 0}
                className={`sm:col-span-2 px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 ${card}`}
              >
                <Undo2 size={13} /> Atrás ({drawingPoints.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawingPoints([])}
                disabled={drawingPoints.length === 0}
                className={`sm:col-span-1 px-2 py-2 rounded-lg border text-xs font-bold flex items-center justify-center cursor-pointer disabled:opacity-40 ${card}`}
                title="Limpiar todos los pines"
              >
                <Trash2 size={13} />
              </button>
              <button
                type="button"
                onClick={handleFinishPublicCoverage}
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {editingPublicCovId ? 'Actualizar' : 'Cerrar Área'}
              </button>
            </div>
            <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${muted}`}>
              <span>
                📍 Coloca pines numerados en las esquinas de tu zona · <b>arrastra</b> cualquier pin para ajustar · <b>clic derecho</b> lo borra · <b>toca el pin 1</b> para cerrar.
              </span>
              {drawingPoints.length >= 3 && (() => {
                const m = computePolygonMetrics(drawingPoints);
                return m ? <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">Área: {m.areaKm2} km² · Perím: {m.perimeterKm} km</span> : null;
              })()}
            </div>
          </div>
        )}

        {/* Barra contextual dibujo de zona con etiquetas claras, km extra y contingencias */}
        {mapMode === 'draw' && (
          <div className={`border rounded-xl p-3 space-y-2.5 ${sub}`}>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-8">
                <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${muted}`}>Nombre de la zona</label>
                <input type="text" placeholder="Ej. Fundacagua, La Segundera..." value={zoneDraft.name} onChange={e => setZoneDraft({ ...zoneDraft, name: e.target.value })} className={`w-full px-3 py-2 rounded-lg border text-xs ${input}`} />
              </div>
              <button type="button" onClick={() => setDrawingPoints(p => p.slice(0, -1))} disabled={drawingPoints.length === 0} className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 ${card}`}>
                <Undo2 size={13} /> Atrás ({drawingPoints.length})
              </button>
              <button type="button" onClick={handleFinishPolygon} className="sm:col-span-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                Cerrar Zona
              </button>
            </div>

            {/* Resumen de medidas en vivo mientras se traza el polígono */}
            {drawingPoints.length >= 2 && (() => {
              const approxC = {
                lat: drawingPoints.reduce((a, b) => a + Number(b.lat), 0) / drawingPoints.length,
                lng: drawingPoints.reduce((a, b) => a + Number(b.lng), 0) / drawingPoints.length
              };
              const refBase = findNearestBase(approxC, bases)?.base || (activeOrigin?.lat ? activeOrigin : null);
              const m = computePolygonMetrics(drawingPoints, refBase);
              if (!m) return null;
              const motoIncl = Number(zoneDraft.moto_km_incl) || 0;
              const warnSpan = m.maxSpanKm > motoIncl && motoIncl > 0;
              return (
                <div className={`border rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${card}`}>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono font-bold">
                    <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-500">Largo (N–S): {m.northSouthKm} km</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500">Ancho (E–O): {m.eastWestKm} km</span>
                    <span className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-500">Punta a punta: {m.maxSpanKm} km</span>
                    {drawingPoints.length >= 3 && (
                      <>
                        <span className={`px-2 py-0.5 rounded border ${sub}`}>Área: {m.areaKm2} km²</span>
                        <span className={`px-2 py-0.5 rounded border ${sub}`}>Perím: {m.perimeterKm} km</span>
                      </>
                    )}
                    {m.fromBaseKm !== null && (
                      <span className={`px-2 py-0.5 rounded border ${sub}`}>Desde tu base: {m.fromBaseKm} km</span>
                    )}
                  </div>
                  {warnSpan && (
                    <span className="text-amber-500 font-bold text-[10px] flex items-center gap-1">
                      <AlertTriangle size={12} /> Zona mide {m.maxSpanKm} km (sug. ≥ {m.maxSpanKm.toFixed(1)} km incl.)
                    </span>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              {/* Tarifa Moto */}
              <div className={`border rounded-lg p-2 space-y-1.5 ${card}`}>
                <div className="text-[10px] font-black uppercase tracking-wider text-blue-500 flex items-center gap-1">
                  <Bike size={12} /> Moto
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Base $</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.moto_price} onChange={e => setZoneDraft({ ...zoneDraft, moto_price: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Km incl.</label>
                    <input type="number" step="0.5" min="0" value={zoneDraft.moto_km_incl} onChange={e => setZoneDraft({ ...zoneDraft, moto_km_incl: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Extra $/km</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.moto_extra_per_km} onChange={e => setZoneDraft({ ...zoneDraft, moto_extra_per_km: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                </div>
              </div>

              {/* Tarifa Carro */}
              <div className={`border rounded-lg p-2 space-y-1.5 ${card}`}>
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-500 flex items-center gap-1">
                  <Car size={12} /> Carro
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Base $</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.car_price} onChange={e => setZoneDraft({ ...zoneDraft, car_price: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Km incl.</label>
                    <input type="number" step="0.5" min="0" value={zoneDraft.car_km_incl} onChange={e => setZoneDraft({ ...zoneDraft, car_km_incl: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Extra $/km</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.car_extra_per_km} onChange={e => setZoneDraft({ ...zoneDraft, car_extra_per_km: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                </div>
              </div>

              {/* Recargos / Contingencias */}
              <div className={`border rounded-lg p-2 space-y-1.5 ${card}`}>
                <div className="text-[10px] font-black uppercase tracking-wider text-amber-500 flex items-center gap-1">
                  <AlertTriangle size={12} /> Recargos / Contingencia
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Lluvia $</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.rain_usd} onChange={e => setZoneDraft({ ...zoneDraft, rain_usd: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Nocturno $</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.night_usd} onChange={e => setZoneDraft({ ...zoneDraft, night_usd: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                  <div>
                    <label className={`block text-[9px] font-bold mb-0.5 ${muted}`}>Conting. $</label>
                    <input type="number" step="0.10" min="0" value={zoneDraft.contingency_usd} onChange={e => setZoneDraft({ ...zoneDraft, contingency_usd: e.target.value })} className={`w-full px-2 py-1 rounded border text-xs font-mono ${input}`} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mapa Dual con Ruta Real + Punteros de Bases de Colores + Leyenda Flotante */}
        <CoverageMapCanvas
          hub={activeOrigin}
          bases={bases}
          selectedBaseId={selectedBaseId}
          drivers={drivers}
          maxRadiusKm={maxRadiusKm}
          rings={rings}
          polygons={polygons}
          drawingPoints={drawingPoints}
          pickupPoint={pickupPoint}
          quotePoint={quotePoint}
          routePath={routePath}
          quoteMode={quoteMode}
          liveTrips={liveTrips}
          showLive={showLive}
          alliedStores={filteredStores}
          showStores={showStores}
          hotZones={hotZones}
          showHotZones={showHotZones}
          hotZoneStyle={hotZoneStyle}
          showMeasures={showMeasures}
          selectedPolygonId={selectedPolygonId}
          focusCenter={focusCenter}
          focusBoundsPoints={focusBounds.points}
          focusBoundsKey={focusBounds.key}
          pricingMode={pricingMode}
          publicCoverage={
            previewPublicCovId && previewPublicCovId !== editingPublicCovId
              ? publicCoverage
                  .filter(a => a.id === previewPublicCovId)
                  .map(a => ({ ...a, visible: true }))
              : []
          }
          drawingColor={mapMode === 'draw_public_coverage' ? (publicCovDraft.color || '#10B981') : (zoneDraft.color || '#2F81F7')}
          onDrawingPointDrag={(idx, pt) => setDrawingPoints(prev => prev.map((p, i) => (i === idx ? pt : p)))}
          onDrawingPointRemove={(idx) => setDrawingPoints(prev => prev.filter((_, i) => i !== idx))}
          onCloseDrawing={() => {
            if (mapMode === 'draw_public_coverage') handleFinishPublicCoverage();
            else if (mapMode === 'draw') handleFinishPolygon();
          }}
          mapMode={mapMode}
          isDark={isDark}
          onMapClick={handleMapClick}
          onQuoteFromStore={handleQuoteFromStore}
          onCreateBaseFromHotZone={handleCreateBaseFromHotZone}
          onConvertHotZoneToPolygon={handleConvertHotZoneToPolygon}
          onPolygonSelect={(id) => { setSelectedPolygonId(id); setShowMeasures(true); }}
          onCloseMeasures={() => setShowMeasures(false)}
          draftKmIncl={zoneDraft.moto_km_incl}
          onBaseSelect={(id) => setSelectedBaseId(id)}
          onBaseDrag={(id, p) => {
            setBases(prev => prev.map(b => (b.id === id ? { ...b, lat: p.lat, lng: p.lng } : b)));
            if (quotePoint && quoteMode === 'hub' && String(id) === String(selectedBaseId)) {
              runRouteQuote(p, quotePoint);
            }
          }}
          onPickupDrag={(p) => { setPickupPoint(p); if (quotePoint) runRouteQuote(p, quotePoint); }}
          onQuoteDrag={(p) => { setQuotePoint(p); runRouteQuote(quoteMode === 'a2b' && pickupPoint ? pickupPoint : activeOrigin, p); }}
        />

        {/* Tarjeta Ejecutiva Comparativa Moto vs Carro */}
        {quoting && (
          <div className={`border rounded-xl p-3 text-xs flex items-center gap-2 ${sub}`}>
            <Loader2 size={14} className="animate-spin text-blue-500" />
            Trazando ruta vial real y calculando tarifas Moto / Carro...
          </div>
        )}

        {!quoting && quoteResult && (
          <div className={`border rounded-2xl p-4 space-y-3 ${quoteResult.inCoverage ? card : 'bg-amber-500/10 border-amber-500/30'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${quoteResult.tier.badgeClass}`}>
                  {quoteResult.tier.label}
                </span>
                <span className="text-xs font-bold">{quoteResult.label}</span>
                <span className={`text-xs font-mono ${muted}`}>
                  · {quoteResult.distanceKm} km ({quoteResult.provider === 'google-routes' ? 'Google Routes' : quoteResult.provider === 'osrm' ? 'OSRM calle real' : 'estimado'})
                </span>
              </div>
              {quoteResult.inCoverage && (
                <button
                  type="button"
                  onClick={handleCopyQuote}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${sub}`}
                >
                  {copiedQuote ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  <span>{copiedQuote ? 'Copiado' : 'Copiar WhatsApp'}</span>
                </button>
              )}
            </div>

            {quoteResult.inCoverage ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Columna Moto */}
                <div className={`border rounded-xl p-3.5 space-y-1.5 ${sub}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-blue-500 flex items-center gap-1.5">
                      <Bike size={15} /> MOTO · ~{quoteResult.motoDurationMin || quoteResult.durationMin} min
                    </span>
                    <span className="text-lg font-black font-mono">${quoteResult.motoPrice.toFixed(2)}</span>
                  </div>
                  <div className={`flex items-center justify-between text-[11px] ${muted}`}>
                    <span>
                      Base ${quoteResult.motoBase.toFixed(2)}
                      {quoteResult.motoExtraKmCharge > 0 ? ` + ${quoteResult.motoExtraDist}km ($${quoteResult.motoExtraKmCharge.toFixed(2)})` : ''}
                      {quoteResult.extraTotal > 0 ? ` + Extras $${quoteResult.extraTotal.toFixed(2)}` : ''}
                    </span>
                    <span className="font-mono">{toBs(quoteResult.motoPrice) || 'USD'}</span>
                  </div>
                  <div className={`text-[10px] pt-1.5 border-t flex justify-between ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <span>Chofer ({quoteResult.driverPct}%): <b>${quoteResult.motoDriverPay.toFixed(2)}</b></span>
                    <span>Agencia: <b className="text-emerald-500">${quoteResult.motoAgencyKeep.toFixed(2)}</b></span>
                  </div>
                </div>

                {/* Columna Carro */}
                <div className={`border rounded-xl p-3.5 space-y-1.5 ${sub}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-emerald-500 flex items-center gap-1.5">
                      <Car size={15} /> CARRO · ~{quoteResult.carDurationMin || quoteResult.durationMin} min
                    </span>
                    <span className="text-lg font-black font-mono">${quoteResult.carPrice.toFixed(2)}</span>
                  </div>
                  <div className={`flex items-center justify-between text-[11px] ${muted}`}>
                    <span>
                      Base ${quoteResult.carBase.toFixed(2)}
                      {quoteResult.carExtraKmCharge > 0 ? ` + ${quoteResult.carExtraDist}km ($${quoteResult.carExtraKmCharge.toFixed(2)})` : ''}
                      {quoteResult.extraTotal > 0 ? ` + Extras $${quoteResult.extraTotal.toFixed(2)}` : ''}
                    </span>
                    <span className="font-mono">{toBs(quoteResult.carPrice) || 'USD'}</span>
                  </div>
                  <div className={`text-[10px] pt-1.5 border-t flex justify-between ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <span>Chofer ({quoteResult.driverPct}%): <b>${quoteResult.carDriverPay.toFixed(2)}</b></span>
                    <span>Agencia: <b className="text-emerald-500">${quoteResult.carAgencyKeep.toFixed(2)}</b></span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs flex items-center gap-1.5 text-amber-500 font-bold">
                <AlertTriangle size={14} /> {quoteResult.tier.advice}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Ranking de Zonas Calientes Pro (estilo Yummy / Uber) */}
      {showHotZones && (
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <Flame size={16} className="text-orange-500" />
                <span>Inteligencia de Zonas Calientes ({hotZones.length})</span>
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Agrupación real por proximidad ({hotZoneCellKm} km) · {storeDays === 1 ? 'Hoy' : `últimos ${storeDays} días`}
                {hotZoneTimeBand !== 'all' ? ` · ${TIME_BANDS.find(b => b.id === hotZoneTimeBand)?.label || ''}` : ''}.
              </p>
            </div>
            {hotZoneSummary && hotZones.length > 0 && (
              <div className="flex flex-wrap gap-2 text-[11px]">
                {hotZoneSummary.coveredOrdersPct !== null && (
                  <span className={`px-2.5 py-1 rounded-lg border font-bold ${hotZoneSummary.coveredOrdersPct >= 70 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'}`}>
                    Cobertura de flota: {hotZoneSummary.coveredOrdersPct}%
                  </span>
                )}
                {hotZoneSummary.uncoveredCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg border font-bold bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30">
                    {hotZoneSummary.uncoveredCount} sin base cerca
                  </span>
                )}
                {hotZoneSummary.globalPeakWindow && (
                  <span className={`px-2.5 py-1 rounded-lg border font-bold ${sub}`}>
                    ⏰ Pico: {hotZoneSummary.globalPeakWindow}
                  </span>
                )}
              </div>
            )}
          </div>

          {loadingStores ? (
            <div className="py-6 text-center"><Loader2 size={22} className="animate-spin mx-auto text-orange-500" /></div>
          ) : hotZones.length === 0 ? (
            <div className={`border border-dashed rounded-xl py-6 px-4 text-center text-xs space-y-2 ${sub} ${muted}`}>
              <p>Aún no hay pedidos con ubicación GPS para sombrear zonas calientes en este período/franja.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {hotZoneTimeBand !== 'all' && (
                  <button type="button" onClick={() => setHotZoneTimeBand('all')} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer">
                    Ver todo el día
                  </button>
                )}
                {storeDays < 30 && (
                  <button type="button" onClick={() => setStoreDays(30)} className="px-3 py-1.5 rounded-lg bg-orange-600 text-white font-bold cursor-pointer">
                    Ver últimos 30 días
                  </button>
                )}
                {!hotZoneIncludeIdle && (
                  <button type="button" onClick={() => setHotZoneIncludeIdle(true)} className={`px-3 py-1.5 rounded-lg border font-bold cursor-pointer ${card}`}>
                    Incluir sin pedidos
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {hotZones.map(z => {
                const meta = HOT_ZONE_META[z.level] || HOT_ZONE_META.warm;
                return (
                  <div key={z.id} className={`border rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${sub}`}>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-sm truncate">🔥 {z.sectorName}</span>
                        <div className="flex items-center gap-1.5">
                          {z.trendPct !== null && (
                            <span className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded ${z.trendPct >= 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-500/15 text-slate-500'}`}>
                              {z.trendPct >= 0 ? `▲ +${z.trendPct}%` : `▼ ${z.trendPct}%`}
                            </span>
                          )}
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                      </div>
                      <p className={`text-[11px] ${muted}`}>
                        <b>{z.ordersTotal}</b> pedido(s) · <b>{z.storesCount}</b> comercio(s) · 🛵 Sug. <b>{z.recommendedDrivers} moto(s)</b>
                      </p>
                      {z.peakWindow && (
                        <p className={`text-[11px] ${muted}`}>
                          ⏰ Hora pico estimada: <b>{z.peakWindow}</b> (UTC-4)
                        </p>
                      )}
                      {z.topStores?.length > 0 && (
                        <p className={`text-[11px] truncate ${muted}`}>
                          Top: {z.topStores.map(s => `${s.name} (${s.bandOrders ?? s.ordersPeriod})`).join(', ')}
                        </p>
                      )}
                      {z.nearestBase ? (
                        <p className={`text-[11px] ${z.needsBase ? 'text-orange-500 font-bold' : muted}`}>
                          Base cercana: <b>{z.nearestBase.base.name}</b> ({z.nearestBase.distanceKm} km){z.needsBase ? ' — ¡Sin base cerca!' : ''}
                        </p>
                      ) : (
                        <p className="text-[11px] text-orange-500 font-bold">
                          ⚠ Sin base operativa cerca de este sector
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => { setFocusCenter({ lat: z.centroid.lat, lng: z.centroid.lng }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${card}`}
                      >
                        Ver en mapa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCreateBaseFromHotZone(z)}
                        className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        + Fijar base aquí
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConvertHotZoneToPolygon(z)}
                        className="px-2.5 py-1 rounded-lg bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Crear zona tarifada
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Ranking de Tiendas Aliadas (visible cuando Tiendas está activo) */}
      {showStores && (
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <Store size={16} className="text-orange-500" />
                <span>Ranking de Tiendas Aliadas ({filteredStores.length})</span>
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Ordenadas por volumen de pedidos ({storeDays === 1 ? 'Hoy' : `últimos ${storeDays} días`}) para posicionar mejor tus bases.
              </p>
            </div>
          </div>
          {loadingStores ? (
            <div className="py-6 text-center"><Loader2 size={22} className="animate-spin mx-auto text-blue-500" /></div>
          ) : filteredStores.length === 0 ? (
            <p className={`text-xs py-5 text-center ${muted}`}>
              No hay tiendas aliadas registradas para este filtro todavía.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredStores.map(s => {
                const meta = STORE_PRIORITY_META[s.priority] || STORE_PRIORITY_META.idle;
                const hasGps = s.lat != null && s.lng != null;
                const nearest = hasGps ? findNearestBase({ lat: s.lat, lng: s.lng }, bases) : null;
                const farAlert = s.priority === 'high' && nearest && nearest.distanceKm > 3;
                const waUrl = formatWhatsAppUrl(s.phone, `Hola ${s.name}, te escribo desde la agencia ${agency?.name}.`);
                return (
                  <div key={s.id} className={`border rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${sub}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm truncate">{s.name}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className={`text-[11px] mt-0.5 ${muted}`}>
                          <b>{s.ordersPeriod}</b> pedido(s) en período · Hoy: <b>{s.ordersToday}</b>
                        </p>
                        {!hasGps ? (
                          <p className="text-[11px] text-amber-500 font-semibold mt-0.5">Sin ubicación GPS cargada</p>
                        ) : nearest ? (
                          <p className={`text-[11px] mt-0.5 ${farAlert ? 'text-orange-500 font-bold' : muted}`}>
                            Base cercana: <b>{nearest.base.name}</b> ({nearest.distanceKm} km){farAlert ? ' — ¡Considera base cerca!' : ''}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {hasGps && (
                        <>
                          <button
                            type="button"
                            onClick={() => { setFocusCenter({ lat: s.lat, lng: s.lng }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${card}`}
                          >
                            Ver en mapa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuoteFromStore(s)}
                            className="px-2.5 py-1 rounded-lg bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Cotizar desde A
                          </button>
                        </>
                      )}
                      {waUrl && (
                        <a href={waUrl} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[11px] font-bold inline-flex items-center gap-1">
                          <MessageCircle size={12} /> WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Panel: Cobertura Pública Sombreada visible para Comerciantes y Carrito */}
      <div className={`border border-emerald-500/35 rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-500" />
                <span>Cobertura Pública Sombreada ({publicCoverage.length})</span>
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                <span className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${savingAreaCloud ? 'animate-pulse' : ''}`} />
                {savingAreaCloud ? 'Guardando...' : `Auto-guardado · ${agency?.name || 'Tu agencia'}`}
              </span>
            </div>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Cada zona que marcas se guarda al instante para tu agencia (<b>{agency?.code || 'aislada por ID'}</b>). Toca el ojo 👁 para hacer zoom y verla en el mapa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setEditingPublicCovId(null); setPublicCovDraft({ name: '', color: '#10B981' }); setMapMode('draw_public_coverage'); setDrawingPoints([]); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} /> Marcar zona con pines
            </button>
          </div>
        </div>

        {publicCoverage.length === 0 ? (
          <div className={`border border-dashed rounded-xl p-4 text-xs text-center ${sub} ${muted}`}>
            Aún no has marcado ninguna zona con pines. Pulsa <b>Marcar zona con pines</b> y señala las esquinas reales donde sí haces delivery (sin círculos genéricos).
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {publicCoverage.map(area => {
              const isPreviewing = previewPublicCovId === area.id;
              const isPublished = area.visible !== false;
              const toggleMapPreview = () => {
                if (isPreviewing) {
                  setPreviewPublicCovId(null);
                } else {
                  setPreviewPublicCovId(area.id);
                  setFocusBounds({ points: area.points, key: Date.now() });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              };
              return (
                <div
                  key={area.id}
                  className={`border rounded-xl p-3 flex flex-col gap-2.5 text-xs transition-all ${
                    isPreviewing
                      ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                      : sub
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={toggleMapPreview}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      title={isPreviewing ? 'Toca para ocultar del mapa' : 'Toca para ver en tu mapa'}
                    >
                      <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow-xs" style={{ backgroundColor: area.color || '#10B981' }} />
                      <div className="min-w-0">
                        <p className="font-bold truncate flex items-center gap-1.5">
                          <span className="truncate">{area.name}</span>
                          {isPreviewing && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black shrink-0">
                              En mapa
                            </span>
                          )}
                        </p>
                        <p className={`text-[10px] ${muted}`}>
                          {isPreviewing ? 'Mostrando en tu mapa' : 'Toca para ver alcance'} · {area.points.length} pines
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={toggleMapPreview}
                        className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                          isPreviewing
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : `${card} hover:border-emerald-500/50`
                        }`}
                        title={isPreviewing ? 'Ocultar de tu mapa' : 'Ver esta zona en tu mapa'}
                      >
                        {isPreviewing ? <Eye size={13} /> : <EyeOff size={13} className={muted} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditPublicCoveragePins(area)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${card} text-blue-500`}
                        title="Editar pines de esta zona"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (isPreviewing) setPreviewPublicCovId(null);
                          const nextList = publicCoverage.filter(a => a.id !== area.id);
                          setPublicCoverage(nextList);
                          if (agency?.id) {
                            setSavingAreaCloud(true);
                            try {
                              await deleteAgencyCoverageArea(agency.id, area.id, nextList);
                              toast.success(`"${area.name}" eliminada.`);
                            } finally {
                              setSavingAreaCloud(false);
                            }
                          }
                        }}
                        className={`p-1.5 rounded-lg border cursor-pointer ${card} text-orange-500`}
                        title="Eliminar área"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Estado claro de publicación para comerciantes y carrito */}
                  <div className="flex items-center justify-between pt-2 border-t border-inherit text-[10px]">
                    <span className={muted}>Comerciantes y carrito:</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextVisible = !isPublished;
                        const nextList = publicCoverage.map(a => a.id === area.id ? { ...a, visible: nextVisible } : a);
                        setPublicCoverage(nextList);
                        if (agency?.id) {
                          setSavingAreaCloud(true);
                          try {
                            await toggleCoverageAreaVisibility(agency.id, area.id, nextVisible, nextList);
                            toast.success(nextVisible ? `"${area.name}" publicada a comerciantes.` : `"${area.name}" pasada a borrador.`);
                          } finally {
                            setSavingAreaCloud(false);
                          }
                        }
                      }}
                      className={`px-2 py-0.5 rounded-full font-bold border cursor-pointer transition-colors ${
                        isPublished
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
                          : `${card} ${muted}`
                      }`}
                      title={isPublished ? 'Visible para comerciantes y carrito (clic para pasar a borrador)' : 'Oculta en borrador (clic para publicar)'}
                    >
                      {isPublished ? 'Publicada' : 'Borrador'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bases / Puntos de Reunión con Color y Motorizados Asignados */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <Users size={16} className="text-blue-500" />
              <span>Bases y Puntos de Reunión ({bases.length})</span>
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Crea punteros de colores en el mapa y asigna qué motorizados o carros hacen base en cada punto.
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setMapMode('add_base'); toast('Elige nombre y color, luego toca el mapa.'); }}
            className="px-3.5 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Plus size={14} /> Nueva Base en Mapa
          </button>
        </div>

        {bases.length === 0 ? (
          <p className={`text-xs py-6 text-center ${muted}`}>
            Aún no has creado puntos de reunión. Pulsa <b>Nueva Base en Mapa</b> para colocar tu primer puntero de color.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {bases.map(b => {
              const isSelected = String(b.id) === String(selectedBaseId);
              const assignedIds = Array.isArray(b.driver_ids) ? b.driver_ids.map(String) : [];
              const assignedDrivers = assignedIds.map(id => drivers.find(d => String(d.id) === id)).filter(Boolean);
              const availCount = assignedDrivers.filter(d => d.status === 'disponible').length;

              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBaseId(b.id)}
                  className={`border rounded-2xl p-4 space-y-3 cursor-pointer transition-all ${sub} ${
                    isSelected ? 'ring-2 ring-blue-500/40 border-blue-500' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="w-4 h-4 rounded-full shrink-0 border-2 border-white shadow" style={{ backgroundColor: b.color || '#2563EB' }} />
                      <input
                        type="text"
                        value={b.name}
                        onClick={e => e.stopPropagation()}
                        onChange={e => handleUpdateBaseField(b.id, 'name', e.target.value)}
                        className={`w-full px-2.5 py-1 rounded-lg border text-sm font-bold ${input}`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setBases(prev => prev.filter(x => x.id !== b.id));
                        if (String(selectedBaseId) === String(b.id)) setSelectedBaseId(null);
                      }}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 cursor-pointer"
                      title="Eliminar base"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {/* Selector de color inline */}
                  <div className="flex items-center justify-between gap-2 flex-wrap" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center gap-1.5">
                      {BASE_COLORS.map(c => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => handleUpdateBaseField(b.id, 'color', c.hex)}
                          className={`w-5 h-5 rounded-full cursor-pointer ${b.color === c.hex ? 'ring-2 ring-offset-1 ring-blue-500 scale-110' : 'opacity-70 hover:opacity-100'}`}
                          style={{ backgroundColor: c.hex }}
                          title={c.label}
                        />
                      ))}
                    </div>
                    <span className={`text-[11px] font-bold ${muted}`}>
                      {assignedDrivers.length} asignado(s) · <span className="text-emerald-500">{availCount} disp.</span>
                    </span>
                  </div>

                  {/* Motorizados asignados / checkboxes */}
                  <div className={`pt-2 border-t space-y-1.5 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`} onClick={e => e.stopPropagation()}>
                    {drivers.length === 0 ? (
                      <p className={`text-[11px] ${muted}`}>Registra motorizados en <b>Flota</b> para asignarlos aquí.</p>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                        {drivers.map(d => {
                          const checked = assignedIds.includes(String(d.id));
                          const waUrl = formatWhatsAppUrl(d.telefono, `Hola ${d.name}, reportando base ${b.name}.`);
                          return (
                            <div
                              key={d.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs border ${card}`}
                            >
                              <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleDriverInBase(b.id, d.id)}
                                  className="accent-blue-500 w-3.5 h-3.5 shrink-0"
                                />
                                <span className="truncate font-semibold">
                                  {d.vehicle_type === 'car' ? '🚗' : '🏍️'} {d.name}
                                </span>
                                <span className="text-[10px] shrink-0">
                                  {d.status === 'disponible' ? '🟢' : d.status === 'ocupado' ? '🔵' : d.status === 'accidentado' ? '⚠️' : '💤'}
                                </span>
                              </label>
                              {waUrl && checked && (
                                <a href={waUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-500 shrink-0" title="WhatsApp">
                                  <MessageCircle size={13} />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Plantillas rápidas + Radio Máximo + Prioridad */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
          <h2 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles size={14} className="text-blue-500" /> Plantillas Rápidas
          </h2>
          <div className="flex flex-col gap-1.5">
            {COVERAGE_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold text-left flex items-center justify-between cursor-pointer ${sub}`}
              >
                <span>{tpl.label}</span>
                <span className={`text-[10px] ${muted}`}>{tpl.rings.length} anillos</span>
              </button>
            ))}
          </div>
        </div>

        <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-black text-xs uppercase tracking-wider">Alcance Máximo</h2>
            <span className="font-mono font-black text-blue-500 text-lg">{maxRadiusKm} km</span>
          </div>
          <input type="range" min="1" max="30" step="1" value={maxRadiusKm} onChange={e => setMaxRadiusKm(Number(e.target.value))} className="w-full accent-blue-500 cursor-pointer" />
          <p className={`text-[11px] ${muted}`}>Pedidos fuera de este perímetro se marcan como fuera de cobertura.</p>
        </div>

        <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
          <h2 className="font-black text-xs uppercase tracking-wider">Prioridad de Cobro</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {[{ id: 'hybrid', label: 'Híbrido' }, { id: 'rings', label: 'Solo Km' }, { id: 'polygons', label: 'Zonas' }].map(m => (
              <button key={m.id} type="button" onClick={() => setPricingMode(m.id)} className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${pricingMode === m.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub}`}>
                {m.label}
              </button>
            ))}
          </div>
          <p className={`text-[11px] ${muted}`}><b>Híbrido:</b> zona fija primero; si no, anillo por km.</p>
        </div>
      </div>

      {/* Anillos Concéntricos */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-black text-sm uppercase tracking-wider">Anillos por Distancia (km)</h2>
          <div className="flex items-center gap-2">
            {rings.length > 0 && (
              <button type="button" onClick={() => setRings([])} className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}>
                Limpiar Anillos
              </button>
            )}
            <button type="button" onClick={handleAddRing} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
              <Plus size={14} /> Agregar Anillo
            </button>
          </div>
        </div>
        {rings.length === 0 ? (
          <p className={`text-xs py-4 text-center ${muted}`}>
            Sin anillos activos (mapa en blanco). Puedes <b>dibujar tus propias zonas</b> arriba, agregar un anillo manualmente o usar una plantilla.
          </p>
        ) : (
        <div className="space-y-2">
          {rings.map((r, idx) => (
            <div key={r.id || idx} className={`border rounded-xl p-3 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center ${sub}`}>
              <div className="col-span-2 sm:col-span-4 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.color || '#2F81F7' }} />
                <input type="text" value={r.label} onChange={e => handleUpdateRing(idx, 'label', e.target.value)} className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-bold ${input}`} />
              </div>
              <div className="sm:col-span-3 flex items-center gap-1 text-xs">
                <input type="number" min="0" step="0.5" value={r.min_km} onChange={e => handleUpdateRing(idx, 'min_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>a</span>
                <input type="number" min="0.5" step="0.5" value={r.max_km} onChange={e => handleUpdateRing(idx, 'max_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>km</span>
              </div>
              <input type="number" min="0" step="0.1" value={r.moto_price} onChange={e => handleUpdateRing(idx, 'moto_price', e.target.value)} placeholder="Moto $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <input type="number" min="0" step="0.1" value={r.car_price} onChange={e => handleUpdateRing(idx, 'car_price', e.target.value)} placeholder="Carro $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <button type="button" onClick={() => setRings(prev => prev.filter((_, i) => i !== idx))} className="sm:col-span-1 p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 justify-self-end cursor-pointer">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        )}
      </div>

      {/* Zonas Dibujadas (filas amplias sin recorte + referencias N–S, E–O, Diagonal, Km 0) */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-black text-sm uppercase tracking-wider">Zonas Dibujadas ({polygons.length})</h2>
          <button type="button" onClick={() => { setMapMode('draw'); setDrawingPoints([]); toast('Haz clic en el mapa para marcar vértices.'); }} className="px-3 py-1.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
            <Pentagon size={14} /> Dibujar Zona
          </button>
        </div>
        {polygons.length === 0 ? (
          <p className={`text-xs py-5 text-center ${muted}`}>Dibuja sectores específicos en el mapa para fijar precios exactos.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {polygons.map(p => {
              const approxC = Array.isArray(p.points) && p.points.length > 0
                ? {
                    lat: p.points.reduce((a, b) => a + Number(b.lat), 0) / p.points.length,
                    lng: p.points.reduce((a, b) => a + Number(b.lng), 0) / p.points.length
                  }
                : null;
              const refBase = approxC ? (findNearestBase(approxC, bases)?.base || (activeOrigin?.lat ? activeOrigin : null)) : null;
              const m = computePolygonMetrics(p.points, refBase);
              const motoIncl = Number(p.moto_km_incl) || 0;
              const maxRefKm = p.road_max_km ? Math.max(Number(p.road_max_km), m?.maxSpanKm || 0) : (m?.maxSpanKm || 0);
              const warnSpan = motoIncl > 0 && maxRefKm > motoIncl;
              const isSelected = String(p.id) === String(selectedPolygonId) && showMeasures;
              return (
                <div
                  key={p.id}
                  className={`border rounded-xl p-3.5 sm:p-4 space-y-3 transition-colors ${sub} ${isSelected ? 'ring-2 ring-indigo-500/50' : ''}`}
                >
                  {/* Fila superior: nombre + acciones */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#2F81F7' }} />
                      <input
                        type="text"
                        value={p.name}
                        onChange={e => handleUpdatePolygonField(p.id, 'name', e.target.value)}
                        className={`flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border text-xs font-bold ${input}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleFocusZoneAxes(p)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          isSelected ? 'bg-indigo-600 text-white border-indigo-600' : card
                        }`}
                      >
                        <Ruler size={12} /> Ver ejes
                      </button>
                      <button
                        type="button"
                        disabled={measuringZoneId === p.id}
                        onClick={() => handleMeasureZoneRoad(p)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${card}`}
                        title={`Calcular distancia real por calle (${hasGoogleMapsKey() ? 'Google Routes' : 'OSRM Vial'})`}
                      >
                        {measuringZoneId === p.id ? <Loader2 size={12} className="animate-spin" /> : <Navigation size={12} />}
                        <span>Medir por calle</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPolygons(prev => prev.filter(x => x.id !== p.id))}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 cursor-pointer shrink-0"
                        title="Eliminar zona"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Ficha de referencia geométrica + vial real */}
                  {m && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold">
                        Largo (N–S): {m.northSouthKm} km
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">
                        Ancho (E–O): {m.eastWestKm} km
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold">
                        Punta a punta: {m.maxSpanKm} km
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border ${card} ${muted}`}>
                        Área: {m.areaKm2} km²
                      </span>
                      {m.fromBaseKm !== null && (
                        <span className={`px-2 py-0.5 rounded-md border ${card} ${muted}`}>
                          Desde tu base ({refBase?.name || 'Base'}): {m.fromBaseKm} km
                        </span>
                      )}
                      {p.road_max_km != null && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-bold">
                          🛣️ Vial máx: {p.road_max_km} km{p.road_from_base_km != null ? ` · Base→extremo: ${p.road_from_base_km} km` : ''}
                        </span>
                      )}
                      {warnSpan && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold font-sans inline-flex items-center gap-1">
                          <AlertTriangle size={11} /> La zona supera tus {motoIncl} km incl. (máx. {maxRefKm.toFixed(1)} km)
                        </span>
                      )}
                    </div>
                  )}

                  {/* Bloques de tarifas holgados (sin recortes en decimales) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                      <div className="text-[11px] font-black text-blue-500 flex items-center gap-1"><Bike size={12} /> Moto</div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Base $</label>
                          <input type="number" step="0.1" min="0" value={p.moto_price ?? ''} onChange={e => handleUpdatePolygonField(p.id, 'moto_price', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Km incl.</label>
                          <input type="number" step="0.5" min="0" value={p.moto_km_incl ?? 0} onChange={e => handleUpdatePolygonField(p.id, 'moto_km_incl', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>+$/km</label>
                          <input type="number" step="0.1" min="0" value={p.moto_extra_per_km ?? 0} onChange={e => handleUpdatePolygonField(p.id, 'moto_extra_per_km', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                      </div>
                    </div>

                    <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                      <div className="text-[11px] font-black text-emerald-500 flex items-center gap-1"><Car size={12} /> Carro</div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Base $</label>
                          <input type="number" step="0.1" min="0" value={p.car_price ?? ''} onChange={e => handleUpdatePolygonField(p.id, 'car_price', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Km incl.</label>
                          <input type="number" step="0.5" min="0" value={p.car_km_incl ?? 0} onChange={e => handleUpdatePolygonField(p.id, 'car_km_incl', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>+$/km</label>
                          <input type="number" step="0.1" min="0" value={p.car_extra_per_km ?? 0} onChange={e => handleUpdatePolygonField(p.id, 'car_extra_per_km', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                      </div>
                    </div>

                    <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                      <div className="text-[11px] font-black text-amber-500 flex items-center gap-1"><AlertTriangle size={12} /> Recargos</div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Lluvia</label>
                          <input type="number" step="0.1" min="0" placeholder={String(agency?.surcharges?.rain_usd ?? '0.5')} value={p.rain_usd ?? ''} onChange={e => handleUpdatePolygonField(p.id, 'rain_usd', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Noche</label>
                          <input type="number" step="0.1" min="0" placeholder={String(agency?.surcharges?.night_usd ?? '0.5')} value={p.night_usd ?? ''} onChange={e => handleUpdatePolygonField(p.id, 'night_usd', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                        <div>
                          <label className={`block text-[10px] font-semibold mb-0.5 ${muted}`}>Conting.</label>
                          <input type="number" step="0.1" min="0" placeholder={String(agency?.surcharges?.contingency_usd ?? '1.0')} value={p.contingency_usd ?? ''} onChange={e => handleUpdatePolygonField(p.id, 'contingency_usd', e.target.value)} className={`w-full min-w-[60px] px-2 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
