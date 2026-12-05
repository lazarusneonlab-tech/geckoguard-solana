import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  fetchCoingeckoCoin,
  fetchNewSolanaPools,
  fetchPoolOhlcv,
  fetchTokenInfo,
  fetchTokenOnchain,
  fetchTrendingSolanaPools,
  searchSolanaPools,
} from './lib/coingecko.ts';
import { formatAge, formatPrice, formatSupply, formatUsdCompact } from './lib/format.ts';
import { buildSafetyReport } from './lib/scoring.ts';
import {
  connectInjectedWallet,
  DEFAULT_SOLANA_RPC_URL,
  disconnectInjectedWallet,
  fetchSolanaMintInfo,
  fetchSolBalance,
  isValidSolanaAddress,
  shortenAddress,
} from './lib/solana.ts';
import type {
  AppSettings,
  CoingeckoCoinSummary,
  GeckoPool,
  GeckoTokenData,
  GeckoTokenInfo,
  OhlcvCandle,
  SafetyReport,
  SolanaMintInfo,
  WalletState,
  WatchlistEntry,
} from './lib/types.ts';
import { CheckCard } from './components/CheckCard.tsx';
import { PriceChart } from './components/PriceChart.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { SwapSimulator } from './components/SwapSimulator.tsx';

const PRESET_TOKENS = [
  {
    label: 'JUP (Blue-Chip)',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  },
  {
    label: 'BONK (Established)',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  },
  {
    label: 'USDC (Stablecoin)',
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  },
];

const SETTINGS_STORAGE_KEY = 'geckoguard_settings_v1';
const WATCHLIST_STORAGE_KEY = 'geckoguard_watchlist_v1';

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        coingeckoApiKey: parsed.coingeckoApiKey ?? '',
        coingeckoTier: parsed.coingeckoTier === 'pro' ? 'pro' : 'demo',
        solanaRpcUrl: parsed.solanaRpcUrl || DEFAULT_SOLANA_RPC_URL,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    coingeckoApiKey: '',
    coingeckoTier: 'demo',
    solanaRpcUrl: DEFAULT_SOLANA_RPC_URL,
  };
}

