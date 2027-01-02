import { getVzlaDateKey } from './agencyService';

export const FISCAL_MODELS = [
  {
    id: 'commission',
    code: 'Modelo A',
    name: 'Intermediación / Mandato (Solo Comisión)',
    shortLabel: 'Modelo A · Comisión',
    summary: 'El motorizado independiente asume su parte (ej. 70%) y la agencia solo factura e ingresa su comisión (ej. 30%).',
    taxNote: 'IVA / ISLR / ISAE solo sobre la comisión de la agencia. Requiere contrato de mandato/intermediación.',
    idealFor: 'Flotas con motorizados independientes'
  },
  {
    id: 'gross_freight',
    code: 'Modelo B',
    name: 'Flete Directo / Subcontratación (100%)',
    shortLabel: 'Modelo B · Flete 100%',
    summary: 'La agencia factura el 100% del flete al comercio aliado o cliente y paga al motorizado como subcontratista.',
    taxNote: 'IVA / ISLR / ISAE sobre el 100% del flete. El pago al motorizado es costo deducible.',
    idealFor: 'Agencias formales, cadenas, farmacias y restaurantes grandes'
  }
];

export const COMMERCIAL_MODELS = [
  {
    id: 'pay_per_drop',
    code: 'Modelo C',
    name: 'Pago por Carrera (Pay-Per-Drop)',
    shortLabel: 'Por carrera',
    summary: 'El comercio paga la tarifa exacta de cada entrega acumulada hasta el día de corte.',
    idealFor: 'Bodegones, tiendas IG, comida rápida'
  },
  {
    id: 'prepaid_wallet',
    code: 'Modelo D',
    name: 'Bolsa Prepagada (Saldo / Wallet)',
    shortLabel: 'Saldo prepagado',
    summary: 'El comercio recarga un saldo por adelantado con descuento opcional y cada viaje se descuenta automáticamente.',
    idealFor: 'Tiendas nuevas o evitar morosidad'
  },
  {
    id: 'subscription',
    code: 'Modelo E',
    name: 'Suscripción + Tarifa Preferencial',
    shortLabel: 'Suscripción mensual',
    summary: 'Cuota fija semanal o mensual (prioridad / motorizado fijo) más flete reducido por carrera.',
    idealFor: 'Comercios de alto volumen (>15 pedidos/día)'
  },
  {
    id: 'free_shipping_subsidy',
    code: 'Modelo F',
    name: 'Envío Gratis / Subsidiado',
    shortLabel: 'Envío subsidiado',
    summary: 'El comercio asume todo o un porcentaje del delivery para impulsar ventas y campañas.',
    idealFor: 'Promociones y compras mayores a cierto monto'
  },
  {
    id: 'cod',
    code: 'Modelo G',
    name: 'Contra Entrega / COD (Cobro en Destino)',
    shortLabel: 'Contra entrega (COD)',
    summary: 'El motorizado cobra producto + delivery al cliente, descuenta el flete y liquida el resto al comercio en el corte.',
    idealFor: 'Ventas por WhatsApp / IG sin pasarela previa'
  }
];

export const CUTOFF_FREQUENCIES = [
  { id: 'immediate', label: 'Por viaje / Inmediato', shortLabel: 'Inmediato' },
  { id: 'daily', label: 'Diario (cierre al final del día)', shortLabel: 'Diario' },
  { id: 'weekly', label: 'Semanal (cada 7 días)', shortLabel: 'Semanal' },
  { id: 'every_n_days', label: 'Cada N días desde una fecha (ej. cada 15 días)', shortLabel: 'Cada N días' },
  { id: 'biweekly', label: 'Quincenal calendario (1–15 / 16–fin)', shortLabel: 'Quincenal' },
  { id: 'monthly', label: 'Mensual (fin de mes o día fijo)', shortLabel: 'Mensual' },
  { id: 'custom', label: 'Rango de fechas manual (Desde / Hasta)', shortLabel: 'Personalizado' }
];

export const DRIVER_PAYOUT_FREQUENCIES = [
  { id: 'daily', label: 'Diario' },
  { id: 'twice_weekly', label: '2 veces por semana (Lun / Jue)' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'biweekly', label: 'Quincenal' }
];

