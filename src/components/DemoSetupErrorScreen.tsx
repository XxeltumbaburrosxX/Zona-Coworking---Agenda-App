import React, { useState } from 'react';
import { sendEmailVerification, User } from 'firebase/auth';
import { Check, Copy, LogOut, Mail, RefreshCw, ShieldAlert } from 'lucide-react';
import { LOGO_COLOR } from '../types';

interface Props {
  user: User;
  projectId: string | null;
  errorCode?: string;
  errorStep?: string;
  errorMessage: string;
  retrying: boolean;
  onRetry: () => void;
  onSignOut: () => void;
}

export function DemoSetupErrorScreen({
  user,
  projectId,
  errorCode,
  errorStep,
  errorMessage,
  retrying,
  onRetry,
  onSignOut,
}: Props) {
  const [copiedKey, setCopiedKey] = useState<'uid' | 'rule' | null>(null);
  const [verificationState, setVerificationState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [verificationError, setVerificationError] = useState('');

  const isPermissionDenied = errorCode === 'permission-denied' || errorMessage.toLowerCase().includes('permission');
  const uidRuleSnippet = `function isDemoUser() {\n  return request.auth != null && request.auth.uid == '${user.uid}';\n}`;

  const handleCopy = async (text: string, key: 'uid' | 'rule') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSendVerification = async () => {
    setVerificationState('sending');
    setVerificationError('');
    try {
      await sendEmailVerification(user);
      setVerificationState('sent');
    } catch (err) {
      setVerificationState('error');
      setVerificationError(
        err instanceof Error ? err.message : 'No fue posible enviar el correo de verificación.'
      );
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F3F4F6] p-4 text-slate-800 font-sans">
      <div className="max-w-lg w-full bg-white p-6 sm:p-8 rounded-3xl shadow-xl border border-slate-100 space-y-5 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-teal-600 via-[#FF9305] to-[#182865]" />

        <div className="flex items-center justify-between gap-3 pt-1">
          <img className="h-8 w-auto" src={LOGO_COLOR} alt="Zona Coworking" />
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-extrabold tracking-wider uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-600" />
            MODO DEMOSTRACIÓN
          </span>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <ShieldAlert size={20} className="text-[#FF9305] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-display font-bold text-[#182865]">
              {isPermissionDenied
                ? 'Faltan permisos en el Firestore de demostración'
                : 'No se pudo inicializar el entorno demo'}
            </h2>
            <p className="text-xs text-amber-950 leading-relaxed">
              {isPermissionDenied
                ? 'La sesión demo inició correctamente, pero Firestore rechazó las lecturas y escrituras. Para evitar errores en cascada, no se conectaron listeners ni se tocó producción.'
                : errorMessage}
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500">Proyecto demo</span>
            <span className="font-mono font-bold text-[#182865] truncate">{projectId || '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500">Correo verificado</span>
            <span
              className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                user.emailVerified
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {user.emailVerified ? 'Sí (verificado)' : 'No (sin verificar)'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500">UID usuario demo</span>
            <button
              type="button"
              onClick={() => handleCopy(user.uid, 'uid')}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#182865] hover:text-[#FF9305] cursor-pointer"
              title="Copiar UID"
            >
              <span className="truncate max-w-[180px]">{user.uid}</span>
              {copiedKey === 'uid' ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          {errorCode && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-500">Código</span>
              <span className="font-mono text-[11px] text-rose-700">{errorCode}</span>
            </div>
          )}
          {errorStep && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-500">Paso fallido</span>
              <span className="font-mono text-[11px] text-slate-700 truncate">{errorStep}</span>
            </div>
          )}
        </div>

        {isPermissionDenied && (
          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <p className="font-bold text-[#182865]">Cómo resolverlo en tu proyecto demo ({projectId || 'independiente'}):</p>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                En <strong>Firestore Database → Reglas</strong> del proyecto demo, publica el contenido de{' '}
                <code className="px-1 py-0.5 bg-slate-100 rounded font-mono text-[11px]">DEMO_firestore.rules</code>{' '}
                (nunca en <code className="font-mono text-[11px]">juego-impostor-234c7</code>).
              </li>
              <li>
                {!user.emailVerified ? (
                  <span>
                    <strong>Verifica el correo</strong> de <code className="font-mono text-[11px]">{user.email}</code>.
                    Si el correo no tiene bandeja de entrada real, desactiva el registro público en{' '}
                    <em>Authentication → Settings → User actions</em> y reemplaza{' '}
                    <code className="font-mono text-[11px]">isDemoUser()</code> en las reglas del proyecto demo por:
                  </span>
                ) : (
                  <span>
                    Verifica que las reglas publicadas correspondan a la base de datos{' '}
                    <code className="font-mono text-[11px]">(default)</code> del proyecto demo.
                  </span>
                )}
              </li>
            </ol>

            {!user.emailVerified && (
              <div className="bg-slate-900 text-slate-100 rounded-xl p-3 font-mono text-[11px] flex items-start justify-between gap-2">
                <pre className="whitespace-pre-wrap break-all">{uidRuleSnippet}</pre>
                <button
                  type="button"
                  onClick={() => handleCopy(uidRuleSnippet, 'rule')}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 cursor-pointer"
                  title="Copiar regla por UID"
                >
                  {copiedKey === 'rule' ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
            )}

            {!user.emailVerified && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSendVerification}
                  disabled={verificationState === 'sending' || verificationState === 'sent'}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#182865] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <Mail size={14} />
                  <span>
                    {verificationState === 'sent'
                      ? 'Correo enviado'
                      : verificationState === 'sending'
                      ? 'Enviando...'
                      : 'Enviar correo de verificación'}
                  </span>
                </button>
                {verificationState === 'error' && (
                  <span className="text-[11px] text-rose-600">{verificationError}</span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#182865] hover:bg-[#1f3280] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw size={14} className={retrying ? 'animate-spin' : ''} />
            <span>{retrying ? 'Verificando permisos...' : 'Reintentar conexión'}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-600 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut size={14} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
}
