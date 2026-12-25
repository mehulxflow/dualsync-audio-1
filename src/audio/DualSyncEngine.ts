import type { EqBands, InputSourceMode, SpeakerChannel } from '../types/audio';
import { clampEqDb, delayMsToSeconds, volumePercentToGain } from '../utils/audioMath';

interface ChannelNodes {
  gainNode: GainNode;
  delayNode: DelayNode;
  destination: MediaStreamAudioDestinationNode;
  audioElement: HTMLAudioElement;
  appliedDeviceId: string | null;
}

export interface StereoMeterLevels {
  left: number;  // 0..1 normalized RMS/peak blend
  right: number; // 0..1 normalized RMS/peak blend
  peak: number;  // 0..1 overall peak
}

export class DualSyncEngine {
  private ctx: AudioContext | null = null;
  private inputBus: GainNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  // Stereo metering nodes
  private splitter: ChannelSplitterNode | null = null;
  private analyserLeft: AnalyserNode | null = null;
  private analyserRight: AnalyserNode | null = null;
  private leftBuffer: Float32Array<ArrayBuffer> | null = null;
  private rightBuffer: Float32Array<ArrayBuffer> | null = null;

  // Sources
  private tabStream: MediaStream | null = null;
  private tabSource: MediaStreamAudioSourceNode | null = null;
  private localAudioEl: HTMLAudioElement;
  private localSource: MediaElementAudioSourceNode | null = null;
  private activeMode: InputSourceMode = 'tab';

  // Per-speaker independent branches
  private channelMap = new Map<string, ChannelNodes>();
  private pulseTimerId: number | null = null;

  // Callbacks
  private onTabEndedCallback: (() => void) | null = null;
  private onChannelSinkErrorCallback: ((channelId: string, message: string | null) => void) | null = null;

  constructor(localAudioEl: HTMLAudioElement) {
    this.localAudioEl = localAudioEl;
  }

  public setCallbacks(callbacks: {
    onTabEnded?: () => void;
    onChannelSinkError?: (channelId: string, message: string | null) => void;
  }): void {
    this.onTabEndedCallback = callbacks.onTabEnded ?? null;
    this.onChannelSinkErrorCallback = callbacks.onChannelSinkError ?? null;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const inputBus = ctx.createGain();
    inputBus.gain.value = 1;

    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 120;
    bass.gain.value = 0;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 1.0;
    mid.gain.value = 0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 6000;
    high.gain.value = 0;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;

    // Stereo analyser tap
    const splitter = ctx.createChannelSplitter(2);
    const analyserLeft = ctx.createAnalyser();
    const analyserRight = ctx.createAnalyser();
    analyserLeft.fftSize = 256;
    analyserRight.fftSize = 256;
    analyserLeft.smoothingTimeConstant = 0.72;
    analyserRight.smoothingTimeConstant = 0.72;

    inputBus.connect(bass);
    bass.connect(mid);
    mid.connect(high);
    high.connect(masterGain);

    // Tap master output for stereo level meter
    masterGain.connect(splitter);
    splitter.connect(analyserLeft, 0);
    splitter.connect(analyserRight, 1);

    this.inputBus = inputBus;
    this.bassFilter = bass;
    this.midFilter = mid;
    this.highFilter = high;
    this.masterGain = masterGain;
    this.splitter = splitter;
    this.analyserLeft = analyserLeft;
    this.analyserRight = analyserRight;
    this.leftBuffer = new Float32Array(new ArrayBuffer(analyserLeft.fftSize * 4));
    this.rightBuffer = new Float32Array(new ArrayBuffer(analyserRight.fftSize * 4));

    // Bind local <audio> element once so its audio routes strictly through Web Audio API
    this.localSource = ctx.createMediaElementSource(this.localAudioEl);
    if (this.activeMode === 'local') {
      this.localSource.connect(this.inputBus);
    }

    return ctx;
  }

  public async resume(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    // Ensure all active speaker <audio> elements are playing
    const playPromises: Promise<void>[] = [];
    for (const nodes of this.channelMap.values()) {
      if (nodes.audioElement.paused) {
        playPromises.push(
          nodes.audioElement.play().catch(() => {
            // Browser may block play() before user gesture or before stream flows; safely ignored until next interaction
          })
        );
      }
    }
    await Promise.all(playPromises);
  }

