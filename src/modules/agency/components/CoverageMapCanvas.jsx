import React, { useEffect, useRef, useState } from 'react';
import {
  MapContainer, TileLayer, Marker, Circle, Polygon, Polyline,
  Tooltip, Popup, useMapEvents, useMap
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { hasGoogleMapsKey, loadGoogleMaps, STORE_PRIORITY_META, HOT_ZONE_META, findNearestBase, computePolygonMetrics } from '../services/mapsService';

const makePin = (bg, label, size = 28) =>
  L.divIcon({
    className: 'axon-map-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${Math.round(size * 0.44)}px;font-weight:900;">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });

// Puntero tipo gota de color personalizado para cada Base / Punto de Reunión (sin letra "B")
const makeBasePointer = (color = '#2563EB', isSelected = false, count = 0) =>
  L.divIcon({
    className: 'axon-base-pointer',
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.35));transform:${isSelected ? 'scale(1.16)' : 'scale(1)'};transition:transform 150ms;">
      <svg viewBox="0 0 24 30" width="30" height="38" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 0C5.37 0 0 5.37 0 12c0 8.5 12 18 12 18s12-9.5 12-18C24 5.37 18.63 0 12 0z" fill="${color}" stroke="#FFFFFF" stroke-width="${isSelected ? '2.4' : '1.8'}"/>
        <circle cx="12" cy="11.5" r="4.8" fill="#FFFFFF"/>
      </svg>
      ${count > 0 ? `<span style="position:absolute;top:-4px;right:-6px;min-width:16px;height:16px;padding:0 4px;border-radius:9999px;background:#0F172A;color:#fff;font-size:9px;font-weight:900;border:1.5px solid #fff;display:flex;align-items:center;justify-content:center;">${count}</span>` : ''}
    </div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 36]
  });

const pickupIcon = makePin('#D29922', 'A', 28);
const destIcon = makePin('#1A7F37', '$', 28);
const makeNumberedVertexPin = (num, color = '#10B981', canClose = false) =>
  L.divIcon({
    className: 'axon-vertex-pin',
    html: `<div style="width:${canClose ? 28 : 22}px;height:${canClose ? 28 : 22}px;border-radius:9999px;background:${canClose ? '#059669' : color};border:2.5px solid #fff;box-shadow:${canClose ? `0 0 0 5px ${color}55,` : ''}0 2px 6px rgba(0,0,0,0.4);color:#fff;font-size:${canClose ? 12 : 10}px;font-weight:900;display:flex;align-items:center;justify-content:center;cursor:${canClose ? 'pointer' : 'grab'};">${num}</div>`,
    iconSize: [canClose ? 28 : 22, canClose ? 28 : 22],
    iconAnchor: [canClose ? 14 : 11, canClose ? 14 : 11]
  });

