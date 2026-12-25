import { Minus, Plus, Speaker, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { AudioOutputDevice, SpeakerChannel } from '../types/audio';
import {
  MAX_DELAY_MS,
  MAX_VOLUME_PERCENT,
  MIN_SPEAKER_CHANNELS,
  resolveDeviceDisplayName,
} from '../utils/audioMath';

interface SpeakerChannelCardProps {
  channel: SpeakerChannel;
  devices: AudioOutputDevice[];
  isUnlocked: boolean;
  onChangeDevice: (channelId: string, deviceId: string) => void;
  onChangeVolume: (channelId: string, volumePercent: number) => void;
  onToggleMute: (channelId: string) => void;
  onChangeDelay: (channelId: string, delayMs: number) => void;
  onRemoveChannel: (channelId: string) => void;
}

export function SpeakerChannelCard({
  channel,
  devices,
  isUnlocked,
  onChangeDevice,
  onChangeVolume,
  onToggleMute,
  onChangeDelay,
  onRemoveChannel,
}: SpeakerChannelCardProps) {
  const deviceDisplayName = resolveDeviceDisplayName(
    channel.deviceId,
    devices,
    isUnlocked
  );
  const canRemove = channel.index > MIN_SPEAKER_CHANNELS;
  const isBoosted = !channel.isMuted && channel.volumePercent > 100;
  const fillPercent = channel.isMuted
    ? 0
    : (channel.volumePercent / MAX_VOLUME_PERCENT) * 100;

  return (
    <article
      aria-label={`Speaker ${channel.index}: ${deviceDisplayName}`}
      data-testid={`speaker-channel-${channel.index}`}
      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
    >
      {/* Header: Speaker Number + Connected Bluetooth / Wired Name */}
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                channel.isMuted
                  ? 'border-slate-200 bg-slate-50 text-slate-400'
                  : 'border-slate-200 bg-slate-100 text-slate-800'
              }`}
            >
              <Speaker className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <span>Speaker {channel.index}</span>
                {isBoosted && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-amber-600">
                      Boost +{channel.volumePercent - 100}%
                    </span>
                  </>
                )}
              </div>
              <h3
                className="mt-0.5 truncate text-sm font-semibold text-slate-900"
                title={deviceDisplayName}
              >
                {deviceDisplayName}
              </h3>
            </div>
          </div>

          {canRemove && (
            <button
              type="button"
              onClick={() => onRemoveChannel(channel.id)}
              aria-label={`Remove Speaker ${channel.index}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Output Device Selector */}
        <div className="mt-4 space-y-1.5">
          <label
            htmlFor={`device-select-${channel.id}`}
            className="block text-xs font-medium text-slate-500"
          >
            Output Device
          </label>
          <select
            id={`device-select-${channel.id}`}
            value={channel.deviceId}
            onChange={(e) => onChangeDevice(channel.id, e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 transition-colors hover:border-slate-300 focus:border-slate-900 focus:outline-none"
          >
            {devices.length === 0 ? (
              <option value="default">
                {isUnlocked
                  ? 'System Default Output'
                  : 'System Default (Click Unlock Speakers)'}
              </option>
            ) : (
              devices.map((device, i) => (
                <option key={device.deviceId || `dev-${i}`} value={device.deviceId}>
                  {device.label || `Audio Output ${i + 1}`}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Volume Booster (0% - 200%) + Mute */}
      <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`volume-slider-${channel.id}`}
              className="text-xs font-medium text-slate-700"
            >
              Volume &amp; Booster
            </label>
            <div className="flex items-center gap-2">
              {channel.volumePercent !== 100 && (
                <button
                  type="button"
                  onClick={() => onChangeVolume(channel.id, 100)}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Set 100%
                </button>
              )}
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  channel.isMuted
                    ? 'text-slate-400'
                    : isBoosted
                      ? 'text-amber-600'
                      : 'text-slate-900'
                }`}
              >
                {channel.isMuted ? 'MUTED' : `${channel.volumePercent}%`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onToggleMute(channel.id)}
              aria-label={
                channel.isMuted
                  ? `Unmute Speaker ${channel.index}`
                  : `Mute Speaker ${channel.index}`
              }
              aria-pressed={channel.isMuted}
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 ${
                channel.isMuted
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {channel.isMuted ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <div className="relative flex flex-1 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-slate-200">
                <div className="absolute left-1/2 top-0 z-10 h-full w-0.5 -translate-x-1/2 bg-slate-400" />
                <div
                  className={`h-full transition-colors ${
                    isBoosted ? 'bg-amber-500' : 'bg-slate-900'
                  }`}
                  style={{ width: `${fillPercent}%` }}
                />
              </div>
              <input
                id={`volume-slider-${channel.id}`}
                type="range"
                min={0}
                max={MAX_VOLUME_PERCENT}
                step={1}
                value={channel.volumePercent}
                onChange={(e) => onChangeVolume(channel.id, Number(e.target.value))}
                className={`mixer-slider relative z-10 w-full ${
                  isBoosted ? 'boost-active' : ''
                }`}
              />
            </div>
          </div>

          <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
            <span>0%</span>
            <span>100%</span>
            <span className="text-amber-600">200% Boost</span>
          </div>
        </div>

        {/* Sync Delay (0 ms - 5000 ms) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`delay-slider-${channel.id}`}
              className="text-xs font-medium text-slate-700"
            >
              Sync Delay
            </label>
            <div className="flex items-center gap-2">
              {channel.delayMs > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeDelay(channel.id, 0)}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Reset 0 ms
                </button>
              )}
              <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {channel.delayMs} ms
              </span>
            </div>
          </div>

          <div className="relative flex items-center">
            <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-slate-900"
                style={{ width: `${(channel.delayMs / MAX_DELAY_MS) * 100}%` }}
              />
            </div>
            <input
              id={`delay-slider-${channel.id}`}
              type="range"
              min={0}
              max={MAX_DELAY_MS}
              step={1}
              value={channel.delayMs}
              onChange={(e) => onChangeDelay(channel.id, Number(e.target.value))}
              className="mixer-slider relative z-10 w-full"
            />
          </div>

          <div className="flex items-center justify-between gap-1 text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.max(0, channel.delayMs - 100))
                }
                aria-label={`Decrease delay for Speaker ${channel.index} by 100 ms`}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                -100
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.max(0, channel.delayMs - 10))
                }
                aria-label={`Decrease delay for Speaker ${channel.index} by 10 ms`}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                -10
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.max(0, channel.delayMs - 1))
                }
                aria-label={`Decrease delay for Speaker ${channel.index} by 1 ms`}
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <span className="text-[10px] text-slate-400">0 – 5.0 s</span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.min(MAX_DELAY_MS, channel.delayMs + 1))
                }
                aria-label={`Increase delay for Speaker ${channel.index} by 1 ms`}
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.min(MAX_DELAY_MS, channel.delayMs + 10))
                }
                aria-label={`Increase delay for Speaker ${channel.index} by 10 ms`}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                +10
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDelay(channel.id, Math.min(MAX_DELAY_MS, channel.delayMs + 100))
                }
                aria-label={`Increase delay for Speaker ${channel.index} by 100 ms`}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                +100
              </button>
            </div>
          </div>
        </div>

        {channel.sinkError && (
          <p role="alert" className="text-xs text-rose-600">
            {channel.sinkError}
          </p>
        )}
      </div>
    </article>
  );
}
