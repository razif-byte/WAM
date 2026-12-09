import {
  Activity,
  AlertTriangle,
  Headphones,
  Mic,
  MicOff,
  Play,
  Radio,
  Speaker,
  Square,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import React, { useState } from 'react';
import type {
  AudioRouteState,
  DeviceRecord,
  SpeakerGroupRecord,
  SystemStatusResponse,
} from '../../server/types';
import { useWebMicStream } from '../hooks/useWebMicStream';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { SpeakerCard } from './SpeakerCard';
import { StatusLabel } from './StatusLabel';

interface Props {
  status: SystemStatusResponse;
  devices: DeviceRecord[];
  groups: SpeakerGroupRecord[];
  lang: Language;
  token: string | null;
  onStartAudio: () => void;
  onStopAudio: () => void;
  onMuteAll: (muted: boolean) => void;
  onEmergencyStop: () => void;
  onMasterVolume: (volume: number) => void;
  onRouteChange: (patch: Partial<AudioRouteState>) => void;
  onSpeakerVolume: (id: number, volume: number) => void;
  onSpeakerMute: (id: number, muted: boolean) => void;
}

export const DashboardView: React.FC<Props> = ({
  status,
  devices,
  groups,
  lang,
  token,
  onStartAudio,
  onStopAudio,
  onMuteAll,
  onEmergencyStop,
  onMasterVolume,
  onRouteChange,
  onSpeakerVolume,
  onSpeakerMute,
}) => {
  const t = translations[lang];
  const rxSpeakers = devices.filter((d) => d.role === 'RX').slice(0, status.maxActiveSpeakers);
  const txDevices = devices.filter((d) => d.role === 'TX');
  const allMuted = rxSpeakers.length > 0 && rxSpeakers.every((s) => s.muted);

  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [monitorEnabled, setMonitorEnabled] = useState(false);

  const webMic = useWebMicStream({
    token,
    streamToServer: status.audio.active && status.audio.sourceType === 'web_mic',
    masterVolumePct: status.audio.masterVolume,
    monitorEnabled,
    deviceId: selectedMicId || undefined,
  });

  const activeGroup =
    status.audio.targetType === 'group' && status.audio.targetId
      ? groups.find((g) => g.id === status.audio.targetId)
      : null;

  const sourceLabel =
    status.audio.sourceType === 'web_mic'
      ? 'Android / Web Mic'
      : devices.find((d) => d.id === status.audio.sourceDeviceId)?.name || 'ESP32-S3 TX (Auto)';

  const isSpeakerTargeted = (speakerId: number): boolean => {
    if (status.audio.targetType === 'all') return true;
    if (status.audio.targetType === 'individual') return status.audio.targetId === speakerId;
    if (status.audio.targetType === 'multi') return status.audio.targetDeviceIds.includes(speakerId);
    if (status.audio.targetType === 'group' && activeGroup) {
      return activeGroup.memberDeviceIds.includes(speakerId);
    }
    return false;
  };

  return (
    <div className="space-y-6">
      {/* Hardware Integration Notice */}
      <div
        className={`rounded-xl border px-4 py-3.5 flex items-start gap-3 ${
          status.hardwareTested
            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
            : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
        }`}
      >
        <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-semibold">
            {status.hardwareTested ? t.hardwareVerifiedTitle : t.hardwareWarningTitle}
          </p>
          <p className="mt-0.5 opacity-90">{t.hardwareWarningBody}</p>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.activeSpeakers}</span>
            <Speaker className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {status.activeSpeakersCount} / {status.maxActiveSpeakers}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {rxSpeakers.length} {lang === 'ms' ? 'unit RX berdaftar' : 'RX units registered'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.activeTransmitters}</span>
            <Radio className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {status.activeTransmittersCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {txDevices.length} {lang === 'ms' ? 'pemancar berdaftar' : 'TX registered'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.wifiAndLatency}</span>
            <Wifi className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {status.telemetry.latencyMs} ms
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {status.wifiMode.toUpperCase()} · Loss {status.telemetry.packetLossPct}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.streamStatus}</span>
            <Activity className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <StatusLabel
              tone={status.audio.active ? 'green' : 'amber'}
              label={status.audio.active ? t.streaming : t.idle}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            PCM16 16kHz · {status.telemetry.frameSamples} smp / {status.telemetry.frameDurationMs}ms
          </p>
        </div>
      </div>

      {/* Transport Action Controls + Master Volume */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ms' ? 'Kawalan Penstriman & Kelantangan Induk' : 'Master Transport & Volume Control'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {status.audio.mode} · {status.audio.profile.toUpperCase()} · {status.audio.transportMode.toUpperCase()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartAudio}
              disabled={status.audio.active}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{t.startAudio}</span>
            </button>

            <button
              type="button"
              onClick={onStopAudio}
              disabled={!status.audio.active}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5" />
              <span>{t.stopAudio}</span>
            </button>

            <button
              type="button"
              onClick={() => onMuteAll(!allMuted)}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
            >
              <VolumeX className="h-3.5 w-3.5" />
              <span>{allMuted ? t.unmuteAll : t.muteAll}</span>
            </button>

            <button
              type="button"
              onClick={onEmergencyStop}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{t.emergencyStop}</span>
            </button>
          </div>
        </div>

        {/* Master Volume Slider + Quick Route Selectors */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 items-center">
          <div className="flex items-center gap-3">
            <Volume2 className="h-4 w-4 text-slate-500 shrink-0" />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
              {t.masterVolume}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={status.audio.masterVolume}
              onChange={(e) => onMasterVolume(Number(e.target.value))}
              aria-label={t.masterVolume}
              className="flex-1 accent-sky-600 dark:accent-sky-400 cursor-pointer"
            />
            <span className="w-10 text-right text-xs font-mono font-semibold tabular-nums">
              {status.audio.masterVolume}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
              {lang === 'ms' ? 'Sumber:' : 'Source:'}
            </span>
            <select
              value={status.audio.sourceType === 'web_mic' ? 'web_mic' : String(status.audio.sourceDeviceId ?? '')}
              onChange={(e) => {
                if (e.target.value === 'web_mic') {
                  onRouteChange({
                    mode: 'web_mic_to_speaker',
                    sourceType: 'web_mic',
                    sourceDeviceId: null,
                  });
                } else {
                  onRouteChange({
                    mode: status.audio.mode === 'web_mic_to_speaker' ? 'mic_to_speaker' : status.audio.mode,
                    sourceType: 'esp32_tx',
                    sourceDeviceId: e.target.value ? Number(e.target.value) : null,
                  });
                }
              }}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">ESP32-S3 TX (Auto)</option>
              {txDevices.map((tx) => (
                <option key={tx.id} value={tx.id}>
                  {tx.name} ({tx.ipAddress})
                </option>
              ))}
              <option value="web_mic">Web Audio / Browser Mic</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
              {lang === 'ms' ? 'Sasaran:' : 'Target:'}
            </span>
            <select
              value={
                status.audio.targetType === 'all'
                  ? 'all'
                  : status.audio.targetType === 'group' && status.audio.targetId
                    ? `group:${status.audio.targetId}`
                    : status.audio.targetType === 'individual' && status.audio.targetId
                      ? `rx:${status.audio.targetId}`
                      : 'all'
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'all') {
                  onRouteChange({ mode: 'all_speakers', targetType: 'all', targetId: null });
                } else if (val.startsWith('group:')) {
                  onRouteChange({
                    mode: 'group_speaker',
                    targetType: 'group',
                    targetId: Number(val.slice(6)),
                  });
                } else if (val.startsWith('rx:')) {
                  onRouteChange({
                    mode: 'individual_speaker',
                    targetType: 'individual',
                    targetId: Number(val.slice(3)),
                  });
                }
              }}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Speakers (Max 8)</option>
              {groups.map((g) => (
                <option key={g.id} value={`group:${g.id}`}>
                  Group: {g.name}
                </option>
              ))}
              {rxSpeakers.map((rx) => (
                <option key={rx.id} value={`rx:${rx.id}`}>
                  Speaker: {rx.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Web Audio API Browser Microphone Test & Live Spectrum */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ms'
                ? 'Ujian Mikrofon Pelayar (Web Audio API → UDP)'
                : 'Browser Microphone Input & Web Audio API Monitor'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {webMic.isCapturing
                ? `${webMic.sampleRate ?? 48000} Hz → 16 kHz PCM16 Mono · ${
                    status.audio.active && status.audio.sourceType === 'web_mic'
                      ? `Streaming to UDP (${webMic.framesSent} frames)`
                      : 'Local Web Audio metering active'
                  }`
                : lang === 'ms'
                  ? 'Uji input mikrofon pelayar secara masa nyata dan hantar ke speaker RX melalui enjin UDP.'
                  : 'Test browser microphone capture, inspect real-time dBFS spectrum, and route to ESP32-S3 RX speakers.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status.audio.sourceType !== 'web_mic' && (
              <button
                type="button"
                onClick={() =>
                  onRouteChange({
                    mode: 'web_mic_to_speaker',
                    sourceType: 'web_mic',
                    sourceDeviceId: null,
                  })
                }
                className="rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-3 py-2 text-xs font-medium text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
              >
                {lang === 'ms' ? 'Guna Web Mic Sebagai Sumber' : 'Set Web Mic as Source'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMonitorEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                monitorEnabled
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
              title="Preview microphone through local headphones"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>{monitorEnabled ? 'Local Monitor On' : 'Local Monitor Off'}</span>
            </button>

            <button
              type="button"
              onClick={webMic.isCapturing ? webMic.stop : webMic.start}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap ${
                webMic.isCapturing ? 'bg-red-600 hover:bg-red-500' : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {webMic.isCapturing ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{webMic.isCapturing ? t.stopBrowserMic : t.testBrowserMic}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {lang === 'ms' ? 'Peranti Input Pelayar' : 'Browser Input Device'}
            </label>
            <select
              value={selectedMicId}
              onChange={(e) => setSelectedMicId(e.target.value)}
              disabled={webMic.isCapturing}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
            >
              <option value="">Default System Microphone</option>
              {webMic.inputDevices.map((mic) => (
                <option key={mic.deviceId} value={mic.deviceId}>
                  {mic.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">
                RMS: {webMic.levelDbfs} dBFS · Peak: {webMic.peakDbfs} dBFS
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                16-Band Spectrum
              </span>
            </div>
            <div className="flex items-end gap-1 h-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
              {webMic.spectrumBands.map((pct, idx) => (
                <div
                  key={idx}
                  className="flex-1 h-full flex items-end"
                >
                  <div
                    className={`w-full rounded-sm transition-all duration-75 ${
                      pct > 82 ? 'bg-red-500' : pct > 55 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ height: `${Math.max(6, pct)}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {webMic.error && (
          <p className="text-xs text-red-600 dark:text-red-400">{webMic.error}</p>
        )}
      </div>

      {/* Audio Routing Visual Diagram */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.audioRoutingVisual}
          </h2>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            UDP :{status.telemetry.udpAudioPort}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ms' ? 'Sumber Input' : 'Audio Source'}
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {sourceLabel}
            </p>
            <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
              {status.audio.sourceType === 'web_mic' ? 'Web Audio -> UDP' : 'ESP32-S3 UDP TX'}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center py-2">
            <div className="w-full h-px bg-slate-300 dark:bg-slate-700 relative flex items-center justify-center">
              <span
                className={`px-3 py-1 rounded-md text-xs font-mono font-medium border ${
                  status.audio.active
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                }`}
              >
                {status.audio.transportMode.toUpperCase()} · {status.audio.profile.toUpperCase()}
              </span>
            </div>
            <p className="mt-3 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              TX Pkts: {status.telemetry.packetsSent} · RX Pkts: {status.telemetry.packetsReceived}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ms' ? 'Sasaran Output' : 'Audio Destination'}
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeGroup
                ? activeGroup.name
                : status.audio.targetType === 'all'
                  ? 'All Speakers'
                  : status.audio.targetType === 'individual'
                    ? devices.find((d) => d.id === status.audio.targetId)?.name || 'Selected Speaker'
                    : `${status.audio.targetDeviceIds.length} Selected Speakers`}
            </p>
            <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {status.activeSpeakersCount} / {status.maxActiveSpeakers} Active RX
            </p>
          </div>
        </div>
      </div>

      {/* Active Speaker Cards with Individual Routing */}
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          {t.speakerCardsTitle}
        </h2>
        {rxSpeakers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.noSpeakersRegistered}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {rxSpeakers.map((speaker) => (
              <SpeakerCard
                key={speaker.id}
                device={speaker}
                lang={lang}
                isTargeted={isSpeakerTargeted(speaker.id)}
                onVolumeChange={onSpeakerVolume}
                onMuteToggle={onSpeakerMute}
                onRouteToSpeaker={(id) =>
                  onRouteChange({
                    mode: 'individual_speaker',
                    targetType: 'individual',
                    targetId: id,
                  })
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
