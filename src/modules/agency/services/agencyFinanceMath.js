import {
  Shirt,
  Briefcase,
  ShieldAlert,
  Fuel,
  Wrench,
  AlertTriangle,
  HeartPulse,
  FileWarning,
  Megaphone,
  Sparkles,
  Gift,
  DollarSign,
  Building2,
  Receipt,
  Landmark,
  FileSpreadsheet,
  Scale,
  BadgePercent,
  Stamp
} from 'lucide-react';
import { extractDeliveryFee, getVzlaDateKey } from './agencyService';

export const EXPENSE_GROUPS = [
  { id: 'flota', label: 'Flota y Dotación', color: '#2563EB' },
  { id: 'mantenimiento', label: 'Combustible y Taller', color: '#10B981' },
  { id: 'salud_legal', label: 'Salud, Accidentes y Legal', color: '#EA580C' },
  { id: 'marketing', label: 'Publicidad y Mercadeo', color: '#8B5CF6' },
  { id: 'admin', label: 'Administración e Imprevistos', color: '#64748B' },
  { id: 'fiscal_seniat', label: 'Impuestos, IVA y SENIAT', color: '#0F766E' }
];

export const EXPENSE_CATEGORIES = [
  // Flota y Dotación
  { id: 'uniformes', group: 'flota', label: 'Uniformes (franelas / camisas / pantalones)', color: '#2563EB', icon: Shirt },
  { id: 'gorras_impermeables', group: 'flota', label: 'Gorras, impermeables y botas', color: '#3B82F6', icon: Shirt },
  { id: 'bolsos_termicos', group: 'flota', label: 'Bolsos térmicos / mochilas', color: '#0EA5E9', icon: Briefcase },
  { id: 'cajas_canastas', group: 'flota', label: 'Cajas, parrillas y sujetadores', color: '#0284C7', icon: Briefcase },
  { id: 'cascos_seguridad', group: 'flota', label: 'Cascos, chalecos y guantes', color: '#1D4ED8', icon: ShieldAlert },
  // Combustible y Taller
  { id: 'gasolina', group: 'mantenimiento', label: 'Gasolina / combustible', color: '#10B981', icon: Fuel },
  { id: 'aceite_lubricantes', group: 'mantenimiento', label: 'Aceite, filtros y lubricantes', color: '#059669', icon: Wrench },
  { id: 'cauchos_frenos', group: 'mantenimiento', label: 'Cauchos, tripas y frenos', color: '#047857', icon: Wrench },
  { id: 'taller_repuestos', group: 'mantenimiento', label: 'Taller mecánico y repuestos', color: '#0D9488', icon: Wrench },
  { id: 'auxilio_grua', group: 'mantenimiento', label: 'Auxilio vial / remolque / grúa', color: '#0F766E', icon: AlertTriangle },
  // Salud, Accidentes y Legal
  { id: 'medicina', group: 'salud_legal', label: 'Medicina y farmacia', color: '#EA580C', icon: HeartPulse },
  { id: 'accidentes', group: 'salud_legal', label: 'Accidentes / clínicas / emergencias', color: '#C2410C', icon: HeartPulse },
  { id: 'multas', group: 'salud_legal', label: 'Multas de tránsito / sanciones', color: '#D97706', icon: FileWarning },
  { id: 'rcv_permisos', group: 'salud_legal', label: 'RCV, seguros y permisos legales', color: '#B45309', icon: FileWarning },
  { id: 'robos_perdidas', group: 'salud_legal', label: 'Robos, pérdidas o daños de paquete', color: '#9A3412', icon: ShieldAlert },
  // Publicidad y Mercadeo
  { id: 'publicidad_digital', group: 'marketing', label: 'Publicidad digital (IG / TikTok / Ads)', color: '#8B5CF6', icon: Megaphone },
  { id: 'imprenta_volantes', group: 'marketing', label: 'Volantes, flyers y pendones', color: '#7C3AED', icon: Megaphone },
  { id: 'diseno_contenido', group: 'marketing', label: 'Diseño gráfico, fotos y videos', color: '#6D28D9', icon: Sparkles },
  { id: 'promos_alianzas', group: 'marketing', label: 'Promociones, influencers y envíos gratis', color: '#9333EA', icon: Gift },
  // Administración e Imprevistos
  { id: 'sueldos_bonos', group: 'admin', label: 'Bonos, incentivos y adelantos', color: '#475569', icon: DollarSign },
  { id: 'sede_servicios', group: 'admin', label: 'Alquiler, internet, teléfono y servicios', color: '#334155', icon: Building2 },
  { id: 'comisiones_banco', group: 'admin', label: 'Comisiones bancarias / Pago Móvil', color: '#64748B', icon: Receipt },
  { id: 'otros', group: 'admin', label: 'Otros gastos imprevistos', color: '#64748B', icon: Receipt },
  // Impuestos, IVA y SENIAT (Venezuela)
  { id: 'seniat_iva', group: 'fiscal_seniat', label: 'Declaración / Pago IVA (SENIAT)', color: '#0F766E', icon: BadgePercent },
  { id: 'seniat_islr', group: 'fiscal_seniat', label: 'ISLR / Anticipo / Estimada (SENIAT)', color: '#0D9488', icon: Landmark },
  { id: 'seniat_igtf', group: 'fiscal_seniat', label: 'IGTF 3% Divisas (SENIAT)', color: '#0284C7', icon: DollarSign },
  { id: 'seniat_retenciones', group: 'fiscal_seniat', label: 'Retenciones IVA / ISLR enteradas', color: '#1D4ED8', icon: Scale },
  { id: 'impuesto_municipal', group: 'fiscal_seniat', label: 'Patente / Impuesto Municipal (Alcaldía)', color: '#475569', icon: Building2 },
  { id: 'parafiscales', group: 'fiscal_seniat', label: 'IVSS / FAOV / INCES / Parafiscales', color: '#334155', icon: Landmark },
  { id: 'honorarios_contables', group: 'fiscal_seniat', label: 'Contador / Gestoría Fiscal / Libros', color: '#64748B', icon: FileSpreadsheet },
  { id: 'tasas_timbres_seniat', group: 'fiscal_seniat', label: 'Timbres fiscales / Permisos / Mora SENIAT', color: '#B45309', icon: Stamp }
];

export const FISCAL_CATEGORIES = EXPENSE_CATEGORIES.filter(c => c.group === 'fiscal_seniat');