const makeMeasureBadge = (label, bg = '#0F172A', transform = 'translate(-50%,-50%)') =>
  L.divIcon({
    className: 'axon-measure-badge',
    html: `<div style="display:inline-flex;align-items:center;white-space:nowrap;padding:2px 7px;border-radius:9999px;background:${bg};color:#fff;font-size:10px;font-weight:800;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;border:1.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.28);transform:${transform};">${label}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });

const makeStoreIcon = (priority = 'idle', count = 0) => {
  const meta = STORE_PRIORITY_META[priority] || STORE_PRIORITY_META.idle;
  const size = meta.size;
  const halo = priority === 'high' ? `0 0 0 6px ${meta.color}30,` : '';
  return L.divIcon({
    className: 'axon-store-pin',
    html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:10px;background:${meta.color};border:2.5px solid #fff;box-shadow:${halo}0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${Math.round(size * 0.48)}px;">
      🏪
      ${count > 0 ? `<span style="position:absolute;top:-7px;right:-7px;min-width:17px;height:17px;padding:0 4px;border-radius:9999px;background:#0F172A;color:#fff;font-size:9px;font-weight:900;border:1.5px solid #fff;display:flex;align-items:center;justify-content:center;">${count}</span>` : ''}
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
};

const makeLiveIcon = (slaStatus) => {
  const color = slaStatus === 'late' ? '#F85149' : slaStatus === 'warning' ? '#D29922' : '#10B981';
  return L.divIcon({
    className: 'axon-live-pin',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 0 0 4px ${color}40,0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;">🏍</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });
};

function LeafletClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      if (onMapClick) onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    }
  });
  return null;
}

function LeafletRecenter({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center?.lat && center?.lng) {
      map.panTo([center.lat, center.lng], { animate: true });
    }
  }, [center?.lat, center?.lng]);
  return null;
}

function LeafletFocusBounds({ points, requestKey }) {
  const map = useMap();
  useEffect(() => {
    if (!Array.isArray(points) || points.length < 2) return;
    const valid = points
      .filter(pt => pt && Number.isFinite(Number(pt.lat)) && Number.isFinite(Number(pt.lng)))
      .map(pt => [Number(pt.lat), Number(pt.lng)]);
    if (valid.length < 2) return;
    try {
      map.fitBounds(L.latLngBounds(valid), { padding: [45, 45], maxZoom: 15, animate: true });
    } catch {}
  }, [requestKey, map]);
  return null;
}

function LeafletFitCoverageBounds({ enabled, hub, maxRadiusKm, publicCoverage, polygons }) {
  const map = useMap();
  const fittedRef = useRef(false);
  useEffect(() => {
    if (!enabled || fittedRef.current) return;
    const allPts = [];
    (publicCoverage || []).forEach(p => {
      if (p?.visible !== false && Array.isArray(p?.points)) {
        p.points.forEach(pt => { if (pt?.lat && pt?.lng) allPts.push([Number(pt.lat), Number(pt.lng)]); });
      }
    });
    (polygons || []).forEach(p => {
      if (p?.active !== false && Array.isArray(p?.points)) {
        p.points.forEach(pt => { if (pt?.lat && pt?.lng) allPts.push([Number(pt.lat), Number(pt.lng)]); });
      }
    });
    if (allPts.length >= 3) {
      try {
        map.fitBounds(L.latLngBounds(allPts), { padding: [28, 28], maxZoom: 14 });
        fittedRef.current = true;
      } catch {}
      return;
    }
    if (hub?.lat && hub?.lng) {
      try {
        map.setView([Number(hub.lat), Number(hub.lng)], 13);
        fittedRef.current = true;
      } catch {}
    }
  }, [enabled, hub?.lat, hub?.lng, maxRadiusKm, publicCoverage, polygons, map]);
  return null;
}

function ZoneMeasureCornerCard({ title, metrics, kmIncl, roadMaxKm, isDark, onClose }) {
  if (!metrics) return null;
  const bg = isDark
    ? 'bg-[#161B22]/92 border-[#30363D] text-[#E6EDF3]'
    : 'bg-white/95 border-[#D0D7DE] text-[#1F2328]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const divider = isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]';
  const refMax = roadMaxKm ? Math.max(Number(roadMaxKm), metrics.maxSpanKm) : metrics.maxSpanKm;
  const hasIncl = Number.isFinite(Number(kmIncl)) && Number(kmIncl) > 0;
  const exceeds = hasIncl && refMax > Number(kmIncl);

  return (
    <div className={`absolute top-3 right-3 z-[400] border rounded-xl px-3.5 py-2.5 backdrop-blur-md shadow-lg text-[11px] w-[225px] sm:w-[245px] pointer-events-auto ${bg}`}>
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-inherit">
        <span className="font-black text-xs truncate">📏 {title}</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`w-5 h-5 rounded-md flex items-center justify-center font-bold text-xs cursor-pointer hover:bg-slate-500/20 ${muted}`}
            title="Ocultar ficha"
          >
            ×
          </button>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className={`flex items-center gap-1.5 ${muted}`}>
            <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" /> Largo (Norte–Sur)
          </span>
          <span className="font-mono font-bold">{metrics.northSouthKm} km</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={`flex items-center gap-1.5 ${muted}`}>
            <span className="w-2 h-2 rounded-full bg-[#059669] shrink-0" /> Ancho (Este–Oeste)
          </span>
          <span className="font-mono font-bold">{metrics.eastWestKm} km</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={`flex items-center gap-1.5 ${muted}`}>
            <span className="w-2 h-2 rounded-full bg-[#EA580C] shrink-0" /> Punta a punta
          </span>
          <span className="font-mono font-bold">{metrics.maxSpanKm} km</span>
        </div>
        {metrics.fromBaseKm !== null && (
          <div className="flex items-center justify-between gap-2">
            <span className={`flex items-center gap-1.5 ${muted}`}>
              <span className="w-2 h-2 rounded-full bg-[#64748B] shrink-0" /> Desde tu base
            </span>
            <span className="font-mono font-bold">{metrics.fromBaseKm} km</span>
          </div>
        )}
        {metrics.areaKm2 > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className={`pl-3.5 ${muted}`}>Área aprox.</span>
            <span className="font-mono font-bold">{metrics.areaKm2} km²</span>
          </div>
        )}
        {roadMaxKm != null && (
          <div className="flex items-center justify-between gap-2">
            <span className={`pl-3.5 ${muted}`}>Por calle (máx.)</span>
            <span className="font-mono font-bold text-indigo-500">{roadMaxKm} km</span>
          </div>
        )}
      </div>

      {hasIncl && (
        <div className={`mt-2 pt-1.5 border-t text-[10px] font-bold ${divider} ${exceeds ? 'text-amber-500' : 'text-emerald-500'}`}>
          {exceeds
            ? `⚠ Supera tus ${Number(kmIncl)} km incluidos`
            : `✓ Cabe en tus ${Number(kmIncl)} km incluidos`}
        </div>
      )}
    </div>
  );
}

function MapFloatingLegend({ rings, bases = [], pricingMode, showLive, showStores, showHotZones = false, hideEmptyHint = false, isDark }) {
  const bg = isDark
    ? 'bg-[#161B22]/90 border-[#30363D] text-[#E6EDF3]'
    : 'bg-white/95 border-[#D0D7DE] text-[#1F2328]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const hasContent = showLive || showStores || showHotZones || bases.length > 0 || ((pricingMode === 'rings' || pricingMode === 'hybrid') && rings.length > 0);
  if (!hasContent && hideEmptyHint) return null;

  return (
    <div className={`absolute bottom-3 left-3 z-[400] border rounded-xl px-3 py-2 backdrop-blur-md shadow-lg text-[11px] max-w-[235px] pointer-events-auto ${bg}`}>
      {showLive ? (
        <div className="space-y-1">
          <p className="font-black uppercase tracking-wider text-[10px] mb-1">Semáforo On-Time</p>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> A tiempo (&lt; 25 min)</div>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Atención (25–40 min)</div>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Retrasado (&gt; 40 min)</div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {showHotZones && (
            <div className="space-y-1">
              <p className="font-black uppercase tracking-wider text-[10px]">🔥 Zonas Calientes</p>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#EA580C]" /> Muy Caliente</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#F59E0B]" /> Caliente</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#EAB308]" /> Activa</div>
            </div>
          )}
          {showStores && (
            <div className={`space-y-1 ${showHotZones ? 'pt-1 border-t border-inherit' : ''}`}>
              <p className="font-black uppercase tracking-wider text-[10px]">Prioridad de Tiendas</p>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#EA580C]" /> Alta (VIP)</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#2563EB]" /> Media</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#059669]" /> Baja</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#64748B]" /> Sin mov.</div>
            </div>
          )}
          {bases.length > 0 && (
            <div className={`space-y-1 ${(showStores || showHotZones) ? 'pt-1 border-t border-inherit' : ''}`}>
              <p className="font-black uppercase tracking-wider text-[10px]">Bases / Puntos de Reunión</p>
              {bases.slice(0, 5).map(b => (
                <div key={b.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color || '#2563EB' }} />
                    <span className="truncate">{b.name}</span>
                  </span>
                  <span className={`font-mono font-bold shrink-0 ${muted}`}>{(b.driver_ids || []).length}</span>
                </div>
              ))}
            </div>
          )}
          {(pricingMode === 'rings' || pricingMode === 'hybrid') && rings.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-inherit">
              <p className="font-black uppercase tracking-wider text-[10px]">Rangos (km)</p>
              {[...rings]
                .sort((a, b) => Number(a.min_km) - Number(b.min_km))
                .slice(0, 4)
                .map((r, i) => (
                  <div key={r.id || i} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color || '#2F81F7' }} />
                      <span className="truncate">{r.min_km}–{r.max_km} km</span>
                    </span>
                    <span className={`font-mono font-bold shrink-0 ${muted}`}>
                      ${Number(r.moto_price || 0).toFixed(1)}/${Number(r.car_price || 0).toFixed(1)}
                    </span>
                  </div>
                ))}
            </div>
          )}
          {!showStores && !showHotZones && bases.length === 0 && !((pricingMode === 'rings' || pricingMode === 'hybrid') && rings.length > 0) && (
            <p className={muted}>Pulsa <b>+ Base</b> para fijar puntos de reunión o <b>Dibujar Zona</b>.</p>
          )}
        </div>
      )}
    </div>
  );
}

function GoogleCoverageMap({
  hub,
  bases = [],
  selectedBaseId = null,
  maxRadiusKm,
  rings,
  polygons,
  publicCoverage = [],
  drawingPoints,
  drawingColor = '#10B981',
  onDrawingPointDrag,
  onDrawingPointRemove,
  onCloseDrawing,
  pickupPoint,
  quotePoint,
  routePath,
  quoteMode,
  mapMode = 'explore',
  liveTrips,
  showLive,
  alliedStores = [],
  showStores = false,
  hotZones = [],
  showHotZones = false,
  hotZoneStyle = 'both',
  showMeasures = false,
  selectedPolygonId = null,
  focusCenter = null,
  focusBoundsPoints = null,
  focusBoundsKey = 0,
  pricingMode,
  isDark,
  onMapClick,
  onBaseDrag,
  onBaseSelect,
  onPickupDrag,
  onQuoteDrag,
  onQuoteFromStore,
  onPolygonSelect,
  onCreateBaseFromHotZone,
  onConvertHotZoneToPolygon
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const [ready, setReady] = useState(false);

  const onMapClickRef = useRef(onMapClick);
  const onBaseDragRef = useRef(onBaseDrag);
  const onBaseSelectRef = useRef(onBaseSelect);
  const onPickupDragRef = useRef(onPickupDrag);
  const onQuoteDragRef = useRef(onQuoteDrag);
  onMapClickRef.current = onMapClick;
  onBaseDragRef.current = onBaseDrag;
  onBaseSelectRef.current = onBaseSelect;
  onPickupDragRef.current = onPickupDrag;
  onQuoteDragRef.current = onQuoteDrag;

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !gmaps || !containerRef.current) return;
        const map = new gmaps.Map(containerRef.current, {
          center: { lat: hub.lat, lng: hub.lng },
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          styles: isDark
            ? [
                { elementType: 'geometry', stylers: [{ color: '#161B22' }] },
                { elementType: 'labels.text.stroke', stylers: [{ color: '#0D1117' }] },
                { elementType: 'labels.text.fill', stylers: [{ color: '#9DA7B3' }] },
                { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#262C36' }] },
                { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0D1117' }] }
              ]
            : undefined
        });
        map.addListener('click', (e) => {
          if (e.latLng && onMapClickRef.current) {
            onMapClickRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
          }
        });
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => setReady(false));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const gmaps = window.google?.maps;
    const map = mapRef.current;
    if (!ready || !gmaps || !map) return;

    overlaysRef.current.forEach(o => o.setMap(null));
    overlaysRef.current = [];

    const visiblePublicCov = (publicCoverage || []).filter(p => p && p.visible !== false && Array.isArray(p.points) && p.points.length >= 3);

    if (pricingMode === 'rings' || (pricingMode === 'hybrid' && rings.length > 0)) {
      overlaysRef.current.push(new gmaps.Circle({
        map,
        center: { lat: hub.lat, lng: hub.lng },
        radius: (Number(maxRadiusKm) || 10) * 1000,
        strokeColor: '#64748B',
        strokeOpacity: 0.65,
        strokeWeight: 2,
        fillColor: '#64748B',
        fillOpacity: 0.03,
        clickable: false
      }));
    }

    // Áreas sombreadas de Cobertura Pública (visibles para comerciantes y carrito)
    visiblePublicCov.forEach(p => {
      overlaysRef.current.push(new gmaps.Polygon({
        map,
        paths: p.points,
        strokeColor: p.color || '#10B981',
        strokeOpacity: 0.95,
        strokeWeight: 3,
        fillColor: p.color || '#10B981',
        fillOpacity: 0.24,
        clickable: false
      }));
    });

    if (pricingMode === 'rings' || pricingMode === 'hybrid') {
      [...rings].sort((a, b) => Number(b.max_km) - Number(a.max_km)).forEach(r => {
        overlaysRef.current.push(new gmaps.Circle({
          map,
          center: { lat: hub.lat, lng: hub.lng },
          radius: Number(r.max_km) * 1000,
          strokeColor: r.color || '#2F81F7',
          strokeOpacity: 0.75,
          strokeWeight: 1.5,
          fillColor: r.color || '#2F81F7',
          fillOpacity: 0.08,
          clickable: false
        }));
      });
    }

    // Zonas Calientes Pro (estilo Yummy/Uber: gradiente térmico 3 capas + envolvente convexa real)
    if (showHotZones && Array.isArray(hotZones) && hotZones.length > 0) {
      const hzIw = new gmaps.InfoWindow();
      const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const attachInfo = (shape, z, meta) => {
        if (mapMode !== 'explore') return;
        shape.addListener('click', () => {
          const safeId = String(z.id).replace(/[^a-zA-Z0-9_-]/g, '');
          const baseBtnId = `axon-hz-b-${safeId}`;
          const polyBtnId = `axon-hz-p-${safeId}`;
          const trendTxt = z.trendPct !== null ? ` · <b style="color:${z.trendPct >= 0 ? '#059669' : '#64748B'}">${z.trendPct >= 0 ? `▲ +${z.trendPct}%` : `▼ ${z.trendPct}%`}</b>` : '';
          const topHtml = (z.topStores || []).map(s => `<div>• ${esc(s.name)} (${s.bandOrders ?? s.ordersPeriod})</div>`).join('');
          const baseHtml = z.nearestBase
            ? `<div style="font-size:11px;margin:4px 0;color:${z.needsBase ? '#EA580C' : '#475569'}">Base cercana: <b>${esc(z.nearestBase.base.name)}</b> (${z.nearestBase.distanceKm} km)${z.needsBase ? ' — <b>Sin base cerca</b>' : ''}</div>`
            : `<div style="font-size:11px;margin:4px 0;color:#EA580C;font-weight:700">⚠ Sin base operativa registrada</div>`;
          hzIw.setContent(
            `<div style="font-size:12px;min-width:210px;line-height:1.45;color:#1F2328">` +
            `<div style="font-weight:900;color:${meta.color}">🔥 ${meta.label} · ${esc(z.sectorName)}</div>` +
            `<div style="font-size:11px;margin-top:2px"><b>${z.ordersTotal}</b> ped. · <b>${z.storesCount}</b> comercio(s)${trendTxt}</div>` +
            (z.peakWindow ? `<div style="font-size:11px;color:#475569">⏰ Hora pico: <b>${z.peakWindow}</b> · Sug. <b>${z.recommendedDrivers} moto(s)</b></div>` : `<div style="font-size:11px;color:#475569">🛵 Sug. <b>${z.recommendedDrivers} moto(s)</b></div>`) +
            (topHtml ? `<div style="font-size:11px;color:#475569;margin-top:4px">${topHtml}</div>` : '') +
            baseHtml +
            `<div style="display:flex;gap:6px;margin-top:6px">` +
            (onCreateBaseFromHotZone ? `<button id="${baseBtnId}" type="button" style="flex:1;padding:5px 7px;border-radius:8px;background:#EA580C;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer">+ Base aquí</button>` : '') +
            (onConvertHotZoneToPolygon ? `<button id="${polyBtnId}" type="button" style="flex:1;padding:5px 7px;border-radius:8px;background:#2563EB;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer">Zona tarifa</button>` : '') +
            `</div></div>`
          );
          hzIw.setPosition(z.centroid);
          hzIw.open(map);
          gmaps.event.addListenerOnce(hzIw, 'domready', () => {
            const b1 = document.getElementById(baseBtnId);
            if (b1 && onCreateBaseFromHotZone) b1.onclick = () => { hzIw.close(); onCreateBaseFromHotZone(z); };
            const b2 = document.getElementById(polyBtnId);
            if (b2 && onConvertHotZoneToPolygon) b2.onclick = () => { hzIw.close(); onConvertHotZoneToPolygon(z); };
          });
        });
      };

      hotZones.forEach(z => {
        const meta = HOT_ZONE_META[z.level] || HOT_ZONE_META.warm;
        if (hotZoneStyle === 'halos' || hotZoneStyle === 'both') {
          [
            { mult: 1.4, color: meta.midColor, opacity: meta.outerOpacity },
            { mult: 0.95, color: meta.midColor, opacity: meta.midOpacity },
            { mult: 0.55, color: meta.color, opacity: meta.coreOpacity }
          ].forEach((layer, li) => {
            const c = new gmaps.Circle({
              map,
              center: z.centroid,
              radius: Math.round(z.radiusMeters * layer.mult),
              strokeOpacity: 0,
              fillColor: layer.color,
              fillOpacity: layer.opacity,
              clickable: mapMode === 'explore' && hotZoneStyle === 'halos' && li === 2
            });
            if (hotZoneStyle === 'halos' && li === 2) attachInfo(c, z, meta);
            overlaysRef.current.push(c);
          });
        }
        if ((hotZoneStyle === 'hull' || hotZoneStyle === 'both') && Array.isArray(z.hullPoints) && z.hullPoints.length >= 3) {
          const poly = new gmaps.Polygon({
            map,
            paths: z.hullPoints,
            strokeColor: meta.color,
            strokeOpacity: 0.85,
            strokeWeight: z.level === 'peak' ? 2.5 : 1.5,
            fillColor: meta.color,
            fillOpacity: hotZoneStyle === 'hull' ? meta.coreOpacity : 0.08,
            clickable: mapMode === 'explore'
          });
          attachInfo(poly, z, meta);
          overlaysRef.current.push(poly);
        }
      });
    }

    polygons.forEach(p => {
      if (p.active === false || !Array.isArray(p.points) || p.points.length < 3) return;
      const isSelected = String(p.id) === String(selectedPolygonId);
      const polyObj = new gmaps.Polygon({
        map,
        paths: p.points,
        strokeColor: p.color || '#2F81F7',
        strokeOpacity: 0.9,
        strokeWeight: isSelected ? 3 : 2,
        fillColor: p.color || '#2F81F7',
        fillOpacity: isSelected ? 0.28 : 0.2,
        clickable: Boolean(onPolygonSelect)
      });
      if (onPolygonSelect) {
        polyObj.addListener('click', () => onPolygonSelect(p.id));
      }
      overlaysRef.current.push(polyObj);
    });

    // Ejes de referencia limpios en los bordes (sin encimar etiquetas en el centro)
    const drawGoogleAxes = (pts) => {
      const refBase = findNearestBase(
        { lat: pts.reduce((a, b) => a + Number(b.lat), 0) / pts.length, lng: pts.reduce((a, b) => a + Number(b.lng), 0) / pts.length },
        bases
      )?.base || (hub?.lat ? hub : null);
      const m = computePolygonMetrics(pts, refBase);
      if (!m) return;
      const dashLine = (path, color, opacity = 0.75) => {
        overlaysRef.current.push(new gmaps.Polyline({
          map,
          path,
          strokeOpacity: 0,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: opacity, strokeColor: color, scale: 2 }, offset: '0', repeat: '10px' }],
          clickable: false
        }));
      };
      dashLine([m.northPoint, m.southPoint], '#2563EB', 0.85);
      dashLine([m.westPoint, m.eastPoint], '#059669', 0.85);
      if (pts.length >= 3) {
        dashLine(m.farthestPair, '#EA580C', 0.65);
      }
      if (m.basePoint && m.fromBaseKm !== null && m.fromBaseKm >= 0.15) {
        dashLine([m.basePoint, m.centroid], '#64748B', 0.65);
      }
      // Solo 2 etiquetas limpias en bordes exteriores
      overlaysRef.current.push(new gmaps.Marker({
        map,
        position: m.northPoint,
        clickable: false,
        icon: { path: gmaps.SymbolPath.CIRCLE, scale: 0 },
        label: { text: `Largo ${m.northSouthKm} km`, color: '#1E3A8A', fontSize: '10px', fontWeight: '800' }
      }));
      overlaysRef.current.push(new gmaps.Marker({
        map,
        position: m.eastPoint,
        clickable: false,
        icon: { path: gmaps.SymbolPath.CIRCLE, scale: 0 },
        label: { text: `Ancho ${m.eastWestKm} km`, color: '#065F46', fontSize: '10px', fontWeight: '800' }
      }));
    };

    if (mapMode === 'draw' && drawingPoints.length >= 2) {
      drawGoogleAxes(drawingPoints);
    } else if (showMeasures) {
      const targetPoly = polygons.find(p => String(p.id) === String(selectedPolygonId)) || polygons.find(p => p.active !== false && Array.isArray(p.points) && p.points.length >= 3);
      if (targetPoly && targetPoly.points?.length >= 3) {
        drawGoogleAxes(targetPoly.points);
      }
    }

    if (Array.isArray(routePath) && routePath.length >= 2) {
      overlaysRef.current.push(new gmaps.Polyline({
        map,
        path: routePath,
        strokeColor: '#0969DA',
        strokeOpacity: 0.95,
        strokeWeight: 5,
        clickable: false
      }));
    }

    if (drawingPoints.length > 0) {
      if (drawingPoints.length >= 3) {
        overlaysRef.current.push(new gmaps.Polygon({
          map,
          paths: drawingPoints,
          strokeColor: drawingColor,
          strokeOpacity: 0.9,
          strokeWeight: 2.5,
          fillColor: drawingColor,
          fillOpacity: 0.22,
          clickable: false
        }));
      } else {
        overlaysRef.current.push(new gmaps.Polyline({
          map,
          path: drawingPoints,
          strokeColor: drawingColor,
          strokeOpacity: 0.95,
          strokeWeight: 2.5,
          clickable: false
        }));
      }
      drawingPoints.forEach((pt, idx) => {
        const canClose = idx === 0 && drawingPoints.length >= 3;
        const m = new gmaps.Marker({
          map,
          position: pt,
          draggable: true,
          title: canClose ? 'Toca para cerrar y sombrear el área' : `Pin ${idx + 1} (arrastra para mover · clic derecho para borrar)`,
          label: { text: String(idx + 1), color: '#FFFFFF', fontWeight: 'bold', fontSize: '11px' },
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            fillColor: canClose ? '#059669' : drawingColor,
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2.5,
            scale: canClose ? 13 : 10
          }
        });
        m.addListener('dragend', (e) => {
          if (e.latLng && onDrawingPointDrag) onDrawingPointDrag(idx, { lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        m.addListener('rightclick', () => {
          if (onDrawingPointRemove) onDrawingPointRemove(idx);
        });
        if (canClose && onCloseDrawing) {
          m.addListener('click', () => onCloseDrawing());
        }
        overlaysRef.current.push(m);
      });
    }

    (bases || []).forEach(b => {
      const isSelected = String(b.id) === String(selectedBaseId);
      const bMarker = new gmaps.Marker({
        map,
        position: { lat: Number(b.lat), lng: Number(b.lng) },
        draggable: mapMode === 'add_base',
        title: `${b.name} (${(b.driver_ids || []).length} asignados)`,
        icon: {
          path: 'M12 0C5.37 0 0 5.37 0 12c0 8.5 12 18 12 18s12-9.5 12-18C24 5.37 18.63 0 12 0z',
          fillColor: b.color || '#2563EB',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: isSelected ? 2.5 : 1.5,
          scale: isSelected ? 1.4 : 1.2,
          anchor: new gmaps.Point(12, 30)
        }
      });
      bMarker.addListener('click', () => { if (onBaseSelectRef.current) onBaseSelectRef.current(b.id); });
      bMarker.addListener('dragend', (e) => {
        if (e.latLng && onBaseDragRef.current) onBaseDragRef.current(b.id, { lat: e.latLng.lat(), lng: e.latLng.lng() });
      });
      overlaysRef.current.push(bMarker);
    });

    if (quoteMode === 'a2b' && pickupPoint) {
      const aMarker = new gmaps.Marker({
        map,
        position: pickupPoint,
        draggable: mapMode === 'quote',
        title: 'Recogida (A)',
        label: { text: 'A', color: '#FFFFFF', fontWeight: 'bold' }
      });
      aMarker.addListener('dragend', (e) => {
        if (e.latLng && onPickupDragRef.current) onPickupDragRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      });
      overlaysRef.current.push(aMarker);
    }

    if (quotePoint) {
      const qMarker = new gmaps.Marker({
        map,
        position: quotePoint,
        draggable: mapMode === 'quote',
        title: 'Destino ($)',
        label: { text: '$', color: '#FFFFFF', fontWeight: 'bold' }
      });
      qMarker.addListener('dragend', (e) => {
        if (e.latLng && onQuoteDragRef.current) onQuoteDragRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      });
      overlaysRef.current.push(qMarker);
    }

    if (showStores) {
      const iw = new gmaps.InfoWindow();
      (alliedStores || []).forEach(s => {
        if (s.lat == null || s.lng == null) return;
        const meta = STORE_PRIORITY_META[s.priority] || STORE_PRIORITY_META.idle;
        const nearest = findNearestBase({ lat: s.lat, lng: s.lng }, bases);
        const farAlert = s.priority === 'high' && nearest && nearest.distanceKm > 3;
        const marker = new gmaps.Marker({
          map,
          position: { lat: s.lat, lng: s.lng },
          title: `${s.name} · ${s.ordersPeriod} pedido(s) (${meta.label})`,
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: s.priority === 'high' ? 11 : s.priority === 'medium' ? 9 : 7,
            fillColor: meta.color,
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2
          }
        });
        marker.addListener('click', () => {
          const btnId = `axon-q-${String(s.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
          const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
          iw.setContent(
            `<div style="font-size:12px;min-width:185px;line-height:1.45;color:#1F2328">` +
            `<div style="font-weight:900;margin-bottom:2px">${esc(s.name)}</div>` +
            (s.address ? `<div style="color:#64748B;font-size:11px;margin-bottom:4px">${esc(s.address)}</div>` : '') +
            `<div style="font-size:11px;margin-bottom:4px">Prioridad: <b style="color:${meta.color}">${meta.label}</b> · <b>${s.ordersPeriod}</b> ped. (Hoy: ${s.ordersToday})</div>` +
            (nearest ? `<div style="font-size:11px;margin-bottom:6px;color:${farAlert ? '#EA580C' : '#475569'}">Base cercana: <b>${esc(nearest.base.name)}</b> (${nearest.distanceKm} km)${farAlert ? '<div style="font-weight:700">⚠️ Lejos de tus bases (&gt; 3 km)</div>' : ''}</div>` : '') +
            (onQuoteFromStore ? `<button id="${btnId}" type="button" style="width:100%;padding:5px 8px;border-radius:8px;background:#2563EB;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer">Cotizar desde esta tienda</button>` : '') +
            `</div>`
          );
          iw.open(map, marker);
          if (onQuoteFromStore) {
            gmaps.event.addListenerOnce(iw, 'domready', () => {
              const btn = document.getElementById(btnId);
              if (btn) btn.onclick = () => { iw.close(); onQuoteFromStore(s); };
            });
          }
        });
        overlaysRef.current.push(marker);
      });
    }

    if (showLive) {
      (liveTrips || []).forEach(t => {
        if (!t.location) return;
        overlaysRef.current.push(new gmaps.Marker({
          map,
          position: { lat: t.location.lat, lng: t.location.lng },
          title: `#${t.orderId} · ${t.driverName} (${t.elapsedMin} min)`
        }));
      });
    }
  }, [ready, hub, bases, selectedBaseId, maxRadiusKm, rings, polygons, publicCoverage, drawingPoints, drawingColor, pickupPoint, quotePoint, routePath, quoteMode, mapMode, liveTrips, showLive, alliedStores, showStores, hotZones, showHotZones, hotZoneStyle, showMeasures, selectedPolygonId, pricingMode]);

  useEffect(() => {
    if (!ready || !mapRef.current || !Array.isArray(focusBoundsPoints) || focusBoundsPoints.length < 2) return;
    const gmaps = window.google?.maps;
    if (!gmaps?.LatLngBounds) return;
    const bounds = new gmaps.LatLngBounds();
    focusBoundsPoints.forEach(pt => {
      if (pt && Number.isFinite(Number(pt.lat)) && Number.isFinite(Number(pt.lng))) {
        bounds.extend({ lat: Number(pt.lat), lng: Number(pt.lng) });
      }
    });
    if (!bounds.isEmpty()) mapRef.current.fitBounds(bounds, 48);
  }, [focusBoundsKey, ready]);

  useEffect(() => {
    const target = focusCenter || hub;
    if (mapRef.current && target?.lat && target?.lng) {
      mapRef.current.panTo({ lat: target.lat, lng: target.lng });
    }
  }, [focusCenter?.lat, focusCenter?.lng, hub?.lat, hub?.lng]);

  return <div ref={containerRef} className="w-full h-full rounded-2xl" />;
}

