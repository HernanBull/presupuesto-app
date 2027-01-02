import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Lock, Fingerprint, Delete, ShieldCheck, Loader2, MonitorSmartphone, HelpCircle, CheckCircle2, KeyRound, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';

const DESKTOP_PLATFORMS = new Set(['tdesktop', 'macos', 'web', 'weba', 'webk', 'unigram']);

export function initTelegramBiometric(tg) {
  return new Promise((resolve) => {
    try {
      const bm = tg?.BiometricManager;
      if (!bm) return resolve({ supported: false, bm: null });
      if (bm.isInited) {
        return resolve({
          supported: Boolean(bm.isBiometricAvailable),
          bm
        });
      }
      const timeout = setTimeout(() => resolve({ supported: false, bm: null }), 1500);
      bm.init(() => {
        clearTimeout(timeout);
        resolve({
          supported: Boolean(bm.isBiometricAvailable),
          bm
        });
      });
    } catch {
      resolve({ supported: false, bm: null });
    }
  });
}

export function requestBiometricEnroll(bm, bioToken) {
  return new Promise((resolve, reject) => {
    try {
      if (!bm || !bm.isBiometricAvailable) {
        return reject(new Error('Tu teléfono no tiene biometría disponible en Telegram.'));
      }
      const writeToken = () => {
        bm.updateBiometricToken(bioToken, (updated) => {
          if (updated) resolve(true);
          else reject(new Error('No se pudo guardar la huella en el llavero del dispositivo.'));
        });
      };
      if (bm.isAccessGranted) {
        writeToken();
      } else {
        bm.requestAccess({ reason: 'Activa tu huella o Face ID para proteger tu panel de repartidor.' }, (granted) => {
          if (!granted) return reject(new Error('Permiso de huella denegado en Telegram.'));
          writeToken();
        });
      }
    } catch (e) {
      reject(e);
    }
  });
}

export function authenticateBiometric(bm) {
  return new Promise((resolve, reject) => {
    try {
      if (!bm || !bm.isBiometricAvailable) return reject(new Error('Biometría no disponible'));
      const runAuth = () => {
        bm.authenticate({ reason: 'Desbloquea tu App de Repartidor' }, (ok, token) => {
          if (ok && token) resolve(token);
          else reject(new Error('Autenticación biométrica cancelada.'));
        });
      };
      if (bm.isAccessGranted) {
        runAuth();
      } else {
        bm.requestAccess({ reason: 'Usa tu huella o Face ID para entrar más rápido.' }, (granted) => {
          if (!granted) return reject(new Error('Permiso denegado.'));
          runAuth();
        });
      }
    } catch (e) {
      reject(e);
    }
  });
}

