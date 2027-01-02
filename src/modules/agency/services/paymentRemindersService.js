import { supabase } from '../../../supabaseClient';

export const REMINDER_VARIABLES = [
  { key: '{comercio}', label: 'Nombre comercio' },
  { key: '{agencia}', label: 'Tu agencia' },
  { key: '{viajes}', label: 'Cant. viajes' },
  { key: '{corte}', label: 'Rango del corte' },
  { key: '{fecha_pago}', label: 'Fecha de pago' },
  { key: '{monto_usd}', label: 'Monto USD' },
  { key: '{monto_bs}', label: 'Monto Bs.' },
  { key: '{tasa_bcv}', label: 'Tasa BCV' },
  { key: '{datos_pago}', label: 'Datos bancarios' }
];

export const REMINDER_STAGES = [
  {
    id: 'before_due',
    label: 'Falta 1 día para pagar',
    shortLabel: 'Falta 1 día',
    subject: 'Recordatorio amable: mañana vence tu corte de delivery ({agencia})'
  },
  {
    id: 'due_today',
    label: 'Hoy es día de pago / corte',
    shortLabel: 'Vence hoy',
    subject: 'Hoy vence tu corte de delivery — {comercio} ({agencia})'
  },
  {
    id: 'overdue',
    label: 'Saldo pendiente / vencido',
    shortLabel: 'Vencido',
    subject: 'Aviso cordial de saldo pendiente — {comercio} ({agencia})'
  },
  {
    id: 'payment_received',
    label: 'Confirmación de pago recibido',
    shortLabel: 'Pago recibido',
    subject: 'Gracias por tu pago — {agencia} ({corte})'
  }
];

export const DEFAULT_REMINDER_TEMPLATES = {
  before_due:
    'Hola equipo de *{comercio}* 👋\n' +
    'Te escribimos de *{agencia}* para recordarte amablemente que *mañana ({fecha_pago})* vence el pago del corte de delivery:\n\n' +
    '• Período: {corte}\n' +
    '• Viajes entregados: {viajes}\n' +
    '• Total a pagar: *{monto_usd}* ({monto_bs} a tasa BCV {tasa_bcv})\n\n' +
    'Datos para tu pago:\n{datos_pago}\n\n' +
    '¡Gracias por confiar en nosotros! Si ya pagaste, por favor envíanos el comprobante.',
  due_today:
    'Hola *{comercio}* 👋\n' +
    'Hoy (*{fecha_pago}*) es día de liquidación del corte de delivery con *{agencia}*:\n\n' +
    '• Período: {corte}\n' +
    '• Viajes entregados: {viajes}\n' +
    '• Monto total: *{monto_usd}* ({monto_bs} · BCV {tasa_bcv})\n\n' +
    'Puedes realizar tu pago en:\n{datos_pago}\n\n' +
    'Al realizar el pago, compártenos el comprobante para mantener tus envíos activos. ¡Gracias!',
  overdue:
    'Hola equipo de *{comercio}*.\n' +
    'Esperamos estén muy bien. Notamos que aún tenemos pendiente el pago del corte de delivery con *{agencia}*:\n\n' +
    '• Período: {corte} (venció el {fecha_pago})\n' +
    '• Viajes entregados: {viajes}\n' +
    '• Saldo pendiente: *{monto_usd}* ({monto_bs} · BCV {tasa_bcv})\n\n' +
    'Datos de pago:\n{datos_pago}\n\n' +
    'Quedamos atentos a su comprobante o si necesitan coordinar un acuerdo. ¡Gracias!',
  payment_received:
    '¡Hola *{comercio}*! ✅\n' +
    'Confirmamos la recepción de tu pago correspondiente al corte *{corte}* ({viajes} viajes · *{monto_usd}*).\n\n' +
    'Tu cuenta con *{agencia}* está completamente al día. ¡Seguimos atentos para tus próximos envíos!'
};

