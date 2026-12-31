import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, X, Mic, Image as ImageIcon } from 'lucide-react';
import { fmtAudioDuration } from './DriverChatComposer';

function AudioBubblePlayer({ src, durationSec, isMine, isDark }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(Number(durationSec) || 0);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setCurrent(a.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
    };
    const onEnd = () => { setPlaying(false); setCurrent(0); };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('ended', onEnd);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('ended', onEnd);
    };
  }, [src]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      a.playbackRate = rate;
      a.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seek = (e) => {
    const a = audioRef.current;
    if (!a || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    a.currentTime = pct * duration;
    setCurrent(pct * duration);
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] sm:min-w-[230px] py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={toggle}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
          isMine ? 'bg-white/20 text-white' : 'bg-[#2F81F7] text-white'
        }`}
      >
        {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div
          onClick={seek}
          className={`h-1.5 rounded-full overflow-hidden cursor-pointer ${
            isMine ? 'bg-white/25' : isDark ? 'bg-[#30363D]' : 'bg-[#D0D7DE]'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all ${isMine ? 'bg-white' : 'bg-[#2F81F7]'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className={`flex items-center justify-between text-[10px] font-mono ${isMine ? 'text-white/80' : isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]'}`}>
          <span className="flex items-center gap-1">
            <Mic size={10} /> {fmtAudioDuration(playing ? current : duration)}
          </span>
          <button
            type="button"
            onClick={cycleRate}
            className="px-1.5 py-0.2 rounded bg-black/15 font-bold cursor-pointer"
          >
            {rate}x
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DriverChatThread({
  replies = [],
  viewerRole = 'driver', // 'driver' | 'supervisor'
  isDark = true,
  initialMessage = null
}) {
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [replies.length]);

  const fmtTime = (iso) => {
    if (!iso) return '';
    return new Date(iso).toLocaleString('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const otherBubble = isDark
    ? 'bg-[#1C2128] border-[#30363D] text-[#E6EDF3]'
    : 'bg-[#F3F4F6] border-[#D0D7DE] text-[#1F2328]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  // Si no hay respuestas aún pero el ticket tiene texto inicial, mostrarlo como primera burbuja
  const showInitial = Boolean(initialMessage && initialMessage.message);

  return (
    <div className="space-y-2.5 max-h-[380px] overflow-y-auto px-1 py-1">
      {showInitial && (
        <div className={`flex ${viewerRole === 'driver' ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 border text-xs space-y-1 ${
            viewerRole === 'driver' ? 'bg-[#2F81F7] border-[#2F81F7] text-white' : otherBubble
          }`}>
            <p className={`text-[10px] font-bold ${viewerRole === 'driver' ? 'text-white/80' : muted}`}>
              {initialMessage.title || 'Mensaje inicial'}
            </p>
            <p className="whitespace-pre-wrap leading-relaxed">{initialMessage.message}</p>
            <p className={`text-[10px] text-right font-mono ${viewerRole === 'driver' ? 'text-white/70' : muted}`}>
              {fmtTime(initialMessage.created_at)}
            </p>
          </div>
        </div>
      )}

      {replies.map((r) => {
        const isMine = r.sender_role === viewerRole;
        return (
          <div key={r.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 border text-xs space-y-1.5 ${
              isMine ? 'bg-[#2F81F7] border-[#2F81F7] text-white' : otherBubble
            }`}>
              <p className={`text-[10px] font-bold ${isMine ? 'text-white/80' : muted}`}>
                {isMine ? 'Tú' : `${r.sender_name || (r.sender_role === 'supervisor' ? 'Supervisión' : 'Repartidor')}`}
              </p>

              {r.media_type === 'image' && (
                r.media_deleted ? (
                  <div className="flex items-center gap-1.5 text-[11px] opacity-75 italic">
                    <ImageIcon size={13} /> Foto eliminada al resolver · resumen guardado
                  </div>
                ) : r.media_url ? (
                  <img
                    src={r.media_url}
                    alt="Foto adjunta"
                    onClick={() => setLightboxUrl(r.media_url)}
                    className="max-h-56 w-auto rounded-xl object-cover cursor-pointer border border-white/15"
                  />
                ) : (
                  <div className="flex items-center gap-1.5 text-[11px] opacity-75">
                    <ImageIcon size={14} /> Foto no disponible
                  </div>
                )
              )}

              {r.media_type === 'audio' && (
                r.media_deleted ? (
                  <div className="flex items-center gap-1.5 text-[11px] opacity-75 italic">
                    <Mic size={13} /> Audio eliminado al resolver · resumen guardado
                  </div>
                ) : r.media_url ? (
                  <AudioBubblePlayer
                    src={r.media_url}
                    durationSec={r.media_duration_sec}
                    isMine={isMine}
                    isDark={isDark}
                  />
                ) : (
                  <div className="flex items-center gap-1.5 text-[11px] opacity-75">
                    <Mic size={14} /> Nota de voz no disponible
                  </div>
                )
              )}

              {r.body && (
                <p className="whitespace-pre-wrap leading-relaxed">{r.body}</p>
              )}

              <p className={`text-[10px] text-right font-mono ${isMine ? 'text-white/70' : muted}`}>
                {fmtTime(r.created_at)}
              </p>
            </div>
          </div>
        );
      })}

      {!showInitial && replies.length === 0 && (
        <p className={`text-center text-xs py-6 ${muted}`}>
          Aún no hay mensajes en este hilo. Escribe, envía una foto o graba un audio.
        </p>
      )}
      <div ref={endRef} />

      {/* Visor de foto fullscreen */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="Foto ampliada"
            className="max-h-[88vh] max-w-[94vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
