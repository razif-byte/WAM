/**
 * WAM V1.0 Audio Codec & Packet Framing Abstraction
 *
 * Prototype wire protocol:
 * - Magic: 2 bytes ("WA" = 0x57, 0x41)
 * - Version & Codec ID: 1 byte (high nibble = version 1, low nibble = codecId: 1=PCM16_16K, 2=OPUS_VOICE, 3=OPUS_MUSIC)
 * - Flags: 1 byte (bit 0 = PTT, bit 1 = Voice/Music hint, bit 2 = Muted)
 * - Sequence Number: 4 bytes uint32 BE
 * - Timestamp (sample/ms): 4 bytes uint32 BE
 * - Stream / Source ID: 2 bytes uint16 BE
 * - Payload Length: 2 bytes uint16 BE (640 bytes for 320 samples PCM16 mono @ 16kHz / 20ms)
 * Total Header = 16 bytes
 */

export const WAM_PACKET_MAGIC_0 = 0x57; // 'W'
export const WAM_PACKET_MAGIC_1 = 0x41; // 'A'
export const WAM_HEADER_BYTES = 16;

export const CODEC_ID_PCM16_MONO_16KHZ = 1;
export const CODEC_ID_OPUS_VOICE = 2;
export const CODEC_ID_OPUS_MUSIC = 3;

export interface WamAudioPacketHeader {
  version: number;
  codecId: number;
  flags: number;
  sequence: number;
  timestamp: number;
  streamId: number;
  payloadLength: number;
}

export interface AudioCodec {
  readonly id: number;
  readonly name: string;
  readonly sampleRateHz: number;
  readonly channels: number;
  readonly frameSamples: number;
  readonly frameDurationMs: number;
  encodeFrame(pcmSamples: Int16Array): Buffer;
  decodeFrame(payload: Buffer): Int16Array;
}

export class Pcm16MonoCodec implements AudioCodec {
  public readonly id = CODEC_ID_PCM16_MONO_16KHZ;
  public readonly name = 'PCM16 Mono 16 kHz';
  public readonly sampleRateHz = 16000;
  public readonly channels = 1;
  public readonly frameSamples = 320; // 20 ms at 16,000 Hz
  public readonly frameDurationMs = 20;

  public encodeFrame(pcmSamples: Int16Array): Buffer {
    const sampleCount = Math.min(pcmSamples.length, this.frameSamples);
    const out = Buffer.allocUnsafe(this.frameSamples * 2);
    out.fill(0);
    for (let i = 0; i < sampleCount; i++) {
      out.writeInt16LE(pcmSamples[i], i * 2);
    }
    return out;
  }

  public decodeFrame(payload: Buffer): Int16Array {
    const count = Math.floor(payload.length / 2);
    const samples = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      samples[i] = payload.readInt16LE(i * 2);
    }
    return samples;
  }
}

/**
 * Abstraction slot for future Opus encoder/decoder (@discordjs/opus or opusscript)
 * supporting separate Voice (24-32 kbps) and Music (64-96 kbps) profiles.
 */
export class OpusCodecStub implements AudioCodec {
  public readonly id: number;
  public readonly name: string;
  public readonly sampleRateHz = 16000;
  public readonly channels = 1;
  public readonly frameSamples = 320;
  public readonly frameDurationMs = 20;
  public readonly profile: 'voice' | 'music';

  constructor(profile: 'voice' | 'music' = 'voice') {
    this.profile = profile;
    this.id = profile === 'music' ? CODEC_ID_OPUS_MUSIC : CODEC_ID_OPUS_VOICE;
    this.name = profile === 'music' ? 'Opus Music Profile (Abstraction)' : 'Opus Voice Profile (Abstraction)';
  }

  public encodeFrame(_pcmSamples: Int16Array): Buffer {
    throw new Error(`Opus native codec (${this.profile}) is not linked; use PCM16 Mono 16 kHz prototype codec.`);
  }

  public decodeFrame(_payload: Buffer): Int16Array {
    throw new Error(`Opus native codec (${this.profile}) is not linked; use PCM16 Mono 16 kHz prototype codec.`);
  }
}

export function buildWamPacket(params: {
  codecId: number;
  flags?: number;
  sequence: number;
  timestamp: number;
  streamId: number;
  payload: Buffer;
}): Buffer {
  const header = Buffer.allocUnsafe(WAM_HEADER_BYTES);
  header[0] = WAM_PACKET_MAGIC_0;
  header[1] = WAM_PACKET_MAGIC_1;
  header[2] = (1 << 4) | (params.codecId & 0x0f);
  header[3] = (params.flags ?? 0) & 0xff;
  header.writeUInt32BE(params.sequence >>> 0, 4);
  header.writeUInt32BE(params.timestamp >>> 0, 8);
  header.writeUInt16BE(params.streamId & 0xffff, 12);
  header.writeUInt16BE(params.payload.length & 0xffff, 14);
  return Buffer.concat([header, params.payload]);
}

export function parseWamPacket(packet: Buffer): { header: WamAudioPacketHeader; payload: Buffer } | null {
  if (packet.length < WAM_HEADER_BYTES) return null;
  if (packet[0] !== WAM_PACKET_MAGIC_0 || packet[1] !== WAM_PACKET_MAGIC_1) return null;

  const verCodec = packet[2];
  const version = (verCodec >> 4) & 0x0f;
  const codecId = verCodec & 0x0f;
  const flags = packet[3];
  const sequence = packet.readUInt32BE(4);
  const timestamp = packet.readUInt32BE(8);
  const streamId = packet.readUInt16BE(12);
  const payloadLength = packet.readUInt16BE(14);

  if (packet.length < WAM_HEADER_BYTES + payloadLength) return null;

  return {
    header: {
      version,
      codecId,
      flags,
      sequence,
      timestamp,
      streamId,
      payloadLength,
    },
    payload: packet.subarray(WAM_HEADER_BYTES, WAM_HEADER_BYTES + payloadLength),
  };
}

export function applyGainAndNoiseGatePcm16(
  pcmPayload: Buffer,
  options: {
    volumePct: number;
    inputGainDb?: number;
    noiseGateEnabled?: boolean;
    noiseGateThresholdDbfs?: number;
  }
): { buffer: Buffer; rmsDbfs: number } {
  const sampleCount = Math.floor(pcmPayload.length / 2);
  if (sampleCount === 0) {
    return { buffer: Buffer.alloc(0), rmsDbfs: -96 };
  }

  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const s = pcmPayload.readInt16LE(i * 2) / 32768;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / sampleCount);
  const rmsDbfs = rms > 1e-5 ? 20 * Math.log10(rms) : -96;

  if (options.noiseGateEnabled && options.noiseGateThresholdDbfs !== undefined && rmsDbfs < options.noiseGateThresholdDbfs) {
    return { buffer: Buffer.alloc(sampleCount * 2), rmsDbfs };
  }

  const gainLinear = options.inputGainDb ? Math.pow(10, options.inputGainDb / 20) : 1;
  const volLinear = Math.max(0, Math.min(100, options.volumePct)) / 100;
  const totalScale = gainLinear * volLinear;

  const out = Buffer.allocUnsafe(sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    const scaled = Math.round(pcmPayload.readInt16LE(i * 2) * totalScale);
    const clamped = Math.max(-32768, Math.min(32767, scaled));
    out.writeInt16LE(clamped, i * 2);
  }

  return { buffer: out, rmsDbfs };
}
