import { Mic, MicOff, Play, Square, Volume2 } from 'lucide-react';
import React from 'react';
import type {
  AudioProfile,
  AudioRoutingMode,
  DeviceRecord,
  SpeakerGroupRecord,
  SystemStatusResponse,
  TransportMode,
} from '../../server/types';
import { useWebMicStream } from '../hooks/useWebMicStream';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient } from '../lib/api';
import { SpeakerCard } from './SpeakerCard';

interface Props {
  status: SystemStatusResponse;
  devices: DeviceRecord[];
  groups: SpeakerGroupRecord[];
  lang: Language;
  token: string | null;
  onRefresh: () => void;
  onSpeakerVolume: (id: number, volume: number) => void;
  onSpeakerMute: (id: number, muted: boolean) => void;
}

const AUDIO_MODES: Array<{ id: AudioRoutingMode; labelEn: string; labelMs: string }> = [
  { id: 'mic_to_speaker', labelEn: '1. Microphone to Speaker', labelMs: '1. Mikrofon ke Speaker' },
  { id: 'two_way_audio', labelEn: '2. Two-Way Audio', labelMs: '2. Audio Dua Hala' },
  { id: 'one_mic_to_multi_speaker', labelEn: '3. One Mic to Multiple Speakers', labelMs: '3. Satu Mikrofon ke Pelbagai Speaker' },
  { id: 'web_mic_to_speaker', labelEn: '4. Android/Web Mic to Speaker', labelMs: '4. Mikrofon Android/Web ke Speaker' },
  { id: 'group_speaker', labelEn: '5. Group Speaker', labelMs: '5. Kumpulan Speaker' },
  { id: 'individual_speaker', labelEn: '6. Individual Speaker', labelMs: '6. Speaker Individu' },
  { id: 'all_speakers', labelEn: '7. All Speakers', labelMs: '7. Semua Speaker' },
];

