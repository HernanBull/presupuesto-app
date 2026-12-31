import React, { useEffect, useRef, useState } from 'react';
import {
  MapContainer, TileLayer, Marker, Circle, Polygon, Polyline,
  Tooltip, Popup, useMapEvents, useMap
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { hasGoogleMapsKey, loadGoogleMaps, STORE_PRIORITY_META, findNearestBase, computePolygonMetrics } from '../services/mapsService';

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
const vertexIcon = L.divIcon({
  className: 'axon-vertex-pin',
  html: `<div style="width:12px;height:12px;border-radius:9999px;background:#2F81F7;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6]
});

const makeMeasureBadge = (label, bg = '#0F172A', border = '#FFFFFF') =>
  L.divIcon({
    className: 'axon-measure-badge',
    html: `<div style="display:inline-flex;align-items:center;white-space:nowrap;padding:2px 6px;border-radius:9999px;background:${bg};color:#fff;font-size:10px;font-weight:800;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;border:1.5px solid ${border};box-shadow:0 2px 6px rgba(0,0,0,0.28);transform:translate(-50%,-50%);">${label}</div>`,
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

function MapFloatingLegend({ rings, bases = [], pricingMode, showLive, showStores, isDark }) {
  const bg = isDark
    ? 'bg-[#161B22]/90 border-[#30363D] text-[#E6EDF3]'
    : 'bg-white/95 border-[#D0D7DE] text-[#1F2328]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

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
          {showStores && (
            <div className="space-y-1">
              <p className="font-black uppercase tracking-wider text-[10px]">Prioridad de Tiendas</p>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#EA580C]" /> Alta (VIP)</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#2563EB]" /> Media</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#059669]" /> Baja</div>
              <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded bg-[#64748B]" /> Sin mov.</div>
            </div>
          )}
          {bases.length > 0 && (
            <div className={`space-y-1 ${showStores ? 'pt-1 border-t border-inherit' : ''}`}>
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
          {!showStores && bases.length === 0 && !((pricingMode === 'rings' || pricingMode === 'hybrid') && rings.length > 0) && (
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
  drawingPoints,
  pickupPoint,
  quotePoint,
  routePath,
  quoteMode,
  mapMode = 'explore',
  liveTrips,
  showLive,
  alliedStores = [],
  showStores = false,
  showMeasures = false,
  selectedPolygonId = null,
  focusCenter = null,
  pricingMode,
  isDark,
  onMapClick,
  onBaseDrag,
  onBaseSelect,
  onPickupDrag,
  onQuoteDrag,
  onQuoteFromStore,
  onPolygonSelect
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

    // Ejes de referencia (N-S, E-O, Diagonal, Km 0 -> Centro) en Google Maps
    const drawGoogleAxes = (pts, colorBase = null) => {
      const refBase = findNearestBase(
        { lat: pts.reduce((a, b) => a + Number(b.lat), 0) / pts.length, lng: pts.reduce((a, b) => a + Number(b.lng), 0) / pts.length },
        bases
      )?.base || (hub?.lat ? hub : null);
      const m = computePolygonMetrics(pts, refBase);
      if (!m) return;
      const dashLine = (path, color, label) => {
        overlaysRef.current.push(new gmaps.Polyline({
          map,
          path,
          strokeOpacity: 0,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.95, strokeColor: color, scale: 2.5 }, offset: '0', repeat: '10px' }],
          clickable: false
        }));
        const mid = { lat: (path[0].lat + path[1].lat) / 2, lng: (path[0].lng + path[1].lng) / 2 };
        overlaysRef.current.push(new gmaps.Marker({
          map,
          position: mid,
          clickable: false,
          icon: { path: gmaps.SymbolPath.CIRCLE, scale: 0 },
          label: { text: label, color: '#FFFFFF', fontSize: '10px', fontWeight: '700', className: 'px-1' }
        }));
      };
      dashLine([m.northPoint, m.southPoint], '#2563EB', `↕ ${m.northSouthKm} km`);
      dashLine([m.westPoint, m.eastPoint], '#059669', `↔ ${m.eastWestKm} km`);
      if (pts.length >= 3) {
        dashLine(m.farthestPair, '#EA580C', `↗ ${m.maxSpanKm} km`);
      }
      if (m.basePoint && m.fromBaseKm !== null) {
        dashLine([m.basePoint, m.centroid], colorBase || '#64748B', `Km0 → ${m.fromBaseKm} km`);
      }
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
      overlaysRef.current.push(new gmaps.Polyline({
        map,
        path: drawingPoints,
        strokeColor: '#2F81F7',
        strokeOpacity: 0.95,
        strokeWeight: 2.5,
        clickable: false
      }));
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
  }, [ready, hub, bases, selectedBaseId, maxRadiusKm, rings, polygons, drawingPoints, pickupPoint, quotePoint, routePath, quoteMode, mapMode, liveTrips, showLive, alliedStores, showStores, showMeasures, selectedPolygonId, pricingMode]);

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
    drawingPoints = [],
    pickupPoint = null,
    quotePoint = null,
    routePath = [],
    quoteMode = 'hub',
    mapMode = 'explore',
    liveTrips = [],
    showLive = false,
    alliedStores = [],
    showStores = false,
    showMeasures = false,
    selectedPolygonId = null,
    focusCenter = null,
    pricingMode = 'polygons',
    isDark = false,
    onMapClick,
    onBaseDrag,
    onBaseSelect,
    onPickupDrag,
    onQuoteDrag,
    onQuoteFromStore,
    onPolygonSelect
  } = props;

  const useGoogle = hasGoogleMapsKey();

  if (useGoogle) {
    return (
      <div className="w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative">
        <GoogleCoverageMap {...props} />
        <MapFloatingLegend rings={rings} bases={bases} pricingMode={pricingMode} showLive={showLive} showStores={showStores} isDark={isDark} />
      </div>
    );
  }

  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  return (
    <div className="w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative z-0">
      <MapContainer center={[hub.lat, hub.lng]} zoom={13} className="w-full h-full" scrollWheelZoom={true}>
        <TileLayer url={tileUrl} attribution="&copy; OpenStreetMap" />
        <LeafletClickHandler onMapClick={onMapClick} />
        <LeafletRecenter center={focusCenter || hub} />

        {/* Radio máximo (solo visible cuando se usan anillos) */}
        {(pricingMode === 'rings' || (pricingMode === 'hybrid' && rings.length > 0)) && (
          <Circle
            center={[hub.lat, hub.lng]}
            radius={(Number(maxRadiusKm) || 10) * 1000}
            pathOptions={{ color: '#64748B', weight: 2, dashArray: '6 6', fillOpacity: 0.03 }}
          />
        )}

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

        {/* Ejes de referencia visual N-S, E-O, Diagonal y Km 0 -> Centro */}
        {(() => {
          let activePts = null;
          if (mapMode === 'draw' && drawingPoints.length >= 2) {
            activePts = drawingPoints;
          } else if (showMeasures) {
            const targetPoly = polygons.find(p => String(p.id) === String(selectedPolygonId))
              || polygons.find(p => p.active !== false && Array.isArray(p.points) && p.points.length >= 3);
            if (targetPoly && Array.isArray(targetPoly.points) && targetPoly.points.length >= 3) {
              activePts = targetPoly.points;
            }
          }
          if (!activePts) return null;
          const approxCenter = {
            lat: activePts.reduce((a, b) => a + Number(b.lat), 0) / activePts.length,
            lng: activePts.reduce((a, b) => a + Number(b.lng), 0) / activePts.length
          };
          const refBase = findNearestBase(approxCenter, bases)?.base || (hub?.lat ? hub : null);
          const m = computePolygonMetrics(activePts, refBase);
          if (!m) return null;
          const midPt = (a, b) => [(Number(a.lat) + Number(b.lat)) / 2, (Number(a.lng) + Number(b.lng)) / 2];
          return (
            <>
              {/* Eje Norte - Sur */}
              <Polyline
                positions={[[m.northPoint.lat, m.northPoint.lng], [m.southPoint.lat, m.southPoint.lng]]}
                pathOptions={{ color: '#2563EB', weight: 2, dashArray: '5 5', opacity: 0.9 }}
              />
              <Marker position={midPt(m.northPoint, m.southPoint)} interactive={false} icon={makeMeasureBadge(`↕ ${m.northSouthKm} km`, '#2563EB')} />

              {/* Eje Este - Oeste */}
              <Polyline
                positions={[[m.westPoint.lat, m.westPoint.lng], [m.eastPoint.lat, m.eastPoint.lng]]}
                pathOptions={{ color: '#059669', weight: 2, dashArray: '5 5', opacity: 0.9 }}
              />
              <Marker position={midPt(m.westPoint, m.eastPoint)} interactive={false} icon={makeMeasureBadge(`↔ ${m.eastWestKm} km`, '#059669')} />

              {/* Diagonal / tramo más largo dentro de la zona */}
              {activePts.length >= 3 && (
                <>
                  <Polyline
                    positions={[[m.farthestPair[0].lat, m.farthestPair[0].lng], [m.farthestPair[1].lat, m.farthestPair[1].lng]]}
                    pathOptions={{ color: '#EA580C', weight: 2.2, dashArray: '3 5', opacity: 0.9 }}
                  />
                  <Marker position={midPt(m.farthestPair[0], m.farthestPair[1])} interactive={false} icon={makeMeasureBadge(`↗ ${m.maxSpanKm} km`, '#EA580C')} />
                </>
              )}

              {/* Línea de referencia Km 0 (Base más cercana) -> Centro de la zona */}
              {m.basePoint && m.fromBaseKm !== null && (
                <>
                  <Polyline
                    positions={[[m.basePoint.lat, m.basePoint.lng], [m.centroid.lat, m.centroid.lng]]}
                    pathOptions={{ color: '#475569', weight: 2, dashArray: '6 4', opacity: 0.85 }}
                  />
                  <Marker position={midPt(m.basePoint, m.centroid)} interactive={false} icon={makeMeasureBadge(`Km 0 → ${m.fromBaseKm} km`, '#334155')} />
                </>
              )}
            </>
          );
        })()}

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

        {/* Borrador de polígono en dibujo con etiqueta de distancia por tramo */}
        {drawingPoints.length > 0 && (
          <>
            <Polyline
              positions={drawingPoints.map(pt => [pt.lat, pt.lng])}
              pathOptions={{ color: '#2F81F7', weight: 2.5, dashArray: '5 5' }}
            />
            {drawingPoints.length >= 2 && computePolygonMetrics(drawingPoints)?.segments.map((seg, i) => (
              <Marker
                key={`seg-${i}`}
                position={[seg.mid.lat, seg.mid.lng]}
                interactive={false}
                icon={makeMeasureBadge(`${seg.distanceKm} km`, '#1E293B')}
              />
            ))}
            {drawingPoints.map((pt, idx) => (
              <Marker key={idx} position={[pt.lat, pt.lng]} icon={vertexIcon} />
            ))}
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

        {/* Capa en vivo On-Time (viajes con GPS) */}
        {showLive && (liveTrips || []).map(t => {
          if (!t.location) return null;
          return (
            <Marker key={t.orderId} position={[t.location.lat, t.location.lng]} icon={makeLiveIcon(t.slaStatus)}>
              <Popup>
                <div style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  <div style={{ fontWeight: 800 }}>Pedido #{t.orderId}</div>
                  <div>Chofer: <b>{t.driverName}</b></div>
                  <div>Cliente: {t.customerName}</div>
                  <div>Tiempo: <b>{t.elapsedMin} min</b></div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      <MapFloatingLegend rings={rings} bases={bases} pricingMode={pricingMode} showLive={showLive} showStores={showStores} isDark={isDark} />
    </div>
  );
}
