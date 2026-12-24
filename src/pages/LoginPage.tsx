import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Clock, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageSelector } from '../i18n/LanguageSelector';
import { formatNicaraguaDate, formatNicaraguaTime } from '../services/clockService';

export function LoginPage() {
  const { session, signIn } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (session) {
    return <Navigate to={session.mustChangePassword ? '/cambiar-clave' : '/'} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError(t.login.missingCredentials);
      return;
    }
    setSubmitting(true);
    try {
      const s = await signIn(username, password);
      if (s.mustChangePassword) {
        navigate('/cambiar-clave', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.login.failed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070D19] flex flex-col">
      {/* Simple Top Bar with live America/Managua date/time and Language Selector */}
      <header className="w-full h-16 px-4 sm:px-6 bg-[#0B1324]/95 border-b border-[#334155] flex items-center justify-between gap-3 shrink-0">
        <div
          className="flex items-center gap-2 text-xs sm:text-sm text-[#94A3B8] font-mono tabular-nums whitespace-nowrap"
          title={t.timezoneTooltip}
        >
          <Clock className="w-4 h-4 text-[#3B82F6] shrink-0" />
          <span className="text-[#F1F5F9]">{formatNicaraguaDate(now, language)}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#F1F5F9]">{formatNicaraguaTime(now, language)}</span>
          <span className="hidden sm:inline text-[11px] text-[#64748B]">{t.timezoneShort}</span>
        </div>

        <LanguageSelector />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-[#111C33] border border-[#334155] rounded-2xl p-8 shadow-2xl">
          <div className="flex flex-col items-center mb-7">
            <div className="w-28 h-28 rounded-2xl overflow-hidden bg-white border border-[#334155] shadow-md">
              <img
                src="/assets/aistudio/image_0282b765.png"
                alt={t.appName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-2"
              />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate autoComplete="off">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-[#94A3B8] mb-1.5"
              >
                {t.login.username}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.login.usernamePlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#94A3B8] mb-1.5"
              >
                {t.login.password}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.login.passwordPlaceholder}
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t.login.hidePassword : t.login.showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#F1F5F9]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2.5"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-sm font-semibold text-[#F1F5F9] transition-colors disabled:opacity-50 mt-2"
            >
              {submitting ? t.login.signingIn : t.login.submit}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
