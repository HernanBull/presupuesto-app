-- ==============================================================================
-- FASE SEGURIDAD DE ACCESO: PIN + BIOMETRÍA (HUELLA / FACE ID)
-- Para Telegram Driver Mini App (/tg-repartidor)
--
-- Tabla dedicada y CERRADA con RLS:
--   • NO tiene políticas para anon ni authenticated.
--   • SOLO la Edge Function telegram-bot (service_role) puede leer o escribir.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.delivery_driver_security (
    driver_id TEXT PRIMARY KEY REFERENCES public.delivery_drivers(id) ON DELETE CASCADE,
    pin_hash TEXT,
    pin_salt TEXT,
    pin_length SMALLINT DEFAULT 4 CHECK (pin_length IN (4, 6)),
    bio_token_hash TEXT,
    bio_salt TEXT,
    bio_enabled BOOLEAN DEFAULT false,
    failed_attempts INTEGER DEFAULT 0,
    locked_until TIMESTAMPTZ,
    pin_reset_required BOOLEAN DEFAULT false,
    last_unlock_at TIMESTAMPTZ,
    last_unlock_platform TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.delivery_driver_security ENABLE ROW LEVEL SECURITY;

-- Eliminar cualquier política accidental previa para garantizar acceso exclusivo via service_role
DROP POLICY IF EXISTS "Deny all anon driver security" ON public.delivery_driver_security;
DROP POLICY IF EXISTS "Manage delivery_driver_security" ON public.delivery_driver_security;

-- Revocar permisos directos de los roles públicos de Supabase Data API
REVOKE ALL ON TABLE public.delivery_driver_security FROM anon, authenticated;
