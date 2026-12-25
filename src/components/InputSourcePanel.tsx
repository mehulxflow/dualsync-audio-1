import { useRef, useState } from 'react';
import {
  FileAudio,
  MonitorPlay,
  Pause,
  Play,
  Square,
  Upload,
  X,
} from 'lucide-react';
import type { InputSourceMode, LocalTrackInfo } from '../types/audio';
import { formatAudioTime, formatFileSize } from '../utils/audioMath';

interface InputSourcePanelProps {
  mode: InputSourceMode;
  onModeChange: (mode: InputSourceMode) => void;
  isCapturingTab: boolean;
  capturedTabLabel: string | null;
  tabCaptureError: string | null;
  supportsDisplayMedia: boolean;
  onStartTabCapture: () => void;
  onStopTabCapture: () => void;
  localTrack: LocalTrackInfo | null;
  isLocalPlaying: boolean;
  localCurrentTime: number;
  localDuration: number;
  onSelectLocalFile: (file: File) => void;
  onToggleLocalPlayPause: () => void;
  onSeekLocal: (timeSec: number) => void;
  onClearLocalTrack: () => void;
}

export function InputSourcePanel({
  mode,
  onModeChange,
  isCapturingTab,
  capturedTabLabel,
  tabCaptureError,
  supportsDisplayMedia,
  onStartTabCapture,
  onStopTabCapture,
  localTrack,
  isLocalPlaying,
  localCurrentTime,
  localDuration,
  onSelectLocalFile,
  onToggleLocalPlayPause,
  onSeekLocal,
  onClearLocalTrack,
}: InputSourcePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onSelectLocalFile(files[0]);
  };

  const progressPercent =
    localDuration > 0 ? Math.min(100, (localCurrentTime / localDuration) * 100) : 0;

  return (
    <section
      aria-labelledby="input-source-heading"
      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6"
    >
      {/* Top Row: Heading + Segmented Mode Switcher */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <h2 id="input-source-heading" className="text-sm font-semibold text-slate-900">
          Audio Input Source
        </h2>

        <div
          role="tablist"
          aria-label="Audio input mode"
          className="flex w-full rounded-lg bg-slate-100 p-1 sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tab'}
            onClick={() => onModeChange('tab')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all sm:flex-initial ${
              mode === 'tab'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <MonitorPlay className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Capture Browser Tab</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local'}
            onClick={() => onModeChange('local')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all sm:flex-initial ${
              mode === 'local'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <FileAudio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Local Audio Player</span>
          </button>
        </div>
      </div>

      {/* Mode 1: Capture Browser Tab (Airy centered card matching reference dropzone) */}
      {mode === 'tab' ? (
        <div className="mt-6 flex flex-1 flex-col items-center justify-center py-6 text-center">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-100 text-slate-700">
            <MonitorPlay className="h-5 w-5" aria-hidden="true" />
          </div>

          <h3 className="text-base font-semibold text-slate-900">
            {isCapturingTab
              ? `Streaming: ${capturedTabLabel || 'Shared Browser Tab'}`
              : 'Capture YouTube, Spotify, or any tab'}
          </h3>

          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            {isCapturingTab
              ? 'Tab playback is muted locally to prevent echo. Use Chrome’s banner or Stop Capture to finish.'
              : 'Choose a Browser Tab in Chrome’s picker and enable "Also share tab audio" for full stereo routing.'}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {isCapturingTab ? (
              <button
                type="button"
                onClick={onStopTabCapture}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop Capture</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartTabCapture}
                disabled={!supportsDisplayMedia}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <span>Select &amp; Capture Tab</span>
              </button>
            )}

            {!isCapturingTab && (
              <button
                type="button"
                onClick={() => onModeChange('local')}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                Load MP3 Instead
              </button>
            )}
          </div>

          {tabCaptureError && (
            <div
              role="alert"
              className="mt-4 w-full max-w-md rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700"
            >
              {tabCaptureError}
            </div>
          )}
        </div>
      ) : (
        /* Mode 2: Local Audio Player */
        <div className="mt-6 flex flex-1 flex-col justify-center">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
            aria-label="Choose local audio file"
          />

          {!localTrack ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
              }`}
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-slate-900">
                Drop an audio file here
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports <code className="font-mono text-slate-700">MP3</code>,{' '}
                <code className="font-mono text-slate-700">WAV</code>,{' '}
                <code className="font-mono text-slate-700">OGG</code>, and{' '}
                <code className="font-mono text-slate-700">M4A</code>
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <span>Browse Audio File</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4 rounded-xl bg-slate-50 p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900" title={localTrack.name}>
                    {localTrack.name}
                  </p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span>{formatFileSize(localTrack.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatAudioTime(localDuration)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    Change File
                  </button>
                  <button
                    type="button"
                    onClick={onClearLocalTrack}
                    aria-label={`Remove track ${localTrack.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:text-slate-900"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleLocalPlayPause}
                  aria-label={isLocalPlaying ? 'Pause local audio' : 'Play local audio'}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-slate-900"
                >
                  {isLocalPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-current translate-x-0.5" aria-hidden="true" />
                  )}
                </button>

                <span className="w-10 text-right font-mono text-xs text-slate-500 tabular-nums">
                  {formatAudioTime(localCurrentTime)}
                </span>

                <div className="relative flex flex-1 items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-slate-900"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={localDuration > 0 ? localDuration : 100}
                    step={0.1}
                    value={localCurrentTime}
                    onChange={(e) => onSeekLocal(Number(e.target.value))}
                    aria-label="Seek audio position"
                    className="mixer-slider relative z-10 w-full"
                  />
                </div>

                <span className="w-10 font-mono text-xs text-slate-500 tabular-nums">
                  {formatAudioTime(localDuration)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
