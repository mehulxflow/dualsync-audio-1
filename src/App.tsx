import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, HelpCircle, Layers, Plus, RefreshCw } from 'lucide-react';
import { DualSyncEngine, type StereoMeterLevels } from './audio/DualSyncEngine';
import { CompatibilityNotice } from './components/CompatibilityNotice';
import { InputSourcePanel } from './components/InputSourcePanel';
import { MasterEqSection } from './components/MasterEqSection';
import { SpeakerChannelCard } from './components/SpeakerChannelCard';
import { TopBar } from './components/TopBar';
import type {
  AudioOutputDevice,
  EqBands,
  EqPresetId,
  InputSourceMode,
  LocalTrackInfo,
  SpeakerChannel,
} from './types/audio';
import {
  DEFAULT_VOLUME_PERCENT,
  EQ_PRESETS,
  MAX_DELAY_MS,
  MAX_SPEAKER_CHANNELS,
  addSpeakerChannel,
  assignDistinctChannelDevices,
  checkBrowserCompatibility,
  clampEqDb,
  clampNumber,
  createInitialChannels,
  detectMatchingEqPreset,
  normalizeOutputDevices,
  removeSpeakerChannel,
  resetChannelsToDefaults,
} from './utils/audioMath';

const CHANNELS_STORAGE_KEY = 'dualsync_channels_v1';

function loadSavedChannels(): SpeakerChannel[] {
  if (typeof window === 'undefined') return createInitialChannels();
  try {
    const raw = window.localStorage.getItem(CHANNELS_STORAGE_KEY);
    if (!raw) return createInitialChannels();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length < 2) {
      return createInitialChannels();
    }
    return parsed.slice(0, MAX_SPEAKER_CHANNELS).map((item, idx) => ({
      id: typeof item.id === 'string' ? item.id : `speaker-${idx + 1}`,
      index: idx + 1,
      deviceId: typeof item.deviceId === 'string' ? item.deviceId : 'default',
      volumePercent:
        typeof item.volumePercent === 'number'
          ? clampNumber(Math.round(item.volumePercent), 0, 200)
          : DEFAULT_VOLUME_PERCENT,
      isMuted: Boolean(item.isMuted),
      delayMs:
        typeof item.delayMs === 'number'
          ? clampNumber(Math.round(item.delayMs), 0, MAX_DELAY_MS)
          : 0,
      sinkError: null,
    }));
  } catch {
    return createInitialChannels();
  }
}

