import {
  AlertTriangle,
  Cpu,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Mic,
  Moon,
  Radio,
  Sliders,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DeviceRecord,
  SpeakerGroupRecord,
  SystemStatusResponse,
} from '../server/types';
import { AudioManagerView } from './components/AudioManagerView';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { DeviceManagerView } from './components/DeviceManagerView';
import { MicrophoneManagerView } from './components/MicrophoneManagerView';
import { NetworkManagerView } from './components/NetworkManagerView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SpeakerGroupsView } from './components/SpeakerGroupsView';
import { StatusLabel } from './components/StatusLabel';
import type { Language } from './i18n';
import { translations } from './i18n';
import { apiClient, type AuthStatusResponse } from './lib/api';

type NavTab = 'dashboard' | 'devices' | 'audio' | 'groups' | 'microphones' | 'network';

export default function App() {
  const [lang, setLang] = useState<Language>('ms');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  const [status, setStatus] = useState<SystemStatusResponse | null>(null);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [groups, setGroups] = useState<SpeakerGroupRecord[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const t = translations[lang];

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    apiClient
      .getAuthStatus()
      .then((res) => setAuthStatus(res))
      .catch(() => {
        setAuthStatus({
          needsSetup: false,
          envPasscodeConfigured: false,
          authenticated: false,
          username: null,
        });
      });
  }, []);

  const refreshAll = useCallback(async () => {
    if (!token) return;
    try {
      const [sysRes, devRes, grpRes] = await Promise.all([
        apiClient.getSystemStatus(),
        apiClient.listDevices(),
        apiClient.listGroups(),
      ]);
      setStatus(sysRes);
      setDevices(devRes.devices);
      setGroups(grpRes.groups);
    } catch {
      // Handle session expiry silently if 401
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    refreshAll();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/control?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data as string) as {
          event: string;
          payload: Record<string, unknown>;
        };
        if (
          parsed.event === 'device_online' ||
          parsed.event === 'device_offline' ||
          parsed.event === 'audio_started' ||
          parsed.event === 'audio_stopped' ||
          parsed.event === 'volume_changed' ||
          parsed.event === 'mute_changed' ||
          parsed.event === 'telemetry_update'
        ) {
          refreshAll();
        }
      } catch {
        // ignore malformed WS frames
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [token, refreshAll]);

  const handleAuthenticated = (newToken: string, user: string) => {
    apiClient.setToken(newToken);
    setToken(newToken);
    setUsername(user);
  };

  const handleLogout = async () => {
    try {
      await apiClient.logout();
    } catch {
      // ignore
    }
    apiClient.setToken(null);
    setToken(null);
    setUsername(null);
    setStatus(null);
    const res = await apiClient.getAuthStatus().catch(() => null);
    if (res) setAuthStatus(res);
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading WAM V1.0...
      </div>
    );
  }

  if (!token) {
    return (
      <>
        <AuthGate
          authStatus={authStatus}
          lang={lang}
          onLangChange={setLang}
          onAuthenticated={handleAuthenticated}
        />
        <OfflineIndicator label={t.offlineBanner} />
      </>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'devices', label: t.navDevices, icon: Cpu },
    { id: 'audio', label: t.navAudio, icon: Sliders },
    { id: 'groups', label: t.navGroups, icon: Layers },
    { id: 'microphones', label: t.navMicrophones, icon: Mic },
    { id: 'network', label: t.navNetwork, icon: Wifi },
  ];

  const handleSpeakerVolume = async (id: number, volume: number) => {
    setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, volume } : d)));
    await apiClient.setDeviceVolume(id, volume);
  };

  const handleSpeakerMute = async (id: number, muted: boolean) => {
    setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, muted } : d)));
    await apiClient.setDeviceMute(id, muted);
  };

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? t.navDashboard;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 dark:bg-sky-500 text-white shrink-0">
            <Radio className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight truncate">WAM V1.0</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">ESP32-S3 Audio</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-sky-500/15 text-white dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <StatusLabel
              tone={wsConnected ? 'green' : 'amber'}
              label={wsConnected ? 'WS Connected' : 'WS Reconnecting'}
            />
            <span className="text-xs font-mono text-slate-500">{username}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ms' ? 'en' : 'ms'))}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {lang === 'ms' ? 'English' : 'Bahasa Melayu'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 bg-white dark:bg-slate-900 h-full p-4 flex flex-col justify-between border-r border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <span className="font-bold text-sm">WAM V1.0</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        activeTab === item.id
                          ? 'bg-slate-900 dark:bg-sky-500/20 text-white dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDarkMode((v) => !v)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-medium"
                >
                  {darkMode ? 'Light' : 'Dark'}
                </button>
                <button
                  type="button"
                  onClick={() => setLang((l) => (l === 'ms' ? 'en' : 'ms'))}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-medium"
                >
                  {lang === 'ms' ? 'EN' : 'BM'}
                </button>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-medium"
              >
                {t.signOut}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400">WAM V1.0</span>
              <span className="hidden sm:inline text-slate-400">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton label={t.installApp} />
            <button
              type="button"
              onClick={async () => {
                await apiClient.emergencyStop();
                refreshAll();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{t.emergencyStop}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {!status ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading telemetry...</div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  status={status}
                  devices={devices}
                  groups={groups}
                  lang={lang}
                  token={token}
                  onStartAudio={async () => {
                    await apiClient.startAudio();
                    refreshAll();
                  }}
                  onStopAudio={async () => {
                    await apiClient.stopAudio();
                    refreshAll();
                  }}
                  onMuteAll={async (muted) => {
                    await apiClient.muteAllSpeakers(muted);
                    refreshAll();
                  }}
                  onEmergencyStop={async () => {
                    await apiClient.emergencyStop();
                    refreshAll();
                  }}
                  onMasterVolume={async (volume) => {
                    setStatus((prev) =>
                      prev ? { ...prev, audio: { ...prev.audio, masterVolume: volume } } : prev
                    );
                    await apiClient.setMasterVolume(volume);
                  }}
                  onRouteChange={async (patch) => {
                    await apiClient.setAudioRoute({
                      mode: status.audio.mode,
                      sourceType: status.audio.sourceType,
                      sourceDeviceId: status.audio.sourceDeviceId,
                      targetType: status.audio.targetType,
                      targetId: status.audio.targetId,
                      targetDeviceIds: status.audio.targetDeviceIds,
                      profile: status.audio.profile,
                      transportMode: status.audio.transportMode,
                      masterVolume: status.audio.masterVolume,
                      ...patch,
                    });
                    refreshAll();
                  }}
                  onSpeakerVolume={handleSpeakerVolume}
                  onSpeakerMute={handleSpeakerMute}
                />
              )}

              {activeTab === 'devices' && (
                <DeviceManagerView devices={devices} lang={lang} onRefresh={refreshAll} />
              )}

              {activeTab === 'audio' && (
                <AudioManagerView
                  status={status}
                  devices={devices}
                  groups={groups}
                  lang={lang}
                  token={token}
                  onRefresh={refreshAll}
                  onSpeakerVolume={handleSpeakerVolume}
                  onSpeakerMute={handleSpeakerMute}
                />
              )}

              {activeTab === 'groups' && (
                <SpeakerGroupsView
                  groups={groups}
                  devices={devices}
                  lang={lang}
                  onRefresh={refreshAll}
                />
              )}

              {activeTab === 'microphones' && (
                <MicrophoneManagerView
                  devices={devices}
                  lang={lang}
                  token={token}
                  onRefresh={refreshAll}
                />
              )}

              {activeTab === 'network' && (
                <NetworkManagerView lang={lang} onRefresh={refreshAll} />
              )}
            </>
          )}
        </main>
      </div>

      <OfflineIndicator label={t.offlineBanner} />
    </div>
  );
}
