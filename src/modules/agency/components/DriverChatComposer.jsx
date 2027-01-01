import React, { useState, useRef, useEffect } from 'react';
import { Camera, Mic, Send, Trash2, X, Loader2, Square } from 'lucide-react';
import toast from 'react-hot-toast';

export async function compressChatImage(file, maxSide = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagen inválida.'));
        img.onload = () => {
          const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob) return reject(new Error('No se pudo comprimir la foto.'));
              resolve({ blob, mime: 'image/jpeg' });
            },
            'image/jpeg',
            quality
          );
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    } catch (e) {
      reject(e);
    }
  });
}

export async function uploadBlobToSignedUrl(signedUrl, blob, mime) {
  const res = await fetch(signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mime || blob.type || 'application/octet-stream' },
    body: blob
  });
  if (!res.ok) {
    throw new Error('Error subiendo el archivo adjunto.');
  }
  return true;
}

export function pickAudioRecorderMime() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return null;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg'
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {}
  }
  return '';
}

export function fmtAudioDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export default function DriverChatComposer({
  isDark = true,
  placeholder = 'Escribe un mensaje...',
  busy = false,
  disabled = false,
  onSendText,
  onSendMedia,
  allowResolveButton = false,
  onSendTextAndResolve
}) {
  const MAX_AUDIO_SEC = 60;
  const [text, setText] = useState('');
  const [photoPreview, setPhotoPreview] = useState(null); // { url, blob, mime }
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');

  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const recStartRef = useRef(0);
  const cancelFlagRef = useRef(false);
  const recognitionRef = useRef(null);
  const transcriptRef = useRef('');

  const surface = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const inputCls = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const cleanupStream = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => { try { t.stop(); } catch {} });
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelFlagRef.current = true;
      cleanupStream();
      if (photoPreview?.url) URL.revokeObjectURL(photoPreview.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Selecciona una imagen válida.');
      return;
    }
    try {
      const { blob, mime } = await compressChatImage(file);
      if (photoPreview?.url) URL.revokeObjectURL(photoPreview.url);
      setPhotoPreview({ url: URL.createObjectURL(blob), blob, mime });
    } catch (err) {
      toast.error(err.message || 'No se pudo procesar la foto.');
    }
  };

  const clearPhoto = () => {
    if (photoPreview?.url) URL.revokeObjectURL(photoPreview.url);
    setPhotoPreview(null);
  };

  const startRecording = async () => {
    if (busy || disabled || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      toast.error('Tu navegador no soporta grabación de audio. Usa texto o foto.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickAudioRecorderMime();
      let recorder;
      try {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 32000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
      }

      chunksRef.current = [];
      cancelFlagRef.current = false;
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.max(1, Math.min(MAX_AUDIO_SEC, Math.round((Date.now() - recStartRef.current) / 1000)));
        const mime = (recorder.mimeType || chosenMime || 'audio/webm').split(';')[0];
        const chunks = chunksRef.current;
        const capturedTranscript = String(transcriptRef.current || '').trim();
        cleanupStream();
        setRecording(false);
        setRecSeconds(0);
        setLiveTranscript('');
        transcriptRef.current = '';
        if (cancelFlagRef.current || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 200) return;
        try {
          await onSendMedia({
            blob,
            mime,
            mediaType: 'audio',
            durationSec: elapsedSec,
            caption: capturedTranscript
          });
        } catch (err) {
          toast.error(err.message || 'No se pudo enviar la nota de voz.');
        }
      };

      // Transcripción local gratuita en paralelo (Web Speech API, 0 costo de servidor / IA)
      transcriptRef.current = '';
      setLiveTranscript('');
      try {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRec) {
          const rec = new SpeechRec();
          rec.lang = 'es-VE';
          rec.continuous = true;
          rec.interimResults = true;
          let finalText = '';
          rec.onresult = (ev) => {
            let interim = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const t = ev.results[i][0]?.transcript || '';
              if (ev.results[i].isFinal) finalText += t + ' ';
              else interim += t;
            }
            const combined = (finalText + interim).trim();
            transcriptRef.current = combined;
            setLiveTranscript(combined);
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        }
      } catch {}

      recStartRef.current = Date.now();
      setRecSeconds(0);
      setRecording(true);
      // Sin timeslice para generar un solo contenedor WebM/MP4 íntegro y sin cortes
      recorder.start();
      timerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - recStartRef.current) / 1000);
        setRecSeconds(s);
        if (s >= MAX_AUDIO_SEC && recorderRef.current?.state === 'recording') {
          recorderRef.current.stop();
        }
      }, 300);
    } catch (err) {
      cleanupStream();
      setRecording(false);
      toast.error(err?.name === 'NotAllowedError'
        ? 'Permiso de micrófono denegado. Actívalo en los ajustes.'
        : 'No se pudo acceder al micrófono.');
    }
  };

  const stopRecording = (cancel = false) => {
    cancelFlagRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      cleanupStream();
      setRecording(false);
      setRecSeconds(0);
    }
  };

  const handleSubmit = async (resolveToo = false) => {
    if (busy || disabled) return;
    if (photoPreview) {
      const caption = text.trim();
      const target = photoPreview;
      setText('');
      setPhotoPreview(null);
      try {
        await onSendMedia({
          blob: target.blob,
          mime: target.mime,
          mediaType: 'image',
          durationSec: null,
          caption,
          resolveToo
        });
      } catch (err) {
        toast.error(err.message || 'Error enviando la foto.');
      } finally {
        URL.revokeObjectURL(target.url);
      }
      return;
    }

    const clean = text.trim();
    if (!clean) return;
    setText('');
    try {
      if (resolveToo && onSendTextAndResolve) {
        await onSendTextAndResolve(clean);
      } else {
        await onSendText(clean);
      }
    } catch (err) {
      setText(clean);
      toast.error(err.message || 'Error enviando el mensaje.');
    }
  };

  return (
    <div className={`border rounded-2xl p-2 space-y-2 ${surface}`}>
      {/* Vista previa de foto */}
      {photoPreview && (
        <div className="relative inline-block">
          <img
            src={photoPreview.url}
            alt="Vista previa"
            className="h-24 w-auto rounded-xl border border-blue-500/40 object-cover"
          />
          <button
            type="button"
            onClick={clearPhoto}
            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-900 text-white border border-white/20 flex items-center justify-center cursor-pointer"
            title="Quitar foto"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Modo grabación tipo WhatsApp (+ transcripción local en vivo) */}
      {recording ? (
        <div className="space-y-1.5">
          {liveTranscript && (
            <p className={`text-[11px] italic px-2 line-clamp-2 ${muted}`}>
              “{liveTranscript}”
            </p>
          )}
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <button
            type="button"
            onClick={() => stopRecording(true)}
            className="p-2 rounded-xl bg-orange-500/15 text-orange-500 border border-orange-500/30 cursor-pointer"
            title="Cancelar grabación"
          >
            <Trash2 size={17} />
          </button>
          <div className="flex items-center gap-2 font-mono text-sm font-bold flex-1 justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse" />
            <span>{fmtAudioDuration(recSeconds)}</span>
            <span className={`text-[11px] font-normal ${muted}`}>/ 1:00</span>
          </div>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            title="Detener y enviar audio"
          >
            <Square size={12} className="fill-white" /> Enviar
          </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickPhoto}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy || disabled}
            onClick={() => fileInputRef.current?.click()}
            className={`p-2.5 rounded-xl border shrink-0 cursor-pointer disabled:opacity-35 ${inputCls}`}
            title="Adjuntar foto o cámara"
          >
            <Camera size={18} className="text-blue-500" />
          </button>

          <textarea
            rows={1}
            disabled={busy || disabled}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(false);
              }
            }}
            placeholder={photoPreview ? 'Agrega un comentario opcional...' : placeholder}
            className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-xs sm:text-sm resize-none max-h-24 focus:outline-none ${inputCls}`}
          />

          {text.trim() || photoPreview ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={busy || disabled}
                onClick={() => handleSubmit(false)}
                className="p-2.5 rounded-xl bg-[#2F81F7] text-white cursor-pointer disabled:opacity-50"
                title="Enviar"
              >
                {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
              </button>
              {allowResolveButton && (
                <button
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => handleSubmit(true)}
                  className="px-2.5 py-2.5 rounded-xl bg-emerald-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  title="Enviar y marcar como resuelto"
                >
                  Resolver
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={busy || disabled}
              onClick={startRecording}
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer disabled:opacity-35"
              title="Grabar nota de voz (máx. 1 min)"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Mic size={18} />}
            </button>
          )}
        </div>
      )}

      {/* Aviso discreto */}
      <div className={`flex items-center justify-between text-[10px] px-1 ${muted}`}>
        <span>Fotos y audios ilimitados · se borran al cerrar</span>
        <span className="font-mono">Audio máx. 1:00</span>
      </div>
    </div>
  );
}
