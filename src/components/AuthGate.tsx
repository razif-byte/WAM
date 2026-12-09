import { Lock, Radio } from 'lucide-react';
import React, { useState } from 'react';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient, type AuthStatusResponse } from '../lib/api';

interface Props {
  authStatus: AuthStatusResponse;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onAuthenticated: (token: string, username: string) => void;
}

export const AuthGate: React.FC<Props> = ({
  authStatus,
  lang,
  onLangChange,
  onAuthenticated,
}) => {
  const t = translations[lang];
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSetup = authStatus.needsSetup;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 8) {
        setError(
          lang === 'ms'
            ? 'Kata laluan mestilah sekurang-kurangnya 8 aksara.'
            : 'Password must be at least 8 characters.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          lang === 'ms' ? 'Pengesahan kata laluan tidak sepadan.' : 'Passwords do not match.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = isSetup
        ? await apiClient.setupAdmin(username.trim(), password)
        : await apiClient.login(username.trim(), password);
      onAuthenticated(res.token, res.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 dark:bg-sky-500 text-white">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight">WAM V1.0</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.appSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => onLangChange('ms')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                lang === 'ms'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              BM
            </button>
            <button
              type="button"
              onClick={() => onLangChange('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                lang === 'en'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        <h1 className="mt-6 text-xl font-semibold text-slate-900 dark:text-slate-100">
          {isSetup ? t.setupTitle : t.loginTitle}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {isSetup
            ? lang === 'ms'
              ? 'Cipta akaun pentadbir tempatan pertama anda untuk mengawal peranti ESP32-S3.'
              : 'Claim your local admin account to secure ESP32-S3 audio and device controls.'
            : lang === 'ms'
              ? 'Sahkan sesi pentadbir untuk mengurus audio dan rangkaian.'
              : 'Authenticate to manage wireless audio routing and devices.'}
        </p>

        {authStatus.envPasscodeConfigured && (
          <div className="mt-4 rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-800 dark:text-sky-200">
            {lang === 'ms'
              ? 'Pengesahan dikawal oleh WAM_ADMIN_PASSWORD pada pelayan.'
              : 'Authentication is enforced via server WAM_ADMIN_PASSWORD.'}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.username}
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.password}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup ? 'Min 8 characters' : '••••••••'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {isSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'ms' ? 'Sahkan Kata Laluan' : 'Confirm Password'}
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-400 disabled:opacity-50 transition-colors"
          >
            <Lock className="h-4 w-4" />
            <span>{submitting ? '...' : isSetup ? t.createAdmin : t.signIn}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
