import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AudioProfile,
  AudioRouteState,
  AudioRoutingMode,
  DeviceRecord,
  DeviceRole,
  DeviceStatus,
  MicType,
  NetworkSettingsPublic,
  RangeTestRecord,
  SpeakerGroupRecord,
  TransportMode,
  WifiOperationMode,
} from '../types.ts';

export const MAX_ACTIVE_SPEAKERS = 8;

interface DeviceRow {
  id: number;
  device_id: string;
  name: string;
  role: DeviceRole;
  ip_address: string;
  udp_port: number;
  mac_address: string | null;
  status: DeviceStatus;
  battery_level: number | null;
  firmware_version: string | null;
  signal_strength: number | null;
  volume: number;
  muted: number;
  mic_type: MicType;
  input_gain: number;
  noise_gate_enabled: number;
  noise_gate_threshold: number;
  ptt_active: number;
  last_seen: string | null;
  created_at: string;
}

interface GroupRow {
  id: number;
  name: string;
  description: string | null;
  transport_mode: TransportMode;
  multicast_ip: string;
  created_at: string;
}

interface AudioRouteRow {
  id: number;
  active: number;
  mode: AudioRoutingMode;
  source_type: 'esp32_tx' | 'web_mic';
  source_device_id: number | null;
  target_type: 'individual' | 'multi' | 'group' | 'all';
  target_id: number | null;
  target_device_ids_json: string;
  profile: AudioProfile;
  transport_mode: TransportMode;
  master_volume: number;
  codec: 'pcm16_mono_16khz' | 'opus_stub';
  started_at: string | null;
  updated_at: string;
}

interface NetworkRow {
  id: number;
  operation_mode: WifiOperationMode;
  router_ssid: string;
  router_password_enc: string | null;
  softap_ssid: string;
  softap_password_enc: string | null;
  server_ip: string;
  udp_audio_port: number;
  udp_telemetry_port: number;
  multicast_group_ip: string;
  hardware_tested: number;
  updated_at: string;
}

interface RangeTestRow {
  id: number;
  target_ip: string;
  distance_meters: number;
  rssi_dbm: number | null;
  latency_ms: number;
  packet_loss_pct: number;
  notes: string | null;
  tested_at: string;
}

function getSecretEncryptionKey(sessionSecret: string): Buffer {
  return crypto.createHash('sha256').update(sessionSecret).digest();
}

