-- ==============================================================================
-- OPCIONAL: Programación diaria automática de recordatorios de pago a comercios
-- Corre a las 13:00 UTC (09:00 AM hora Venezuela) llamando a la Edge Function
-- send-payment-reminders en modo run_cron (Correo Resend, Telegram y Meta Cloud API).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'axon_merchant_payment_reminders') THEN
    PERFORM cron.unschedule('axon_merchant_payment_reminders');
  END IF;
END $$;

-- Reemplaza <SUPABASE_ANON_KEY> por tu Anon Key antes de ejecutar en Supabase SQL Editor.
SELECT cron.schedule(
  'axon_merchant_payment_reminders',
  '0 13 * * *',
  $$
  SELECT net.http_post(
    url := 'https://iafhbrjeterrhtpctwqb.supabase.co/functions/v1/send-payment-reminders',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer <SUPABASE_ANON_KEY>"}'::jsonb,
    body := '{"mode":"run_cron"}'::jsonb
  );
  $$
);
