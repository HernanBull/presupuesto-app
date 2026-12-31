import React, { useEffect, useRef, useState } from 'react';
import {
  MapContainer, TileLayer, Marker, Circle, Polygon, Polyline,
  Tooltip, Popup, useMapEvents, useMap
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { hasGoogleMapsKey, loadGoogleMaps } from '../services/mapsService';

const makePin = (bg, label, size = 28) =>
  L.divIcon({
    className: 'axon-map-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${Math.round(size * 0.44)}px;font-weight:900;">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });

const hubIcon = makePin('#0969DA', 'B', 30);
const pickupIcon = makePin('#D29922', 'A', 28);
const destIcon = makePin('#1A7F37', '$', 28);
const vertexIcon = L.divIcon({
  className: 'axon-vertex-pin',
  html: `<div style="width:12px;height:12px;border-radius:9999px;background:#2F81F7;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6]
});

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

function MapFloatingLegend({ rings, pricingMode, showLive, isDark }) {
  const bg = isDark
    ? 'bg-[#161B22]/90 border-[#30363D] text-[#E6EDF3]'
    : 'bg-white/95 border-[#D0D7DE] text-[#1F2328]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  return (
    <div className={`absolute bottom-3 left-3 z-[400] border rounded-xl px-3 py-2 backdrop-blur-md shadow-lg text-[11px] max-w-[230px] pointer-events-auto ${bg}`}>
      {showLive ? (
        <div className="space-y-1">
          <p className="font-black uppercase tracking-wider text-[10px] mb-1">Semáforo On-Time</p>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> A tiempo (&lt; 25 min)</div>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Atención (25–40 min)</div>
          <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Retrasado (&gt; 40 min)</div>
        </div>
      ) : (pricingMode === 'rings' || pricingMode === 'hybrid') && rings.length > 0 ? (
        <div className="space-y-1">
          <p className="font-black uppercase tracking-wider text-[10px] mb-1">Rangos de Distancia</p>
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
      ) : (
        <p className={muted}>Toca el mapa para cotizar o dibujar una zona.</p>
      )}
    </div>
  );
}

function GoogleCoverageMap({
  hub,
  maxRadiusKm,
  rings,
  polygons,
  drawingPoints,
  pickupPoint,
  quotePoint,
  routePath,
  quoteMode,
  liveTrips,
  showLive,
  pricingMode,
  isDark,
  onMapClick,
  onHubDrag,
  onPickupDrag,
  onQuoteDrag
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const [ready, setReady] = useState(false);

  const onMapClickRef = useRef(onMapClick);
  const onHubDragRef = useRef(onHubDrag);
  const onPickupDragRef = useRef(onPickupDrag);
  const onQuoteDragRef = useRef(onQuoteDrag);
  onMapClickRef.current = onMapClick;
  onHubDragRef.current = onHubDrag;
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
      overlaysRef.current.push(new gmaps.Polygon({
        map,
        paths: p.points,
        strokeColor: p.color || '#2F81F7',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: p.color || '#2F81F7',
        fillOpacity: 0.22,
        clickable: false
      }));
    });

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

    const hubMarker = new gmaps.Marker({
      map,
      position: { lat: hub.lat, lng: hub.lng },
      draggable: true,
      title: 'Base Operativa',
      label: { text: 'B', color: '#FFFFFF', fontWeight: 'bold' }
    });
    hubMarker.addListener('dragend', (e) => {
      if (e.latLng && onHubDragRef.current) onHubDragRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
    });
    overlaysRef.current.push(hubMarker);

    if (quoteMode === 'a2b' && pickupPoint) {
      const aMarker = new gmaps.Marker({
        map,
        position: pickupPoint,
        draggable: true,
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
        draggable: true,
        title: 'Destino ($)',
        label: { text: '$', color: '#FFFFFF', fontWeight: 'bold' }
      });
      qMarker.addListener('dragend', (e) => {
        if (e.latLng && onQuoteDragRef.current) onQuoteDragRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      });
      overlaysRef.current.push(qMarker);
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
  }, [ready, hub, maxRadiusKm, rings, polygons, drawingPoints, pickupPoint, quotePoint, routePath, quoteMode, liveTrips, showLive, pricingMode]);

  useEffect(() => {
    if (mapRef.current && hub?.lat && hub?.lng) {
      mapRef.current.panTo({ lat: hub.lat, lng: hub.lng });
    }
  }, [hub?.lat, hub?.lng]);

  return <div ref={containerRef} className="w-full h-full rounded-2xl" />;
}

export default function CoverageMapCanvas(props) {
  const {
    hub,
    maxRadiusKm = 10,
    rings = [],
    polygons = [],
    drawingPoints = [],
    pickupPoint = null,
    quotePoint = null,
    routePath = [],
    quoteMode = 'hub',
    liveTrips = [],
    showLive = false,
    pricingMode = 'hybrid',
    isDark = false,
    onMapClick,
    onHubDrag,
    onPickupDrag,
    onQuoteDrag
  } = props;

  const useGoogle = hasGoogleMapsKey();

  if (useGoogle) {
    return (
      <div className="w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative">
        <GoogleCoverageMap {...props} />
        <MapFloatingLegend rings={rings} pricingMode={pricingMode} showLive={showLive} isDark={isDark} />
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
        <LeafletRecenter center={hub} />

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

        {/* Polígonos guardados con tooltip */}
        {polygons.map(p => {
          if (p.active === false || !Array.isArray(p.points) || p.points.length < 3) return null;
          return (
            <Polygon
              key={p.id}
              positions={p.points.map(pt => [pt.lat, pt.lng])}
              pathOptions={{
                color: p.color || '#2F81F7',
                weight: 2,
                fillColor: p.color || '#2F81F7',
                fillOpacity: 0.22
              }}
            >
              <Tooltip sticky>
                <div style={{ fontSize: '11px', fontWeight: 700 }}>
                  <div>{p.name}</div>
                  <div style={{ fontFamily: 'monospace' }}>
                    🏍 ${Number(p.moto_price || 0).toFixed(2)} · 🚗 ${Number(p.car_price || 0).toFixed(2)}
                  </div>
                </div>
              </Tooltip>
            </Polygon>
          );
        })}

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

        {/* Borrador de polígono en dibujo */}
        {drawingPoints.length > 0 && (
          <>
            <Polyline
              positions={drawingPoints.map(pt => [pt.lat, pt.lng])}
              pathOptions={{ color: '#2F81F7', weight: 2.5, dashArray: '5 5' }}
            />
            {drawingPoints.map((pt, idx) => (
              <Marker key={idx} position={[pt.lat, pt.lng]} icon={vertexIcon} />
            ))}
          </>
        )}

        {/* Base operativa (arrastrable) */}
        <Marker
          position={[hub.lat, hub.lng]}
          icon={hubIcon}
          draggable={true}
          eventHandlers={{
            dragend: (e) => {
              const p = e.target.getLatLng();
              if (onHubDrag) onHubDrag({ lat: p.lat, lng: p.lng });
            }
          }}
        >
          <Tooltip direction="top" offset={[0, -14]}>Base Operativa</Tooltip>
        </Marker>

        {/* Pin A: Recogida en tienda (modo A -> B) */}
        {quoteMode === 'a2b' && pickupPoint && (
          <Marker
            position={[pickupPoint.lat, pickupPoint.lng]}
            icon={pickupIcon}
            draggable={true}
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
            draggable={true}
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

      <MapFloatingLegend rings={rings} pricingMode={pricingMode} showLive={showLive} isDark={isDark} />
    </div>
  );
}