export default function CoverageMapCanvas(props) {
  const {
    hub,
    bases = [],
    selectedBaseId = null,
    drivers = [],
    maxRadiusKm = 10,
    rings = [],
    polygons = [],
    publicCoverage = [],
    autoFitCoverage = false,
    containerClassName = '',
    drawingPoints = [],
    drawingColor = '#10B981',
    onDrawingPointDrag,
    onDrawingPointRemove,
    onCloseDrawing,
    pickupPoint = null,
    quotePoint = null,
    routePath = [],
    quoteMode = 'hub',
    mapMode = 'explore',
    liveTrips = [],
    showLive = false,
    alliedStores = [],
    showStores = false,
    hotZones = [],
    showHotZones = false,
    hotZoneStyle = 'both',
    showMeasures = false,
    selectedPolygonId = null,
    focusCenter = null,
    focusBoundsPoints = null,
    focusBoundsKey = 0,
    pricingMode = 'polygons',
    isDark = false,
    onMapClick,
    onBaseDrag,
    onBaseSelect,
    onPickupDrag,
    onQuoteDrag,
    onQuoteFromStore,
    onPolygonSelect,
    onCloseMeasures,
    onCreateBaseFromHotZone,
    onConvertHotZoneToPolygon,
    draftKmIncl = null
  } = props;

  // Calcular ficha resumen de la zona en dibujo o seleccionada (para esquina superior derecha)
  let measureCard = null;
  let activeAxisMetrics = null;
  let activeAxisPts = null;
  if (mapMode === 'draw' && drawingPoints.length >= 2) {
    activeAxisPts = drawingPoints;
    const approxC = {
      lat: drawingPoints.reduce((a, b) => a + Number(b.lat), 0) / drawingPoints.length,
      lng: drawingPoints.reduce((a, b) => a + Number(b.lng), 0) / drawingPoints.length
    };
    const refBase = findNearestBase(approxC, bases)?.base || (hub?.lat ? hub : null);
    activeAxisMetrics = computePolygonMetrics(drawingPoints, refBase);
    if (activeAxisMetrics) {
      measureCard = {
        title: 'Nueva zona en dibujo',
        metrics: activeAxisMetrics,
        kmIncl: draftKmIncl,
        roadMaxKm: null
      };
    }
  } else if (showMeasures) {
    const targetPoly = polygons.find(p => String(p.id) === String(selectedPolygonId))
      || polygons.find(p => p.active !== false && Array.isArray(p.points) && p.points.length >= 3);
    if (targetPoly && Array.isArray(targetPoly.points) && targetPoly.points.length >= 3) {
      activeAxisPts = targetPoly.points;
      const approxC = {
        lat: activeAxisPts.reduce((a, b) => a + Number(b.lat), 0) / activeAxisPts.length,
        lng: activeAxisPts.reduce((a, b) => a + Number(b.lng), 0) / activeAxisPts.length
      };
      const refBase = findNearestBase(approxC, bases)?.base || (hub?.lat ? hub : null);
      activeAxisMetrics = computePolygonMetrics(activeAxisPts, refBase);
      if (activeAxisMetrics) {
        measureCard = {
          title: `Zona: ${targetPoly.name}`,
          metrics: activeAxisMetrics,
          kmIncl: targetPoly.moto_km_incl,
          roadMaxKm: targetPoly.road_max_km ?? null
        };
      }
    }
  }

  const useGoogle = hasGoogleMapsKey();
  const wrapperClass = containerClassName || 'w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative';

  if (useGoogle) {
    return (
      <div className={wrapperClass}>
        <GoogleCoverageMap {...props} />
        {measureCard && (
          <ZoneMeasureCornerCard
            {...measureCard}
            isDark={isDark}
            onClose={mapMode !== 'draw' ? onCloseMeasures : null}
          />
        )}
        <MapFloatingLegend rings={rings} bases={bases} pricingMode={pricingMode} showLive={showLive} showStores={showStores} showHotZones={showHotZones} hideEmptyHint={Boolean(measureCard)} isDark={isDark} />
      </div>
    );
  }

  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const visiblePublicCov = (publicCoverage || []).filter(p => p && p.visible !== false && Array.isArray(p.points) && p.points.length >= 3);

  return (
    <div className={`${wrapperClass} z-0`}>
      <MapContainer center={[hub.lat, hub.lng]} zoom={13} className="w-full h-full" scrollWheelZoom={true}>
        <TileLayer url={tileUrl} attribution="&copy; OpenStreetMap" />
        <LeafletClickHandler onMapClick={onMapClick} />
        {!autoFitCoverage && <LeafletRecenter center={focusCenter || hub} />}
        {focusBoundsPoints && focusBoundsPoints.length >= 2 && (
          <LeafletFocusBounds points={focusBoundsPoints} requestKey={focusBoundsKey} />
        )}
        {autoFitCoverage && (
          <LeafletFitCoverageBounds
            enabled={autoFitCoverage}
            hub={hub}
            maxRadiusKm={maxRadiusKm}
            publicCoverage={visiblePublicCov}
            polygons={polygons}
          />
        )}

        {/* Radio máximo (únicamente cuando se usan anillos concéntricos, nunca círculo verde falso) */}
        {(pricingMode === 'rings' || (pricingMode === 'hybrid' && rings.length > 0)) && (
          <Circle
            center={[hub.lat, hub.lng]}
            radius={(Number(maxRadiusKm) || 10) * 1000}
            pathOptions={{ color: '#64748B', weight: 2, dashArray: '6 6', fillOpacity: 0.03 }}
          />
        )}

        {/* Áreas sombreadas de Cobertura Pública (visibles para comerciantes y carrito) */}
        {visiblePublicCov.map(p => (
          <Polygon
            key={p.id}
            positions={p.points.map(pt => [pt.lat, pt.lng])}
            pathOptions={{
              color: p.color || '#10B981',
              weight: 3,
              fillColor: p.color || '#10B981',
              fillOpacity: 0.24
            }}
          >
            <Tooltip sticky>
              <div style={{ fontSize: '11px', fontWeight: 800 }}>
                🛡️ Cobertura pública: {p.name}
              </div>
            </Tooltip>
          </Polygon>
        ))}

        {/* Anillos concéntricos */}
        {(pricingMode === 'rings' || pricingMode === 'hybrid') &&
          [...rings]
            .sort((a, b) => Number(b.max_km) - Number(a.max_km))
            .map(r => (
              <Circle
                key={r.id || r.max_km}
                center={[hub.lat, hub.lng]}
                radius={Number(r.max_km) * 1000}
                pathOptions={{
                  color: r.color || '#2F81F7',
                  weight: 1.5,
                  fillColor: r.color || '#2F81F7',
                  fillOpacity: 0.07
                }}
              />
            ))}

        {/* Zonas Calientes Pro (estilo Yummy / Uber: gradiente térmico 3 capas + envolvente convexa) */}
        {showHotZones && (hotZones || []).map(z => {
          const meta = HOT_ZONE_META[z.level] || HOT_ZONE_META.warm;
          const canInteract = mapMode === 'explore';
          const renderPopup = () => (
            <Popup>
              <div style={{ fontSize: '12px', minWidth: '215px', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 900, color: meta.color, marginBottom: '2px' }}>
                  🔥 {meta.label} · {z.sectorName}
                </div>
                <div style={{ fontSize: '11px', marginBottom: '3px' }}>
                  <b>{z.ordersTotal}</b> ped. · <b>{z.storesCount}</b> comercio(s)
                  {z.trendPct !== null && (
                    <span style={{ marginLeft: '5px', fontWeight: 800, color: z.trendPct >= 0 ? '#059669' : '#64748B' }}>
                      {z.trendPct >= 0 ? `▲ +${z.trendPct}%` : `▼ ${z.trendPct}%`}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginBottom: '4px' }}>
                  {z.peakWindow ? <>⏰ Pico: <b>{z.peakWindow}</b> · </> : null}
                  🛵 Sug. <b>{z.recommendedDrivers} moto(s)</b>
                </div>
                {z.topStores?.length > 0 && (
                  <div style={{ fontSize: '11px', color: '#475569', marginBottom: '4px' }}>
                    {z.topStores.map(s => (
                      <div key={s.id}>• {s.name} ({s.bandOrders ?? s.ordersPeriod})</div>
                    ))}
                  </div>
                )}
                {z.nearestBase ? (
                  <div style={{ fontSize: '11px', marginBottom: '6px', color: z.needsBase ? '#EA580C' : '#475569' }}>
                    Base cercana: <b>{z.nearestBase.base.name}</b> ({z.nearestBase.distanceKm} km)
                    {z.needsBase && <div style={{ fontWeight: 700 }}>⚠ Sin base cerca (&gt; 1.5 km)</div>}
                  </div>
                ) : (
                  <div style={{ fontSize: '11px', marginBottom: '6px', color: '#EA580C', fontWeight: 700 }}>
                    ⚠ Sin base operativa registrada
                  </div>
                )}
                <div style={{ display: 'flex', gap: '6px' }}>
                  {onCreateBaseFromHotZone && (
                    <button
                      type="button"
                      onClick={() => onCreateBaseFromHotZone(z)}
                      style={{ flex: 1, padding: '5px 7px', borderRadius: '8px', background: '#EA580C', color: '#fff', fontSize: '11px', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                    >
                      + Base aquí
                    </button>
                  )}
                  {onConvertHotZoneToPolygon && (
                    <button
                      type="button"
                      onClick={() => onConvertHotZoneToPolygon(z)}
                      style={{ flex: 1, padding: '5px 7px', borderRadius: '8px', background: '#2563EB', color: '#fff', fontSize: '11px', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                    >
                      Zona tarifa
                    </button>
                  )}
                </div>
              </div>
            </Popup>
          );
          return (
            <React.Fragment key={z.id}>
              {/* Gradiente térmico suave de 3 capas sin bordes duros */}
              {(hotZoneStyle === 'halos' || hotZoneStyle === 'both') && (
                <>
                  <Circle
                    center={[z.centroid.lat, z.centroid.lng]}
                    radius={Math.round(z.radiusMeters * 1.4)}
                    interactive={false}
                    pathOptions={{ stroke: false, fillColor: meta.midColor, fillOpacity: meta.outerOpacity }}
                  />
                  <Circle
                    center={[z.centroid.lat, z.centroid.lng]}
                    radius={Math.round(z.radiusMeters * 0.95)}
                    interactive={false}
                    pathOptions={{ stroke: false, fillColor: meta.midColor, fillOpacity: meta.midOpacity }}
                  />
                  <Circle
                    center={[z.centroid.lat, z.centroid.lng]}
                    radius={Math.round(z.radiusMeters * 0.55)}
                    interactive={canInteract && hotZoneStyle === 'halos'}
                    pathOptions={{ stroke: false, fillColor: meta.color, fillOpacity: meta.coreOpacity }}
                  >
                    {canInteract && hotZoneStyle === 'halos' && (
                      <>
                        <Tooltip sticky>
                          <span style={{ fontSize: '11px', fontWeight: 800 }}>
                            🔥 {meta.label} · {z.ordersTotal} ped. / {z.storesCount} tiendas
                          </span>
                        </Tooltip>
                        {renderPopup()}
                      </>
                    )}
                  </Circle>
                </>
              )}

              {/* Envolvente convexa orgánica alrededor de las tiendas del grupo */}
              {(hotZoneStyle === 'hull' || hotZoneStyle === 'both') && Array.isArray(z.hullPoints) && z.hullPoints.length >= 3 && (
                <Polygon
                  positions={z.hullPoints.map(pt => [pt.lat, pt.lng])}
                  interactive={canInteract}
                  pathOptions={{
                    color: meta.color,
                    weight: z.level === 'peak' ? 2.2 : 1.5,
                    dashArray: z.level === 'warm' ? '5 5' : undefined,
                    opacity: 0.8,
                    fillColor: meta.color,
                    fillOpacity: hotZoneStyle === 'hull' ? meta.coreOpacity : 0.08
                  }}
                >
                  {canInteract && (
                    <>
                      <Tooltip sticky>
                        <div style={{ fontSize: '11px', fontWeight: 800, lineHeight: 1.35 }}>
                          <div>🔥 {meta.label} · {z.sectorName}</div>
                          <div style={{ fontFamily: 'monospace' }}>
                            {z.ordersTotal} ped. · {z.storesCount} tiendas{z.peakWindow ? ` · Pico ${z.peakWindow}` : ''}
                          </div>
                        </div>
                      </Tooltip>
                      {renderPopup()}
                    </>
                  )}
                </Polygon>
              )}

              {/* Mini-badge limpio en el borde norte (no tapa los íconos 🏪) */}
              {z.northPoint && (
                <Marker
                  position={[z.northPoint.lat, z.northPoint.lng]}
                  interactive={false}
                  icon={makeMeasureBadge(`🔥 ${z.ordersTotal} ped · ${z.storesCount} t.`, meta.color, 'translate(-50%,-125%)')}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Polígonos guardados con tooltip y medidas resumidas */}
        {polygons.map(p => {
          if (p.active === false || !Array.isArray(p.points) || p.points.length < 3) return null;
          const isSelected = String(p.id) === String(selectedPolygonId);
          const pm = computePolygonMetrics(p.points);
          return (
            <Polygon
              key={p.id}
              positions={p.points.map(pt => [pt.lat, pt.lng])}
              pathOptions={{
                color: p.color || '#2F81F7',
                weight: isSelected ? 3 : 2,
                fillColor: p.color || '#2F81F7',
                fillOpacity: isSelected ? 0.3 : 0.2
              }}
              eventHandlers={{
                click: () => { if (onPolygonSelect) onPolygonSelect(p.id); }
              }}
            >
              <Tooltip sticky>
                <div style={{ fontSize: '11px', fontWeight: 700, lineHeight: 1.35 }}>
                  <div>{p.name}</div>
                  <div style={{ fontFamily: 'monospace' }}>
                    🏍 ${Number(p.moto_price || 0).toFixed(2)} · 🚗 ${Number(p.car_price || 0).toFixed(2)}
                  </div>
                  {pm && (
                    <div style={{ fontSize: '10px', opacity: 0.85, fontFamily: 'monospace' }}>
                      ↕ {pm.northSouthKm}km · ↔ {pm.eastWestKm}km · ↗ {pm.maxSpanKm}km
                    </div>
                  )}
                </div>
              </Tooltip>
            </Polygon>
          );
        })}

        {/* Ejes de referencia limpios en los bordes (sin encimar texto en el centro) */}
        {activeAxisMetrics && (
          <>
            {/* Eje Norte - Sur (etiqueta arriba afuera del polígono) */}
            <Polyline
              positions={[[activeAxisMetrics.northPoint.lat, activeAxisMetrics.northPoint.lng], [activeAxisMetrics.southPoint.lat, activeAxisMetrics.southPoint.lng]]}
              pathOptions={{ color: '#2563EB', weight: 2, dashArray: '5 5', opacity: 0.85 }}
            />
            <Marker
              position={[activeAxisMetrics.northPoint.lat, activeAxisMetrics.northPoint.lng]}
              interactive={false}
              icon={makeMeasureBadge(`Largo ${activeAxisMetrics.northSouthKm} km`, '#2563EB', 'translate(-50%,-135%)')}
            />

            {/* Eje Este - Oeste (etiqueta a la derecha afuera del polígono) */}
            <Polyline
              positions={[[activeAxisMetrics.westPoint.lat, activeAxisMetrics.westPoint.lng], [activeAxisMetrics.eastPoint.lat, activeAxisMetrics.eastPoint.lng]]}
              pathOptions={{ color: '#059669', weight: 2, dashArray: '5 5', opacity: 0.85 }}
            />
            <Marker
              position={[activeAxisMetrics.eastPoint.lat, activeAxisMetrics.eastPoint.lng]}
              interactive={false}
              icon={makeMeasureBadge(`Ancho ${activeAxisMetrics.eastWestKm} km`, '#059669', 'translate(10%,-50%)')}
            />

            {/* Diagonal sutil (valor legible en la ficha de la esquina derecha) */}
            {activeAxisPts?.length >= 3 && (
              <Polyline
                positions={[[activeAxisMetrics.farthestPair[0].lat, activeAxisMetrics.farthestPair[0].lng], [activeAxisMetrics.farthestPair[1].lat, activeAxisMetrics.farthestPair[1].lng]]}
                pathOptions={{ color: '#EA580C', weight: 1.8, dashArray: '3 6', opacity: 0.7 }}
              />
            )}

            {/* Conector sutil Base -> Centro solo si hay distancia apreciable (sin badge tapando calles) */}
            {activeAxisMetrics.basePoint && activeAxisMetrics.fromBaseKm !== null && activeAxisMetrics.fromBaseKm >= 0.15 && (
              <Polyline
                positions={[[activeAxisMetrics.basePoint.lat, activeAxisMetrics.basePoint.lng], [activeAxisMetrics.centroid.lat, activeAxisMetrics.centroid.lng]]}
                pathOptions={{ color: '#475569', weight: 1.8, dashArray: '6 5', opacity: 0.65 }}
              />
            )}
          </>
        )}

        {/* Ruta real calle por calle (OSRM / Google Routes API) */}
        {Array.isArray(routePath) && routePath.length >= 2 && (
          <>
            <Polyline
              positions={routePath.map(pt => [pt.lat, pt.lng])}
              pathOptions={{ color: '#FFFFFF', weight: 8, opacity: 0.75 }}
            />
            <Polyline
              positions={routePath.map(pt => [pt.lat, pt.lng])}
              pathOptions={{ color: '#0969DA', weight: 4.5, opacity: 0.95 }}
            />
          </>
        )}

        {/* Borrador de polígono pin por pin (numerados, arrastrables y cierre en pin 1) */}
        {drawingPoints.length > 0 && (
          <>
            {drawingPoints.length >= 3 ? (
              <Polygon
                positions={drawingPoints.map(pt => [pt.lat, pt.lng])}
                pathOptions={{
                  color: drawingColor,
                  weight: 2.5,
                  dashArray: '6 5',
                  fillColor: drawingColor,
                  fillOpacity: 0.22
                }}
              />
            ) : (
              <Polyline
                positions={drawingPoints.map(pt => [pt.lat, pt.lng])}
                pathOptions={{ color: drawingColor, weight: 2.5, dashArray: '5 5' }}
              />
            )}
            {drawingPoints.length >= 2 && computePolygonMetrics(drawingPoints)?.segments
              .filter(seg => seg.distanceKm >= 0.25)
              .map((seg, i) => (
                <Marker
                  key={`seg-${i}`}
                  position={[seg.mid.lat, seg.mid.lng]}
                  interactive={false}
                  icon={makeMeasureBadge(`${seg.distanceKm} km`, '#1E293B')}
                />
              ))}
            {drawingPoints.map((pt, idx) => {
              const canClose = idx === 0 && drawingPoints.length >= 3;
              return (
                <Marker
                  key={`pin-${idx}`}
                  position={[pt.lat, pt.lng]}
                  draggable={true}
                  icon={makeNumberedVertexPin(idx + 1, drawingColor, canClose)}
                  eventHandlers={{
                    dragend: (e) => {
                      const p = e.target.getLatLng();
                      if (onDrawingPointDrag) onDrawingPointDrag(idx, { lat: p.lat, lng: p.lng });
                    },
                    contextmenu: () => {
                      if (onDrawingPointRemove) onDrawingPointRemove(idx);
                    },
                    click: () => {
                      if (canClose && onCloseDrawing) onCloseDrawing();
                    }
                  }}
                >
                  <Tooltip direction="top" offset={[0, -10]}>
                    <span style={{ fontSize: '10px', fontWeight: 700 }}>
                      {canClose
                        ? 'Toca el pin 1 para cerrar y sombrear'
                        : `Pin ${idx + 1} · arrastra o clic derecho para quitar`}
                    </span>
                  </Tooltip>
                </Marker>
              );
            })}
          </>
        )}

        {/* Punteros de colores para cada Base / Punto de Reunión (sin letra "B") */}
        {bases.map(b => {
          const isSelected = String(b.id) === String(selectedBaseId);
          const assignedDrivers = (b.driver_ids || [])
            .map(id => drivers.find(d => String(d.id) === String(id)))
            .filter(Boolean);
          return (
            <Marker
              key={b.id}
              position={[Number(b.lat), Number(b.lng)]}
              icon={makeBasePointer(b.color || '#2563EB', isSelected, assignedDrivers.length)}
              draggable={mapMode === 'add_base'}
              eventHandlers={{
                click: () => { if (onBaseSelect) onBaseSelect(b.id); },
                dragend: (e) => {
                  const p = e.target.getLatLng();
                  if (onBaseDrag) onBaseDrag(b.id, { lat: p.lat, lng: p.lng });
                }
              }}
            >
              <Tooltip direction="top" offset={[0, -34]}>
                <div style={{ fontSize: '11px', fontWeight: 800 }}>
                  {b.name} · {assignedDrivers.length} asignado(s)
                </div>
              </Tooltip>
              <Popup>
                <div style={{ fontSize: '12px', minWidth: '170px', lineHeight: 1.45 }}>
                  <div style={{ fontWeight: 900, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '9999px', background: b.color || '#2563EB', display: 'inline-block' }} />
                    {b.name}
                  </div>
                  {assignedDrivers.length === 0 ? (
                    <div style={{ color: '#64748B', fontSize: '11px' }}>Sin motorizados asignados aún.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      {assignedDrivers.map(d => (
                        <div key={d.id} style={{ fontSize: '11px', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                          <span>{d.vehicle_type === 'car' ? '🚗' : '🏍️'} <b>{d.name}</b></span>
                          <span>{d.status === 'disponible' ? '🟢' : d.status === 'ocupado' ? '🔵' : d.status === 'accidentado' ? '⚠️' : '💤'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Pin A: Recogida en tienda (modo A -> B) */}
        {quoteMode === 'a2b' && pickupPoint && (
          <Marker
            position={[pickupPoint.lat, pickupPoint.lng]}
            icon={pickupIcon}
            draggable={mapMode === 'quote'}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                if (onPickupDrag) onPickupDrag({ lat: p.lat, lng: p.lng });
              }
            }}
          >
            <Tooltip direction="top" offset={[0, -14]}>Recogida (Tienda A)</Tooltip>
          </Marker>
        )}

        {/* Pin $: Destino (arrastrable) */}
        {quotePoint && (
          <Marker
            position={[quotePoint.lat, quotePoint.lng]}
            icon={destIcon}
            draggable={mapMode === 'quote'}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                if (onQuoteDrag) onQuoteDrag({ lat: p.lat, lng: p.lng });
              }
            }}
          >
            <Tooltip direction="top" offset={[0, -14]}>Entrega ($)</Tooltip>
          </Marker>
        )}

        {/* Capa de Tiendas Aliadas con prioridad por volumen de pedidos */}
        {showStores && (alliedStores || []).map(s => {
          if (s.lat == null || s.lng == null) return null;
          const meta = STORE_PRIORITY_META[s.priority] || STORE_PRIORITY_META.idle;
          const nearest = findNearestBase({ lat: s.lat, lng: s.lng }, bases);
          const farAlert = s.priority === 'high' && nearest && nearest.distanceKm > 3;
          return (
            <Marker key={s.id} position={[s.lat, s.lng]} icon={makeStoreIcon(s.priority, s.ordersPeriod)}>
              <Tooltip direction="top" offset={[0, -18]}>
                <div style={{ fontSize: '11px', fontWeight: 800 }}>
                  {s.name} · {s.ordersPeriod} ped. ({meta.label})
                </div>
              </Tooltip>
              <Popup>
                <div style={{ fontSize: '12px', minWidth: '185px', lineHeight: 1.45 }}>
                  <div style={{ fontWeight: 900, marginBottom: '2px' }}>{s.name}</div>
                  {s.address && <div style={{ color: '#64748B', fontSize: '11px', marginBottom: '4px' }}>{s.address}</div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
                    <span>Prioridad: <b style={{ color: meta.color }}>{meta.label}</b></span>
                    <span><b>{s.ordersPeriod}</b> ped. (Hoy: {s.ordersToday})</span>
                  </div>
                  {nearest && (
                    <div style={{ fontSize: '11px', marginBottom: '6px', color: farAlert ? '#EA580C' : '#475569' }}>
                      Base cercana: <b>{nearest.base.name}</b> ({nearest.distanceKm} km)
                      {farAlert && <div style={{ fontWeight: 700 }}>⚠️ Lejos de tus bases (&gt; 3 km)</div>}
                    </div>
                  )}
                  {onQuoteFromStore && (
                    <button
                      type="button"
                      onClick={() => onQuoteFromStore(s)}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '8px', background: '#2563EB', color: '#fff', fontSize: '11px', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                    >
                      Cotizar desde esta tienda
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Capa en vivo On-Time (viajes con GPS + antigüedad de señal) */}
        {showLive && (liveTrips || []).map(t => {
          if (!t.location) return null;
          const age = t.location.ageSec;
          const ageLabel = age === null ? '—' : age < 60 ? `hace ${age} s` : `hace ${Math.floor(age / 60)} min`;
          const ageColor = t.location.signalStatus === 'fresh' ? '#10B981' : t.location.signalStatus === 'stale' ? '#D97706' : '#EA580C';
          return (
            <Marker key={t.orderId} position={[t.location.lat, t.location.lng]} icon={makeLiveIcon(t.slaStatus)}>
              <Popup>
                <div style={{ fontSize: '12px', lineHeight: 1.45, minWidth: '175px' }}>
                  <div style={{ fontWeight: 800 }}>Pedido #{t.orderId}</div>
                  <div>Chofer: <b>{t.driverName}</b></div>
                  <div>Cliente: {t.customerName}</div>
                  <div>Tiempo: <b>{t.elapsedMin} min</b></div>
                  <div style={{ color: ageColor, fontWeight: 700 }}>
                    Señal: {ageLabel} ({t.location.source === 'miniapp' ? 'App' : 'Telegram'})
                  </div>
                  {t.location.speed !== null && t.location.speed !== undefined && (
                    <div>Velocidad: <b>{t.location.speed} km/h</b></div>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {measureCard && (
        <ZoneMeasureCornerCard
          {...measureCard}
          isDark={isDark}
          onClose={mapMode !== 'draw' ? onCloseMeasures : null}
        />
      )}
      <MapFloatingLegend rings={rings} bases={bases} pricingMode={pricingMode} showLive={showLive} showStores={showStores} showHotZones={showHotZones} hideEmptyHint={Boolean(measureCard)} isDark={isDark} />
    </div>
  );
}