// Compatibilidad con registros anteriores
export const LEGACY_CATEGORY_MAP = {
  equipos: EXPENSE_CATEGORIES.find(c => c.id === 'bolsos_termicos'),
  salud: EXPENSE_CATEGORIES.find(c => c.id === 'medicina'),
  mantenimiento: EXPENSE_CATEGORIES.find(c => c.id === 'taller_repuestos'),
  publicidad: EXPENSE_CATEGORIES.find(c => c.id === 'publicidad_digital'),
  impuestos: EXPENSE_CATEGORIES.find(c => c.id === 'seniat_iva'),
  seniat: EXPENSE_CATEGORIES.find(c => c.id === 'seniat_iva'),
  iva: EXPENSE_CATEGORIES.find(c => c.id === 'seniat_iva')
};

export const getCategoryMeta = (catId) =>
  EXPENSE_CATEGORIES.find(c => c.id === catId) ||
  LEGACY_CATEGORY_MAP[catId] ||
  EXPENSE_CATEGORIES.find(c => c.id === 'otros');

export const AD_CHANNELS = [
  'Instagram / Reels',
  'TikTok',
  'WhatsApp Status / Difusión',
  'Volantes / Calle',
  'Radio / Local',
  'Promo Envío Gratis',
  'Alianza / Influencer'
];

export const TAXPAYER_TYPES = [
  { id: 'ordinario', label: 'Contribuyente Ordinario (IVA mensual)' },
  { id: 'especial', label: 'Contribuyente Especial (Retenciones / IGTF)' },
  { id: 'natural', label: 'Persona Natural / Firma Personal' },
  { id: 'no_inscrito', label: 'En trámite / Aún no factura con IVA' }
];

export const DEFAULT_TAX_CONFIG = {
  legal_name: '',
  rif: '',
  fiscal_address: '',
  accountant_cpc: '',
  folio_start_number: 1,
  taxpayer_type: 'ordinario',
  billing_model: 'commission', // 'commission' (Modelo A: solo comisión) | 'gross_freight' (Modelo B: flete 100%)
  fee_includes_iva: true, // true: la tarifa ya incluye IVA | false: se suma +16% encima
  iva_rate: 16, // 16 | 8 | 0
  auto_iva_enabled: false, // Apagado por defecto hasta que la agencia active facturación IVA
  auto_igtf_enabled: false,
  igtf_fx_share_pct: 50, // % estimado de cobros recibidos en divisas (si el pedido no indica método)
  apply_islr_retention: false, // Retención ISLR 3% Decreto 1.808 (anticipo acreditable)
  islr_retention_pct: 3,
  auto_islr_enabled: false,
  islr_pct: 1, // % anticipo/provisión ISLR sobre base imponible
  auto_municipal_enabled: false,
  municipal_pct: 1.5, // % patente municipal ISAE (LOCAPTEM)
  seniat_due_day: 15 // día límite del mes siguiente
};

