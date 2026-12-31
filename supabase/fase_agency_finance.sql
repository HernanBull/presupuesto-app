-- ==============================================================================
-- OPCIONAL: Tablas dedicadas para Finanzas, Publicidad y Tasas Históricas
-- Nota: El portal /agencia ya funciona sin ejecutar este script (usa JSONB en
-- delivery_agencies.working_hours). Puedes correrlo cuando quieras escalar.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.agency_exchange_rates_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  rate_date DATE NOT NULL,
  bcv_usd NUMERIC(14,4) NOT NULL DEFAULT 0,
  bcv_eur NUMERIC(14,4) NOT NULL DEFAULT 0,
  billing_currency TEXT NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (agency_id, rate_date)
);

CREATE TABLE IF NOT EXISTS public.agency_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  driver_name TEXT,
  currency TEXT NOT NULL DEFAULT 'USD',
  amount_original NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  rate_used NUMERIC(14,4) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pagado',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agency_marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'Instagram / Reels',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  budget_original NUMERIC(14,2) NOT NULL DEFAULT 0,
  budget_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  budget_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  rate_used NUMERIC(14,4) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agency_expenses_agency_date ON public.agency_expenses(agency_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_agency_campaigns_agency_date ON public.agency_marketing_campaigns(agency_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_agency_rates_agency_date ON public.agency_exchange_rates_log(agency_id, rate_date DESC);

