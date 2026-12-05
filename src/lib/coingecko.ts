import type {
  CoingeckoCoinSummary,
  GeckoPool,
  GeckoTokenData,
  GeckoTokenInfo,
  OhlcvCandle,
} from './types.ts';

const GECKOTERMINAL_BASE = 'https://api.geckoterminal.com/api/v2/networks/solana';
const CACHE_TTL_MS = 60_000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): T {
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, value });
  return value;
}

async function fetchJsonWithRetry<T>(
  url: string,
  headers: Record<string, string> = {},
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          ...headers,
        },
      });
      if (res.status === 429 && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1400 * (attempt + 1)));
        continue;
      }
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error('Token or pool not indexed on GeckoTerminal yet.');
        }
        if (res.status === 429) {
          throw new Error(
            'Rate limit reached on public Coingecko/GeckoTerminal API. Wait a few seconds and retry, or add your Coingecko API key in Settings.',
          );
        }
        lastError = new Error(`API request failed (HTTP ${res.status})`);
        continue;
      }
      return (await res.json()) as T;
    } catch (err) {
      // Browsers mask HTTP 429 responses without CORS headers as TypeError ("Failed to fetch")
      if (err instanceof TypeError && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
        lastError = new Error(
          'GeckoTerminal public rate limit reached. Wait a few seconds and click Inspect Safety again, or add your Coingecko API key in Settings.',
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error('Failed to fetch Coingecko data');
}

function toNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

interface RawPoolResource {
  id: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string | null;
    reserve_in_usd?: string | null;
    fdv_usd?: string | null;
    market_cap_usd?: string | null;
    pool_created_at?: string | null;
    price_change_percentage?: {
      h1?: string | null;
      h24?: string | null;
    };
    volume_usd?: {
      h24?: string | null;
    };
    transactions?: {
      h24?: {
        buys?: number;
        sells?: number;
        buyers?: number | null;
        sellers?: number | null;
      };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

function parsePoolResource(raw: RawPoolResource): GeckoPool {
  const attrs = raw.attributes ?? {};
  const name = attrs.name ?? 'Unknown Pool';
  const [baseSymRaw = 'TOKEN', quoteSymRaw = 'SOL'] = name
    .split('/')
    .map((s) => s.trim());
  const baseId = raw.relationships?.base_token?.data?.id ?? '';
  const quoteId = raw.relationships?.quote_token?.data?.id ?? '';

  return {
    address: attrs.address ?? raw.id.replace(/^solana_/, ''),
    name,
    dex: raw.relationships?.dex?.data?.id ?? 'solana-dex',
    baseTokenAddress: baseId.replace(/^solana_/, ''),
    quoteTokenAddress: quoteId.replace(/^solana_/, ''),
    baseSymbol: baseSymRaw,
    quoteSymbol: quoteSymRaw,
    priceUsd: toNum(attrs.base_token_price_usd),
    liquidityUsd: toNum(attrs.reserve_in_usd) ?? 0,
    volume24hUsd: toNum(attrs.volume_usd?.h24) ?? 0,
    fdvUsd: toNum(attrs.fdv_usd),
    marketCapUsd: toNum(attrs.market_cap_usd),
    poolCreatedAt: attrs.pool_created_at ?? null,
    priceChange24h: toNum(attrs.price_change_percentage?.h24),
    priceChange1h: toNum(attrs.price_change_percentage?.h1),
    buys24h: attrs.transactions?.h24?.buys ?? 0,
    sells24h: attrs.transactions?.h24?.sells ?? 0,
    buyers24h: attrs.transactions?.h24?.buyers ?? null,
    sellers24h: attrs.transactions?.h24?.sellers ?? null,
  };
}

export async function fetchTokenOnchain(mint: string): Promise<GeckoTokenData> {
  const cleanMint = mint.trim();
  const cacheKey = `token:${cleanMint}`;
  const cached = getCached<GeckoTokenData>(cacheKey);
  if (cached) return cached;

  interface RawTokenResponse {
    data: {
      attributes: {
        address: string;
        name: string;
        symbol: string;
        decimals: number;
        price_usd: string | null;
        fdv_usd: string | null;
        market_cap_usd: string | null;
        total_reserve_in_usd: string | null;
        volume_usd?: { h24?: string | null };
        coingecko_coin_id: string | null;
      };
    };
    included?: Array<RawPoolResource & { type?: string }>;
  }

  const json = await fetchJsonWithRetry<RawTokenResponse>(
    `${GECKOTERMINAL_BASE}/tokens/${encodeURIComponent(cleanMint)}?include=top_pools`,
  );

  const attrs = json.data.attributes;
  const topPools = (json.included ?? [])
    .filter((item) => item.type === 'pool')
    .map(parsePoolResource);

  return setCached(cacheKey, {
    address: attrs.address ?? cleanMint,
    name: attrs.name ?? 'Unknown Token',
    symbol: attrs.symbol ?? 'TOKEN',
    decimals: attrs.decimals ?? 6,
    priceUsd: toNum(attrs.price_usd),
    fdvUsd: toNum(attrs.fdv_usd),
    marketCapUsd: toNum(attrs.market_cap_usd),
    volume24hUsd: toNum(attrs.volume_usd?.h24) ?? 0,
    totalReserveUsd: toNum(attrs.total_reserve_in_usd) ?? 0,
    coingeckoCoinId: attrs.coingecko_coin_id ?? null,
    topPools,
  });
}

export async function fetchTokenInfo(
  mint: string,
): Promise<GeckoTokenInfo | null> {
  const cleanMint = mint.trim();
  const cacheKey = `token-info:${cleanMint}`;
  const cached = getCached<GeckoTokenInfo | null>(cacheKey);
  if (cached) return cached;

  interface RawTokenInfoResponse {
    data: {
      attributes: {
        address: string;
        name: string;
        symbol: string;
        image_url?: string | null;
        image?: { large?: string | null; small?: string | null };
        description?: string | null;
        coingecko_coin_id?: string | null;
        gt_score?: number | null;
        gt_score_details?: {
          pool?: number;
          transaction?: number;
          creation?: number;
          info?: number;
          holders?: number;
        } | null;
        websites?: string[] | null;
        twitter_handle?: string | null;
        telegram_handle?: string | null;
        discord_url?: string | null;
        holders?: {
          count?: number | null;
          distribution_percentage?: { top_10?: string | number | null };
        } | null;
      };
    };
  }

  try {
    const json = await fetchJsonWithRetry<RawTokenInfoResponse>(
      `${GECKOTERMINAL_BASE}/tokens/${encodeURIComponent(cleanMint)}/info`,
    );
    const attrs = json.data.attributes;
    return setCached(cacheKey, {
      address: attrs.address ?? cleanMint,
      name: attrs.name ?? 'Unknown',
      symbol: attrs.symbol ?? 'TOKEN',
      imageUrl: attrs.image?.large ?? attrs.image_url ?? null,
      description: attrs.description ?? null,
      coingeckoCoinId: attrs.coingecko_coin_id ?? null,
      gtScore: toNum(attrs.gt_score),
      gtScoreDetails: attrs.gt_score_details ?? null,
      websites: attrs.websites ?? [],
      twitterHandle: attrs.twitter_handle ?? null,
      telegramHandle: attrs.telegram_handle ?? null,
      discordUrl: attrs.discord_url ?? null,
      holdersCount: attrs.holders?.count ?? null,
      top10HolderPercent: toNum(attrs.holders?.distribution_percentage?.top_10),
    });
  } catch {
    return null;
  }
}

export async function fetchPoolOhlcv(
  poolAddress: string,
): Promise<OhlcvCandle[]> {
  const cleanPool = poolAddress.trim();
  const cacheKey = `ohlcv:${cleanPool}`;
  const cached = getCached<OhlcvCandle[]>(cacheKey);
  if (cached) return cached;

  interface RawOhlcvResponse {
    data?: {
      attributes?: {
        ohlcv_list?: Array<[number, number, number, number, number, number]>;
      };
    };
  }

  try {
    const json = await fetchJsonWithRetry<RawOhlcvResponse>(
      `${GECKOTERMINAL_BASE}/pools/${encodeURIComponent(cleanPool)}/ohlcv/hour?aggregate=1&limit=72`,
    );
    const rawList = json.data?.attributes?.ohlcv_list ?? [];
    const candles = rawList
      .map(([timestamp, open, high, low, close, volume]) => ({
        timestamp,
        open,
        high,
        low,
        close,
        volume,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    return setCached(cacheKey, candles);
  } catch {
    return [];
  }
}

export async function fetchTrendingSolanaPools(): Promise<GeckoPool[]> {
  const cacheKey = 'trending-pools';
  const cached = getCached<GeckoPool[]>(cacheKey);
  if (cached) return cached;

  const json = await fetchJsonWithRetry<{ data: RawPoolResource[] }>(
    `${GECKOTERMINAL_BASE}/trending_pools?page=1`,
  );
  return setCached(cacheKey, (json.data ?? []).map(parsePoolResource));
}

export async function fetchNewSolanaPools(): Promise<GeckoPool[]> {
  const cacheKey = 'new-pools';
  const cached = getCached<GeckoPool[]>(cacheKey);
  if (cached) return cached;

  const json = await fetchJsonWithRetry<{ data: RawPoolResource[] }>(
    `${GECKOTERMINAL_BASE}/new_pools?page=1`,
  );
  return setCached(cacheKey, (json.data ?? []).map(parsePoolResource));
}

export async function searchSolanaPools(query: string): Promise<GeckoPool[]> {
  const clean = query.trim();
  if (!clean) return [];
  const cacheKey = `search:${clean.toLowerCase()}`;
  const cached = getCached<GeckoPool[]>(cacheKey);
  if (cached) return cached;

  const json = await fetchJsonWithRetry<{ data: RawPoolResource[] }>(
    `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(clean)}&network=solana&page=1`,
  );
  return setCached(cacheKey, (json.data ?? []).map(parsePoolResource));
}

export async function fetchCoingeckoCoin(
  coinId: string,
  apiKey?: string,
  tier: 'demo' | 'pro' = 'demo',
): Promise<CoingeckoCoinSummary | null> {
  const cleanId = coinId.trim();
  if (!cleanId) return null;
  const cacheKey = `cg-coin:${cleanId}:${tier}:${apiKey ? 'auth' : 'pub'}`;
  const cached = getCached<CoingeckoCoinSummary | null>(cacheKey);
  if (cached) return cached;

  const envKey =
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_COINGECKO_API_KEY) ||
    '';
  const envTier =
    ((typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_COINGECKO_API_TIER) as 'demo' | 'pro' | undefined) ||
    'demo';

  const activeKey = (apiKey ?? envKey).trim();
  const activeTier = apiKey ? tier : envTier;

  const baseUrl =
    activeKey && activeTier === 'pro'
      ? 'https://pro-api.coingecko.com/api/v3'
      : 'https://api.coingecko.com/api/v3';

  const headers: Record<string, string> = {};
  if (activeKey) {
    headers[
      activeTier === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'
    ] = activeKey;
  }

  interface RawCoinResponse {
    id: string;
    symbol: string;
    name: string;
    market_cap_rank?: number | null;
    categories?: string[];
    links?: { homepage?: string[] };
    market_data?: {
      ath?: { usd?: number | null };
      ath_change_percentage?: { usd?: number | null };
      price_change_percentage_7d?: number | null;
      price_change_percentage_30d?: number | null;
    };
  }

  try {
    const json = await fetchJsonWithRetry<RawCoinResponse>(
      `${baseUrl}/coins/${encodeURIComponent(cleanId)}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`,
      headers,
    );
    return setCached(cacheKey, {
      id: json.id,
      symbol: (json.symbol ?? '').toUpperCase(),
      name: json.name,
      marketCapRank: json.market_cap_rank ?? null,
      athUsd: json.market_data?.ath?.usd ?? null,
      athChangePct: json.market_data?.ath_change_percentage?.usd ?? null,
      priceChange7dPct: json.market_data?.price_change_percentage_7d ?? null,
      priceChange30dPct: json.market_data?.price_change_percentage_30d ?? null,
      categories: (json.categories ?? []).filter(Boolean).slice(0, 4),
      homepage: json.links?.homepage?.find(Boolean) ?? null,
      coingeckoUrl: `https://www.coingecko.com/en/coins/${encodeURIComponent(json.id)}`,
    });
  } catch {
    return null;
  }
}