export const fmtUsd = (v) =>
  `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtBs = (v) =>
  `Bs. ${(Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtEur = (v) =>
  `€${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function normalizeTaxConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    ...DEFAULT_TAX_CONFIG,
    ...src,
    billing_model: src.billing_model === 'gross_freight' ? 'gross_freight' : 'commission',
    fee_includes_iva: src.fee_includes_iva !== false,
    apply_islr_retention: Boolean(src.apply_islr_retention),
    islr_retention_pct: Math.min(34, Math.max(0, Number(src.islr_retention_pct ?? DEFAULT_TAX_CONFIG.islr_retention_pct))),
    folio_start_number: Math.max(1, Math.round(Number(src.folio_start_number ?? 1))),
    iva_rate: [0, 8, 16].includes(Number(src.iva_rate)) ? Number(src.iva_rate) : 16,
    igtf_fx_share_pct: Math.min(100, Math.max(0, Number(src.igtf_fx_share_pct ?? DEFAULT_TAX_CONFIG.igtf_fx_share_pct))),
    islr_pct: Math.min(34, Math.max(0, Number(src.islr_pct ?? DEFAULT_TAX_CONFIG.islr_pct))),
    municipal_pct: Math.min(20, Math.max(0, Number(src.municipal_pct ?? DEFAULT_TAX_CONFIG.municipal_pct))),
    seniat_due_day: Math.min(28, Math.max(1, Math.round(Number(src.seniat_due_day ?? DEFAULT_TAX_CONFIG.seniat_due_day))))
  };
}

/**
 * Calcula el desglose fiscal (Base imponible, IVA, IGTF, retenciones) para un monto dado.
 * amountIncludesIva = true cuando el usuario escribe el total de factura con IVA incluido.
 */
export function computeFiscalBreakdown({
  totalOrBase,
  ivaRate = 16,
  amountIncludesIva = true,
  includeIgtf = false,
  retencionIvaPct = 0,
  retencionIslrPct = 0
}) {
  const val = Math.max(0, Number(totalOrBase) || 0);
  const rate = Math.max(0, Number(ivaRate) || 0);
  const base = amountIncludesIva && rate > 0 ? val / (1 + rate / 100) : val;
  const iva = rate > 0 ? base * (rate / 100) : 0;
  const subtotalWithIva = base + iva;
  const igtf = includeIgtf ? subtotalWithIva * 0.03 : 0;
  const retencionIva = iva * (Math.max(0, Number(retencionIvaPct) || 0) / 100);
  const retencionIslr = base * (Math.max(0, Number(retencionIslrPct) || 0) / 100);
  const grandTotal = subtotalWithIva + igtf;
  return {
    base: Number(base.toFixed(2)),
    iva: Number(iva.toFixed(2)),
    igtf: Number(igtf.toFixed(2)),
    retencionIva: Number(retencionIva.toFixed(2)),
    retencionIslr: Number(retencionIslr.toFixed(2)),
    total: Number(grandTotal.toFixed(2))
  };
}

/**
 * Calcula el estado de vencimiento de la declaración SENIAT del período seleccionado.
 * En Venezuela la declaración del mes YYYY-MM suele presentarse hasta el día límite del mes siguiente.
 */
export function computeSeniatDueStatus(selectedMonth, dueDay = 15, paidSeniatIvaCount = 0, todayKey = getVzlaDateKey()) {
  if (!selectedMonth || !/^\d{4}-\d{2}$/.test(selectedMonth)) {
    return { dueDate: '', daysLeft: null, state: 'unknown', label: 'Sin fecha' };
  }
  const [y, m] = selectedMonth.split('-').map(Number);
  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const maxDayNext = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, Math.round(Number(dueDay) || 15)), maxDayNext);
  const dueDate = `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  const diffDays = Math.round(
    (new Date(`${dueDate}T12:00:00Z`) - new Date(`${todayKey}T12:00:00Z`)) / 86400000
  );

  if (paidSeniatIvaCount > 0) {
    return { dueDate, daysLeft: diffDays, state: 'paid', label: `Declarado / registrado (${dueDate})` };
  }
  if (diffDays < 0) {
    return { dueDate, daysLeft: diffDays, state: 'overdue', label: `Venció hace ${Math.abs(diffDays)} día(s) (${dueDate})` };
  }
  if (diffDays === 0) {
    return { dueDate, daysLeft: 0, state: 'today', label: `Vence hoy (${dueDate})` };
  }
  if (diffDays <= 5) {
    return { dueDate, daysLeft: diffDays, state: 'soon', label: `Vence en ${diffDays} día(s) (${dueDate})` };
  }
  return { dueDate, daysLeft: diffDays, state: 'ok', label: `Próximo vencimiento: ${dueDate} (${diffDays} d)` };
}

/**
 * Cálculo consolidado del mes con regla anti-doble conteo:
 * - Gastos operativos con factura fiscal IVA cuentan UNA sola vez en gastos operativos;
 *   su IVA se acumula como IVA Crédito Fiscal (rebaja el IVA Débito a pagar al SENIAT).
 * - Los pagos directos en grupo fiscal_seniat se descuentan de la provisión automática correspondiente
 *   para no sumar dos veces el mismo impuesto.
 */
export function computeMonthlyFinanceMetrics({
  deliveredOrders = [],
  monthExpenses = [],
  monthCampaigns = [],
  fallbackFee = 2,
  agencyPct = 30,
  simAvgFee = 2,
  simDriverPct = 70,
  taxConfig = DEFAULT_TAX_CONFIG,
  tripTotals = null,
  selectedMonth = getVzlaDateKey().slice(0, 7),
  todayKey = getVzlaDateKey()
}) {
  const cfg = normalizeTaxConfig(taxConfig);
  const grossFreightUsd = tripTotals
    ? Number(tripTotals.grossFreightUsd) || 0
    : deliveredOrders.reduce((acc, o) => acc + extractDeliveryFee(o.shipping_info, fallbackFee), 0);
  const effectiveAgencyPct = Math.max(0, Math.min(100, Number(agencyPct) || 0));
  const agencyFreightIncomeUsd = tripTotals
    ? Number(tripTotals.agencyShareUsd) || 0
    : grossFreightUsd * (effectiveAgencyPct / 100);

  const fleetOpsExpensesUsd = monthExpenses
    .filter(x => ['flota', 'mantenimiento'].includes(getCategoryMeta(x.category).group))
    .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
  const incidentExpensesUsd = monthExpenses
    .filter(x => ['salud_legal', 'admin'].includes(getCategoryMeta(x.category).group))
    .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
  const operatingExpensesUsd = fleetOpsExpensesUsd + incidentExpensesUsd;

  const adExpenseFromListUsd = monthExpenses
    .filter(x => getCategoryMeta(x.category).group === 'marketing')
    .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
  const campaignsBudgetUsd = monthCampaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
  const marketingTotalUsd = adExpenseFromListUsd + campaignsBudgetUsd;

  // Registros directos en categoría fiscal_seniat
  const fiscalRows = monthExpenses.filter(x => getCategoryMeta(x.category).group === 'fiscal_seniat');
  const fiscalPaidDirectUsd = fiscalRows
    .filter(x => x.status === 'pagado')
    .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
  const fiscalPendingDirectUsd = fiscalRows
    .filter(x => x.status !== 'pagado')
    .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
  const fiscalDirectTotalUsd = fiscalPaidDirectUsd + fiscalPendingDirectUsd;

  const paidByCat = (catId) =>
    fiscalRows
      .filter(x => x.category === catId)
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);

  // IVA Crédito Fiscal: proviene de gastos operativos con factura fiscal (sin duplicar gasto)
  const creditInvoiceRows = monthExpenses.filter(
    x => x.has_fiscal_invoice && x.fiscal_invoice && Number(x.fiscal_invoice.iva_usd) > 0 && x.category !== 'seniat_iva'
  );
  const ivaCreditUsd = creditInvoiceRows.reduce((a, x) => a + (Number(x.fiscal_invoice?.iva_usd) || 0), 0);

  // Base imponible unificada: Modelo A (solo comisión) o Modelo B (flete completo 100%)
  const activeAutoIva = cfg.auto_iva_enabled && cfg.taxpayer_type !== 'no_inscrito' && cfg.iva_rate > 0;
  const fallbackTaxableSubjectUsd = cfg.billing_model === 'gross_freight' ? grossFreightUsd : agencyFreightIncomeUsd;
  const fallbackBaseUsd = activeAutoIva && cfg.fee_includes_iva
    ? fallbackTaxableSubjectUsd / (1 + cfg.iva_rate / 100)
    : fallbackTaxableSubjectUsd;
  const fallbackIvaUsd = activeAutoIva
    ? (cfg.fee_includes_iva ? fallbackTaxableSubjectUsd - fallbackBaseUsd : fallbackBaseUsd * (cfg.iva_rate / 100))
    : 0;

  // Fuente única de verdad: si viene tripTotals del Folio Contable, usamos los valores exactos por viaje
  const taxableBaseUsd = tripTotals ? Number(tripTotals.baseUsd) || 0 : Number(fallbackBaseUsd.toFixed(2));
  const ivaDebitUsd = tripTotals ? Number(tripTotals.ivaUsd) || 0 : Number(fallbackIvaUsd.toFixed(2));
  const ivaNetPayableUsd = Math.max(0, ivaDebitUsd - ivaCreditUsd);
  const ivaCreditCarryUsd = Math.max(0, ivaCreditUsd - ivaDebitUsd);

  // Provisiones automáticas opcionales (se netean contra pagos ya registrados en el mes)
  const recordedIva = paidByCat('seniat_iva');
  const recordedIgtf = paidByCat('seniat_igtf');
  const recordedIslr = paidByCat('seniat_islr');
  const recordedMunicipal = paidByCat('impuesto_municipal');

  const igtfEstimatedUsd = tripTotals
    ? Number(tripTotals.igtfUsd) || 0
    : (cfg.auto_igtf_enabled && cfg.taxpayer_type !== 'no_inscrito'
      ? (fallbackBaseUsd + fallbackIvaUsd) * (cfg.igtf_fx_share_pct / 100) * 0.03
      : 0);
  const islrRetentionTotalUsd = tripTotals
    ? Number(tripTotals.islrRetentionUsd) || 0
    : (cfg.apply_islr_retention ? fallbackBaseUsd * (cfg.islr_retention_pct / 100) : 0);
  const islrEstimatedUsd = cfg.auto_islr_enabled ? taxableBaseUsd * (cfg.islr_pct / 100) : 0;
  const municipalEstimatedUsd = tripTotals
    ? Number(tripTotals.municipalUsd) || 0
    : (cfg.auto_municipal_enabled ? fallbackBaseUsd * (cfg.municipal_pct / 100) : 0);

  const remainingIvaProvisionUsd = Math.max(0, ivaNetPayableUsd - recordedIva);
  const remainingIgtfProvisionUsd = Math.max(0, igtfEstimatedUsd - recordedIgtf);
  const remainingIslrProvisionUsd = Math.max(0, islrEstimatedUsd - recordedIslr);
  const remainingMunicipalProvisionUsd = Math.max(0, municipalEstimatedUsd - recordedMunicipal);

  const fiscalProvisionsRemainingUsd =
    remainingIvaProvisionUsd + remainingIgtfProvisionUsd + remainingIslrProvisionUsd + remainingMunicipalProvisionUsd;

  const fiscalTotalUsd = fiscalDirectTotalUsd + fiscalProvisionsRemainingUsd;

  // Totales P&L
  const totalOutBeforeTaxUsd = operatingExpensesUsd + marketingTotalUsd;
  const totalExpensesUsd = totalOutBeforeTaxUsd + fiscalTotalUsd;
  const operatingProfitUsd = agencyFreightIncomeUsd - totalOutBeforeTaxUsd;
  const netProfitUsd = agencyFreightIncomeUsd - totalExpensesUsd;
  const netMarginPct = agencyFreightIncomeUsd > 0 ? (netProfitUsd / agencyFreightIncomeUsd) * 100 : 0;

  // Retenciones documentadas en facturas de gastos / planillas
  const retencionesIvaUsd = monthExpenses.reduce((a, x) => a + (Number(x.fiscal_invoice?.retencion_iva_usd) || 0), 0);
  const retencionesIslrUsd = monthExpenses.reduce((a, x) => a + (Number(x.fiscal_invoice?.retencion_islr_usd) || 0), 0) + islrRetentionTotalUsd;
  const igtfInvoicesUsd = monthExpenses.reduce((a, x) => a + (Number(x.fiscal_invoice?.igtf_usd) || 0), 0);

  // Punto de equilibrio (usa el simulador)
  const avgKeepPerTrip = Math.max(0.05, (Number(simAvgFee) || fallbackFee) * ((100 - simDriverPct) / 100));
  const breakEvenTrips = totalExpensesUsd > 0 ? Math.ceil(totalExpensesUsd / avgKeepPerTrip) : 0;
  const breakEvenProgressPct = breakEvenTrips > 0
    ? Math.min(100, Math.round((deliveredOrders.length / breakEvenTrips) * 100))
    : (totalExpensesUsd === 0 ? 100 : 0);

  // Proyección de fin de mes basada en el ritmo diario transcurrido
  const [y, m] = selectedMonth.split('-').map(Number);
  const daysInMonth = Number.isFinite(y) && Number.isFinite(m) ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
  const currentMonthKey = todayKey.slice(0, 7);
  const elapsedDays = selectedMonth === currentMonthKey
    ? Math.max(1, Number(todayKey.slice(8, 10)) || 1)
    : selectedMonth < currentMonthKey
      ? daysInMonth
      : 1;
  const tripsPerDay = deliveredOrders.length / elapsedDays;
  const projectedTripsMonth = Math.round(tripsPerDay * daysInMonth);
  const projectedIncomeUsd = projectedTripsMonth * avgKeepPerTrip;

  const seniatIvaPaidCount = fiscalRows.filter(x => x.category === 'seniat_iva' && x.status === 'pagado').length;
  const dueStatus = computeSeniatDueStatus(selectedMonth, cfg.seniat_due_day, seniatIvaPaidCount, todayKey);

  return {
    grossFreightUsd,
    agencyFreightIncomeUsd,
    fleetOpsExpensesUsd,
    incidentExpensesUsd,
    operatingExpensesUsd,
    marketingTotalUsd,
    fiscalRows,
    creditInvoiceRows,
    fiscalPaidDirectUsd,
    fiscalPendingDirectUsd,
    fiscalDirectTotalUsd,
    fiscalProvisionsRemainingUsd,
    fiscalTotalUsd,
    ivaDebitUsd,
    ivaCreditUsd,
    ivaNetPayableUsd,
    ivaCreditCarryUsd,
    igtfEstimatedUsd,
    islrEstimatedUsd,
    municipalEstimatedUsd,
    remainingIvaProvisionUsd,
    remainingIgtfProvisionUsd,
    remainingIslrProvisionUsd,
    remainingMunicipalProvisionUsd,
    retencionesIvaUsd,
    retencionesIslrUsd,
    igtfInvoicesUsd,
    totalOutBeforeTaxUsd,
    totalExpensesUsd,
    operatingProfitUsd,
    netProfitUsd,
    netMarginPct,
    avgKeepPerTrip,
    breakEvenTrips,
    breakEvenProgressPct,
    daysInMonth,
    elapsedDays,
    tripsPerDay,
    projectedTripsMonth,
    projectedIncomeUsd,
    dueStatus
  };
}

