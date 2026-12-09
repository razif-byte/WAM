export type DeviceRole = 'TX' | 'RX';
export type DeviceStatus = 'online' | 'offline';
export type MicType = 'digital' | 'analog';
export type TransportMode = 'unicast' | 'multicast';
export type AudioProfile = 'voice' | 'music';
export type WifiOperationMode = 'router' | 'softap';

export type AudioRoutingMode =
  | 'mic_to_speaker'
  | 'two_way_audio'
  | 'one_mic_to_multi_speaker'
  | 'web_mic_to_speaker'
  | 'group_speaker'
  | 'individual_speaker'
  | 'all_speakers';

export interface DeviceRecord {
  id: number;
  deviceId: string;
  name: string;
  role: DeviceRole;
  ipAddress: string;
  udpPort: number;
  macAddress: string | null;
  status: DeviceStatus;
  batteryLevel: number | null;
  firmwareVersion: string | null;
  signalStrength: number | null;
  volume: number;
  muted: boolean;
  micType: MicType;
  inputGain: number;
  noiseGateEnabled: boolean;
  noiseGateThreshold: number;
  pttActive: boolean;
  lastSeen: string | null;
  createdAt: string;
}

export interface SpeakerGroupRecord {
  id: number;
  name: string;
  description: string | null;
  transportMode: TransportMode;
  multicastIp: string;
  memberDeviceIds: number[];
  createdAt: string;
}

export interface AudioRouteState {
  active: boolean;
  mode: AudioRoutingMode;
  sourceType: 'esp32_tx' | 'web_mic';
  sourceDeviceId: number | null;
  targetType: 'individual' | 'multi' | 'group' | 'all';
  targetId: number | null;
  targetDeviceIds: number[];
  profile: AudioProfile;
  transportMode: TransportMode;
  masterVolume: number;
  codec: 'pcm16_mono_16khz' | 'opus_stub';
  startedAt: string | null;
  updatedAt: string;
}

export interface NetworkSettingsPublic {
  operationMode: WifiOperationMode;
  routerSsid: string;
  hasRouterPassword: boolean;
  softapSsid: string;
  hasSoftapPassword: boolean;
  serverIp: string;
  udpAudioPort: number;
  udpTelemetryPort: number;
  multicastGroupIp: string;
  hardwareTested: boolean;
  updatedAt: string;
}

export interface RangeTestRecord {
  id: number;
  targetIp: string;
  distanceMeters: number;
  rssiDbm: number | null;
  latencyMs: number;
  packetLossPct: number;
  notes: string | null;
  testedAt: string;
}

export interface AudioTransportMetrics {
  codecName: string;
  sampleRateHz: number;
  channels: number;
  frameSamples: number;
  frameDurationMs: number;
  packetsSent: number;
  packetsReceived: number;
  packetsLost: number;
  packetLossPct: number;
  outOfOrderPackets: number;
  jitterMs: number;
  latencyMs: number;
  bufferDepthFrames: number;
  lastSequence: number;
  udpAudioPort: number;
  udpTelemetryPort: number;
  hardwarePacketsObserved: number;
  hardwareVerified: boolean;
}

export interface SystemStatusResponse {
  appName: string;
  version: string;
  uptimeSeconds: number;
  maxActiveSpeakers: number;
  activeSpeakersCount: number;
  activeTransmittersCount: number;
  onlineDevicesCount: number;
  totalDevicesCount: number;
  wifiMode: WifiOperationMode;
  audio: AudioRouteState;
  telemetry: AudioTransportMetrics;
  mdnsAvailable: boolean;
  hardwareTested: boolean;
  hardwareNotice: string;
}

export interface DiscoveredNode {
  name: string;
  host: string;
  ipAddress: string;
  port: number;
  role: DeviceRole;
  deviceId: string;
  firmwareVersion: string | null;
  discoveredAt: string;
}