export const AudioManagerView: React.FC<Props> = ({
  status,
  devices,
  groups,
  lang,
  token,
  onRefresh,
  onSpeakerVolume,
  onSpeakerMute,
}) => {
  const t = translations[lang];
  const audio = status.audio;
  const txDevices = devices.filter((d) => d.role === 'TX');
  const rxDevices = devices.filter((d) => d.role === 'RX').slice(0, 8);

  const webMic = useWebMicStream({
    token,
    streamToServer: audio.active && audio.sourceType === 'web_mic',
    inputGainDb: 0,
  });

  const updateRoute = async (patch: Record<string, unknown>) => {
    await apiClient.setAudioRoute({
      mode: audio.mode,
      sourceType: audio.sourceType,
      sourceDeviceId: audio.sourceDeviceId,
      targetType: audio.targetType,
      targetId: audio.targetId,
      targetDeviceIds: audio.targetDeviceIds,
      profile: audio.profile,
      transportMode: audio.transportMode,
      masterVolume: audio.masterVolume,
      ...patch,
    });
    onRefresh();
  };

  const handleModeSelect = (mode: AudioRoutingMode) => {
    let targetType = audio.targetType;
    let sourceType = audio.sourceType;
    if (mode === 'web_mic_to_speaker') sourceType = 'web_mic';
    else sourceType = 'esp32_tx';

    if (mode === 'group_speaker') targetType = 'group';
    else if (mode === 'individual_speaker' || mode === 'mic_to_speaker' || mode === 'two_way_audio')
      targetType = 'individual';
    else if (mode === 'one_mic_to_multi_speaker') targetType = 'multi';
    else if (mode === 'all_speakers') targetType = 'all';

    updateRoute({ mode, sourceType, targetType });
  };

  const toggleMultiSpeaker = (id: number) => {
    const exists = audio.targetDeviceIds.includes(id);
    const next = exists
      ? audio.targetDeviceIds.filter((x) => x !== id)
      : [...audio.targetDeviceIds, id].slice(0, 8);
    updateRoute({ targetType: 'multi', targetDeviceIds: next });
  };

  const meterPercent = Math.max(0, Math.min(100, Math.round(((webMic.levelDbfs + 60) / 60) * 100)));

  return (
    <div className="space-y-6">
      {/* Routing Modes & Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {t.audioMode}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {AUDIO_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeSelect(m.id)}
                  className={`text-left rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                    audio.mode === m.id
                      ? 'border-sky-600 dark:border-sky-400 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {lang === 'ms' ? m.labelMs : m.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Source & Destination Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {lang === 'ms' ? 'Sumber Audio' : 'Audio Source Selection'}
              </label>
              <select
                value={audio.sourceType === 'web_mic' ? 'web_mic' : String(audio.sourceDeviceId ?? '')}
                onChange={(e) => {
                  if (e.target.value === 'web_mic') {
                    updateRoute({ sourceType: 'web_mic', sourceDeviceId: null, mode: 'web_mic_to_speaker' });
                  } else {
                    updateRoute({
                      sourceType: 'esp32_tx',
                      sourceDeviceId: e.target.value ? Number(e.target.value) : null,
                    });
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">ESP32-S3 TX (Any Registered)</option>
                {txDevices.map((tx) => (
                  <option key={tx.id} value={tx.id}>
                    {tx.name} ({tx.ipAddress})
                  </option>
                ))}
                <option value="web_mic">Android / Web Browser Microphone</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.audioProfile}
              </label>
              <div className="flex items-center gap-2">
                {(['voice', 'music'] as AudioProfile[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => updateRoute({ profile: p })}
                    className={`flex-1 rounded-lg border py-2 text-xs font-medium transition-colors ${
                      audio.profile === p
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p === 'voice' ? t.voiceProfile : t.musicProfile}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Target Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {lang === 'ms' ? 'Sasaran Output' : 'Output Target'}
              </label>
              {audio.targetType === 'group' ? (
                <select
                  value={audio.targetId ?? ''}
                  onChange={(e) => updateRoute({ targetId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">-- Select Speaker Group --</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.memberDeviceIds.length} RX)
                    </option>
                  ))}
                </select>
              ) : audio.targetType === 'individual' ? (
                <select
                  value={audio.targetId ?? ''}
                  onChange={(e) => updateRoute({ targetId: e.target.value ? Number(e.target.value) : null })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">-- Select Speaker --</option>
                  {rxDevices.map((rx) => (
                    <option key={rx.id} value={rx.id}>
                      {rx.name} ({rx.ipAddress})
                    </option>
                  ))}
                </select>
              ) : audio.targetType === 'multi' ? (
                <div className="flex flex-wrap gap-1.5">
                  {rxDevices.map((rx) => {
                    const selected = audio.targetDeviceIds.includes(rx.id);
                    return (
                      <button
                        key={rx.id}
                        type="button"
                        onClick={() => toggleMultiSpeaker(rx.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          selected
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {rx.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  All active RX speakers (up to 8 units)
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.transportMode}
              </label>
              <div className="flex items-center gap-2">
                {(['unicast', 'multicast'] as TransportMode[]).map((tm) => (
                  <button
                    key={tm}
                    type="button"
                    onClick={() => updateRoute({ transportMode: tm })}
                    className={`flex-1 rounded-lg border py-2 text-xs font-medium transition-colors ${
                      audio.transportMode === tm
                        ? 'border-slate-900 dark:border-sky-500 bg-slate-900 dark:bg-sky-500 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tm === 'unicast' ? t.unicast : t.multicast}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Web / Android Microphone Capture Panel */}
          {audio.sourceType === 'web_mic' && (
            <div className="rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Web Audio API → UDP Bridge (PCM16 16 kHz / 320 smp)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {audio.active
                      ? 'Streaming browser mic audio to server UDP dispatcher'
                      : 'Start Audio stream to dispatch captured audio to ESP32-S3 RX'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={webMic.isCapturing ? webMic.stop : webMic.start}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold text-white ${
                    webMic.isCapturing ? 'bg-red-600 hover:bg-red-500' : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  {webMic.isCapturing ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{webMic.isCapturing ? t.stopBrowserMic : t.testBrowserMic}</span>
                </button>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-75"
                  style={{ width: `${meterPercent}%` }}
                />
              </div>
              {webMic.error && <p className="text-xs text-red-600">{webMic.error}</p>}
            </div>
          )}
        </div>

        {/* Master Volume & Telemetry Monitoring */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {t.masterVolume}
            </h2>
            <div className="flex items-center gap-3">
              <Volume2 className="h-5 w-5 text-slate-500" />
              <input
                type="range"
                min={0}
                max={100}
                value={audio.masterVolume}
                onChange={async (e) => {
                  await apiClient.setMasterVolume(Number(e.target.value));
                  onRefresh();
                }}
                className="flex-1 accent-sky-600 dark:accent-sky-400 cursor-pointer"
              />
              <span className="w-11 text-right font-mono text-sm font-semibold tabular-nums">
                {audio.masterVolume}%
              </span>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await apiClient.startAudio();
                  onRefresh();
                }}
                disabled={audio.active}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{t.startAudio}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiClient.stopAudio();
                  onRefresh();
                }}
                disabled={!audio.active}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-45"
              >
                <Square className="h-3.5 w-3.5" />
                <span>{t.stopAudio}</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              UDP & Jitter Buffer Monitor
            </h3>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-500">Latency</span>
              <span>{status.telemetry.latencyMs} ms</span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-500">Jitter</span>
              <span>{status.telemetry.jitterMs} ms</span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-500">Packet Loss</span>
              <span>{status.telemetry.packetLossPct}% ({status.telemetry.packetsLost})</span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-500">Buffer Depth</span>
              <span>{status.telemetry.bufferDepthFrames} frames</span>
            </div>
            <div className="flex justify-between font-mono tabular-nums">
              <span className="text-slate-500">Last Seq</span>
              <span>#{status.telemetry.lastSequence}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Individual Speaker Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {rxDevices.map((speaker) => (
          <SpeakerCard
            key={speaker.id}
            device={speaker}
            lang={lang}
            onVolumeChange={onSpeakerVolume}
            onMuteToggle={onSpeakerMute}
          />
        ))}
      </div>
    </div>
  );
};