export function computeCampaignsWithRoi({
  monthCampaigns = [],
  deliveredOrders = [],
  fallbackFee = 2,
  agencyPct = 30
}) {
  const daysWithData = new Set(deliveredOrders.map(o => getVzlaDateKey(o.date))).size;
  const baselineOrdersPerDay = daysWithData > 0 ? deliveredOrders.length / daysWithData : 0;

  const list = monthCampaigns.map(c => {
    const start = String(c.start_date || '');
    const end = String(c.end_date || start);
    const matched = deliveredOrders.filter(o => {
      const dk = getVzlaDateKey(o.date);
      return dk >= start && dk <= end;
    });
    const daySpan = Math.max(
      1,
      Math.round((new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86400000) + 1
    );
    const ordersCount = matched.length;
    const perDay = ordersCount / daySpan;
    const freightUsd = matched.reduce((a, o) => a + extractDeliveryFee(o.shipping_info, fallbackFee), 0);
    const agencyGainUsd = freightUsd * (agencyPct / 100);
    const budgetUsd = Number(c.budget_usd) || 0;
    const cacUsd = ordersCount > 0 ? budgetUsd / ordersCount : null;
    const roiPct = budgetUsd > 0 ? Math.round(((agencyGainUsd - budgetUsd) / budgetUsd) * 100) : null;
    const liftPct = baselineOrdersPerDay > 0 ? Math.round(((perDay - baselineOrdersPerDay) / baselineOrdersPerDay) * 100) : null;
    return { ...c, daySpan, ordersCount, perDay, freightUsd, agencyGainUsd, cacUsd, roiPct, liftPct };
  });

  const totalBudget = list.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
  const totalGain = list.reduce((a, c) => a + c.agencyGainUsd, 0);
  const totalOrders = list.reduce((a, c) => a + c.ordersCount, 0);
  const overallRoiPct = totalBudget > 0 ? Math.round(((totalGain - totalBudget) / totalBudget) * 100) : null;
  const overallCacUsd = totalOrders > 0 ? totalBudget / totalOrders : null;

  return { campaignsWithRoi: list, baselineOrdersPerDay, overallRoiPct, overallCacUsd };
}

export function buildBreakEvenCurve({ totalExpensesUsd, avgKeepPerTrip, currentTrips, breakEvenTrips }) {
  const maxTrips = Math.max(
    10,
    Math.ceil(Math.max(breakEvenTrips * 1.45, currentTrips * 1.25, 10))
  );
  const steps = 10;
  const stepSize = Math.max(1, Math.round(maxTrips / steps));
  const points = new Set([0, maxTrips]);
  for (let t = stepSize; t < maxTrips; t += stepSize) points.add(t);
  if (breakEvenTrips > 0 && breakEvenTrips <= maxTrips) points.add(breakEvenTrips);
  if (currentTrips > 0 && currentTrips <= maxTrips) points.add(currentTrips);

  return {
    maxTrips,
    data: Array.from(points)
      .sort((a, b) => a - b)
      .map(trips => {
        const ingreso = Number((trips * avgKeepPerTrip).toFixed(2));
        const costos = Number(totalExpensesUsd.toFixed(2));
        return {
          trips,
          ingreso,
          costos,
          utilidad: Number((ingreso - costos).toFixed(2))
        };
      })
  };
}

export function buildDailyTrendSeries({
  selectedMonth,
  deliveredOrders = [],
  monthExpenses = [],
  monthCampaigns = [],
  fallbackFee = 2,
  agencyPct = 30
}) {
  const [y, m] = (selectedMonth || getVzlaDateKey().slice(0, 7)).split('-').map(Number);
  const daysInMonth = Number.isFinite(y) && Number.isFinite(m) ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
  const dailyMap = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const dk = `${selectedMonth}-${String(d).padStart(2, '0')}`;
    dailyMap[dk] = { date: dk, day: String(d).padStart(2, '0'), ingreso: 0, gastos: 0, fiscal: 0, carreras: 0 };
  }

  deliveredOrders.forEach(o => {
    const dk = getVzlaDateKey(o.date);
    if (!dailyMap[dk]) return;
    dailyMap[dk].carreras += 1;
    dailyMap[dk].ingreso += extractDeliveryFee(o.shipping_info, fallbackFee) * (agencyPct / 100);
  });

  monthExpenses.forEach(x => {
    const dk = String(x.date || '').slice(0, 10);
    if (!dailyMap[dk]) return;
    if (getCategoryMeta(x.category).group === 'fiscal_seniat') {
      dailyMap[dk].fiscal += Number(x.amount_usd) || 0;
    } else {
      dailyMap[dk].gastos += Number(x.amount_usd) || 0;
    }
  });

  const series = Object.values(dailyMap).map(r => ({
    ...r,
    ingreso: Number(r.ingreso.toFixed(2)),
    gastos: Number(r.gastos.toFixed(2)),
    fiscal: Number(r.fiscal.toFixed(2)),
    salidas: Number((r.gastos + r.fiscal).toFixed(2))
  }));

  // Rangos de campañas activas recortados al mes seleccionado
  const monthStart = `${selectedMonth}-01`;
  const monthEnd = `${selectedMonth}-${String(daysInMonth).padStart(2, '0')}`;
  const campaignBands = monthCampaigns
    .map(c => {
      const s = String(c.start_date || '') < monthStart ? monthStart : String(c.start_date || '');
      const e = String(c.end_date || c.start_date || '') > monthEnd ? monthEnd : String(c.end_date || c.start_date || '');
      if (!s || !e || s > monthEnd || e < monthStart) return null;
      return {
        id: c.id,
        name: c.name,
        x1: s.slice(8, 10),
        x2: e.slice(8, 10)
      };
    })
    .filter(Boolean);

  const hasActivity = series.some(r => r.ingreso > 0 || r.salidas > 0 || r.carreras > 0);
  return { series, campaignBands, hasActivity };
}