export const WEEKDAYS = [
  { id: 0, label: 'Domingo', short: 'Dom' },
  { id: 1, label: 'Lunes', short: 'Lun' },
  { id: 2, label: 'Martes', short: 'Mar' },
  { id: 3, label: 'Miércoles', short: 'Mié' },
  { id: 4, label: 'Jueves', short: 'Jue' },
  { id: 5, label: 'Viernes', short: 'Vie' },
  { id: 6, label: 'Sábado', short: 'Sáb' }
];

export const RATE_POLICIES = [
  {
    id: 'per_trip',
    label: 'Tasa BCV del día de cada viaje',
    shortLabel: 'BCV día del viaje',
    desc: 'Recomendada: protege contra cambios diarios de tasa.'
  },
  {
    id: 'at_cutoff',
    label: 'Tasa BCV del día de corte / pago',
    shortLabel: 'BCV día del corte',
    desc: 'Consolida el total en USD y convierte a Bs. al liquidar.'
  }
];

export const PAYMENT_METHODS_OPTIONS = [
  { id: 'pago_movil', label: 'Pago Móvil' },
  { id: 'transferencia_bs', label: 'Transferencia Bancaria Bs.' },
  { id: 'efectivo_usd', label: 'Efectivo USD' },
  { id: 'zelle', label: 'Zelle' },
  { id: 'usdt', label: 'USDT / Binance' }
];

export const DEFAULT_BUSINESS_MODEL_CONFIG = {
  fiscal_model: 'commission', // 'commission' (A) | 'gross_freight' (B)
  enabled_commercial_models: ['pay_per_drop', 'free_shipping_subsidy'],
  default_commercial_model: 'pay_per_drop',
  // Parámetros opcionales por modalidad
  prepaid_discount_pct: 5,
  subscription_fee_usd: 25,
  subscription_trip_fee_usd: 1.0,
  subsidy_default_pct: 100,
  cod_fee_pct: 2,
  cod_min_fee_usd: 0,
  // Cortes con comercios aliados
  cutoff_frequency: 'weekly', // 'immediate' | 'daily' | 'weekly' | 'every_n_days' | 'biweekly' | 'monthly' | 'custom'
  cutoff_anchor_date: '', // YYYY-MM-DD (fecha de inicio para ciclos corridos cada N días)
  cutoff_interval_days: 15, // usado cuando cutoff_frequency === 'every_n_days'
  monthly_cutoff_day: 1, // día 1..28 en que inicia el corte mensual
  custom_start_date: '', // YYYY-MM-DD para rango manual
  custom_end_date: '', // YYYY-MM-DD para rango manual
  weekly_cutoff_day: 0, // 0 = Domingo
  weekly_pay_day: 1, // 1 = Lunes
  daily_cutoff_time: '23:00',
  grace_days: 1,
  credit_limit_usd: 100,
  // Política cambiaria y operativa
  rate_policy: 'per_trip',
  cancel_wait_fee_usd: 0.5,
  accepted_payments: ['pago_movil', 'transferencia_bs', 'efectivo_usd', 'zelle'],
  // Reparto y pago independiente a motorizados
  driver_pct: 70,
  driver_payout_frequency: 'daily',
  // Acuerdos especiales por comercio aliado
  merchant_agreements: [], // [{ workspace_id, merchant_name, model_id, cutoff_frequency, credit_limit_usd, note }]
  custom_terms_note: '',
  updated_at: null
};

