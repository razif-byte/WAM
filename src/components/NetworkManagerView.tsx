import { Activity, AlertTriangle, Save, Wifi } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { NetworkSettingsPublic, RangeTestRecord, WifiOperationMode } from '../../server/types';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient } from '../lib/api';

interface Props {
  lang: Language;
  onRefresh: () => void;
}

export const NetworkManagerView: React.FC<Props> = ({ lang, onRefresh }) => {
  const t = translations[lang];
  const [settings, setSettings] = useState<NetworkSettingsPublic | null>(null);
  const [rangeTests, setRangeTests] = useState<RangeTestRecord[]>([]);

  const [operationMode, setOperationMode] = useState<WifiOperationMode>('router');
  const [routerSsid, setRouterSsid] = useState('');
  const [routerPassword, setRouterPassword] = useState('');
  const [softapSsid, setSoftapSsid] = useState('');
  const [softapPassword, setSoftapPassword] = useState('');
  const [serverIp, setServerIp] = useState('');
  const [udpAudioPort, setUdpAudioPort] = useState(5004);
  const [udpTelemetryPort, setUdpTelemetryPort] = useState(5005);
  const [multicastGroupIp, setMulticastGroupIp] = useState('239.255.10.10');
  const [hardwareTested, setHardwareTested] = useState(false);

  const [testIp, setTestIp] = useState('192.168.1.120');
  const [testDistance, setTestDistance] = useState(10);
  const [testRssi, setTestRssi] = useState<string>('-62');
  const [testNotes, setTestNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    const [netRes, testsRes] = await Promise.all([
      apiClient.getNetworkSettings(),
      apiClient.listRangeTests(),
    ]);
    const s = netRes.settings;
    setSettings(s);
    setOperationMode(s.operationMode);
    setRouterSsid(s.routerSsid);
    setSoftapSsid(s.softapSsid);
    setServerIp(s.serverIp);
    setUdpAudioPort(s.udpAudioPort);
    setUdpTelemetryPort(s.udpTelemetryPort);
    setMulticastGroupIp(s.multicastGroupIp);
    setHardwareTested(s.hardwareTested);
    setRangeTests(testsRes.tests);
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        operationMode,
        routerSsid,
        softapSsid,
        serverIp,
        udpAudioPort,
        udpTelemetryPort,
        multicastGroupIp,
        hardwareTested,
      };
      if (routerPassword.trim()) payload.routerPassword = routerPassword.trim();
      if (softapPassword.trim()) payload.softapPassword = softapPassword.trim();

      const res = await apiClient.updateNetworkSettings(payload);
      setSettings(res.settings);
      setRouterPassword('');
      setSoftapPassword('');
      setMessage(lang === 'ms' ? 'Tetapan rangkaian disimpan.' : 'Network settings saved.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save network settings');
    } finally {
      setSaving(false);
    }
  };

  const handleRunRangeTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.runRangeTest({
        targetIp: testIp.trim(),
        distanceMeters: testDistance,
        rssiDbm: testRssi.trim() ? Number(testRssi) : null,
        notes: testNotes.trim() || null,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Range test failed');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.networkMode}
          </h2>
          <Wifi className="h-4 w-4 text-slate-500" />
        </div>

        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setOperationMode('router')}
            className={`text-left rounded-lg border p-3.5 transition-colors ${
              operationMode === 'router'
                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.routerMode}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Primary operational LAN through Wi-Fi router for low-jitter UDP audio.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setOperationMode('softap')}
            className={`text-left rounded-lg border p-3.5 transition-colors ${
              operationMode === 'softap'
                ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.softapMode}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Direct ESP32-S3 SoftAP hotspot for initial provisioning & maintenance.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Router Wi-Fi SSID
            </label>
            <input
              type="text"
              value={routerSsid}
              onChange={(e) => setRouterSsid(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Router {t.wifiPasswordWriteOnly}{' '}
              <span className="text-slate-400">
                ({settings?.hasRouterPassword ? 'Configured' : 'Not Set'})
              </span>
            </label>
            <input
              type="password"
              value={routerPassword}
              onChange={(e) => setRouterPassword(e.target.value)}
              placeholder={t.wifiPasswordPlaceholder}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              ESP32-S3 SoftAP SSID
            </label>
            <input
              type="text"
              value={softapSsid}
              onChange={(e) => setSoftapSsid(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              SoftAP {t.wifiPasswordWriteOnly}{' '}
              <span className="text-slate-400">
                ({settings?.hasSoftapPassword ? 'Configured' : 'Not Set'})
              </span>
            </label>
            <input
              type="password"
              value={softapPassword}
              onChange={(e) => setSoftapPassword(e.target.value)}
              placeholder={t.wifiPasswordPlaceholder}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Linux Server LAN IP
            </label>
            <input
              type="text"
              value={serverIp}
              onChange={(e) => setServerIp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Multicast Group IP
            </label>
            <input
              type="text"
              value={multicastGroupIp}
              onChange={(e) => setMulticastGroupIp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              UDP Audio Port
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={udpAudioPort}
              onChange={(e) => setUdpAudioPort(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              UDP Telemetry Port
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={udpTelemetryPort}
              onChange={(e) => setUdpTelemetryPort(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={hardwareTested}
              onChange={(e) => setHardwareTested(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>
              {lang === 'ms'
                ? 'Sahkan integrasi perkakasan ESP32-S3 telah diuji di lapangan'
                : 'Confirm physical ESP32-S3 UDP hardware integration has been bench-tested'}
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-sky-400"
          >
            <Save className="h-4 w-4" />
            <span>{t.save}</span>
          </button>
        </div>
      </form>

      {/* Range Test & Disclaimer */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{t.rangeDisclaimer}</span>
        </div>

        <form onSubmit={handleRunRangeTest} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Target ESP32 IP
            </label>
            <input
              type="text"
              required
              value={testIp}
              onChange={(e) => setTestIp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Distance (m)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              value={testDistance}
              onChange={(e) => setTestDistance(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              RSSI (dBm)
            </label>
            <input
              type="text"
              value={testRssi}
              onChange={(e) => setTestRssi(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-sky-400"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>{t.runRangeTest}</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-4">Target IP</th>
                <th className="py-2 pr-4">Distance</th>
                <th className="py-2 pr-4">RSSI</th>
                <th className="py-2 pr-4">RTT Latency</th>
                <th className="py-2 pr-4">Packet Loss</th>
                <th className="py-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {rangeTests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-400 font-sans">
                    No range tests recorded yet.
                  </td>
                </tr>
              ) : (
                rangeTests.map((rt) => (
                  <tr key={rt.id}>
                    <td className="py-2 pr-4">{rt.targetIp}</td>
                    <td className="py-2 pr-4">{rt.distanceMeters} m</td>
                    <td className="py-2 pr-4">{rt.rssiDbm !== null ? `${rt.rssiDbm} dBm` : 'N/A'}</td>
                    <td className="py-2 pr-4">{rt.latencyMs} ms</td>
                    <td className="py-2 pr-4">{rt.packetLossPct}%</td>
                    <td className="py-2 font-sans text-slate-500">{rt.notes}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
