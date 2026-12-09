import { Plus, Radio, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import type { DeviceRecord, SpeakerGroupRecord, TransportMode } from '../../server/types';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient } from '../lib/api';

interface Props {
  groups: SpeakerGroupRecord[];
  devices: DeviceRecord[];
  lang: Language;
  onRefresh: () => void;
}

export const SpeakerGroupsView: React.FC<Props> = ({
  groups,
  devices,
  lang,
  onRefresh,
}) => {
  const t = translations[lang];
  const rxDevices = devices.filter((d) => d.role === 'RX');
  const txDevices = devices.filter((d) => d.role === 'TX');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [transportMode, setTransportMode] = useState<TransportMode>('unicast');
  const [multicastIp, setMulticastIp] = useState('239.255.10.15');
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);
  const [selectedTxId, setSelectedTxId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const toggleNewMember = (id: number) => {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 8)
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.saveGroup({
        name: name.trim(),
        description: description.trim() || null,
        transportMode,
        multicastIp: multicastIp.trim(),
        memberDeviceIds: selectedMembers,
      });
      setName('');
      setDescription('');
      setSelectedMembers([]);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    }
  };

  const handleToggleGroupMember = async (group: SpeakerGroupRecord, deviceId: number) => {
    const exists = group.memberDeviceIds.includes(deviceId);
    const next = exists
      ? group.memberDeviceIds.filter((id) => id !== deviceId)
      : [...group.memberDeviceIds, deviceId].slice(0, 8);
    await apiClient.saveGroup({
      id: group.id,
      name: group.name,
      description: group.description,
      transportMode: group.transportMode,
      multicastIp: group.multicastIp,
      memberDeviceIds: next,
    });
    onRefresh();
  };

  const handleRouteGroup = async (group: SpeakerGroupRecord) => {
    await apiClient.setAudioRoute({
      mode: 'group_speaker',
      sourceType: 'esp32_tx',
      sourceDeviceId: selectedTxId ? Number(selectedTxId) : null,
      targetType: 'group',
      targetId: group.id,
      transportMode: group.transportMode,
    });
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
          {t.createGroup}
        </h2>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t.groupName}
            </label>
            <input
              type="text"
              required
              placeholder="Group C — Lobby"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t.transportMode}
            </label>
            <select
              value={transportMode}
              onChange={(e) => setTransportMode(e.target.value as TransportMode)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="unicast">{t.unicast} (Standard Wi-Fi Routers)</option>
              <option value="multicast">{t.multicast} (IGMP Supported LAN)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Multicast IP
            </label>
            <input
              type="text"
              value={multicastIp}
              onChange={(e) => setMulticastIp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {lang === 'ms' ? 'Keterangan' : 'Description'}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          {rxDevices.length > 0 && (
            <div className="md:col-span-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                {lang === 'ms' ? 'Ahli Speaker RX' : 'Assign RX Speakers'}
              </p>
              <div className="flex flex-wrap gap-2">
                {rxDevices.map((rx) => (
                  <button
                    key={rx.id}
                    type="button"
                    onClick={() => toggleNewMember(rx.id)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                      selectedMembers.includes(rx.id)
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {rx.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-sky-400"
            >
              <Plus className="h-4 w-4" />
              <span>{t.createGroup}</span>
            </button>
          </div>
        </form>
      </div>

      {/* TX Source Selector for Quick Group Routing */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
          {lang === 'ms' ? 'Pemancar TX untuk Hala Kumpulan:' : 'TX Source for Group Routing:'}
        </span>
        <select
          value={selectedTxId}
          onChange={(e) => setSelectedTxId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="">Any Active ESP32-S3 TX</option>
          {txDevices.map((tx) => (
            <option key={tx.id} value={tx.id}>
              {tx.name} ({tx.ipAddress})
            </option>
          ))}
        </select>
      </div>

      {/* Group List */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {groups.map((group) => (
          <div
            key={group.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {group.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {group.transportMode.toUpperCase()} · {group.multicastIp}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.deleteGroup(group.id);
                    onRefresh();
                  }}
                  className="text-slate-400 hover:text-red-600 p-1"
                  title={t.delete}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {group.description && (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{group.description}</p>
              )}

              <div className="mt-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {lang === 'ms' ? 'Ahli Speaker:' : 'Assigned Speakers:'} ({group.memberDeviceIds.length}/8)
                </p>
                {rxDevices.length === 0 ? (
                  <p className="text-xs text-slate-400">No RX speakers registered</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {rxDevices.map((rx) => {
                      const active = group.memberDeviceIds.includes(rx.id);
                      return (
                        <button
                          key={rx.id}
                          type="button"
                          onClick={() => handleToggleGroupMember(group, rx.id)}
                          className={`rounded border px-2 py-1 text-xs transition-colors ${
                            active
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-medium'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {rx.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleRouteGroup(group)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{t.routeToGroup}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
