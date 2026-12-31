-- ==============================================================================
-- FASE BANDEJA DE MENSAJES Y ALERTAS DE REPARTIDORES (/agencia/mensajes)
-- Unifica solicitudes de Ayuda, Reseteo de PIN, Fallas/Accidentes y Alertas de
-- Seguridad enviadas desde la Telegram Driver Mini App (/tg-repartidor)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.delivery_driver_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
    driver_id TEXT NOT NULL,
    driver_name TEXT NOT NULL,
    driver_phone TEXT,
    driver_code TEXT,
    vehicle_info TEXT,
    type TEXT NOT NULL CHECK (type IN ('help', 'pin_reset', 'incident', 'security_alert')),
    title TEXT,
    message TEXT,
    reason TEXT,
    platform TEXT,
    lat NUMERIC,
    lng NUMERIC,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'resolved')),
    reply_text TEXT,
    replied_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    resolved_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_driver_messages_agency_status
ON public.delivery_driver_messages (agency_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_driver_messages_driver_id
ON public.delivery_driver_messages (driver_id, created_at DESC);

ALTER TABLE public.delivery_driver_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Agency users read own driver messages" ON public.delivery_driver_messages;
CREATE POLICY "Agency users read own driver messages"
ON public.delivery_driver_messages
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.delivery_agency_users u
        WHERE u.agency_id = delivery_driver_messages.agency_id
          AND u.is_active = true
          AND (
              u.auth_user_id = auth.uid()
              OR lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
    )
);

DROP POLICY IF EXISTS "Agency users update own driver messages" ON public.delivery_driver_messages;
CREATE POLICY "Agency users update own driver messages"
ON public.delivery_driver_messages
FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.delivery_agency_users u
        WHERE u.agency_id = delivery_driver_messages.agency_id
          AND u.is_active = true
          AND (
              u.auth_user_id = auth.uid()
              OR lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.delivery_agency_users u
        WHERE u.agency_id = delivery_driver_messages.agency_id
          AND u.is_active = true
          AND (
              u.auth_user_id = auth.uid()
              OR lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
    )
);

-- Habilitar Realtime para alertas en vivo en el portal de agencia
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'delivery_driver_messages'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE delivery_driver_messages;
    END IF;
EXCEPTION WHEN OTHERS THEN
END $$;
