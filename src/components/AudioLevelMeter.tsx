import { useEffect, useRef } from 'react';
import type { StereoMeterLevels } from '../audio/DualSyncEngine';

interface AudioLevelMeterProps {
  readLevels: () => StereoMeterLevels;
  isActive: boolean;
}

const SEGMENTS = 22;

export function AudioLevelMeter({ readLevels, isActive }: AudioLevelMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakHoldRef = useRef<{ left: number; right: number; decayL: number; decayR: number }>({
    left: 0,
    right: 0,
    decayL: 0,
    decayR: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;

    const drawChannelBar = (
      y: number,
      height: number,
      level: number,
      peakHold: number,
      width: number,
      label: string
    ) => {
      const labelWidth = 14;
      const barStartX = labelWidth + 6;
      const usableWidth = Math.max(40, width - barStartX);
      const gap = 3;
      const segWidth = (usableWidth - gap * (SEGMENTS - 1)) / SEGMENTS;

      ctx.fillStyle = '#64748B';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, y + height / 2);

      const litSegments = Math.round(level * SEGMENTS);
      const peakSegment = Math.min(SEGMENTS - 1, Math.round(peakHold * SEGMENTS) - 1);

      for (let i = 0; i < SEGMENTS; i++) {
        const x = barStartX + i * (segWidth + gap);
        const isLit = i < litSegments || (peakHold > 0.03 && i === peakSegment);
        const ratio = i / SEGMENTS;

        if (isLit) {
          if (ratio >= 0.86) {
            ctx.fillStyle = '#DC2626';
          } else if (ratio >= 0.68) {
            ctx.fillStyle = '#D97706';
          } else {
            ctx.fillStyle = '#0F172A';
          }
        } else {
          ctx.fillStyle = '#E2E8F0';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, segWidth, height, 2);
        ctx.fill();
      }
    };

    const render = (now: number) => {
      if (!isActive && now - lastDraw < 120) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastDraw = now;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(150, Math.floor(rect.width));
      const cssH = 38;

      if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const levels = readLevels();
      const hold = peakHoldRef.current;

      if (levels.left >= hold.left) {
        hold.left = levels.left;
        hold.decayL = 18;
      } else if (hold.decayL > 0) {
        hold.decayL -= 1;
      } else {
        hold.left = Math.max(0, hold.left - 0.03);
      }

      if (levels.right >= hold.right) {
        hold.right = levels.right;
        hold.decayR = 18;
      } else if (hold.decayR > 0) {
        hold.decayR -= 1;
      } else {
        hold.right = Math.max(0, hold.right - 0.03);
      }

      drawChannelBar(3, 12, levels.left, hold.left, cssW, 'L');
      drawChannelBar(23, 12, levels.right, hold.right, cssW, 'R');

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [readLevels, isActive]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">Output Level</span>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {isActive ? 'Signal Active' : 'Standby'}
        </span>
      </div>
      <div className="rounded-lg bg-slate-100 px-3 py-2">
        <canvas
          ref={canvasRef}
          data-testid="audio-level-meter"
          aria-label="Real-time stereo audio level meter"
          className="block h-[38px] w-full"
        />
      </div>
    </div>
  );
}
