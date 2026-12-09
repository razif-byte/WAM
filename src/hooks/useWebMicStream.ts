import { useCallback, useEffect, useRef, useState } from 'react';

export interface WebMicOptions {
  token: string | null;
  streamToServer: boolean;
  masterVolumePct?: number;
  monitorEnabled?: boolean;
  noiseGateEnabled?: boolean;
  noiseGateThresholdDbfs?: number;
  inputGainDb?: number;
  deviceId?: string;
}

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

/**
 * Web Audio API integration for WAM V1.0:
 * - Captures browser/Android microphone via getUserMedia + AudioContext
 * - Applies input gain & master volume via Web Audio GainNode
 * - Measures real-time RMS dBFS, Peak dBFS, and 16-band spectrum levels via AnalyserNode
 * - Optionally routes to local audio output (monitorEnabled) without acoustic feedback by default
 * - Resamples to 16 kHz PCM16 mono 320-sample (20 ms) chunks over /ws/mic-ingest when streaming to ESP32-S3 RX
 */
export function useWebMicStream(options: WebMicOptions) {
  const [isCapturing, setIsCapturing] = useState(false);
  const [levelDbfs, setLevelDbfs] = useState(-96);
  const [peakDbfs, setPeakDbfs] = useState(-96);
  const [spectrumBands, setSpectrumBands] = useState<number[]>(() => new Array(16).fill(0));
  const [framesSent, setFramesSent] = useState(0);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [inputDevices, setInputDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const inputGainNodeRef = useRef<GainNode | null>(null);
  const monitorGainNodeRef = useRef<GainNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const rafRef = useRef<number | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const mics = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setInputDevices(mics);
    } catch {
      // Ignore permission-restricted enumeration errors before capture
    }
  }, []);

  useEffect(() => {
    refreshDevices();
  }, [refreshDevices]);

  // Dynamically update Web Audio GainNodes when sliders change
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    if (inputGainNodeRef.current) {
      const gainDb = options.inputGainDb ?? 0;
      const gainLin = Math.pow(10, gainDb / 20);
      inputGainNodeRef.current.gain.setTargetAtTime(gainLin, ctx.currentTime, 0.02);
    }

    if (monitorGainNodeRef.current) {
      const volPct = Math.max(0, Math.min(100, options.masterVolumePct ?? 80)) / 100;
      const monitorLin = options.monitorEnabled ? volPct : 0;
      monitorGainNodeRef.current.gain.setTargetAtTime(monitorLin, ctx.currentTime, 0.02);
    }
  }, [options.inputGainDb, options.masterVolumePct, options.monitorEnabled]);

  // Connect or disconnect WS mic ingest dynamically if streaming state toggles during capture
  useEffect(() => {
    if (!isCapturing) return;
    if (options.streamToServer && options.token) {
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(
          `${proto}//${window.location.host}/ws/mic-ingest?token=${encodeURIComponent(options.token)}`
        );
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;
      }
    } else if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, [isCapturing, options.streamToServer, options.token]);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputGainNodeRef.current) {
      inputGainNodeRef.current.disconnect();
      inputGainNodeRef.current = null;
    }
    if (monitorGainNodeRef.current) {
      monitorGainNodeRef.current.disconnect();
      monitorGainNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsCapturing(false);
    setLevelDbfs(-96);
    setPeakDbfs(-96);
    setSpectrumBands(new Array(16).fill(0));
    setSampleRate(null);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setFramesSent(0);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Web Audio microphone API requires HTTPS or localhost.');
      }

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
        channelCount: 1,
      };
      if (optionsRef.current.deviceId) {
        audioConstraints.deviceId = { exact: optionsRef.current.deviceId };
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      streamRef.current = mediaStream;
      await refreshDevices();

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      setSampleRate(audioCtx.sampleRate);

      const source = audioCtx.createMediaStreamSource(mediaStream);
      const inputGainNode = audioCtx.createGain();
      inputGainNode.gain.value = Math.pow(10, (optionsRef.current.inputGainDb ?? 0) / 20);
      inputGainNodeRef.current = inputGainNode;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.75;

      const monitorGainNode = audioCtx.createGain();
      const volPct = Math.max(0, Math.min(100, optionsRef.current.masterVolumePct ?? 80)) / 100;
      monitorGainNode.gain.value = optionsRef.current.monitorEnabled ? volPct : 0;
      monitorGainNodeRef.current = monitorGainNode;

      source.connect(inputGainNode);
      inputGainNode.connect(analyser);
      analyser.connect(monitorGainNode);
      monitorGainNode.connect(audioCtx.destination);

      if (optionsRef.current.streamToServer && optionsRef.current.token) {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(
          `${proto}//${window.location.host}/ws/mic-ingest?token=${encodeURIComponent(optionsRef.current.token)}`
        );
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;
      }

      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;
      const sampleRateIn = audioCtx.sampleRate;
      const targetRate = 16000;
      const frameSamples = 320;
      let pendingSamples: number[] = [];

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        const ratio = sampleRateIn / targetRate;
        for (let pos = 0; pos < input.length; pos += ratio) {
          const idx = Math.floor(pos);
          const s = Math.max(-1, Math.min(1, input[idx]));
          pendingSamples.push(s);
        }

        while (pendingSamples.length >= frameSamples) {
          const chunk = pendingSamples.slice(0, frameSamples);
          pendingSamples = pendingSamples.slice(frameSamples);

          let sumSq = 0;
          for (let i = 0; i < chunk.length; i++) {
            sumSq += chunk[i] * chunk[i];
          }
          const rms = Math.sqrt(sumSq / chunk.length);
          const dbfs = rms > 1e-5 ? 20 * Math.log10(rms) : -96;

          const gated =
            optionsRef.current.noiseGateEnabled &&
            optionsRef.current.noiseGateThresholdDbfs !== undefined &&
            dbfs < optionsRef.current.noiseGateThresholdDbfs;

          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && optionsRef.current.streamToServer) {
            const pcm = new Int16Array(frameSamples);
            if (!gated) {
              for (let i = 0; i < frameSamples; i++) {
                pcm[i] = Math.max(-32768, Math.min(32767, Math.round(chunk[i] * 32767)));
              }
            }
            wsRef.current.send(pcm.buffer);
            setFramesSent((c) => c + 1);
          }
        }
      };

      inputGainNode.connect(processor);
      // Connect processor through a silent gain to keep onaudioprocess ticking in Chromium without feedback
      const silentSink = audioCtx.createGain();
      silentSink.gain.value = 0;
      processor.connect(silentSink);
      silentSink.connect(audioCtx.destination);

      const timeData = new Float32Array(analyser.fftSize);
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let runningPeak = -96;

      const tick = () => {
        analyser.getFloatTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          sumSq += timeData[i] * timeData[i];
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const db = rms > 1e-5 ? Math.max(-96, Math.min(0, 20 * Math.log10(rms))) : -96;
        const rounded = Math.round(db);
        runningPeak = Math.max(rounded, runningPeak - 0.5);

        const bands: number[] = [];
        const step = Math.max(1, Math.floor(freqData.length / 16));
        for (let b = 0; b < 16; b++) {
          let acc = 0;
          for (let j = 0; j < step; j++) {
            acc += freqData[b * step + j] || 0;
          }
          bands.push(Math.round((acc / step / 255) * 100));
        }

        setLevelDbfs(rounded);
        setPeakDbfs(Math.round(runningPeak));
        setSpectrumBands(bands);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      setIsCapturing(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone access denied');
      stop();
    }
  }, [refreshDevices, stop]);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  return {
    isCapturing,
    levelDbfs,
    peakDbfs,
    spectrumBands,
    framesSent,
    sampleRate,
    inputDevices,
    error,
    start,
    stop,
  };
}
