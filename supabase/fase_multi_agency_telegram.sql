-- ==============================================================================
-- FASE MULTI-AGENCIA Y MULTI-GRUPO DE DELIVERY (TELEGRAM)
-- Proyecto: AxonPOS / AxonMarket (@DeliveryAxonbot)
-- Permite escuchar y operar múltiples grupos de Telegram simultáneamente
-- (Repartidores Cagua / AxonMarket + nuevas agencias aliadas en expansión)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. NUEVA TABLA: public.delivery_agencies
-- Cada agencia aliada tiene su propio grupo de Telegram, zonas y estado
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_agencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,                              -- Ej: 'Repartidores Cagua (AxonMarket)'
    code TEXT UNIQUE,                                -- Ej: 'AXM-CAG', 'ALIADO-MCY'
    telegram_group_id TEXT UNIQUE NOT NULL,          -- Ej: '-1001234567890'
    city TEXT,                                       -- Ej: 'Cagua', 'Maracay', 'Turmero'
    coverage_zones TEXT[] DEFAULT '{}',              -- Zonas/sectores cubiertos
    is_active BOOLEAN DEFAULT true,                  -- true = el bot escucha y despacha en este grupo
    is_master BOOLEAN DEFAULT false,                 -- true = grupo fallback global por defecto
    base_fee NUMERIC DEFAULT 2.00,                   -- Tarifa base de referencia (USD)
    commission_pct NUMERIC DEFAULT 0,                -- % comisión plataforma (opcional)
    contact_name TEXT,                               -- Presidente / enlace principal
    contact_phone TEXT,                              -- Teléfono de contacto
    notes TEXT,                                      -- Observaciones internas
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_agencies_group_id
ON public.delivery_agencies (telegram_group_id);

CREATE INDEX IF NOT EXISTS idx_delivery_agencies_active
ON public.delivery_agencies (is_active);

ALTER TABLE public.delivery_agencies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "SuperAdmin can manage delivery_agencies" ON public.delivery_agencies;
CREATE POLICY "SuperAdmin can manage delivery_agencies"
ON public.delivery_agencies
FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 2. ASEGURAR Y EXTENDER public.delivery_agency_superusers
-- Crea la tabla si aún no existe en este proyecto y vincula cada
-- presidente / director / supervisor a su agencia específica
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_agency_superusers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    telegram_user_id TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    agency_name TEXT DEFAULT 'AxonMarket',
    role TEXT DEFAULT 'owner',
    is_active BOOLEAN DEFAULT true,
    alert_on_accidents BOOLEAN DEFAULT true,
    alert_on_delays BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agency_superusers_tg
ON public.delivery_agency_superusers (telegram_user_id);

CREATE INDEX IF NOT EXISTS idx_agency_superusers_active
ON public.delivery_agency_superusers (is_active);

ALTER TABLE public.delivery_agency_superusers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "SuperAdmin can manage delivery_agency_superusers" ON public.delivery_agency_superusers;
CREATE POLICY "SuperAdmin can manage delivery_agency_superusers"
ON public.delivery_agency_superusers
FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.delivery_agency_superusers
ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS is_global_superadmin BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_agency_superusers_agency_id
ON public.delivery_agency_superusers (agency_id);

-- ------------------------------------------------------------------------------
-- 3. EXTENDER public.delivery_drivers
-- Identificar a qué agencia pertenece cada repartidor
-- ------------------------------------------------------------------------------
ALTER TABLE public.delivery_drivers
ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_drivers_agency_id
ON public.delivery_drivers (agency_id);

-- ------------------------------------------------------------------------------
-- 4. EXTENDER VIAJES Y ÓRDENES PARA ENRUTAMIENTO POR GRUPO/AGENCIA
-- Garantiza que las notificaciones (aceptado, entregado, abortado, re-subasta)
-- regresen al grupo correcto de la agencia que atendió el pedido
-- ------------------------------------------------------------------------------
ALTER TABLE public.delivery_pending_trips
ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS dispatch_group_id TEXT;

