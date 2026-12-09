import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createApiApp } from './server/app.ts';
import { UdpAudioTransport } from './server/audio/udpTransport.ts';
import { AuthService } from './server/auth.ts';
import { WamDatabase } from './server/db/database.ts';
import { MdnsDiscoveryService } from './server/network/mdnsDiscovery.ts';
import { ControlWebSocketHub } from './server/ws/controlWs.ts';

async function bootstrap(): Promise<void> {
  const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
  const port = isDev ? 3000 : Number(process.env.PORT) || 3000;
  const dbPath = process.env.WAM_DB_PATH || path.resolve(process.cwd(), 'data', 'wam.db');

  const db = new WamDatabase(dbPath);
  const auth = new AuthService(db);
  const udpTransport = new UdpAudioTransport(db);
  const mdns = new MdnsDiscoveryService();
  const wsHub = new ControlWebSocketHub(auth, db, udpTransport);

  const app = createApiApp({ db, auth, udpTransport, mdns, wsHub });
  const server = http.createServer(app);

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));

  if (isDev || !hasDistBuild) {
    const { createServer: createViteServer } = await import('vite');
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server } : false,
        ws: { server },
        watch: hmrEnabled ? {} : null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('upgrade', (request, socket, head) => {
    const handled = wsHub.handleUpgrade(request, socket, head);
    if (!handled && isDev) {
      // Let Vite handle non-WAM HMR paths when HMR is enabled
      return;
    }
    if (!handled) {
      socket.destroy();
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`WAM V1.0 server listening on http://0.0.0.0:${port}`);
    // Start hardware network transports after HTTP listener is bound so health checks pass immediately
    try {
      udpTransport.start();
    } catch (err) {
      console.warn('[UDP] transport startup skipped:', err);
    }
    try {
      mdns.start();
    } catch (err) {
      console.warn('[mDNS] discovery startup skipped:', err);
    }
  });

  const shutdown = () => {
    wsHub.close();
    udpTransport.stopSockets();
    mdns.stop();
    db.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start WAM V1.0 server:', err);
  process.exit(1);
});
