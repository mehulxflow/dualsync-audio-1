export type InputSourceMode = 'tab' | 'local';

export type EqPresetId = 'flat' | 'vocals' | 'bass_boost' | 'crisp_clarity' | 'custom';

export interface EqBands {
  bass: number; // -6 to +6 dB (lowshelf @ 120 Hz)
  mid: number;  // -6 to +6 dB (peaking @ 1000 Hz, Q=1.0)
  high: number; // -6 to +6 dB (highshelf @ 6000 Hz)
}

export interface EqPreset {
  id: Exclude<EqPresetId, 'custom'>;
  label: string;
  bands: EqBands;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
  groupId: string;
}

export interface SpeakerChannel {
  id: string;
  index: number; // 1-based display index
  deviceId: string;
  volumePercent: number; // 0 to 200 (100 = unity, >100 = boost)
  isMuted: boolean;
  delayMs: number; // 0 to 500 ms
  sinkError: string | null;
}

export interface BrowserCompatibility {
  supportsSetSinkId: boolean;
  isSecureContext: boolean;
  supportsDisplayMedia: boolean;
  isFullySupported: boolean;
  reasons: string[];
}

export interface LocalTrackInfo {
  name: string;
  sizeBytes: number;
  durationSec: number;
  objectUrl: string;
}
