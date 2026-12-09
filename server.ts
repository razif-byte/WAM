import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createApiApp } from './server/app.ts';
import { UdpAudioTransport } from './server/audio/udpTransport.ts';
import { AuthService } from './server/auth.ts';
import { WamDatabase } from './server/db/database.ts';
import { MdnsDiscoveryService } from './server/network/mdnsDiscovery.ts';
import { ControlWebSocketHub } from './server/ws/controlWs.ts';

async function bootstrap(): Promise<void> {
  const port = process.env.NODE_ENV !== 'production' ? 3000 : Number(process.env.PORT || 3000);
  const dbPath = process.env.WAM_DB_PATH || path.resolve(process.cwd(), 'data', 'wam.db');

  const db = new WamDatabase(dbPath);
  const auth = new AuthService(db);
  const udpTransport = new UdpAudioTransport(db);
  const mdns = new MdnsDiscoveryService();
  const wsHub = new ControlWebSocketHub(auth, db, udpTransport);

  udpTransport.start();
  mdns.start();

  const app = createApiApp({ db, auth, udpTransport, mdns, wsHub });
  const server = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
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
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('upgrade', (request, socket, head) => {
    const handled = wsHub.handleUpgrade(request, socket, head);
    if (!handled && process.env.NODE_ENV !== 'production') {
      // Let Vite handle non-WAM HMR paths when HMR is enabled
      return;
    }
    if (!handled) {
      socket.destroy();
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`WAM V1.0 server listening on http://0.0.0.0:${port}`);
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
