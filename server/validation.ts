import { z } from 'zod';

const ipv4Regex =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export const ipv4Schema = z.string().trim().regex(ipv4Regex, 'Valid IPv4 address required');

export const setupAdminSchema = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(32),
  password: z.string().min(1).max(128),
});

export const createDeviceSchema = z.object({
  deviceId: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(64),
  role: z.enum(['TX', 'RX']),
  ipAddress: ipv4Schema,
  udpPort: z.number().int().min(1024).max(65535).default(5004),
  macAddress: z.string().trim().max(32).nullable().optional(),
  firmwareVersion: z.string().trim().max(32).nullable().optional(),
  micType: z.enum(['digital', 'analog']).optional(),
});

export const updateDeviceSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  ipAddress: ipv4Schema.optional(),
  udpPort: z.number().int().min(1024).max(65535).optional(),
  micType: z.enum(['digital', 'analog']).optional(),
  inputGain: z.number().int().min(0).max(36).optional(),
  noiseGateEnabled: z.boolean().optional(),
  noiseGateThreshold: z.number().int().min(-80).max(0).optional(),
  pttActive: z.boolean().optional(),
});

export const volumeSchema = z.object({
  volume: z.number().int().min(0).max(100),
});

export const muteSchema = z.object({
  muted: z.boolean(),
});

export const createOrUpdateGroupSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(64),
  description: z.string().trim().max(200).nullable().optional(),
  transportMode: z.enum(['unicast', 'multicast']).default('unicast'),
  multicastIp: ipv4Schema.default('239.255.10.10'),
  memberDeviceIds: z.array(z.number().int().positive()).max(8).optional(),
});

export const audioRouteSchema = z.object({
  mode: z.enum([
    'mic_to_speaker',
    'two_way_audio',
    'one_mic_to_multi_speaker',
    'web_mic_to_speaker',
    'group_speaker',
    'individual_speaker',
    'all_speakers',
  ]),
  sourceType: z.enum(['esp32_tx', 'web_mic']).optional(),
  sourceDeviceId: z.number().int().positive().nullable().optional(),
  targetType: z.enum(['individual', 'multi', 'group', 'all']),
  targetId: z.number().int().positive().nullable().optional(),
  targetDeviceIds: z.array(z.number().int().positive()).max(8).optional(),
  profile: z.enum(['voice', 'music']).optional(),
  transportMode: z.enum(['unicast', 'multicast']).optional(),
  masterVolume: z.number().int().min(0).max(100).optional(),
});

export const networkSettingsSchema = z.object({
  operationMode: z.enum(['router', 'softap']).optional(),
  routerSsid: z.string().trim().min(1).max(32).optional(),
  routerPassword: z.string().max(64).optional(),
  softapSsid: z.string().trim().min(1).max(32).optional(),
  softapPassword: z.string().max(64).optional(),
  serverIp: ipv4Schema.optional(),
  udpAudioPort: z.number().int().min(1024).max(65535).optional(),
  udpTelemetryPort: z.number().int().min(1024).max(65535).optional(),
  multicastGroupIp: ipv4Schema.optional(),
  hardwareTested: z.boolean().optional(),
});

export const rangeTestSchema = z.object({
  targetIp: ipv4Schema,
  distanceMeters: z.number().min(0).max(500),
  rssiDbm: z.number().int().min(-120).max(0).nullable().optional(),
  notes: z.string().trim().max(200).nullable().optional(),
});
