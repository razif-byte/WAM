import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { UdpAudioTransport } from '../server/audio/udpTransport.ts';
import { AuthService } from '../server/auth.ts';
import { WamDatabase } from '../server/db/database.ts';
import { MdnsDiscoveryService } from '../server/network/mdnsDiscovery.ts';
import { ControlWebSocketHub } from '../server/ws/controlWs.ts';

describe('WAM V1.0 REST API Integration', () => {
  let db: WamDatabase;
  let auth: AuthService;
  let udpTransport: UdpAudioTransport;
  let mdns: MdnsDiscoveryService;
  let wsHub: ControlWebSocketHub;
  let app: ReturnType<typeof createApiApp>;
  let token = '';

  beforeAll(() => {
    delete process.env.WAM_ADMIN_PASSWORD;
    db = new WamDatabase(':memory:');
    auth = new AuthService(db, 'integration_test_secret_key_32_bytes_long');
    udpTransport = new UdpAudioTransport(db);
    mdns = new MdnsDiscoveryService();
    wsHub = new ControlWebSocketHub(auth, db, udpTransport);
    app = createApiApp({ db, auth, udpTransport, mdns, wsHub });
  });

  afterAll(() => {
    wsHub.close();
    udpTransport.stopSockets();
    mdns.stop();
    db.close();
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await request(app).get('/api/devices');
    expect(res.status).toBe(401);
  });

  it('completes first-run admin setup and locks subsequent setup calls', async () => {
    const statusRes = await request(app).get('/api/auth/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.needsSetup).toBe(true);

    const setupRes = await request(app)
      .post('/api/auth/setup')
      .send({ username: 'admin', password: 'StrongWamPassword123' });
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.token).toBeTruthy();
    token = setupRes.body.token;

    const secondSetup = await request(app)
      .post('/api/auth/setup')
      .send({ username: 'admin2', password: 'AnotherPassword123' });
    expect(secondSetup.status).toBe(409);
  });

  it('registers devices, updates volume/mute, and enforces max 8 RX speakers', async () => {
    const txRes = await request(app)
      .post('/api/devices')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deviceId: 'esp32-tx-main',
        name: 'Podium Mic',
        role: 'TX',
        ipAddress: '192.168.1.101',
        udpPort: 5004,
      });
    expect(txRes.status).toBe(201);

    const rxIds: number[] = [];
    for (let i = 1; i <= 8; i++) {
      const rxRes = await request(app)
        .post('/api/devices')
        .set('Authorization', `Bearer ${token}`)
        .send({
          deviceId: `esp32-rx-0${i}`,
          name: `Speaker ${i}`,
          role: 'RX',
          ipAddress: `192.168.1.${110 + i}`,
          udpPort: 5004,
        });
      expect(rxRes.status).toBe(201);
      rxIds.push(rxRes.body.device.id);
    }

    // 9th RX speaker must be rejected
    const ninth = await request(app)
      .post('/api/devices')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deviceId: 'esp32-rx-09',
        name: 'Speaker 9',
        role: 'RX',
        ipAddress: '192.168.1.119',
        udpPort: 5004,
      });
    expect(ninth.status).toBe(400);

    const volRes = await request(app)
      .post(`/api/devices/${rxIds[0]}/volume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ volume: 65 });
    expect(volRes.status).toBe(200);
    expect(volRes.body.device.volume).toBe(65);

    const muteRes = await request(app)
      .post(`/api/devices/${rxIds[0]}/mute`)
      .set('Authorization', `Bearer ${token}`)
      .send({ muted: true });
    expect(muteRes.status).toBe(200);
    expect(muteRes.body.device.muted).toBe(true);
  });

  it('manages speaker groups, audio routing, start/stop, and emergency stop', async () => {
    const groupsRes = await request(app)
      .get('/api/groups')
      .set('Authorization', `Bearer ${token}`);
    expect(groupsRes.status).toBe(200);
    expect(groupsRes.body.groups.length).toBeGreaterThanOrEqual(3);

    const routeRes = await request(app)
      .post('/api/audio/route')
      .set('Authorization', `Bearer ${token}`)
      .send({
        mode: 'all_speakers',
        targetType: 'all',
        profile: 'music',
        transportMode: 'unicast',
      });
    expect(routeRes.status).toBe(200);
    expect(routeRes.body.audio.profile).toBe('music');

    const startRes = await request(app)
      .post('/api/audio/start')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(startRes.status).toBe(200);
    expect(startRes.body.audio.active).toBe(true);

    const statusRes = await request(app)
      .get('/api/system/status')
      .set('Authorization', `Bearer ${token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.hardwareTested).toBe(false);
    expect(statusRes.body.maxActiveSpeakers).toBe(8);

    const estopRes = await request(app)
      .post('/api/audio/emergency-stop')
      .set('Authorization', `Bearer ${token}`);
    expect(estopRes.status).toBe(200);
    expect(estopRes.body.audio.active).toBe(false);
    expect(estopRes.body.devices.every((d: { role: string; muted: boolean }) => d.role !== 'RX' || d.muted)).toBe(true);
  });

  it('never leaks Wi-Fi passwords in network settings API responses', async () => {
    const putRes = await request(app)
      .put('/api/network/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routerSsid: 'Lab-WiFi-5G',
        routerPassword: 'SuperSecretRouterPassword!',
      });
    expect(putRes.status).toBe(200);
    expect(putRes.body.settings.hasRouterPassword).toBe(true);
    expect(JSON.stringify(putRes.body)).not.toContain('SuperSecretRouterPassword!');

    const getRes = await request(app)
      .get('/api/network/settings')
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(JSON.stringify(getRes.body)).not.toContain('SuperSecretRouterPassword!');
  });
});
