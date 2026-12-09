import dgram from 'dgram';
import { EventEmitter } from 'events';
import {
  applyGainAndNoiseGatePcm16,
  buildWamPacket,
  CODEC_ID_PCM16_MONO_16KHZ,
  parseWamPacket,
  Pcm16MonoCodec,
} from './codec.ts';
import { JitterBufferMonitor } from './jitterBuffer.ts';
import { MAX_ACTIVE_SPEAKERS, type WamDatabase } from '../db/database.ts';
import type { AudioTransportMetrics, DeviceRecord } from '../types.ts';

export interface TelemetryPacketPayload {
  deviceId: string;
  role?: 'TX' | 'RX';
  batteryLevel?: number;
  signalStrength?: number;
  firmwareVersion?: string;
  latencyMs?: number;
}

export class UdpAudioTransport extends EventEmitter {
  private readonly db: WamDatabase;
  private readonly codec = new Pcm16MonoCodec();
  private readonly jitterBuffer = new JitterBufferMonitor(8);

  private audioSocket: dgram.Socket | null = null;
  private telemetrySocket: dgram.Socket | null = null;

  private audioPort: number;
  private telemetryPort: number;

  private txSequence = 0;
  private packetsSent = 0;
  private hardwarePacketsObserved = 0;
  private measuredLatencyMs = 0;
  private pendingPingMap = new Map<string, { sentAtMs: number; resolve: (rttMs: number) => void }>();

  constructor(db: WamDatabase) {
    super();
    this.db = db;
    const net = db.getNetworkSettings();
    this.audioPort = net.udpAudioPort;
    this.telemetryPort = net.udpTelemetryPort;
  }

  public start(): void {
    this.stopSockets();

    try {
      this.audioSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.audioSocket.on('message', (msg, rinfo) => this.handleIncomingAudioUdp(msg, rinfo));
      this.audioSocket.on('error', (err) => {
        console.warn('[UDP Audio] socket warning:', err.message);
      });
      this.audioSocket.bind(this.audioPort);
    } catch (err) {
      console.warn('[UDP Audio] failed to bind:', err);
    }

    try {
      this.telemetrySocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.telemetrySocket.on('message', (msg, rinfo) => this.handleIncomingTelemetryUdp(msg, rinfo));
      this.telemetrySocket.on('error', (err) => {
        console.warn('[UDP Telemetry] socket warning:', err.message);
      });
      this.telemetrySocket.bind(this.telemetryPort);
    } catch (err) {
      console.warn('[UDP Telemetry] failed to bind:', err);
    }
  }

  public rebind(newAudioPort: number, newTelemetryPort: number): void {
    if (newAudioPort === this.audioPort && newTelemetryPort === this.telemetryPort) return;
    this.audioPort = newAudioPort;
    this.telemetryPort = newTelemetryPort;
    this.start();
  }

  public stopSockets(): void {
    if (this.audioSocket) {
      try {
        this.audioSocket.close();
      } catch {
        // ignore
      }
      this.audioSocket = null;
    }
    if (this.telemetrySocket) {
      try {
        this.telemetrySocket.close();
      } catch {
        // ignore
      }
      this.telemetrySocket = null;
    }
  }

  private handleIncomingAudioUdp(msg: Buffer, rinfo: dgram.RemoteInfo): void {
    const parsed = parseWamPacket(msg);
    if (!parsed) return;

    this.hardwarePacketsObserved += 1;
    const now = Date.now();
    this.jitterBuffer.push(parsed.header.sequence, parsed.header.timestamp, parsed.payload, now);

    // Update sender device lastSeen if matched by IP
    const devices = this.db.listDevices();
    const sender = devices.find((d) => d.ipAddress === rinfo.address);
    if (sender) {
      const wasOffline = sender.status === 'offline';
      const updated = this.db.updateDevice(sender.id, {
        status: 'online',
        lastSeen: new Date().toISOString(),
      });
      if (wasOffline && updated) {
        this.emit('device_online', updated);
      }
    }

    const route = this.db.getAudioRoute();
    if (!route.active) return;

    // Forward hardware TX PCM16 frame over UDP to configured RX speakers
    if (route.sourceType === 'esp32_tx') {
      if (sender && route.sourceDeviceId && sender.id !== route.sourceDeviceId) {
        return;
      }
      if (sender && sender.muted) return;
      this.dispatchPcmToActiveReceivers(parsed.payload, sender ?? null);
    }
  }

