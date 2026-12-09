import express from 'express';
import { apiRateLimiter, authRateLimiter, type AuthenticatedRequest, type AuthService } from './auth.ts';
import type { UdpAudioTransport } from './audio/udpTransport.ts';
import { MAX_ACTIVE_SPEAKERS, type WamDatabase } from './db/database.ts';
import type { MdnsDiscoveryService } from './network/mdnsDiscovery.ts';
import type { SystemStatusResponse } from './types.ts';
import {
  audioRouteSchema,
  createDeviceSchema,
  createOrUpdateGroupSchema,
  loginSchema,
  muteSchema,
  networkSettingsSchema,
  rangeTestSchema,
  setupAdminSchema,
  updateDeviceSchema,
  volumeSchema,
} from './validation.ts';
import type { ControlWebSocketHub } from './ws/controlWs.ts';

export interface AppDependencies {
  db: WamDatabase;
  auth: AuthService;
  udpTransport: UdpAudioTransport;
  mdns: MdnsDiscoveryService;
  wsHub: ControlWebSocketHub;
  startedAtMs?: number;
}

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export function createApiApp(deps: AppDependencies): express.Express {
  const { db, auth, udpTransport, mdns, wsHub } = deps;
  const startedAtMs = deps.startedAtMs ?? Date.now();
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Health probe (public, non-sensitive)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'WAM V1.0' });
  });

  // --- Auth Endpoints ---
  app.get('/api/auth/status', authRateLimiter, (req, res) => {
    const header = req.headers.authorization;
    const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    const session = auth.verifyBearerToken(token);
    const status = auth.getAuthStatus();
    res.json({
      ...status,
      authenticated: Boolean(session),
      username: session?.username ?? null,
    });
  });

  app.post('/api/auth/setup', authRateLimiter, (req, res) => {
    const parsed = setupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid setup credentials', details: parsed.error.flatten() });
      return;
    }
    try {
      const session = auth.setupFirstAdmin(parsed.data.username, parsed.data.password);
      res.status(201).json(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Setup error';
      res.status(409).json({ error: msg });
    }
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload' });
      return;
    }
    const session = auth.login(parsed.data.username, parsed.data.password);
    if (!session) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }
    res.json(session);
  });

  app.post('/api/auth/logout', authRateLimiter, auth.requireAuth, (req: AuthenticatedRequest, res) => {
    const header = req.headers.authorization!;
    const rawToken = header.slice(7).trim();
    auth.logout(rawToken);
    res.json({ ok: true });
  });

  // Apply general rate limiter & auth guard to all /api/* operational endpoints
  app.use('/api', apiRateLimiter, auth.requireAuth);

  // --- System Status ---
  app.get('/api/system/status', (_req, res) => {
    const devices = db.listDevices();
    const audio = db.getAudioRoute();
    const net = db.getNetworkSettings();
    const metrics = udpTransport.getMetrics();
    const resolvedSpeakers = udpTransport.getResolvedTargetSpeakers();
    const activeSpeakersCount = audio.active
      ? Math.min(MAX_ACTIVE_SPEAKERS, resolvedSpeakers.filter((d) => !d.muted).length)
      : 0;
    const activeTransmittersCount = devices.filter((d) => d.role === 'TX' && d.status === 'online').length;
    const onlineDevicesCount = devices.filter((d) => d.status === 'online').length;

    const payload: SystemStatusResponse = {
      appName: 'Wi-Fi Audio Manager',
      version: '1.0.0',
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      maxActiveSpeakers: MAX_ACTIVE_SPEAKERS,
      activeSpeakersCount,
      activeTransmittersCount,
      onlineDevicesCount,
      totalDevicesCount: devices.length,
      wifiMode: net.operationMode,
      audio,
      telemetry: metrics,
      mdnsAvailable: mdns.available,
      hardwareTested: metrics.hardwareVerified,
      hardwareNotice: metrics.hardwareVerified
        ? 'Hardware UDP packets observed and verified.'
        : 'Hardware streaming has not been verified with physical ESP32-S3 nodes yet. Audio routing requires real ESP32-S3 UDP endpoints on the local Wi-Fi network.',
    };
    res.json(payload);
  });

  // --- Devices ---
  app.get('/api/devices', (_req, res) => {
    res.json({ devices: db.listDevices() });
  });

  app.post('/api/devices', (req, res) => {
    const parsed = createDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid device payload', details: parsed.error.flatten() });
      return;
    }

    const existing = db.getDeviceByDeviceId(parsed.data.deviceId);
    if (existing) {
      res.status(409).json({ error: 'Device ID already registered' });
      return;
    }

    const rxCount = db.listDevices().filter((d) => d.role === 'RX').length;
    if (parsed.data.role === 'RX' && rxCount >= MAX_ACTIVE_SPEAKERS) {
      res.status(400).json({ error: `Maximum ${MAX_ACTIVE_SPEAKERS} wireless RX speakers supported.` });
      return;
    }

    const device = db.createDevice({
      deviceId: parsed.data.deviceId,
      name: parsed.data.name,
      role: parsed.data.role,
      ipAddress: parsed.data.ipAddress,
      udpPort: parsed.data.udpPort,
      macAddress: parsed.data.macAddress ?? null,
      firmwareVersion: parsed.data.firmwareVersion ?? null,
      micType: parsed.data.micType ?? 'digital',
      status: 'offline',
    });

    // Fire non-blocking UDP reachability probe
    udpTransport
      .probeDeviceUdpLatency(device.ipAddress, db.getNetworkSettings().udpTelemetryPort, 400)
      .then((probe) => {
        if (probe.reachable) {
          const updated = db.updateDevice(device.id, {
            status: 'online',
            lastSeen: new Date().toISOString(),
          });
          if (updated) wsHub.broadcast('device_online', { device: updated });
        }
      })
      .catch(() => {
        // ignore probe error
      });

    res.status(201).json({ device });
  });

  app.patch('/api/devices/:id', (req, res) => {
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid device ID' });
      return;
    }
    const parsed = updateDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid device update payload', details: parsed.error.flatten() });
      return;
    }

    const updated = db.updateDevice(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }

    udpTransport.sendControlCommandToDevice(updated, {
      type: 'config_update',
      micType: updated.micType,
      inputGain: updated.inputGain,
      noiseGateEnabled: updated.noiseGateEnabled,
      noiseGateThreshold: updated.noiseGateThreshold,
      pttActive: updated.pttActive,
    });

    wsHub.broadcast('telemetry_update', { device: updated, metrics: udpTransport.getMetrics() });
    res.json({ device: updated });
  });

  app.delete('/api/devices/:id', (req, res) => {
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid device ID' });
      return;
    }
    const existing = db.getDeviceById(id);
    if (!existing) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    db.deleteDevice(id);
    wsHub.broadcast('device_offline', { device: { ...existing, status: 'offline' } });
    res.json({ ok: true, id });
  });

  app.post('/api/devices/:id/volume', (req, res) => {
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid device ID' });
      return;
    }
    const parsed = volumeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Volume must be an integer between 0 and 100' });
      return;
    }
    const updated = db.updateDevice(id, { volume: parsed.data.volume });
    if (!updated) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    udpTransport.sendControlCommandToDevice(updated, { type: 'set_volume', volume: updated.volume });
    wsHub.broadcast('volume_changed', {
      scope: 'device',
      deviceId: updated.id,
      volume: updated.volume,
      device: updated,
    });
    res.json({ device: updated });
  });

  app.post('/api/devices/:id/mute', (req, res) => {
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid device ID' });
      return;
    }
    const parsed = muteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Muted boolean required' });
      return;
    }
    const updated = db.updateDevice(id, { muted: parsed.data.muted });
    if (!updated) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    udpTransport.sendControlCommandToDevice(updated, { type: 'set_mute', muted: updated.muted });
    wsHub.broadcast('mute_changed', {
      scope: 'device',
      deviceId: updated.id,
      muted: updated.muted,
      device: updated,
    });
    res.json({ device: updated });
  });

  // --- Speaker Groups ---
  app.get('/api/groups', (_req, res) => {
    res.json({ groups: db.listGroups() });
  });

  app.post('/api/groups', (req, res) => {
    const parsed = createOrUpdateGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid group payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const group = db.upsertGroup(parsed.data);
      res.status(parsed.data.id ? 200 : 201).json({ group });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save group';
      res.status(409).json({ error: msg });
    }
  });

  app.delete('/api/groups/:id', (req, res) => {
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid group ID' });
      return;
    }
    const deleted = db.deleteGroup(id);
    if (!deleted) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    res.json({ ok: true, id });
  });

  // --- Audio Control & Routing ---
  app.post('/api/audio/route', (req, res) => {
    const parsed = audioRouteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio routing payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const sourceType =
      data.mode === 'web_mic_to_speaker' ? 'web_mic' : data.sourceType ?? 'esp32_tx';

    const route = db.updateAudioRoute({
      mode: data.mode,
      sourceType,
      sourceDeviceId: data.sourceDeviceId ?? null,
      targetType: data.targetType,
      targetId: data.targetId ?? null,
      targetDeviceIds: data.targetDeviceIds ?? [],
      profile: data.profile ?? 'voice',
      transportMode: data.transportMode ?? 'unicast',
      masterVolume: data.masterVolume ?? db.getAudioRoute().masterVolume,
    });

    wsHub.broadcast('telemetry_update', { audio: route, metrics: udpTransport.getMetrics() });
    res.json({ audio: route });
  });

  app.post('/api/audio/start', (req, res) => {
    const current = db.getAudioRoute();
    const override = req.body && Object.keys(req.body).length > 0 ? audioRouteSchema.safeParse(req.body) : null;
    if (override && !override.success) {
      res.status(400).json({ error: 'Invalid audio start parameters', details: override.error.flatten() });
      return;
    }

    const patch = override?.success
      ? {
          mode: override.data.mode,
          sourceType:
            override.data.mode === 'web_mic_to_speaker'
              ? ('web_mic' as const)
              : override.data.sourceType ?? current.sourceType,
          sourceDeviceId: override.data.sourceDeviceId ?? current.sourceDeviceId,
          targetType: override.data.targetType,
          targetId: override.data.targetId ?? null,
          targetDeviceIds: override.data.targetDeviceIds ?? [],
          profile: override.data.profile ?? current.profile,
          transportMode: override.data.transportMode ?? current.transportMode,
          masterVolume: override.data.masterVolume ?? current.masterVolume,
        }
      : {};

    const route = db.updateAudioRoute({
      ...patch,
      active: true,
      startedAt: new Date().toISOString(),
    });

    const targets = udpTransport.getResolvedTargetSpeakers();
    for (const rx of targets) {
      udpTransport.sendControlCommandToDevice(rx, {
        type: 'stream_start',
        profile: route.profile,
        transportMode: route.transportMode,
        udpAudioPort: db.getNetworkSettings().udpAudioPort,
      });
    }

    wsHub.broadcast('audio_started', { audio: route, targetCount: targets.length });
    res.json({ audio: route, targetCount: targets.length });
  });

  app.post('/api/audio/stop', (_req, res) => {
    const route = db.updateAudioRoute({
      active: false,
      startedAt: null,
    });

    const targets = udpTransport.getResolvedTargetSpeakers();
    for (const rx of targets) {
      udpTransport.sendControlCommandToDevice(rx, { type: 'stream_stop' });
    }

    wsHub.broadcast('audio_stopped', { audio: route, emergency: false });
    res.json({ audio: route });
  });

  app.post('/api/audio/emergency-stop', (_req, res) => {
    const route = db.updateAudioRoute({
      active: false,
      startedAt: null,
    });
    const devices = db.muteAllSpeakers(true);
    for (const d of devices) {
      udpTransport.sendControlCommandToDevice(d, { type: 'emergency_stop', muted: true });
    }
    wsHub.broadcast('audio_stopped', { audio: route, emergency: true });
    wsHub.broadcast('mute_changed', { scope: 'all', muted: true, devices });
    res.json({ audio: route, devices });
  });

  app.post('/api/audio/master-volume', (req, res) => {
    const parsed = volumeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Volume must be 0..100' });
      return;
    }
    const route = db.updateAudioRoute({ masterVolume: parsed.data.volume });
    wsHub.broadcast('volume_changed', { scope: 'master', volume: route.masterVolume, audio: route });
    res.json({ audio: route });
  });

  app.post('/api/audio/mute-all', (req, res) => {
    const parsed = muteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Muted boolean required' });
      return;
    }
    const devices = db.muteAllSpeakers(parsed.data.muted);
    for (const rx of devices.filter((d) => d.role === 'RX')) {
      udpTransport.sendControlCommandToDevice(rx, { type: 'set_mute', muted: parsed.data.muted });
    }
    wsHub.broadcast('mute_changed', { scope: 'all', muted: parsed.data.muted, devices });
    res.json({ devices });
  });

  // --- Network Manager & Discovery ---
  app.get('/api/network/settings', (_req, res) => {
    res.json({ settings: db.getNetworkSettings() });
  });

  app.put('/api/network/settings', (req, res) => {
    const parsed = networkSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid network settings', details: parsed.error.flatten() });
      return;
    }
    const settings = db.updateNetworkSettings(parsed.data, auth.sessionSecret);
    udpTransport.rebind(settings.udpAudioPort, settings.udpTelemetryPort);
    res.json({ settings });
  });

  app.post('/api/network/discover', async (_req, res) => {
    const discovered = await mdns.scanOnce(1500);
    res.json({ discovered, mdnsAvailable: mdns.available });
  });

  app.get('/api/network/range-tests', (_req, res) => {
    res.json({ tests: db.listRangeTests() });
  });

  app.post('/api/network/range-test', async (req, res) => {
    const parsed = rangeTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid range test payload', details: parsed.error.flatten() });
      return;
    }
    const probe = await udpTransport.probeDeviceUdpLatency(parsed.data.targetIp);
    const metrics = udpTransport.getMetrics();
    const record = db.createRangeTest({
      targetIp: parsed.data.targetIp,
      distanceMeters: parsed.data.distanceMeters,
      rssiDbm: parsed.data.rssiDbm ?? null,
      latencyMs: probe.latencyMs,
      packetLossPct: probe.reachable ? metrics.packetLossPct : 100,
      notes:
        parsed.data.notes ??
        (probe.reachable
          ? 'UDP telemetry probe responded'
          : 'No UDP pong response (ensure ESP32-S3 node is online on LAN)'),
    });
    res.status(201).json({ test: record, probe });
  });

  return app;
}