export function buildExpensesByGroupSeries({
  monthExpenses = [],
  monthCampaigns = [],
  fiscalProvisionsRemainingUsd = 0
}) {
  const totals = {};
  monthExpenses.forEach(x => {
    const g = getCategoryMeta(x.category).group;
    totals[g] = (totals[g] || 0) + (Number(x.amount_usd) || 0);
  });
  const campSum = monthCampaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
  if (campSum > 0) totals.marketing = (totals.marketing || 0) + campSum;
  if (fiscalProvisionsRemainingUsd > 0) {
    totals.fiscal_seniat = (totals.fiscal_seniat || 0) + fiscalProvisionsRemainingUsd;
  }

  const totalAll = Object.values(totals).reduce((a, v) => a + v, 0);
  const items = EXPENSE_GROUPS
    .map(g => {
      const value = Number((totals[g.id] || 0).toFixed(2));
      return {
        id: g.id,
        name: g.label,
        value,
        color: g.color,
        pct: totalAll > 0 ? Math.round((value / totalAll) * 100) : 0
      };
    })
    .filter(i => i.value > 0)
    .sort((a, b) => b.value - a.value);

  return { items, totalAll: Number(totalAll.toFixed(2)) };
}

function parseJsonSafe(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw) || {}; } catch { return {}; }
}