  private handleIncomingTelemetryUdp(msg: Buffer, rinfo: dgram.RemoteInfo): void {
    const text = msg.toString('utf8').trim();
    if (!text.startsWith('{')) return;

    try {
      const data = JSON.parse(text) as TelemetryPacketPayload & { pongId?: string };
      if (data.pongId && this.pendingPingMap.has(data.pongId)) {
        const entry = this.pendingPingMap.get(data.pongId)!;
        this.pendingPingMap.delete(data.pongId);
        const rtt = Number((performance.now() - entry.sentAtMs).toFixed(2));
        this.measuredLatencyMs = rtt;
        entry.resolve(rtt);
        return;
      }

      if (!data.deviceId) return;
      const existing = this.db.getDeviceByDeviceId(data.deviceId);
      if (!existing) return;

      const wasOffline = existing.status === 'offline';
      const updated = this.db.updateDevice(existing.id, {
        status: 'online',
        ipAddress: rinfo.address,
        batteryLevel: typeof data.batteryLevel === 'number' ? data.batteryLevel : existing.batteryLevel,
        signalStrength: typeof data.signalStrength === 'number' ? data.signalStrength : existing.signalStrength,
        firmwareVersion: typeof data.firmwareVersion === 'string' ? data.firmwareVersion : existing.firmwareVersion,
        lastSeen: new Date().toISOString(),
      });

      if (typeof data.latencyMs === 'number') {
        this.measuredLatencyMs = data.latencyMs;
      }

      this.hardwarePacketsObserved += 1;
      if (updated) {
        if (wasOffline) {
          this.emit('device_online', updated);
        }
        this.emit('telemetry_update', {
          device: updated,
          metrics: this.getMetrics(),
        });
      }
    } catch {
      // Ignore malformed telemetry JSON
    }
  }

  /**
   * Used by Mode 4 (Android/Web microphone to speaker) to ingest PCM16 16kHz frames
   * captured via Web Audio API and forward them strictly via UDP to ESP32-S3 RX nodes.
   */
  public ingestWebMicPcmFrame(pcmBuffer: Buffer): { rmsDbfs: number } {
    const route = this.db.getAudioRoute();
    if (!route.active || route.sourceType !== 'web_mic') {
      return { rmsDbfs: -96 };
    }
    const result = applyGainAndNoiseGatePcm16(pcmBuffer, {
      volumePct: route.masterVolume,
    });
    this.dispatchPcmToActiveReceivers(result.buffer, null, true);
    return { rmsDbfs: result.rmsDbfs };
  }

  public getResolvedTargetSpeakers(): DeviceRecord[] {
    const route = this.db.getAudioRoute();
    const allDevices = this.db.listDevices().filter((d) => d.role === 'RX');

    let targets: DeviceRecord[] = [];
    if (route.targetType === 'all') {
      targets = allDevices;
    } else if (route.targetType === 'group' && route.targetId) {
      const group = this.db.getGroupById(route.targetId);
      if (group) {
        const set = new Set(group.memberDeviceIds);
        targets = allDevices.filter((d) => set.has(d.id));
      }
    } else if (route.targetType === 'individual' && route.targetId) {
      targets = allDevices.filter((d) => d.id === route.targetId);
    } else if (route.targetType === 'multi') {
      const set = new Set(route.targetDeviceIds);
      targets = allDevices.filter((d) => set.has(d.id));
    }

    return targets.slice(0, MAX_ACTIVE_SPEAKERS);
  }

