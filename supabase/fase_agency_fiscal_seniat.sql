-- ==============================================================================
-- OPCIONAL: Tablas dedicadas para Configuración Fiscal Venezuela & Registros SENIAT
-- Nota: El módulo /agencia/finanzas funciona de inmediato sin ejecutar este script
-- (persiste en delivery_agencies.working_hours.finance). Ejecútalo solo si deseas
-- normalizar datos fiscales en tablas independientes para auditoría SQL.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.agency_tax_profiles (
  agency_id UUID PRIMARY KEY REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  legal_name TEXT,
  rif TEXT,
  taxpayer_type TEXT NOT NULL DEFAULT 'ordinario',
  iva_rate NUMERIC(5,2) NOT NULL DEFAULT 16,
  auto_iva_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_igtf_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  igtf_fx_share_pct NUMERIC(5,2) NOT NULL DEFAULT 50,
  auto_islr_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  islr_pct NUMERIC(5,2) NOT NULL DEFAULT 1,
  auto_municipal_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  municipal_pct NUMERIC(5,2) NOT NULL DEFAULT 1.5,
  seniat_due_day INT NOT NULL DEFAULT 15,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agency_fiscal_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.delivery_agencies(id) ON DELETE CASCADE,
  expense_id TEXT,
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  fiscal_period TEXT NOT NULL, -- YYYY-MM
  category TEXT NOT NULL,      -- seniat_iva, seniat_islr, seniat_igtf, impuesto_municipal, etc.
  rif TEXT,
  invoice_number TEXT,
  control_number TEXT,
  planilla_ref TEXT,
  currency TEXT NOT NULL DEFAULT 'USD',
  base_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  base_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  iva_rate NUMERIC(5,2) NOT NULL DEFAULT 16,
  iva_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  iva_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  igtf_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  igtf_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  retencion_iva_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  retencion_islr_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_usd NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_bs NUMERIC(16,2) NOT NULL DEFAULT 0,
  rate_used NUMERIC(14,4) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pagado',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agency_fiscal_agency_period
  ON public.agency_fiscal_records(agency_id, fiscal_period DESC);

