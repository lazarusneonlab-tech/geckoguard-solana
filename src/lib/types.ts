export type TokenProgramType = 'spl-token' | 'spl-token-2022' | 'unknown';

export interface SolanaMintInfo {
  mint: string;
  program: TokenProgramType;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supply: string;
  decimals: number;
  isInitialized: boolean;
  slot: number;
  extensions: string[];
  dangerousExtensions: string[];
  rpcUrl: string;
}

export interface GeckoPool {
  address: string;
  name: string;
  dex: string;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  baseSymbol: string;
  quoteSymbol: string;
  priceUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  poolCreatedAt: string | null;
  priceChange24h: number | null;
  priceChange1h: number | null;
  buys24h: number;
  sells24h: number;
  buyers24h: number | null;
  sellers24h: number | null;
}

export interface GeckoTokenData {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number;
  totalReserveUsd: number;
  coingeckoCoinId: string | null;
  topPools: GeckoPool[];
}

export interface GeckoTokenInfo {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  description: string | null;
  coingeckoCoinId: string | null;
  gtScore: number | null;
  gtScoreDetails: {
    pool?: number;
    transaction?: number;
    creation?: number;
    info?: number;
    holders?: number;
  } | null;
  websites: string[];
  twitterHandle: string | null;
  telegramHandle: string | null;
  discordUrl: string | null;
  holdersCount: number | null;
  top10HolderPercent: number | null;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CoingeckoCoinSummary {
  id: string;
  symbol: string;
  name: string;
  marketCapRank: number | null;
  athUsd: number | null;
  athChangePct: number | null;
  priceChange7dPct: number | null;
  priceChange30dPct: number | null;
  categories: string[];
  homepage: string | null;
  coingeckoUrl: string;
}

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface SafetyCheck {
  id:
    | 'mint_authority'
    | 'freeze_authority'
    | 'liquidity'
    | 'buy_sell_pressure'
    | 'pool_age'
    | 'coingecko_verified';
  title: string;
  question: string;
  status: CheckStatus;
  headline: string;
  explanation: string;
  beginnerTip: string;
  pointsEarned: number;
  pointsMax: number;
}

export type SafetyVerdict = 'SAFE' | 'CAUTION' | 'HIGH_RISK';

export interface SafetyReport {
  mint: string;
  score: number;
  verdict: SafetyVerdict;
  verdictLabel: string;
  summary: string;
  criticalFlags: string[];
  checks: SafetyCheck[];
  primaryPool: GeckoPool | null;
  analyzedAt: string;
}

export interface SwapImpactEstimate {
  tradeUsd: number;
  poolLiquidityUsd: number;
  poolSharePct: number;
  estimatedPriceImpactPct: number;
  riskLevel: 'low' | 'moderate' | 'high' | 'extreme';
  headline: string;
  advice: string;
}

export interface WatchlistEntry {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  score: number;
  verdict: SafetyVerdict;
  priceUsd: number | null;
  savedAt: string;
}

export interface AppSettings {
  coingeckoApiKey: string;
  coingeckoTier: 'demo' | 'pro';
  solanaRpcUrl: string;
}

export interface WalletState {
  connected: boolean;
  providerName: string | null;
  publicKey: string | null;
  solBalance: number | null;
  isReadOnly: boolean;
}