  private dispatchPcmToActiveReceivers(
    pcmPayload: Buffer,
    sourceDevice: DeviceRecord | null,
    skipMasterScale = false
  ): void {
    if (!this.audioSocket) return;
    const route = this.db.getAudioRoute();
    const net = this.db.getNetworkSettings();
    const targets = this.getResolvedTargetSpeakers().filter((rx) => !rx.muted);
    if (targets.length === 0) return;

    let processedPayload = pcmPayload;
    if (sourceDevice) {
      processedPayload = applyGainAndNoiseGatePcm16(pcmPayload, {
        volumePct: skipMasterScale ? 100 : route.masterVolume,
        inputGainDb: sourceDevice.inputGain,
        noiseGateEnabled: sourceDevice.noiseGateEnabled,
        noiseGateThresholdDbfs: sourceDevice.noiseGateThreshold,
      }).buffer;
    } else if (!skipMasterScale) {
      processedPayload = applyGainAndNoiseGatePcm16(pcmPayload, {
        volumePct: route.masterVolume,
      }).buffer;
    }

    const seq = (this.txSequence += 1);
    const timestamp = (seq * this.codec.frameDurationMs) >>> 0;
    const flags = route.profile === 'music' ? 0x02 : 0x00;

    if (route.transportMode === 'multicast') {
      const targetIp =
        route.targetType === 'group' && route.targetId
          ? this.db.getGroupById(route.targetId)?.multicastIp || net.multicastGroupIp
          : net.multicastGroupIp;

      const packet = buildWamPacket({
        codecId: CODEC_ID_PCM16_MONO_16KHZ,
        flags,
        sequence: seq,
        timestamp,
        streamId: sourceDevice?.id ?? 0,
        payload: processedPayload,
      });
      this.audioSocket.send(packet, net.udpAudioPort, targetIp);
      this.packetsSent += 1;
      return;
    }

    for (const rx of targets) {
      const rxScaled = applyGainAndNoiseGatePcm16(processedPayload, {
        volumePct: rx.volume,
      }).buffer;

      const packet = buildWamPacket({
        codecId: CODEC_ID_PCM16_MONO_16KHZ,
        flags,
        sequence: seq,
        timestamp,
        streamId: sourceDevice?.id ?? 0,
        payload: rxScaled,
      });
      this.audioSocket.send(packet, rx.udpPort || net.udpAudioPort, rx.ipAddress);
      this.packetsSent += 1;
    }
  }

  public sendControlCommandToDevice(device: DeviceRecord, command: Record<string, unknown>): void {
    if (!this.telemetrySocket) return;
    const payload = Buffer.from(JSON.stringify(command), 'utf8');
    this.telemetrySocket.send(payload, this.telemetryPort, device.ipAddress);
  }

  public async probeDeviceUdpLatency(targetIp: string, port?: number, timeoutMs = 600): Promise<{ reachable: boolean; latencyMs: number }> {
    const targetPort = port ?? this.telemetryPort;
    if (!this.telemetrySocket) {
      return { reachable: false, latencyMs: 0 };
    }
    const pingId = `ping_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const sentAtMs = performance.now();

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingPingMap.delete(pingId);
        resolve({ reachable: false, latencyMs: timeoutMs });
      }, timeoutMs);

      this.pendingPingMap.set(pingId, {
        sentAtMs,
        resolve: (rttMs) => {
          clearTimeout(timer);
          resolve({ reachable: true, latencyMs: rttMs });
        },
      });

      const pingPacket = Buffer.from(JSON.stringify({ type: 'wam_ping', pingId }), 'utf8');
      this.telemetrySocket!.send(pingPacket, targetPort, targetIp, (err) => {
        if (err) {
          clearTimeout(timer);
          this.pendingPingMap.delete(pingId);
          resolve({ reachable: false, latencyMs: 0 });
        }
      });
    });
  }

  public resetMetrics(): void {
    this.jitterBuffer.reset();
    this.packetsSent = 0;
    this.txSequence = 0;
  }

  public getMetrics(): AudioTransportMetrics {
    const net = this.db.getNetworkSettings();
    const jitter = this.jitterBuffer.getSnapshot();
    return {
      codecName: this.codec.name,
      sampleRateHz: this.codec.sampleRateHz,
      channels: this.codec.channels,
      frameSamples: this.codec.frameSamples,
      frameDurationMs: this.codec.frameDurationMs,
      packetsSent: this.packetsSent,
      packetsReceived: jitter.packetsReceived,
      packetsLost: jitter.packetsLost,
      packetLossPct: jitter.packetLossPct,
      outOfOrderPackets: jitter.outOfOrderPackets,
      jitterMs: jitter.jitterMs,
      latencyMs: this.measuredLatencyMs,
      bufferDepthFrames: jitter.bufferDepthFrames,
      lastSequence: jitter.lastSequence,
      udpAudioPort: this.audioPort,
      udpTelemetryPort: this.telemetryPort,
      hardwarePacketsObserved: this.hardwarePacketsObserved,
      hardwareVerified: net.hardwareTested || this.hardwarePacketsObserved > 0,
    };
  }
}
