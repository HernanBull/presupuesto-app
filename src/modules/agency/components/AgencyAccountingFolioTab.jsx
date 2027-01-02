import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen, Printer, Download, Store, Scale, Receipt, Search,
  CheckCircle2, AlertTriangle, Radio, FileCheck2, Landmark, Copy, Calendar,
  ChevronLeft, ChevronRight, Settings, ShieldCheck
} from 'lucide-react';
import AgencyLegalExportModal from './AgencyLegalExportModal';
import toast from 'react-hot-toast';
import { exportReportToCsv } from '../services/agencyService';
import { getCategoryMeta, TAXPAYER_TYPES, fmtUsd, fmtBs } from '../services/agencyFinanceMath';
import {
  getMerchantAgreement,
  getCutoffFrequencyLabel,
  formatMerchantCutoffStatement
} from '../services/agencyBusinessModels';

const escHtml = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtNumVe = (v) => (Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AgencyAccountingFolioTab({
  agency,
  taxConfig,
  businessModelConfig,
  periodMode = 'month',
  onChangePeriodMode,
  cutoffWindow,
  cutoffOffset = 0,
  onChangeCutoffOffset,
  customRange,
  onChangeCustomRange,
  activePeriodWindow,
  selectedMonth,
  usdRate,
  eurRate,
  activeAgencyPct,
  isSimulatingSplit,
  tripLedger,
  merchantSummary,
  doubleEntry,
  financeTotals,
  realtimeLive,
  isDark
}) {
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const thCls = `px-2.5 py-2 text-[10px] font-black uppercase tracking-wider border-b whitespace-nowrap ${
    isDark ? 'bg-[#1C2128] border-[#30363D] text-[#9DA7B3]' : 'bg-[#F3F4F6] border-[#D0D7DE] text-[#59636E]'
  }`;
  const tdCls = `px-2.5 py-2 text-[11px] border-b whitespace-nowrap ${isDark ? 'border-[#262C36]' : 'border-[#E5E9F0]'}`;

  const [subTab, setSubTab] = useState('trips'); // 'trips' | 'purchases' | 'merchants' | 'journal'
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [payFilter, setPayFilter] = useState('all'); // 'all' | 'fx' | 'local'
  const [search, setSearch] = useState('');
  const [legalModalOpen, setLegalModalOpen] = useState(false);

  const folioNumberStr = String(taxConfig.folio_start_number || 1).padStart(3, '0');
  const displayPeriodLabel = activePeriodWindow?.label || `Mes ${selectedMonth}`;
  const displayPeriodShort = activePeriodWindow?.shortLabel || selectedMonth;
  const exportFileSuffix = periodMode === 'month'
    ? selectedMonth
    : `${activePeriodWindow?.startDate || selectedMonth}_al_${activePeriodWindow?.endDate || selectedMonth}`;
  const entityName = taxConfig.legal_name?.trim() || agency?.name || 'Agencia de Delivery';
  const entityRif = taxConfig.rif?.trim() || 'SIN RIF CONFIGURADO';
  const entityAddr = taxConfig.fiscal_address?.trim() || agency?.city || 'Venezuela';
  const modelLabel = taxConfig.billing_model === 'gross_freight'
    ? 'Modelo B — Flete Bruto (100%)'
    : `Modelo A — Comisión Agencia (${activeAgencyPct}%)`;
  const taxpayerLabel = TAXPAYER_TYPES.find(t => t.id === taxConfig.taxpayer_type)?.label || 'Contribuyente Ordinario';

  const merchantOptions = useMemo(() => {
    const names = Array.from(new Set(tripLedger.entries.map(e => e.merchantName))).sort();
    return names;
  }, [tripLedger.entries]);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tripLedger.entries.filter(e => {
      if (merchantFilter !== 'all' && e.merchantName !== merchantFilter) return false;
      if (payFilter === 'fx' && !e.isForeignCurrency) return false;
      if (payFilter === 'local' && e.isForeignCurrency) return false;
      if (q) {
        const hay = `${e.refCode} ${e.orderShortId} ${e.merchantName} ${e.merchantRif} ${e.driverName} ${e.paymentLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tripLedger.entries, merchantFilter, payFilter, search]);

  const handleExportAccountingCsv = () => {
    if (subTab === 'purchases') {
      const rows = financeTotals.creditInvoiceRows.map((x, idx) => {
        const fi = x.fiscal_invoice || {};
        return {
          Folio: folioNumberStr,
          Oper: idx + 1,
          Fecha: x.date,
          Periodo: fi.fiscal_period || selectedMonth,
          RIF_Proveedor: fi.rif || '',
          Categoria: getCategoryMeta(x.category).label,
          Detalle: x.description,
          Nro_Factura: fi.invoice_number || '',
          Nro_Control: fi.control_number || '',
          Base_USD: fi.base_usd ?? x.amount_usd,
          Base_Bs: fi.base_bs ?? x.amount_bs,
          Alicuota_IVA_Pct: fi.iva_rate ?? 0,
          IVA_Credito_USD: fi.iva_usd ?? 0,
          IVA_Credito_Bs: fi.iva_bs ?? 0,
          Total_USD: x.amount_usd,
          Total_Bs: x.amount_bs,
          Tasa_BCV: x.rate_used || usdRate || 0
        };
      });
      if (!exportReportToCsv(rows, `folio_compras_iva_${exportFileSuffix}.csv`)) {
        toast.error('No hay compras con factura fiscal en este mes.');
      } else toast.success('Folio de Compras (IVA Crédito) exportado para Excel / Saint / Galac.');
      return;
    }

    if (subTab === 'merchants') {
      const rows = merchantSummary.map((m, idx) => ({
        Folio: folioNumberStr,
        Item: idx + 1,
        Periodo: selectedMonth,
        Comercio_Aliado: m.merchantName,
        RIF: m.merchantRif || '',
        Viajes_Entregados: m.tripsCount,
        Flete_Bruto_USD: m.grossFreightUsd,
        Flete_Bruto_Bs: m.grossFreightBs,
        Comision_Agencia_USD: m.agencyShareUsd,
        Base_Imponible_USD: m.baseUsd,
        Base_Imponible_Bs: m.baseBs,
        IVA_USD: m.ivaUsd,
        IVA_Bs: m.ivaBs,
        IGTF_USD: m.igtfUsd,
        Ret_ISLR_3_USD: m.islrRetentionUsd,
        Total_Facturar_USD: m.totalToInvoiceUsd,
        Total_Facturar_Bs: m.totalToInvoiceBs,
        Neto_Cobrar_Comercio_USD: m.netCollectUsd,
        Neto_Cobrar_Comercio_Bs: m.netCollectBs
      }));
      if (!exportReportToCsv(rows, `facturacion_comercios_${exportFileSuffix}.csv`)) {
        toast.error('No hay viajes de comercios aliados en este mes.');
      } else toast.success('Resumen por Comercio Aliado exportado.');
      return;
    }

    if (subTab === 'journal') {
      const rows = doubleEntry.lines.map((l, idx) => ({
        Folio: folioNumberStr,
        Linea: idx + 1,
        Periodo: selectedMonth,
        Codigo_Cuenta: l.code,
        Cuenta_Contable: l.account,
        DEBE_USD: l.side === 'DEBE' ? l.usd : 0,
        HABER_USD: l.side === 'HABER' ? l.usd : 0,
        DEBE_Bs: l.side === 'DEBE' ? l.bs : 0,
        HABER_Bs: l.side === 'HABER' ? l.bs : 0
      }));
      rows.push({
        Folio: folioNumberStr,
        Linea: 'TOTAL',
        Periodo: selectedMonth,
        Codigo_Cuenta: '',
        Cuenta_Contable: doubleEntry.isBalanced ? 'SUMAS IGUALES (CUADRADO)' : 'TOTALES (REVISAR DIFERENCIA)',
        DEBE_USD: doubleEntry.totalDebeUsd,
        HABER_USD: doubleEntry.totalHaberUsd,
        DEBE_Bs: doubleEntry.totalDebeBs,
        HABER_Bs: doubleEntry.totalHaberBs
      });
      exportReportToCsv(rows, `asiento_diario_folio_${exportFileSuffix}.csv`);
      toast.success('Asiento contable (Debe/Haber) exportado.');
      return;
    }

    // Default: Folio de Viajes (Libro de Ventas / Fletes)
    const rows = filteredTrips.map(e => ({
      Folio: folioNumberStr,
      Oper: e.opNumber,
      Referencia: e.refCode,
      Fecha: e.date,
      Hora: e.time,
      Pedido: e.orderShortId,
      Comercio_Aliado: e.merchantName,
      RIF_Comercio: e.merchantRif || '',
      Motorizado: e.driverName,
      Metodo_Pago: e.paymentLabel,
      Tasa_BCV: e.rateUsed,
      Origen_Tasa: e.rateIsSealed ? 'Sellada_Pedido' : 'Referencia_Activa',
      Flete_Bruto_USD: e.grossFreightUsd,
      Flete_Bruto_Bs: e.grossFreightBs,
      Pago_Chofer_USD: e.driverShareUsd,
      Comision_Agencia_USD: e.agencyShareUsd,
      Base_Imponible_USD: e.baseUsd,
      Base_Imponible_Bs: e.baseBs,
      Alicuota_IVA_Pct: e.ivaRate,
      IVA_USD: e.ivaUsd,
      IVA_Bs: e.ivaBs,
      IGTF_3_USD: e.igtfUsd,
      Retencion_ISLR_USD: e.islrRetentionUsd,
      ISAE_Municipal_USD: e.municipalUsd,
      Total_Facturar_USD: e.totalToInvoiceUsd,
      Total_Facturar_Bs: e.totalToInvoiceBs,
      Neto_Cobrar_USD: e.netCollectUsd,
      Neto_Cobrar_Bs: e.netCollectBs
    }));
    if (!exportReportToCsv(rows, `folio_viajes_seniat_${exportFileSuffix}.csv`)) {
      toast.error('No hay viajes entregados para exportar con estos filtros.');
    } else toast.success('Folio Contable de Viajes exportado (compatible con Excel / Saint / Galac / Valery).');
  };

  const handlePrintFolioPdf = () => {
    const printWin = window.open('', '_blank');
    if (!printWin) {
      return toast.error('Tu navegador bloqueó la ventana de impresión. Permite ventanas emergentes e intenta de nuevo.');
    }

    const tripRowsHtml = tripLedger.entries.map(e => `
      <tr>
        <td style="text-align:center;">${e.opNumber}</td>
        <td style="text-align:center;font-family:monospace;">${escHtml(e.date)}</td>
        <td style="text-align:center;font-family:monospace;">${escHtml(e.orderShortId)}</td>
        <td>${escHtml(e.merchantName)}${e.merchantRif ? `<br/><span style="color:#64748b;font-size:7px;">${escHtml(e.merchantRif)}</span>` : ''}</td>
        <td>${escHtml(e.driverName)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.rateUsed)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.grossFreightBs)}<br/><span style="color:#64748b;font-size:7px;">$${e.grossFreightUsd.toFixed(2)}</span></td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.agencyShareBs)}<br/><span style="color:#64748b;font-size:7px;">$${e.agencyShareUsd.toFixed(2)}</span></td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.baseBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.ivaBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.igtfBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.islrRetentionBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(e.municipalBs)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:bold;">${fmtNumVe(e.netCollectBs)}<br/><span style="color:#0f766e;font-size:7px;">$${e.netCollectUsd.toFixed(2)}</span></td>
      </tr>
    `).join('');

    const merchantRowsHtml = merchantSummary.map((m, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><b>${escHtml(m.merchantName)}</b></td>
        <td style="font-family:monospace;text-align:center;">${escHtml(m.merchantRif || '—')}</td>
        <td style="text-align:center;font-weight:bold;">${m.tripsCount}</td>
        <td style="text-align:right;font-family:monospace;">$${m.grossFreightUsd.toFixed(2)} / Bs. ${fmtNumVe(m.grossFreightBs)}</td>
        <td style="text-align:right;font-family:monospace;">$${m.baseUsd.toFixed(2)}</td>
        <td style="text-align:right;font-family:monospace;">$${m.ivaUsd.toFixed(2)}</td>
        <td style="text-align:right;font-family:monospace;">$${m.islrRetentionUsd.toFixed(2)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:bold;">$${m.netCollectUsd.toFixed(2)} / Bs. ${fmtNumVe(m.netCollectBs)}</td>
      </tr>
    `).join('');

    const journalRowsHtml = doubleEntry.lines.map(l => `
      <tr>
        <td style="font-family:monospace;text-align:center;">${escHtml(l.code)}</td>
        <td>${escHtml(l.account)}</td>
        <td style="text-align:right;font-family:monospace;">${l.side === 'DEBE' ? fmtNumVe(l.bs) : '—'}</td>
        <td style="text-align:right;font-family:monospace;">${l.side === 'HABER' ? fmtNumVe(l.bs) : '—'}</td>
        <td style="text-align:right;font-family:monospace;">${l.side === 'DEBE' ? `$${l.usd.toFixed(2)}` : '—'}</td>
        <td style="text-align:right;font-family:monospace;">${l.side === 'HABER' ? `$${l.usd.toFixed(2)}` : '—'}</td>
      </tr>
    `).join('');

    const t = tripLedger.totals;
    printWin.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Folio Contable ${folioNumberStr} - ${escHtml(entityName)} - ${selectedMonth}</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; font-size: 8.5px; margin: 0; padding: 6px; }
    .folio-header { border: 2px solid #0f766e; border-radius: 6px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
    .entity-title { font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.3px; }
    .folio-badge { border: 2px solid #0f766e; background: #f0fdfa; color: #0f766e; padding: 6px 12px; border-radius: 6px; text-align: right; min-width: 140px; }
    .folio-badge .num { font-size: 15px; font-weight: 900; font-family: monospace; }
    h3 { font-size: 9.5px; font-weight: 900; text-transform: uppercase; color: #0f766e; margin: 12px 0 4px; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th, td { border: 1px solid #cbd5e1; padding: 3px 4px; vertical-align: top; }
    th { background: #f1f5f9; font-size: 7.5px; font-weight: 800; text-transform: uppercase; text-align: center; }
    tfoot td { background: #f8fafc; font-weight: 900; }
    .summary-grid { display: flex; gap: 12px; margin-top: 10px; }
    .summary-box { flex: 1; border: 1px solid #94a3b8; border-radius: 5px; padding: 8px; }
    .signatures { display: flex; justify-content: space-between; gap: 28px; margin-top: 32px; page-break-inside: avoid; }
    .sig { flex: 1; text-align: center; border-top: 1px solid #334155; padding-top: 4px; font-size: 8px; }
    .disclaimer { margin-top: 14px; font-size: 7.5px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 5px; text-align: center; }
  </style>
</head>
<body>
  <div class="folio-header">
    <div>
      <div class="entity-title">${escHtml(entityName)}</div>
      <div style="margin-top:2px;"><b>RIF:</b> ${escHtml(entityRif)} · <b>Domicilio Fiscal:</b> ${escHtml(entityAddr)}</div>
      <div style="margin-top:2px;"><b>Condición:</b> ${escHtml(taxpayerLabel)} · <b>Base Tributaria:</b> ${escHtml(modelLabel)}</div>
      <div style="margin-top:2px;color:#475569;">Tasa BCV ref.: <b>Bs. ${usdRate > 0 ? fmtNumVe(usdRate) : '—'}</b> · EUR ref.: <b>Bs. ${eurRate > 0 ? fmtNumVe(eurRate) : '—'}</b> · Emisión: ${new Date().toLocaleString('es-VE')}</div>
    </div>
    <div class="folio-badge">
      <div style="font-size:8px;font-weight:800;text-transform:uppercase;">Folio Contable Auxiliar</div>
      <div class="num">FOLIO N° ${folioNumberStr}</div>
      <div style="font-size:8px;margin-top:2px;">Período: <b>${escHtml(displayPeriodShort)}</b></div>
    </div>
  </div>

  <h3>I. Libro Auxiliar de Ventas / Fletes por Viaje (${t.tripsCount} operaciones entregadas)</h3>
  <table>
    <thead>
      <tr>
        <th>N°</th><th>Fecha</th><th>Pedido</th><th>Comercio Aliado</th><th>Motorizado</th>
        <th>BCV</th><th>Flete Bruto Bs.</th><th>Comisión Bs.</th><th>Base Imp. Bs.</th>
        <th>IVA Bs.</th><th>IGTF 3% Bs.</th><th>Ret. ISLR Bs.</th><th>ISAE Bs.</th><th>Neto Cobrar Bs.</th>
      </tr>
    </thead>
    <tbody>
      ${tripRowsHtml || '<tr><td colspan="14" style="text-align:center;color:#64748b;padding:8px;">Sin viajes entregados en el período seleccionado.</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" style="text-align:right;">TOTALES DEL PERÍODO (${t.tripsCount} viajes):</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.grossFreightBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.agencyShareBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.baseBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.ivaBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.igtfBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.islrRetentionBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.municipalBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(t.netCollectBs)} ($${t.netCollectUsd.toFixed(2)})</td>
      </tr>
    </tfoot>
  </table>

  <div class="summary-grid">
    <div class="summary-box">
      <div style="font-weight:900;color:#0f766e;margin-bottom:4px;text-transform:uppercase;font-size:8.5px;">II. Resumen por Comercio Aliado (${merchantSummary.length})</div>
      <table>
        <thead>
          <tr><th>#</th><th>Comercio</th><th>RIF</th><th>Viajes</th><th>Flete Bruto</th><th>Base USD</th><th>IVA USD</th><th>Ret. ISLR</th><th>Neto a Cobrar</th></tr>
        </thead>
        <tbody>
          ${merchantRowsHtml || '<tr><td colspan="9" style="text-align:center;color:#64748b;">Sin comercios registrados.</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>

  <h3>III. Asiento Contable Resumen de Partida Doble (Debe / Haber) — ${doubleEntry.isBalanced ? 'CUADRADO ✓' : 'REVISAR DIFERENCIA'}</h3>
  <table>
    <thead>
      <tr><th>Código</th><th>Cuenta Contable</th><th>DEBE (Bs.)</th><th>HABER (Bs.)</th><th>DEBE (USD)</th><th>HABER (USD)</th></tr>
    </thead>
    <tbody>
      ${journalRowsHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b;">Sin movimientos contables.</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="2" style="text-align:right;">SUMAS IGUALES (Dif. Bs. ${fmtNumVe(doubleEntry.diffBs)}):</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(doubleEntry.totalDebeBs)}</td>
        <td style="text-align:right;font-family:monospace;">${fmtNumVe(doubleEntry.totalHaberBs)}</td>
        <td style="text-align:right;font-family:monospace;">$${doubleEntry.totalDebeUsd.toFixed(2)}</td>
        <td style="text-align:right;font-family:monospace;">$${doubleEntry.totalHaberUsd.toFixed(2)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="signatures">
    <div class="sig"><b>Elaborado por (Agencia)</b><br/>${escHtml(entityName)}</div>
    <div class="sig"><b>Revisado por (Contador Público)</b><br/>${escHtml(taxConfig.accountant_cpc || 'CPC N° ___________________')}</div>
    <div class="sig"><b>Sello / Fecha de Archivo</b><br/>Folio N° ${folioNumberStr} · ${escHtml(displayPeriodShort)}</div>
  </div>

  <div class="disclaimer">
    Libro contable auxiliar y pre-cierre fiscal generado automáticamente por AxonMarket según normativa venezolana vigente (Ley del IVA / Regl. Art. 19, Decreto 1.808, Ley de IGTF y LOCAPTEM).
    <b>No sustituye factura fiscal, máquina fiscal ni imprenta digital autorizada por el SENIAT (Providencia SNAT/2026/00093).</b>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Membrete estilo Folio Empastado */}
      <div className={`border-2 border-teal-600/40 rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-lg bg-teal-600 text-white text-[11px] font-mono font-black">
                FOLIO N° {folioNumberStr}
              </span>
              <h2 className="font-black text-base tracking-tight">{entityName}</h2>
              {realtimeLive && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30 inline-flex items-center gap-1">
                  <Radio size={10} className="animate-pulse" /> En vivo
                </span>
              )}
              {isSimulatingSplit && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 border border-amber-500/30">
                  Vista simulada ({activeAgencyPct}% agencia)
                </span>
              )}
            </div>
            <p className={`text-xs ${muted}`}>
              RIF: <b className="font-mono">{entityRif}</b> · {entityAddr} · {modelLabel}
            </p>
            <p className={`text-[11px] ${muted}`}>
              Cada pedido entregado en comercios aliados de <b>AxonMarket</b> se contabiliza automáticamente con su tasa BCV, IVA, IGTF, ISLR (Decreto 1.808) e ISAE Municipal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLegalModalOpen(true)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:border-teal-500 ${sub}`}
            >
              <ShieldCheck size={14} className="text-teal-600" /> Expediente Legal
            </button>
            <button
              type="button"
              onClick={handleExportAccountingCsv}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${sub}`}
            >
              <Download size={14} /> CSV Contable
            </button>
            <button
              type="button"
              onClick={handlePrintFolioPdf}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={14} /> Imprimir / Folio PDF
            </button>
          </div>
        </div>

        {/* Mini resumen fiscal del folio */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs pt-1">
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>Viajes Entregados</span>
            <span className="font-mono font-black text-base">{tripLedger.totals.tripsCount}</span>
          </div>
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>Base Imponible</span>
            <span className="font-mono font-black">{fmtUsd(tripLedger.totals.baseUsd)}</span>
            <span className={`block text-[9px] font-mono ${muted}`}>{fmtBs(tripLedger.totals.baseBs)}</span>
          </div>
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>IVA Débito ({taxConfig.auto_iva_enabled ? `${taxConfig.iva_rate}%` : 'OFF'})</span>
            <span className="font-mono font-black text-amber-600">{fmtUsd(tripLedger.totals.ivaUsd)}</span>
            <span className={`block text-[9px] font-mono ${muted}`}>{fmtBs(tripLedger.totals.ivaBs)}</span>
          </div>
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>IGTF 3% Divisas</span>
            <span className="font-mono font-black text-blue-500">{fmtUsd(tripLedger.totals.igtfUsd)}</span>
            <span className={`block text-[9px] font-mono ${muted}`}>{tripLedger.totals.fxTripsCount} viaje(s) FX</span>
          </div>
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>Anticipo ISLR 3%</span>
            <span className="font-mono font-black text-teal-600">{fmtUsd(tripLedger.totals.islrRetentionUsd)}</span>
            <span className={`block text-[9px] font-mono ${muted}`}>Decreto 1.808</span>
          </div>
          <div className={`border rounded-xl p-2.5 ${sub}`}>
            <span className={`block text-[9px] font-bold uppercase ${muted}`}>Neto a Cobrar</span>
            <span className="font-mono font-black text-emerald-600">{fmtUsd(tripLedger.totals.netCollectUsd)}</span>
            <span className={`block text-[9px] font-mono ${muted}`}>{fmtBs(tripLedger.totals.netCollectBs)}</span>
          </div>
        </div>
      </div>

      {/* Selector de los 4 Sub-Folios + Filtro Mes / Corte Actual */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`border rounded-2xl p-1.5 inline-flex flex-wrap gap-1 ${card}`}>
          {[
            { id: 'trips', label: `Ventas / Viajes (${tripLedger.totals.tripsCount})`, icon: BookOpen },
            { id: 'purchases', label: `Compras IVA Crédito (${financeTotals.creditInvoiceRows.length})`, icon: Receipt },
            { id: 'merchants', label: `Por Comercio (${merchantSummary.length})`, icon: Store },
            { id: 'journal', label: 'Asiento Debe / Haber', icon: Scale }
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === id ? 'bg-teal-600 text-white' : muted
              }`}
            >
              <Icon size={13} /> <span>{label}</span>
            </button>
          ))}
        </div>

        {onChangePeriodMode && cutoffWindow && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className={`border rounded-xl p-1 inline-flex items-center gap-1 ${card}`}>
              <button
                type="button"
                onClick={() => onChangePeriodMode('month')}
                className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                  periodMode === 'month' ? 'bg-[#2F81F7] text-white' : muted
                }`}
              >
                Mes ({selectedMonth})
              </button>
              <button
                type="button"
                onClick={() => { onChangePeriodMode('cutoff'); onChangeCutoffOffset?.(0); }}
                className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1 ${
                  periodMode === 'cutoff' ? 'bg-amber-600 text-white' : muted
                }`}
                title={cutoffWindow.label}
              >
                <Calendar size={11} /> Corte ({getCutoffFrequencyLabel(cutoffWindow.frequency, cutoffWindow.intervalDays)})
              </button>
              <button
                type="button"
                onClick={() => onChangePeriodMode('custom')}
                className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                  periodMode === 'custom' ? 'bg-slate-800 text-white' : muted
                }`}
              >
                Rango libre
              </button>
            </div>
            <Link
              to="/agencia/tarifas"
              className={`px-2.5 py-2 rounded-xl border font-bold inline-flex items-center gap-1 hover:border-blue-400 ${card} ${muted}`}
              title="Configurar fecha y frecuencia de corte en Tarifas → Modelos & Cortes"
            >
              <Settings size={12} /> <span className="hidden sm:inline">Configurar</span>
            </Link>
          </div>
        )}
      </div>

      {periodMode === 'cutoff' && cutoffWindow && (
        <div className="border border-amber-500/35 bg-amber-500/10 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
          <span>
            Mostrando <b>{cutoffWindow.label}</b>
            {cutoffOffset === 0 ? ' (Actual)' : cutoffOffset < 0 ? ` (${cutoffOffset} ciclo)` : ` (+${cutoffOffset} ciclo)`}.
          </span>
          {onChangeCutoffOffset && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeCutoffOffset(o => o - 1)}
                className={`px-2 py-1 rounded-lg border inline-flex items-center gap-0.5 font-bold cursor-pointer ${card} text-amber-700`}
              >
                <ChevronLeft size={12} /> Anterior
              </button>
              {cutoffOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => onChangeCutoffOffset(0)}
                  className={`px-2 py-1 rounded-lg border font-bold cursor-pointer ${card} text-amber-700`}
                >
                  Hoy
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangeCutoffOffset(o => o + 1)}
                className={`px-2 py-1 rounded-lg border inline-flex items-center gap-0.5 font-bold cursor-pointer ${card} text-amber-700`}
              >
                Siguiente <ChevronRight size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {periodMode === 'custom' && customRange && onChangeCustomRange && (
        <div className={`border rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-3 text-xs ${sub}`}>
          <span className="font-bold flex items-center gap-1.5">
            <Calendar size={13} className="text-blue-500" /> Elige tu fecha de corte exacta:
          </span>
          <label className="flex items-center gap-1.5">
            <span className={`text-[10px] font-bold uppercase ${muted}`}>Desde</span>
            <input
              type="date"
              value={customRange.startDate}
              onChange={e => onChangeCustomRange(p => ({ ...p, startDate: e.target.value }))}
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs ${input}`}
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className={`text-[10px] font-bold uppercase ${muted}`}>Hasta</span>
            <input
              type="date"
              value={customRange.endDate}
              onChange={e => onChangeCustomRange(p => ({ ...p, endDate: e.target.value }))}
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs ${input}`}
            />
          </label>
        </div>
      )}

      {/* SUB-FOLIO 1: VENTAS / FLETES POR VIAJE */}
      {subTab === 'trips' && (
        <div className={`border rounded-2xl overflow-hidden ${card}`}>
          <div className="p-3.5 border-b flex flex-wrap items-center gap-2 text-xs" style={{ borderColor: isDark ? '#30363D' : '#D0D7DE' }}>
            <select
              value={merchantFilter}
              onChange={e => setMerchantFilter(e.target.value)}
              className={`px-2.5 py-1.5 rounded-lg border ${input}`}
            >
              <option value="all">Todos los comercios ({merchantOptions.length})</option>
              {merchantOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <select
              value={payFilter}
              onChange={e => setPayFilter(e.target.value)}
              className={`px-2.5 py-1.5 rounded-lg border ${input}`}
            >
              <option value="all">Todos los pagos</option>
              <option value="fx">Solo Divisas (USD / Zelle / USDT)</option>
              <option value="local">Solo Bolívares / Otros</option>
            </select>
            <div className="relative flex-1 min-w-[180px]">
              <Search size={13} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${muted}`} />
              <input
                type="text"
                placeholder="Buscar pedido, ref., chofer o comercio..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className={`w-full pl-8 pr-3 py-1.5 rounded-lg border ${input}`}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={thCls}>N°</th>
                  <th className={thCls}>Fecha / Ref.</th>
                  <th className={thCls}>Comercio Aliado</th>
                  <th className={thCls}>Motorizado / Pago</th>
                  <th className={`${thCls} text-right`}>Tasa BCV</th>
                  <th className={`${thCls} text-right`}>Flete Bruto</th>
                  <th className={`${thCls} text-right`}>Base Imp.</th>
                  <th className={`${thCls} text-right`}>IVA</th>
                  <th className={`${thCls} text-right`}>IGTF</th>
                  <th className={`${thCls} text-right`}>Ret. ISLR</th>
                  <th className={`${thCls} text-right`}>ISAE Mun.</th>
                  <th className={`${thCls} text-right`}>Neto Cobrar</th>
                </tr>
              </thead>
              <tbody>
                {filteredTrips.length === 0 ? (
                  <tr>
                    <td colSpan="12" className={`px-4 py-8 text-center text-xs ${muted}`}>
                      Aún no hay pedidos entregados en {selectedMonth} con estos filtros. Cuando un motorizado entregue un pedido de un comercio aliado en AxonMarket, aparecerá aquí automáticamente.
                    </td>
                  </tr>
                ) : filteredTrips.map(e => (
                  <tr key={e.orderId || e.opNumber} className={isDark ? 'hover:bg-[#1C2128]/60' : 'hover:bg-[#F8FAFC]'}>
                    <td className={`${tdCls} font-mono font-bold text-center`}>{e.opNumber}</td>
                    <td className={tdCls}>
                      <div className="font-mono font-bold">{e.date} <span className={muted}>{e.time}</span></div>
                      <div className={`text-[10px] font-mono ${muted}`}>{e.orderShortId} · {e.refCode}</div>
                    </td>
                    <td className={tdCls}>
                      <div className="font-bold">{e.merchantName}</div>
                      {e.merchantRif && <div className={`text-[10px] font-mono ${muted}`}>{e.merchantRif}</div>}
                    </td>
                    <td className={tdCls}>
                      <div className="font-semibold">{e.driverName}</div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                          e.isForeignCurrency
                            ? 'bg-blue-500/10 text-blue-500 border-blue-500/30'
                            : `${sub} ${muted}`
                        }`}>
                          {e.paymentLabel}
                        </span>
                      </div>
                    </td>
                    <td className={`${tdCls} text-right font-mono`}>
                      <div>{e.rateUsed > 0 ? fmtNumVe(e.rateUsed) : '—'}</div>
                      <div className={`text-[9px] ${muted}`}>{e.rateIsSealed ? 'Sellada' : 'Ref. BCV'}</div>
                    </td>
                    <td className={`${tdCls} text-right font-mono`}>
                      <div className="font-bold">{fmtUsd(e.grossFreightUsd)}</div>
                      <div className={`text-[10px] ${muted}`}>{fmtBs(e.grossFreightBs)}</div>
                    </td>
                    <td className={`${tdCls} text-right font-mono`}>
                      <div>{fmtUsd(e.baseUsd)}</div>
                      <div className={`text-[10px] ${muted}`}>{fmtBs(e.baseBs)}</div>
                    </td>
                    <td className={`${tdCls} text-right font-mono text-amber-600 font-semibold`}>
                      <div>{fmtUsd(e.ivaUsd)}</div>
                      <div className={`text-[10px] ${muted}`}>{fmtBs(e.ivaBs)}</div>
                    </td>
                    <td className={`${tdCls} text-right font-mono text-blue-500`}>
                      {fmtUsd(e.igtfUsd)}
                    </td>
                    <td className={`${tdCls} text-right font-mono text-teal-600`}>
                      {fmtUsd(e.islrRetentionUsd)}
                    </td>
                    <td className={`${tdCls} text-right font-mono ${muted}`}>
                      {fmtUsd(e.municipalUsd)}
                    </td>
                    <td className={`${tdCls} text-right font-mono`}>
                      <div className="font-black text-emerald-600">{fmtUsd(e.netCollectUsd)}</div>
                      <div className={`text-[10px] ${muted}`}>{fmtBs(e.netCollectBs)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-FOLIO 2: COMPRAS & GASTOS CON IVA CRÉDITO FISCAL */}
      {subTab === 'purchases' && (
        <div className={`border rounded-2xl overflow-hidden ${card}`}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={thCls}>Fecha</th>
                  <th className={thCls}>RIF Proveedor</th>
                  <th className={thCls}>Factura / Control</th>
                  <th className={thCls}>Concepto</th>
                  <th className={`${thCls} text-right`}>Base Imponible</th>
                  <th className={`${thCls} text-right`}>Alícuota</th>
                  <th className={`${thCls} text-right`}>IVA Crédito Fiscal</th>
                  <th className={`${thCls} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {financeTotals.creditInvoiceRows.length === 0 ? (
                  <tr>
                    <td colSpan="8" className={`px-4 py-8 text-center text-xs ${muted}`}>
                      Sin facturas de compra con IVA Crédito Fiscal en {selectedMonth}. Márcalas en <b>Gastos e Imprevistos → ¿Incluye factura fiscal (IVA)?</b>.
                    </td>
                  </tr>
                ) : financeTotals.creditInvoiceRows.map(x => {
                  const fi = x.fiscal_invoice || {};
                  return (
                    <tr key={x.id}>
                      <td className={`${tdCls} font-mono`}>{x.date}</td>
                      <td className={`${tdCls} font-mono`}>{fi.rif || '—'}</td>
                      <td className={`${tdCls} font-mono`}>
                        <div>{fi.invoice_number || '—'}</div>
                        <div className={`text-[10px] ${muted}`}>{fi.control_number || ''}</div>
                      </td>
                      <td className={tdCls}>
                        <div className="font-bold">{x.description}</div>
                        <div className={`text-[10px] ${muted}`}>{getCategoryMeta(x.category).label}</div>
                      </td>
                      <td className={`${tdCls} text-right font-mono`}>
                        <div>{fmtUsd(fi.base_usd)}</div>
                        <div className={`text-[10px] ${muted}`}>{fmtBs(fi.base_bs)}</div>
                      </td>
                      <td className={`${tdCls} text-right font-mono`}>{fi.iva_rate ?? 0}%</td>
                      <td className={`${tdCls} text-right font-mono font-bold text-blue-500`}>
                        <div>{fmtUsd(fi.iva_usd)}</div>
                        <div className={`text-[10px] ${muted}`}>{fmtBs(fi.iva_bs)}</div>
                      </td>
                      <td className={`${tdCls} text-right font-mono font-black`}>
                        <div>{fmtUsd(x.amount_usd)}</div>
                        <div className={`text-[10px] ${muted}`}>{fmtBs(x.amount_bs)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-FOLIO 3: RESUMEN DE FACTURACIÓN POR COMERCIO ALIADO */}
      {subTab === 'merchants' && (
        <div className={`border rounded-2xl overflow-hidden ${card}`}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={thCls}>#</th>
                  <th className={thCls}>Comercio Aliado</th>
                  <th className={thCls}>Acuerdo / Corte</th>
                  <th className={thCls}>RIF</th>
                  <th className={`${thCls} text-center`}>Viajes</th>
                  <th className={`${thCls} text-right`}>Flete Bruto</th>
                  <th className={`${thCls} text-right`}>Base Imp.</th>
                  <th className={`${thCls} text-right`}>IVA</th>
                  <th className={`${thCls} text-right`}>IGTF 3%</th>
                  <th className={`${thCls} text-right`}>Ret. ISLR 3%</th>
                  <th className={`${thCls} text-right`}>Neto a Cobrar</th>
                  <th className={`${thCls} text-center`}>Cobro</th>
                </tr>
              </thead>
              <tbody>
                {merchantSummary.length === 0 ? (
                  <tr>
                    <td colSpan="12" className={`px-4 py-8 text-center text-xs ${muted}`}>
                      Sin viajes entregados de comercios aliados en este período.
                    </td>
                  </tr>
                ) : merchantSummary.map((m, idx) => {
                  const agr = getMerchantAgreement(businessModelConfig, m.merchantId, m.merchantName);
                  return (
                    <tr key={m.merchantId}>
                      <td className={`${tdCls} text-center font-mono`}>{idx + 1}</td>
                      <td className={`${tdCls} font-bold`}>{m.merchantName}</td>
                      <td className={tdCls}>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          agr.isCustom
                            ? 'bg-teal-500/15 text-teal-600 border-teal-500/30'
                            : `${sub} ${muted}`
                        }`}>
                          {agr.modelCode} · {getCutoffFrequencyLabel(agr.cutoffFrequency)}
                        </span>
                      </td>
                      <td className={`${tdCls} font-mono`}>{m.merchantRif || '—'}</td>
                      <td className={`${tdCls} text-center font-mono font-black text-blue-500`}>{m.tripsCount}</td>
                      <td className={`${tdCls} text-right font-mono`}>
                        <div>{fmtUsd(m.grossFreightUsd)}</div>
                        <div className={`text-[10px] ${muted}`}>{fmtBs(m.grossFreightBs)}</div>
                      </td>
                      <td className={`${tdCls} text-right font-mono`}>{fmtUsd(m.baseUsd)}</td>
                      <td className={`${tdCls} text-right font-mono text-amber-600`}>{fmtUsd(m.ivaUsd)}</td>
                      <td className={`${tdCls} text-right font-mono text-blue-500`}>{fmtUsd(m.igtfUsd)}</td>
                      <td className={`${tdCls} text-right font-mono text-teal-600`}>{fmtUsd(m.islrRetentionUsd)}</td>
                      <td className={`${tdCls} text-right font-mono`}>
                        <div className="font-black text-emerald-600">{fmtUsd(m.netCollectUsd)}</div>
                        <div className={`text-[10px] ${muted}`}>{fmtBs(m.netCollectBs)}</div>
                      </td>
                      <td className={`${tdCls} text-center`}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const txt = formatMerchantCutoffStatement({
                                agencyName: entityName,
                                merchant: m,
                                cutoffLabel: displayPeriodLabel,
                                usdRate
                              });
                              navigator.clipboard?.writeText(txt);
                              toast.success(`Estado de cuenta de ${m.merchantName} copiado para WhatsApp/Telegram.`);
                            }}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${sub} hover:border-emerald-500`}
                            title="Copiar estado de cuenta para enviar por WhatsApp o Telegram"
                          >
                            <Copy size={11} /> Copiar
                          </button>
                          <Link
                            to="/agencia/comunicacion"
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 ${sub} hover:border-blue-400`}
                            title="Ir a Canal de Comunicación → Recordatorios a Comercios"
                          >
                            Avisar
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-FOLIO 4: ASIENTO CONTABLE DE PARTIDA DOBLE (DEBE / HABER) */}
      {subTab === 'journal' && (
        <div className={`border rounded-2xl overflow-hidden ${card}`}>
          <div className="p-3.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs" style={{ borderColor: isDark ? '#30363D' : '#D0D7DE' }}>
            <div className="flex items-center gap-2 font-bold">
              <FileCheck2 size={15} className="text-teal-600" />
              <span>
                {periodMode === 'month' ? 'Asiento Resumen Mensual' : 'Asiento Resumen del Corte'} — Partida Doble ({displayPeriodShort})
              </span>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${
              doubleEntry.isBalanced
                ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-600 border-amber-500/30'
            }`}>
              {doubleEntry.isBalanced ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
              {doubleEntry.isBalanced
                ? `Asiento cuadrado (Dif. Bs. ${fmtNumVe(doubleEntry.diffBs)})`
                : `Diferencia: ${fmtUsd(doubleEntry.diffUsd)} · Bs. ${fmtNumVe(doubleEntry.diffBs)}`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={thCls}>Código</th>
                  <th className={thCls}>Cuenta Contable</th>
                  <th className={`${thCls} text-right`}>DEBE (Bs.)</th>
                  <th className={`${thCls} text-right`}>HABER (Bs.)</th>
                  <th className={`${thCls} text-right`}>DEBE (USD)</th>
                  <th className={`${thCls} text-right`}>HABER (USD)</th>
                </tr>
              </thead>
              <tbody>
                {doubleEntry.lines.length === 0 ? (
                  <tr>
                    <td colSpan="6" className={`px-4 py-8 text-center text-xs ${muted}`}>
                      Sin movimientos contables en {displayPeriodShort}.
                    </td>
                  </tr>
                ) : doubleEntry.lines.map((l, idx) => (
                  <tr key={`${l.code}-${idx}`}>
                    <td className={`${tdCls} font-mono font-bold`}>{l.code}</td>
                    <td className={`${tdCls} ${l.side === 'HABER' ? 'pl-8' : 'font-semibold'}`}>{l.account}</td>
                    <td className={`${tdCls} text-right font-mono`}>{l.side === 'DEBE' ? fmtNumVe(l.bs) : '—'}</td>
                    <td className={`${tdCls} text-right font-mono`}>{l.side === 'HABER' ? fmtNumVe(l.bs) : '—'}</td>
                    <td className={`${tdCls} text-right font-mono`}>{l.side === 'DEBE' ? fmtUsd(l.usd) : '—'}</td>
                    <td className={`${tdCls} text-right font-mono`}>{l.side === 'HABER' ? fmtUsd(l.usd) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={sub}>
                  <td colSpan="2" className="px-2.5 py-2.5 text-xs font-black text-right uppercase">Sumas Iguales:</td>
                  <td className="px-2.5 py-2.5 text-xs font-mono font-black text-right">{fmtNumVe(doubleEntry.totalDebeBs)}</td>
                  <td className="px-2.5 py-2.5 text-xs font-mono font-black text-right">{fmtNumVe(doubleEntry.totalHaberBs)}</td>
                  <td className="px-2.5 py-2.5 text-xs font-mono font-black text-right">{fmtUsd(doubleEntry.totalDebeUsd)}</td>
                  <td className="px-2.5 py-2.5 text-xs font-mono font-black text-right">{fmtUsd(doubleEntry.totalHaberUsd)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Nota legal transparente */}
      <div className={`border rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-[11px] ${sub} ${muted}`}>
        <Landmark size={14} className="text-teal-600 shrink-0 mt-0.5" />
        <p>
          <b>Aviso legal:</b> Este folio es un libro auxiliar contable y pre-cierre fiscal listo para tu Contador Público (Ley del IVA / Regl. Art. 19, Decreto 1.808, IGTF y LOCAPTEM). No sustituye factura fiscal, máquina fiscal ni imprenta digital autorizada por el SENIAT (Providencia SNAT/2026/00093).
        </p>
      </div>

      <AgencyLegalExportModal
        open={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
        agency={agency}
        selectedMonth={selectedMonth}
        isDark={isDark}
      />
    </div>
  );
}

