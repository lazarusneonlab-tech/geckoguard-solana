import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { OhlcvCandle } from '../lib/types.ts';
import { formatPrice, formatUsdCompact } from '../lib/format.ts';

interface PriceChartProps {
  candles: OhlcvCandle[];
  symbol: string;
  poolName: string;
}

export function PriceChart({ candles, symbol, poolName }: PriceChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!candles.length) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center">
        <BarChart3 className="mx-auto mb-2 h-6 w-6 text-slate-500" />
        <p className="text-sm text-slate-400">
          72-hour chart data is not available for this pool yet.
        </p>
      </div>
    );
  }

  const width = 720;
  const height = 220;
  const padX = 12;
  const padTop = 18;
  const padBottom = 42;
  const plotHeight = height - padTop - padBottom;

  const closes = candles.map((c) => c.close);
  const minPrice = Math.min(...closes);
  const maxPrice = Math.max(...closes);
  const priceSpan = maxPrice - minPrice || maxPrice * 0.01 || 1;
  const maxVol = Math.max(...candles.map((c) => c.volume), 1);

  const firstClose = candles[0].close;
  const lastClose = candles[candles.length - 1].close;
  const pctChange =
    firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const isUp = pctChange >= 0;
  const strokeColor = isUp ? '#34d399' : '#fb7185';

  const coords = candles.map((c, i) => {
    const x =
      candles.length === 1
        ? width / 2
        : padX + (i / (candles.length - 1)) * (width - padX * 2);
    const y =
      padTop + (1 - (c.close - minPrice) / priceSpan) * plotHeight;
    return { x, y, candle: c };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`;

  const activePoint =
    hoverIdx !== null && coords[hoverIdx]
      ? coords[hoverIdx]
      : coords[coords.length - 1];

  const activeDate = new Date(activePoint.candle.timestamp * 1000).toLocaleString(
    undefined,
    {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
  );

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-200">
              72-Hour Price & Volume ({symbol})
            </h3>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-400">
              {poolName}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {activeDate} • Price:{' '}
            <span className="font-mono font-medium text-slate-100">
              {formatPrice(activePoint.candle.close)}
            </span>{' '}
            • Vol:{' '}
            <span className="font-mono text-slate-300">
              {formatUsdCompact(activePoint.candle.volume)}
            </span>
          </p>
        </div>

        <div
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            isUp
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-rose-500/15 text-rose-300'
          }`}
        >
          {isUp ? '+' : ''}
          {pctChange.toFixed(2)}% (72h)
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-52 w-full overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="ggChartArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle grid lines */}
          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = padTop + ratio * plotHeight;
            return (
              <line
                key={ratio}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Volume bars at bottom */}
          {coords.map((pt, i) => {
            const barW = Math.max(2, (width - padX * 2) / coords.length - 2);
            const barH = (pt.candle.volume / maxVol) * 26;
            return (
              <rect
                key={`v-${pt.candle.timestamp}`}
                x={pt.x - barW / 2}
                y={height - 8 - barH}
                width={barW}
                height={barH}
                rx={1}
                fill={hoverIdx === i ? '#94a3b8' : '#334155'}
                opacity={0.75}
              />
            );
          })}

          <path d={areaPath} fill="url(#ggChartArea)" />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Hover crosshair */}
          <line
            x1={activePoint.x}
            x2={activePoint.x}
            y1={padTop}
            y2={padTop + plotHeight}
            stroke="#64748b"
            strokeDasharray="3 3"
            opacity={hoverIdx !== null ? 0.8 : 0.25}
          />
          <circle
            cx={activePoint.x}
            cy={activePoint.y}
            r={4.5}
            fill={strokeColor}
            stroke="#0f172a"
            strokeWidth={2}
          />

          {/* Invisible hover columns */}
          {coords.map((pt, i) => {
            const colW = (width - padX * 2) / coords.length;
            return (
              <rect
                key={`hit-${pt.candle.timestamp}`}
                x={pt.x - colW / 2}
                y={0}
                width={colW}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
        <span>
          Range: {formatPrice(minPrice)} – {formatPrice(maxPrice)}
        </span>
        <span>
          On-chain OHLCV data provided by{' '}
          <a
            href="https://www.geckoterminal.com"
            target="_blank"
            rel="noreferrer"
            className="text-emerald-400 underline decoration-emerald-500/40 hover:text-emerald-300"
          >
            GeckoTerminal
          </a>{' '}
          &{' '}
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="text-emerald-400 underline decoration-emerald-500/40 hover:text-emerald-300"
          >
            Coingecko API
          </a>
        </span>
      </div>
    </div>
  );
}
