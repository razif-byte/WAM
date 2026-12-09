export interface JitterBufferFrame {
  sequence: number;
  timestamp: number;
  receivedAtMs: number;
  payload: Buffer;
}

export interface JitterMetricsSnapshot {
  packetsReceived: number;
  packetsLost: number;
  packetLossPct: number;
  outOfOrderPackets: number;
  jitterMs: number;
  bufferDepthFrames: number;
  lastSequence: number;
}

/**
 * Tracks RTP-style packet sequencing, packet loss, jitter (RFC 3550 EWMA),
 * and buffers up to maxFrames (default 8 x 20ms = 160ms) for smooth audio forwarding.
 */
export class JitterBufferMonitor {
  private readonly maxFrames: number;
  private frames: JitterBufferFrame[] = [];
  private initialized = false;
  private expectedNextSeq = 0;
  private lastSeq = 0;
  private lastArrivalMs = 0;
  private lastPacketTimestampMs = 0;
  private jitterMs = 0;
  private packetsReceived = 0;
  private packetsLost = 0;
  private outOfOrderPackets = 0;

  constructor(maxFrames = 8) {
    this.maxFrames = maxFrames;
  }

  public push(sequence: number, timestampMs: number, payload: Buffer, nowMs = Date.now()): void {
    this.packetsReceived += 1;

    if (!this.initialized) {
      this.initialized = true;
      this.expectedNextSeq = sequence + 1;
      this.lastSeq = sequence;
      this.lastArrivalMs = nowMs;
      this.lastPacketTimestampMs = timestampMs;
    } else {
      const arrivalDelta = nowMs - this.lastArrivalMs;
      const tsDelta = timestampMs - this.lastPacketTimestampMs;
      const transitDiff = Math.abs(arrivalDelta - tsDelta);
      this.jitterMs = this.jitterMs + (transitDiff - this.jitterMs) / 16;
      this.lastArrivalMs = nowMs;
      this.lastPacketTimestampMs = timestampMs;

      if (sequence > this.expectedNextSeq) {
        this.packetsLost += sequence - this.expectedNextSeq;
        this.expectedNextSeq = sequence + 1;
      } else if (sequence === this.expectedNextSeq) {
        this.expectedNextSeq = sequence + 1;
      } else {
        this.outOfOrderPackets += 1;
        if (this.packetsLost > 0) {
          this.packetsLost -= 1;
        }
      }
      if (sequence > this.lastSeq) {
        this.lastSeq = sequence;
      }
    }

    this.frames.push({
      sequence,
      timestamp: timestampMs,
      receivedAtMs: nowMs,
      payload,
    });
    this.frames.sort((a, b) => a.sequence - b.sequence);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  public popNext(): JitterBufferFrame | undefined {
    return this.frames.shift();
  }

  public reset(): void {
    this.frames = [];
    this.initialized = false;
    this.expectedNextSeq = 0;
    this.lastSeq = 0;
    this.lastArrivalMs = 0;
    this.lastPacketTimestampMs = 0;
    this.jitterMs = 0;
    this.packetsReceived = 0;
    this.packetsLost = 0;
    this.outOfOrderPackets = 0;
  }

  public getSnapshot(): JitterMetricsSnapshot {
    const totalExpected = this.packetsReceived + this.packetsLost;
    const packetLossPct = totalExpected > 0 ? Number(((this.packetsLost / totalExpected) * 100).toFixed(2)) : 0;
    return {
      packetsReceived: this.packetsReceived,
      packetsLost: this.packetsLost,
      packetLossPct,
      outOfOrderPackets: this.outOfOrderPackets,
      jitterMs: Number(this.jitterMs.toFixed(2)),
      bufferDepthFrames: this.frames.length,
      lastSequence: this.lastSeq,
    };
  }
}