export const DEFAULT_PAYMENT_REMINDERS_CONFIG = {
  auto_email_enabled: false,
  auto_telegram_enabled: false,
  auto_whatsapp_cloud_enabled: false, // Solo activo si la agencia conecta Meta Cloud API oficial
  days_before: 1,
  send_on_due_day: true,
  send_overdue_reminder: true,
  overdue_after_days: 1,
  send_time_vzla: '09:00',
  payment_info: {
    pago_movil_bank: '',
    pago_movil_phone: '',
    pago_movil_id: '',
    transfer_bank: '',
    transfer_account: '',
    transfer_holder: '',
    zelle: '',
    binance_usdt: '',
    cash_note: ''
  },
  templates: { ...DEFAULT_REMINDER_TEMPLATES },
  merchant_contacts: {}, // { [workspaceId]: { whatsapp, email, telegram_chat_id, opt_in: true, paused: false, note } }
  paid_cutoffs: {}, // { [`${workspaceId}__${startDate}_${endDate}`]: { paid_at, amount_usd } }
  incoming_payments: [], // pagos reportados desde el panel del comerciante hacia esta agencia
  reminder_log: [], // últimas 250 notificaciones enviadas (anti-duplicado)
  updated_at: null
};

export function normalizePaymentRemindersConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    ...DEFAULT_PAYMENT_REMINDERS_CONFIG,
    ...src,
    days_before: Math.min(7, Math.max(1, Math.round(Number(src.days_before ?? 1)))),
    overdue_after_days: Math.min(15, Math.max(1, Math.round(Number(src.overdue_after_days ?? 1)))),
    payment_info: {
      ...DEFAULT_PAYMENT_REMINDERS_CONFIG.payment_info,
      ...(src.payment_info && typeof src.payment_info === 'object' ? src.payment_info : {})
    },
    templates: {
      ...DEFAULT_REMINDER_TEMPLATES,
      ...(src.templates && typeof src.templates === 'object' ? src.templates : {})
    },
    merchant_contacts: src.merchant_contacts && typeof src.merchant_contacts === 'object' ? src.merchant_contacts : {},
    paid_cutoffs: src.paid_cutoffs && typeof src.paid_cutoffs === 'object' ? src.paid_cutoffs : {},
    incoming_payments: Array.isArray(src.incoming_payments) ? src.incoming_payments.slice(0, 200) : [],
    reminder_log: Array.isArray(src.reminder_log) ? src.reminder_log.slice(0, 250) : []
  };
}

/**
 * Normaliza teléfonos venezolanos o internacionales a dígitos sin "+" para wa.me / WhatsApp Cloud API.
 * Ej: "0414-1234567" -> "584141234567", "+58 424 123 4567" -> "584241234567".
 */
export function normalizePhoneForWhatsApp(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('58') && digits.length >= 12) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `58${digits.slice(1)}`;
  if (/^(412|414|416|424|426|422)\d{7}$/.test(digits)) return `58${digits}`;
  return digits;
}