export function encryptSensitiveValue(plain: string, sessionSecret: string): string {
  const iv = crypto.randomBytes(12);
  const key = getSecretEncryptionKey(sessionSecret);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function mapDeviceRow(row: DeviceRow): DeviceRecord {
  return {
    id: row.id,
    deviceId: row.device_id,
    name: row.name,
    role: row.role,
    ipAddress: row.ip_address,
    udpPort: row.udp_port,
    macAddress: row.mac_address,
    status: row.status,
    batteryLevel: row.battery_level,
    firmwareVersion: row.firmware_version,
    signalStrength: row.signal_strength,
    volume: row.volume,
    muted: row.muted === 1,
    micType: row.mic_type,
    inputGain: row.input_gain,
    noiseGateEnabled: row.noise_gate_enabled === 1,
    noiseGateThreshold: row.noise_gate_threshold,
    pttActive: row.ptt_active === 1,
    lastSeen: row.last_seen,
    createdAt: row.created_at,
  };
}

export class WamDatabase {
  public readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = this.openDatabaseWithFallback(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.runMigrations();
    this.seedDefaults();
  }

  private openDatabaseWithFallback(dbPath: string): Database.Database {
    const candidates =
      dbPath === ':memory:'
        ? [':memory:']
        : [dbPath, '/tmp/wam.db', ':memory:'];

    for (const candidate of candidates) {
      try {
        if (candidate !== ':memory:') {
          const dir = path.dirname(path.resolve(candidate));
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
        }
        return new Database(candidate);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[SQLite] Unable to open ${candidate}: ${msg}`);
      }
    }
    return new Database(':memory:');
  }

  private runMigrations(): void {
    const migrationsDir = path.resolve(process.cwd(), 'server', 'db', 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare('SELECT version FROM schema_migrations')
      .all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const file of files) {
      const match = /^(\d+)_/.exec(file);
      if (!match) continue;
      const version = Number(match[1]);
      if (applied.has(version)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const runTx = this.db.transaction(() => {
        this.db.exec(sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
          .run(version, new Date().toISOString());
      });
      runTx();
    }
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();

    const routeRow = this.db.prepare('SELECT id FROM audio_routes WHERE id = 1').get();
    if (!routeRow) {
      this.db
        .prepare(
          `INSERT INTO audio_routes (
            id, active, mode, source_type, source_device_id, target_type, target_id,
            target_device_ids_json, profile, transport_mode, master_volume, codec, started_at, updated_at
          ) VALUES (1, 0, 'mic_to_speaker', 'esp32_tx', NULL, 'all', NULL, '[]', 'voice', 'unicast', 80, 'pcm16_mono_16khz', NULL, ?)`
        )
        .run(now);
    }

    const netRow = this.db.prepare('SELECT id FROM network_settings WHERE id = 1').get();
    if (!netRow) {
      const rawAudioPort = Number(process.env.WAM_UDP_AUDIO_PORT);
      const rawTelemetryPort = Number(process.env.WAM_UDP_TELEMETRY_PORT);
      const audioPort = Number.isInteger(rawAudioPort) && rawAudioPort >= 1024 && rawAudioPort <= 65535 ? rawAudioPort : 5004;
      const telemetryPort = Number.isInteger(rawTelemetryPort) && rawTelemetryPort >= 1024 && rawTelemetryPort <= 65535 ? rawTelemetryPort : 5005;
      const hostIp = process.env.WAM_HOST_IP || '0.0.0.0';
      this.db
        .prepare(
          `INSERT INTO network_settings (
            id, operation_mode, router_ssid, router_password_enc, softap_ssid, softap_password_enc,
            server_ip, udp_audio_port, udp_telemetry_port, multicast_group_ip, hardware_tested, updated_at
          ) VALUES (1, 'router', 'WAM-STUDIO-LAN', NULL, 'WAM-ESP32-SETUP', NULL, ?, ?, ?, '239.255.10.10', 0, ?)`
        )
        .run(hostIp, audioPort, telemetryPort, now);
    }

    const groupCount = this.db.prepare('SELECT COUNT(*) AS count FROM speaker_groups').get() as { count: number };
    if (groupCount.count === 0) {
      const insertGroup = this.db.prepare(
        `INSERT INTO speaker_groups (name, description, transport_mode, multicast_ip, created_at)
         VALUES (?, ?, ?, ?, ?)`
      );
      insertGroup.run('Group A', 'Primary speaker zone A', 'unicast', '239.255.10.11', now);
      insertGroup.run('Group B', 'Secondary speaker zone B', 'unicast', '239.255.10.12', now);
      insertGroup.run('All Speakers', 'Broadcast group for all active RX speakers', 'unicast', '239.255.10.10', now);
    }
  }

  public close(): void {
    this.db.close();
  }

  // --- Auth & Sessions ---
  public getAdminCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM admin_users').get() as { count: number };
    return row.count;
  }

  public getAdminByUsername(username: string): { id: number; username: string; password_hash: string; role: string } | undefined {
    return this.db
      .prepare('SELECT id, username, password_hash, role FROM admin_users WHERE username = ?')
      .get(username) as { id: number; username: string; password_hash: string; role: string } | undefined;
  }

  public getFirstAdmin(): { id: number; username: string; password_hash: string; role: string } | undefined {
    return this.db
      .prepare('SELECT id, username, password_hash, role FROM admin_users ORDER BY id ASC LIMIT 1')
      .get() as { id: number; username: string; password_hash: string; role: string } | undefined;
  }

  public createAdminUser(username: string, passwordHash: string): number {
    const now = new Date().toISOString();
    const res = this.db
      .prepare('INSERT INTO admin_users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
      .run(username, passwordHash, 'admin', now);
    return Number(res.lastInsertRowid);
  }

  public createSession(tokenHash: string, userId: number, expiresAt: string): void {
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash, userId, expiresAt, new Date().toISOString());
  }

  public getSession(tokenHash: string): { token_hash: string; user_id: number; expires_at: string; username: string; role: string } | undefined {
    return this.db
      .prepare(
        `SELECT s.token_hash, s.user_id, s.expires_at, u.username, u.role
         FROM sessions s
         JOIN admin_users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | { token_hash: string; user_id: number; expires_at: string; username: string; role: string }
      | undefined;
  }

  public deleteSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  public purgeExpiredSessions(): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  }

  // --- Devices ---
  public listDevices(): DeviceRecord[] {
    const rows = this.db.prepare('SELECT * FROM devices ORDER BY role ASC, id ASC').all() as DeviceRow[];
    return rows.map(mapDeviceRow);
  }

  public getDeviceById(id: number): DeviceRecord | null {
    const row = this.db.prepare('SELECT * FROM devices WHERE id = ?').get(id) as DeviceRow | undefined;
    return row ? mapDeviceRow(row) : null;
  }

  public getDeviceByDeviceId(deviceId: string): DeviceRecord | null {
    const row = this.db.prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId) as DeviceRow | undefined;
    return row ? mapDeviceRow(row) : null;
  }

  public createDevice(input: {
    deviceId: string;
    name: string;
    role: DeviceRole;
    ipAddress: string;
    udpPort: number;
    macAddress?: string | null;
    firmwareVersion?: string | null;
    status?: DeviceStatus;
    micType?: MicType;
    batteryLevel?: number | null;
    signalStrength?: number | null;
  }): DeviceRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO devices (
          device_id, name, role, ip_address, udp_port, mac_address, status,
          battery_level, firmware_version, signal_strength, volume, muted,
          mic_type, input_gain, noise_gate_enabled, noise_gate_threshold, ptt_active, last_seen, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 75, 0, ?, 18, 1, -42, 0, ?, ?)`
      )
      .run(
        input.deviceId,
        input.name,
        input.role,
        input.ipAddress,
        input.udpPort,
        input.macAddress ?? null,
        input.status ?? 'offline',
        input.batteryLevel ?? null,
        input.firmwareVersion ?? null,
        input.signalStrength ?? null,
        input.micType ?? 'digital',
        input.status === 'online' ? now : null,
        now
      );
    const created = this.getDeviceById(Number(res.lastInsertRowid));
    if (!created) throw new Error('Failed to load created device');
    return created;
  }

  public updateDevice(
    id: number,
    patch: Partial<{
      name: string;
      ipAddress: string;
      udpPort: number;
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
    }>
  ): DeviceRecord | null {
    const existing = this.getDeviceById(id);
    if (!existing) return null;

    const fields: string[] = [];
    const values: Array<string | number | null> = [];

    if (patch.name !== undefined) {
      fields.push('name = ?');
      values.push(patch.name);
    }
    if (patch.ipAddress !== undefined) {
      fields.push('ip_address = ?');
      values.push(patch.ipAddress);
    }
    if (patch.udpPort !== undefined) {
      fields.push('udp_port = ?');
      values.push(patch.udpPort);
    }
    if (patch.status !== undefined) {
      fields.push('status = ?');
      values.push(patch.status);
    }
    if (patch.batteryLevel !== undefined) {
      fields.push('battery_level = ?');
      values.push(patch.batteryLevel);
    }
    if (patch.firmwareVersion !== undefined) {
      fields.push('firmware_version = ?');
      values.push(patch.firmwareVersion);
    }
    if (patch.signalStrength !== undefined) {
      fields.push('signal_strength = ?');
      values.push(patch.signalStrength);
    }
    if (patch.volume !== undefined) {
      fields.push('volume = ?');
      values.push(patch.volume);
    }
    if (patch.muted !== undefined) {
      fields.push('muted = ?');
      values.push(patch.muted ? 1 : 0);
    }
    if (patch.micType !== undefined) {
      fields.push('mic_type = ?');
      values.push(patch.micType);
    }
    if (patch.inputGain !== undefined) {
      fields.push('input_gain = ?');
      values.push(patch.inputGain);
    }
    if (patch.noiseGateEnabled !== undefined) {
      fields.push('noise_gate_enabled = ?');
      values.push(patch.noiseGateEnabled ? 1 : 0);
    }
    if (patch.noiseGateThreshold !== undefined) {
      fields.push('noise_gate_threshold = ?');
      values.push(patch.noiseGateThreshold);
    }
    if (patch.pttActive !== undefined) {
      fields.push('ptt_active = ?');
      values.push(patch.pttActive ? 1 : 0);
    }
    if (patch.lastSeen !== undefined) {
      fields.push('last_seen = ?');
      values.push(patch.lastSeen);
    }

    if (fields.length === 0) return existing;

    values.push(id);
    this.db.prepare(`UPDATE devices SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.getDeviceById(id);
  }

  public deleteDevice(id: number): boolean {
    const res = this.db.prepare('DELETE FROM devices WHERE id = ?').run(id);
    return res.changes > 0;
  }

  public muteAllSpeakers(muted: boolean): DeviceRecord[] {
    this.db.prepare("UPDATE devices SET muted = ? WHERE role = 'RX'").run(muted ? 1 : 0);
    return this.listDevices();
  }

  // --- Speaker Groups ---
  public listGroups(): SpeakerGroupRecord[] {
    const rows = this.db.prepare('SELECT * FROM speaker_groups ORDER BY id ASC').all() as GroupRow[];
    const memberStmt = this.db.prepare('SELECT device_id FROM speaker_group_members WHERE group_id = ?');
    return rows.map((row) => {
      const members = memberStmt.all(row.id) as Array<{ device_id: number }>;
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        transportMode: row.transport_mode,
        multicastIp: row.multicast_ip,
        memberDeviceIds: members.map((m) => m.device_id),
        createdAt: row.created_at,
      };
    });
  }

  public getGroupById(id: number): SpeakerGroupRecord | null {
    const row = this.db.prepare('SELECT * FROM speaker_groups WHERE id = ?').get(id) as GroupRow | undefined;
    if (!row) return null;
    const members = this.db
      .prepare('SELECT device_id FROM speaker_group_members WHERE group_id = ?')
      .all(row.id) as Array<{ device_id: number }>;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      transportMode: row.transport_mode,
      multicastIp: row.multicast_ip,
      memberDeviceIds: members.map((m) => m.device_id),
      createdAt: row.created_at,
    };
  }

  public upsertGroup(input: {
    id?: number;
    name: string;
    description?: string | null;
    transportMode?: TransportMode;
    multicastIp?: string;
    memberDeviceIds?: number[];
  }): SpeakerGroupRecord {
    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      let groupId = input.id;
      if (groupId) {
        this.db
          .prepare(
            `UPDATE speaker_groups
             SET name = ?, description = ?, transport_mode = ?, multicast_ip = ?
             WHERE id = ?`
          )
          .run(
            input.name,
            input.description ?? null,
            input.transportMode ?? 'unicast',
            input.multicastIp ?? '239.255.10.10',
            groupId
          );
      } else {
        const res = this.db
          .prepare(
            `INSERT INTO speaker_groups (name, description, transport_mode, multicast_ip, created_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(
            input.name,
            input.description ?? null,
            input.transportMode ?? 'unicast',
            input.multicastIp ?? '239.255.10.10',
            now
          );
        groupId = Number(res.lastInsertRowid);
      }

      if (input.memberDeviceIds !== undefined) {
        this.db.prepare('DELETE FROM speaker_group_members WHERE group_id = ?').run(groupId);
        const insertMember = this.db.prepare(
          'INSERT OR IGNORE INTO speaker_group_members (group_id, device_id) VALUES (?, ?)'
        );
        for (const devId of input.memberDeviceIds.slice(0, MAX_ACTIVE_SPEAKERS)) {
          insertMember.run(groupId, devId);
        }
      }
      return groupId;
    });

    const id = tx();
    const group = this.getGroupById(id);
    if (!group) throw new Error('Failed to load speaker group');
    return group;
  }

  public deleteGroup(id: number): boolean {
    const res = this.db.prepare('DELETE FROM speaker_groups WHERE id = ?').run(id);
    return res.changes > 0;
  }

  // --- Audio Route ---
  public getAudioRoute(): AudioRouteState {
    const row = this.db.prepare('SELECT * FROM audio_routes WHERE id = 1').get() as AudioRouteRow;
    let targetIds: number[] = [];
    try {
      targetIds = JSON.parse(row.target_device_ids_json) as number[];
    } catch {
      targetIds = [];
    }
    return {
      active: row.active === 1,
      mode: row.mode,
      sourceType: row.source_type,
      sourceDeviceId: row.source_device_id,
      targetType: row.target_type,
      targetId: row.target_id,
      targetDeviceIds: targetIds,
      profile: row.profile,
      transportMode: row.transport_mode,
      masterVolume: row.master_volume,
      codec: row.codec,
      startedAt: row.started_at,
      updatedAt: row.updated_at,
    };
  }

  public updateAudioRoute(patch: Partial<AudioRouteState>): AudioRouteState {
    const current = this.getAudioRoute();
    const next: AudioRouteState = {
      ...current,
      ...patch,
      targetDeviceIds: (patch.targetDeviceIds ?? current.targetDeviceIds).slice(0, MAX_ACTIVE_SPEAKERS),
      updatedAt: new Date().toISOString(),
    };

    this.db
      .prepare(
        `UPDATE audio_routes SET
          active = ?, mode = ?, source_type = ?, source_device_id = ?,
          target_type = ?, target_id = ?, target_device_ids_json = ?,
          profile = ?, transport_mode = ?, master_volume = ?, codec = ?,
          started_at = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(
        next.active ? 1 : 0,
        next.mode,
        next.sourceType,
        next.sourceDeviceId,
        next.targetType,
        next.targetId,
        JSON.stringify(next.targetDeviceIds),
        next.profile,
        next.transportMode,
        next.masterVolume,
        next.codec,
        next.startedAt,
        next.updatedAt
      );

    return this.getAudioRoute();
  }

  // --- Network Settings & Range Tests ---
  public getNetworkSettings(): NetworkSettingsPublic {
    const row = this.db.prepare('SELECT * FROM network_settings WHERE id = 1').get() as NetworkRow;
    return {
      operationMode: row.operation_mode,
      routerSsid: row.router_ssid,
      hasRouterPassword: Boolean(row.router_password_enc),
      softapSsid: row.softap_ssid,
      hasSoftapPassword: Boolean(row.softap_password_enc),
      serverIp: row.server_ip,
      udpAudioPort: row.udp_audio_port,
      udpTelemetryPort: row.udp_telemetry_port,
      multicastGroupIp: row.multicast_group_ip,
      hardwareTested: row.hardware_tested === 1,
      updatedAt: row.updated_at,
    };
  }

  public updateNetworkSettings(
    patch: Partial<{
      operationMode: WifiOperationMode;
      routerSsid: string;
      routerPassword: string;
      softapSsid: string;
      softapPassword: string;
      serverIp: string;
      udpAudioPort: number;
      udpTelemetryPort: number;
      multicastGroupIp: string;
      hardwareTested: boolean;
    }>,
    sessionSecret: string
  ): NetworkSettingsPublic {
    const row = this.db.prepare('SELECT * FROM network_settings WHERE id = 1').get() as NetworkRow;
    const now = new Date().toISOString();

    const routerEnc =
      patch.routerPassword !== undefined && patch.routerPassword.length > 0
        ? encryptSensitiveValue(patch.routerPassword, sessionSecret)
        : row.router_password_enc;

    const softapEnc =
      patch.softapPassword !== undefined && patch.softapPassword.length > 0
        ? encryptSensitiveValue(patch.softapPassword, sessionSecret)
        : row.softap_password_enc;

    this.db
      .prepare(
        `UPDATE network_settings SET
          operation_mode = ?, router_ssid = ?, router_password_enc = ?,
          softap_ssid = ?, softap_password_enc = ?, server_ip = ?,
          udp_audio_port = ?, udp_telemetry_port = ?, multicast_group_ip = ?,
          hardware_tested = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(
        patch.operationMode ?? row.operation_mode,
        patch.routerSsid ?? row.router_ssid,
        routerEnc,
        patch.softapSsid ?? row.softap_ssid,
        softapEnc,
        patch.serverIp ?? row.server_ip,
        patch.udpAudioPort ?? row.udp_audio_port,
        patch.udpTelemetryPort ?? row.udp_telemetry_port,
        patch.multicastGroupIp ?? row.multicast_group_ip,
        patch.hardwareTested !== undefined ? (patch.hardwareTested ? 1 : 0) : row.hardware_tested,
        now
      );

    return this.getNetworkSettings();
  }

  public listRangeTests(): RangeTestRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM network_range_tests ORDER BY id DESC LIMIT 25')
      .all() as RangeTestRow[];
    return rows.map((r) => ({
      id: r.id,
      targetIp: r.target_ip,
      distanceMeters: r.distance_meters,
      rssiDbm: r.rssi_dbm,
      latencyMs: r.latency_ms,
      packetLossPct: r.packet_loss_pct,
      notes: r.notes,
      testedAt: r.tested_at,
    }));
  }

  public createRangeTest(input: {
    targetIp: string;
    distanceMeters: number;
    rssiDbm: number | null;
    latencyMs: number;
    packetLossPct: number;
    notes?: string | null;
  }): RangeTestRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO network_range_tests (target_ip, distance_meters, rssi_dbm, latency_ms, packet_loss_pct, notes, tested_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.targetIp,
        input.distanceMeters,
        input.rssiDbm,
        input.latencyMs,
        input.packetLossPct,
        input.notes ?? null,
        now
      );
    const row = this.db
      .prepare('SELECT * FROM network_range_tests WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as RangeTestRow;
    return {
      id: row.id,
      targetIp: row.target_ip,
      distanceMeters: row.distance_meters,
      rssiDbm: row.rssi_dbm,
      latencyMs: row.latency_ms,
      packetLossPct: row.packet_loss_pct,
      notes: row.notes,
      testedAt: row.tested_at,
    };
  }
}
