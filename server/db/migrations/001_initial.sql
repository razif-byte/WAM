-- WAM V1.0 SQLite Initial Schema & Migration 001

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('TX', 'RX')),
  ip_address TEXT NOT NULL,
  udp_port INTEGER NOT NULL DEFAULT 5004 CHECK (udp_port BETWEEN 1 AND 65535),
  mac_address TEXT,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  battery_level INTEGER CHECK (battery_level IS NULL OR (battery_level BETWEEN 0 AND 100)),
  firmware_version TEXT,
  signal_strength INTEGER CHECK (signal_strength IS NULL OR (signal_strength BETWEEN -120 AND 0)),
  volume INTEGER NOT NULL DEFAULT 75 CHECK (volume BETWEEN 0 AND 100),
  muted INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  mic_type TEXT NOT NULL DEFAULT 'digital' CHECK (mic_type IN ('digital', 'analog')),
  input_gain INTEGER NOT NULL DEFAULT 18 CHECK (input_gain BETWEEN 0 AND 36),
  noise_gate_enabled INTEGER NOT NULL DEFAULT 1 CHECK (noise_gate_enabled IN (0, 1)),
  noise_gate_threshold INTEGER NOT NULL DEFAULT -42 CHECK (noise_gate_threshold BETWEEN -80 AND 0),
  ptt_active INTEGER NOT NULL DEFAULT 0 CHECK (ptt_active IN (0, 1)),
  last_seen TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS speaker_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  transport_mode TEXT NOT NULL DEFAULT 'unicast' CHECK (transport_mode IN ('unicast', 'multicast')),
  multicast_ip TEXT NOT NULL DEFAULT '239.255.10.10',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS speaker_group_members (
  group_id INTEGER NOT NULL,
  device_id INTEGER NOT NULL,
  PRIMARY KEY (group_id, device_id),
  FOREIGN KEY (group_id) REFERENCES speaker_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audio_routes (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  mode TEXT NOT NULL DEFAULT 'mic_to_speaker',
  source_type TEXT NOT NULL DEFAULT 'esp32_tx' CHECK (source_type IN ('esp32_tx', 'web_mic')),
  source_device_id INTEGER,
  target_type TEXT NOT NULL DEFAULT 'all' CHECK (target_type IN ('individual', 'multi', 'group', 'all')),
  target_id INTEGER,
  target_device_ids_json TEXT NOT NULL DEFAULT '[]',
  profile TEXT NOT NULL DEFAULT 'voice' CHECK (profile IN ('voice', 'music')),
  transport_mode TEXT NOT NULL DEFAULT 'unicast' CHECK (transport_mode IN ('unicast', 'multicast')),
  master_volume INTEGER NOT NULL DEFAULT 80 CHECK (master_volume BETWEEN 0 AND 100),
  codec TEXT NOT NULL DEFAULT 'pcm16_mono_16khz',
  started_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS network_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  operation_mode TEXT NOT NULL DEFAULT 'router' CHECK (operation_mode IN ('router', 'softap')),
  router_ssid TEXT NOT NULL DEFAULT 'WAM-STUDIO-LAN',
  router_password_enc TEXT,
  softap_ssid TEXT NOT NULL DEFAULT 'WAM-ESP32-SETUP',
  softap_password_enc TEXT,
  server_ip TEXT NOT NULL DEFAULT '0.0.0.0',
  udp_audio_port INTEGER NOT NULL DEFAULT 5004 CHECK (udp_audio_port BETWEEN 1024 AND 65535),
  udp_telemetry_port INTEGER NOT NULL DEFAULT 5005 CHECK (udp_telemetry_port BETWEEN 1024 AND 65535),
  multicast_group_ip TEXT NOT NULL DEFAULT '239.255.10.10',
  hardware_tested INTEGER NOT NULL DEFAULT 0 CHECK (hardware_tested IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS network_range_tests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_ip TEXT NOT NULL,
  distance_meters REAL NOT NULL,
  rssi_dbm INTEGER,
  latency_ms REAL NOT NULL,
  packet_loss_pct REAL NOT NULL,
  notes TEXT,
  tested_at TEXT NOT NULL
);
