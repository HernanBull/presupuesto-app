import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, X, Mic, Image as ImageIcon, Loader2 } from 'lucide-react';
import { fmtAudioDuration } from './DriverChatComposer';
import { getCachedMediaObjectUrl } from '../services/chatCacheService';

let activeAudioEl = null;

function CachedImageBubble({ src, mediaPath, onOpen }) {
  const [imgSrc, setImgSrc] = useState(src || '');
  useEffect(() => {
    let alive = true;
    getCachedMediaObjectUrl(mediaPath, src).then(url => {
      if (alive && url) setImgSrc(url);
    });
    return () => { alive = false; };
  }, [mediaPath, src]);

  if (!imgSrc) {
    return (
      <div className="flex items-center gap-1.5 text-[11px] opacity-75">
        <ImageIcon size={14} /> Cargando foto…
      </div>
    );
  }
  return (
    <img
      src={imgSrc}
      alt="Foto adjunta"
      onClick={() => onOpen(imgSrc)}
      className="max-h-56 w-auto rounded-xl object-cover cursor-pointer border border-white/15"
    />
  );
}

function AudioBubblePlayer({ src, mediaPath, durationSec, isMine, isDark, onRequestFreshUrls }) {
  const cacheKey = mediaPath || src;
  const audioRef = useRef(null);
  const [blobSrc, setBlobSrc] = useState('');
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(Number(durationSec) || 0);
  const [rate, setRate] = useState(1);

  // Al cambiar de mensaje, resetear estado (NO cuando cambia solo el token de src)
  useEffect(() => {
    let alive = true;
    setBlobSrc('');
    setPlaying(false);
    setCurrent(0);
    setLoadError(false);
    setDuration(Number(durationSec) || 0);
    if (mediaPath) {
      // Precargar silenciosamente si ya está en Cache API local (0 peticiones de red)
      getCachedMediaObjectUrl(mediaPath, '').then(hit => {
        if (alive && hit) setBlobSrc(hit);
      });
    }
    return () => { alive = false; };
  }, [cacheKey, mediaPath, durationSec]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setCurrent(a.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    const onEnd = () => {
      setPlaying(false);
      setCurrent(0);
      if (activeAudioEl === a) activeAudioEl = null;
    };
    const onError = () => {
      setPlaying(false);
      setLoadError(true);
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('durationchange', onMeta);
    a.addEventListener('pause', onPause);
    a.addEventListener('play', onPlay);
    a.addEventListener('ended', onEnd);
    a.addEventListener('error', onError);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('durationchange', onMeta);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('error', onError);
      if (activeAudioEl === a) activeAudioEl = null;
    };
  }, [blobSrc]);

  const ensureBlobLoaded = async () => {
    if (blobSrc) return blobSrc;
    setLoadingAudio(true);
    setLoadError(false);
    try {
      let objUrl = await getCachedMediaObjectUrl(mediaPath, src);
      // Si no estaba en caché ni teníamos URL firmada vigente, pedir firma fresca una sola vez
      if (!objUrl && onRequestFreshUrls) {
        const freshUrl = await onRequestFreshUrls(mediaPath);
        if (freshUrl) {
          objUrl = await getCachedMediaObjectUrl(mediaPath, freshUrl);
        }
      }
      if (!objUrl) throw new Error('Audio no disponible');
      setBlobSrc(objUrl);
      return objUrl;
    } catch {
      setLoadError(true);
      return '';
    } finally {
      setLoadingAudio(false);
    }
  };

  const toggle = async () => {
    if (loadingAudio) return;
    const a = audioRef.current;
    if (playing && a) {
      a.pause();
      setPlaying(false);
      return;
    }
    const targetUrl = await ensureBlobLoaded();
    if (!targetUrl) return;

    // Esperar un tick si acabamos de asignar blobSrc al <audio>
    const playNow = () => {
      const el = audioRef.current;
      if (!el) return;
      if (activeAudioEl && activeAudioEl !== el) {
        try { activeAudioEl.pause(); } catch {}
      }
      if (!el.src || el.src !== targetUrl) {
        el.src = targetUrl;
        el.load();
      }
      el.playbackRate = rate;
      activeAudioEl = el;
      el.play().then(() => setPlaying(true)).catch(() => {
        setLoadError(true);
        setPlaying(false);
      });
    };
    setTimeout(playNow, blobSrc ? 0 : 40);
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seek = (e) => {
    const a = audioRef.current;
    if (!a || !duration || !blobSrc) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    a.currentTime = pct * duration;
    setCurrent(pct * duration);
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] sm:min-w-[230px] py-0.5">
      <audio
        ref={audioRef}
        src={blobSrc || undefined}
        preload="auto"
        playsInline
        className="hidden"
      />
      <button
        type="button"
        onClick={toggle}
        disabled={loadingAudio}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-70 ${
          isMine ? 'bg-white/20 text-white' : 'bg-[#2F81F7] text-white'
        }`}
        title={loadError ? 'Reintentar audio' : playing ? 'Pausar' : 'Reproducir'}
      >
        {loadingAudio ? (
          <Loader2 size={15} className="animate-spin" />
        ) : playing ? (
          <Pause size={15} />
        ) : (
          <Play size={15} className="ml-0.5" />
        )}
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
            <Mic size={10} /> {loadError ? 'Error · reintenta' : loadingAudio ? 'Cargando…' : fmtAudioDuration(playing ? current : duration)}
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
  isDark = false,
  initialMessage = null,
  onRequestFreshUrls = null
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
                ) : (r.media_url || r.media_path) ? (
                  <CachedImageBubble
                    src={r.media_url}
                    mediaPath={r.media_path}
                    onOpen={setLightboxUrl}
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
                ) : (r.media_url || r.media_path) ? (
                  <AudioBubblePlayer
                    src={r.media_url}
                    mediaPath={r.media_path}
                    durationSec={r.media_duration_sec}
                    isMine={isMine}
                    isDark={isDark}
                    onRequestFreshUrls={onRequestFreshUrls}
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
