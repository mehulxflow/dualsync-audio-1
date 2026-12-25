import { AlertTriangle } from 'lucide-react';
import type { BrowserCompatibility } from '../types/audio';

interface CompatibilityNoticeProps {
  compatibility: BrowserCompatibility;
}

export function CompatibilityNotice({ compatibility }: CompatibilityNoticeProps) {
  if (compatibility.isFullySupported) {
    return null;
  }

  return (
    <div
      role="status"
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-amber-950">
            Desktop Chrome or Edge over HTTPS is required for multi-speaker routing
          </p>
          <p className="text-xs leading-relaxed text-amber-800">
            {compatibility.reasons.join(' ')} You can still preview all mixer controls, EQ presets,
            and local playback below.
          </p>
        </div>
      </div>
    </div>
  );
}
