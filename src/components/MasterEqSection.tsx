import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { StereoMeterLevels } from '../audio/DualSyncEngine';
import type { EqBands, EqPresetId } from '../types/audio';
import { EQ_PRESETS, MAX_EQ_DB, MAX_VOLUME_PERCENT, MIN_EQ_DB } from '../utils/audioMath';
import { AudioLevelMeter } from './AudioLevelMeter';

interface MasterEqSectionProps {
  eqBands: EqBands;
  activePreset: EqPresetId;
  masterVolumePercent: number;
  isMasterMuted: boolean;
  isSignalActive: boolean;
  readStereoLevels: () => StereoMeterLevels;
  onSelectPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  onChangeEqBand: (band: keyof EqBands, value: number) => void;
  onChangeMasterVolume: (percent: number) => void;
  onToggleMasterMute: () => void;
  onResetAll: () => void;
}

const BAND_CONFIG: Array<{
  key: keyof EqBands;
  label: string;
  freqLabel: string;
}> = [
  { key: 'bass', label: 'Bass', freqLabel: '120 Hz' },
  { key: 'mid', label: 'Mid', freqLabel: '1 kHz' },
  { key: 'high', label: 'High', freqLabel: '6 kHz' },
];

export function MasterEqSection({
  eqBands,
  activePreset,
  masterVolumePercent,
  isMasterMuted,
  isSignalActive,
  readStereoLevels,
  onSelectPreset,
  onChangeEqBand,
  onChangeMasterVolume,
  onToggleMasterMute,
  onResetAll,
}: MasterEqSectionProps) {
  const isMasterBoosted = !isMasterMuted && masterVolumePercent > 100;
  const masterFillPercent = isMasterMuted
    ? 0
    : (masterVolumePercent / MAX_VOLUME_PERCENT) * 100;

  return (
    <section
      aria-labelledby="master-eq-heading"
      className="flex flex-col justify-between space-y-5 rounded-2xl border border-slate-200 bg-white p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="master-eq-heading" className="text-sm font-semibold text-slate-900">
          Master EQ &amp; Output
        </h2>

        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset All</span>
        </button>
      </div>

      {/* Master Volume (0 - 200% Booster) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="master-volume-slider"
            className="text-xs font-medium text-slate-700"
          >
            Master Volume
          </label>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            {isMasterBoosted && (
              <span className="font-semibold text-amber-600">
                BOOST +{masterVolumePercent - 100}%
              </span>
            )}
            <span className={isMasterMuted ? 'text-slate-400' : 'font-semibold text-slate-900'}>
              {isMasterMuted ? 'MUTED' : `${masterVolumePercent}%`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleMasterMute}
            aria-label={isMasterMuted ? 'Unmute master volume' : 'Mute master volume'}
            aria-pressed={isMasterMuted}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              isMasterMuted
                ? 'border-rose-200 bg-rose-50 text-rose-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {isMasterMuted ? (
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
                  isMasterBoosted ? 'bg-amber-500' : 'bg-slate-900'
                }`}
                style={{ width: `${masterFillPercent}%` }}
              />
            </div>
            <input
              id="master-volume-slider"
              type="range"
              min={0}
              max={MAX_VOLUME_PERCENT}
              step={1}
              value={masterVolumePercent}
              onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
              className={`mixer-slider relative z-10 w-full ${
                isMasterBoosted ? 'boost-active' : ''
              }`}
            />
          </div>
        </div>
        <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
          <span>0%</span>
          <span>100% Normal</span>
          <span className="text-amber-600">200% Boost</span>
        </div>
      </div>

      {/* 3-Band EQ Presets + Sliders */}
      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div
          className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:flex sm:items-center"
          role="group"
          aria-label="EQ Presets"
        >
          {EQ_PRESETS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                aria-pressed={isSelected}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-all sm:flex-1 ${
                  isSelected
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {BAND_CONFIG.map(({ key, label, freqLabel }) => {
            const val = eqBands[key];
            const formatted = `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
            const pct = ((val - MIN_EQ_DB) / (MAX_EQ_DB - MIN_EQ_DB)) * 100;
            return (
              <div
                key={key}
                className="space-y-1.5 rounded-lg bg-slate-50 px-2.5 py-2"
              >
                <div className="flex items-baseline justify-between gap-1">
                  <label
                    htmlFor={`eq-${key}`}
                    className="text-[11px] font-medium text-slate-700"
                  >
                    {label}
                  </label>
                  <span className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums">
                    {formatted} dB
                  </span>
                </div>

                <div className="relative flex items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full bg-slate-200">
                    <div className="absolute left-1/2 top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-slate-400" />
                    <div
                      className="absolute top-0 h-full rounded-full bg-slate-900"
                      style={{
                        left: val >= 0 ? '50%' : `${pct}%`,
                        width: `${Math.abs(pct - 50)}%`,
                      }}
                    />
                  </div>
                  <input
                    id={`eq-${key}`}
                    type="range"
                    min={MIN_EQ_DB}
                    max={MAX_EQ_DB}
                    step={0.1}
                    value={val}
                    aria-label={`${label} ${freqLabel}`}
                    onChange={(e) => onChangeEqBand(key, Number(e.target.value))}
                    className="mixer-slider relative z-10 w-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stereo Output Level Meter */}
      <AudioLevelMeter readLevels={readStereoLevels} isActive={isSignalActive} />
    </section>
  );
}
