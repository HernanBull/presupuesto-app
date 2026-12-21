export const DEFAULT_VE_CENTER = [10.1861, -67.4594]; // Cagua / Aragua centro

// Motor de búsqueda con autocompletado rápido y timeout seguro (Photon + Nominatim fallback)
export const searchPlacesAutocomplete = async (query, biasCoords = DEFAULT_VE_CENTER, externalSignal = null) => {
  const q = (query || '').trim();
  if (q.length < 2) return [];

  const [biasLat, biasLng] = biasCoords || DEFAULT_VE_CENTER;

  const fetchWithTimeout = async (url, timeoutMs = 4500) => {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  // 1. Photon (Komoot) para autocompletado de POI, universidades, calles y sectores
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      q
    )}&lat=${biasLat}&lon=${biasLng}&limit=6&bbox=-73.38,0.65,-59.80,12.20`;
    const res = await fetchWithTimeout(photonUrl, 4000);
    if (res.ok) {
      const json = await res.json();
      const features = json?.features || [];
      if (features.length > 0) {
        return features
          .map((f) => {
            const p = f.properties || {};
            const [lon, lat] = f.geometry?.coordinates || [];
            const parts = [p.name, p.street, p.district || p.locality, p.city || p.county, p.state]
              .filter(Boolean)
              .filter((v, i, arr) => arr.indexOf(v) === i);
            return {
              label: parts.slice(0, 3).join(', ') || p.name || q,
              subtitle: [p.city || p.county, p.state].filter(Boolean).join(', '),
              lat: Number(lat),
              lng: Number(lon),
            };
          })
          .filter((x) => !isNaN(x.lat) && !isNaN(x.lng));
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError' && externalSignal?.aborted) return [];
  }

  // 2. Fallback Nominatim en Venezuela
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      q
    )}&countrycodes=ve&addressdetails=1&limit=6&accept-language=es`;
    const res = await fetchWithTimeout(nomUrl, 4500);
    if (res.ok) {
      const data = await res.json();
      return (data || []).map((item) => ({
        label: item.display_name.split(',').slice(0, 3).map((s) => s.trim()).join(', '),
        subtitle: item.address?.state || 'Venezuela',
        lat: Number(item.lat),
        lng: Number(item.lon),
      }));
    }
  } catch {}

  return [];
};

