import React, { useState, useEffect } from 'react';
import {
  X, ShieldCheck, FileJson, Printer, Download, Loader2,
  CheckCircle2, AlertTriangle, Info, FileSpreadsheet
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  collectAgencyLegalBundle,
  downloadAgencyFullBackupJson,
  downloadBatchCsvExports,
  printAgencyLegalDossierPdf
} from '../services/agencyLegalExportService';

export default function AgencyLegalExportModal({ open, onClose, agency, selectedMonth, isDark = false }) {
  const [loading, setLoading] = useState(false);
  const [bundle, setBundle] = useState(null);

  useEffect(() => {
    if (!open || !agency?.id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const b = await collectAgencyLegalBundle(agency, selectedMonth);
        if (!cancelled) setBundle(b);
      } catch (e) {
        if (!cancelled) toast.error(e.message || 'No se pudo generar el expediente.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, agency, selectedMonth]);

  if (!open) return null;

  const card = isDark ? 'bg-[#161B22] border-[#30363D] text-[#E6EDF3]' : 'bg-white border-[#D0D7DE] text-[#1F2328]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const okCount = bundle ? bundle.legalChecklist.filter(i => i.status === 'ok').length : 0;
  const totalCheck = bundle ? bundle.legalChecklist.length : 10;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`border rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden ${card}`}>
        {/* Header */}
        <div className={`p-5 border-b flex items-center justify-between gap-3 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div>
            <h2 className="font-black text-base flex items-center gap-2">
              <ShieldCheck size={20} className="text-teal-600" />
              Expediente Legal &amp; Exportación Total
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              {agency?.name} · Período <b>{selectedMonth}</b> · Cumplimiento Venezuela (SENIAT, IPOSTEL, INTT, LOCAPTEM)
            </p>
          </div>
          <button type="button" onClick={onClose} className={`p-1.5 rounded-lg cursor-pointer ${muted}`}>
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading || !bundle ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 size={28} className="animate-spin mx-auto text-teal-600" />
              <p className={`text-xs font-bold ${muted}`}>Recopilando datos operativos, contables y legales...</p>
            </div>
          ) : (
            <>
              {/* Resumen de contenido */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className={`border rounded-xl p-3 ${sub}`}>
                  <span className={`block text-[9px] font-bold uppercase ${muted}`}>Viajes / Pedidos</span>
                  <span className="font-mono font-black text-base">{bundle.counts.delivered} / {bundle.counts.orders}</span>
                </div>
                <div className={`border rounded-xl p-3 ${sub}`}>
                  <span className={`block text-[9px] font-bold uppercase ${muted}`}>Flota</span>
                  <span className="font-mono font-black text-base">{bundle.counts.drivers}</span>
                </div>
                <div className={`border rounded-xl p-3 ${sub}`}>
                  <span className={`block text-[9px] font-bold uppercase ${muted}`}>Gastos / Tickets</span>
                  <span className="font-mono font-black text-base">{bundle.counts.expenses} / {bundle.counts.tickets}</span>
                </div>
                <div className={`border rounded-xl p-3 ${sub}`}>
                  <span className={`block text-[9px] font-bold uppercase ${muted}`}>Checklist Legal</span>
                  <span className="font-mono font-black text-base text-teal-600">{okCount}/{totalCheck}</span>
                </div>
              </div>

              {/* 3 botones de exportación */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      printAgencyLegalDossierPdf(bundle);
                      toast.success('Expediente Legal listo para imprimir o guardar PDF.');
                    } catch (e) { toast.error(e.message); }
                  }}
                  className="p-3.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={18} />
                  <span>Expediente Legal (PDF)</span>
                  <span className="text-[10px] opacity-85 font-normal">Horizontal + Firmas CPC</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadAgencyFullBackupJson(bundle);
                    toast.success('Respaldo total .JSON descargado.');
                  }}
                  className="p-3.5 rounded-2xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <FileJson size={18} />
                  <span>Respaldo Total (.JSON)</span>
                  <span className="text-[10px] opacity-85 font-normal">Toda la data de tu agencia</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const files = downloadBatchCsvExports(bundle);
                    if (files.length > 0) toast.success(`Exportados ${files.length} CSV: ${files.join(', ')}.`);
                    else toast.error('No hay registros suficientes para exportar en lote.');
                  }}
                  className="p-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet size={18} />
                  <span>Lote CSV (Excel)</span>
                  <span className="text-[10px] opacity-85 font-normal">Viajes, Comercios, Flota, Tickets</span>
                </button>
              </div>

              {/* Checklist Legal Venezuela */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Download size={14} className="text-teal-600" /> Checklist de Cumplimiento Legal (Venezuela)
                </h3>
                <div className="space-y-1.5">
                  {bundle.legalChecklist.map(item => (
                    <div key={item.id} className={`border rounded-xl p-3 flex items-start justify-between gap-3 text-xs ${sub}`}>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[10px] font-black text-teal-600">{item.law}</span>
                          <span className="font-bold">{item.title}</span>
                        </div>
                        <p className={`text-[11px] ${muted}`}>{item.detail}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 inline-flex items-center gap-1 border ${
                        item.status === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                          : item.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                            : 'bg-blue-500/10 text-blue-600 border-blue-500/25'
                      }`}>
                        {item.status === 'ok' ? <CheckCircle2 size={10} /> : item.status === 'pending' ? <AlertTriangle size={10} /> : <Info size={10} />}
                        {item.status === 'ok' ? 'OK' : item.status === 'pending' ? 'Pendiente' : 'Info'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

