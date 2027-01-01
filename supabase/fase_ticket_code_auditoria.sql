-- ==============================================================================
-- FASE NÚMEROS DE TICKET / REPORTE PARA AUDITORÍA
-- Columna opcional (también se respalda en working_hours.driver_inbox_meta)
-- ==============================================================================

ALTER TABLE public.delivery_driver_messages
    ADD COLUMN IF NOT EXISTS ticket_code TEXT;

CREATE INDEX IF NOT EXISTS idx_delivery_driver_messages_ticket_code
ON public.delivery_driver_messages (agency_id, ticket_code);