export function normalizeBusinessModelConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = Array.isArray(src.enabled_commercial_models) && src.enabled_commercial_models.length > 0
    ? src.enabled_commercial_models.filter(id => COMMERCIAL_MODELS.some(m => m.id === id))
    : DEFAULT_BUSINESS_MODEL_CONFIG.enabled_commercial_models;
  const safeEnabled = enabled.length > 0 ? enabled : ['pay_per_drop'];
  const defaultCommercial = safeEnabled.includes(src.default_commercial_model)
    ? src.default_commercial_model
    : safeEnabled[0];
  const payments = Array.isArray(src.accepted_payments) && src.accepted_payments.length > 0
    ? src.accepted_payments.filter(id => PAYMENT_METHODS_OPTIONS.some(p => p.id === id))
    : DEFAULT_BUSINESS_MODEL_CONFIG.accepted_payments;

  return {
    ...DEFAULT_BUSINESS_MODEL_CONFIG,
    ...src,
    fiscal_model: src.fiscal_model === 'gross_freight' ? 'gross_freight' : 'commission',
    enabled_commercial_models: safeEnabled,
    default_commercial_model: defaultCommercial,
    prepaid_discount_pct: Math.min(50, Math.max(0, Number(src.prepaid_discount_pct ?? 5))),
    subscription_fee_usd: Math.max(0, Number(src.subscription_fee_usd ?? 25)),
    subscription_trip_fee_usd: Math.max(0, Number(src.subscription_trip_fee_usd ?? 1.0)),
    subsidy_default_pct: Math.min(100, Math.max(0, Number(src.subsidy_default_pct ?? 100))),
    cod_fee_pct: Math.min(20, Math.max(0, Number(src.cod_fee_pct ?? 2))),
    cod_min_fee_usd: Math.max(0, Number(src.cod_min_fee_usd ?? 0)),
    cutoff_frequency: CUTOFF_FREQUENCIES.some(f => f.id === src.cutoff_frequency) ? src.cutoff_frequency : 'weekly',
    cutoff_anchor_date: /^\d{4}-\d{2}-\d{2}$/.test(String(src.cutoff_anchor_date || '')) ? String(src.cutoff_anchor_date) : '',
    cutoff_interval_days: Math.min(90, Math.max(1, Math.round(Number(src.cutoff_interval_days ?? 15)))),
    monthly_cutoff_day: Math.min(28, Math.max(1, Math.round(Number(src.monthly_cutoff_day ?? 1)))),
    custom_start_date: /^\d{4}-\d{2}-\d{2}$/.test(String(src.custom_start_date || '')) ? String(src.custom_start_date) : '',
    custom_end_date: /^\d{4}-\d{2}-\d{2}$/.test(String(src.custom_end_date || '')) ? String(src.custom_end_date) : '',
    weekly_cutoff_day: [0, 1, 2, 3, 4, 5, 6].includes(Number(src.weekly_cutoff_day)) ? Number(src.weekly_cutoff_day) : 0,
    weekly_pay_day: [0, 1, 2, 3, 4, 5, 6].includes(Number(src.weekly_pay_day)) ? Number(src.weekly_pay_day) : 1,
    daily_cutoff_time: typeof src.daily_cutoff_time === 'string' && src.daily_cutoff_time ? src.daily_cutoff_time : '23:00',
    grace_days: Math.min(15, Math.max(0, Math.round(Number(src.grace_days ?? 1)))),
    credit_limit_usd: Math.max(0, Number(src.credit_limit_usd ?? 100)),
    rate_policy: src.rate_policy === 'at_cutoff' ? 'at_cutoff' : 'per_trip',
    cancel_wait_fee_usd: Math.max(0, Number(src.cancel_wait_fee_usd ?? 0.5)),
    accepted_payments: payments.length > 0 ? payments : ['pago_movil'],
    driver_pct: Math.min(95, Math.max(10, Math.round(Number(src.driver_pct ?? 70)))),
    driver_payout_frequency: DRIVER_PAYOUT_FREQUENCIES.some(d => d.id === src.driver_payout_frequency)
      ? src.driver_payout_frequency
      : 'daily',
    merchant_agreements: Array.isArray(src.merchant_agreements) ? src.merchant_agreements : [],
    custom_terms_note: typeof src.custom_terms_note === 'string' ? src.custom_terms_note : ''
  };
}

/**
 * Proyección pública segura para mostrar al comerciante (sin datos privados de choferes ni impuestos internos).
 */
