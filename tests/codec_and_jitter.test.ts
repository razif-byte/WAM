import { describe, expect, it } from 'vitest';
import {
  applyGainAndNoiseGatePcm16,
  buildWamPacket,
  CODEC_ID_PCM16_MONO_16KHZ,
  OpusCodecStub,
  parseWamPacket,
  Pcm16MonoCodec,
  WAM_HEADER_BYTES,
} from '../server/audio/codec.ts';
import { JitterBufferMonitor } from '../server/audio/jitterBuffer.ts';

describe('WAM PCM16 Codec & Packet Framing', () => {
  it('encodes and decodes 320-sample 20ms PCM16 mono 16kHz frames', () => {
    const codec = new Pcm16MonoCodec();
    expect(codec.sampleRateHz).toBe(16000);
    expect(codec.frameSamples).toBe(320);
    expect(codec.frameDurationMs).toBe(20);

    const input = new Int16Array(320);
    for (let i = 0; i < 320; i++) {
      input[i] = Math.round(Math.sin(i / 8) * 12000);
    }

    const encoded = codec.encodeFrame(input);
    expect(encoded.length).toBe(640);

    const decoded = codec.decodeFrame(encoded);
    expect(decoded.length).toBe(320);
    expect(decoded[10]).toBe(input[10]);
    expect(decoded[250]).toBe(input[250]);
  });

  it('builds and parses 16-byte WAM UDP header accurately', () => {
    const payload = Buffer.alloc(640, 0x2a);
    const packet = buildWamPacket({
      codecId: CODEC_ID_PCM16_MONO_16KHZ,
      flags: 0x02,
      sequence: 42,
      timestamp: 840,
      streamId: 7,
      payload,
    });

    expect(packet.length).toBe(WAM_HEADER_BYTES + 640);
    const parsed = parseWamPacket(packet);
    expect(parsed).not.toBeNull();
    expect(parsed!.header.version).toBe(1);
    expect(parsed!.header.codecId).toBe(CODEC_ID_PCM16_MONO_16KHZ);
    expect(parsed!.header.flags).toBe(0x02);
    expect(parsed!.header.sequence).toBe(42);
    expect(parsed!.header.timestamp).toBe(840);
    expect(parsed!.header.streamId).toBe(7);
    expect(parsed!.payload.equals(payload)).toBe(true);
  });

  it('applies noise gate attenuation when signal is below threshold', () => {
    const quiet = Buffer.alloc(640);
    quiet.writeInt16LE(5, 0);
    const res = applyGainAndNoiseGatePcm16(quiet, {
      volumePct: 100,
      noiseGateEnabled: true,
      noiseGateThresholdDbfs: -40,
    });
    expect(res.rmsDbfs).toBeLessThan(-40);
    expect(res.buffer.readInt16LE(0)).toBe(0);
  });

  it('exposes Opus abstraction stub for future voice/music codecs', () => {
    const opusVoice = new OpusCodecStub('voice');
    const opusMusic = new OpusCodecStub('music');
    expect(opusVoice.id).not.toBe(opusMusic.id);
    expect(() => opusVoice.encodeFrame(new Int16Array(320))).toThrow();
  });
});

describe('JitterBufferMonitor', () => {
  it('tracks packet sequence, packet loss, and out-of-order recovery', () => {
    const jb = new JitterBufferMonitor(8);
    const frame = Buffer.alloc(640);

    jb.push(1, 20, frame, 1000);
    jb.push(2, 40, frame, 1020);
    // Skip seq 3 -> lost = 1
    jb.push(4, 80, frame, 1060);
    // Late seq 3 arrives out of order
    jb.push(3, 60, frame, 1065);

    const snap = jb.getSnapshot();
    expect(snap.packetsReceived).toBe(4);
    expect(snap.packetsLost).toBe(0);
    expect(snap.outOfOrderPackets).toBe(1);
    expect(snap.lastSequence).toBe(4);
    expect(snap.bufferDepthFrames).toBe(4);
  });
});
