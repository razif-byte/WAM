import { Bonjour, type Service } from 'bonjour-service';
import type { DiscoveredNode } from '../types.ts';

export class MdnsDiscoveryService {
  private bonjour: Bonjour | null = null;
  private discovered = new Map<string, DiscoveredNode>();
  public available = false;

  public start(): void {
    try {
      this.bonjour = new Bonjour({}, (err: unknown) => {
        this.available = false;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[mDNS] multicast unavailable in this environment:', msg);
      });
      this.available = true;
      this.scanOnce(2500).catch(() => {
        // Ignore startup scan errors in isolated containers
      });
    } catch {
      this.available = false;
    }
  }

  public async scanOnce(durationMs = 2000): Promise<DiscoveredNode[]> {
    if (!this.bonjour) {
      return Array.from(this.discovered.values());
    }

    return new Promise((resolve) => {
      const browsers: Array<{ stop: () => void }> = [];

      const handleService = (service: Service) => {
        const ipv4 = (service.addresses || []).find((addr) => /^\d{1,3}(\.\d{1,3}){3}$/.test(addr));
        if (!ipv4) return;
        const txt = (service.txt || {}) as Record<string, string>;
        const isWamService =
          service.type === 'wam' ||
          service.type === 'wam-audio' ||
          Boolean(txt.wam_role) ||
          service.name.toLowerCase().includes('wam') ||
          service.name.toLowerCase().includes('esp32');

        if (!isWamService) return;

        const role = txt.wam_role === 'TX' || service.name.toUpperCase().includes('TX') ? 'TX' : 'RX';
        const deviceId = txt.device_id || `esp32-${ipv4.replace(/\./g, '-')}`;

        this.discovered.set(deviceId, {
          name: service.name,
          host: service.host || ipv4,
          ipAddress: ipv4,
          port: service.port || 5004,
          role,
          deviceId,
          firmwareVersion: txt.fw || null,
          discoveredAt: new Date().toISOString(),
        });
      };

      try {
        browsers.push(this.bonjour!.find({ type: 'wam', protocol: 'udp' }, handleService));
        browsers.push(this.bonjour!.find({ type: 'wam-audio', protocol: 'udp' }, handleService));
        browsers.push(this.bonjour!.find({ type: 'http', protocol: 'tcp' }, handleService));
      } catch {
        this.available = false;
      }

      setTimeout(() => {
        for (const b of browsers) {
          try {
            b.stop();
          } catch {
            // ignore
          }
        }
        resolve(Array.from(this.discovered.values()));
      }, durationMs);
    });
  }

  public getCached(): DiscoveredNode[] {
    return Array.from(this.discovered.values());
  }

  public stop(): void {
    if (this.bonjour) {
      try {
        this.bonjour.destroy();
      } catch {
        // ignore
      }
      this.bonjour = null;
    }
  }
}
