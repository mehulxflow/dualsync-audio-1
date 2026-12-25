import type {
  AudioOutputDevice,
  BrowserCompatibility,
  EqBands,
  EqPreset,
  EqPresetId,
  SpeakerChannel,
} from '../types/audio';

export const MIN_SPEAKER_CHANNELS = 2;
export const MAX_SPEAKER_CHANNELS = 12;
export const MAX_VOLUME_PERCENT = 200;
export const DEFAULT_VOLUME_PERCENT = 100;
export const MAX_DELAY_MS = 5000;
export const MIN_EQ_DB = -6;
export const MAX_EQ_DB = 6;

export const EQ_PRESETS: readonly EqPreset[] = [
  {
    id: 'flat',
    label: 'Flat',
    bands: { bass: 0, mid: 0, high: 0 },
  },
  {
    id: 'vocals',
    label: 'Soothing / Vocals',
    bands: { bass: 1.8, mid: 2.0, high: -0.5 },
  },
  {
    id: 'bass_boost',
    label: 'Bass Boost',
    bands: { bass: 4.0, mid: -0.5, high: 2.0 },
  },
  {
    id: 'crisp_clarity',
    label: 'Crisp Clarity',
    bands: { bass: 1.0, mid: 1.0, high: 3.0 },
  },
] as const;

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Converts a 0-200% slider percentage to Web Audio GainNode gain value (0.0 to 2.0).
 * Returns 0 immediately when muted while keeping the stored slider percentage intact.
 */
export function volumePercentToGain(percent: number, isMuted: boolean): number {
  if (isMuted) return 0;
  const clamped = clampNumber(percent, 0, MAX_VOLUME_PERCENT);
  return clamped / 100;
}

/**
 * Converts milliseconds (0-5000 ms) into DelayNode seconds (0.0-5.0 s).
 */
export function delayMsToSeconds(delayMs: number): number {
  const clamped = clampNumber(Math.round(delayMs), 0, MAX_DELAY_MS);
  return clamped / 1000;
}

export function clampEqDb(db: number): number {
  return Math.round(clampNumber(db, MIN_EQ_DB, MAX_EQ_DB) * 10) / 10;
}