CREATE INDEX IF NOT EXISTS idx_pending_trips_agency_id
ON public.delivery_pending_trips (agency_id);

ALTER TABLE public.delivery_active_trips
ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS dispatch_group_id TEXT;

CREATE INDEX IF NOT EXISTS idx_active_trips_agency_id
ON public.delivery_active_trips (agency_id);

ALTER TABLE public.ecommerce_orders_v2
ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS dispatch_group_id TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_agency_id
ON public.ecommerce_orders_v2 (agency_id);

-- ------------------------------------------------------------------------------
-- 5. EXTENDER public.workspaces PARA ASIGNAR AGENCIA POR DEFECTO A CADA COMERCIO
-- ------------------------------------------------------------------------------
ALTER TABLE public.workspaces
ADD COLUMN IF NOT EXISTS default_agency_id UUID REFERENCES public.delivery_agencies(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_workspaces_default_agency_id
ON public.workspaces (default_agency_id);

-- ------------------------------------------------------------------------------
-- 6. MIGRACIÓN SEGURA DE DATOS EXISTENTES (BACKFILL IDEMPOTENTE)
-- Importa delivery_master_group_id y telegram_groups desde platform_settings
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    master_gid TEXT;
    groups_json TEXT;
    grp JSONB;
    g_chat_id TEXT;
    g_name TEXT;
    master_agency_uuid UUID;
BEGIN
    SELECT value INTO master_gid
    FROM public.platform_settings
    WHERE key = 'delivery_master_group_id'
    LIMIT 1;

    -- Insertar grupo maestro actual si existe
    IF master_gid IS NOT NULL AND length(trim(master_gid)) > 0 THEN
        INSERT INTO public.delivery_agencies (name, code, telegram_group_id, city, is_active, is_master)
        VALUES ('Repartidores Cagua (AxonMarket)', 'AXM-CAG', trim(master_gid), 'Cagua', true, true)
        ON CONFLICT (telegram_group_id) DO UPDATE
        SET is_master = true, is_active = true;
    END IF;

    -- Insertar cualquier otro grupo previamente guardado en platform_settings.telegram_groups
    SELECT value INTO groups_json
    FROM public.platform_settings
    WHERE key = 'telegram_groups'
    LIMIT 1;

    IF groups_json IS NOT NULL AND length(trim(groups_json)) > 0 THEN
        BEGIN
            FOR grp IN SELECT * FROM jsonb_array_elements(groups_json::jsonb)
            LOOP
                g_chat_id := trim(COALESCE(grp->>'chat_id', ''));
                g_name := COALESCE(NULLIF(trim(grp->>'name'), ''), 'Agencia Delivery');
                IF length(g_chat_id) > 0 THEN
                    INSERT INTO public.delivery_agencies (name, telegram_group_id, is_active, is_master)
                    VALUES (g_name, g_chat_id, true, (g_chat_id = trim(COALESCE(master_gid, ''))))
                    ON CONFLICT (telegram_group_id) DO NOTHING;
                END IF;
            END LOOP;
        EXCEPTION WHEN OTHERS THEN
            -- Ignorar JSON inválido si existiera
        END;
    END IF;

    -- Asociar superusuarios y repartidores existentes sin agency_id a la agencia maestra
    SELECT id INTO master_agency_uuid
    FROM public.delivery_agencies
    WHERE is_master = true
    ORDER BY created_at ASC
    LIMIT 1;

    IF master_agency_uuid IS NOT NULL THEN
        UPDATE public.delivery_agency_superusers
        SET agency_id = master_agency_uuid
        WHERE agency_id IS NULL AND COALESCE(is_global_superadmin, false) = false;

        UPDATE public.delivery_drivers
        SET agency_id = master_agency_uuid
        WHERE agency_id IS NULL;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 7. HABILITAR REALTIME PARA public.delivery_agencies
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'delivery_agencies'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE delivery_agencies;
    END IF;
EXCEPTION WHEN OTHERS THEN
    -- Ignorar en entornos locales sin publicación
END $$;

