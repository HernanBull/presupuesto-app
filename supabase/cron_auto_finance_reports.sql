-- ==============================================================================
-- OPCIONAL: Programar Reporte Financiero Automático cada hora en Supabase
-- Reemplaza <SUPABASE_ANON_KEY> por la llave anon/public de tu proyecto.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'axonmarket-auto-finance-reports',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://iafhbrjeterrhtpctwqb.supabase.co/functions/v1/telegram-bot',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <SUPABASE_ANON_KEY>'
    ),
    body := jsonb_build_object('type', 'run_auto_finance_reports', 'force', false)
  );
  $$
);

