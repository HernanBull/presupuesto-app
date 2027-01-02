import React, { useRef, useState } from 'react';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import {
  X, Copy, Check, Download, Printer, MessageCircle,
  RefreshCw, ShieldCheck, Clock, Loader2, Sparkles, Lock
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getRoleMeta, getRoleBadgeClass } from '../services/agencyRoles';
import { buildAgencyInviteUrl, buildAgencyInviteWhatsAppUrl } from '../services/agencyTeamService';

const EXPIRY_OPTIONS = [
  { hours: 24, label: '24 horas' },
  { hours: 72, label: '3 días' },
  { hours: 168, label: '7 días' },
  { hours: 720, label: '30 días' }
];

export default function AgencyMemberQrModal({
  isOpen,
  onClose,
  agency,
  member,
  inviteToken,
  inviteExpiresAt,
  inviteMode = 'set_password',
  isDark = false,
  onRegenerate,
  regenerating = false
}) {
  const [copied, setCopied] = useState(false);
  const [regenMode, setRegenMode] = useState(inviteMode || 'set_password');
  const [regenHours, setRegenHours] = useState(168);
  const canvasWrapRef = useRef(null);
  const svgWrapRef = useRef(null);

  if (!isOpen || !member) return null;

  const roleMeta = getRoleMeta(member.role);
  const inviteUrl = inviteToken ? buildAgencyInviteUrl(inviteToken) : '';
  const hasToken = Boolean(inviteToken && inviteUrl);
  const expiryText = inviteExpiresAt
    ? new Date(inviteExpiresAt).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Sin vencimiento activo';

  const cardBg = isDark ? 'bg-[#161B22] border-[#30363D] text-[#E6EDF3]' : 'bg-white border-[#D0D7DE] text-[#1F2328]';
  const subBg = isDark ? 'bg-[#0D1117] border-[#30363D]' : 'bg-[#F6F8FA] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success('Enlace copiado al portapapeles.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('No se pudo copiar automáticamente.');
    }
  };

  const handleDownloadPng = () => {
    const canvas = canvasWrapRef.current?.querySelector('canvas');
    if (!canvas) {
      toast.error('No se pudo preparar la imagen PNG.');
      return;
    }
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    const safeName = String(member.full_name || 'trabajador').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `qr-acceso-${safeName}.png`;
    a.click();
    toast.success('QR descargado en PNG.');
  };

  const handlePrintCard = () => {
    const svgEl = svgWrapRef.current?.querySelector('svg');
    if (!svgEl || !inviteUrl) {
      toast.error('Genera un QR activo antes de imprimir el carnet.');
      return;
    }
    const svgMarkup = new XMLSerializer().serializeToString(svgEl);
    const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
    const modeLabel = inviteMode === 'quick_qr' ? 'Acceso rápido por QR' : 'Activación con contraseña propia';

    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Carnet de Acceso - ${esc(member.full_name)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #f6f8fa; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
  .badge { width: 340px; background: #ffffff; border: 2px solid #d0d7de; border-radius: 20px; padding: 26px 24px; text-align: center; box-shadow: 0 8px 24px rgba(15,23,42,0.08); }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #0969da; margin-bottom: 4px; }
  .agency { font-size: 18px; font-weight: 900; color: #1f2328; margin: 0 0 14px; }
  .qr-box { display: inline-flex; padding: 14px; background: #ffffff; border: 1px solid #d0d7de; border-radius: 16px; margin-bottom: 14px; }
  .qr-box svg { width: 200px; height: 200px; }
  .name { font-size: 17px; font-weight: 800; color: #1f2328; margin: 4px 0; }
  .role { display: inline-block; font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: 999px; background: #eaf2ff; color: #0969da; border: 1px solid #b6d4fe; margin: 4px 0 8px; }
  .email { font-size: 12px; color: #59636e; font-family: monospace; margin: 0 0 12px; word-break: break-all; }
  .meta { font-size: 11px; color: #59636e; border-top: 1px dashed #d0d7de; padding-top: 10px; line-height: 1.5; }
  @media print { body { background: #fff; padding: 0; } .badge { box-shadow: none; } }
</style>
</head>
<body>
  <div class="badge">
    <div class="brand">AxonMarket · Portal de Agencia</div>
    <h1 class="agency">${esc(agency?.name || 'Agencia de Delivery')}</h1>
    <div class="qr-box">${svgMarkup}</div>
    <div class="name">${esc(member.full_name)}</div>
    <div class="role">${esc(roleMeta.label)}</div>
    <p class="email">${esc(member.email)}</p>
    <div class="meta">
      <div><strong>Modo:</strong> ${esc(modeLabel)}</div>
      <div><strong>Válido hasta:</strong> ${esc(expiryText)}</div>
      <div style="margin-top:6px;">Escanea con la cámara del teléfono para ingresar.</div>
    </div>
  </div>
  <script>setTimeout(() => window.print(), 250);</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=480,height=680');
    if (!win) {
      toast.error('Permite ventanas emergentes para imprimir el carnet.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const waUrl = hasToken
    ? buildAgencyInviteWhatsAppUrl({
        phone: member.phone,
        agencyName: agency?.name,
        memberName: member.full_name,
        role: member.role,
        inviteUrl,
        inviteMode,
        expiresAt: inviteExpiresAt
      })
    : '#';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col ${cardBg}`}>
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div className="min-w-0">
            <h2 className="font-black text-base leading-tight flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#2F81F7] shrink-0" />
              <span className="truncate">Código QR y Enlace de Acceso</span>
            </h2>
            <p className={`text-xs truncate mt-0.5 ${muted}`}>
              {member.full_name} · {member.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl border cursor-pointer transition-colors ${subBg}`}
            title="Cerrar"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${getRoleBadgeClass(member.role, isDark)}`}>
              {roleMeta.label}
            </span>
            <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border flex items-center gap-1 ${subBg}`}>
              {inviteMode === 'quick_qr' ? (
                <>
                  <Sparkles size={12} className="text-emerald-500" />
                  <span>Acceso rápido (1 escaneo)</span>
                </>
              ) : (
                <>
                  <Lock size={12} className="text-[#2F81F7]" />
                  <span>Crea su contraseña</span>
                </>
              )}
            </span>
          </div>

          {hasToken ? (
            <>
              {/* QR visual */}
              <div className="flex flex-col items-center">
                <div
                  ref={svgWrapRef}
                  className="bg-white p-4 rounded-2xl border-2 border-[#D0D7DE] shadow-xs"
                >
                  <QRCodeSVG
                    value={inviteUrl}
                    size={210}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                {/* Canvas oculto para descarga PNG limpia con margen */}
                <div ref={canvasWrapRef} className="hidden" aria-hidden="true">
                  <QRCodeCanvas
                    value={inviteUrl}
                    size={512}
                    level="H"
                    includeMargin
                  />
                </div>
                <p className={`text-[11px] font-medium flex items-center gap-1.5 mt-2.5 ${muted}`}>
                  <Clock size={12} />
                  <span>Válido hasta: <strong className={isDark ? 'text-[#E6EDF3]' : 'text-[#1F2328]'}>{expiryText}</strong></span>
                </p>
                <p className="text-[11px] text-amber-600 dark:text-amber-400 text-center mt-1">
                  Por seguridad, este código se muestra una sola vez en claro. Descárgalo o compártelo ahora.
                </p>
              </div>

              {/* Enlace copiable */}
              <div className={`p-3 rounded-2xl border space-y-2 ${subBg}`}>
                <label className={`text-[10px] font-black uppercase tracking-wider block ${muted}`}>
                  Enlace único de acceso
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs font-mono ${isDark ? 'bg-[#161B22] border-[#30363D] text-[#E6EDF3]' : 'bg-white border-[#D0D7DE] text-[#1F2328]'}`}
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3.5 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* Botones de acción */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle size={15} />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${subBg}`}
                >
                  <Download size={15} />
                  <span>Descargar PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintCard}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${subBg}`}
                >
                  <Printer size={15} />
                  <span>Imprimir Carnet</span>
                </button>
              </div>
            </>
          ) : (
            <div className={`p-5 rounded-2xl border text-center space-y-2 ${subBg}`}>
              <p className="text-sm font-bold">Este trabajador no tiene un QR visible en esta sesión</p>
              <p className={`text-xs ${muted}`}>
                Por seguridad solo guardamos el hash cifrado del QR en el servidor. Genera uno nuevo abajo para obtener un enlace y código QR frescos (el anterior quedará invalidado al instante).
              </p>
            </div>
          )}

          {/* Regenerar QR */}
          {onRegenerate && (
            <div className={`p-4 rounded-2xl border space-y-3 ${subBg}`}>
              <p className={`text-[11px] font-black uppercase tracking-wider ${muted}`}>
                {hasToken ? 'Reemplazar QR (invalida el anterior)' : 'Generar nuevo código QR'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={regenMode}
                  onChange={e => setRegenMode(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${isDark ? 'bg-[#161B22] border-[#30363D] text-[#E6EDF3]' : 'bg-white border-[#D0D7DE] text-[#1F2328]'}`}
                >
                  <option value="set_password">Crear contraseña propia (recomendado)</option>
                  <option value="quick_qr">Acceso rápido directo (1 escaneo)</option>
                </select>
                <select
                  value={regenHours}
                  onChange={e => setRegenHours(Number(e.target.value))}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${isDark ? 'bg-[#161B22] border-[#30363D] text-[#E6EDF3]' : 'bg-white border-[#D0D7DE] text-[#1F2328]'}`}
                >
                  {EXPIRY_OPTIONS.map(o => (
                    <option key={o.hours} value={o.hours}>Vence en {o.label}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={regenerating || !member.is_active}
                onClick={() => onRegenerate(member, regenMode, regenHours)}
                className="w-full py-2.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {regenerating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                <span>{hasToken ? 'Regenerar Código QR' : 'Generar QR y Enlace'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
