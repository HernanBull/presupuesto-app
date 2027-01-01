-- ==============================================================================
-- FASE: TABLA DEDICADA MULTI-AGENCIA DE ZONAS DE COBERTURA Y TARIFAS
-- Aislada por agency_id (una sola base de datos limpia y escalable en Supabase)
-- Idempotente: puede ejecutarse varias veces sin errores.
-- ==============================================================================

-- 1. Asegurar columnas de soporte en delivery_agencies (evita errores al guardar)
ALTER TABLE public.delivery_agencies
  ADD COLUMN IF NOT EXISTS hub_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS hub_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS hub_address TEXT,
  ADD COLUMN IF NOT EXISTS max_radius_km NUMERIC DEFAULT 10,
  ADD COLUMN IF NOT EXISTS distance_rings JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS coverage_polygons JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS pricing_mode TEXT DEFAULT 'polygons',
  ADD COLUMN IF NOT EXISTS working_hours JSONB DEFAULT '{}'::jsonb;

-- 2. Nueva tabla dedicada por fila aislada por agency_id
CREATE TABLE IF NOT EXISTS public.delivery_agency_coverage_areas (
  id TEXT PRIMARY KEY,
  agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#10B981',
  kind TEXT NOT NULL DEFAULT 'public_coverage'
    CHECK (kind IN ('public_coverage', 'tariff_zone')),
  points JSONB NOT NULL DEFAULT '[]'::jsonb,
  pricing JSONB NOT NULL DEFAULT '{}'::jsonb,
  visible_to_merchants BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coverage_areas_agency
  ON public.delivery_agency_coverage_areas (agency_id, kind, is_active);

CREATE INDEX IF NOT EXISTS idx_coverage_areas_public
  ON public.delivery_agency_coverage_areas (visible_to_merchants, is_active);

-- 3. Seguridad (RLS)
ALTER TABLE public.delivery_agency_coverage_areas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read active public coverage areas" ON public.delivery_agency_coverage_areas;
CREATE POLICY "Allow read active public coverage areas"
  ON public.delivery_agency_coverage_areas
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Allow manage coverage areas" ON public.delivery_agency_coverage_areas;
CREATE POLICY "Allow manage coverage areas"
  ON public.delivery_agency_coverage_areas
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- 4. Realtime en tiempo real hacia comerciantes y carrito
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'delivery_agency_coverage_areas'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_agency_coverage_areas;
  END IF;
END $$;

-- 5. Migración automática de áreas ya guardadas en delivery_agencies.working_hours.public_coverage
INSERT INTO public.delivery_agency_coverage_areas (id, agency_id, name, color, kind, points, visible_to_merchants, is_active)
SELECT
  COALESCE(NULLIF(elem->>'id', ''), 'pubcov-' || a.id::text || '-' || md5(elem::text)),
  a.id,
  COALESCE(NULLIF(elem->>'name', ''), 'Área de cobertura'),
  COALESCE(NULLIF(elem->>'color', ''), '#10B981'),
  'public_coverage',
  COALESCE(elem->'points', '[]'::jsonb),
  COALESCE((elem->>'visible')::boolean, true),
  true
FROM public.delivery_agencies a
CROSS JOIN LATERAL jsonb_array_elements(
  CASE
    WHEN jsonb_typeof(a.working_hours->'public_coverage') = 'array' THEN a.working_hours->'public_coverage'
    ELSE '[]'::jsonb
  END
) AS elem
WHERE jsonb_typeof(elem->'points') = 'array'
  AND jsonb_array_length(elem->'points') >= 3
ON CONFLICT (id) DO NOTHING;