function loadWatchlist(): WatchlistEntry[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as WatchlistEntry[];
  } catch {
    // ignore
  }
  return [];
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(loadWatchlist);

  const [query, setQuery] = useState(PRESET_TOKENS[0].mint);
  const [searchResults, setSearchResults] = useState<GeckoPool[]>([]);
  const [searchingPools, setSearchingPools] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mintInfo, setMintInfo] = useState<SolanaMintInfo | null>(null);
  const [tokenData, setTokenData] = useState<GeckoTokenData | null>(null);
  const [tokenInfo, setTokenInfo] = useState<GeckoTokenInfo | null>(null);
  const [coinSummary, setCoinSummary] = useState<CoingeckoCoinSummary | null>(
    null,
  );
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [report, setReport] = useState<SafetyReport | null>(null);

  const [radarTab, setRadarTab] = useState<'trending' | 'new'>('trending');
  const [trendingPools, setTrendingPools] = useState<GeckoPool[]>([]);
  const [newPools, setNewPools] = useState<GeckoPool[]>([]);
  const [radarLoading, setRadarLoading] = useState(false);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [wallet, setWallet] = useState<WalletState>({
    connected: false,
    providerName: null,
    publicKey: null,
    solBalance: null,
    isReadOnly: false,
  });
  const [walletError, setWalletError] = useState<string | null>(null);

  const inspectMint = useCallback(
    async (targetMint: string, activeSettings = settings) => {
      const clean = targetMint.trim();
      if (!isValidSolanaAddress(clean)) {
        setError('Please enter a valid Solana token mint address.');
        return;
      }

      setLoading(true);
      setError(null);
      setSearchResults([]);
      setQuery(clean);

      try {
        const [rpcMint, onchainToken, info] = await Promise.all([
          fetchSolanaMintInfo(clean, activeSettings.solanaRpcUrl),
          fetchTokenOnchain(clean),
          fetchTokenInfo(clean),
        ]);

        const cgId = onchainToken.coingeckoCoinId ?? info?.coingeckoCoinId ?? null;
        const primaryPoolAddress = onchainToken.topPools[0]?.address ?? null;

        const [cgCoin, ohlcv] = await Promise.all([
          cgId
            ? fetchCoingeckoCoin(
                cgId,
                activeSettings.coingeckoApiKey,
                activeSettings.coingeckoTier,
              )
            : Promise.resolve(null),
          primaryPoolAddress
            ? fetchPoolOhlcv(primaryPoolAddress)
            : Promise.resolve([]),
        ]);

        const builtReport = buildSafetyReport({
          mintInfo: rpcMint,
          tokenData: onchainToken,
          tokenInfo: info,
          coinSummary: cgCoin,
        });

        setMintInfo(rpcMint);
        setTokenData(onchainToken);
        setTokenInfo(info);
        setCoinSummary(cgCoin);
        setCandles(ohlcv);
        setReport(builtReport);

        const url = new URL(window.location.href);
        url.searchParams.set('mint', clean);
        window.history.replaceState({}, '', url.toString());
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to inspect this Solana token right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [settings],
  );

  const loadRadarPools = useCallback(async () => {
    setRadarLoading(true);
    try {
      const [trending, fresh] = await Promise.all([
        fetchTrendingSolanaPools(),
        fetchNewSolanaPools(),
      ]);
      setTrendingPools(trending.slice(0, 8));
      setNewPools(fresh.slice(0, 8));
    } catch {
      // keep radar silent on transient network error
    } finally {
      setRadarLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialMint = params.get('mint');
    const target =
      initialMint && isValidSolanaAddress(initialMint)
        ? initialMint
        : PRESET_TOKENS[0].mint;
    void inspectMint(target);
    const timer = setTimeout(() => {
      void loadRadarPools();
    }, 1200);
    return () => clearTimeout(timer);
  }, [inspectMint, loadRadarPools]);

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (mintInfo) {
      void inspectMint(mintInfo.mint, next);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;

    if (isValidSolanaAddress(clean)) {
      await inspectMint(clean);
      return;
    }

    setSearchingPools(true);
    setError(null);
    try {
      const hits = await searchSolanaPools(clean);
      const uniqueByBase = new Map<string, GeckoPool>();
      for (const pool of hits) {
        if (pool.baseTokenAddress && !uniqueByBase.has(pool.baseTokenAddress)) {
          uniqueByBase.set(pool.baseTokenAddress, pool);
        }
      }
      const deduped = Array.from(uniqueByBase.values()).slice(0, 6);
      if (deduped.length === 0) {
        setError(`No Solana tokens found matching "${clean}". Try pasting the mint address directly.`);
      } else if (deduped.length === 1) {
        await inspectMint(deduped[0].baseTokenAddress);
      } else {
        setSearchResults(deduped);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Search failed. Try pasting a mint address.',
      );
    } finally {
      setSearchingPools(false);
    }
  };

  const handlePickRiskyNewPool = async () => {
    setError(null);
    try {
      const pools = newPools.length ? newPools : await fetchNewSolanaPools();
      if (!newPools.length) setNewPools(pools.slice(0, 8));
      const candidate =
        pools.find((p) => p.liquidityUsd > 0 && p.liquidityUsd < 100_000) ??
        pools[0];
      if (!candidate?.baseTokenAddress) {
        setError('Could not load a new Solana pool right now.');
        return;
      }
      await inspectMint(candidate.baseTokenAddress);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to fetch live new pools.',
      );
    }
  };

  const handleConnectWallet = async () => {
    setWalletError(null);
    if (wallet.connected) {
      await disconnectInjectedWallet().catch(() => {});
      setWallet({
        connected: false,
        providerName: null,
        publicKey: null,
        solBalance: null,
        isReadOnly: false,
      });
      return;
    }

    try {
      const { providerName, publicKey } = await connectInjectedWallet();
      const bal = await fetchSolBalance(publicKey, settings.solanaRpcUrl);
      setWallet({
        connected: true,
        providerName,
        publicKey,
        solBalance: bal,
        isReadOnly: false,
      });
    } catch (err) {
      setWalletError(
        err instanceof Error ? err.message : 'Wallet connection canceled.',
      );
      setSettingsOpen(true);
    }
  };

  const handleConnectReadOnlyWallet = async (address: string) => {
    const bal = await fetchSolBalance(address, settings.solanaRpcUrl);
    setWallet({
      connected: true,
      providerName: 'Watch-Only',
      publicKey: address,
      solBalance: bal,
      isReadOnly: true,
    });
  };

  const isSaved = Boolean(
    report && watchlist.some((item) => item.mint === report.mint),
  );

  const toggleWatchlist = () => {
    if (!report || !tokenData) return;
    let next: WatchlistEntry[];
    if (isSaved) {
      next = watchlist.filter((item) => item.mint !== report.mint);
    } else {
      const entry: WatchlistEntry = {
        mint: report.mint,
        symbol: tokenData.symbol,
        name: tokenData.name,
        imageUrl: tokenInfo?.imageUrl ?? null,
        score: report.score,
        verdict: report.verdict,
        priceUsd: tokenData.priceUsd,
        savedAt: new Date().toISOString(),
      };
      next = [entry, ...watchlist].slice(0, 12);
    }
    setWatchlist(next);
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleCopySummary = async () => {
    if (!report || !tokenData) return;
    const text = [
      `GeckoGuard Safety Check — ${tokenData.name} (${tokenData.symbol})`,
      `Verdict: ${report.verdictLabel} (${report.score}/100)`,
      `Price: ${formatPrice(tokenData.priceUsd)} | Top Pool Liquidity: ${formatUsdCompact(report.primaryPool?.liquidityUsd ?? tokenData.totalReserveUsd)}`,
      `Mint: ${report.mint}`,
      `Summary: ${report.summary}`,
      `Data by Coingecko API & Solana Mainnet RPC`,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const verdictMeta = report
    ? {
        SAFE: {
          border: 'border-emerald-500/40',
          bg: 'bg-emerald-500/10',
          text: 'text-emerald-300',
          ring: '#10b981',
          Icon: ShieldCheck,
        },
        CAUTION: {
          border: 'border-amber-500/40',
          bg: 'bg-amber-500/10',
          text: 'text-amber-300',
          ring: '#f59e0b',
          Icon: Shield,
        },
        HIGH_RISK: {
          border: 'border-rose-500/45',
          bg: 'bg-rose-500/10',
          text: 'text-rose-300',
          ring: '#f43f5e',
          Icon: ShieldAlert,
        },
      }[report.verdict]
    : null;

  const activePools = radarTab === 'trending' ? trendingPools : newPools;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-white">
                  GeckoGuard
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Solana Mainnet
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Plain-English Pre-Swap Token Safety Companion
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConnectWallet}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              {wallet.connected && wallet.publicKey ? (
                <span>
                  {shortenAddress(wallet.publicKey)} •{' '}
                  {wallet.solBalance !== null
                    ? `${wallet.solBalance.toFixed(2)} SOL`
                    : '—'}
                </span>
              ) : (
                <span>Connect Wallet</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-600 hover:text-white"
              title="API & RPC Settings"
              aria-label="API and RPC settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero Search */}
        <section className="rounded-3xl border border-slate-800/90 bg-gradient-to-b from-slate-900/90 to-slate-900/40 p-6 shadow-xl sm:p-8">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Check any Solana token before you swap.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              No confusing jargon. GeckoGuard checks live Solana on-chain
              permissions (mint, freeze, Token-2022) and Coingecko market depth
              to tell you if a token is safe to trade.
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="mt-5">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Paste Solana mint address or search token (e.g. JUP, BONK, WIF)..."
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950 py-3 pl-10 pr-4 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading || searchingPools}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {loading || searchingPools ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Inspecting...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Inspect Safety
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Search dropdown if symbol search returned multiple tokens */}
          {searchResults.length > 0 && (
            <div className="mt-3 rounded-2xl border border-slate-700 bg-slate-950 p-2">
              <p className="px-2 py-1 text-xs font-medium text-slate-400">
                Select a Solana token match:
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {searchResults.map((pool) => (
                  <button
                    key={pool.address}
                    type="button"
                    onClick={() => void inspectMint(pool.baseTokenAddress)}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left text-xs transition hover:border-emerald-500/50"
                  >
                    <div>
                      <span className="font-semibold text-slate-100">
                        {pool.name}
                      </span>
                      <span className="ml-2 font-mono text-[11px] text-slate-400">
                        {shortenAddress(pool.baseTokenAddress)}
                      </span>
                    </div>
                    <span className="text-slate-300">
                      Liq {formatUsdCompact(pool.liquidityUsd)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick-Test Presets */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400">
              Try instant check:
            </span>
            {PRESET_TOKENS.map((preset) => (
              <button
                key={preset.mint}
                type="button"
                onClick={() => void inspectMint(preset.mint)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  mintInfo?.mint === preset.mint
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void handlePickRiskyNewPool()}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Pick a Brand-New Pool (Risky)
            </button>
          </div>

          {walletError && (
            <p className="mt-3 text-xs text-amber-300">{walletError}</p>
          )}
          {error && (
            <div className="mt-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}
        </section>

        {/* Saved Watchlist Strip */}
        {watchlist.length > 0 && (
          <section className="mt-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
              Saved Watchlist
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {watchlist.map((item) => (
                <button
                  key={item.mint}
                  type="button"
                  onClick={() => void inspectMint(item.mint)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs transition hover:border-slate-600"
                >
                  <span className="font-semibold text-slate-100">
                    {item.symbol}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      item.verdict === 'SAFE'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : item.verdict === 'CAUTION'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {item.score}/100
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Main Safety Report */}
        {loading && !report ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/50 py-20">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
            <p className="mt-3 text-sm text-slate-300">
              Reading Solana Mainnet mint account & Coingecko market data...
            </p>
          </div>
        ) : null}

        {report && tokenData && mintInfo && verdictMeta && (
          <div className="mt-8 space-y-6">
            {/* Traffic-Light Verdict Banner */}
            <section
              className={`rounded-3xl border ${verdictMeta.border} ${verdictMeta.bg} p-6`}
            >
              <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-4">
                  {/* Score Gauge */}
                  <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        stroke="#1e293b"
                        strokeWidth="8"
                        fill="none"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        stroke={verdictMeta.ring}
                        strokeWidth="8"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={263.89}
                        strokeDashoffset={263.89 * (1 - report.score / 100)}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-extrabold text-white">
                        {report.score}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">
                        / 100
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {tokenInfo?.imageUrl && (
                        <img
                          src={tokenInfo.imageUrl}
                          alt={tokenData.symbol}
                          className="h-8 w-8 rounded-full border border-slate-700 bg-slate-900 object-cover"
                        />
                      )}
                      <h2 className="text-xl font-extrabold text-white sm:text-2xl">
                        {tokenData.name}{' '}
                        <span className="font-mono text-base text-slate-300">
                          ({tokenData.symbol})
                        </span>
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${verdictMeta.border} bg-slate-950/60 ${verdictMeta.text}`}
                      >
                        <verdictMeta.Icon className="h-3.5 w-3.5" />
                        {report.verdictLabel}
                      </span>
                    </div>

                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200">
                      {report.summary}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span className="font-mono text-slate-400">
                        Mint: {shortenAddress(mintInfo.mint, 6)}
                      </span>
                      <span>•</span>
                      <span>
                        Slot #{mintInfo.slot.toLocaleString()} ({mintInfo.program})
                      </span>
                      <span>•</span>
                      <span>
                        Supply: {formatSupply(mintInfo.supply, mintInfo.decimals)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
                  <div className="text-left lg:text-right">
                    <div className="text-2xl font-extrabold text-white">
                      {formatPrice(tokenData.priceUsd)}
                    </div>
                    {report.primaryPool?.priceChange24h !== null &&
                      report.primaryPool?.priceChange24h !== undefined && (
                        <div
                          className={`text-xs font-semibold ${
                            report.primaryPool.priceChange24h >= 0
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                          }`}
                        >
                          {report.primaryPool.priceChange24h >= 0 ? '+' : ''}
                          {report.primaryPool.priceChange24h.toFixed(2)}% (24h)
                        </div>
                      )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                    >
                      {copiedSummary ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Warning
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={toggleWatchlist}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                    >
                      {isSaved ? (
                        <>
                          <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
                          Saved
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-3.5 w-3.5" />
                          Save
                        </>
                      )}
                    </button>

                    <a
                      href={`https://solscan.io/token/${mintInfo.mint}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                    >
                      Solscan
                      <ExternalLink className="h-3 w-3" />
                    </a>

                    <a
                      href={`https://www.geckoterminal.com/solana/tokens/${mintInfo.mint}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                    >
                      GeckoTerminal
                      <ExternalLink className="h-3 w-3" />
                    </a>

                    {coinSummary && (
                      <a
                        href={coinSummary.coingeckoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        Coingecko
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* 6 Plain-English Check Cards */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  6 Plain-English Safety Checks
                </h3>
                <span className="text-xs text-slate-400">
                  Live Solana RPC + Coingecko Onchain Data
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {report.checks.map((check) => (
                  <CheckCard key={check.id} check={check} />
                ))}
              </div>
            </section>

            {/* Chart + Swap Simulator Grid */}
            <section className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <PriceChart
                  candles={candles}
                  symbol={tokenData.symbol}
                  poolName={report.primaryPool?.name ?? `${tokenData.symbol} Pool`}
                />

                {/* Key Market Stats Card */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-4">
                  <div>
                    <span className="text-[11px] text-slate-400">
                      Total Liquidity
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-100">
                      {formatUsdCompact(
                        Math.max(
                          tokenData.totalReserveUsd,
                          report.primaryPool?.liquidityUsd ?? 0,
                        ),
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">
                      24h Volume
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-100">
                      {formatUsdCompact(tokenData.volume24hUsd)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">
                      FDV / Market Cap
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-100">
                      {formatUsdCompact(
                        tokenData.marketCapUsd ?? tokenData.fdvUsd,
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">
                      {coinSummary?.athUsd ? 'All-Time High' : 'Pool Age'}
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-100">
                      {coinSummary?.athUsd
                        ? formatPrice(coinSummary.athUsd)
                        : formatAge(report.primaryPool?.poolCreatedAt ?? null)}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <SwapSimulator
                  mint={mintInfo.mint}
                  symbol={tokenData.symbol}
                  poolLiquidityUsd={
                    report.primaryPool?.liquidityUsd ?? tokenData.totalReserveUsd
                  }
                  verdict={report.verdict}
                />
              </div>
            </section>
          </div>
        )}

        {/* Live Solana Radar */}
        <section className="mt-12 rounded-3xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <Activity className="h-4 w-4 text-emerald-400" />
                Live Solana Pool Radar
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Click any pool to run an instant on-chain & Coingecko safety
                check
              </p>
            </div>

            <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setRadarTab('trending')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  radarTab === 'trending'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Trending Pools
              </button>
              <button
                type="button"
                onClick={() => setRadarTab('new')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  radarTab === 'new'
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                Brand-New Pools (Danger Radar)
              </button>
            </div>
          </div>

          {radarLoading && activePools.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Loading live Solana pools from GeckoTerminal...
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {activePools.map((pool) => (
                <button
                  key={pool.address}
                  type="button"
                  onClick={() => void inspectMint(pool.baseTokenAddress)}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 text-left transition hover:border-emerald-500/50 hover:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-100">
                        {pool.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        {formatAge(pool.poolCreatedAt)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {pool.dex} • {shortenAddress(pool.baseTokenAddress)}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2 text-xs">
                    <span className="text-slate-400">
                      Liq:{' '}
                      <strong className="text-slate-200">
                        {formatUsdCompact(pool.liquidityUsd)}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      Vol:{' '}
                      <strong className="text-slate-200">
                        {formatUsdCompact(pool.volume24hUsd)}
                      </strong>
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <p className="mt-4 text-right text-xs text-slate-400">
            Pool feeds provided by{' '}
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-400 underline decoration-emerald-500/40 hover:text-emerald-300"
            >
              GeckoTerminal
            </a>
          </p>
        </section>
      </main>

      {/* Footer with Mandatory Coingecko Attribution */}
      <footer className="mt-12 border-t border-slate-800/80 bg-slate-950 py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-xs text-slate-400 sm:flex-row sm:px-6">
          <div>
            GeckoGuard — Educational pre-swap safety companion for Solana. Not
            financial advice.
          </div>
          <div>
            Price &amp; market data provided by{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-emerald-400 underline decoration-emerald-500/40 hover:text-emerald-300"
            >
              Coingecko API
            </a>{' '}
            • On-chain pool data by{' '}
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-emerald-400 underline decoration-emerald-500/40 hover:text-emerald-300"
            >
              GeckoTerminal
            </a>
          </div>
        </div>
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        onConnectReadOnlyWallet={handleConnectReadOnlyWallet}
      />
    </div>
  );
}
export default App;
