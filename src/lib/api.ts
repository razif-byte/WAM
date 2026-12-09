import type {
  AudioRouteState,
  DeviceRecord,
  DiscoveredNode,
  NetworkSettingsPublic,
  RangeTestRecord,
  SpeakerGroupRecord,
  SystemStatusResponse,
} from '../../server/types';

export interface AuthStatusResponse {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  authenticated: boolean;
  username: string | null;
}

export class ApiClient {
  private token: string | null = null;

  public setToken(token: string | null): void {
    this.token = token;
  }

  public getToken(): string | null {
    return this.token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.token) {
      headers.set('Authorization', `Bearer ${this.token}`);
    }

    const res = await fetch(path, {
      ...init,
      headers,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  public getAuthStatus(): Promise<AuthStatusResponse> {
    return this.request<AuthStatusResponse>('/api/auth/status');
  }

  public setupAdmin(username: string, password: string): Promise<{ token: string; username: string; expiresAt: string }> {
    return this.request('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  public login(username: string, password: string): Promise<{ token: string; username: string; expiresAt: string }> {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  public logout(): Promise<{ ok: boolean }> {
    return this.request('/api/auth/logout', { method: 'POST' });
  }

  public getSystemStatus(): Promise<SystemStatusResponse> {
    return this.request('/api/system/status');
  }

  public listDevices(): Promise<{ devices: DeviceRecord[] }> {
    return this.request('/api/devices');
  }

  public createDevice(payload: {
    deviceId: string;
    name: string;
    role: 'TX' | 'RX';
    ipAddress: string;
    udpPort: number;
    firmwareVersion?: string | null;
    micType?: 'digital' | 'analog';
  }): Promise<{ device: DeviceRecord }> {
    return this.request('/api/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public updateDevice(
    id: number,
    payload: Partial<{
      name: string;
      ipAddress: string;
      udpPort: number;
      micType: 'digital' | 'analog';
      inputGain: number;
      noiseGateEnabled: boolean;
      noiseGateThreshold: number;
      pttActive: boolean;
    }>
  ): Promise<{ device: DeviceRecord }> {
    return this.request(`/api/devices/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  public deleteDevice(id: number): Promise<{ ok: boolean }> {
    return this.request(`/api/devices/${id}`, { method: 'DELETE' });
  }

  public setDeviceVolume(id: number, volume: number): Promise<{ device: DeviceRecord }> {
    return this.request(`/api/devices/${id}/volume`, {
      method: 'POST',
      body: JSON.stringify({ volume }),
    });
  }

  public setDeviceMute(id: number, muted: boolean): Promise<{ device: DeviceRecord }> {
    return this.request(`/api/devices/${id}/mute`, {
      method: 'POST',
      body: JSON.stringify({ muted }),
    });
  }

  public listGroups(): Promise<{ groups: SpeakerGroupRecord[] }> {
    return this.request('/api/groups');
  }

  public saveGroup(payload: {
    id?: number;
    name: string;
    description?: string | null;
    transportMode: 'unicast' | 'multicast';
    multicastIp: string;
    memberDeviceIds: number[];
  }): Promise<{ group: SpeakerGroupRecord }> {
    return this.request('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public deleteGroup(id: number): Promise<{ ok: boolean }> {
    return this.request(`/api/groups/${id}`, { method: 'DELETE' });
  }

  public setAudioRoute(payload: Partial<AudioRouteState>): Promise<{ audio: AudioRouteState }> {
    return this.request('/api/audio/route', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public startAudio(payload?: Partial<AudioRouteState>): Promise<{ audio: AudioRouteState; targetCount: number }> {
    return this.request('/api/audio/start', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  }

  public stopAudio(): Promise<{ audio: AudioRouteState }> {
    return this.request('/api/audio/stop', { method: 'POST' });
  }

  public emergencyStop(): Promise<{ audio: AudioRouteState; devices: DeviceRecord[] }> {
    return this.request('/api/audio/emergency-stop', { method: 'POST' });
  }

  public setMasterVolume(volume: number): Promise<{ audio: AudioRouteState }> {
    return this.request('/api/audio/master-volume', {
      method: 'POST',
      body: JSON.stringify({ volume }),
    });
  }

  public muteAllSpeakers(muted: boolean): Promise<{ devices: DeviceRecord[] }> {
    return this.request('/api/audio/mute-all', {
      method: 'POST',
      body: JSON.stringify({ muted }),
    });
  }

  public getNetworkSettings(): Promise<{ settings: NetworkSettingsPublic }> {
    return this.request('/api/network/settings');
  }

  public updateNetworkSettings(payload: Record<string, unknown>): Promise<{ settings: NetworkSettingsPublic }> {
    return this.request('/api/network/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  public discoverMdns(): Promise<{ discovered: DiscoveredNode[]; mdnsAvailable: boolean }> {
    return this.request('/api/network/discover', { method: 'POST' });
  }

  public listRangeTests(): Promise<{ tests: RangeTestRecord[] }> {
    return this.request('/api/network/range-tests');
  }

  public runRangeTest(payload: {
    targetIp: string;
    distanceMeters: number;
    rssiDbm?: number | null;
    notes?: string | null;
  }): Promise<{ test: RangeTestRecord; probe: { reachable: boolean; latencyMs: number } }> {
    return this.request('/api/network/range-test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

export const apiClient = new ApiClient();
