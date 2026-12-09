import { Battery, Signal, Volume2, VolumeX } from 'lucide-react';
import React from 'react';
import type { DeviceRecord } from '../../server/types';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { StatusLabel } from './StatusLabel';

interface Props {
  device: DeviceRecord;
  lang: Language;
  isTargeted?: boolean;
  onVolumeChange: (id: number, volume: number) => void;
  onMuteToggle: (id: number, muted: boolean) => void;
  onRouteToSpeaker?: (id: number) => void;
}

export const SpeakerCard: React.FC<Props> = ({
  device,
  lang,
  isTargeted = false,
  onVolumeChange,
  onMuteToggle,
  onRouteToSpeaker,
}) => {
  const t = translations[lang];
  const isOnline = device.status === 'online';

  return (
    <div
      className={`rounded-xl border p-4 flex flex-col gap-3 transition-colors ${
        isTargeted
          ? 'border-sky-500 dark:border-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {device.name}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
            {device.deviceId} · {device.ipAddress}:{device.udpPort}
          </p>
        </div>
        <StatusLabel
          tone={isOnline ? 'green' : 'red'}
          label={isOnline ? t.online : t.offline}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Battery className="h-3.5 w-3.5" />
            {device.batteryLevel !== null ? `${device.batteryLevel}%` : 'AC / N/A'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Signal className="h-3.5 w-3.5" />
            {device.signalStrength !== null ? `${device.signalStrength} dBm` : 'N/A'}
          </span>
        </div>
        {onRouteToSpeaker && (
          <button
            type="button"
            onClick={() => onRouteToSpeaker(device.id)}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              isTargeted
                ? 'border-sky-600 bg-sky-600 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isTargeted
              ? lang === 'ms'
                ? 'Dihala'
                : 'Routed'
              : lang === 'ms'
                ? 'Hala Sini'
                : 'Route Here'}
          </button>
        )}
      </div>

      <div className="pt-1 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onMuteToggle(device.id, !device.muted)}
          aria-label={device.muted ? 'Unmute speaker' : 'Mute speaker'}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors shrink-0 ${
            device.muted
              ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          {device.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <div className="flex-1">
          <input
            type="range"
            min={0}
            max={100}
            value={device.volume}
            onChange={(e) => onVolumeChange(device.id, Number(e.target.value))}
            className="w-full accent-sky-600 dark:accent-sky-400 cursor-pointer"
          />
        </div>

        <span className="w-10 text-right text-xs font-mono font-medium text-slate-700 dark:text-slate-300 tabular-nums">
          {device.volume}%
        </span>
      </div>
    </div>
  );
};
