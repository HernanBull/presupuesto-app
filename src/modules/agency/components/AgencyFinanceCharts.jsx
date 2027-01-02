import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceDot,
  ReferenceArea,
  LabelList,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { TrendingUp, Target, CalendarDays, Megaphone, BarChart3, PieChart as PieIcon } from 'lucide-react';
import { fmtUsd, fmtBs, fmtEur } from '../services/agencyFinanceMath';

function getChartTheme(isDark) {
  return {
    text: isDark ? '#9DA7B3' : '#59636E',
    grid: isDark ? '#262C36' : '#E5E9F0',
    tooltipBg: isDark ? '#161B22' : '#FFFFFF',
    tooltipBorder: isDark ? '#30363D' : '#D0D7DE',
    tooltipText: isDark ? '#E6EDF3' : '#1F2328',
    card: isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]',
    sub: isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]',
    muted: isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]'
  };
}

function MultiCurrencyTooltip({ active, payload, label, labelFormatter, usdRate, eurRate, incomeBaseUsd, isDark }) {
  if (!active || !payload || payload.length === 0) return null;
  const ct = getChartTheme(isDark);
  const toEurVal = (usd) => (usdRate > 0 && eurRate > 0 ? (usd * usdRate) / eurRate : 0);

  return (
    <div
      className="border rounded-xl p-2.5 shadow-lg text-xs space-y-1.5 min-w-[180px]"
      style={{ backgroundColor: ct.tooltipBg, borderColor: ct.tooltipBorder, color: ct.tooltipText }}
    >
      {label !== undefined && label !== null && (
        <p className="font-black text-[11px] border-b pb-1" style={{ borderColor: ct.tooltipBorder }}>
          {labelFormatter ? labelFormatter(label) : label}
        </p>
      )}
      {payload.map((entry, idx) => {
        const val = Number(entry.value) || 0;
        const isCurrency = entry.unit !== 'raw' && entry.dataKey !== 'perDay' && entry.dataKey !== 'carreras';
        const pct = isCurrency && incomeBaseUsd > 0 ? Math.round((val / incomeBaseUsd) * 100) : null;
        return (
          <div key={idx} className="space-y-0.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 font-semibold" style={{ color: ct.text }}>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color || '#2F81F7' }} />
                {entry.name}
              </span>
              <span className="font-mono font-black">
                {isCurrency ? fmtUsd(val) : `${val.toFixed(entry.dataKey === 'perDay' ? 1 : 0)}`}
              </span>
            </div>
            {isCurrency && (usdRate > 0 || pct !== null) && (
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono pl-3.5" style={{ color: ct.text }}>
                <span>
                  {usdRate > 0 ? fmtBs(val * usdRate) : ''}
                  {eurRate > 0 && usdRate > 0 ? ` · ${fmtEur(toEurVal(val))}` : ''}
                </span>
                {pct !== null && <span>{pct}% ing.</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Gráfica 1: Balance P&L Ejecutivo (con colores semánticos, etiquetas y estado vacío limpio)
 */
export function ProfitLossBalanceChart({
  financeTotals,
  usdRate,
  eurRate,
  isDark
}) {
  const ct = getChartTheme(isDark);
  const data = [
    {
      name: 'Ingreso',
      fullName: 'Ingreso Agencia',
      monto: Number((financeTotals?.agencyFreightIncomeUsd || 0).toFixed(2)),
      fill: '#2F81F7'
    },
    {
      name: 'Operación',
      fullName: 'Gastos Operativos',
      monto: Number((financeTotals?.operatingExpensesUsd || 0).toFixed(2)),
      fill: '#D97706'
    },
    {
      name: 'Publicidad',
      fullName: 'Publicidad & Mercadeo',
      monto: Number((financeTotals?.marketingTotalUsd || 0).toFixed(2)),
      fill: '#8B5CF6'
    },
    {
      name: 'Impuestos',
      fullName: 'IVA / SENIAT',
      monto: Number((financeTotals?.fiscalTotalUsd || 0).toFixed(2)),
      fill: '#0F766E'
    },
    {
      name: 'Utilidad Neta',
      fullName: 'Utilidad Neta Real',
      monto: Number((financeTotals?.netProfitUsd || 0).toFixed(2)),
      fill: (financeTotals?.netProfitUsd || 0) >= 0 ? '#10B981' : '#EA580C'
    }
  ];

  const hasData = data.some(d => Math.abs(d.monto) > 0);
  const maxAbs = Math.max(10, ...data.map(d => Math.abs(d.monto)));
  const minVal = Math.min(0, ...data.map(d => d.monto));
  const yDomain = [
    minVal < 0 ? Math.floor(minVal * 1.2) : 0,
    Math.ceil(maxAbs * 1.22)
  ];

  return (
    <div className={`border rounded-2xl p-5 flex flex-col ${ct.card}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <BarChart3 size={16} className="text-emerald-500" /> Balance P&amp;L del Mes (USD)
          </h2>
          <p className={`text-[11px] ${ct.muted}`}>Comparativo entre ingresos, gastos, publicidad, impuestos y ganancia real.</p>
        </div>
        {hasData && (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
            financeTotals.netProfitUsd >= 0
              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
              : 'bg-orange-500/10 text-orange-600 border-orange-500/30'
          }`}>
            Margen: {financeTotals.agencyFreightIncomeUsd > 0 ? `${financeTotals.netMarginPct.toFixed(1)}%` : '—'}
          </span>
        )}
      </div>

      {!hasData ? (
        <div className={`flex-1 min-h-[210px] rounded-xl border border-dashed flex flex-col items-center justify-center text-center p-6 gap-2 ${ct.sub}`}>
          <TrendingUp size={26} className={ct.muted} />
          <p className="text-xs font-bold">Aún no hay movimientos en este mes</p>
          <p className={`text-[11px] max-w-xs ${ct.muted}`}>
            Cuando entren carreras entregadas o registres gastos, publicidad o impuestos SENIAT, verás tu balance real con etiquetas en USD y Bs.
          </p>
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 22, right: 8, left: -6, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: ct.text, fontSize: 11, fontWeight: 700 }} axisLine={{ stroke: ct.grid }} tickLine={false} />
              <YAxis
                domain={yDomain}
                tick={{ fill: ct.text, fontSize: 11 }}
                tickFormatter={(v) => `$${v}`}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine y={0} stroke={ct.text} strokeWidth={1.2} />
              <Tooltip
                cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
                content={
                  <MultiCurrencyTooltip
                    usdRate={usdRate}
                    eurRate={eurRate}
                    incomeBaseUsd={financeTotals.agencyFreightIncomeUsd}
                    isDark={isDark}
                    labelFormatter={(lbl) => data.find(d => d.name === lbl)?.fullName || lbl}
                  />
                }
              />
              <Bar dataKey="monto" name="Monto" radius={[7, 7, 2, 2]} maxBarSize={54}>
                {data.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
                <LabelList
                  dataKey="monto"
                  position="top"
                  formatter={(v) => `$${Number(v || 0).toFixed(0)}`}
                  style={{ fill: ct.text, fontSize: 10, fontWeight: 700 }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/**
 * Gráfica 2: Curva Ejecutiva de Punto de Equilibrio (Ingresos acumulados vs Costos + Impuestos)
 */
export function BreakEvenCurveChart({
  curveData,
  breakEvenTrips,
  currentTrips,
  totalExpensesUsd,
  projectedTripsMonth,
  projectedIncomeUsd,
  breakEvenProgressPct,
  daysInMonth,
  elapsedDays,
  usdRate,
  eurRate,
  isDark
}) {
  const ct = getChartTheme(isDark);
  const crossY = Number((totalExpensesUsd || 0).toFixed(2));
  const covered = currentTrips >= breakEvenTrips;

  return (
    <div className={`border rounded-2xl p-5 space-y-3 ${ct.card}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Target size={16} className="text-blue-500" /> Curva de Punto de Equilibrio
          </h2>
          <p className={`text-[11px] ${ct.muted}`}>
            Muestra en qué carrera exacta cubres tus costos, publicidad e impuestos y empiezas a ganar.
          </p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
          covered
            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
            : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
        }`}>
          {totalExpensesUsd === 0
            ? 'Sin gastos aún'
            : covered
              ? `✓ Equilibrio superado (${breakEvenProgressPct}%)`
              : `Progreso: ${breakEvenProgressPct}% (${currentTrips}/${breakEvenTrips})`}
        </span>
      </div>

      {/* Barra de progreso */}
      <div className="space-y-1.5">
        <div className={`h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-[#0D1117]' : 'bg-[#E5E9F0]'}`}>
          <div
            className={`h-full rounded-full transition-all duration-500 ${covered ? 'bg-emerald-500' : 'bg-[#2F81F7]'}`}
            style={{ width: `${Math.min(100, Math.max(0, breakEvenProgressPct))}%` }}
          />
        </div>
        <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${ct.muted}`}>
          <span>
            Ritmo actual (día {elapsedDays}/{daysInMonth}): <b className="font-mono">{(currentTrips / Math.max(1, elapsedDays)).toFixed(1)}</b> carreras/día
          </span>
          <span>
            Proyección cierre de mes: <b className="font-mono text-blue-500">{projectedTripsMonth} carreras</b> ({fmtUsd(projectedIncomeUsd)})
          </span>
        </div>
      </div>

      <div className="h-56 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={curveData?.data || []} margin={{ top: 14, right: 16, left: -6, bottom: 4 }}>
            <defs>
              <linearGradient id="axonIncomeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2F81F7" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#2F81F7" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
            <XAxis
              dataKey="trips"
              type="number"
              domain={[0, curveData?.maxTrips || 10]}
              tick={{ fill: ct.text, fontSize: 11 }}
              tickFormatter={(v) => `${v}`}
              label={{ value: 'Carreras del mes', position: 'insideBottomRight', offset: -2, fill: ct.text, fontSize: 10 }}
            />
            <YAxis
              tick={{ fill: ct.text, fontSize: 11 }}
              tickFormatter={(v) => `$${v}`}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              content={
                <MultiCurrencyTooltip
                  usdRate={usdRate}
                  eurRate={eurRate}
                  isDark={isDark}
                  labelFormatter={(v) => `Escenario: ${v} carreras`}
                />
              }
            />
            <Area
              type="monotone"
              dataKey="ingreso"
              name="Ingreso Agencia"
              stroke="#2F81F7"
              strokeWidth={2.5}
              fill="url(#axonIncomeGrad)"
            />
            <Line
              type="monotone"
              dataKey="costos"
              name="Costos + Impuestos"
              stroke="#D97706"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
            />
            {currentTrips > 0 && (
              <ReferenceLine
                x={currentTrips}
                stroke="#10B981"
                strokeWidth={1.8}
                strokeDasharray="3 3"
                label={{ value: `Hoy: ${currentTrips}`, position: 'top', fill: '#10B981', fontSize: 10, fontWeight: 700 }}
              />
            )}
            {breakEvenTrips > 0 && totalExpensesUsd > 0 && breakEvenTrips <= (curveData?.maxTrips || 10) && (
              <ReferenceDot
                x={breakEvenTrips}
                y={crossY}
                r={6}
                fill="#D97706"
                stroke="#FFFFFF"
                strokeWidth={2}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * Gráfica 3: Tendencia diaria del mes con franjas de campañas publicitarias activas
 */
export function DailyTrendChart({
  trend,
  usdRate,
  eurRate,
  isDark
}) {
  const ct = getChartTheme(isDark);
  const { series = [], campaignBands = [], hasActivity = false } = trend || {};

  return (
    <div className={`border rounded-2xl p-5 space-y-3 ${ct.card}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <CalendarDays size={16} className="text-violet-500" /> Tendencia Diaria del Mes
          </h2>
          <p className={`text-[11px] ${ct.muted}`}>
            Ingresos diarios vs. gastos/impuestos. Las franjas violetas marcan días con campañas activas.
          </p>
        </div>
        {campaignBands.length > 0 && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/10 text-violet-600 border border-violet-500/30">
            {campaignBands.length} campaña(s) resaltada(s)
          </span>
        )}
      </div>

      {!hasActivity && campaignBands.length === 0 ? (
        <div className={`h-44 rounded-xl border border-dashed flex flex-col items-center justify-center text-center p-4 gap-1.5 ${ct.sub}`}>
          <CalendarDays size={22} className={ct.muted} />
          <p className="text-xs font-bold">Sin actividad diaria registrada en este mes</p>
          <p className={`text-[11px] ${ct.muted}`}>Al completar carreras o registrar gastos aparecerá la evolución día por día.</p>
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 10, right: 10, left: -8, bottom: 2 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
              {campaignBands.map(b => (
                <ReferenceArea
                  key={b.id}
                  x1={b.x1}
                  x2={b.x2}
                  fill="#8B5CF6"
                  fillOpacity={0.12}
                  ifOverflow="extendDomain"
                />
              ))}
              <XAxis dataKey="day" tick={{ fill: ct.text, fontSize: 10 }} axisLine={{ stroke: ct.grid }} tickLine={false} />
              <YAxis tick={{ fill: ct.text, fontSize: 10 }} tickFormatter={(v) => `$${v}`} axisLine={false} tickLine={false} />
              <Tooltip
                content={
                  <MultiCurrencyTooltip
                    usdRate={usdRate}
                    eurRate={eurRate}
                    isDark={isDark}
                    labelFormatter={(d) => `Día ${d}`}
                  />
                }
              />
              <Bar dataKey="gastos" name="Gastos Oper." stackId="out" fill="#D97706" radius={[0, 0, 0, 0]} maxBarSize={14} />
              <Bar dataKey="fiscal" name="IVA / SENIAT" stackId="out" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={14} />
              <Line type="monotone" dataKey="ingreso" name="Ingreso Agencia" stroke="#2F81F7" strokeWidth={2.4} dot={{ r: 2 }} activeDot={{ r: 5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/**
 * Gráfica 4: Donut de Distribución (6 áreas incluyendo Impuestos & SENIAT) + tabla compacta
 */
export function ExpensesDonutPanel({ distribution, usdRate, isDark }) {
  const ct = getChartTheme(isDark);
  const { items = [], totalAll = 0 } = distribution || {};

  return (
    <div className={`border rounded-2xl p-5 space-y-3 ${ct.card}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
          <PieIcon size={16} className="text-amber-500" /> Distribución de Salidas e Impuestos
        </h2>
        <span className="text-xs font-mono font-black">{fmtUsd(totalAll)}</span>
      </div>

      {items.length === 0 ? (
        <div className={`h-44 rounded-xl border border-dashed flex flex-col items-center justify-center text-center p-4 gap-1.5 ${ct.sub}`}>
          <PieIcon size={22} className={ct.muted} />
          <p className="text-xs font-bold">Sin gastos ni impuestos este mes</p>
          <p className={`text-[11px] ${ct.muted}`}>Registra uniformes, gasolina, campañas o pagos SENIAT para ver su peso porcentual.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5 h-56 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={items}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={2}
                >
                  {items.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v) => [fmtUsd(v), 'Monto']}
                  contentStyle={{
                    backgroundColor: ct.tooltipBg,
                    borderColor: ct.tooltipBorder,
                    borderRadius: '10px',
                    fontSize: '12px'
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className={`text-[9px] font-bold uppercase ${ct.muted}`}>Total</span>
              <span className="font-mono font-black text-base">{fmtUsd(totalAll)}</span>
            </div>
          </div>

          <div className="md:col-span-7 space-y-2">
            {items.map(item => (
              <div key={item.id} className={`border rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${ct.sub}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="font-bold truncate">{item.name}</span>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-black">
                    {fmtUsd(item.value)} <span className={`text-[10px] font-bold ${ct.muted}`}>({item.pct}%)</span>
                  </div>
                  {usdRate > 0 && <div className={`text-[10px] ${ct.muted}`}>{fmtBs(item.value * usdRate)}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Gráfica 5: Comparativas de Publicidad & ROI
 */
export function MarketingRoiCharts({ campaignsWithRoi = [], baselineOrdersPerDay = 0, usdRate, eurRate, isDark }) {
  const ct = getChartTheme(isDark);
  if (!campaignsWithRoi.length) return null;

  const data = campaignsWithRoi.map(c => ({
    name: c.name.length > 16 ? `${c.name.slice(0, 14)}…` : c.name,
    fullName: c.name,
    inversion: Number((Number(c.budget_usd) || 0).toFixed(2)),
    ingreso: Number((Number(c.agencyGainUsd) || 0).toFixed(2)),
    perDay: Number((Number(c.perDay) || 0).toFixed(2))
  }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-2 ${ct.card}`}>
        <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-2">
          <Megaphone size={15} className="text-violet-500" /> Inversión vs. Ingreso Agencia (USD)
        </h3>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 14, right: 8, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: ct.text, fontSize: 10 }} axisLine={{ stroke: ct.grid }} tickLine={false} />
              <YAxis tick={{ fill: ct.text, fontSize: 10 }} tickFormatter={(v) => `$${v}`} axisLine={false} tickLine={false} />
              <Tooltip
                content={
                  <MultiCurrencyTooltip
                    usdRate={usdRate}
                    eurRate={eurRate}
                    isDark={isDark}
                    labelFormatter={(lbl) => data.find(d => d.name === lbl)?.fullName || lbl}
                  />
                }
              />
              <Bar dataKey="inversion" name="Inversión" fill="#8B5CF6" radius={[5, 5, 0, 0]} maxBarSize={28} />
              <Bar dataKey="ingreso" name="Ingreso Agencia" fill="#10B981" radius={[5, 5, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={`border rounded-2xl p-4 sm:p-5 space-y-2 ${ct.card}`}>
        <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-2">
          <TrendingUp size={15} className="text-blue-500" /> Pedidos/Día vs. Promedio Base
        </h3>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 14, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: ct.text, fontSize: 10 }} axisLine={{ stroke: ct.grid }} tickLine={false} />
              <YAxis tick={{ fill: ct.text, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                content={
                  <MultiCurrencyTooltip
                    isDark={isDark}
                    labelFormatter={(lbl) => data.find(d => d.name === lbl)?.fullName || lbl}
                  />
                }
              />
              {baselineOrdersPerDay > 0 && (
                <ReferenceLine
                  y={Number(baselineOrdersPerDay.toFixed(2))}
                  stroke="#D97706"
                  strokeDasharray="5 4"
                  label={{ value: `Base: ${baselineOrdersPerDay.toFixed(1)}`, position: 'insideTopRight', fill: '#D97706', fontSize: 10, fontWeight: 700 }}
                />
              )}
              <Bar dataKey="perDay" name="Pedidos / día" fill="#2F81F7" radius={[5, 5, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

