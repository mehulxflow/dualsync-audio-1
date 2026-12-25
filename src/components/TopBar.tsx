import { Bluetooth, CheckCircle2, RefreshCw } from 'lucide-react';

interface TopBarProps {
  isUnlocked: boolean;
  isUnlocking: boolean;
  detectedCount: number;
  channelCount: number;
  onUnlockSpeakers: () => void;
}

export function TopBar({
  isUnlocked,
  isUnlocking,
  detectedCount,
  channelCount,
  onUnlockSpeakers,
}: TopBarProps) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-8 px-5 py-3.5 sm:px-6">
        {/* Zone 1: Wordmark */}
        <a
          href="#top"
          className="text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          DualSync
        </a>

        {/* Zone 2: Minimal Text Navigation */}
        <nav
          aria-label="Mixer sections"
          className="hidden items-center gap-7 text-xs font-medium text-slate-500 sm:flex"
        >
          <a
            href="#input-source-heading"
            className="py-1 text-slate-900 border-b-2 border-slate-900 whitespace-nowrap shrink-0"
          >
            Audio Router
          </a>
          <a
            href="#speakers-heading"
            className="py-1 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 tabular-nums"
          >
            Speakers ({channelCount})
          </a>
          <a
            href="#master-eq-heading"
            className="py-1 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            EQ &amp; Master
          </a>
        </nav>

        {/* Zone 3: Single Clean Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onUnlockSpeakers}
            disabled={isUnlocking}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-slate-900"
          >
            {isUnlocking ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-500" aria-hidden="true" />
            ) : isUnlocked ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Bluetooth className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            )}
            <span>
              {isUnlocking
                ? 'Scanning...'
                : isUnlocked
                  ? `Speakers · ${detectedCount} Ready`
                  : 'Unlock Speakers'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