  public setActiveMode(mode: InputSourceMode): void {
    this.activeMode = mode;
    if (!this.ctx || !this.inputBus) return;

    if (this.localSource) {
      try {
        this.localSource.disconnect();
      } catch {
        // Ignore if not connected
      }
      if (mode === 'local') {
        this.localSource.connect(this.inputBus);
      }
    }

    if (this.tabSource) {
      try {
        this.tabSource.disconnect();
      } catch {
        // Ignore if not connected
      }
      if (mode === 'tab') {
        this.tabSource.connect(this.inputBus);
      }
    }
  }

  public async startTabCapture(): Promise<{ label: string }> {
    const ctx = this.ensureContext();
    await this.resume();

    // Stop any previous capture first
    this.stopTabCapture();

    const constraints: DisplayMediaStreamOptions = {
      video: true,
      audio: {
        suppressLocalAudioPlayback: true,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      } as MediaTrackConstraints,
    };

    const stream = await navigator.mediaDevices.getDisplayMedia(constraints);
    const audioTracks = stream.getAudioTracks();

    if (audioTracks.length === 0) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error(
        'No tab audio track found. In Chrome/Edge, select a Browser Tab and enable "Also share tab audio".'
      );
    }

    this.tabStream = stream;
    const source = ctx.createMediaStreamSource(stream);
    this.tabSource = source;

    if (this.activeMode === 'tab' && this.inputBus) {
      source.connect(this.inputBus);
    }

    const primaryAudioTrack = audioTracks[0];
    const primaryVideoTrack = stream.getVideoTracks()[0];

    const handleEnded = () => {
      this.stopTabCapture();
      this.onTabEndedCallback?.();
    };

    primaryAudioTrack.addEventListener('ended', handleEnded, { once: true });
    if (primaryVideoTrack) {
      primaryVideoTrack.addEventListener('ended', handleEnded, { once: true });
    }

