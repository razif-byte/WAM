# Wi-Fi Audio Manager (WAM V1.0)

Aplikasi web dan pelayan kawalan audio tanpa wayar masa nyata untuk sistem mikrofon (TX) dan speaker (RX, maksimum 8 unit) berasaskan **ESP32-S3**.

## Ciri Utama
- **Pengangkutan Audio UDP**: Protokol prototaip `PCM16 Mono, 16 kHz, 320 samples / 20 ms` (header WAM 16-bait + 640-bait payload) dengan *abstraction layer* untuk Opus (`voice` / `music`).
- **Kawalan Masa Nyata**: REST API + WebSocket (`/ws/control`) untuk peristiwa `device_online`, `device_offline`, `audio_started`, `audio_stopped`, `volume_changed`, `mute_changed`, dan `telemetry_update`.
- **7 Mod Penghalaan Audio**: Mic-to-Speaker, Two-Way Audio, One-to-Many, Android/Web Mic-to-Speaker (Web Audio API → UDP), Group Speaker, Individual Speaker, dan All Speakers.
- **Keselamatan**: Pengesahan pentadbir (`scrypt` + token Bearer dalam memori), pengesahan input `zod`, *rate limiting*, dan kata laluan Wi-Fi tidak pernah didedahkan ke frontend.
- **PWA & Dwibahasa**: Sokongan Dark/Light mode, Bahasa Melayu & English, dan boleh dipasang sebagai PWA.

---

## Panduan Pemasangan Linux Tempatan (Termasuk Lenovo ThinkPad X250)

### 1. Keperluan Sistem (Ubuntu 22.04 / 24.04 LTS atau Debian 12)
```bash
sudo apt update
sudo apt install -y curl git build-essential python3 avahi-daemon avahi-utils
```
*Nota: `avahi-daemon` membolehkan penemuan peranti mDNS (`_wam._udp`) pada rangkaian LAN ThinkPad X250.*

### 2. Pasang Node.js 22 LTS
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

### 3. Pasang & Jalankan WAM V1.0
```bash
git clone <repo-url> wam-v1
cd wam-v1
cp .env.example .env
# Edit .env dan tetapkan WAM_ADMIN_PASSWORD serta WAM_HOST_IP (IP LAN ThinkPad X250)
npm ci
npm run build
NODE_ENV=production node server.ts
```

### 4. Konfigurasi Firewall (UFW)
Benarkan trafik Web UI/WS, UDP Audio, UDP Telemetry, dan mDNS:
```bash
sudo ufw allow 3000/tcp
sudo ufw allow 5004/udp
sudo ufw allow 5005/udp
sudo ufw allow 5353/udp
```

### 5. Perkhidmatan `systemd` (Auto-mula pada Lenovo ThinkPad X250)
Cipta `/etc/systemd/system/wam-v1.service`:
```ini
[Unit]
Description=Wi-Fi Audio Manager (WAM V1.0)
After=network-online.target avahi-daemon.service
Wants=network-online.target

[Service]
Type=simple
User=wam
WorkingDirectory=/opt/wam-v1
Environment=NODE_ENV=production
EnvironmentFile=/opt/wam-v1/.env
ExecStart=/usr/bin/node /opt/wam-v1/server.ts
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```
Aktifkan perkhidmatan:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now wam-v1
```

### 6. Menjalankan Dengan Docker
```bash
cp .env.example .env
docker compose up -d --build
```
`docker-compose.yml` menggunakan `network_mode: host` supaya mDNS dan trafik UDP port `5004`/`5005` sampai ke ESP32-S3 tanpa halangan NAT.

---

## Ujian & Dokumentasi
- **Ujian Unit & Integrasi**: `npm test`
- **Dokumentasi API & Protokol UDP**: `docs/API.md`
- **Skema & Migrasi SQLite**: `server/db/migrations/001_initial.sql`
- **Contoh Firmware ESP32-S3**: `firmware/esp32s3_wam_tx_rx/`

> **Nota Perkakasan**: Sistem ini menyediakan enjin rangkaian UDP dan pemantauan jujukan paket yang lengkap, namun penstriman audio sebenar hanya boleh disahkan selepas ujian fizikal dengan modul ESP32-S3 TX/RX pada rangkaian Wi-Fi anda.