export function detectMatchingEqPreset(bands: EqBands): EqPresetId {
  const eps = 0.05;
  for (const preset of EQ_PRESETS) {
    if (
      Math.abs(preset.bands.bass - bands.bass) < eps &&
      Math.abs(preset.bands.mid - bands.mid) < eps &&
      Math.abs(preset.bands.high - bands.high) < eps
    ) {
      return preset.id;
    }
  }
  return 'custom';
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function createSpeakerChannel(index: number, deviceId = ''): SpeakerChannel {
  return {
    id: `speaker-${index}-${Math.random().toString(36).slice(2, 7)}`,
    index,
    deviceId,
    volumePercent: DEFAULT_VOLUME_PERCENT,
    isMuted: false,
    delayMs: 0,
    sinkError: null,
  };
}

export function normalizeOutputDevices(
  rawDevices: AudioOutputDevice[]
): AudioOutputDevice[] {
  const seenIds = new Set<string>();
  const deduped: AudioOutputDevice[] = [];

  for (const d of rawDevices) {
    if (!d.deviceId || seenIds.has(d.deviceId)) continue;
    seenIds.add(d.deviceId);
    deduped.push(d);
  }

  const physical = deduped.filter(
    (d) => d.deviceId !== 'default' && d.deviceId !== 'communications'
  );

  // Prefer real physical device entries so Chrome's "default" and "communications"
  // virtual aliases never cause Speaker 1 and Speaker 2 to bind to the same speaker.
  return physical.length > 0 ? physical : deduped;
}

export function assignDistinctChannelDevices(
  channels: SpeakerChannel[],
  rawDevices: AudioOutputDevice[]
): SpeakerChannel[] {
  const devices = normalizeOutputDevices(rawDevices);
  if (devices.length === 0) return channels;

  const validIds = new Set(devices.map((d) => d.deviceId));
  const usedDeviceIds = new Set<string>();
  const usedGroupIds = new Set<string>();

  // Pass 1: Keep valid, non-duplicate physical assignments
  const result = channels.map((ch) => {
    const isPhysical =
      Boolean(ch.deviceId) &&
      ch.deviceId !== 'default' &&
      ch.deviceId !== 'communications' &&
      validIds.has(ch.deviceId);

    if (isPhysical && !usedDeviceIds.has(ch.deviceId)) {
      usedDeviceIds.add(ch.deviceId);
      const matched = devices.find((d) => d.deviceId === ch.deviceId);
      if (matched?.groupId) usedGroupIds.add(matched.groupId);
      return ch;
    }
    return { ...ch, deviceId: '' };
  });

  // Pass 2: Assign remaining channels to distinct unused physical speakers
  return result.map((ch) => {
    if (ch.deviceId) return ch;

    const distinctGroupAndId = devices.find(
      (d) =>
        !usedDeviceIds.has(d.deviceId) &&
        (!d.groupId || !usedGroupIds.has(d.groupId))
    );
    const distinctIdOnly = devices.find((d) => !usedDeviceIds.has(d.deviceId));
    const chosen = distinctGroupAndId ?? distinctIdOnly ?? devices[0];

    if (chosen) {
      usedDeviceIds.add(chosen.deviceId);
      if (chosen.groupId) usedGroupIds.add(chosen.groupId);
      return { ...ch, deviceId: chosen.deviceId, sinkError: null };
    }
    return ch;
  });
}

export function createInitialChannels(rawDevices: AudioOutputDevice[] = []): SpeakerChannel[] {
  const devices = normalizeOutputDevices(rawDevices);
  const base: SpeakerChannel[] = [
    {
      id: 'speaker-1',
      index: 1,
      deviceId: devices[0]?.deviceId ?? 'default',
      volumePercent: DEFAULT_VOLUME_PERCENT,
      isMuted: false,
      delayMs: 0,
      sinkError: null,
    },
    {
      id: 'speaker-2',
      index: 2,
      deviceId: devices[1]?.deviceId ?? devices[0]?.deviceId ?? 'default',
      volumePercent: DEFAULT_VOLUME_PERCENT,
      isMuted: false,
      delayMs: 0,
      sinkError: null,
    },
  ];
  return devices.length > 0 ? assignDistinctChannelDevices(base, devices) : base;
}

export function addSpeakerChannel(
  channels: SpeakerChannel[],
  rawDevices: AudioOutputDevice[] = [],
  maxChannels = MAX_SPEAKER_CHANNELS
): SpeakerChannel[] {
  if (channels.length >= maxChannels) return channels;
  const devices = normalizeOutputDevices(rawDevices);
  const nextIndex = channels.length + 1;
  // Pick a device not yet assigned if possible
  const usedIds = new Set(channels.map((c) => c.deviceId));
  const unusedDevice = devices.find((d) => d.deviceId && !usedIds.has(d.deviceId));
  const fallbackDevice = devices[0]?.deviceId ?? 'default';
  return [
    ...channels,
    createSpeakerChannel(nextIndex, unusedDevice?.deviceId ?? fallbackDevice),
  ];
}

export function removeSpeakerChannel(
  channels: SpeakerChannel[],
  channelId: string
): SpeakerChannel[] {
  if (channels.length <= MIN_SPEAKER_CHANNELS) return channels;
  const target = channels.find((c) => c.id === channelId);
  if (!target || target.index <= MIN_SPEAKER_CHANNELS) return channels;

  const filtered = channels.filter((c) => c.id !== channelId);
  return filtered.map((ch, idx) => ({
    ...ch,
    index: idx + 1,
  }));
}

export function resetChannelsToDefaults(channels: SpeakerChannel[]): SpeakerChannel[] {
  return channels.map((ch) => ({
    ...ch,
    volumePercent: DEFAULT_VOLUME_PERCENT,
    isMuted: false,
    delayMs: 0,
    sinkError: null,
  }));
}

export function resolveDeviceDisplayName(
  deviceId: string,
  devices: AudioOutputDevice[],
  isUnlocked: boolean
): string {
  const match = devices.find((d) => d.deviceId === deviceId);
  if (match && match.label.trim().length > 0 && !match.label.startsWith('Audio Output ')) {
    return match.label;
  }
  if (!isUnlocked) {
    return 'System Default Output';
  }
  if (deviceId === 'default' || !deviceId) {
    return 'System Default Output';
  }
  return match?.label || 'Connected Audio Output';
}

export function checkBrowserCompatibility(flags?: {
  supportsSetSinkId?: boolean;
  isSecureContext?: boolean;
  supportsDisplayMedia?: boolean;
}): BrowserCompatibility {
  const supportsSetSinkId =
    flags?.supportsSetSinkId ??
    (typeof HTMLMediaElement !== 'undefined' &&
      'setSinkId' in HTMLMediaElement.prototype);
  const isSecureContext =
    flags?.isSecureContext ??
    (typeof window !== 'undefined' ? window.isSecureContext : true);
  const supportsDisplayMedia =
    flags?.supportsDisplayMedia ??
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices));

  const reasons: string[] = [];
  if (!isSecureContext) {
    reasons.push('HTTPS secure context is required for multi-speaker audio routing.');
  }
  if (!supportsSetSinkId) {
    reasons.push(
      'Your browser does not support HTMLMediaElement.setSinkId() (Desktop Chrome or Edge is required).'
    );
  }
  if (!supportsDisplayMedia) {
    reasons.push('Browser tab audio capture (getDisplayMedia) is unavailable in this browser.');
  }

  return {
    supportsSetSinkId,
    isSecureContext,
    supportsDisplayMedia,
    isFullySupported: supportsSetSinkId && isSecureContext,
    reasons,
  };
}