export function buildPublicBusinessModel(raw) {
  const cfg = normalizeBusinessModelConfig(raw);
  return {
    fiscal_model: cfg.fiscal_model,
    enabled_commercial_models: cfg.enabled_commercial_models,
    default_commercial_model: cfg.default_commercial_model,
    prepaid_discount_pct: cfg.prepaid_discount_pct,
    subscription_fee_usd: cfg.subscription_fee_usd,
    subscription_trip_fee_usd: cfg.subscription_trip_fee_usd,
    subsidy_default_pct: cfg.subsidy_default_pct,
    cod_fee_pct: cfg.cod_fee_pct,
    cutoff_frequency: cfg.cutoff_frequency,
    cutoff_anchor_date: cfg.cutoff_anchor_date,
    cutoff_interval_days: cfg.cutoff_interval_days,
    monthly_cutoff_day: cfg.monthly_cutoff_day,
    custom_start_date: cfg.custom_start_date,
    custom_end_date: cfg.custom_end_date,
    weekly_cutoff_day: cfg.weekly_cutoff_day,
    weekly_pay_day: cfg.weekly_pay_day,
    daily_cutoff_time: cfg.daily_cutoff_time,
    grace_days: cfg.grace_days,
    credit_limit_usd: cfg.credit_limit_usd,
    rate_policy: cfg.rate_policy,
    cancel_wait_fee_usd: cfg.cancel_wait_fee_usd,
    accepted_payments: cfg.accepted_payments,
    custom_terms_note: cfg.custom_terms_note
  };
}

function addDaysIso(isoDate, delta) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(isoA, isoB) {
  const a = new Date(`${isoA}T12:00:00Z`).getTime();
  const b = new Date(`${isoB}T12:00:00Z`).getTime();
  return Math.round((a - b) / 86400000);
}

/**
 * Calcula las fechas exactas de un ciclo de corte según la configuración de la agencia.
 * offsetCycles = 0 (actual), -1 (anterior), +1 (siguiente).
 * Garantiza intervalos contiguos sin huecos ni pedidos duplicados.
 */
