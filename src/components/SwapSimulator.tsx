import { useState } from 'react';
import { ArrowRightLeft, ExternalLink, ShieldAlert } from 'lucide-react';
import { estimateSwapRisk } from '../lib/scoring.ts';
import { formatUsdCompact } from '../lib/format.ts';
import type { SafetyVerdict } from '../lib/types.ts';

interface SwapSimulatorProps {
  mint: string;
  symbol: string;
  poolLiquidityUsd: number;
  verdict: SafetyVerdict;
}

const PRESET_AMOUNTS = [25, 100, 500, 2000];

export function SwapSimulator({
  mint,
  symbol,
  poolLiquidityUsd,
  verdict,
}: SwapSimulatorProps) {
  const [usdInput, setUsdInput] = useState<string>('100');
  const [ackRisk, setAckRisk] = useState(false);

  const tradeUsd = Math.max(0, Number(usdInput) || 0);
  const estimate = estimateSwapRisk(tradeUsd, poolLiquidityUsd);

  const jupiterUrl = `https://jup.ag/swap/SOL-${encodeURIComponent(mint)}`;
  const requiresAck = verdict === 'HIGH_RISK' || estimate.riskLevel === 'extreme';
  const canOpenJupiter = !requiresAck || ackRisk;

  const badgeClass = {
    low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    moderate: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    high: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    extreme: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  }[estimate.riskLevel];

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <ArrowRightLeft className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Before You Swap Simulator
            </h3>
            <p className="text-xs text-slate-400">
              Check if your trade size fits safely in {symbol}&apos;s pool
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <label className="block text-xs font-medium text-slate-400">
          How much do you plan to swap? (USD)
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[140px]">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
              $
            </span>
            <input
              type="number"
              min="1"
              step="10"
              value={usdInput}
              onChange={(e) => setUsdInput(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-7 pr-3 font-mono text-sm text-slate-100 outline-none focus:border-emerald-500"
              aria-label="Swap amount in USD"
            />
          </div>
          {PRESET_AMOUNTS.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => setUsdInput(String(amt))}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                Number(usdInput) === amt
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
              }`}
            >
              ${amt}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
          >
            {estimate.headline}
          </span>
          <span className="font-mono text-xs text-slate-300">
            Est. Impact: ~{estimate.estimatedPriceImpactPct.toFixed(2)}%
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          {estimate.advice}
        </p>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>Top Pool Depth: {formatUsdCompact(poolLiquidityUsd)}</span>
          <span>Order vs Pool: {estimate.poolSharePct.toFixed(3)}%</span>
        </div>
      </div>

      {requiresAck && (
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <input
            type="checkbox"
            checked={ackRisk}
            onChange={(e) => setAckRisk(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-rose-400 accent-rose-500"
          />
          <span>
            <strong className="font-semibold">Safety Gate:</strong> This token
            triggered high-risk flags. I understand I could lose funds to
            slippage, freeze rules, or illiquidity.
          </span>
        </label>
      )}

      <a
        href={canOpenJupiter ? jupiterUrl : undefined}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (!canOpenJupiter) e.preventDefault();
        }}
        className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
          canOpenJupiter
            ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            : 'cursor-not-allowed border border-slate-800 bg-slate-800/60 text-slate-500'
        }`}
      >
        {requiresAck && !ackRisk ? (
          <>
            <ShieldAlert className="h-4 w-4" />
            Confirm Risk Warning Above to Open Jupiter
          </>
        ) : (
          <>
            Open Safe Swap on Jupiter
            <ExternalLink className="h-4 w-4" />
          </>
        )}
      </a>
    </div>
  );
}
