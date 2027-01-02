import React, { useState } from 'react';
import {
  Briefcase, Calendar, CreditCard, ShieldCheck, Save, Loader2, Plus,
  Trash2, CheckCircle2, Users, Eye, Store, DollarSign
} from 'lucide-react';
import {
  FISCAL_MODELS,
  COMMERCIAL_MODELS,
  CUTOFF_FREQUENCIES,
  DRIVER_PAYOUT_FREQUENCIES,
  WEEKDAYS,
  RATE_POLICIES,
  PAYMENT_METHODS_OPTIONS,
  previewUpcomingCutoffs,
  getCutoffFrequencyLabel
} from '../services/agencyBusinessModels';

export default function AgencyBusinessModelSettings({
  modelConfig,
  onChange,
  onSave,
  saving,
  merchants = [],
  usdRate = 0,
  isDark
}) {
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const [agDraft, setAgDraft] = useState({
    workspace_id: '',
    merchant_name: '',
    model_id: 'subscription',
    cutoff_frequency: 'weekly',
    credit_limit_usd: '',
    note: ''
  });

  const patch = (updates) => onChange(prev => ({ ...prev, ...updates }));

  const toggleCommercialModel = (modelId) => {
    onChange(prev => {
      const exists = prev.enabled_commercial_models.includes(modelId);
      if (exists && prev.enabled_commercial_models.length === 1) return prev; // Siempre al menos 1 activo
      const next = exists
        ? prev.enabled_commercial_models.filter(id => id !== modelId)
        : [...prev.enabled_commercial_models, modelId];
      const nextDefault = next.includes(prev.default_commercial_model) ? prev.default_commercial_model : next[0];
      return { ...prev, enabled_commercial_models: next, default_commercial_model: nextDefault };
    });
  };

  const togglePaymentMethod = (payId) => {
    onChange(prev => {
      const exists = prev.accepted_payments.includes(payId);
      if (exists && prev.accepted_payments.length === 1) return prev;
      const next = exists
        ? prev.accepted_payments.filter(id => id !== payId)
        : [...prev.accepted_payments, payId];
      return { ...prev, accepted_payments: next };
    });
  };

  const handleAddAgreement = (e) => {
    e.preventDefault();
    const selStore = merchants.find(m => m.id === agDraft.workspace_id);
    const name = (selStore?.name || agDraft.merchant_name || '').trim();
    if (!name) return;
    const row = {
      id: `agr-${Date.now()}`,
      workspace_id: selStore?.id || '',
      merchant_name: name,
      model_id: agDraft.model_id,
      cutoff_frequency: agDraft.cutoff_frequency,
      credit_limit_usd: agDraft.credit_limit_usd !== '' ? Number(agDraft.credit_limit_usd) : '',
      note: agDraft.note.trim()
    };
    patch({ merchant_agreements: [row, ...(modelConfig.merchant_agreements || [])] });
    setAgDraft({
      workspace_id: '',
      merchant_name: '',
      model_id: 'subscription',
      cutoff_frequency: modelConfig.cutoff_frequency,
      credit_limit_usd: '',
      note: ''
    });
  };

  const handleRemoveAgreement = (idOrIdx) => {
    patch({
      merchant_agreements: (modelConfig.merchant_agreements || []).filter((a, i) => (a.id ? a.id !== idOrIdx : i !== idOrIdx))
    });
  };

  // Simulación rápida de viaje de $2.50 para comparar Modelo A vs Modelo B
  const sampleFee = 2.50;
  const agencyPct = 100 - modelConfig.driver_pct;
  const sampleAgency = Number((sampleFee * (agencyPct / 100)).toFixed(2));
  const sampleDriver = Number((sampleFee - sampleAgency).toFixed(2));
  const sampleBase = modelConfig.fiscal_model === 'gross_freight' ? sampleFee : sampleAgency;
  const sampleIva = Number((sampleBase * 0.16).toFixed(2));

  const upcomingCutoffs = previewUpcomingCutoffs(modelConfig, undefined, 3);
  const fmtBs = (v) => `Bs. ${(Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-5">
      {/* 1. EJE FISCAL: MODELO A vs MODELO B */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={17} className="text-blue-500" /> 1. Modelo Fiscal y Operativo (SENIAT)
            </h2>
            <p className={`text-xs ${muted}`}>
              Define la base sobre la que se calcula IVA, ISLR y Patente Municipal en <b>Fórmula</b>, <b>Impuestos</b> y <b>Folio Contable</b>.
            </p>
          </div>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>Guardar Modelos</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {FISCAL_MODELS.map(m => {
            const active = modelConfig.fiscal_model === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => patch({ fiscal_model: m.id })}
                className={`text-left border-2 rounded-2xl p-4 space-y-2 transition-all cursor-pointer ${
                  active
                    ? 'border-[#2F81F7] bg-blue-500/8'
                    : isDark ? 'border-[#30363D] bg-[#1C2128]' : 'border-[#D0D7DE] bg-[#F8FAFC] hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                    active ? 'bg-[#2F81F7] text-white' : `${sub} ${muted}`
                  }`}>
                    {m.code}
                  </span>
                  {active && <CheckCircle2 size={17} className="text-[#2F81F7]" />}
                </div>
                <p className="font-black text-sm">{m.name}</p>
                <p className={`text-xs leading-relaxed ${muted}`}>{m.summary}</p>
                <p className="text-[11px] font-semibold text-teal-600">{m.taxNote}</p>
                <p className={`text-[10px] ${muted}`}><b>Ideal para:</b> {m.idealFor}</p>
              </button>
            );
          })}
        </div>

        {/* Simulación comparativa $2.50 */}
        <div className={`border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
          <span className="flex items-center gap-1.5 font-semibold">
            <DollarSign size={14} className="text-emerald-500" />
            Ejemplo con viaje de <b>${sampleFee.toFixed(2)}</b> ({modelConfig.driver_pct}% chofer = <b>${sampleDriver.toFixed(2)}</b> · {agencyPct}% agencia = <b>${sampleAgency.toFixed(2)}</b>):
          </span>
          <span className="font-mono font-bold">
            Base fiscal: <b className="text-blue-500">${sampleBase.toFixed(2)}</b> · IVA 16% est.: <b className="text-amber-600">${sampleIva.toFixed(2)}</b>
            {usdRate > 0 ? ` (${fmtBs(sampleIva * usdRate)})` : ''}
          </span>
        </div>
      </div>

      {/* 2. EJE COMERCIAL: MODELOS C, D, E, F, G (COD) */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
        <div>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Briefcase size={17} className="text-violet-500" /> 2. Modalidades Comerciales con Comercios Aliados
          </h2>
          <p className={`text-xs ${muted}`}>
            Activa todos los tratos que ofrece tu agencia y elige cuál será el <b>modelo por defecto</b> visible para los comercios.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {COMMERCIAL_MODELS.map(m => {
            const enabled = modelConfig.enabled_commercial_models.includes(m.id);
            const isDefault = modelConfig.default_commercial_model === m.id;
            return (
              <div
                key={m.id}
                className={`border rounded-2xl p-3.5 space-y-2.5 transition-all ${
                  enabled
                    ? isDark ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-emerald-500/50 bg-emerald-50/40'
                    : isDark ? 'border-[#30363D] bg-[#1C2128] opacity-75' : 'border-[#D0D7DE] bg-[#F8FAFC] opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                      enabled ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30' : `${sub} ${muted}`
                    }`}>
                      {m.code}
                    </span>
                    <p className="font-bold text-xs mt-1.5">{m.name}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => toggleCommercialModel(m.id)}
                    className="accent-emerald-600 w-4 h-4 cursor-pointer shrink-0 mt-0.5"
                    title="Activar o desactivar modalidad"
                  />
                </div>
                <p className={`text-[11px] leading-snug ${muted}`}>{m.summary}</p>

                {/* Parámetros específicos cuando está activo */}
                {enabled && m.id === 'prepaid_wallet' && (
                  <label className="flex items-center justify-between gap-2 text-[11px] pt-1">
                    <span className={muted}>Descuento prepago:</span>
                    <span className="flex items-center gap-1 font-mono font-bold">
                      <input
                        type="number"
                        min="0"
                        max="50"
                        value={modelConfig.prepaid_discount_pct}
                        onChange={e => patch({ prepaid_discount_pct: Number(e.target.value) || 0 })}
                        className={`w-14 px-1.5 py-0.5 rounded border text-right ${input}`}
                      />%
                    </span>
                  </label>
                )}
                {enabled && m.id === 'subscription' && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
                    <label>
                      <span className={muted}>Cuota $/mes</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={modelConfig.subscription_fee_usd}
                        onChange={e => patch({ subscription_fee_usd: Number(e.target.value) || 0 })}
                        className={`w-full px-1.5 py-1 rounded border font-mono ${input}`}
                      />
                    </label>
                    <label>
                      <span className={muted}>Flete pref. $</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={modelConfig.subscription_trip_fee_usd}
                        onChange={e => patch({ subscription_trip_fee_usd: Number(e.target.value) || 0 })}
                        className={`w-full px-1.5 py-1 rounded border font-mono ${input}`}
                      />
                    </label>
                  </div>
                )}
                {enabled && m.id === 'free_shipping_subsidy' && (
                  <label className="flex items-center justify-between gap-2 text-[11px] pt-1">
                    <span className={muted}>Subsidio sugerido tienda:</span>
                    <span className="flex items-center gap-1 font-mono font-bold">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={modelConfig.subsidy_default_pct}
                        onChange={e => patch({ subsidy_default_pct: Number(e.target.value) || 0 })}
                        className={`w-14 px-1.5 py-0.5 rounded border text-right ${input}`}
                      />%
                    </span>
                  </label>
                )}
                {enabled && m.id === 'cod' && (
                  <label className="flex items-center justify-between gap-2 text-[11px] pt-1">
                    <span className={muted}>Comisión recaudo COD:</span>
                    <span className="flex items-center gap-1 font-mono font-bold">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="20"
                        value={modelConfig.cod_fee_pct}
                        onChange={e => patch({ cod_fee_pct: Number(e.target.value) || 0 })}
                        className={`w-14 px-1.5 py-0.5 rounded border text-right ${input}`}
                      />%
                    </span>
                  </label>
                )}

                {enabled && (
                  <div className="pt-1 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => patch({ default_commercial_model: m.id })}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer border ${
                        isDefault
                          ? 'bg-[#2F81F7] text-white border-[#2F81F7]'
                          : `${sub} ${muted}`
                      }`}
                    >
                      {isDefault ? '★ Por defecto' : 'Marcar por defecto'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. CORTES DE PAGO CON COMERCIOS + REPARTO A MOTORIZADOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3.5 ${card}`}>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Calendar size={16} className="text-amber-500" /> 3. Ciclo de Corte con Comercios
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="sm:col-span-2">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Frecuencia de Corte / Facturación</span>
              <select
                value={modelConfig.cutoff_frequency}
                onChange={e => patch({ cutoff_frequency: e.target.value })}
                className={`w-full px-3 py-2 rounded-xl border font-semibold ${input}`}
              >
                {CUTOFF_FREQUENCIES.map(f => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </label>

            {modelConfig.cutoff_frequency === 'weekly' && (
              <>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Día de Corte (cierra semana)</span>
                  <select
                    value={modelConfig.weekly_cutoff_day}
                    onChange={e => patch({ weekly_cutoff_day: Number(e.target.value) })}
                    className={`w-full px-3 py-2 rounded-xl border ${input}`}
                  >
                    {WEEKDAYS.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
                  </select>
                </label>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Día de Pago / Cobro</span>
                  <select
                    value={modelConfig.weekly_pay_day}
                    onChange={e => patch({ weekly_pay_day: Number(e.target.value) })}
                    className={`w-full px-3 py-2 rounded-xl border ${input}`}
                  >
                    {WEEKDAYS.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
                  </select>
                </label>
              </>
            )}

            {modelConfig.cutoff_frequency === 'every_n_days' && (
              <div className="sm:col-span-2 space-y-2">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[7, 14, 15, 21, 30].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => patch({ cutoff_interval_days: n })}
                      className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                        Number(modelConfig.cutoff_interval_days) === n
                          ? 'bg-amber-600 text-white border-amber-600'
                          : `${sub} ${muted}`
                      }`}
                    >
                      Cada {n} días
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label>
                    <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Días por corte (1–90)</span>
                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={modelConfig.cutoff_interval_days ?? 15}
                      onChange={e => patch({ cutoff_interval_days: Math.min(90, Math.max(1, Number(e.target.value) || 15)) })}
                      className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                    />
                  </label>
                  <label>
                    <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Fecha de inicio del 1er corte</span>
                    <input
                      type="date"
                      value={modelConfig.cutoff_anchor_date || ''}
                      onChange={e => patch({ cutoff_anchor_date: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                    />
                  </label>
                </div>
              </div>
            )}

            {modelConfig.cutoff_frequency === 'monthly' && (
              <label className="sm:col-span-2">
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Día de inicio del corte mensual (1 = mes calendario)</span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={modelConfig.monthly_cutoff_day ?? 1}
                  onChange={e => patch({ monthly_cutoff_day: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })}
                  className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                />
              </label>
            )}

            {modelConfig.cutoff_frequency === 'custom' && (
              <>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Fecha Desde</span>
                  <input
                    type="date"
                    value={modelConfig.custom_start_date || ''}
                    onChange={e => patch({ custom_start_date: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                  />
                </label>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Fecha Hasta</span>
                  <input
                    type="date"
                    value={modelConfig.custom_end_date || ''}
                    onChange={e => patch({ custom_end_date: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                  />
                </label>
              </>
            )}

            {modelConfig.cutoff_frequency === 'daily' && (
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Hora de Cierre Diario</span>
                <input
                  type="time"
                  value={modelConfig.daily_cutoff_time}
                  onChange={e => patch({ daily_cutoff_time: e.target.value })}
                  className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                />
              </label>
            )}

            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Límite crédito / Alerta ($)</span>
              <input
                type="number"
                min="0"
                step="5"
                value={modelConfig.credit_limit_usd}
                onChange={e => patch({ credit_limit_usd: Number(e.target.value) || 0 })}
                className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
              />
            </label>
            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Días de gracia</span>
              <input
                type="number"
                min="0"
                max="15"
                value={modelConfig.grace_days}
                onChange={e => patch({ grace_days: Number(e.target.value) || 0 })}
                className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
              />
            </label>
          </div>

          <div className={`border rounded-xl p-3 space-y-1.5 text-[11px] ${sub}`}>
            <div className="font-bold text-amber-600 uppercase text-[10px] tracking-wider">
              Próximos 3 cortes calculados (sin huecos ni duplicados)
            </div>
            {upcomingCutoffs.map((c, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 font-mono">
                <span className="font-bold">
                  {idx === 0 ? 'Actual:' : idx === 1 ? 'Siguiente:' : 'Luego:'}{' '}
                  {c.startDate} → {c.endDate}
                </span>
                <span className={muted}>Pago est.: {c.payDate}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Reparto a motorizados + Tasa BCV + Cancelación */}
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3.5 ${card}`}>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Users size={16} className="text-emerald-500" /> 4. Pago a Motorizados &amp; Reglas Cambiarias
          </h2>

          <div className={`border rounded-xl p-3 space-y-2 ${sub}`}>
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Reparto estándar por viaje</span>
              <span className="font-mono text-blue-500">
                {modelConfig.driver_pct}% Motorizado · {agencyPct}% Agencia
              </span>
            </div>
            <input
              type="range"
              min="30"
              max="90"
              value={modelConfig.driver_pct}
              onChange={e => patch({ driver_pct: Number(e.target.value) })}
              className="w-full accent-[#2F81F7]"
            />
            <p className={`text-[10px] ${muted}`}>
              Se sincroniza automáticamente con <b>Fórmula &amp; Equilibrio</b>, <b>Impuestos &amp; SENIAT</b> y <b>Folio Contable</b>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Pago a Motorizados</span>
              <select
                value={modelConfig.driver_payout_frequency}
                onChange={e => patch({ driver_payout_frequency: e.target.value })}
                className={`w-full px-3 py-2 rounded-xl border ${input}`}
              >
                {DRIVER_PAYOUT_FREQUENCIES.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Recargo viaje fallido ($)</span>
              <input
                type="number"
                step="0.25"
                min="0"
                value={modelConfig.cancel_wait_fee_usd}
                onChange={e => patch({ cancel_wait_fee_usd: Number(e.target.value) || 0 })}
                className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
              />
            </label>
          </div>

          <div className="space-y-1.5 text-xs">
            <span className={`block text-[10px] font-bold uppercase ${muted}`}>Política de Tasa BCV (para liquidar en Bs.)</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RATE_POLICIES.map(rp => {
                const active = modelConfig.rate_policy === rp.id;
                return (
                  <button
                    key={rp.id}
                    type="button"
                    onClick={() => patch({ rate_policy: rp.id })}
                    className={`text-left border rounded-xl p-2.5 cursor-pointer ${
                      active ? 'border-[#2F81F7] bg-blue-500/10' : `${sub}`
                    }`}
                  >
                    <p className="font-bold text-[11px]">{rp.label}</p>
                    <p className={`text-[10px] ${muted}`}>{rp.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 5. MÉTODOS DE PAGO + CONDICIONES PÚBLICAS */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
          <CreditCard size={16} className="text-blue-500" /> 5. Métodos de Pago Aceptados &amp; Nota al Comerciante
        </h2>
        <div className="flex flex-wrap gap-2 text-xs">
          {PAYMENT_METHODS_OPTIONS.map(pm => {
            const active = modelConfig.accepted_payments.includes(pm.id);
            return (
              <button
                key={pm.id}
                type="button"
                onClick={() => togglePaymentMethod(pm.id)}
                className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : `${sub} ${muted}`
                }`}
              >
                {active ? '✓ ' : ''}{pm.label}
              </button>
            );
          })}
        </div>
        <textarea
          rows={2}
          placeholder="Nota comercial opcional visible para los comerciantes (ej. Cortes todos los domingos a las 11 PM, pago por Pago Móvil o Zelle antes del martes)."
          value={modelConfig.custom_terms_note}
          onChange={e => patch({ custom_terms_note: e.target.value })}
          className={`w-full px-3 py-2 rounded-xl border text-xs resize-none ${input}`}
        />
      </div>

      {/* 6. ACUERDOS ESPECIALES POR COMERCIO ALIADO */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Store size={16} className="text-teal-600" /> 6. Acuerdos Especiales por Comercio Aliado ({(modelConfig.merchant_agreements || []).length})
          </h2>
          <p className={`text-xs ${muted}`}>
            Opcional: asigna un trato distinto a una tienda específica (ej. Farmacia en suscripción mensual o tienda nueva en prepagado).
          </p>
        </div>

        <form onSubmit={handleAddAgreement} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
          {merchants.length > 0 ? (
            <select
              value={agDraft.workspace_id}
              onChange={e => setAgDraft(p => ({ ...p, workspace_id: e.target.value }))}
              className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`}
            >
              <option value="">Selecciona un comercio...</option>
              {merchants.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          ) : (
            <input
              type="text"
              placeholder="Nombre del comercio"
              value={agDraft.merchant_name}
              onChange={e => setAgDraft(p => ({ ...p, merchant_name: e.target.value }))}
              className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`}
            />
          )}
          <select
            value={agDraft.model_id}
            onChange={e => setAgDraft(p => ({ ...p, model_id: e.target.value }))}
            className={`px-3 py-2 rounded-xl border ${input}`}
          >
            {COMMERCIAL_MODELS.map(m => <option key={m.id} value={m.id}>{m.code} · {m.shortLabel}</option>)}
          </select>
          <select
            value={agDraft.cutoff_frequency}
            onChange={e => setAgDraft(p => ({ ...p, cutoff_frequency: e.target.value }))}
            className={`px-3 py-2 rounded-xl border ${input}`}
          >
            {CUTOFF_FREQUENCIES.map(f => <option key={f.id} value={f.id}>Corte {f.shortLabel}</option>)}
          </select>
          <input
            type="number"
            min="0"
            placeholder="Crédito $ (opc.)"
            value={agDraft.credit_limit_usd}
            onChange={e => setAgDraft(p => ({ ...p, credit_limit_usd: e.target.value }))}
            className={`px-3 py-2 rounded-xl border font-mono ${input}`}
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus size={14} /> Agregar
          </button>
        </form>

        {(modelConfig.merchant_agreements || []).length > 0 && (
          <div className="space-y-1.5">
            {modelConfig.merchant_agreements.map((a, idx) => {
              const cm = COMMERCIAL_MODELS.find(m => m.id === a.model_id);
              return (
                <div key={a.id || idx} className={`border rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">{a.merchant_name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/15 text-teal-600 border border-teal-500/30">
                      {cm ? `${cm.code} · ${cm.shortLabel}` : a.model_id}
                    </span>
                    <span className={`text-[11px] ${muted}`}>
                      Corte: <b>{getCutoffFrequencyLabel(a.cutoff_frequency)}</b>
                      {a.credit_limit_usd !== '' && a.credit_limit_usd !== undefined ? ` · Límite $${a.credit_limit_usd}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAgreement(a.id || idx)}
                    className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-500/15 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Vista previa de cómo lo verá el comerciante */}
      <div className={`border border-dashed rounded-2xl p-4 space-y-2 ${sub}`}>
        <p className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 text-blue-500">
          <Eye size={14} /> Vista previa en el panel del comerciante (Condiciones y Contacto)
        </p>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-600 font-bold">
            {FISCAL_MODELS.find(f => f.id === modelConfig.fiscal_model)?.shortLabel}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 font-bold">
            Corte {getCutoffFrequencyLabel(modelConfig.cutoff_frequency)}
          </span>
          {modelConfig.enabled_commercial_models.map(id => {
            const cm = COMMERCIAL_MODELS.find(m => m.id === id);
            return cm ? (
              <span key={id} className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 font-bold">
                {cm.code}: {cm.shortLabel}
              </span>
            ) : null;
          })}
        </div>
        <p className={`text-[11px] ${muted}`}>
          Pagos: <b>{modelConfig.accepted_payments.map(id => PAYMENT_METHODS_OPTIONS.find(p => p.id === id)?.label).filter(Boolean).join(', ')}</b>
          {' · '}Tasa: <b>{RATE_POLICIES.find(r => r.id === modelConfig.rate_policy)?.shortLabel}</b>
          {modelConfig.cancel_wait_fee_usd > 0 ? ` · Espera/retorno: $${modelConfig.cancel_wait_fee_usd.toFixed(2)}` : ''}
        </p>
      </div>
    </div>
  );
}