export default function App() {
  const compatibility = useMemo(() => checkBrowserCompatibility(), []);

  // Speaker discovery state
  const [devices, setDevices] = useState<AudioOutputDevice[]>([]);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  // Input source state
  const [inputMode, setInputMode] = useState<InputSourceMode>('tab');
  const [isCapturingTab, setIsCapturingTab] = useState(false);
  const [capturedTabLabel, setCapturedTabLabel] = useState<string | null>(null);
  const [tabCaptureError, setTabCaptureError] = useState<string | null>(null);

  // Local audio player state
  const [localTrack, setLocalTrack] = useState<LocalTrackInfo | null>(null);
  const [isLocalPlaying, setIsLocalPlaying] = useState(false);
  const [localCurrentTime, setLocalCurrentTime] = useState(0);
  const [localDuration, setLocalDuration] = useState(0);

  // Master EQ & volume state
  const [eqBands, setEqBands] = useState<EqBands>({ bass: 0, mid: 0, high: 0 });
  const [masterVolumePercent, setMasterVolumePercent] = useState(DEFAULT_VOLUME_PERCENT);
  const [isMasterMuted, setIsMasterMuted] = useState(false);

  // Independent speaker output channels (default 2, scalable up to MAX_SPEAKER_CHANNELS)
  const [channels, setChannels] = useState<SpeakerChannel[]>(() => loadSavedChannels());
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [isResyncing, setIsResyncing] = useState(false);
  const [showSyncTips, setShowSyncTips] = useState(false);

  // Managed hidden local <audio> element and Web Audio Engine
  const localAudioRef = useRef<HTMLAudioElement | null>(null);
  const engineRef = useRef<DualSyncEngine | null>(null);

  const getEngine = useCallback((): DualSyncEngine => {
    if (!localAudioRef.current) {
      const audio = document.createElement('audio');
      audio.preload = 'auto';
      audio.crossOrigin = 'anonymous';
      localAudioRef.current = audio;
    }
    if (!engineRef.current) {
      const engine = new DualSyncEngine(localAudioRef.current);
      engine.setCallbacks({
        onTabEnded: () => {
          setIsCapturingTab(false);
          setCapturedTabLabel(null);
        },
        onChannelSinkError: (channelId, message) => {
          setChannels((prev) =>
            prev.map((ch) => (ch.id === channelId ? { ...ch, sinkError: message } : ch))
          );
        },
      });
      engineRef.current = engine;
    }
    return engineRef.current;
  }, []);

  // Wire local <audio> element timeupdate, loadedmetadata, and ended events
  useEffect(() => {
    if (!localAudioRef.current) {
      const audio = document.createElement('audio');
      audio.preload = 'auto';
      audio.crossOrigin = 'anonymous';
      localAudioRef.current = audio;
    }
    const audio = localAudioRef.current;

    const handleLoadedMetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      setLocalDuration(dur);
    };
    const handleTimeUpdate = () => {
      setLocalCurrentTime(audio.currentTime || 0);
    };
    const handleEnded = () => {
      setIsLocalPlaying(false);
      setLocalCurrentTime(0);
    };
    const handlePlay = () => setIsLocalPlaying(true);
    const handlePause = () => setIsLocalPlaying(false);

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
    };
  }, []);

  // Dispose engine & revoke object URLs on unmount
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Enumerate audiooutput devices and ensure Speaker 1 & Speaker 2 never collide on the same physical speaker
  const refreshOutputDevices = useCallback(async (assignInitialIfUnset = false) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return;
    }

    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const rawOutputs: AudioOutputDevice[] = allDevices
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Output ${idx + 1}`,
          groupId: d.groupId,
        }));

      const outputs = normalizeOutputDevices(rawOutputs);
      const hasLabels = allDevices.some(
        (d) => (d.kind === 'audiooutput' || d.kind === 'audioinput') && d.label.trim().length > 0
      );

      setDevices(outputs);
      if (hasLabels) {
        setIsUnlocked(true);
      }

      if (assignInitialIfUnset && outputs.length > 0) {
        setChannels((prev) => assignDistinctChannelDevices(prev, outputs));
      }
    } catch {
      // Silently ignore passive enumeration errors before permission
    }
  }, []);

  // Persist speaker choices, volumes, and calibrated sync delays across reloads
  useEffect(() => {
    try {
      const serializable = channels.map((ch) => ({
        id: ch.id,
        index: ch.index,
        deviceId: ch.deviceId,
        volumePercent: ch.volumePercent,
        isMuted: ch.isMuted,
        delayMs: ch.delayMs,
      }));
      window.localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [channels]);

  // Initial enumeration + live ondevicechange listener
  useEffect(() => {
    refreshOutputDevices(true);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices) return;

    const handleDeviceChange = () => {
      refreshOutputDevices(true);
    };

    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshOutputDevices]);

  // Sync audio graph whenever channels, EQ, master volume, or mode change
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setActiveMode(inputMode);
    engine.updateEqBands(eqBands);
    engine.updateMasterVolume(masterVolumePercent, isMasterMuted);
    void engine.syncChannels(channels);
  }, [channels, eqBands, masterVolumePercent, isMasterMuted, inputMode]);

  // Unlock Speakers via temporary mic permission -> stop tracks immediately -> enumerateDevices
  const handleUnlockSpeakers = useCallback(async () => {
    setDeviceError(null);
    setIsUnlocking(true);
    try {
      const engine = getEngine();
      await engine.resume();
      await engine.syncChannels(channels);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        throw new Error('Media device enumeration is unavailable in this browser.');
      }

      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      tempStream.getTracks().forEach((track) => track.stop());

      setIsUnlocked(true);
      await refreshOutputDevices(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone permission was denied. Allow microphone access in the address bar so Chrome can reveal Bluetooth speaker names.';
      setDeviceError(msg);
      await refreshOutputDevices(false);
    } finally {
      setIsUnlocking(false);
    }
  }, [channels, getEngine, refreshOutputDevices]);

  // Mode switching
  const handleModeChange = useCallback(
    async (nextMode: InputSourceMode) => {
      setInputMode(nextMode);
      setTabCaptureError(null);
      const engine = getEngine();
      engine.setActiveMode(nextMode);
      if (nextMode === 'tab' && localAudioRef.current && !localAudioRef.current.paused) {
        localAudioRef.current.pause();
      }
      await engine.resume().catch(() => {});
    },
    [getEngine]
  );

  // Tab Capture handlers
  const handleStartTabCapture = useCallback(async () => {
    setTabCaptureError(null);
    try {
      const engine = getEngine();
      engine.setActiveMode('tab');
      engine.updateEqBands(eqBands);
      engine.updateMasterVolume(masterVolumePercent, isMasterMuted);
      await engine.syncChannels(channels);

      const { label } = await engine.startTabCapture();
      setCapturedTabLabel(label);
      setIsCapturingTab(true);
      await engine.resyncAllChannels();
    } catch (err) {
      setIsCapturingTab(false);
      setCapturedTabLabel(null);
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setTabCaptureError('Tab capture was cancelled.');
      } else {
        setTabCaptureError(
          err instanceof Error ? err.message : 'Unable to capture tab audio.'
        );
      }
    }
  }, [channels, eqBands, getEngine, isMasterMuted, masterVolumePercent]);

  const handleStopTabCapture = useCallback(() => {
    engineRef.current?.stopTabCapture();
    setIsCapturingTab(false);
    setCapturedTabLabel(null);
  }, []);

  // Local Audio Player handlers
  const handleSelectLocalFile = useCallback(
    async (file: File) => {
      const engine = getEngine();
      engine.setActiveMode('local');
      engine.updateEqBands(eqBands);
      engine.updateMasterVolume(masterVolumePercent, isMasterMuted);
      await engine.syncChannels(channels);
      await engine.resume();

      if (localTrack?.objectUrl) {
        URL.revokeObjectURL(localTrack.objectUrl);
      }

      const objectUrl = URL.createObjectURL(file);
      const audio = localAudioRef.current;
      if (audio) {
        audio.src = objectUrl;
        audio.currentTime = 0;
        setLocalCurrentTime(0);
        setLocalDuration(0);
        setLocalTrack({
          name: file.name,
          sizeBytes: file.size,
          durationSec: 0,
          objectUrl,
        });
        try {
          await engine.resyncAllChannels();
          await audio.play();
        } catch {
          // User can click Play button explicitly
        }
      }
    },
    [channels, eqBands, getEngine, isMasterMuted, localTrack, masterVolumePercent]
  );

  const handleToggleLocalPlayPause = useCallback(async () => {
    const audio = localAudioRef.current;
    if (!audio || !localTrack) return;
    const engine = getEngine();
    engine.setActiveMode('local');
    await engine.syncChannels(channels);
    await engine.resume();

    if (audio.paused) {
      await audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [channels, getEngine, localTrack]);

  const handleSeekLocal = useCallback((timeSec: number) => {
    const audio = localAudioRef.current;
    if (!audio) return;
    audio.currentTime = timeSec;
    setLocalCurrentTime(timeSec);
  }, []);

  const handleClearLocalTrack = useCallback(() => {
    const audio = localAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (localTrack?.objectUrl) {
      URL.revokeObjectURL(localTrack.objectUrl);
    }
    setLocalTrack(null);
    setIsLocalPlaying(false);
    setLocalCurrentTime(0);
    setLocalDuration(0);
  }, [localTrack]);

  // EQ & Master Volume handlers
  const activePreset: EqPresetId = useMemo(
    () => detectMatchingEqPreset(eqBands),
    [eqBands]
  );

  const handleSelectPreset = useCallback(
    (presetId: Exclude<EqPresetId, 'custom'>) => {
      const preset = EQ_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const engine = getEngine();
      void engine.resume();
      setEqBands({ ...preset.bands });
    },
    [getEngine]
  );

  const handleChangeEqBand = useCallback(
    (band: keyof EqBands, value: number) => {
      const engine = getEngine();
      void engine.resume();
      setEqBands((prev) => ({
        ...prev,
        [band]: clampEqDb(value),
      }));
    },
    [getEngine]
  );

  const handleChangeMasterVolume = useCallback(
    (percent: number) => {
      const engine = getEngine();
      void engine.resume();
      setMasterVolumePercent(clampNumber(Math.round(percent), 0, 200));
      if (isMasterMuted && percent > 0) {
        setIsMasterMuted(false);
      }
    },
    [getEngine, isMasterMuted]
  );

  const handleToggleMasterMute = useCallback(() => {
    const engine = getEngine();
    void engine.resume();
    setIsMasterMuted((prev) => !prev);
  }, [getEngine]);

  const handleResetAll = useCallback(() => {
    const engine = getEngine();
    void engine.resume();
    engine.stopCalibrationPulse();
    setIsCalibrating(false);
    setEqBands({ bass: 0, mid: 0, high: 0 });
    setMasterVolumePercent(DEFAULT_VOLUME_PERCENT);
    setIsMasterMuted(false);
    setChannels((prev) => resetChannelsToDefaults(prev));
  }, [getEngine]);

  const handleResyncBuffers = useCallback(async () => {
    setIsResyncing(true);
    try {
      const engine = getEngine();
      await engine.syncChannels(channels);
      await engine.resyncAllChannels();
    } finally {
      setIsResyncing(false);
    }
  }, [channels, getEngine]);

  const handleToggleCalibrationPulse = useCallback(async () => {
    const engine = getEngine();
    await engine.syncChannels(channels);
    if (isCalibrating) {
      engine.stopCalibrationPulse();
      setIsCalibrating(false);
    } else {
      await engine.startCalibrationPulse();
      setIsCalibrating(true);
    }
  }, [channels, getEngine, isCalibrating]);

  // Speaker channel CRUD handlers
  const handleAddSpeaker = useCallback(() => {
    const engine = getEngine();
    void engine.resume();
    setChannels((prev) => addSpeakerChannel(prev, devices, MAX_SPEAKER_CHANNELS));
  }, [devices, getEngine]);

  const handleConnectAllDetected = useCallback(() => {
    const engine = getEngine();
    void engine.resume();
    setChannels((prev) => {
      let updated = [...prev];
      const targetCount = Math.min(devices.length, MAX_SPEAKER_CHANNELS);
      while (updated.length < targetCount) {
        updated = addSpeakerChannel(updated, devices, MAX_SPEAKER_CHANNELS);
      }
      return updated;
    });
  }, [devices, getEngine]);

  const handleRemoveChannel = useCallback((channelId: string) => {
    setChannels((prev) => removeSpeakerChannel(prev, channelId));
  }, []);

  const handleChangeDevice = useCallback(
    (channelId: string, deviceId: string) => {
      const engine = getEngine();
      void engine.resume();
      setChannels((prev) =>
        prev.map((ch) =>
          ch.id === channelId ? { ...ch, deviceId, sinkError: null } : ch
        )
      );
    },
    [getEngine]
  );

  const handleChangeVolume = useCallback(
    (channelId: string, volumePercent: number) => {
      const engine = getEngine();
      void engine.resume();
      setChannels((prev) =>
        prev.map((ch) =>
          ch.id === channelId
            ? {
                ...ch,
                volumePercent: clampNumber(Math.round(volumePercent), 0, 200),
                isMuted: volumePercent > 0 ? false : ch.isMuted,
              }
            : ch
        )
      );
    },
    [getEngine]
  );

  const handleToggleMute = useCallback(
    (channelId: string) => {
      const engine = getEngine();
      void engine.resume();
      setChannels((prev) =>
        prev.map((ch) =>
          ch.id === channelId ? { ...ch, isMuted: !ch.isMuted } : ch
        )
      );
    },
    [getEngine]
  );

  const handleChangeDelay = useCallback(
    (channelId: string, delayMs: number) => {
      const engine = getEngine();
      void engine.resume();
      setChannels((prev) =>
        prev.map((ch) =>
          ch.id === channelId
            ? { ...ch, delayMs: clampNumber(Math.round(delayMs), 0, MAX_DELAY_MS) }
            : ch
        )
      );
    },
    [getEngine]
  );

  const readStereoLevels = useCallback((): StereoMeterLevels => {
    if (!engineRef.current) {
      return { left: 0, right: 0, peak: 0 };
    }
    return engineRef.current.readStereoLevels();
  }, []);

  const isSignalActive =
    isCalibrating ||
    (inputMode === 'tab' && isCapturingTab) ||
    (inputMode === 'local' && isLocalPlaying);

  const canAddMoreSpeakers = channels.length < MAX_SPEAKER_CHANNELS;
  const unmappedDeviceCount = isUnlocked
    ? Math.max(0, Math.min(devices.length, MAX_SPEAKER_CHANNELS) - channels.length)
    : 0;

  return (
    <div id="top" className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <TopBar
        isUnlocked={isUnlocked}
        isUnlocking={isUnlocking}
        detectedCount={devices.length}
        channelCount={channels.length}
        onUnlockSpeakers={handleUnlockSpeakers}
      />

      <main className="mx-auto max-w-[1040px] space-y-6 px-5 py-8 sm:px-6">
        {/* Clean Minimal Page Title & Quick Steps */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Route Audio to Multiple Speakers
          </h1>
          <p className="text-sm text-slate-500">
            1. Connect Bluetooth speakers in OS · 2. Unlock Speakers · 3. Capture a browser tab or drop an MP3.
          </p>
        </div>

        <CompatibilityNotice compatibility={compatibility} />

        {deviceError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
          >
            {deviceError}
          </div>
        )}

        {/* Two-Column Main Workspace (matches reference 7/5 split) */}
        <div className="grid items-stretch gap-5 lg:grid-cols-12">
          <div className="flex flex-col lg:col-span-7 [&>section]:flex-1">
            <InputSourcePanel
              mode={inputMode}
              onModeChange={handleModeChange}
              isCapturingTab={isCapturingTab}
              capturedTabLabel={capturedTabLabel}
              tabCaptureError={tabCaptureError}
              supportsDisplayMedia={compatibility.supportsDisplayMedia}
              onStartTabCapture={handleStartTabCapture}
              onStopTabCapture={handleStopTabCapture}
              localTrack={localTrack}
              isLocalPlaying={isLocalPlaying}
              localCurrentTime={localCurrentTime}
              localDuration={localDuration}
              onSelectLocalFile={handleSelectLocalFile}
              onToggleLocalPlayPause={handleToggleLocalPlayPause}
              onSeekLocal={handleSeekLocal}
              onClearLocalTrack={handleClearLocalTrack}
            />
          </div>

          <div className="flex flex-col lg:col-span-5 [&>section]:flex-1">
            <MasterEqSection
              eqBands={eqBands}
              activePreset={activePreset}
              masterVolumePercent={masterVolumePercent}
              isMasterMuted={isMasterMuted}
              isSignalActive={isSignalActive}
              readStereoLevels={readStereoLevels}
              onSelectPreset={handleSelectPreset}
              onChangeEqBand={handleChangeEqBand}
              onChangeMasterVolume={handleChangeMasterVolume}
              onToggleMasterMute={handleToggleMasterMute}
              onResetAll={handleResetAll}
            />
          </div>
        </div>

        {/* Independent Multi-Speaker Output Channels */}
        <section aria-labelledby="speakers-heading" className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="speakers-heading" className="text-base font-semibold text-slate-900">
                Speaker Output Channels
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {channels.length} Active · Up to {MAX_SPEAKER_CHANNELS} simultaneous outputs with 200% boost &amp; sync delay
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResyncBuffers}
                disabled={isResyncing}
                title="Flush and restart all speaker audio buffers together"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-slate-500 ${isResyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isResyncing ? 'Re-Syncing...' : 'Re-Sync Buffers'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleCalibrationPulse}
                aria-pressed={isCalibrating}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  isCalibrating
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isCalibrating ? 'Stop Sync Pulse' : 'Sync Pulse Test'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSyncTips((prev) => !prev)}
                aria-expanded={showSyncTips}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  showSyncTips
                    ? 'border-slate-900 bg-slate-100 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync Tips</span>
              </button>

              {unmappedDeviceCount > 0 && (
                <button
                  type="button"
                  onClick={handleConnectAllDetected}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-900"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add All Detected ({Math.min(devices.length, MAX_SPEAKER_CHANNELS)})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleAddSpeaker}
                disabled={!canAddMoreSpeakers}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Speaker</span>
              </button>
            </div>
          </div>

          {showSyncTips && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-900">
                Why two Bluetooth speakers can drift slightly in Chrome — and how to lock them tight:
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-4">
                <li>
                  <strong className="text-slate-900">Bluetooth radio sharing:</strong> Windows and macOS route two A2DP Bluetooth speakers over one 2.4 GHz chip, which causes 20–100 ms random packet jitter that no browser slider can fully eliminate.
                </li>
                <li>
                  <strong className="text-slate-900">Best software setup:</strong> Connect <strong className="text-slate-900">1 wired speaker (3.5mm/USB) + 1 Bluetooth speaker</strong>, or disable the Hands-Free Telephony (HFP mic) profile in Windows Sound settings so both stay in stereo A2DP, then click <strong className="text-slate-900">Re-Sync Buffers</strong> and match with <strong className="text-slate-900">Sync Pulse Test</strong>.
                </li>
                <li>
                  <strong className="text-slate-900">Hardware 0 ms lock:</strong> For party-level sample-accurate Bluetooth sync without browser jitter, use speakers with native <strong className="text-slate-900">JBL PartyBoost / Sony Party Connect / Auracast (LE Audio)</strong> or a dual-link Bluetooth transmitter.
                </li>
              </ul>
            </div>
          )}

          {isCalibrating && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
            >
              Sync Pulse active: First click <strong className="font-semibold">Re-Sync Buffers</strong> to clear Chrome’s stream lag. If one speaker still plays earlier, increase <strong className="font-semibold">Sync Delay</strong> on the speaker that clicks <strong className="font-semibold">first</strong> until both clicks merge into one.
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {channels.map((channel) => (
              <SpeakerChannelCard
                key={channel.id}
                channel={channel}
                devices={devices}
                isUnlocked={isUnlocked}
                onChangeDevice={handleChangeDevice}
                onChangeVolume={handleChangeVolume}
                onToggleMute={handleToggleMute}
                onChangeDelay={handleChangeDelay}
                onRemoveChannel={handleRemoveChannel}
              />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