const FX_KEYWORDS = ['CASH_USD', 'EFECTIVO_USD', 'ZELLE', 'DIVISA', 'USD_CASH', 'USDT', 'BINANCE', 'PAYPAL', 'EFECTIVO $', 'DOLARES', 'DÓLARES'];

export function detectOrderPaymentInfo(order) {
  const pd = parseJsonSafe(order?.paymentdetails);
  const pmRaw = String(order?.paymentmethod || pd?.method || '').trim();
  const upperPm = pmRaw.toUpperCase();

  let hasFx = FX_KEYWORDS.some(k => upperPm.includes(k));
  const labels = [];
  if (pmRaw) labels.push(pmRaw);

  if (Array.isArray(pd?.payments) && pd.payments.length > 0) {
    pd.payments.forEach(p => {
      const m = String(p?.method || '').trim();
      const mu = m.toUpperCase();
      if (FX_KEYWORDS.some(k => mu.includes(k)) || String(p?.currency || '').toUpperCase() === 'USD') {
        if (!mu.includes('PAGO_MOVIL') && !mu.includes('BS') && !mu.includes('TRANSFER')) {
          hasFx = true;
        }
      }
      if (m && !labels.includes(m)) labels.push(m);
    });
  }

  return {
    paymentLabel: labels.length > 0 ? labels.join(' / ') : 'Por confirmar',
    isForeignCurrency: hasFx
  };
}

export function extractOrderBcvRate(order, fallbackUsdRate = 0) {
  const pd = parseJsonSafe(order?.paymentdetails);
  const si = parseJsonSafe(order?.shipping_info);
  const candidates = [
    pd?.bcvRate,
    pd?.bcv_rate,
    pd?.exchangeRate,
    pd?.rate,
    si?.bcv_rate,
    si?.exchange_rate,
    si?.rate_used
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) {
      return { rate: n, isSealed: true };
    }
  }
  const fb = Number(fallbackUsdRate) || 0;
  return { rate: fb, isSealed: false };
}

/**
 * Construye el Folio Contable automático de viajes entregados (1 asiento por pedido).
 * Respeta el Modelo A (solo comisión agencia) o Modelo B (100% flete bruto).
 */
export function buildTripLedgerEntries({
  deliveredOrders = [],
  wsMap = {},
  wsRifMap = {},
  fallbackFee = 2,
  agencyPct = 30,
  usdRate = 0,
  taxConfig = DEFAULT_TAX_CONFIG,
  selectedMonth = getVzlaDateKey().slice(0, 7)
}) {
  const cfg = normalizeTaxConfig(taxConfig);
  const effectiveAgencyPct = Math.max(0, Math.min(100, Number(agencyPct) || 0));
  const ivaActive = cfg.auto_iva_enabled && cfg.taxpayer_type !== 'no_inscrito' && cfg.iva_rate > 0;
  const ivaRate = ivaActive ? cfg.iva_rate : 0;
  const igtfActive = cfg.auto_igtf_enabled && cfg.taxpayer_type !== 'no_inscrito';
  const applyIslrRet = Boolean(cfg.apply_islr_retention && cfg.islr_retention_pct > 0);
  const applyMunicipal = Boolean(cfg.auto_municipal_enabled && cfg.municipal_pct > 0);

  const sorted = [...deliveredOrders].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  const entries = sorted.map((o, idx) => {
    const dateKey = getVzlaDateKey(o.date);
    const timeStr = o.date
      ? new Date(o.date).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' })
      : '';
    const { rate, isSealed } = extractOrderBcvRate(o, usdRate);
    const { paymentLabel, isForeignCurrency } = detectOrderPaymentInfo(o);

    const merchantName = String(
      (o.workspace_id && wsMap[o.workspace_id]) ||
      o.pickup_store_name ||
      'Comercio Aliado'
    ).trim();
    const merchantRif = String((o.workspace_id && wsRifMap[o.workspace_id]) || '').trim();

    const grossFreightUsd = Number(extractDeliveryFee(o.shipping_info, fallbackFee).toFixed(2));
    const agencyShareUsd = Number((grossFreightUsd * (effectiveAgencyPct / 100)).toFixed(2));
    const driverShareUsd = Number((grossFreightUsd - agencyShareUsd).toFixed(2));

    // Base sujeta a impuesto según Modelo A (comisión) o Modelo B (flete total)
    const taxableSubjectUsd = cfg.billing_model === 'gross_freight' ? grossFreightUsd : agencyShareUsd;
    const baseUsd = ivaActive && cfg.fee_includes_iva
      ? Number((taxableSubjectUsd / (1 + ivaRate / 100)).toFixed(2))
      : Number(taxableSubjectUsd.toFixed(2));
    const ivaUsd = ivaActive
      ? Number((cfg.fee_includes_iva ? taxableSubjectUsd - baseUsd : baseUsd * (ivaRate / 100)).toFixed(2))
      : 0;

    // IGTF 3%: aplica cuando la agencia activa IGTF en su perfil y el pago es en divisas
    const subtotalWithIvaUsd = Number((baseUsd + ivaUsd).toFixed(2));
    const igtfUsd = igtfActive && isForeignCurrency
      ? Number((subtotalWithIvaUsd * 0.03).toFixed(2))
      : 0;

    const totalToInvoiceUsd = Number((subtotalWithIvaUsd + igtfUsd).toFixed(2));

    // Retención ISLR 3% (Decreto 1.808 — anticipo acreditable sobre la base imponible)
    const islrRetentionUsd = applyIslrRet
      ? Number((baseUsd * (cfg.islr_retention_pct / 100)).toFixed(2))
      : 0;

    // Impuesto Municipal / ISAE (LOCAPTEM)
    const municipalUsd = applyMunicipal
      ? Number((baseUsd * (cfg.municipal_pct / 100)).toFixed(2))
      : 0;

    const netCollectUsd = Number((totalToInvoiceUsd - islrRetentionUsd).toFixed(2));
    const netAgencyAfterTaxUsd = Number((agencyShareUsd - (cfg.fee_includes_iva ? ivaUsd : 0) - municipalUsd).toFixed(2));
    const shortId = String(o.id || '').slice(0, 8).toUpperCase();

    return {
      opNumber: idx + 1,
      refCode: `VJ-${selectedMonth.replace('-', '')}-${String(idx + 1).padStart(4, '0')}`,
      orderId: o.id,
      orderShortId: `#${shortId}`,
      date: dateKey,
      time: timeStr,
      merchantId: o.workspace_id || merchantName,
      merchantName,
      merchantRif,
      driverName: o.delivery_driver_name || 'Sin asignar',
      paymentLabel,
      isForeignCurrency,
      rateUsed: rate,
      rateIsSealed: isSealed,
      grossFreightUsd,
      grossFreightBs: Number((grossFreightUsd * rate).toFixed(2)),
      driverShareUsd,
      driverShareBs: Number((driverShareUsd * rate).toFixed(2)),
      agencyShareUsd,
      agencyShareBs: Number((agencyShareUsd * rate).toFixed(2)),
      baseUsd,
      baseBs: Number((baseUsd * rate).toFixed(2)),
      ivaRate,
      ivaUsd,
      ivaBs: Number((ivaUsd * rate).toFixed(2)),
      igtfUsd,
      igtfBs: Number((igtfUsd * rate).toFixed(2)),
      islrRetentionUsd,
      islrRetentionBs: Number((islrRetentionUsd * rate).toFixed(2)),
      municipalUsd,
      municipalBs: Number((municipalUsd * rate).toFixed(2)),
      totalToInvoiceUsd,
      totalToInvoiceBs: Number((totalToInvoiceUsd * rate).toFixed(2)),
      netCollectUsd,
      netCollectBs: Number((netCollectUsd * rate).toFixed(2)),
      netAgencyAfterTaxUsd,
      netAgencyAfterTaxBs: Number((netAgencyAfterTaxUsd * rate).toFixed(2))
    };
  });

  const sum = (fn) => Number(entries.reduce((a, r) => a + (Number(fn(r)) || 0), 0).toFixed(2));
  const totals = {
    tripsCount: entries.length,
    fxTripsCount: entries.filter(e => e.isForeignCurrency).length,
    grossFreightUsd: sum(e => e.grossFreightUsd),
    grossFreightBs: sum(e => e.grossFreightBs),
    driverShareUsd: sum(e => e.driverShareUsd),
    driverShareBs: sum(e => e.driverShareBs),
    agencyShareUsd: sum(e => e.agencyShareUsd),
    agencyShareBs: sum(e => e.agencyShareBs),
    baseUsd: sum(e => e.baseUsd),
    baseBs: sum(e => e.baseBs),
    ivaUsd: sum(e => e.ivaUsd),
    ivaBs: sum(e => e.ivaBs),
    igtfUsd: sum(e => e.igtfUsd),
    igtfBs: sum(e => e.igtfBs),
    islrRetentionUsd: sum(e => e.islrRetentionUsd),
    islrRetentionBs: sum(e => e.islrRetentionBs),
    municipalUsd: sum(e => e.municipalUsd),
    municipalBs: sum(e => e.municipalBs),
    totalToInvoiceUsd: sum(e => e.totalToInvoiceUsd),
    totalToInvoiceBs: sum(e => e.totalToInvoiceBs),
    netCollectUsd: sum(e => e.netCollectUsd),
    netCollectBs: sum(e => e.netCollectBs),
    netAgencyAfterTaxUsd: sum(e => e.netAgencyAfterTaxUsd),
    netAgencyAfterTaxBs: sum(e => e.netAgencyAfterTaxBs)
  };

  return { entries, totals };
}

