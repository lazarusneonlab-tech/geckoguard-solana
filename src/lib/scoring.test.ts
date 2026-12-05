import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSafetyReport, estimateSwapRisk } from './scoring.ts';
import type {
  CoingeckoCoinSummary,
  GeckoTokenData,
  GeckoTokenInfo,
  SolanaMintInfo,
} from './types.ts';

const NOW_MS = Date.UTC(2026, 11, 5, 0, 0, 0);

function makeMint(overrides: Partial<SolanaMintInfo> = {}): SolanaMintInfo {
  return {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    program: 'spl-token',
    mintAuthority: null,
    freezeAuthority: null,
    supply: '6861485399616781',
    decimals: 6,
    isInitialized: true,
    slot: 477593743,
    extensions: [],
    dangerousExtensions: [],
    rpcUrl: 'https://solana-rpc.publicnode.com',
    ...overrides,
  };
}

function makeTokenData(
  overrides: Partial<GeckoTokenData> = {},
): GeckoTokenData {
  return {
    address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    name: 'Jupiter',
    symbol: 'JUP',
    decimals: 6,
    priceUsd: 0.85,
    fdvUsd: 8_500_000_000,
    marketCapUsd: 1_200_000_000,
    volume24hUsd: 24_000_000,
    totalReserveUsd: 12_000_000,
    coingeckoCoinId: 'jupiter-exchange-solana',
    topPools: [
      {
        address: 'pool-jup-sol',
        name: 'JUP / SOL',
        dex: 'orca',
        baseTokenAddress: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
        quoteTokenAddress: 'So11111111111111111111111111111111111111112',
        baseSymbol: 'JUP',
        quoteSymbol: 'SOL',
        priceUsd: 0.85,
        liquidityUsd: 10_000_000,
        volume24hUsd: 18_000_000,
        fdvUsd: 8_500_000_000,
        marketCapUsd: 1_200_000_000,
        poolCreatedAt: new Date(NOW_MS - 120 * 86_400_000).toISOString(),
        priceChange24h: 4.2,
        priceChange1h: 0.4,
        buys24h: 4200,
        sells24h: 3900,
        buyers24h: 1400,
        sellers24h: 1300,
      },
    ],
    ...overrides,
  };
}

const SAFE_INFO: GeckoTokenInfo = {
  address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  name: 'Jupiter',
  symbol: 'JUP',
  imageUrl: 'https://coin-images.coingecko.com/coins/images/34188/large/jup.png',
  description: 'Solana DEX aggregator',
  coingeckoCoinId: 'jupiter-exchange-solana',
  gtScore: 95,
  gtScoreDetails: { pool: 100, transaction: 95, creation: 100, info: 100 },
  websites: ['https://jup.ag'],
  twitterHandle: 'JupiterExchange',
  telegramHandle: null,
  discordUrl: null,
  holdersCount: 500000,
  top10HolderPercent: 25,
};

const SAFE_CG: CoingeckoCoinSummary = {
  id: 'jupiter-exchange-solana',
  symbol: 'JUP',
  name: 'Jupiter',
  marketCapRank: 55,
  athUsd: 2.0,
  athChangePct: -57.5,
  priceChange7dPct: 8.4,
  priceChange30dPct: 14.1,
  categories: ['Solana Ecosystem'],
  homepage: 'https://jup.ag',
  coingeckoUrl: 'https://www.coingecko.com/en/coins/jupiter-exchange-solana',
};