export function computeCutoffWindow(rawConfig, refDateKey = getVzlaDateKey(), offsetCycles = 0) {
  const cfg = normalizeBusinessModelConfig(rawConfig);
  const safeRef = /^\d{4}-\d{2}-\d{2}$/.test(refDateKey) ? refDateKey : getVzlaDateKey();
  const offset = Math.round(Number(offsetCycles) || 0);
  const [y, m, d] = safeRef.split('-').map(Number);

  if (cfg.cutoff_frequency === 'immediate') {
    const day = addDaysIso(safeRef, offset);
    return {
      frequency: 'immediate',
      startDate: day,
      endDate: day,
      payDate: day,
      shortLabel: `Por viaje (${day.slice(5)})`,
      label: `Por viaje · ${day}`
    };
  }

  if (cfg.cutoff_frequency === 'daily') {
    const day = addDaysIso(safeRef, offset);
    return {
      frequency: 'daily',
      startDate: day,
      endDate: day,
      payDate: addDaysIso(day, cfg.grace_days),
      shortLabel: `Diario (${day.slice(5)})`,
      label: `Diario · ${day} (cierre ${cfg.daily_cutoff_time})`
    };
  }

  if (cfg.cutoff_frequency === 'weekly') {
    const refDt = new Date(`${safeRef}T12:00:00Z`);
    const refDow = refDt.getUTCDay(); // 0=Dom..6=Sab
    const endDow = cfg.weekly_cutoff_day;
    const startDow = (endDow + 1) % 7;
    const daysSinceStart = (refDow - startDow + 7) % 7;
    const startDate = addDaysIso(safeRef, -daysSinceStart + offset * 7);
    const endDate = addDaysIso(startDate, 6);
    const payOffset = (cfg.weekly_pay_day - endDow + 7) % 7 || 1;
    const payDate = addDaysIso(endDate, payOffset);
    const startLbl = WEEKDAYS.find(w => w.id === startDow)?.short || '';
    const endLbl = WEEKDAYS.find(w => w.id === endDow)?.short || '';
    const payLbl = WEEKDAYS.find(w => w.id === cfg.weekly_pay_day)?.short || '';
    return {
      frequency: 'weekly',
      startDate,
      endDate,
      payDate,
      shortLabel: `Semanal (${startDate.slice(5)} → ${endDate.slice(5)})`,
      label: `Semanal (${startLbl} ${startDate.slice(5)} → ${endLbl} ${endDate.slice(5)}) · Pago ${payLbl} ${payDate.slice(5)}`
    };
  }

  if (cfg.cutoff_frequency === 'every_n_days') {
    const n = Math.min(90, Math.max(1, Number(cfg.cutoff_interval_days) || 15));
    const anchor = cfg.cutoff_anchor_date || `${y}-${String(m).padStart(2, '0')}-01`;
    const delta = diffDaysIso(safeRef, anchor);
    const cycleIdx = Math.floor(delta / n) + offset;
    const startDate = addDaysIso(anchor, cycleIdx * n);
    const endDate = addDaysIso(startDate, n - 1);
    const payDate = addDaysIso(endDate, cfg.grace_days || 1);
    return {
      frequency: 'every_n_days',
      intervalDays: n,
      startDate,
      endDate,
      payDate,
      shortLabel: `Cada ${n} d (${startDate.slice(5)} → ${endDate.slice(5)})`,
      label: `Cada ${n} días (${startDate} → ${endDate}) · Pago ${payDate}`
    };
  }

  if (cfg.cutoff_frequency === 'biweekly') {
    // Índice absoluto de quincena (0 = 1-15, 1 = 16-fin del mes)
    const absIdx = (y * 12 + (m - 1)) * 2 + (d <= 15 ? 0 : 1) + offset;
    const targetHalf = ((absIdx % 2) + 2) % 2;
    const totalMonths = Math.floor(absIdx / 2);
    const ty = Math.floor(totalMonths / 12);
    const tm = (totalMonths % 12) + 1;
    const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    const ym = `${ty}-${String(tm).padStart(2, '0')}`;
    const startDate = targetHalf === 0 ? `${ym}-01` : `${ym}-16`;
    const endDate = targetHalf === 0 ? `${ym}-15` : `${ym}-${String(lastDay).padStart(2, '0')}`;
    const payDate = addDaysIso(endDate, cfg.grace_days);
    return {
      frequency: 'biweekly',
      startDate,
      endDate,
      payDate,
      shortLabel: `Quincenal (${startDate.slice(5)} → ${endDate.slice(5)})`,
      label: `Quincenal (${startDate} → ${endDate}) · Pago ${payDate}`
    };
  }

  if (cfg.cutoff_frequency === 'custom' && cfg.custom_start_date && cfg.custom_end_date) {
    const baseStart = cfg.custom_start_date <= cfg.custom_end_date ? cfg.custom_start_date : cfg.custom_end_date;
    const baseEnd = cfg.custom_start_date <= cfg.custom_end_date ? cfg.custom_end_date : cfg.custom_start_date;
    const span = Math.max(1, diffDaysIso(baseEnd, baseStart) + 1);
    const startDate = addDaysIso(baseStart, offset * span);
    const endDate = addDaysIso(startDate, span - 1);
    const payDate = addDaysIso(endDate, cfg.grace_days);
    return {
      frequency: 'custom',
      startDate,
      endDate,
      payDate,
      shortLabel: `${startDate.slice(5)} → ${endDate.slice(5)}`,
      label: `Personalizado (${startDate} → ${endDate}) · Pago ${payDate}`
    };
  }

  // Mensual (día 1..último o con día personalizado monthly_cutoff_day 1..28)
  const startDay = Math.min(28, Math.max(1, Number(cfg.monthly_cutoff_day) || 1));
  if (startDay === 1) {
    const totalMonths = y * 12 + (m - 1) + offset;
    const ty = Math.floor(totalMonths / 12);
    const tm = (totalMonths % 12) + 1;
    const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    const ym = `${ty}-${String(tm).padStart(2, '0')}`;
    const startDate = `${ym}-01`;
    const endDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
    return {
      frequency: 'monthly',
      startDate,
      endDate,
      payDate: addDaysIso(endDate, cfg.grace_days),
      shortLabel: `Mensual (${ym})`,
      label: `Mensual (${startDate} → ${endDate})`
    };
  }

  // Mensual con día de corte personalizado (ej. 25 al 24 del mes siguiente)
  const baseMonthOffset = d >= startDay ? 0 : -1;
  const totalMonths = y * 12 + (m - 1) + baseMonthOffset + offset;
  const sy = Math.floor(totalMonths / 12);
  const sm = (totalMonths % 12) + 1;
  const startDate = `${sy}-${String(sm).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
  const nextMonths = totalMonths + 1;
  const ny = Math.floor(nextMonths / 12);
  const nm = (nextMonths % 12) + 1;
  const nextStartDate = `${ny}-${String(nm).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
  const endDate = addDaysIso(nextStartDate, -1);
  return {
    frequency: 'monthly',
    startDate,
    endDate,
    payDate: addDaysIso(endDate, cfg.grace_days),
    shortLabel: `Mensual (${startDate.slice(5)} → ${endDate.slice(5)})`,
    label: `Mensual día ${startDay} (${startDate} → ${endDate})`
  };
}

export function previewUpcomingCutoffs(rawConfig, refDateKey = getVzlaDateKey(), count = 3) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({ offset: i, ...computeCutoffWindow(rawConfig, refDateKey, i) });
  }
  return list;
}