/**
 * Agrupa los asientos de viaje por comercio aliado para facturación y cobro automático.
 */
export function buildMerchantBillingSummary(entries = []) {
  const map = new Map();
  entries.forEach(e => {
    const key = e.merchantId || e.merchantName;
    if (!map.has(key)) {
      map.set(key, {
        merchantId: key,
        merchantName: e.merchantName,
        merchantRif: e.merchantRif || '',
        tripsCount: 0,
        grossFreightUsd: 0,
        grossFreightBs: 0,
        agencyShareUsd: 0,
        agencyShareBs: 0,
        baseUsd: 0,
        baseBs: 0,
        ivaUsd: 0,
        ivaBs: 0,
        igtfUsd: 0,
        igtfBs: 0,
        islrRetentionUsd: 0,
        islrRetentionBs: 0,
        totalToInvoiceUsd: 0,
        totalToInvoiceBs: 0,
        netCollectUsd: 0,
        netCollectBs: 0
      });
    }
    const row = map.get(key);
    row.tripsCount += 1;
    if (!row.merchantRif && e.merchantRif) row.merchantRif = e.merchantRif;
    row.grossFreightUsd += e.grossFreightUsd;
    row.grossFreightBs += e.grossFreightBs;
    row.agencyShareUsd += e.agencyShareUsd;
    row.agencyShareBs += e.agencyShareBs;
    row.baseUsd += e.baseUsd;
    row.baseBs += e.baseBs;
    row.ivaUsd += e.ivaUsd;
    row.ivaBs += e.ivaBs;
    row.igtfUsd += e.igtfUsd;
    row.igtfBs += e.igtfBs;
    row.islrRetentionUsd += e.islrRetentionUsd;
    row.islrRetentionBs += e.islrRetentionBs;
    row.totalToInvoiceUsd += e.totalToInvoiceUsd;
    row.totalToInvoiceBs += e.totalToInvoiceBs;
    row.netCollectUsd += e.netCollectUsd;
    row.netCollectBs += e.netCollectBs;
  });

  return Array.from(map.values())
    .map(r => {
      const out = { ...r };
      Object.keys(out).forEach(k => {
        if (typeof out[k] === 'number' && k !== 'tripsCount') {
          out[k] = Number(out[k].toFixed(2));
        }
      });
      return out;
    })
    .sort((a, b) => b.totalToInvoiceUsd - a.totalToInvoiceUsd);
}

/**
 * Construye el Asiento Contable Resumen de Partida Doble (DEBE = HABER)
 * en USD y Bolívares, listo para revisión del Contador Público (CPC).
 */
