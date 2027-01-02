import {
  fetchAgencyDrivers,
  fetchAgencyReportOrders,
  fetchDriverInboxMessages,
  getAgencyRatesConfig,
  exportReportToCsv
} from './agencyService';
import {
  normalizeBusinessModelConfig,
  FISCAL_MODELS,
  COMMERCIAL_MODELS,
  getCutoffFrequencyLabel,
  PAYMENT_METHODS_OPTIONS
} from './agencyBusinessModels';
import {
  normalizeTaxConfig,
  computeMonthlyFinanceMetrics,
  buildTripLedgerEntries,
  buildMerchantBillingSummary,
  buildDoubleEntrySummary,
  getCategoryMeta
} from './agencyFinanceMath';

const escHtml = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtVe = (v) => (Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildVenezuelaLegalChecklist({ agency, taxConfig, businessModel, drivers = [] }) {
  const driversWithMoto = drivers.filter(d => d.moto || d.vehicle).length;
  const driversWithPlate = drivers.filter(d => d.placa || d.plate).length;
  const wh = agency?.working_hours || {};
  const hasCoverage = (Array.isArray(wh.public_coverage) && wh.public_coverage.length > 0) ||
    (Array.isArray(agency?.coverage_polygons) && agency.coverage_polygons.length > 0);
  const hasPaymentInfo = Boolean(
    wh.payment_reminders?.payment_info?.pago_movil_phone ||
    wh.payment_reminders?.payment_info?.transfer_account ||
    wh.payment_reminders?.payment_info?.zelle
  );

  return [
    {
      id: 'rif',
      law: 'SENIAT / Registro Fiscal',
      title: 'Razón Social, RIF y Domicilio Fiscal',
      status: taxConfig.rif && taxConfig.legal_name ? 'ok' : 'pending',
      detail: taxConfig.rif ? `${taxConfig.legal_name || agency?.name} · RIF ${taxConfig.rif}` : 'Configura RIF y razón social en Fórmula → Impuestos & SENIAT → Perfil Fiscal.'
    },
    {
      id: 'iva',
      law: 'Ley del IVA · Regl. Art. 19',
      title: 'Provisión IVA (delivery/carga NO exento)',
      status: taxConfig.auto_iva_enabled ? 'ok' : (taxConfig.taxpayer_type === 'no_inscrito' ? 'na' : 'pending'),
      detail: taxConfig.auto_iva_enabled
        ? `Activa al ${taxConfig.iva_rate}% (${taxConfig.billing_model === 'gross_freight' ? 'Modelo B flete 100%' : 'Modelo A comisión'}).`
        : 'Apagada actualmente. Actívala cuando la agencia emita facturación fiscal.'
    },
    {
      id: 'islr',
      law: 'Ley ISLR · Decreto 1.808',
      title: 'Control de Retención ISLR (3% fletes)',
      status: taxConfig.apply_islr_retention ? 'ok' : 'info',
      detail: taxConfig.apply_islr_retention
        ? `Aplicando anticipo acreditable del ${taxConfig.islr_retention_pct}% por viaje.`
        : 'Opcional: activa si tus comercios aliados son agentes de retención.'
    },
    {
      id: 'igtf',
      law: 'Ley de IGTF (3% Divisas)',
      title: 'Percepción IGTF en pagos en divisas',
      status: taxConfig.auto_igtf_enabled ? 'ok' : 'info',
      detail: taxConfig.auto_igtf_enabled
        ? 'Activo automáticamente para pedidos en CASH_USD, Zelle o divisas.'
        : 'Solo obligatorio si el SENIAT te califica como Sujeto Pasivo Especial.'
    },
    {
      id: 'locaptem',
      law: 'LOCAPTEM · ISAE Municipal',
      title: 'Patente / Impuesto Municipal (Alcaldía)',
      status: taxConfig.auto_municipal_enabled ? 'ok' : 'pending',
      detail: taxConfig.auto_municipal_enabled
        ? `Provisión mensual del ${taxConfig.municipal_pct}% sobre base imponible.`
        : 'Define el % de tu ordenanza municipal (ej. Municipio Sucre – Cagua).'
    },
    {
      id: 'snat_invoicing',
      law: 'Providencia SNAT/2026/00093',
      title: 'Facturación fiscal / Imprenta digital',
      status: 'info',
      detail: 'El Folio de AxonMarket es libro auxiliar contable. Emite facturas finales por máquina fiscal o imprenta digital autorizada.'
    },
    {
      id: 'ipostel',
      law: 'IPOSTEL · Prov. C.J./012/2023',
      title: 'Habilitación Postal para Encomiendas/Delivery',
      status: 'info',
      detail: 'Verifica registro vigente ante IPOSTEL como operador postal privado/delivery.'
    },
    {
      id: 'intt',
      law: 'INTT · Ley Transporte Art. 133',
      title: 'Registro INTT, RCV y Datos de Flota',
      status: drivers.length > 0 && driversWithPlate === drivers.length ? 'ok' : 'pending',
      detail: `${driversWithMoto}/${drivers.length} con vehículo registrado · ${driversWithPlate}/${drivers.length} con placa.`
    },
    {
      id: 'contracts',
      law: 'Código de Comercio / Mandato',
      title: 'Modelo de Negocio y Condiciones Comerciales',
      status: businessModel.updated_at || hasPaymentInfo ? 'ok' : 'pending',
      detail: `${FISCAL_MODELS.find(f => f.id === businessModel.fiscal_model)?.shortLabel || 'Modelo A'} · Corte ${getCutoffFrequencyLabel(businessModel.cutoff_frequency, businessModel.cutoff_interval_days)}.`
    },
    {
      id: 'coverage_privacy',
      law: 'Transparencia & Privacidad de Datos',
      title: 'Cobertura publicada y privacidad operativa',
      status: hasCoverage ? 'ok' : 'pending',
      detail: hasCoverage
        ? 'Zonas trazadas y datos privados de flota/impuestos aislados de los comercios.'
        : 'Traza al menos 1 zona pública en Alcance & Mapa para filtrar el carrito.'
    }
  ];
}

export async function collectAgencyLegalBundle(agency, selectedMonth) {
  if (!agency?.id) throw new Error('Agencia no disponible.');
  const [y, m] = selectedMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startIso = new Date(`${selectedMonth}-01T00:00:00-04:00`).toISOString();
  const endIso = new Date(`${selectedMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();

  const [drivers, rep, inboxRes] = await Promise.all([
    fetchAgencyDrivers(agency.id),
    fetchAgencyReportOrders(agency.id, startIso, endIso),
    fetchDriverInboxMessages(agency.id, agency.working_hours).catch(() => ({ items: [] }))
  ]);

  const wh = agency.working_hours || {};
  const rates = getAgencyRatesConfig(agency);
  const usdRate = rates.bcv_usd || 0;
  const eurRate = rates.bcv_eur || 0;
  const businessModel = normalizeBusinessModelConfig(wh.business_model);
  const rawTax = normalizeTaxConfig(wh.finance?.tax_config);
  const taxConfig = wh.business_model?.fiscal_model
    ? { ...rawTax, billing_model: wh.business_model.fiscal_model }
    : rawTax;

  const agencyPct = 100 - businessModel.driver_pct;
  const fallbackFee = Number(agency.moto_base_fee || agency.base_fee || 2.0);
  const deliveredOrders = (rep.orders || []).filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');

  const allExpenses = Array.isArray(wh.finance?.expenses) ? wh.finance.expenses : [];
  const monthExpenses = allExpenses.filter(x => String(x.date || '').startsWith(selectedMonth));
  const allCampaigns = Array.isArray(wh.finance?.campaigns) ? wh.finance.campaigns : [];
  const monthCampaigns = allCampaigns.filter(c =>
    String(c.start_date || '').startsWith(selectedMonth) || String(c.end_date || '').startsWith(selectedMonth)
  );

  const tripLedger = buildTripLedgerEntries({
    deliveredOrders,
    wsMap: rep.wsMap || {},
    wsRifMap: rep.wsRifMap || {},
    fallbackFee,
    agencyPct,
    usdRate,
    taxConfig,
    selectedMonth
  });
  const merchantSummary = buildMerchantBillingSummary(tripLedger.entries);
  const financeTotals = computeMonthlyFinanceMetrics({
    deliveredOrders,
    monthExpenses,
    monthCampaigns,
    fallbackFee,
    agencyPct,
    simAvgFee: fallbackFee,
    simDriverPct: businessModel.driver_pct,
    taxConfig,
    tripTotals: tripLedger.totals,
    selectedMonth
  });
  const doubleEntry = buildDoubleEntrySummary({
    tripTotals: tripLedger.totals,
    monthExpenses,
    monthCampaigns,
    usdRate,
    billingModel: taxConfig.billing_model
  });
  const tickets = Array.isArray(inboxRes?.items) ? inboxRes.items : [];
  const legalChecklist = buildVenezuelaLegalChecklist({ agency, taxConfig, businessModel, drivers });

  return {
    generated_at: new Date().toISOString(),
    period: selectedMonth,
    agency: {
      id: agency.id,
      name: agency.name,
      code: agency.code,
      city: agency.city,
      contact_name: agency.contact_name,
      contact_phone: agency.contact_phone,
      moto_base_fee: agency.moto_base_fee,
      car_base_fee: agency.car_base_fee,
      coverage_zones: agency.coverage_zones,
      public_coverage: wh.public_coverage || [],
      bases: wh.bases || []
    },
    rates: { bcv_usd: usdRate, bcv_eur: eurRate, billing_currency: rates.billing_currency },
    businessModel,
    taxConfig,
    legalChecklist,
    counts: {
      drivers: drivers.length,
      orders: rep.orders.length,
      delivered: deliveredOrders.length,
      expenses: monthExpenses.length,
      campaigns: monthCampaigns.length,
      tickets: tickets.length,
      coverageAreas: (wh.public_coverage || []).length
    },
    drivers,
    orders: rep.orders,
    monthExpenses,
    monthCampaigns,
    tickets,
    tripLedger,
    merchantSummary,
    financeTotals,
    doubleEntry
  };
}

export function downloadAgencyFullBackupJson(bundle) {
  const safeCode = String(bundle.agency.code || bundle.agency.name || 'agencia').replace(/[^a-zA-Z0-9_-]/g, '_');
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `expediente_respaldo_${safeCode}_${bundle.period}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadBatchCsvExports(bundle) {
  const code = String(bundle.agency.code || 'agencia').replace(/[^a-zA-Z0-9_-]/g, '_');
  const p = bundle.period;
  const files = [];

  if (bundle.tripLedger.entries.length > 0) {
    exportReportToCsv(
      bundle.tripLedger.entries.map(e => ({
        Op: e.opNumber, Fecha: e.date, Hora: e.time, Pedido: e.orderShortId,
        Comercio: e.merchantName, RIF: e.merchantRif, Chofer: e.driverName,
        Pago: e.paymentLabel, BCV: e.rateUsed, Flete_USD: e.grossFreightUsd, Flete_Bs: e.grossFreightBs,
        Base_USD: e.baseUsd, IVA_USD: e.ivaUsd, IGTF_USD: e.igtfUsd, Ret_ISLR_USD: e.islrRetentionUsd,
        ISAE_USD: e.municipalUsd, Neto_Cobrar_USD: e.netCollectUsd, Neto_Cobrar_Bs: e.netCollectBs
      })),
      `${code}_viajes_folio_${p}.csv`
    );
    files.push('Viajes');
  }

  if (bundle.merchantSummary.length > 0) {
    exportReportToCsv(
      bundle.merchantSummary.map(m => ({
        Comercio: m.merchantName, RIF: m.merchantRif, Viajes: m.tripsCount,
        Flete_Bruto_USD: m.grossFreightUsd, Base_USD: m.baseUsd, IVA_USD: m.ivaUsd,
        IGTF_USD: m.igtfUsd, Ret_ISLR_USD: m.islrRetentionUsd,
        Neto_Cobrar_USD: m.netCollectUsd, Neto_Cobrar_Bs: m.netCollectBs
      })),
      `${code}_facturacion_comercios_${p}.csv`
    );
    files.push('Comercios');
  }

  if (bundle.monthExpenses.length > 0) {
    exportReportToCsv(
      bundle.monthExpenses.map(x => ({
        Fecha: x.date, Categoria: getCategoryMeta(x.category).label, Detalle: x.description,
        USD: x.amount_usd, Bs: x.amount_bs, Factura: x.fiscal_invoice?.invoice_number || '',
        RIF: x.fiscal_invoice?.rif || '', IVA_USD: x.fiscal_invoice?.iva_usd ?? 0, Estado: x.status
      })),
      `${code}_gastos_seniat_${p}.csv`
    );
    files.push('Gastos/SENIAT');
  }

  if (bundle.drivers.length > 0) {
    exportReportToCsv(
      bundle.drivers.map(d => ({
        ID: d.id, Nombre: d.name, Codigo: d.driver_code || '', Telefono: d.phone || '',
        Vehiculo: d.moto || '', Placa: d.placa || '', Estado: d.status || ''
      })),
      `${code}_flota_${p}.csv`
    );
    files.push('Flota');
  }

  if (bundle.tickets.length > 0) {
    exportReportToCsv(
      bundle.tickets.map(t => ({
        Ticket: t.ticket_code || '', Fecha: t.created_at || '', Chofer: t.driver_name || '',
        Categoria: t.category || '', Estado: t.status || '', Resumen: t.resolution_summary || ''
      })),
      `${code}_auditoria_tickets_${p}.csv`
    );
    files.push('Tickets');
  }

  return files;
}

export function printAgencyLegalDossierPdf(bundle) {
  const win = window.open('', '_blank');
  if (!win) throw new Error('Permite ventanas emergentes para imprimir el Expediente Legal PDF.');

  const entity = bundle.taxConfig.legal_name || bundle.agency.name;
  const rif = bundle.taxConfig.rif || 'SIN RIF CONFIGURADO';
  const addr = bundle.taxConfig.fiscal_address || bundle.agency.city || 'Venezuela';
  const folio = String(bundle.taxConfig.folio_start_number || 1).padStart(3, '0');
  const enabledModels = bundle.businessModel.enabled_commercial_models
    .map(id => COMMERCIAL_MODELS.find(m => m.id === id))
    .filter(Boolean)
    .map(m => `${m.code}: ${m.name}`)
    .join(' · ');
  const payments = bundle.businessModel.accepted_payments
    .map(id => PAYMENT_METHODS_OPTIONS.find(p => p.id === id)?.label)
    .filter(Boolean)
    .join(', ');

  const checklistRows = bundle.legalChecklist.map(item => `
    <tr>
      <td><b>${escHtml(item.law)}</b></td>
      <td>${escHtml(item.title)}</td>
      <td style="text-align:center;font-weight:900;color:${item.status === 'ok' ? '#047857' : item.status === 'pending' ? '#b45309' : '#475569'};">
        ${item.status === 'ok' ? 'CUMPLE' : item.status === 'pending' ? 'PENDIENTE' : item.status === 'na' ? 'NO APLICA' : 'INFORMATIVO'}
      </td>
      <td>${escHtml(item.detail)}</td>
    </tr>
  `).join('');

  const t = bundle.tripLedger.totals;
  const de = bundle.doubleEntry;

  win.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Expediente Legal &amp; Fiscal — ${escHtml(entity)} (${bundle.period})</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; font-size: 9px; margin: 0; padding: 8px; }
    .hdr { border: 2px solid #0f766e; border-radius: 8px; padding: 10px 14px; display: flex; justify-content: space-between; margin-bottom: 12px; }
    h2 { font-size: 10px; text-transform: uppercase; color: #0f766e; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin: 12px 0 5px; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; }
    th { background: #f1f5f9; font-size: 8px; text-transform: uppercase; }
    .sigs { display: flex; justify-content: space-between; gap: 28px; margin-top: 30px; page-break-inside: avoid; }
    .sig { flex: 1; text-align: center; border-top: 1px solid #334155; padding-top: 5px; font-size: 8.5px; }
    .grid { display: flex; gap: 10px; margin-bottom: 8px; }
    .box { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; background: #f8fafc; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div style="font-size:15px;font-weight:900;text-transform:uppercase;">${escHtml(entity)}</div>
      <div><b>RIF:</b> ${escHtml(rif)} · <b>Domicilio Fiscal:</b> ${escHtml(addr)} · <b>Código:</b> ${escHtml(bundle.agency.code || '—')}</div>
      <div style="margin-top:2px;"><b>Tasa BCV:</b> Bs. ${fmtVe(bundle.rates.bcv_usd)} · <b>EUR:</b> Bs. ${fmtVe(bundle.rates.bcv_eur)} · <b>Emitido:</b> ${new Date(bundle.generated_at).toLocaleString('es-VE')}</div>
    </div>
    <div style="text-align:right;border:2px solid #0f766e;background:#f0fdfa;padding:6px 12px;border-radius:6px;color:#0f766e;">
      <div style="font-size:8px;font-weight:800;">EXPEDIENTE LEGAL Y FISCAL</div>
      <div style="font-size:14px;font-weight:900;font-family:monospace;">FOLIO N° ${folio}</div>
      <div>Período: <b>${bundle.period}</b></div>
    </div>
  </div>

  <h2>I. Resumen Operativo y Financiero del Período</h2>
  <div class="grid">
    <div class="box"><b>Flota registrada:</b> ${bundle.counts.drivers} motorizado(s)</div>
    <div class="box"><b>Viajes entregados:</b> ${t.tripsCount} (FX: ${t.fxTripsCount})</div>
    <div class="box"><b>Flete bruto:</b> $${t.grossFreightUsd.toFixed(2)} (Bs. ${fmtVe(t.grossFreightBs)})</div>
    <div class="box"><b>IVA Débito / Crédito:</b> $${bundle.financeTotals.ivaDebitUsd.toFixed(2)} / $${bundle.financeTotals.ivaCreditUsd.toFixed(2)}</div>
    <div class="box"><b>Partida Doble:</b> ${de.isBalanced ? 'CUADRADO' : 'REVISAR'} (Dif. Bs. ${fmtVe(de.diffBs)})</div>
  </div>

  <h2>II. Marco Legal, Modelos de Negocio y Condiciones Comerciales</h2>
  <div class="box" style="margin-bottom:6px;">
    <p style="margin:2px 0;"><b>Modelo Fiscal:</b> ${escHtml(FISCAL_MODELS.find(f => f.id === bundle.businessModel.fiscal_model)?.name || 'Modelo A')}</p>
    <p style="margin:2px 0;"><b>Modalidades activas:</b> ${escHtml(enabledModels)}</p>
    <p style="margin:2px 0;"><b>Ciclo de corte:</b> ${escHtml(getCutoffFrequencyLabel(bundle.businessModel.cutoff_frequency, bundle.businessModel.cutoff_interval_days))} · <b>Formas de pago:</b> ${escHtml(payments)}</p>
    <p style="margin:2px 0;"><b>Política de privacidad y responsabilidad:</b> Los datos de clientes, direcciones GPS y datos internos de la flota se utilizan exclusivamente para ejecutar el despacho contratado. AxonMarket provee la plataforma tecnológica y los libros auxiliares; la agencia es responsable de sus obligaciones tributarias, laborales/contractuales, IPOSTEL e INTT.</p>
  </div>

  <h2>III. Checklist de Cumplimiento Legal y Fiscal (Venezuela)</h2>
  <table>
    <thead><tr><th>Normativa / Ente</th><th>Requisito</th><th>Estado</th><th>Detalle</th></tr></thead>
    <tbody>${checklistRows}</tbody>
  </table>

  <div class="sigs">
    <div class="sig"><b>Representante Legal / Agencia</b><br/>${escHtml(entity)}</div>
    <div class="sig"><b>Contador Público Colegiado</b><br/>${escHtml(bundle.taxConfig.accountant_cpc || 'CPC N° __________________')}</div>
    <div class="sig"><b>Sello / Archivo Oficial</b><br/>Folio N° ${folio} · ${bundle.period}</div>
  </div>

  <p style="font-size:7.5px;color:#475569;text-align:center;margin-top:12px;">
    Expediente auxiliar generado por AxonMarket. No sustituye factura fiscal, máquina fiscal ni imprenta digital autorizada por el SENIAT (Providencia SNAT/2026/00093).
  </p>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

