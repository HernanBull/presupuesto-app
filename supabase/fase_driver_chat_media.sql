-- ==============================================================================
-- FASE CHAT INTERNO (SUPERVISOR ↔ REPARTIDOR) CON FOTOS Y NOTAS DE VOZ
-- 100% dentro de la App (/tg-repartidor y /agencia/mensajes), SIN Telegram
-- ==============================================================================

-- 1. Tabla de hilos de conversación por cada ticket de delivery_driver_messages
CREATE TABLE IF NOT EXISTS public.delivery_driver_message_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID NOT NULL REFERENCES public.delivery_driver_messages(id) ON DELETE CASCADE,
    agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('driver', 'supervisor')),
    sender_name TEXT NOT NULL,
    body TEXT,
    media_type TEXT CHECK (media_type IN ('image', 'audio')),
    media_path TEXT,
    media_mime TEXT,
    media_duration_sec INTEGER,
    read_by_driver BOOLEAN NOT NULL DEFAULT false,
    read_by_agency BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_msg_replies_msg_created
ON public.delivery_driver_message_replies (message_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_driver_msg_replies_agency_unread
ON public.delivery_driver_message_replies (agency_id, read_by_agency, created_at DESC);

ALTER TABLE public.delivery_driver_message_replies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Agency users read own thread replies" ON public.delivery_driver_message_replies;
CREATE POLICY "Agency users read own thread replies"
ON public.delivery_driver_message_replies
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.delivery_agency_users u
        WHERE u.agency_id = delivery_driver_message_replies.agency_id
          AND u.is_active = true
          AND (
              u.auth_user_id = auth.uid()
              OR lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
    )
);

-- Escrituras de repartidores y supervisores se realizan a través de la Edge Function
-- telegram-bot (service_role) con validación de sessionToken (PIN/huella) o JWT admin.

-- Habilitar Realtime para que la Bandeja de Flota se actualice al instante
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'delivery_driver_message_replies'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE delivery_driver_message_replies;
    END IF;
EXCEPTION WHEN OTHERS THEN
END $$;

-- 2. Bucket PRIVADO de Supabase Storage para fotos y audios del chat interno
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'driver-chat-media',
    'driver-chat-media',
    false,
    5242880, -- 5 MB máx.
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac'];
