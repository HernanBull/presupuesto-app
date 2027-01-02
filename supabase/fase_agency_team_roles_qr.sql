-- ==============================================================================
-- FASE EQUIPO, ROLES (RBAC) Y ACCESO POR CÓDIGO QR / ENLACE (PORTAL DE AGENCIA)
-- Proyecto: AxonMarket
-- Script idempotente: seguro para ejecutar múltiples veces en Supabase SQL Editor
-- ==============================================================================

-- 1. Ampliar CHECK constraint de role en public.delivery_agency_users
DO $$
DECLARE
    c_name TEXT;
BEGIN
    SELECT conname INTO c_name
    FROM pg_constraint
    WHERE conrelid = 'public.delivery_agency_users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%';

    IF c_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.delivery_agency_users DROP CONSTRAINT %I', c_name);
    END IF;
END $$;

ALTER TABLE public.delivery_agency_users
ADD CONSTRAINT delivery_agency_users_role_check
CHECK (role IN ('owner', 'supervisor', 'dispatcher', 'support', 'finance', 'viewer'));

-- 2. Columnas para permisos personalizados, invitación QR/enlace y auditoría
ALTER TABLE public.delivery_agency_users
ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT NULL,
ADD COLUMN IF NOT EXISTS invite_token_hash TEXT,
ADD COLUMN IF NOT EXISTS invite_mode TEXT DEFAULT 'set_password',
ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS invite_used_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS created_by UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_agency_users_invite_mode_check'
    ) THEN
        ALTER TABLE public.delivery_agency_users
        ADD CONSTRAINT delivery_agency_users_invite_mode_check
        CHECK (invite_mode IS NULL OR invite_mode IN ('set_password', 'quick_qr'));
    END IF;
EXCEPTION WHEN OTHERS THEN
    -- Ignorar si ya existe
END $$;

-- 3. Índice único parcial para búsqueda instantánea de tokens QR (solo hash SHA-256)
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_agency_users_invite_token_hash
ON public.delivery_agency_users (invite_token_hash)
WHERE invite_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_agency_users_agency_role
ON public.delivery_agency_users (agency_id, role);

-- 4. Verificar que Realtime esté activo en delivery_agency_users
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
