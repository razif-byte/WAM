import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { AuthService } from '../auth.ts';
import type { UdpAudioTransport } from '../audio/udpTransport.ts';
import type { WamDatabase } from '../db/database.ts';

export type ControlEventName =
  | 'device_online'
  | 'device_offline'
  | 'audio_started'
  | 'audio_stopped'
  | 'volume_changed'
  | 'mute_changed'
  | 'telemetry_update';

export class ControlWebSocketHub {
  private readonly controlWss: WebSocketServer;
  private readonly micIngestWss: WebSocketServer;
  private readonly auth: AuthService;
  private readonly db: WamDatabase;
  private readonly udpTransport: UdpAudioTransport;
  private telemetryTimer: NodeJS.Timeout | null = null;

  constructor(auth: AuthService, db: WamDatabase, udpTransport: UdpAudioTransport) {
    this.auth = auth;
    this.db = db;
    this.udpTransport = udpTransport;

    this.controlWss = new WebSocketServer({ noServer: true });
    this.micIngestWss = new WebSocketServer({ noServer: true });

    this.controlWss.on('connection', (ws) => {
      ws.send(
        JSON.stringify({
          event: 'telemetry_update',
          payload: {
            audio: this.db.getAudioRoute(),
            metrics: this.udpTransport.getMetrics(),
            devices: this.db.listDevices(),
          },
          timestamp: new Date().toISOString(),
        })
      );
    });

    this.micIngestWss.on('connection', (ws) => {
      ws.on('message', (data, isBinary) => {
        if (!isBinary) return;
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        const { rmsDbfs } = this.udpTransport.ingestWebMicPcmFrame(buf);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'mic_level', rmsDbfs }));
        }
      });
    });

    // Bridge UDP transport events to WebSocket clients
    this.udpTransport.on('device_online', (device) => {
      this.broadcast('device_online', { device });
    });
    this.udpTransport.on('device_offline', (device) => {
      this.broadcast('device_offline', { device });
    });
    this.udpTransport.on('telemetry_update', (payload) => {
      this.broadcast('telemetry_update', payload);
    });

    // Periodic heartbeat for offline device timeout detection & metrics broadcast
    this.telemetryTimer = setInterval(() => {
      this.checkStaleDevices();
      if (this.controlWss.clients.size > 0) {
        this.broadcast('telemetry_update', {
          audio: this.db.getAudioRoute(),
          metrics: this.udpTransport.getMetrics(),
        });
      }
    }, 3000);
  }

  private checkStaleDevices(): void {
    const now = Date.now();
    const devices = this.db.listDevices();
    for (const d of devices) {
      if (d.status === 'online' && d.lastSeen) {
        const ageMs = now - new Date(d.lastSeen).getTime();
        if (ageMs > 20000) {
          const updated = this.db.updateDevice(d.id, { status: 'offline' });
          if (updated) {
            this.broadcast('device_offline', { device: updated });
          }
        }
      }
    }
  }

  public handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const url = new URL(request.url || '/', 'http://localhost');
    if (url.pathname !== '/ws/control' && url.pathname !== '/ws/mic-ingest') {
      return false;
    }

    const token = url.searchParams.get('token') || undefined;
    const verified = this.auth.verifyBearerToken(token);
    if (!verified) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return true;
    }

    const targetWss = url.pathname === '/ws/mic-ingest' ? this.micIngestWss : this.controlWss;
    targetWss.handleUpgrade(request, socket, head, (ws) => {
      targetWss.emit('connection', ws, request);
    });
    return true;
  }

  public broadcast(event: ControlEventName, payload: unknown): void {
    const message = JSON.stringify({
      event,
      payload,
      timestamp: new Date().toISOString(),
    });
    for (const client of this.controlWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  public close(): void {
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
    this.controlWss.close();
    this.micIngestWss.close();
  }
}