describe('GeckoGuard Safety Scoring Engine', () => {
  it('scores a blue-chip Solana token as SAFE with score >= 80', () => {
    const report = buildSafetyReport({
      mintInfo: makeMint(),
      tokenData: makeTokenData(),
      tokenInfo: SAFE_INFO,
      coinSummary: SAFE_CG,
      nowMs: NOW_MS,
    });

    assert.equal(report.verdict, 'SAFE');
    assert.ok(report.score >= 80, `Expected score >= 80, got ${report.score}`);
    assert.equal(report.criticalFlags.length, 0);
    assert.equal(report.checks.length, 6);
  });

  it('scores a rug-risk token with freeze authority and $1.5k liquidity as HIGH_RISK < 40', () => {
    const report = buildSafetyReport({
      mintInfo: makeMint({
        mintAuthority: 'BadMint111111111111111111111111111111111111',
        freezeAuthority: 'BadFreeze1111111111111111111111111111111111',
      }),
      tokenData: makeTokenData({
        symbol: 'SCAM',
        coingeckoCoinId: null,
        totalReserveUsd: 1_500,
        topPools: [
          {
            address: 'pool-scam',
            name: 'SCAM / SOL',
            dex: 'raydium',
            baseTokenAddress: 'ScamMint',
            quoteTokenAddress: 'So11111111111111111111111111111111111111112',
            baseSymbol: 'SCAM',
            quoteSymbol: 'SOL',
            priceUsd: 0.0001,
            liquidityUsd: 1_500,
            volume24hUsd: 8_000,
            fdvUsd: 100_000,
            marketCapUsd: null,
            poolCreatedAt: new Date(NOW_MS - 2 * 3_600_000).toISOString(),
            priceChange24h: -82,
            priceChange1h: -40,
            buys24h: 10,
            sells24h: 90,
            buyers24h: 5,
            sellers24h: 45,
          },
        ],
      }),
      tokenInfo: null,
      coinSummary: null,
      nowMs: NOW_MS,
    });

    assert.equal(report.verdict, 'HIGH_RISK');
    assert.ok(report.score < 40, `Expected score < 40, got ${report.score}`);
    assert.ok(report.criticalFlags.length >= 2);
  });

  it('scores a mid-tier young token with revoked authorities as CAUTION', () => {
    const report = buildSafetyReport({
      mintInfo: makeMint(),
      tokenData: makeTokenData({
        symbol: 'MID',
        coingeckoCoinId: null,
        totalReserveUsd: 25_000,
        topPools: [
          {
            address: 'pool-mid',
            name: 'MID / SOL',
            dex: 'raydium',
            baseTokenAddress: 'MidMint',
            quoteTokenAddress: 'So11111111111111111111111111111111111111112',
            baseSymbol: 'MID',
            quoteSymbol: 'SOL',
            priceUsd: 0.01,
            liquidityUsd: 25_000,
            volume24hUsd: 40_000,
            fdvUsd: 500_000,
            marketCapUsd: 500_000,
            poolCreatedAt: new Date(NOW_MS - 3 * 86_400_000).toISOString(),
            priceChange24h: 12,
            priceChange1h: 1,
            buys24h: 120,
            sells24h: 100,
            buyers24h: 60,
            sellers24h: 55,
          },
        ],
      }),
      tokenInfo: {
        ...SAFE_INFO,
        coingeckoCoinId: null,
        gtScore: 62,
      },
      coinSummary: null,
      nowMs: NOW_MS,
    });

    assert.equal(report.verdict, 'CAUTION');
    assert.ok(report.score >= 45 && report.score < 75);
  });

  it('caps Token-2022 with permanentDelegate to HIGH_RISK even with deep liquidity', () => {
    const report = buildSafetyReport({
      mintInfo: makeMint({
        program: 'spl-token-2022',
        extensions: ['permanentDelegate'],
        dangerousExtensions: ['permanentDelegate'],
      }),
      tokenData: makeTokenData(),
      tokenInfo: SAFE_INFO,
      coinSummary: SAFE_CG,
      nowMs: NOW_MS,
    });

    assert.equal(report.verdict, 'HIGH_RISK');
    assert.ok(report.score <= 39);
    assert.ok(
      report.criticalFlags.some((flag) => flag.includes('Permanent Delegate')),
    );
  });

  it('estimates low swap impact on $10M pool and extreme risk on $1k pool', () => {
    const safeSwap = estimateSwapRisk(50, 10_000_000);
    assert.equal(safeSwap.riskLevel, 'low');
    assert.ok(safeSwap.estimatedPriceImpactPct < 0.01);

    const dangerousSwap = estimateSwapRisk(50, 1_000);
    assert.equal(dangerousSwap.riskLevel, 'extreme');
    assert.ok(dangerousSwap.estimatedPriceImpactPct > 8);
  });
});
