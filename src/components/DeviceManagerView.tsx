import { Plus, Search, Trash2, Edit2, Check, X } from 'lucide-react';
import React, { useState } from 'react';
import type { DeviceRecord, DiscoveredNode } from '../../server/types';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient } from '../lib/api';
import { StatusLabel } from './StatusLabel';

interface Props {
  devices: DeviceRecord[];
  lang: Language;
  onRefresh: () => void;
}

export const DeviceManagerView: React.FC<Props> = ({ devices, lang, onRefresh }) => {
  const t = translations[lang];
  const [deviceId, setDeviceId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'TX' | 'RX'>('RX');
  const [ipAddress, setIpAddress] = useState('');
  const [udpPort, setUdpPort] = useState(5004);
  const [firmwareVersion, setFirmwareVersion] = useState('');
  const [micType, setMicType] = useState<'digital' | 'analog'>('digital');

  const [scanning, setScanning] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredNode[]>([]);
  const [mdnsNotice, setMdnsNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.createDevice({
        deviceId: deviceId.trim(),
        name: name.trim(),
        role,
        ipAddress: ipAddress.trim(),
        udpPort,
        firmwareVersion: firmwareVersion.trim() || null,
        micType,
      });
      setDeviceId('');
      setName('');
      setIpAddress('');
      setFirmwareVersion('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register device');
    }
  };

  const handleScan = async () => {
    setScanning(true);
    setMdnsNotice(null);
    try {
      const res = await apiClient.discoverMdns();
      setDiscovered(res.discovered);
      if (res.discovered.length === 0) {
        setMdnsNotice(
          lang === 'ms'
            ? 'Tiada nod ESP32-S3 mDNS dijumpai dalam imbasan semasa. Gunakan pendaftaran IP manual.'
            : 'No ESP32-S3 mDNS services found during scan. Use manual IP registration below.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'mDNS scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveRename = async (id: number) => {
    if (!editName.trim()) return;
    try {
      await apiClient.updateDevice(id, { name: editName.trim() });
      setEditingId(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.deleteDevice(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const getSignalTone = (rssi: number | null): 'green' | 'amber' | 'red' => {
    if (rssi === null) return 'amber';
    if (rssi >= -65) return 'green';
    if (rssi >= -78) return 'amber';
    return 'red';
  };

  return (
    <div className="space-y-6">
      {/* Discovery + Manual Registration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            {t.registerDevice}
          </h2>

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.deviceId}
              </label>
              <input
                type="text"
                required
                placeholder="esp32-rx-01"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.deviceName}
              </label>
              <input
                type="text"
                required
                placeholder="Dewan Speaker 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.role}
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'TX' | 'RX')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="RX">RX — Wireless Speaker (Max 8)</option>
                <option value="TX">TX — Wireless Microphone</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.ipAddress}
              </label>
              <input
                type="text"
                required
                placeholder="192.168.1.120"
                value={ipAddress}
                onChange={(e) => setIpAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.udpPort}
              </label>
              <input
                type="number"
                min={1024}
                max={65535}
                value={udpPort}
                onChange={(e) => setUdpPort(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.firmware} ({lang === 'ms' ? 'Pilihan' : 'Optional'})
              </label>
              <input
                type="text"
                placeholder="v1.0.0-esp32s3"
                value={firmwareVersion}
                onChange={(e) => setFirmwareVersion(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>

            {role === 'TX' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.micType}
                </label>
                <select
                  value={micType}
                  onChange={(e) => setMicType(e.target.value as 'digital' | 'analog')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="digital">{t.digitalMic}</option>
                  <option value="analog">{t.analogMic}</option>
                </select>
              </div>
            )}

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-sky-400 transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>{t.registerDevice}</span>
              </button>
            </div>
          </form>
        </div>

        {/* mDNS Discovery Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                mDNS Discovery
              </h2>
              <button
                type="button"
                onClick={handleScan}
                disabled={scanning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{scanning ? t.scanning : t.scanMdns}</span>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {lang === 'ms'
                ? 'Mengimbas perkhidmatan _wam._udp dan _wam-audio._udp pada LAN tempatan.'
                : 'Scans for _wam._udp and _wam-audio._udp ESP32-S3 nodes on the local LAN.'}
            </p>

            {mdnsNotice && (
              <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">{mdnsNotice}</p>
            )}

            <div className="mt-4 space-y-2">
              {discovered.map((node) => (
                <div
                  key={node.deviceId}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {node.name} ({node.role})
                    </p>
                    <p className="text-xs font-mono text-slate-500 truncate">
                      {node.ipAddress}:{node.port}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeviceId(node.deviceId);
                      setName(node.name);
                      setRole(node.role);
                      setIpAddress(node.ipAddress);
                      setUdpPort(node.port);
                      setFirmwareVersion(node.firmwareVersion || '');
                    }}
                    className="rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500 shrink-0"
                  >
                    Fill
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Registered Devices Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                <th className="py-3 px-4">{t.deviceName}</th>
                <th className="py-3 px-4">{t.deviceId}</th>
                <th className="py-3 px-4">{t.role}</th>
                <th className="py-3 px-4">{t.ipAddress}</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">{t.battery}</th>
                <th className="py-3 px-4">{t.signal}</th>
                <th className="py-3 px-4">{t.firmware}</th>
                <th className="py-3 px-4 text-right">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-slate-400 text-sm">
                    {lang === 'ms'
                      ? 'Tiada peranti ESP32-S3 didaftarkan lagi.'
                      : 'No ESP32-S3 devices registered yet.'}
                  </td>
                </tr>
              ) : (
                devices.map((dev) => (
                  <tr key={dev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {editingId === dev.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(dev.id)}
                            className="p-1 text-emerald-600"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 text-slate-500"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span>{dev.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(dev.id);
                              setEditName(dev.name);
                            }}
                            title={t.rename}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {dev.deviceId}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold">
                      {dev.role}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">
                      {dev.ipAddress}:{dev.udpPort}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel
                        tone={dev.status === 'online' ? 'green' : 'red'}
                        label={dev.status === 'online' ? t.online : t.offline}
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">
                      {dev.batteryLevel !== null ? `${dev.batteryLevel}%` : 'N/A'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">
                      {dev.signalStrength !== null ? (
                        <StatusLabel
                          tone={getSignalTone(dev.signalStrength)}
                          label={`${dev.signalStrength} dBm`}
                        />
                      ) : (
                        <span className="text-slate-400">N/A</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500">
                      {dev.firmwareVersion || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(dev.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.delete}</span>
                      </button>
                    </td>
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