export function buildDoubleEntrySummary({
  tripTotals,
  monthExpenses = [],
  monthCampaigns = [],
  usdRate = 0,
  billingModel = 'commission'
}) {
  const rate = Number(usdRate) || 0;
  const lines = [];
  const push = (code, account, side, usd, bsOverride = null) => {
    const cleanUsd = Number((Number(usd) || 0).toFixed(2));
    if (cleanUsd <= 0) return;
    const cleanBs = bsOverride !== null ? Number((Number(bsOverride) || 0).toFixed(2)) : Number((cleanUsd * rate).toFixed(2));
    lines.push({ code, account, side, usd: cleanUsd, bs: cleanBs });
  };

  // 1) Ingresos por viajes (Modelo A o B)
  if (tripTotals.tripsCount > 0) {
    push('1.1.02', 'Cuentas por Cobrar Comercios Aliados', 'DEBE', tripTotals.netCollectUsd, tripTotals.netCollectBs);
    push('1.1.08', 'Anticipo / Retención ISLR (Decreto 1.808)', 'DEBE', tripTotals.islrRetentionUsd, tripTotals.islrRetentionBs);
    push(
      '4.1.01',
      billingModel === 'gross_freight' ? 'Ingresos por Servicio de Flete (100%)' : 'Ingresos por Comisión de Delivery',
      'HABER',
      tripTotals.baseUsd,
      tripTotals.baseBs
    );
    push('2.1.04', 'IVA Débito Fiscal (Ley del IVA)', 'HABER', tripTotals.ivaUsd, tripTotals.ivaBs);
    push('2.1.05', 'IGTF 3% Percibido por Enterar', 'HABER', tripTotals.igtfUsd, tripTotals.igtfBs);

    // En Modelo B, el pago al motorizado se reconoce como costo directo / CxP
    if (billingModel === 'gross_freight' && tripTotals.driverShareUsd > 0) {
      push('5.1.01', 'Costo Directo — Pago a Motorizados', 'DEBE', tripTotals.driverShareUsd, tripTotals.driverShareBs);
      push('2.1.01', 'Cuentas por Pagar Motorizados', 'HABER', tripTotals.driverShareUsd, tripTotals.driverShareBs);
    }
  }

  // 2) Provisión de Impuesto Municipal ISAE (LOCAPTEM) generada por viaje
  if (tripTotals.municipalUsd > 0) {
    push('6.1.09', 'Gasto Impuesto Municipal ISAE (LOCAPTEM)', 'DEBE', tripTotals.municipalUsd, tripTotals.municipalBs);
    push('2.1.06', 'Tributos Municipales por Pagar', 'HABER', tripTotals.municipalUsd, tripTotals.municipalBs);
  }

  // 3) Gastos operativos, publicidad y pagos fiscales registrados en el mes (sin duplicar IVA)
  let opBaseUsd = 0, opBaseBs = 0;
  let mktBaseUsd = 0, mktBaseBs = 0;
  let ivaCreditUsd = 0, ivaCreditBs = 0;
  let fiscalPaidUsd = 0, fiscalPaidBs = 0;

  monthExpenses.forEach(x => {
    const grp = getCategoryMeta(x.category).group;
    const totalU = Number(x.amount_usd) || 0;
    const totalB = Number(x.amount_bs) || totalU * rate;
    if (grp === 'fiscal_seniat') {
      fiscalPaidUsd += totalU;
      fiscalPaidBs += totalB;
      return;
    }
    const hasCredit = x.has_fiscal_invoice && x.category !== 'seniat_iva' && Number(x.fiscal_invoice?.iva_usd) > 0;
    const credU = hasCredit ? Number(x.fiscal_invoice.iva_usd) || 0 : 0;
    const credB = hasCredit ? (Number(x.fiscal_invoice.iva_bs) || credU * rate) : 0;
    const netU = Math.max(0, totalU - credU);
    const netB = Math.max(0, totalB - credB);
    ivaCreditUsd += credU;
    ivaCreditBs += credB;
    if (grp === 'marketing') {
      mktBaseUsd += netU;
      mktBaseBs += netB;
    } else {
      opBaseUsd += netU;
      opBaseBs += netB;
    }
  });

  monthCampaigns.forEach(c => {
    const u = Number(c.budget_usd) || 0;
    const b = Number(c.budget_bs) || u * rate;
    mktBaseUsd += u;
    mktBaseBs += b;
  });

  const cashOutUsd = Number((opBaseUsd + mktBaseUsd + ivaCreditUsd + fiscalPaidUsd).toFixed(2));
  const cashOutBs = Number((opBaseBs + mktBaseBs + ivaCreditBs + fiscalPaidBs).toFixed(2));

  if (cashOutUsd > 0) {
    push('6.1.01', 'Gastos Operativos, Flota e Imprevistos', 'DEBE', opBaseUsd, opBaseBs);
    push('6.1.04', 'Gastos de Publicidad y Mercadeo', 'DEBE', mktBaseUsd, mktBaseBs);
    push('1.1.05', 'IVA Crédito Fiscal (Facturas Deducibles)', 'DEBE', ivaCreditUsd, ivaCreditBs);
    push('6.1.08', 'Pagos y Declaraciones SENIAT / Tributos', 'DEBE', fiscalPaidUsd, fiscalPaidBs);
    push('1.1.01', 'Caja / Bancos / CxP Proveedores', 'HABER', cashOutUsd, cashOutBs);
  }

  const totalDebeUsd = Number(lines.filter(l => l.side === 'DEBE').reduce((a, l) => a + l.usd, 0).toFixed(2));
  const totalHaberUsd = Number(lines.filter(l => l.side === 'HABER').reduce((a, l) => a + l.usd, 0).toFixed(2));
  const totalDebeBs = Number(lines.filter(l => l.side === 'DEBE').reduce((a, l) => a + l.bs, 0).toFixed(2));
  const totalHaberBs = Number(lines.filter(l => l.side === 'HABER').reduce((a, l) => a + l.bs, 0).toFixed(2));

  const diffUsd = Number((totalDebeUsd - totalHaberUsd).toFixed(2));
  const diffBs = Number((totalDebeBs - totalHaberBs).toFixed(2));

  return {
    lines,
    totalDebeUsd,
    totalHaberUsd,
    totalDebeBs,
    totalHaberBs,
    diffUsd,
    diffBs,
    isBalanced: Math.abs(diffUsd) <= 0.05 && Math.abs(diffBs) <= Math.max(1, rate * 0.05)
  };
}

