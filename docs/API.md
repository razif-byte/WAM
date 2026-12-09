# WAM V1.0 API & Protocol Documentation

## Authentication
All operational `/api/*` endpoints (except `/api/health`, `/api/auth/status`, `/api/auth/setup`, `/api/auth/login`) require an `Authorization: Bearer <token>` header.

- `GET /api/auth/status` — Returns `{ needsSetup, envPasscodeConfigured, authenticated, username }`.
- `POST /api/auth/setup` — One-time first-run admin claim `{ username, password }` (active only when `WAM_ADMIN_PASSWORD` is unset and no admin exists).
- `POST /api/auth/login` — Authenticates admin credentials and returns `{ token, username, expiresAt }`.
- `POST /api/auth/logout` — Revokes the active session token.

## Devices
- `GET /api/devices` — Lists all registered ESP32-S3 TX and RX nodes.
- `POST /api/devices` — Registers a device `{ deviceId, name, role: "TX"|"RX", ipAddress, udpPort, macAddress?, firmwareVersion?, micType? }`. Enforces maximum 8 RX speakers.
- `PATCH /api/devices/:id` — Updates name, IP, port, `micType` (`digital`|`analog`), `inputGain` (0–36 dB), `noiseGateEnabled`, `noiseGateThreshold` (-80..0 dBFS), or `pttActive`.
- `DELETE /api/devices/:id` — Unregisters a device.
- `POST /api/devices/:id/volume` — Sets speaker volume `{ volume: 0..100 }`.
- `POST /api/devices/:id/mute` — Sets mute state `{ muted: boolean }`.

## Speaker Groups
- `GET /api/groups` — Lists all speaker groups (`Group A`, `Group B`, `All Speakers`, custom).
- `POST /api/groups` — Creates or updates a group `{ id?, name, description?, transportMode: "unicast"|"multicast", multicastIp, memberDeviceIds }`.
- `DELETE /api/groups/:id` — Deletes a speaker group.

## Audio Control & Routing
- `POST /api/audio/route` — Configures routing mode (`mic_to_speaker`, `two_way_audio`, `one_mic_to_multi_speaker`, `web_mic_to_speaker`, `group_speaker`, `individual_speaker`, `all_speakers`), `profile` (`voice`|`music`), `transportMode` (`unicast`|`multicast`), and targets.
- `POST /api/audio/start` — Activates audio routing and notifies target RX nodes via UDP control packet.
- `POST /api/audio/stop` — Stops active audio routing.
- `POST /api/audio/emergency-stop` — Immediately stops streaming and mutes all RX speakers.
- `POST /api/audio/master-volume` — Updates master volume `{ volume: 0..100 }`.
- `POST /api/audio/mute-all` — Mutes or unmutes all RX speakers `{ muted: boolean }`.

## System & Network
- `GET /api/system/status` — Returns uptime, active speaker/TX counts, Wi-Fi mode, audio route state, UDP jitter/packet-loss telemetry, and hardware verification status.
- `GET /api/network/settings` — Returns network configuration (Wi-Fi passwords are never returned; only `hasRouterPassword` / `hasSoftapPassword` booleans).
- `PUT /api/network/settings` — Updates Router/SoftAP configuration, server IP, UDP audio/telemetry ports, multicast IP, and hardware verification flag.
- `POST /api/network/discover` — Runs mDNS (`_wam._udp`, `_wam-audio._udp`) discovery on the local LAN.
- `GET /api/network/range-tests` — Lists recorded UDP link & range test measurements.
- `POST /api/network/range-test` — Probes target ESP32-S3 IP via UDP telemetry ping and saves distance, RSSI, latency, and packet loss.

## WebSocket Events (`/ws/control?token=<token>`)
All real-time events are JSON objects `{ event, payload, timestamp }`:
- `device_online`
- `device_offline`
- `audio_started`
- `audio_stopped`
- `volume_changed`
- `mute_changed`
- `telemetry_update`

## ESP32-S3 UDP Audio Protocol (Port 5004)
- **Format**: PCM16 mono, 16,000 Hz, 320 samples per packet (20 ms frame = 640 bytes PCM payload).
- **16-Byte Header** (Big Endian):
  - Bytes `0..1`: Magic `"WA"` (`0x57, 0x41`)
  - Byte `2`: Version (`0x10`) | Codec ID (`1` = PCM16 Mono 16kHz, `2` = Opus Voice stub, `3` = Opus Music stub)
  - Byte `3`: Flags (`0x01` PTT, `0x02` Music profile, `0x04` Muted)
  - Bytes `4..7`: Sequence Number (`uint32`)
  - Bytes `8..11`: Timestamp (`uint32`)
  - Bytes `12..13`: Stream ID (`uint16`)
  - Bytes `14..15`: Payload Length (`uint16`, `640` for PCM16)
  - Bytes `16..655`: PCM16 Little-Endian Audio Samples
