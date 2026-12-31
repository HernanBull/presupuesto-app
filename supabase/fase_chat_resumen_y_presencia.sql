-- ==============================================================================
-- FASE AUTO-RESUMEN, LIMPIEZA DE STORAGE Y PRESENCIA EN VIVO DE SUPERVISIÓN
-- Columnas opcionales (todo cuenta también con fallback en working_hours)
-- ==============================================================================

ALTER TABLE public.delivery_driver_messages
    ADD COLUMN IF NOT EXISTS resolution_summary TEXT,
    ADD COLUMN IF NOT EXISTS assigned_to_id TEXT,
    ADD COLUMN IF NOT EXISTS assigned_to_name TEXT,
    ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS media_cleaned_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS media_deleted_count INTEGER DEFAULT 0;

ALTER TABLE public.delivery_driver_message_replies
    ADD COLUMN IF NOT EXISTS media_deleted BOOLEAN NOT NULL DEFAULT false;