export function buildWhatsAppReminderUrl(rawPhone, messageText) {
  const phone = normalizePhoneForWhatsApp(rawPhone);
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(String(messageText || ''))}`;
}

export function formatPaymentDetailsText(paymentInfo = {}) {
  const p = paymentInfo || {};
  const lines = [];
  if (p.pago_movil_bank || p.pago_movil_phone || p.pago_movil_id) {
    lines.push(
      `• Pago Móvil: ${[p.pago_movil_bank, p.pago_movil_phone, p.pago_movil_id].filter(Boolean).join(' · ')}`
    );
  }
  if (p.transfer_bank || p.transfer_account) {
    lines.push(
      `• Transferencia: ${[p.transfer_bank, p.transfer_account, p.transfer_holder].filter(Boolean).join(' · ')}`
    );
  }
  if (p.zelle) lines.push(`• Zelle: ${p.zelle}`);
  if (p.binance_usdt) lines.push(`• Binance / USDT: ${p.binance_usdt}`);
  if (p.cash_note) lines.push(`• Efectivo: ${p.cash_note}`);
  return lines.length > 0 ? lines.join('\n') : '• Solicítanos nuestros datos de pago al responder este mensaje.';
}

export function renderReminderTemplate(templateText, vars = {}) {
  const map = {
    '{comercio}': String(vars.comercio ?? 'Comercio'),
    '{agencia}': String(vars.agencia ?? 'Agencia de Delivery'),
    '{viajes}': String(vars.viajes ?? 0),
    '{corte}': String(vars.corte ?? ''),
    '{fecha_pago}': String(vars.fecha_pago ?? ''),
    '{monto_usd}': String(vars.monto_usd ?? '$0.00'),
    '{monto_bs}': String(vars.monto_bs ?? 'Bs. 0,00'),
    '{tasa_bcv}': String(vars.tasa_bcv ?? '—'),
    '{datos_pago}': String(vars.datos_pago ?? '')
  };
  return String(templateText || '').replace(/\{[a-z_]+\}/g, (token) => (token in map ? map[token] : token));
}

export function computeReminderStage(payDateIso, todayKey, daysBefore = 1, isPaid = false) {
  if (isPaid) return { stage: 'paid', daysUntilDue: null, label: 'Pagado' };
  if (!payDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(payDateIso)) {
    return { stage: 'upcoming', daysUntilDue: null, label: 'Sin fecha' };
  }
  const diffDays = Math.round(
    (new Date(`${payDateIso}T12:00:00Z`) - new Date(`${todayKey}T12:00:00Z`)) / 86400000
  );
  if (diffDays < 0) {
    return { stage: 'overdue', daysUntilDue: diffDays, label: `Vencido hace ${Math.abs(diffDays)} d` };
  }
  if (diffDays === 0) {
    return { stage: 'due_today', daysUntilDue: 0, label: 'Vence hoy' };
  }
  if (diffDays <= Math.max(1, Number(daysBefore) || 1)) {
    return {
      stage: 'before_due',
      daysUntilDue: diffDays,
      label: diffDays === 1 ? 'Falta 1 día' : `Faltan ${diffDays} días`
    };
  }
  return { stage: 'upcoming', daysUntilDue: diffDays, label: `En ${diffDays} días` };
}

export function makeCutoffPaidKey(workspaceId, startDate, endDate) {
  return `${workspaceId || 'unknown'}__${startDate || ''}_${endDate || ''}`;
}

export function hasReminderBeenSent(log = [], merchantId, cutoffKey, stage, channel) {
  return (Array.isArray(log) ? log : []).some(
    entry =>
      entry &&
      entry.merchant_id === merchantId &&
      entry.cutoff_key === cutoffKey &&
      entry.stage === stage &&
      entry.channel === channel
  );
}

export function appendReminderLog(log = [], newEntry) {
  const arr = Array.isArray(log) ? log : [];
  return [{ ...newEntry, sent_at: new Date().toISOString() }, ...arr].slice(0, 250);
}

export async function sendMerchantReminderViaEdge(payload) {
  const { data, error } = await supabase.functions.invoke('send-payment-reminders', {
    body: payload
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'No se pudo enviar el recordatorio.');
  }
  return data;
}

/**
 * Registra un pago reportado por el comerciante directamente en la bandeja de su agencia afiliada.
 * Lee el estado fresco de working_hours para no sobrescribir otros ajustes concurrentes.
 */
export async function submitMerchantAgencyPayment({
  agencyId,
  workspaceId,
  merchantName,
  cutoffKey,
  cutoffLabel,
  method,
  bankOrigin,
  reference,
  amountUsd,
  amountBs,
  paymentDate,
  note = ''
}) {
  if (!agencyId) throw new Error('Tu comercio aún no tiene una agencia de delivery afiliada.');
  const { data: ag, error: readErr } = await supabase
    .from('delivery_agencies')
    .select('id, working_hours')
    .eq('id', agencyId)
    .single();
  if (readErr || !ag) throw readErr || new Error('Agencia no encontrada.');

  const prevWH = ag.working_hours && typeof ag.working_hours === 'object' ? ag.working_hours : {};
  const prevPR = normalizePaymentRemindersConfig(prevWH.payment_reminders);
  const newEntry = {
    id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workspace_id: workspaceId,
    merchant_name: merchantName || 'Comercio',
    cutoff_key: cutoffKey || '',
    cutoff_label: cutoffLabel || '',
    method: method || 'Pago Móvil',
    bank_origin: bankOrigin || '',
    reference: String(reference || '').trim(),
    amount_usd: Number(amountUsd) || 0,
    amount_bs: Number(amountBs) || 0,
    payment_date: paymentDate || new Date().toISOString().slice(0, 10),
    note: String(note || '').trim(),
    status: 'pending', // 'pending' | 'approved' | 'rejected'
    reject_reason: '',
    created_at: new Date().toISOString()
  };

  const nextPR = {
    ...prevPR,
    incoming_payments: [newEntry, ...prevPR.incoming_payments].slice(0, 200),
    updated_at: new Date().toISOString()
  };

  const { error: updErr } = await supabase
    .from('delivery_agencies')
    .update({ working_hours: { ...prevWH, payment_reminders: nextPR } })
    .eq('id', agencyId);
  if (updErr) throw updErr;
  return newEntry;
}