    return {
      label: primaryAudioTrack.label || primaryVideoTrack?.label || 'Shared Browser Tab',
    };
  }

  public stopTabCapture(): void {
    if (this.tabSource) {
      try {
        this.tabSource.disconnect();
      } catch {
        // Ignore
      }
      this.tabSource = null;
    }
    if (this.tabStream) {
      this.tabStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });
      this.tabStream = null;
    }
  }

  public updateEqBands(bands: EqBands): void {
    if (!this.ctx || !this.bassFilter || !this.midFilter || !this.highFilter) return;
    const now = this.ctx.currentTime;
    this.bassFilter.gain.setTargetAtTime(clampEqDb(bands.bass), now, 0.015);
    this.midFilter.gain.setTargetAtTime(clampEqDb(bands.mid), now, 0.015);
    this.highFilter.gain.setTargetAtTime(clampEqDb(bands.high), now, 0.015);
  }

  public updateMasterVolume(percent: number, isMuted = false): void {
    if (!this.ctx || !this.masterGain) return;
    const gain = volumePercentToGain(percent, isMuted);
    this.masterGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015);
  }

  public async syncChannels(channels: SpeakerChannel[]): Promise<void> {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const desiredIds = new Set(channels.map((c) => c.id));

    // 1. Tear down removed channels cleanly
    for (const [id, nodes] of this.channelMap.entries()) {
      if (!desiredIds.has(id)) {
        try {
          nodes.audioElement.pause();
          nodes.audioElement.srcObject = null;
          nodes.gainNode.disconnect();
          nodes.delayNode.disconnect();
          nodes.destination.disconnect();
        } catch {
          // Ignore cleanup errors
        }
        this.channelMap.delete(id);
      }
    }

    // 2. Create or update active channels and collect parallel sink assignments
    const sinkTasks: Promise<void>[] = [];
    let anySinkChanged = false;

    for (const ch of channels) {
      let nodes = this.channelMap.get(ch.id);
      if (!nodes) {
        const gainNode = ctx.createGain();
        const delayNode = ctx.createDelay(5.5);
        const destination = ctx.createMediaStreamDestination();
        const audioElement: HTMLAudioElement = document.createElement('audio');
        audioElement.autoplay = true;
        audioElement.setAttribute('playsinline', 'true');
        audioElement.srcObject = destination.stream;

        this.masterGain.connect(gainNode);
        gainNode.connect(delayNode);
        delayNode.connect(destination);

        nodes = {
          gainNode,
          delayNode,
          destination,
          audioElement,
          appliedDeviceId: null,
        };
        this.channelMap.set(ch.id, nodes);
        anySinkChanged = true;
      }

      // Smooth parameter updates
      const targetGain = volumePercentToGain(ch.volumePercent, ch.isMuted);
      nodes.gainNode.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.015);

      const targetDelaySec = delayMsToSeconds(ch.delayMs);
      nodes.delayNode.delayTime.setTargetAtTime(targetDelaySec, ctx.currentTime, 0.015);

      // Queue parallel output sink updates
      if (ch.deviceId && nodes.appliedDeviceId !== ch.deviceId) {
        nodes.appliedDeviceId = ch.deviceId;
        anySinkChanged = true;
        const targetNodes = nodes;
        if (typeof targetNodes.audioElement.setSinkId === 'function') {
          sinkTasks.push(
            targetNodes.audioElement
              .setSinkId(ch.deviceId)
              .then(() => {
                this.onChannelSinkErrorCallback?.(ch.id, null);
              })
              .catch((err) => {
                const msg =
                  err instanceof Error
                    ? err.message
                    : 'Unable to route audio to this output device.';
                this.onChannelSinkErrorCallback?.(ch.id, msg);
              })
          );
        }
      }
    }

    if (sinkTasks.length > 0) {
      await Promise.all(sinkTasks);
    }

    if (anySinkChanged) {
      await this.resyncAllChannels();
    } else {
      const playTasks: Promise<void>[] = [];
      for (const nodes of this.channelMap.values()) {
        if (nodes.audioElement.paused) {
          playTasks.push(nodes.audioElement.play().catch(() => {}));
        }
      }
      if (playTasks.length > 0) {
        await Promise.all(playTasks);
      }
    }
  }

  /**
   * Flushes Chrome's per-<audio> MediaStream jitter buffers simultaneously across
   * all speaker sinks so Bluetooth & wired speakers start reading from t=0 together.
   */
  public async resyncAllChannels(): Promise<void> {
    if (this.channelMap.size === 0) return;
    await this.resume();

    for (const nodes of this.channelMap.values()) {
      try {
        nodes.audioElement.pause();
        nodes.audioElement.srcObject = null;
      } catch {
        // Ignore
      }
    }

    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 45);
    });

    const playPromises: Promise<void>[] = [];
    for (const nodes of this.channelMap.values()) {
      nodes.audioElement.srcObject = nodes.destination.stream;
      playPromises.push(
        nodes.audioElement.play().catch(() => {
          // Safely ignore autoplay restrictions before user gesture
        })
      );
    }
    await Promise.all(playPromises);
  }

  private triggerCalibrationTick(): void {
    if (!this.ctx || !this.inputBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1050, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.03);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.45, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(env);
    env.connect(this.inputBus);

    osc.start(now);
    osc.stop(now + 0.05);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public async startCalibrationPulse(): Promise<void> {
    this.ensureContext();
    await this.resume();
    this.stopCalibrationPulse();

    this.triggerCalibrationTick();
    this.pulseTimerId = window.setInterval(() => {
      this.triggerCalibrationTick();
    }, 900);
  }

  public stopCalibrationPulse(): void {
    if (this.pulseTimerId !== null) {
      window.clearInterval(this.pulseTimerId);
      this.pulseTimerId = null;
    }
  }

  public readStereoLevels(): StereoMeterLevels {
    if (!this.analyserLeft || !this.analyserRight || !this.leftBuffer || !this.rightBuffer) {
      return { left: 0, right: 0, peak: 0 };
    }

    this.analyserLeft.getFloatTimeDomainData(this.leftBuffer);
    this.analyserRight.getFloatTimeDomainData(this.rightBuffer);

    let sumL = 0;
    let sumR = 0;
    let peak = 0;

    for (let i = 0; i < this.leftBuffer.length; i++) {
      const l = Math.abs(this.leftBuffer[i]);
      const r = Math.abs(this.rightBuffer[i]);
      sumL += l * l;
      sumR += r * r;
      if (l > peak) peak = l;
      if (r > peak) peak = r;
    }

    const rmsL = Math.sqrt(sumL / this.leftBuffer.length);
    const rmsR = Math.sqrt(sumR / this.rightBuffer.length);

    // Boost low RMS visually slightly so normal music hits ~60-85% comfortably
    const left = Math.min(1, rmsL * 2.4);
    const right = Math.min(1, rmsR * 2.4);

    return { left, right, peak: Math.min(1, peak) };
  }

  public dispose(): void {
    this.stopCalibrationPulse();
    this.stopTabCapture();
    for (const nodes of this.channelMap.values()) {
      try {
        nodes.audioElement.pause();
        nodes.audioElement.srcObject = null;
        nodes.gainNode.disconnect();
        nodes.delayNode.disconnect();
        nodes.destination.disconnect();
      } catch {
        // Ignore
      }
    }
    this.channelMap.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
