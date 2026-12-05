import { useState } from 'react';
import { KeyRound, Server, Wallet, X } from 'lucide-react';
import { DEFAULT_SOLANA_RPC_URL, isValidSolanaAddress } from '../lib/solana.ts';
import type { AppSettings } from '../lib/types.ts';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onConnectReadOnlyWallet: (address: string) => Promise<void>;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onSaveSettings,
  onConnectReadOnlyWallet,
}: SettingsModalProps) {
  const [apiKey, setApiKey] = useState(settings.coingeckoApiKey);
  const [tier, setTier] = useState<'demo' | 'pro'>(settings.coingeckoTier);
  const [rpcUrl, setRpcUrl] = useState(
    settings.solanaRpcUrl || DEFAULT_SOLANA_RPC_URL,
  );
  const [watchWallet, setWatchWallet] = useState('');
  const [walletErr, setWalletErr] = useState<string | null>(null);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      coingeckoApiKey: apiKey.trim(),
      coingeckoTier: tier,
      solanaRpcUrl: rpcUrl.trim() || DEFAULT_SOLANA_RPC_URL,
    });
    onClose();
  };

  const handleWatchWallet = async () => {
    setWalletErr(null);
    if (!isValidSolanaAddress(watchWallet)) {
      setWalletErr('Enter a valid Solana wallet address (32–44 base58 chars).');
      return;
    }
    try {
      await onConnectReadOnlyWallet(watchWallet.trim());
      onClose();
    } catch (err) {
      setWalletErr(
        err instanceof Error ? err.message : 'Failed to load wallet balance.',
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 className="text-base font-bold text-slate-100">
            API & RPC Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
              Coingecko API Key (Optional — stored locally in browser)
            </label>
            <p className="mt-1 text-xs text-slate-400">
              Works out-of-the-box without a key. Add your Demo or Analyst/Pro
              key for higher rate limits.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="CG-..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-emerald-500"
              />
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as 'demo' | 'pro')}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-emerald-500"
              >
                <option value="demo">Demo Key</option>
                <option value="pro">Analyst / Pro</option>
              </select>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Server className="h-3.5 w-3.5 text-emerald-400" />
              Solana Mainnet RPC URL
            </label>
            <input
              type="url"
              value={rpcUrl}
              onChange={(e) => setRpcUrl(e.target.value)}
              placeholder={DEFAULT_SOLANA_RPC_URL}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          <div className="border-t border-slate-800 pt-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              Read-Only Wallet Check (No Extension Needed)
            </label>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={watchWallet}
                onChange={(e) => setWatchWallet(e.target.value)}
                placeholder="Paste any Solana wallet address..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleWatchWallet}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Load
              </button>
            </div>
            {walletErr && (
              <p className="mt-1.5 text-xs text-rose-400">{walletErr}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
