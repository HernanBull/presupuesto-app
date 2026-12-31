-- ==============================================================================
-- FASE ALCANCE, COBERTURA Y TARIFAS POR ZONA EN MAPA (/agencia/alcance)
-- Proyecto: AxonMarket — Geolocalización de base operativa, radio máximo (km),
-- anillos concéntricos por distancia y polígonos de sectores con precio exacto
-- ==============================================================================

ALTER TABLE public.delivery_agencies
ADD COLUMN IF NOT EXISTS hub_lat DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS hub_lng DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS hub_address TEXT,
ADD COLUMN IF NOT EXISTS max_radius_km NUMERIC DEFAULT 10,
ADD COLUMN IF NOT EXISTS distance_rings JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS coverage_polygons JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS pricing_mode TEXT DEFAULT 'hybrid';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_agencies_pricing_mode_check'
    ) THEN
        ALTER TABLE public.delivery_agencies
        ADD CONSTRAINT delivery_agencies_pricing_mode_check
        CHECK (pricing_mode IN ('rings', 'polygons', 'hybrid'));
    END IF;
EXCEPTION WHEN OTHERS THEN
END $$;