export function getMerchantAgreement(rawConfig, workspaceId, merchantName = '') {
  const cfg = normalizeBusinessModelConfig(rawConfig);
  const match = cfg.merchant_agreements.find(
    a => (workspaceId && a.workspace_id === workspaceId) ||
      (merchantName && String(a.merchant_name || '').toLowerCase() === String(merchantName).toLowerCase())
  );
  if (match) {
    const modelMeta = COMMERCIAL_MODELS.find(m => m.id === match.model_id) || COMMERCIAL_MODELS[0];
    return {
      isCustom: true,
      modelId: match.model_id,
      modelCode: modelMeta.code,
      modelLabel: modelMeta.shortLabel,
      cutoffFrequency: match.cutoff_frequency || cfg.cutoff_frequency,
      creditLimitUsd: match.credit_limit_usd !== '' && match.credit_limit_usd !== undefined
        ? Number(match.credit_limit_usd)
        : cfg.credit_limit_usd,
      note: match.note || ''
    };
  }
  const defMeta = COMMERCIAL_MODELS.find(m => m.id === cfg.default_commercial_model) || COMMERCIAL_MODELS[0];
  return {
    isCustom: false,
    modelId: defMeta.id,
    modelCode: defMeta.code,
    modelLabel: defMeta.shortLabel,
    cutoffFrequency: cfg.cutoff_frequency,
    creditLimitUsd: cfg.credit_limit_usd,
    note: ''
  };
}

export function getCutoffFrequencyLabel(freqId, intervalDays = null) {
  if (freqId === 'every_n_days' && intervalDays) {
    return `Cada ${intervalDays} días`;
  }
  return CUTOFF_FREQUENCIES.find(f => f.id === freqId)?.shortLabel || 'Semanal';
}

export function formatMerchantCutoffStatement({ agencyName, merchant, cutoffLabel, usdRate }) {
  const fmtBs = (v) => `Bs. ${(Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const lines = [
    `*ESTADO DE CUENTA — ${agencyName || 'Agencia Delivery'}*`,
    `Comercio: *${merchant.merchantName}*${merchant.merchantRif ? ` (${merchant.merchantRif})` : ''}`,
    `Corte: ${cutoffLabel}`,
    `--------------------------------`,
    `Viajes entregados: *${merchant.tripsCount}*`,
    `Flete bruto: $${merchant.grossFreightUsd.toFixed(2)} (${fmtBs(merchant.grossFreightBs)})`,
    `Base imponible: $${merchant.baseUsd.toFixed(2)}`,
    merchant.ivaUsd > 0 ? `IVA: $${merchant.ivaUsd.toFixed(2)}` : null,
    merchant.igtfUsd > 0 ? `IGTF 3%: $${merchant.igtfUsd.toFixed(2)}` : null,
    merchant.islrRetentionUsd > 0 ? `Retención ISLR 3%: -$${merchant.islrRetentionUsd.toFixed(2)}` : null,
    `--------------------------------`,
    `*NETO A PAGAR: $${merchant.netCollectUsd.toFixed(2)} USD*`,
    `Equivalente: *${fmtBs(merchant.netCollectBs)}*${usdRate > 0 ? ` (BCV ${usdRate.toFixed(2)})` : ''}`
  ].filter(Boolean);
  return lines.join('\n');
}

