-- ==============================================================================
-- FASE PORTAL DE AGENCIAS DE DELIVERY (/agencia/*)
-- Proyecto: AxonMarket — Control independiente de tarifas (Moto/Carro),
-- zonas, flota, despacho en vivo y accesos por agencia
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. EXTENDER public.delivery_agencies CON TARIFARIO MOTO & CARRO + ZONAS
-- ------------------------------------------------------------------------------
ALTER TABLE public.delivery_agencies
ADD COLUMN IF NOT EXISTS moto_enabled BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS moto_base_fee NUMERIC DEFAULT 2.00,
ADD COLUMN IF NOT EXISTS moto_per_km NUMERIC DEFAULT 0.50,
ADD COLUMN IF NOT EXISTS moto_base_km NUMERIC DEFAULT 3.0,
ADD COLUMN IF NOT EXISTS car_enabled BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS car_base_fee NUMERIC DEFAULT 4.00,
ADD COLUMN IF NOT EXISTS car_per_km NUMERIC DEFAULT 1.00,
ADD COLUMN IF NOT EXISTS car_base_km NUMERIC DEFAULT 3.0,
ADD COLUMN IF NOT EXISTS rate_card JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS surcharges JSONB DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS working_hours JSONB DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS access_code TEXT;

-- Backfill seguro: copiar base_fee existente a moto_base_fee si está por defecto
UPDATE public.delivery_agencies
SET moto_base_fee = COALESCE(NULLIF(base_fee, 0), 2.00)
WHERE moto_base_fee IS NULL;

-- ------------------------------------------------------------------------------
-- 2. EXTENDER public.delivery_drivers CON TIPO DE VEHÍCULO (MOTO | CARRO)
-- ------------------------------------------------------------------------------
ALTER TABLE public.delivery_drivers
ADD COLUMN IF NOT EXISTS vehicle_type TEXT DEFAULT 'moto';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_drivers_vehicle_type_check'
    ) THEN
        ALTER TABLE public.delivery_drivers
        ADD CONSTRAINT delivery_drivers_vehicle_type_check
        CHECK (vehicle_type IN ('moto', 'car'));
    END IF;
EXCEPTION WHEN OTHERS THEN
    -- Ignorar si la restricción ya existe o hay datos legacy
END $$;

-- ------------------------------------------------------------------------------
-- 3. TABLA DE USUARIOS CON ACCESO WEB AL PORTAL DE AGENCIA
-- Permite que cada dueño/despachador entre exclusivamente a su agencia
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_agency_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
    auth_user_id UUID,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    role TEXT DEFAULT 'owner' CHECK (role IN ('owner', 'dispatcher', 'finance')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_agency_users_agency_id
ON public.delivery_agency_users (agency_id);

CREATE INDEX IF NOT EXISTS idx_delivery_agency_users_email
ON public.delivery_agency_users (lower(email));

ALTER TABLE public.delivery_agency_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage delivery_agency_users" ON public.delivery_agency_users;
CREATE POLICY "Manage delivery_agency_users"
ON public.delivery_agency_users
FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 4. REALTIME PARA ACTUALIZACIONES DE TARIFAS Y USUARIOS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'delivery_agency_users'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE delivery_agency_users;
    END IF;
EXCEPTION WHEN OTHERS THEN
END $$;

