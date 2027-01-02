import React, { useState, useMemo } from 'react';
import {
  Landmark, Settings, Save, Plus, Trash2, Download, CheckCircle2,
  Clock, AlertTriangle, FileSpreadsheet, BadgePercent, Receipt, ChevronDown, ChevronUp
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  FISCAL_CATEGORIES,
  TAXPAYER_TYPES,
  computeFiscalBreakdown,
  getCategoryMeta,
  fmtUsd,
  fmtBs
} from '../services/agencyFinanceMath';

export default function AgencyFiscalSeniatTab({
  taxConfig,
  onSaveTaxConfig,
  selectedMonth,
  todayKey,
  usdRate,
  financeTotals,
  toUsdAndBs,
  onAddFiscalRecord,
  onDeleteExpense,
  onToggleExpenseStatus,
  onExportSeniatCsv,
  saving,
  isDark
}) {
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const [configOpen, setConfigOpen] = useState(false);
  const [cfgDraft, setCfgDraft] = useState(taxConfig);

  const [draft, setDraft] = useState({
    date: todayKey,
    category: 'seniat_iva',
    description: '',
    rif: '',
    invoice_number: '',
    control_number: '',
    planilla_ref: '',
    amount: '',
    currency: 'BS',
    amount_includes_iva: true,
    iva_rate: 0,
    include_igtf: false,
    retencion_iva_pct: 0,
    retencion_islr_pct: 0,
    status: 'pagado',
    notes: ''
  });

  const toggleConfigPanel = () => {
    setConfigOpen(o => {
      if (!o) setCfgDraft(taxConfig);
      return !o;
    });
  };

  const previewBreakdown = useMemo(() => {
    const conv = toUsdAndBs(draft.amount, draft.currency);
    const bd = computeFiscalBreakdown({
      totalOrBase: draft.amount,
      ivaRate: Number(draft.iva_rate) || 0,
      amountIncludesIva: draft.amount_includes_iva,
      includeIgtf: draft.include_igtf,
      retencionIvaPct: draft.retencion_iva_pct,
      retencionIslrPct: draft.retencion_islr_pct
    });
    const baseConv = toUsdAndBs(bd.base, draft.currency);
    const ivaConv = toUsdAndBs(bd.iva, draft.currency);
    const igtfConv = toUsdAndBs(bd.igtf, draft.currency);
    const totConv = toUsdAndBs(bd.total, draft.currency);
    return {
      ...bd,
      amountUsd: conv.amountUsd,
      amountBs: conv.amountBs,
      baseUsd: baseConv.amountUsd,
      baseBs: baseConv.amountBs,
      ivaUsd: ivaConv.amountUsd,
      ivaBs: ivaConv.amountBs,
      igtfUsd: igtfConv.amountUsd,
      igtfBs: igtfConv.amountBs,
      totalUsd: totConv.amountUsd,
      totalBs: totConv.amountBs,
      rateUsed: totConv.rateUsed
    };
  }, [draft, toUsdAndBs]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    await onSaveTaxConfig(cfgDraft);
    setConfigOpen(false);
  };

  const handleSubmitRecord = async (e) => {
    e.preventDefault();
    if (!(Number(draft.amount) > 0)) {
      return toast.error('Ingresa un monto mayor a 0.');
    }
    const meta = getCategoryMeta(draft.category);
    const autoDesc = draft.description.trim() || `${meta.label} (${selectedMonth})`;
    const retIvaConv = toUsdAndBs(previewBreakdown.retencionIva, draft.currency);
    const retIslrConv = toUsdAndBs(previewBreakdown.retencionIslr, draft.currency);

    const ok = await onAddFiscalRecord({
      date: draft.date || todayKey,
      category: draft.category,
      description: autoDesc,
      amount_original: Number(previewBreakdown.total.toFixed(2)),
      currency: draft.currency,
      amount_usd: Number(previewBreakdown.totalUsd.toFixed(2)),
      amount_bs: Number(previewBreakdown.totalBs.toFixed(2)),
      rate_used: previewBreakdown.rateUsed,
      status: draft.status,
      notes: [draft.planilla_ref ? `Planilla: ${draft.planilla_ref}` : '', draft.notes.trim()].filter(Boolean).join(' · '),
      has_fiscal_invoice: Boolean(draft.invoice_number || draft.rif || draft.iva_rate > 0 || draft.include_igtf),
      fiscal_invoice: {
        fiscal_period: selectedMonth,
        rif: draft.rif.trim().toUpperCase(),
        invoice_number: draft.invoice_number.trim(),
        control_number: draft.control_number.trim(),
        planilla_ref: draft.planilla_ref.trim(),
        iva_rate: Number(draft.iva_rate) || 0,
        base_usd: Number(previewBreakdown.baseUsd.toFixed(2)),
        base_bs: Number(previewBreakdown.baseBs.toFixed(2)),
        iva_usd: Number(previewBreakdown.ivaUsd.toFixed(2)),
        iva_bs: Number(previewBreakdown.ivaBs.toFixed(2)),
        igtf_usd: Number(previewBreakdown.igtfUsd.toFixed(2)),
        igtf_bs: Number(previewBreakdown.igtfBs.toFixed(2)),
        retencion_iva_pct: Number(draft.retencion_iva_pct) || 0,
        retencion_iva_usd: Number(retIvaConv.amountUsd.toFixed(2)),
        retencion_islr_pct: Number(draft.retencion_islr_pct) || 0,
        retencion_islr_usd: Number(retIslrConv.amountUsd.toFixed(2))
      }
    });

    if (ok) {
      setDraft(p => ({
        ...p,
        description: '',
        amount: '',
        invoice_number: '',
        control_number: '',
        planilla_ref: '',
        notes: ''
      }));
    }
  };

  const due = financeTotals.dueStatus;
  const dueBadgeCls = due.state === 'paid'
    ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
    : due.state === 'overdue'
      ? 'bg-orange-500/15 text-orange-600 border-orange-500/30'
      : due.state === 'today' || due.state === 'soon'
        ? 'bg-amber-500/15 text-amber-600 border-amber-500/30'
        : 'bg-blue-500/15 text-blue-600 border-blue-500/30';

  const maxIvaBar = Math.max(0.01, financeTotals.ivaDebitUsd, financeTotals.ivaCreditUsd);
  const debitWidth = Math.round((financeTotals.ivaDebitUsd / maxIvaBar) * 100);
  const creditWidth = Math.round((financeTotals.ivaCreditUsd / maxIvaBar) * 100);

  return (
    <div className="space-y-4">
      {/* Cabecera de Perfil Fiscal & Vencimiento SENIAT */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <Landmark size={17} className="text-teal-600" /> Control Fiscal Venezuela &amp; SENIAT
              </h2>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-blue-500/10 text-blue-600 border-blue-500/30">
                {taxConfig.billing_model === 'gross_freight' ? 'Modelo B · Flete 100%' : 'Modelo A · Comisión'}
              </span>
              <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${dueBadgeCls}`}>
                {due.state === 'paid' ? <CheckCircle2 size={11} /> : due.state === 'overdue' ? <AlertTriangle size={11} /> : <Clock size={11} />}
                {due.label}
              </span>
            </div>
            <p className={`text-xs ${muted}`}>
              {taxConfig.rif ? <b className="font-mono">{taxConfig.rif}</b> : 'RIF sin configurar'}
              {' · '}
              {TAXPAYER_TYPES.find(t => t.id === taxConfig.taxpayer_type)?.label || 'Ordinario'}
              {' · '}
              Provisión auto IVA: <b>{taxConfig.auto_iva_enabled ? `Activa (${taxConfig.iva_rate}%)` : 'Apagada'}</b>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleConfigPanel}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${sub}`}
            >
              <Settings size={14} />
              <span>Perfil Fiscal</span>
              {configOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            <button
              type="button"
              onClick={onExportSeniatCsv}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={14} /> Reporte SENIAT (Excel)
            </button>
          </div>
        </div>

        {/* Panel colapsable de configuración fiscal */}
        {configOpen && (
          <form onSubmit={handleSaveConfig} className={`border rounded-xl p-4 space-y-3 ${sub}`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Razón Social</span>
                <input
                  type="text"
                  placeholder="Ej. Agencia Express C.A."
                  value={cfgDraft.legal_name}
                  onChange={e => setCfgDraft(p => ({ ...p, legal_name: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border ${input}`}
                />
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>RIF</span>
                <input
                  type="text"
                  placeholder="J-50000000-0"
                  value={cfgDraft.rif}
                  onChange={e => setCfgDraft(p => ({ ...p, rif: e.target.value.toUpperCase() }))}
                  className={`w-full px-3 py-2 rounded-lg border font-mono ${input}`}
                />
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Tipo de Contribuyente</span>
                <select
                  value={cfgDraft.taxpayer_type}
                  onChange={e => setCfgDraft(p => ({ ...p, taxpayer_type: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border ${input}`}
                >
                  {TAXPAYER_TYPES.map(t => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Día límite SENIAT (mes sig.)</span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={cfgDraft.seniat_due_day}
                  onChange={e => setCfgDraft(p => ({ ...p, seniat_due_day: Number(e.target.value) || 15 }))}
                  className={`w-full px-3 py-2 rounded-lg border font-mono ${input}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs pt-1">
              <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                <label className="flex items-center justify-between gap-2 font-bold cursor-pointer">
                  <span>Provisión IVA Débito</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfgDraft.auto_iva_enabled)}
                    onChange={e => setCfgDraft(p => ({ ...p, auto_iva_enabled: e.target.checked }))}
                    className="accent-teal-600"
                  />
                </label>
                <select
                  value={cfgDraft.iva_rate}
                  onChange={e => setCfgDraft(p => ({ ...p, iva_rate: Number(e.target.value) }))}
                  disabled={!cfgDraft.auto_iva_enabled}
                  className={`w-full px-2 py-1.5 rounded border text-[11px] disabled:opacity-50 ${input}`}
                >
                  <option value={16}>16% General</option>
                  <option value={8}>8% Reducida</option>
                  <option value={0}>0% Exento</option>
                </select>
              </div>

              <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                <label className="flex items-center justify-between gap-2 font-bold cursor-pointer">
                  <span>Estimar IGTF (3%)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfgDraft.auto_igtf_enabled)}
                    onChange={e => setCfgDraft(p => ({ ...p, auto_igtf_enabled: e.target.checked }))}
                    className="accent-teal-600"
                  />
                </label>
                <label className="block">
                  <span className={`text-[10px] ${muted}`}>% cobros en divisas</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={cfgDraft.igtf_fx_share_pct}
                    disabled={!cfgDraft.auto_igtf_enabled}
                    onChange={e => setCfgDraft(p => ({ ...p, igtf_fx_share_pct: Number(e.target.value) || 0 }))}
                    className={`w-full px-2 py-1 rounded border font-mono text-[11px] disabled:opacity-50 ${input}`}
                  />
                </label>
              </div>

              <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                <label className="flex items-center justify-between gap-2 font-bold cursor-pointer">
                  <span>Anticipo ISLR (%)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfgDraft.auto_islr_enabled)}
                    onChange={e => setCfgDraft(p => ({ ...p, auto_islr_enabled: e.target.checked }))}
                    className="accent-teal-600"
                  />
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="34"
                  value={cfgDraft.islr_pct}
                  disabled={!cfgDraft.auto_islr_enabled}
                  onChange={e => setCfgDraft(p => ({ ...p, islr_pct: Number(e.target.value) || 0 }))}
                  className={`w-full px-2 py-1.5 rounded border font-mono text-[11px] disabled:opacity-50 ${input}`}
                />
              </div>

              <div className={`border rounded-lg p-2.5 space-y-1.5 ${card}`}>
                <label className="flex items-center justify-between gap-2 font-bold cursor-pointer">
                  <span>Patente Municipal (%)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfgDraft.auto_municipal_enabled)}
                    onChange={e => setCfgDraft(p => ({ ...p, auto_municipal_enabled: e.target.checked }))}
                    className="accent-teal-600"
                  />
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="20"
                  value={cfgDraft.municipal_pct}
                  disabled={!cfgDraft.auto_municipal_enabled}
                  onChange={e => setCfgDraft(p => ({ ...p, municipal_pct: Number(e.target.value) || 0 }))}
                  className={`w-full px-2 py-1.5 rounded border font-mono text-[11px] disabled:opacity-50 ${input}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Modelo Fiscal por Viaje</span>
                <select
                  value={cfgDraft.billing_model || 'commission'}
                  onChange={e => setCfgDraft(p => ({ ...p, billing_model: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border ${input}`}
                >
                  <option value="commission">Modelo A: Solo comisión agencia</option>
                  <option value="gross_freight">Modelo B: Flete completo (100%)</option>
                </select>
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Domicilio Fiscal (Folio)</span>
                <input
                  type="text"
                  placeholder="Ej. Av. Bolivar, Cagua, Aragua"
                  value={cfgDraft.fiscal_address || ''}
                  onChange={e => setCfgDraft(p => ({ ...p, fiscal_address: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border ${input}`}
                />
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Contador Público (CPC)</span>
                <input
                  type="text"
                  placeholder="Ej. Lic. Maria Perez · CPC 123456"
                  value={cfgDraft.accountant_cpc || ''}
                  onChange={e => setCfgDraft(p => ({ ...p, accountant_cpc: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-lg border ${input}`}
                />
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>N° Folio Inicial</span>
                <input
                  type="number"
                  min="1"
                  value={cfgDraft.folio_start_number || 1}
                  onChange={e => setCfgDraft(p => ({ ...p, folio_start_number: Math.max(1, Number(e.target.value) || 1) }))}
                  className={`w-full px-3 py-2 rounded-lg border font-mono ${input}`}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs pt-0.5">
              <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgDraft.fee_includes_iva !== false}
                  onChange={e => setCfgDraft(p => ({ ...p, fee_includes_iva: e.target.checked }))}
                  className="accent-teal-600"
                />
                <span>La tarifa de delivery ya incluye IVA</span>
              </label>
              <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfgDraft.apply_islr_retention)}
                  onChange={e => setCfgDraft(p => ({ ...p, apply_islr_retention: e.target.checked }))}
                  className="accent-teal-600"
                />
                <span>Aplicar Retención ISLR (Decreto 1.808 —</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="34"
                  value={cfgDraft.islr_retention_pct ?? 3}
                  onChange={e => setCfgDraft(p => ({ ...p, islr_retention_pct: Number(e.target.value) || 0 }))}
                  className={`w-14 px-1.5 py-0.5 rounded border font-mono text-[11px] ${input}`}
                />
                <span>%)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[11px] ${muted}`}>
                Las provisiones automáticas se restan automáticamente al registrar pagos reales en el mes (cero doble conteo).
              </span>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save size={14} /> Guardar Perfil Fiscal
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Posición Fiscal del Mes (IVA Débito vs Crédito + Obligaciones) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase ${muted}`}>IVA Débito Fiscal</p>
          <p className="text-xl font-black font-mono text-amber-500 mt-1">{fmtUsd(financeTotals.ivaDebitUsd)}</p>
          <p className={`text-[11px] font-mono ${muted}`}>
            {usdRate > 0 ? fmtBs(financeTotals.ivaDebitUsd * usdRate) : taxConfig.auto_iva_enabled ? `${taxConfig.iva_rate}% s/ ingreso` : 'Provisión apagada'}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase ${muted}`}>IVA Crédito Fiscal</p>
          <p className="text-xl font-black font-mono text-blue-500 mt-1">{fmtUsd(financeTotals.ivaCreditUsd)}</p>
          <p className={`text-[11px] ${muted}`}>
            {financeTotals.creditInvoiceRows.length} factura(s) con IVA
            {usdRate > 0 && financeTotals.ivaCreditUsd > 0 ? ` · ${fmtBs(financeTotals.ivaCreditUsd * usdRate)}` : ''}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase ${muted}`}>
            {financeTotals.ivaCreditCarryUsd > 0 ? 'Saldo a Favor IVA' : 'IVA Neto a Pagar'}
          </p>
          <p className={`text-xl font-black font-mono mt-1 ${financeTotals.ivaCreditCarryUsd > 0 ? 'text-emerald-500' : 'text-orange-500'}`}>
            {fmtUsd(financeTotals.ivaCreditCarryUsd > 0 ? financeTotals.ivaCreditCarryUsd : financeTotals.ivaNetPayableUsd)}
          </p>
          <p className={`text-[11px] font-mono ${muted}`}>
            {usdRate > 0 ? fmtBs((financeTotals.ivaCreditCarryUsd > 0 ? financeTotals.ivaCreditCarryUsd : financeTotals.ivaNetPayableUsd) * usdRate) : 'Débito − Crédito'}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase ${muted}`}>Total Impuestos &amp; SENIAT</p>
          <p className="text-xl font-black font-mono text-teal-600 mt-1">{fmtUsd(financeTotals.fiscalTotalUsd)}</p>
          <p className={`text-[11px] ${muted}`}>
            Pagados: {fmtUsd(financeTotals.fiscalPaidDirectUsd)} · Est./Pend: {fmtUsd(financeTotals.fiscalPendingDirectUsd + financeTotals.fiscalProvisionsRemainingUsd)}
          </p>
        </div>
      </div>

      {/* Barra comparativa IVA Débito vs Crédito */}
      {(financeTotals.ivaDebitUsd > 0 || financeTotals.ivaCreditUsd > 0) && (
        <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5"><BadgePercent size={15} className="text-teal-600" /> Balance IVA del Período ({selectedMonth})</span>
            <span className={`font-mono ${muted}`}>
              Retenciones: IVA {fmtUsd(financeTotals.retencionesIvaUsd)} · ISLR {fmtUsd(financeTotals.retencionesIslrUsd)}
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center gap-2">
              <span className={`w-24 font-bold shrink-0 ${muted}`}>IVA Débito</span>
              <div className={`flex-1 h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-[#0D1117]' : 'bg-[#E5E9F0]'}`}>
                <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${debitWidth}%` }} />
              </div>
              <span className="w-20 text-right font-mono font-bold">{fmtUsd(financeTotals.ivaDebitUsd)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`w-24 font-bold shrink-0 ${muted}`}>IVA Crédito</span>
              <div className={`flex-1 h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-[#0D1117]' : 'bg-[#E5E9F0]'}`}>
                <div className="h-full rounded-full bg-[#2F81F7] transition-all" style={{ width: `${creditWidth}%` }} />
              </div>
              <span className="w-20 text-right font-mono font-bold">{fmtUsd(financeTotals.ivaCreditUsd)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Desglose rápido de provisiones activas */}
      {(financeTotals.remainingIvaProvisionUsd > 0 || financeTotals.remainingIgtfProvisionUsd > 0 || financeTotals.remainingIslrProvisionUsd > 0 || financeTotals.remainingMunicipalProvisionUsd > 0) && (
        <div className={`border rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] ${sub}`}>
          <span className="font-bold text-teal-600">Provisiones automáticas pendientes de pago:</span>
          {financeTotals.remainingIvaProvisionUsd > 0 && <span className="font-mono">IVA: <b>{fmtUsd(financeTotals.remainingIvaProvisionUsd)}</b></span>}
          {financeTotals.remainingIgtfProvisionUsd > 0 && <span className="font-mono">IGTF: <b>{fmtUsd(financeTotals.remainingIgtfProvisionUsd)}</b></span>}
          {financeTotals.remainingIslrProvisionUsd > 0 && <span className="font-mono">ISLR: <b>{fmtUsd(financeTotals.remainingIslrProvisionUsd)}</b></span>}
          {financeTotals.remainingMunicipalProvisionUsd > 0 && <span className="font-mono">Municipal: <b>{fmtUsd(financeTotals.remainingMunicipalProvisionUsd)}</b></span>}
        </div>
      )}

      {/* Formulario de Registro Fiscal / Planilla SENIAT */}
      <form onSubmit={handleSubmitRecord} className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
          <FileSpreadsheet size={16} className="text-teal-600" /> Registrar Pago, Planilla SENIAT o Tributo
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <input
            type="date"
            value={draft.date}
            onChange={e => setDraft(p => ({ ...p, date: e.target.value }))}
            className={`px-3 py-2 rounded-xl border ${input}`}
          />
          <select
            value={draft.category}
            onChange={e => setDraft(p => ({ ...p, category: e.target.value }))}
            className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`}
          >
            {FISCAL_CATEGORIES.map(c => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Concepto (opcional, auto-completa)"
            value={draft.description}
            onChange={e => setDraft(p => ({ ...p, description: e.target.value }))}
            className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`}
          />
          <div className="flex gap-1.5">
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto"
              value={draft.amount}
              onChange={e => setDraft(p => ({ ...p, amount: e.target.value }))}
              className={`flex-1 min-w-0 px-2.5 py-2 rounded-xl border font-mono ${input}`}
            />
            <select
              value={draft.currency}
              onChange={e => setDraft(p => ({ ...p, currency: e.target.value }))}
              className={`px-2 py-2 rounded-xl border font-bold ${input}`}
            >
              <option value="BS">Bs</option>
              <option value="USD">$</option>
              <option value="EUR">€</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <input
            type="text"
            placeholder="RIF (ej. G-20000303-0)"
            value={draft.rif}
            onChange={e => setDraft(p => ({ ...p, rif: e.target.value.toUpperCase() }))}
            className={`px-3 py-2 rounded-xl border font-mono ${input}`}
          />
          <input
            type="text"
            placeholder="N° Planilla SENIAT"
            value={draft.planilla_ref}
            onChange={e => setDraft(p => ({ ...p, planilla_ref: e.target.value }))}
            className={`px-3 py-2 rounded-xl border font-mono ${input}`}
          />
          <input
            type="text"
            placeholder="N° Factura (si aplica)"
            value={draft.invoice_number}
            onChange={e => setDraft(p => ({ ...p, invoice_number: e.target.value }))}
            className={`px-3 py-2 rounded-xl border font-mono ${input}`}
          />
          <input
            type="text"
            placeholder="N° Control"
            value={draft.control_number}
            onChange={e => setDraft(p => ({ ...p, control_number: e.target.value }))}
            className={`px-3 py-2 rounded-xl border font-mono ${input}`}
          />
          <select
            value={draft.iva_rate}
            onChange={e => setDraft(p => ({ ...p, iva_rate: Number(e.target.value) }))}
            className={`px-3 py-2 rounded-xl border ${input}`}
          >
            <option value={0}>Sin desglose IVA (0%)</option>
            <option value={16}>Con IVA 16% (General)</option>
            <option value={8}>Con IVA 8% (Reducida)</option>
          </select>
          <select
            value={draft.status}
            onChange={e => setDraft(p => ({ ...p, status: e.target.value }))}
            className={`px-3 py-2 rounded-xl border ${input}`}
          >
            <option value="pagado">Pagado</option>
            <option value="pendiente">Pendiente por pagar</option>
            <option value="por_declarar">Por declarar</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {draft.iva_rate > 0 && (
              <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={draft.amount_includes_iva}
                  onChange={e => setDraft(p => ({ ...p, amount_includes_iva: e.target.checked }))}
                  className="accent-teal-600"
                />
                <span>El monto ya incluye IVA</span>
              </label>
            )}
            <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.include_igtf}
                onChange={e => setDraft(p => ({ ...p, include_igtf: e.target.checked }))}
                className="accent-teal-600"
              />
              <span>+ IGTF 3% (divisas)</span>
            </label>
            {Number(draft.amount) > 0 && (
              <span className={`font-mono text-[11px] px-2.5 py-1 rounded-lg border ${sub}`}>
                Total: <b>{fmtUsd(previewBreakdown.totalUsd)}</b>
                {usdRate > 0 ? ` · ${fmtBs(previewBreakdown.totalBs)}` : ''}
                {draft.iva_rate > 0 ? ` (Base ${fmtUsd(previewBreakdown.baseUsd)} + IVA ${fmtUsd(previewBreakdown.ivaUsd)})` : ''}
                {draft.include_igtf ? ` + IGTF ${fmtUsd(previewBreakdown.igtfUsd)}` : ''}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus size={14} /> Guardar Registro Fiscal
          </button>
        </div>
      </form>

      {/* Lista 1: Obligaciones y Pagos Fiscales / SENIAT del mes */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm uppercase tracking-wider">
            Declaraciones y Pagos SENIAT ({financeTotals.fiscalRows.length})
          </h3>
          <span className={`text-xs font-mono font-bold ${muted}`}>
            Total: {fmtUsd(financeTotals.fiscalDirectTotalUsd)}
            {usdRate > 0 ? ` · ${fmtBs(financeTotals.fiscalDirectTotalUsd * usdRate)}` : ''}
          </span>
        </div>

        {financeTotals.fiscalRows.length === 0 ? (
          <p className={`text-xs py-6 text-center ${muted}`}>
            No hay pagos ni declaraciones SENIAT registrados en {selectedMonth}. Registra uno arriba para llevar tu control fiscal.
          </p>
        ) : (
          <div className="space-y-2">
            {financeTotals.fiscalRows.map(x => {
              const meta = getCategoryMeta(x.category);
              const Icon = meta.icon;
              const fi = x.fiscal_invoice || {};
              return (
                <div key={x.id} className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${sub}`}>
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white" style={{ backgroundColor: meta.color }}>
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs">{x.description}</span>
                        <button
                          type="button"
                          onClick={() => onToggleExpenseStatus(x.id, x.status === 'pagado' ? 'pendiente' : 'pagado')}
                          title="Clic para cambiar entre Pagado y Pendiente"
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase cursor-pointer ${
                            x.status === 'pagado'
                              ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                          }`}
                        >
                          {x.status === 'por_declarar' ? 'Por declarar' : x.status}
                        </button>
                      </div>
                      <p className={`text-[11px] font-mono ${muted}`}>
                        {x.date} · {meta.label}
                        {fi.rif ? ` · RIF ${fi.rif}` : ''}
                        {fi.planilla_ref ? ` · Planilla ${fi.planilla_ref}` : ''}
                        {fi.invoice_number ? ` · Fact. ${fi.invoice_number}` : ''}
                        {fi.control_number ? ` · Ctrl ${fi.control_number}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono">
                      <div className="text-xs font-black">{fmtUsd(x.amount_usd)}</div>
                      {x.amount_bs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(x.amount_bs)}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(x.id)}
                      className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-500/15 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista 2: Facturas con IVA Crédito Fiscal provenientes de Gastos Operativos */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-2.5 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-2">
            <Receipt size={15} className="text-blue-500" />
            Facturas con IVA Crédito Fiscal ({financeTotals.creditInvoiceRows.length})
          </h3>
          <span className="text-xs font-mono font-black text-blue-500">
            Crédito total: {fmtUsd(financeTotals.ivaCreditUsd)}
          </span>
        </div>
        {financeTotals.creditInvoiceRows.length === 0 ? (
          <p className={`text-[11px] py-3 ${muted}`}>
            Cuando registres un gasto en <b>Gastos e Imprevistos</b> (uniformes, gasolina, taller, publicidad) marcando la opción <b>"¿Incluye factura fiscal (IVA)?"</b>, aparecerá aquí automáticamente sin duplicar el gasto.
          </p>
        ) : (
          <div className="space-y-1.5">
            {financeTotals.creditInvoiceRows.map(x => {
              const fi = x.fiscal_invoice || {};
              return (
                <div key={x.id} className={`border rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
                  <div className="min-w-0">
                    <p className="font-bold truncate">{x.description}</p>
                    <p className={`text-[10px] font-mono ${muted}`}>
                      {x.date} · {getCategoryMeta(x.category).label}
                      {fi.rif ? ` · ${fi.rif}` : ''}
                      {fi.invoice_number ? ` · Fact. ${fi.invoice_number}` : ''}
                      {fi.control_number ? ` · Ctrl ${fi.control_number}` : ''}
                    </p>
                  </div>
                  <div className="text-right font-mono text-[11px]">
                    <span className={muted}>Base {fmtUsd(fi.base_usd)} + </span>
                    <b className="text-blue-500">IVA {fi.iva_rate}%: {fmtUsd(fi.iva_usd)}</b>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

