-- ==============================================================================
-- FASE: SINCRONIZACIÓN EN TIEMPO REAL DE AGENCIAS Y TARIFAS PARA COMERCIANTES
-- Idempotente: puede ejecutarse varias veces sin errores.
-- ==============================================================================

-- 1. Asegurar columnas de tarifario en public.delivery_agencies
ALTER TABLE public.delivery_agencies
  ADD COLUMN IF NOT EXISTS moto_enabled BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS moto_base_fee NUMERIC DEFAULT 2.00,
  ADD COLUMN IF NOT EXISTS moto_base_km NUMERIC DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS moto_per_km NUMERIC DEFAULT 0.50,
  ADD COLUMN IF NOT EXISTS car_enabled BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS car_base_fee NUMERIC DEFAULT 4.00,
  ADD COLUMN IF NOT EXISTS car_base_km NUMERIC DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS car_per_km NUMERIC DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS rate_card JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS surcharges JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS working_hours JSONB DEFAULT '{}'::jsonb;

-- 2. Sincronizar base_fee -> moto_base_fee en agencias ya creadas que aún no la tengan
UPDATE public.delivery_agencies
SET moto_base_fee = COALESCE(NULLIF(moto_base_fee, 0), base_fee, 2.00)
WHERE moto_base_fee IS NULL OR moto_base_fee = 0;

-- 3. Habilitar Realtime en public.delivery_agencies (si aún no está agregada)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'delivery_agencies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_agencies;
  END IF;
END $$;