export default function DriverPinGate({
  tg,
  isDark,
  authInfo,
  bioState,
  invokeRaw,
  onUnlocked,
  onRefreshAuth
}) {
  const platform = String(tg?.platform || 'unknown').toLowerCase();
  const isDesktop = DESKTOP_PLATFORMS.has(platform);
  const canUseBio = Boolean(!isDesktop && bioState?.supported && bioState?.bm);

  const isSetupMode = !authInfo?.hasPin;
  const [setupLen, setSetupLen] = useState(4);
  const targetLen = isSetupMode ? setupLen : (Number(authInfo?.pinLength) === 6 ? 6 : 4);

  const [step, setStep] = useState(isSetupMode ? 'create' : 'unlock'); // 'create' | 'confirm' | 'enroll_bio' | 'unlock'
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [pendingSession, setPendingSession] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shake, setShake] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [totpNewPin, setTotpNewPin] = useState('');
  const [totpConfirmPin, setTotpConfirmPin] = useState('');
  const [totpNewLen, setTotpNewLen] = useState(4);
  const [nowMs, setNowMs] = useState(Date.now());
  const autoBioTriedRef = useRef(false);

  const lockedUntilMs = authInfo?.lockedUntil ? new Date(authInfo.lockedUntil).getTime() : 0;
  const lockSecsLeft = lockedUntilMs > nowMs ? Math.ceil((lockedUntilMs - nowMs) / 1000) : 0;

  useEffect(() => {
    setStep(isSetupMode ? 'create' : 'unlock');
    setDigits('');
    setFirstPin('');
    setErrorMsg('');
  }, [isSetupMode]);

  useEffect(() => {
    if (lockSecsLeft <= 0) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [lockSecsLeft]);

  const haptic = (style = 'light') => {
    try { tg?.HapticFeedback?.impactOccurred(style); } catch {}
  };

  const triggerShake = (msg) => {
    setErrorMsg(msg);
    setShake(true);
    setDigits('');
    try { tg?.HapticFeedback?.notificationOccurred('error'); } catch {}
    setTimeout(() => setShake(false), 450);
  };

  const bg = isDark ? 'bg-[#0D1117] text-[#E6EDF3]' : 'bg-[#F6F8FA] text-[#1F2328]';
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const handleBioUnlock = useCallback(async () => {
    if (!canUseBio || !authInfo?.bioEnabled || busy || lockSecsLeft > 0) return;
    haptic('medium');
    setErrorMsg('');
    try {
      const bioToken = await authenticateBiometric(bioState.bm);
      setBusy(true);
      const res = await invokeRaw('unlock_bio', { bioToken });
      try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
      onUnlocked(res.sessionToken, { bioEnabled: true, pinLength: authInfo?.pinLength || 4 });
    } catch (e) {
      if (e?.message && !e.message.toLowerCase().includes('cancel')) {
        setErrorMsg(e.message);
      }
    } finally {
      setBusy(false);
    }
  }, [canUseBio, authInfo?.bioEnabled, authInfo?.pinLength, bioState?.bm, busy, lockSecsLeft, invokeRaw, onUnlocked, tg]);

  // Lanzar automáticamente la huella al abrir en móvil si está activada
  useEffect(() => {
    if (step === 'unlock' && canUseBio && authInfo?.bioEnabled && lockSecsLeft === 0 && !autoBioTriedRef.current) {
      autoBioTriedRef.current = true;
      const t = setTimeout(() => { handleBioUnlock(); }, 250);
      return () => clearTimeout(t);
    }
  }, [step, canUseBio, authInfo?.bioEnabled, lockSecsLeft, handleBioUnlock]);

  const submitDigits = useCallback(async (pinVal) => {
    if (step === 'create') {
      if (/^(\d)\1+$/.test(pinVal) || '0123456789012345'.includes(pinVal) || '9876543210987654'.includes(pinVal)) {
        triggerShake('Elige un PIN menos obvio (evita 0000, 1111, 1234).');
        return;
      }
      setFirstPin(pinVal);
      setDigits('');
      setErrorMsg('');
      setStep('confirm');
      return;
    }

    if (step === 'confirm') {
      if (pinVal !== firstPin) {
        triggerShake('Los PIN no coinciden. Intenta de nuevo.');
        setStep('create');
        setFirstPin('');
        return;
      }
      setBusy(true);
      setErrorMsg('');
      try {
        const res = await invokeRaw('setup_pin', { pin: pinVal });
        try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
        if (canUseBio) {
          setPendingSession(res.sessionToken);
          setStep('enroll_bio');
        } else {
          toast.success('PIN creado correctamente');
          onUnlocked(res.sessionToken, { bioEnabled: false, pinLength: pinVal.length });
        }
      } catch (e) {
        triggerShake(e.message || 'No se pudo guardar el PIN.');
        setStep('create');
        setFirstPin('');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (step === 'unlock') {
      setBusy(true);
      setErrorMsg('');
      try {
        const res = await invokeRaw('unlock_pin', { pin: pinVal });
        try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
        onUnlocked(res.sessionToken, { bioEnabled: Boolean(authInfo?.bioEnabled), pinLength: targetLen });
      } catch (e) {
        triggerShake(e.message || 'PIN incorrecto.');
        if (onRefreshAuth) onRefreshAuth();
      } finally {
        setBusy(false);
      }
    }
  }, [step, firstPin, invokeRaw, canUseBio, onUnlocked, authInfo?.bioEnabled, targetLen, onRefreshAuth, tg]);

  const handleDigit = (d) => {
    if (busy || lockSecsLeft > 0 || step === 'enroll_bio') return;
    if (digits.length >= targetLen) return;
    haptic('light');
    const next = digits + d;
    setDigits(next);
    setErrorMsg('');
    if (next.length === targetLen) {
      setTimeout(() => submitDigits(next), 90);
    }
  };

  const handleBackspace = () => {
    if (busy || digits.length === 0) return;
    haptic('light');
    setDigits(digits.slice(0, -1));
  };

  const handleEnrollBioNow = async () => {
    setBusy(true);
    try {
      const reg = await invokeRaw('register_bio', {}, pendingSession);
      await requestBiometricEnroll(bioState.bm, reg.bioToken);
      toast.success('Huella / Face ID activada');
      onUnlocked(pendingSession, { bioEnabled: true, pinLength: setupLen });
    } catch (e) {
      try { await invokeRaw('disable_bio', {}, pendingSession); } catch {}
      toast.error(e.message || 'No se pudo activar la huella');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReset = async () => {
    if (busy || resetSent) return;
    setBusy(true);
    try {
      await invokeRaw('request_pin_reset', {});
      setResetSent(true);
      toast.success('Aviso enviado al supervisor para resetear tu PIN.');
    } catch (e) {
      toast.error(e.message || 'No se pudo enviar la solicitud.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverWithTotp = async (e) => {
    e.preventDefault();
    const cleanCode = totpCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setErrorMsg('Ingresa los 6 dígitos de Google Authenticator.');
      return;
    }
    if (totpNewPin.length !== totpNewLen || !/^\d+$/.test(totpNewPin)) {
      setErrorMsg(`El nuevo PIN debe tener ${totpNewLen} dígitos.`);
      return;
    }
    if (totpNewPin !== totpConfirmPin) {
      setErrorMsg('Los nuevos PIN no coinciden.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await invokeRaw('recover_pin_totp', {
        code: cleanCode,
        newPin: totpNewPin
      });
      try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {}
      toast.success('PIN restablecido con Google Authenticator.');
      onUnlocked(res.sessionToken, { bioEnabled: Boolean(authInfo?.bioEnabled), pinLength: res.pinLength || totpNewLen });
    } catch (err) {
      setErrorMsg(err.message || 'Código inválido o expirado.');
      if (onRefreshAuth) onRefreshAuth();
    } finally {
      setBusy(false);
    }
  };

  const formatCountdown = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const initials = String(authInfo?.firstName || 'R')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() || '')
    .join('') || 'R';

  // Pantalla post-creación para activar huella/Face ID
  if (step === 'enroll_bio') {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-5 ${bg} font-sans`}>
        <div className={`w-full max-w-sm border rounded-3xl p-6 text-center space-y-5 ${card}`}>
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
            <Fingerprint size={34} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-black text-lg">PIN creado con éxito</h1>
            <p className={`text-xs leading-relaxed ${muted}`}>
              ¿Quieres activar tu <b>huella o Face ID</b> en este teléfono para entrar más rápido y seguro?
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleEnrollBioNow}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 size={17} className="animate-spin" /> : <Fingerprint size={17} />}
            <span>Activar Huella / Face ID</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onUnlocked(pendingSession, { bioEnabled: false, pinLength: setupLen })}
            className={`w-full py-2.5 rounded-2xl border text-xs font-bold cursor-pointer ${sub}`}
          >
            Ahora no, usar solo mi PIN
          </button>
        </div>
      </div>
    );
  }

  // Pantalla de recuperación de PIN con Google Authenticator (TOTP 6 dígitos)
  if (step === 'recover_totp') {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-5 ${bg} font-sans`}>
        <form onSubmit={handleRecoverWithTotp} className={`w-full max-w-sm border rounded-3xl p-6 space-y-4 ${card}`}>
          <button
            type="button"
            onClick={() => { setStep('unlock'); setErrorMsg(''); setTotpCode(''); setTotpNewPin(''); setTotpConfirmPin(''); }}
            className={`inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer ${muted}`}
          >
            <ArrowLeft size={14} /> Volver al PIN
          </button>

          <div className="text-center space-y-1.5">
            <div className="w-14 h-14 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center mx-auto">
              <KeyRound size={28} />
            </div>
            <h1 className="font-black text-lg">Recuperar con Authenticator</h1>
            <p className={`text-xs leading-relaxed ${muted}`}>
              Abre <b>Google Authenticator</b>, ingresa el código de 6 dígitos y elige tu nuevo PIN.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${muted}`}>
                Código de Google Authenticator (6 dígitos)
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                required
                placeholder="000000"
                value={totpCode}
                onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))}
                className={`w-full px-3 py-3 rounded-xl border text-center font-mono text-xl font-black tracking-[0.45em] ${sub}`}
              />
            </label>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-bold uppercase ${muted}`}>Nuevo PIN</span>
              <div className={`inline-flex rounded-lg border p-0.5 gap-0.5 ${sub}`}>
                {[4, 6].map(len => (
                  <button
                    key={len}
                    type="button"
                    onClick={() => { setTotpNewLen(len); setTotpNewPin(''); setTotpConfirmPin(''); }}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                      totpNewLen === len ? 'bg-[#2F81F7] text-white' : muted
                    }`}
                  >
                    {len} dígitos
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={totpNewLen}
                required
                placeholder={`Nuevo (${totpNewLen})`}
                value={totpNewPin}
                onChange={e => setTotpNewPin(e.target.value.replace(/\D/g, ''))}
                className={`w-full px-3 py-2.5 rounded-xl border font-mono text-center tracking-[0.3em] ${sub}`}
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={totpNewLen}
                required
                placeholder="Confirmar"
                value={totpConfirmPin}
                onChange={e => setTotpConfirmPin(e.target.value.replace(/\D/g, ''))}
                className={`w-full px-3 py-2.5 rounded-xl border font-mono text-center tracking-[0.3em] ${sub}`}
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-bold text-orange-500 text-center">{errorMsg}</p>
          )}
          {lockSecsLeft > 0 && (
            <p className="text-xs font-bold text-amber-500 text-center flex items-center justify-center gap-1.5">
              <Lock size={13} /> Bloqueado · reintenta en {formatCountdown(lockSecsLeft)}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || lockSecsLeft > 0}
            className="w-full py-3.5 rounded-2xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            <span>Restablecer PIN y Entrar</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col items-center justify-between p-5 ${bg} font-sans select-none`}>
      {/* Encabezado */}
      <div className="w-full max-w-sm text-center pt-4 space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold border-blue-500/30 bg-blue-500/10 text-blue-500">
          {isDesktop ? <MonitorSmartphone size={13} /> : <ShieldCheck size={13} />}
          <span>{isDesktop ? 'Acceso desde PC · requiere PIN' : 'Acceso protegido · AxonMarket'}</span>
        </div>

        <div className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center font-black text-lg border ${card}`}>
          {initials}
        </div>

        <div>
          <h1 className="font-black text-lg">
            {step === 'create'
              ? (authInfo?.pinResetRequired ? 'Crea tu nuevo PIN' : 'Protege tu cuenta')
              : step === 'confirm'
                ? 'Confirma tu PIN'
                : `Hola, ${authInfo?.firstName || 'Repartidor'}`}
          </h1>
          <p className={`text-xs mt-0.5 ${muted}`}>
            {step === 'create'
              ? `Elige un PIN personal de ${setupLen} dígitos para entrar.`
              : step === 'confirm'
                ? 'Vuelve a ingresar el mismo PIN para confirmar.'
                : authInfo?.agencyName || 'Ingresa tu PIN para acceder al panel.'}
          </p>
        </div>

        {step === 'create' && (
          <div className={`inline-flex rounded-xl border p-1 gap-1 ${sub}`}>
            {[4, 6].map(len => (
              <button
                key={len}
                type="button"
                onClick={() => { setSetupLen(len); setDigits(''); setErrorMsg(''); }}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  setupLen === len ? 'bg-[#2F81F7] text-white' : muted
                }`}
              >
                {len} dígitos
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Puntos del PIN */}
      <div className="flex flex-col items-center gap-3 my-4">
        <div className={`flex items-center gap-3.5 transition-transform ${shake ? 'animate-pulse' : ''}`}>
          {Array.from({ length: targetLen }).map((_, i) => {
            const filled = i < digits.length;
            return (
              <span
                key={i}
                className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                  filled
                    ? 'bg-[#2F81F7] border-[#2F81F7] scale-110'
                    : isDark ? 'border-[#484F58]' : 'border-[#8C959F]'
                }`}
              />
            );
          })}
        </div>

        <div className="min-h-[20px] text-center px-3">
          {busy ? (
            <span className={`inline-flex items-center gap-1.5 text-xs ${muted}`}>
              <Loader2 size={13} className="animate-spin text-blue-500" /> Verificando...
            </span>
          ) : lockSecsLeft > 0 ? (
            <span className="text-xs font-bold text-amber-500 inline-flex items-center gap-1.5">
              <Lock size={13} /> Bloqueado · reintenta en {formatCountdown(lockSecsLeft)}
            </span>
          ) : errorMsg ? (
            <span className="text-xs font-bold text-orange-500">{errorMsg}</span>
          ) : step === 'unlock' && authInfo?.attemptsLeft !== undefined && authInfo.attemptsLeft < 5 ? (
            <span className="text-[11px] text-amber-500 font-semibold">
              Intentos restantes: {authInfo.attemptsLeft}
            </span>
          ) : null}
        </div>
      </div>

      {/* Teclado numérico táctil */}
      <div className="w-full max-w-[300px] space-y-3 pb-2">
        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
            <button
              key={num}
              type="button"
              disabled={busy || lockSecsLeft > 0}
              onClick={() => handleDigit(num)}
              className={`h-16 rounded-2xl border text-2xl font-bold cursor-pointer transition-all active:scale-95 disabled:opacity-40 ${card}`}
            >
              {num}
            </button>
          ))}

          {/* Esquina inferior izquierda: Huella (solo si disponible y activa en modo unlock) */}
          {step === 'unlock' && canUseBio && authInfo?.bioEnabled ? (
            <button
              type="button"
              disabled={busy || lockSecsLeft > 0}
              onClick={handleBioUnlock}
              className="h-16 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-500 flex items-center justify-center cursor-pointer active:scale-95 disabled:opacity-40"
              title="Entrar con huella / Face ID"
            >
              <Fingerprint size={26} />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={busy || lockSecsLeft > 0}
            onClick={() => handleDigit('0')}
            className={`h-16 rounded-2xl border text-2xl font-bold cursor-pointer transition-all active:scale-95 disabled:opacity-40 ${card}`}
          >
            0
          </button>

          <button
            type="button"
            disabled={busy || digits.length === 0}
            onClick={handleBackspace}
            className={`h-16 rounded-2xl border flex items-center justify-center cursor-pointer active:scale-95 disabled:opacity-35 ${sub}`}
            title="Borrar"
          >
            <Delete size={22} />
          </button>
        </div>

        {/* Ayuda / Olvidé mi PIN (Google Authenticator + respaldo supervisor) */}
        {step === 'unlock' && (
          <div className="text-center pt-1 space-y-2">
            {authInfo?.totpEnabled && (
              <button
                type="button"
                disabled={busy || lockSecsLeft > 0}
                onClick={() => { setErrorMsg(''); setStep('recover_totp'); }}
                className="w-full py-2.5 px-3 rounded-xl border border-blue-500/40 bg-blue-500/10 text-blue-500 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <KeyRound size={14} />
                <span>Recuperar con Google Authenticator</span>
              </button>
            )}

            {resetSent ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-500">
                <CheckCircle2 size={13} /> Aviso enviado a tu supervisor
              </span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleRequestReset}
                className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer hover:underline ${muted}`}
              >
                <HelpCircle size={12} /> {authInfo?.totpEnabled ? 'O solicitar reseteo al supervisor' : '¿Olvidaste tu PIN? Solicitar reseteo'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
