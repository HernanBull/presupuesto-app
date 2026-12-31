import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Circle, Polygon, Polyline, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { hasGoogleMapsKey, loadGoogleMaps } from '../services/mapsService';

// Iconos Leaflet sin depender de imágenes externas rotas en build
const hubIcon = L.divIcon({
  className: 'axon-hub-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0969DA;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:900;">B</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14]
});

const quoteIcon = L.divIcon({
  className: 'axon-quote-pin',
  html: `<div style="width:24px;height:24px;border-radius:9999px;background:#1A7F37;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;">$</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

const vertexIcon = L.divIcon({
  className: 'axon-vertex-pin',
  html: `<div style="width:12px;height:12px;border-radius:9999px;background:#2F81F7;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6]
});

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

function GoogleCoverageMap({
  hub,
  maxRadiusKm,
  rings,
  polygons,
  drawingPoints,
  quotePoint,
  pricingMode,
  isDark,
  onMapClick,
  onHubDrag
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const [ready, setReady] = useState(false);

  const onMapClickRef = useRef(onMapClick);
  const onHubDragRef = useRef(onHubDrag);
  onMapClickRef.current = onMapClick;
  onHubDragRef.current = onHubDrag;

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

  // Re-sincronizar overlays cuando cambian hub, anillos, polígonos o modo dibujo
  useEffect(() => {
    const gmaps = window.google?.maps;
    const map = mapRef.current;
    if (!ready || !gmaps || !map) return;

    overlaysRef.current.forEach(o => o.setMap(null));
    overlaysRef.current = [];

    // Círculo de alcance máximo
    const maxCircle = new gmaps.Circle({
      map,
      center: { lat: hub.lat, lng: hub.lng },
      radius: (Number(maxRadiusKm) || 10) * 1000,
      strokeColor: '#64748B',
      strokeOpacity: 0.7,
      strokeWeight: 2,
      fillColor: '#64748B',
      fillOpacity: 0.04,
      clickable: false
    });
    overlaysRef.current.push(maxCircle);

    // Anillos concéntricos
    if (pricingMode === 'rings' || pricingMode === 'hybrid') {
      [...rings]
        .sort((a, b) => Number(b.max_km) - Number(a.max_km))
        .forEach(r => {
          const c = new gmaps.Circle({
            map,
            center: { lat: hub.lat, lng: hub.lng },
            radius: Number(r.max_km) * 1000,
            strokeColor: r.color || '#2F81F7',
            strokeOpacity: 0.75,
            strokeWeight: 1.5,
            fillColor: r.color || '#2F81F7',
            fillOpacity: 0.08,
            clickable: false
          });
          overlaysRef.current.push(c);
        });
    }

    // Polígonos guardados
    polygons.forEach(p => {
      if (p.active === false || !Array.isArray(p.points) || p.points.length < 3) return;
      const poly = new gmaps.Polygon({
        map,
        paths: p.points,
        strokeColor: p.color || '#2F81F7',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: p.color || '#2F81F7',
        fillOpacity: 0.22,
        clickable: false
      });
      overlaysRef.current.push(poly);
    });

    // Borrador en dibujo
    if (drawingPoints.length > 0) {
      const line = new gmaps.Polyline({
        map,
        path: drawingPoints,
        strokeColor: '#2F81F7',
        strokeOpacity: 0.95,
        strokeWeight: 2.5,
        clickable: false
      });
      overlaysRef.current.push(line);
      drawingPoints.forEach(pt => {
        const dot = new gmaps.Marker({
          map,
          position: pt,
          clickable: false,
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: 5,
            fillColor: '#2F81F7',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2
          }
        });
        overlaysRef.current.push(dot);
      });
    }

    // Marcador Base (arrastrable)
    const hubMarker = new gmaps.Marker({
      map,
      position: { lat: hub.lat, lng: hub.lng },
      draggable: true,
      title: 'Base de la Agencia',
      label: { text: 'B', color: '#FFFFFF', fontWeight: 'bold' }
    });
    hubMarker.addListener('dragend', (e) => {
      if (e.latLng && onHubDragRef.current) {
        onHubDragRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      }
    });
    overlaysRef.current.push(hubMarker);

    // Marcador de cotización
    if (quotePoint) {
      const qMarker = new gmaps.Marker({
        map,
        position: quotePoint,
        title: 'Punto cotizado',
        label: { text: '$', color: '#FFFFFF', fontWeight: 'bold' }
      });
      overlaysRef.current.push(qMarker);
    }
  }, [ready, hub, maxRadiusKm, rings, polygons, drawingPoints, quotePoint, pricingMode]);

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
    quotePoint = null,
    pricingMode = 'hybrid',
    isDark = false,
    onMapClick,
    onHubDrag
  } = props;

  const useGoogle = hasGoogleMapsKey();

  if (useGoogle) {
    return (
      <div className="w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative">
        <GoogleCoverageMap {...props} />
      </div>
    );
  }

  // Fallback inmediato con Leaflet + OpenStreetMap
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  return (
    <div className="w-full h-[380px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden relative z-0">
      <MapContainer
        center={[hub.lat, hub.lng]}
        zoom={13}
        className="w-full h-full"
        scrollWheelZoom={true}
      >
        <TileLayer url={tileUrl} attribution="&copy; OpenStreetMap" />
        <LeafletClickHandler onMapClick={onMapClick} />
        <LeafletRecenter center={hub} />

        {/* Radio máximo */}
        <Circle
          center={[hub.lat, hub.lng]}
          radius={(Number(maxRadiusKm) || 10) * 1000}
          pathOptions={{ color: '#64748B', weight: 2, dashArray: '6 6', fillOpacity: 0.04 }}
        />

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
                  fillOpacity: 0.08
                }}
              />
            ))}

        {/* Polígonos de zonas */}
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
            />
          );
        })}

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
        />

        {/* Punto de cotización */}
        {quotePoint && (
          <Marker position={[quotePoint.lat, quotePoint.lng]} icon={quoteIcon} />
        )}
      </MapContainer>
    </div>
  );
}

