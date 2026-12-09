import { Mic, MicOff, Radio } from 'lucide-react';
import React, { useState } from 'react';
import type { DeviceRecord } from '../../server/types';
import { useWebMicStream } from '../hooks/useWebMicStream';
import type { Language } from '../i18n';
import { translations } from '../i18n';
import { apiClient } from '../lib/api';

interface Props {
  devices: DeviceRecord[];
  lang: Language;
  token: string | null;
  onRefresh: () => void;
}

export const MicrophoneManagerView: React.FC<Props> = ({
  devices,
  lang,
  token,
  onRefresh,
}) => {
  const t = translations[lang];
  const txDevices = devices.filter((d) => d.role === 'TX');
  const [selectedTxId, setSelectedTxId] = useState<number | null>(txDevices[0]?.id ?? null);
  const selectedTx = txDevices.find((d) => d.id === selectedTxId) ?? txDevices[0] ?? null;

  const [localGain, setLocalGain] = useState(12);
  const [localGateEnabled, setLocalGateEnabled] = useState(true);
  const [localGateThreshold, setLocalGateThreshold] = useState(-45);

  const webMic = useWebMicStream({
    token,
    streamToServer: false,
    inputGainDb: selectedTx ? selectedTx.inputGain : localGain,
    noiseGateEnabled: selectedTx ? selectedTx.noiseGateEnabled : localGateEnabled,
    noiseGateThresholdDbfs: selectedTx ? selectedTx.noiseGateThreshold : localGateThreshold,
  });

  const updateTx = async (patch: Record<string, unknown>) => {
    if (!selectedTx) return;
    await apiClient.updateDevice(selectedTx.id, patch);
    onRefresh();
  };

  const gateThreshold = selectedTx ? selectedTx.noiseGateThreshold : localGateThreshold;
  const gateEnabled = selectedTx ? selectedTx.noiseGateEnabled : localGateEnabled;
  const levelPercent = Math.max(0, Math.min(100, Math.round(((webMic.levelDbfs + 70) / 70) * 100)));
  const thresholdPercent = Math.max(0, Math.min(100, Math.round(((gateThreshold + 70) / 70) * 100)));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* ESP32-S3 TX Configuration */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ms' ? 'Konfigurasi Mikrofon ESP32-S3 TX' : 'ESP32-S3 TX Microphone Settings'}
          </h2>
          {txDevices.length > 0 && (
            <select
              value={selectedTx?.id ?? ''}
              onChange={(e) => setSelectedTxId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {txDevices.map((tx) => (
                <option key={tx.id} value={tx.id}>
                  {tx.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {!selectedTx ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ms'
              ? 'Tiada pemancar ESP32-S3 TX berdaftar. Tetapan di bawah menggunakan mod pratonton pelayar tempatan.'
              : 'No ESP32-S3 TX registered yet. Register a TX unit in Device Manager to persist hardware parameters.'}
          </div>
        ) : null}

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            {t.micType}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['digital', 'analog'] as const).map((mt) => {
              const active = (selectedTx?.micType ?? 'digital') === mt;
              return (
                <button
                  key={mt}
                  type="button"
                  disabled={!selectedTx}
                  onClick={() => updateTx({ micType: mt })}
                  className={`rounded-lg border py-2.5 px-3 text-xs font-medium transition-colors disabled:opacity-60 ${
                    active
                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {mt === 'digital' ? t.digitalMic : t.analogMic}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-400">{t.inputGain}</span>
            <span className="font-mono font-semibold tabular-nums">
              +{selectedTx ? selectedTx.inputGain : localGain} dB
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={36}
            value={selectedTx ? selectedTx.inputGain : localGain}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (selectedTx) updateTx({ inputGain: v });
              else setLocalGain(v);
            }}
            className="w-full accent-sky-600 dark:accent-sky-400"
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.noiseGate}
            </span>
            <button
              type="button"
              onClick={() => {
                if (selectedTx) updateTx({ noiseGateEnabled: !selectedTx.noiseGateEnabled });
                else setLocalGateEnabled((v) => !v);
              }}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                gateEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {gateEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-500">{t.noiseGateThreshold}</span>
              <span className="font-mono tabular-nums">{gateThreshold} dBFS</span>
            </div>
            <input
              type="range"
              min={-70}
              max={-10}
              value={gateThreshold}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (selectedTx) updateTx({ noiseGateThreshold: v });
                else setLocalGateThreshold(v);
              }}
              className="w-full accent-amber-600"
            />
          </div>
        </div>

        {selectedTx && (
          <div className="flex items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={async () => {
                await apiClient.setDeviceMute(selectedTx.id, !selectedTx.muted);
                onRefresh();
              }}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold ${
                selectedTx.muted
                  ? 'bg-red-600 text-white'
                  : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
              }`}
            >
              {selectedTx.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{selectedTx.muted ? 'Muted' : 'Mic Live'}</span>
            </button>

            <button
              type="button"
              onMouseDown={() => updateTx({ pttActive: true })}
              onMouseUp={() => updateTx({ pttActive: false })}
              onMouseLeave={() => {
                if (selectedTx.pttActive) updateTx({ pttActive: false });
              }}
              onClick={() => updateTx({ pttActive: !selectedTx.pttActive })}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-colors ${
                selectedTx.pttActive
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 dark:bg-slate-800 text-white'
              }`}
            >
              <Radio className="h-4 w-4" />
              <span>{t.pushToTalk}</span>
            </button>
          </div>
        )}
      </div>

      {/* Real-Time Audio Level Meter */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-5">
        <div>
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.audioLevelMeter}
            </h2>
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

          <div className="space-y-2">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span>Input RMS Level</span>
              <span>{webMic.levelDbfs} dBFS</span>
            </div>
            <div className="relative h-6 w-full rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  webMic.levelDbfs > -6
                    ? 'bg-red-500'
                    : gateEnabled && webMic.levelDbfs < gateThreshold
                      ? 'bg-slate-400'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${levelPercent}%` }}
              />
              {gateEnabled && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-500"
                  style={{ left: `${thresholdPercent}%` }}
                  title={`Noise Gate Threshold: ${gateThreshold} dBFS`}
                />
              )}
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400">
              <span>-70 dBFS</span>
              <span>Gate: {gateThreshold} dBFS</span>
              <span>0 dBFS</span>
            </div>
          </div>

          {webMic.error && (
            <p className="mt-3 text-xs text-red-600 dark:text-red-400">{webMic.error}</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            ESP32-S3 Microphone Hardware Notes
          </p>
          <p>Digital: I2S MEMS (e.g. INMP441 / ICS-43434) @ 16 kHz PCM16 mono.</p>
          <p>Analog: Electret / preamp via ESP32-S3 ADC DMA channel.</p>
          <p>Noise Gate: Optional software attenuation below threshold dBFS.</p>
        </div>
      </div>
    </div>
  );
};
