import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Info,
  XCircle,
} from 'lucide-react';
import type { SafetyCheck } from '../lib/types.ts';

interface CheckCardProps {
  check: SafetyCheck;
}

export function CheckCard({ check }: CheckCardProps) {
  const [showTip, setShowTip] = useState(false);

  const badgeStyle = {
    pass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    warn: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    fail: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
    info: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  }[check.status];

  const Icon = {
    pass: CheckCircle2,
    warn: AlertTriangle,
    fail: XCircle,
    info: Info,
  }[check.status];

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-slate-700">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {check.title}
            </span>
            <p className="mt-0.5 text-xs text-slate-500">{check.question}</p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${badgeStyle}`}
          >
            <Icon className="h-3.5 w-3.5" />
            {check.pointsEarned}/{check.pointsMax}
          </span>
        </div>

        <h4 className="mt-3 text-sm font-semibold text-slate-100">
          {check.headline}
        </h4>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          {check.explanation}
        </p>
      </div>

      <div className="mt-3 border-t border-slate-800/80 pt-2.5">
        <button
          type="button"
          onClick={() => setShowTip((v) => !v)}
          className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-400 transition hover:text-emerald-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <HelpCircle className="h-3.5 w-3.5" />
            What does this mean?
          </span>
          {showTip ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showTip && (
          <p className="mt-2 rounded-xl bg-slate-950/70 p-2.5 text-xs leading-relaxed text-slate-300">
            {check.beginnerTip}
          </p>
        )}
      </div>
    </div>
  );
}
