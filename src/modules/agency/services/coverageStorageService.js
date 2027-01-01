import { supabase } from '../../../supabaseClient';

const TABLE_NAME = 'delivery_agency_coverage_areas';

function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || err.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation') && msg.includes('does not exist')
  );
}

function normalizeAreaRow(row) {
  if (!row || !Array.isArray(row.points) || row.points.length < 3) return null;
  return {
    id: String(row.id || `pubcov-${Date.now()}`),
    agency_id: row.agency_id || null,
    name: String(row.name || 'Área de cobertura').trim(),
    color: row.color || '#10B981',
    visible: row.visible_to_merchants !== undefined ? row.visible_to_merchants !== false : row.visible !== false,
    points: row.points
      .filter(pt => pt && Number.isFinite(Number(pt.lat)) && Number.isFinite(Number(pt.lng)))
      .map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lng) })),
    updated_at: row.updated_at || null
  };
}

/**
 * Sincroniza un espejo seguro dentro de delivery_agencies.working_hours.public_coverage
 * leyendo primero el JSON fresco para no pisar bases, tasas, inbox ni seguridad.
 */
async function mirrorPublicCoverageToAgency(agencyId, nextAreas) {
  if (!agencyId) return;
  try {
    const { data: fresh } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agencyId)
      .maybeSingle();

    const prevWh = fresh?.working_hours && typeof fresh.working_hours === 'object'
      ? fresh.working_hours
      : {};

    const cleanList = (nextAreas || [])
      .filter(a => a && Array.isArray(a.points) && a.points.length >= 3)
      .map(a => ({
        id: String(a.id),
        name: String(a.name || 'Área de cobertura').trim(),
        color: a.color || '#10B981',
        visible: a.visible !== false,
        points: a.points.map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lng) }))
      }));

    await supabase
      .from('delivery_agencies')
      .update({
        working_hours: { ...prevWh, public_coverage: cleanList },
        updated_at: new Date().toISOString()
      })
      .eq('id', agencyId);
  } catch (err) {
    console.warn('[coverageStorage] No se pudo espejar public_coverage en delivery_agencies:', err);
  }
}

/**
 * Carga las áreas de cobertura pública propias de una agencia (aisladas por agency_id).
 * Lee primero la tabla dedicada; si aún no existe, hace fallback a delivery_agencies.working_hours.
 */
export async function fetchAgencyCoverageAreas(agencyId) {
  if (!agencyId) return { areas: [], source: 'empty' };

  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('id, agency_id, name, color, points, visible_to_merchants, is_active, updated_at')
    .eq('agency_id', agencyId)
    .eq('kind', 'public_coverage')
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (!error && Array.isArray(data)) {
    const normalized = data.map(normalizeAreaRow).filter(Boolean);
    if (normalized.length > 0) {
      return { areas: normalized, source: 'table' };
    }
    // Si la tabla existe pero está vacía, revisar si había datos previos en working_hours
    const { data: ag } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agencyId)
      .maybeSingle();
    const legacy = Array.isArray(ag?.working_hours?.public_coverage)
      ? ag.working_hours.public_coverage.map(normalizeAreaRow).filter(Boolean)
      : [];
    return { areas: legacy, source: legacy.length > 0 ? 'fallback_legacy' : 'table' };
  }

  // Fallback si la tabla dedicada aún no fue creada en Supabase
  const { data: ag } = await supabase
    .from('delivery_agencies')
    .select('working_hours')
    .eq('id', agencyId)
    .maybeSingle();
  const legacy = Array.isArray(ag?.working_hours?.public_coverage)
    ? ag.working_hours.public_coverage.map(normalizeAreaRow).filter(Boolean)
    : [];
  return { areas: legacy, source: 'working_hours' };
}

/**
 * Guarda o actualiza una sola área de cobertura de la agencia al instante en la nube.
 */
export async function upsertAgencyCoverageArea(agencyId, area, allAreasAfterSave) {
  if (!agencyId || !area) throw new Error('Agencia o área inválida.');

  const payload = {
    id: String(area.id),
    agency_id: agencyId,
    name: String(area.name || 'Área de cobertura').trim(),
    color: area.color || '#10B981',
    kind: 'public_coverage',
    points: (area.points || []).map(pt => ({ lat: Number(pt.lat), lng: Number(pt.lng) })),
    visible_to_merchants: area.visible !== false,
    is_active: true,
    updated_at: new Date().toISOString()
  };

  let savedTo = 'table';
  const { error } = await supabase.from(TABLE_NAME).upsert([payload], { onConflict: 'id' });
  if (error) {
    if (!isMissingTableError(error)) {
      console.warn('[coverageStorage] Error en tabla dedicada, usando respaldo working_hours:', error.message);
    }
    savedTo = 'working_hours';
  }

  await mirrorPublicCoverageToAgency(agencyId, allAreasAfterSave);
  return { ok: true, savedTo };
}

/**
 * Elimina un área de cobertura de la agencia al instante en la nube.
 */
export async function deleteAgencyCoverageArea(agencyId, areaId, allAreasAfterDelete) {
  if (!agencyId || !areaId) return { ok: false };

  const { error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .eq('agency_id', agencyId)
    .eq('id', String(areaId));

  if (error && !isMissingTableError(error)) {
    console.warn('[coverageStorage] Error borrando en tabla dedicada:', error.message);
  }

  await mirrorPublicCoverageToAgency(agencyId, allAreasAfterDelete);
  return { ok: true };
}

/**
 * Cambia si un área es Publicada (visible a comerciantes/carrito) o Borrador al instante.
 */
export async function toggleCoverageAreaVisibility(agencyId, areaId, visible, allAreasAfterToggle) {
  if (!agencyId || !areaId) return { ok: false };

  const { error } = await supabase
    .from(TABLE_NAME)
    .update({
      visible_to_merchants: Boolean(visible),
      updated_at: new Date().toISOString()
    })
    .eq('agency_id', agencyId)
    .eq('id', String(areaId));

  if (error && !isMissingTableError(error)) {
    console.warn('[coverageStorage] Error cambiando visibilidad en tabla dedicada:', error.message);
  }

  await mirrorPublicCoverageToAgency(agencyId, allAreasAfterToggle);
  return { ok: true };
}

/**
 * Carga en lote todas las áreas de cobertura pública activas y publicadas
 * (usado por el panel de comerciantes y el carrito de compra).
 */
export async function fetchAllPublishedCoverageAreasMap() {
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('id, agency_id, name, color, points, visible_to_merchants, is_active, updated_at')
    .eq('kind', 'public_coverage')
    .eq('visible_to_merchants', true)
    .eq('is_active', true);

  if (error || !Array.isArray(data)) {
    return null; // Indica usar fallback working_hours.public_coverage
  }

  const byAgency = {};
  data.forEach(row => {
    const norm = normalizeAreaRow(row);
    if (!norm || !row.agency_id) return;
    const key = String(row.agency_id);
    if (!byAgency[key]) byAgency[key] = [];
    byAgency[key].push(norm);
  });
  return byAgency;
}
