import type {
  CoingeckoCoinSummary,
  GeckoPool,
  GeckoTokenData,
  GeckoTokenInfo,
  SafetyCheck,
  SafetyReport,
  SafetyVerdict,
  SolanaMintInfo,
  SwapImpactEstimate,
} from './types.ts';

export interface ScoringInput {
  mintInfo: SolanaMintInfo;
  tokenData: GeckoTokenData;
  tokenInfo: GeckoTokenInfo | null;
  coinSummary: CoingeckoCoinSummary | null;
  nowMs?: number;
}

function formatUsdCompact(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function getPoolAgeDays(
  createdAt: string | null,
  nowMs: number,
): number | null {
  if (!createdAt) return null;
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) return null;
  return Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60 * 24));
}

export function pickPrimaryPool(tokenData: GeckoTokenData): GeckoPool | null {
  if (!tokenData.topPools.length) return null;
  return [...tokenData.topPools].sort(
    (a, b) => b.liquidityUsd - a.liquidityUsd,
  )[0];
}

export function buildSafetyReport(input: ScoringInput): SafetyReport {
  const { mintInfo, tokenData, tokenInfo, coinSummary } = input;
  const nowMs = input.nowMs ?? Date.now();
  const primaryPool = pickPrimaryPool(tokenData);
  const totalLiquidityUsd = Math.max(
    tokenData.totalReserveUsd,
    primaryPool?.liquidityUsd ?? 0,
  );
  const criticalFlags: string[] = [];
  const checks: SafetyCheck[] = [];

  // 1. Mint Authority (20 pts)
  if (mintInfo.mintAuthority === null) {
    checks.push({
      id: 'mint_authority',
      title: 'Supply Lock (Mint Authority)',
      question: 'Can anyone print unlimited new tokens?',
      status: 'pass',
      headline: 'Minting is permanently disabled',
      explanation:
        'Verified directly on Solana Mainnet: the mint authority is revoked (null), so nobody can inflate the token supply.',
      beginnerTip:
        'If a creator keeps mint authority, they can print billions of extra tokens and dump them on buyers at any time.',
      pointsEarned: 20,
      pointsMax: 20,
    });
  } else {
    criticalFlags.push('Active Mint Authority (creator can print more tokens)');
    checks.push({
      id: 'mint_authority',
      title: 'Supply Lock (Mint Authority)',
      question: 'Can anyone print unlimited new tokens?',
      status: 'fail',
      headline: 'Creator can still mint new tokens',
      explanation: `On-chain mint authority is still active (${mintInfo.mintAuthority.slice(0, 6)}...${mintInfo.mintAuthority.slice(-4)}). Supply is not permanently capped.`,
      beginnerTip:
        'Unless this is a regulated stablecoin or bridge asset, active mint authority is a major red flag for sudden dilution.',
      pointsEarned: 0,
      pointsMax: 20,
    });
  }

  // 2. Freeze Authority & Token-2022 Extensions (20 pts)
  const hasPermanentDelegate =
    mintInfo.dangerousExtensions.includes('permanentDelegate');
  const hasOtherDangerousExt = mintInfo.dangerousExtensions.some(
    (ext) => ext !== 'permanentDelegate',
  );

  if (mintInfo.freezeAuthority !== null || hasPermanentDelegate) {
    if (mintInfo.freezeAuthority !== null) {
      criticalFlags.push('Active Freeze Authority (wallets can be frozen)');
    }
    if (hasPermanentDelegate) {
      criticalFlags.push('Token-2022 Permanent Delegate enabled');
    }
    checks.push({
      id: 'freeze_authority',
      title: 'Wallet Freeze & Token Rules',
      question: 'Can anyone lock your wallet or seize tokens?',
      status: 'fail',
      headline: hasPermanentDelegate
        ? 'Dangerous Token-2022 Permanent Delegate active'
        : 'Freeze authority is active',
      explanation: hasPermanentDelegate
        ? 'This Token-2022 mint enables Permanent Delegate, allowing an external address to transfer or burn tokens from holder wallets.'
        : 'The token creator still holds Freeze Authority and can block specific wallets from selling or transferring.',
      beginnerTip:
        'A "honeypot" often uses freeze authority so you can buy the token, but your wallet gets frozen when you try to sell.',
      pointsEarned: 0,
      pointsMax: 20,
    });
  } else if (hasOtherDangerousExt) {
    checks.push({
      id: 'freeze_authority',
      title: 'Wallet Freeze & Token Rules',
      question: 'Can anyone lock your wallet or seize tokens?',
      status: 'warn',
      headline: `Token-2022 custom rules (${mintInfo.dangerousExtensions.join(', ')})`,
      explanation: `Freeze authority is revoked, but this Token-2022 mint uses extra extensions: ${mintInfo.dangerousExtensions.join(', ')}.`,
      beginnerTip:
        'Token-2022 extensions like transfer fees take a cut of every swap automatically. Check the fee rate before trading.',
      pointsEarned: 10,
      pointsMax: 20,
    });
  } else {
    checks.push({
      id: 'freeze_authority',
      title: 'Wallet Freeze & Token Rules',
      question: 'Can anyone lock your wallet or seize tokens?',
      status: 'pass',
      headline: 'No freeze control or risky extensions',
      explanation: `Verified on Solana Mainnet (${mintInfo.program}): freeze authority is null and no risky Token-2022 control extensions were found.`,
      beginnerTip:
        'Once freeze authority is revoked, nobody can blacklist your wallet from moving or selling your tokens.',
      pointsEarned: 20,
      pointsMax: 20,
    });
  }

  // 3. Exit Liquidity (25 pts)
  let liqPts = 0;
  let liqStatus: SafetyCheck['status'] = 'fail';
  let liqHeadline = '';
  let liqExplanation = '';

  if (totalLiquidityUsd >= 250_000) {
    liqPts = 25;
    liqStatus = 'pass';
    liqHeadline = `Deep exit liquidity (${formatUsdCompact(totalLiquidityUsd)})`;
    liqExplanation =
      'There is substantial liquidity across Solana pools, making normal swaps easy with low slippage.';
  } else if (totalLiquidityUsd >= 50_000) {
    liqPts = 18;
    liqStatus = 'pass';
    liqHeadline = `Healthy pool liquidity (${formatUsdCompact(totalLiquidityUsd)})`;
    liqExplanation =
      'Liquidity is solid for small-to-medium trades, though large orders can still move the price.';
  } else if (totalLiquidityUsd >= 10_000) {
    liqPts = 10;
    liqStatus = 'warn';
    liqHeadline = `Thin liquidity (${formatUsdCompact(totalLiquidityUsd)})`;
    liqExplanation =
      'Pool depth is shallow. Swapping more than a few hundred dollars may cause noticeable price slippage.';
  } else {
    liqPts = totalLiquidityUsd >= 2_500 ? 4 : 0;
    liqStatus = 'fail';
    liqHeadline = `Very low liquidity (${formatUsdCompact(totalLiquidityUsd)})`;
    liqExplanation =
      'Critically thin liquidity. You may lose a large chunk to slippage or struggle to sell if liquidity is pulled.';
    if (totalLiquidityUsd < 5_000) {
      criticalFlags.push(`Pool liquidity below $5,000 (${formatUsdCompact(totalLiquidityUsd)})`);
    }
  }

  checks.push({
    id: 'liquidity',
    title: 'Exit Liquidity',
    question: 'Is there enough money in the pool to sell?',
    status: liqStatus,
    headline: liqHeadline,
    explanation: liqExplanation,
    beginnerTip:
      'Think of liquidity as cash in the register. If a token says "+500%" but only has $2,000 in the pool, almost nobody can cash out.',
    pointsEarned: liqPts,
    pointsMax: 25,
  });

  // 4. Buy vs. Sell Pressure (10 pts)
  const buys = primaryPool?.buys24h ?? 0;
  const sells = primaryPool?.sells24h ?? 0;
  const totalTxns = buys + sells;
  const sellRatio = totalTxns > 0 ? sells / totalTxns : 0;

  let pressurePts = 5;
  let pressureStatus: SafetyCheck['status'] = 'info';
  let pressureHeadline = 'Low recent trading activity';
  let pressureExplanation =
    'Fewer than 10 trades recorded in the top pool over the last 24 hours.';

  if (totalTxns >= 10) {
    const buyPct = Math.round((buys / totalTxns) * 100);
    const sellPct = 100 - buyPct;
    if (sellRatio > 0.78) {
      pressurePts = 2;
      pressureStatus = 'fail';
      pressureHeadline = `Heavy selling pressure (${sellPct}% sells)`;
      pressureExplanation = `Over the last 24h, ${sells.toLocaleString()} sells vs ${buys.toLocaleString()} buys in the main pool.`;
    } else if (sellRatio > 0.65) {
      pressurePts = 5;
      pressureStatus = 'warn';
      pressureHeadline = `More sellers than buyers (${sellPct}% sells)`;
      pressureExplanation = `${sells.toLocaleString()} sells vs ${buys.toLocaleString()} buys in the past 24h.`;
    } else {
      pressurePts = 10;
      pressureStatus = 'pass';
      pressureHeadline = `Balanced trading (${buyPct}% buys / ${sellPct}% sells)`;
      pressureExplanation = `${buys.toLocaleString()} buys and ${sells.toLocaleString()} sells in the past 24h.`;
    }
  }

  checks.push({
    id: 'buy_sell_pressure',
    title: 'Buy vs. Sell Activity',
    question: 'Are traders mostly buying or dumping?',
    status: pressureStatus,
    headline: pressureHeadline,
    explanation: pressureExplanation,
    beginnerTip:
      'Sudden waves of 80%+ sell orders often mean early insiders are exiting while newcomers buy the top.',
    pointsEarned: pressurePts,
    pointsMax: 10,
  });

  // 5. Pool Age & Track Record (15 pts)
  const ageDays = getPoolAgeDays(primaryPool?.poolCreatedAt ?? null, nowMs);
  let agePts = 5;
  let ageStatus: SafetyCheck['status'] = 'warn';
  let ageHeadline = 'Pool age unknown';
  let ageExplanation =
    'GeckoTerminal did not report a creation timestamp for the primary pool.';

  if (ageDays !== null) {
    if (ageDays >= 30) {
      agePts = 15;
      ageStatus = 'pass';
      ageHeadline = `Established pool (${Math.floor(ageDays)} days old)`;
      ageExplanation =
        'This pool has operated for more than 30 days, surviving the highest-risk launch window.';
    } else if (ageDays >= 7) {
      agePts = 11;
      ageStatus = 'pass';
      ageHeadline = `Active for ${Math.floor(ageDays)} days`;
      ageExplanation =
        'Past its first week, though still newer than blue-chip Solana pools.';
    } else if (ageDays >= 1) {
      agePts = 5;
      ageStatus = 'warn';
      ageHeadline = `Young pool (${ageDays.toFixed(1)} days old)`;
      ageExplanation =
        'Created less than 7 days ago. Newly launched pools carry higher volatility and rug risk.';
    } else {
      const ageHours = Math.max(0.1, ageDays * 24);
      agePts = 0;
      ageStatus = 'fail';
      ageHeadline = `Brand-new pool (${ageHours.toFixed(1)} hours old)`;
      ageExplanation =
        'Launched within the last 24 hours. Most short-lived scams happen in the first few hours.';
      criticalFlags.push(`Brand-new pool (${ageHours.toFixed(1)}h old)`);
    }
  }

  checks.push({
    id: 'pool_age',
    title: 'Pool Age & Track Record',
    question: 'Has this pool survived the first 7 days?',
    status: ageStatus,
    headline: ageHeadline,
    explanation: ageExplanation,
    beginnerTip:
      'Over 90% of malicious meme-token rug pulls happen within the first 24 hours of pool creation.',
    pointsEarned: agePts,
    pointsMax: 15,
  });

  // 6. Coingecko Verification & GT Score (10 pts)
  const cgId = tokenData.coingeckoCoinId ?? tokenInfo?.coingeckoCoinId ?? coinSummary?.id ?? null;
  const gtScore = tokenInfo?.gtScore ?? null;

  let cgPts = 0;
  let cgStatus: SafetyCheck['status'] = 'warn';
  let cgHeadline = 'Not listed on main Coingecko index';
  let cgExplanation =
    'This token is trading on-chain on Solana DEXs, but has not passed main Coingecko listing review yet.';

  if (cgId) {
    cgPts = 10;
    cgStatus = 'pass';
    cgHeadline = coinSummary?.marketCapRank
      ? `Verified on Coingecko (Rank #${coinSummary.marketCapRank})`
      : 'Verified on Coingecko';
    cgExplanation = `Listed on Coingecko (${cgId})${gtScore !== null ? ` with a GeckoTerminal GT Score of ${gtScore.toFixed(0)}/100.` : '.'}`;
  } else if (gtScore !== null && gtScore >= 60) {
    cgPts = 6;
    cgStatus = 'info';
    cgHeadline = `On-chain only (GT Score ${gtScore.toFixed(0)}/100)`;
    cgExplanation =
      'Indexed on GeckoTerminal with a solid GT Score, though not yet on the main Coingecko coin directory.';
  } else if (gtScore !== null) {
    cgPts = 2;
    cgStatus = 'warn';
    cgHeadline = `Low GeckoTerminal GT Score (${gtScore.toFixed(0)}/100)`;
    cgExplanation =
      'Not listed on main Coingecko and carries a low automated on-chain GT Score.';
  }

  checks.push({
    id: 'coingecko_verified',
    title: 'Coingecko Verification',
    question: 'Is this token recognized beyond a fresh DEX pool?',
    status: cgStatus,
    headline: cgHeadline,
    explanation: cgExplanation,
    beginnerTip:
      'Main Coingecko listings require manual review of project identity, real volume, and metadata — reducing fake-ticker clones.',
    pointsEarned: cgPts,
    pointsMax: 10,
  });

  // Compute raw score & apply critical risk caps
  let score = checks.reduce((acc, item) => acc + item.pointsEarned, 0);

  const hasSevereControlRisk =
    mintInfo.freezeAuthority !== null || hasPermanentDelegate;
  if (hasSevereControlRisk && score > 39) {
    score = 39;
  } else if (totalLiquidityUsd < 5_000 && score > 44) {
    score = 44;
  } else if (criticalFlags.length > 0 && score > 69) {
    score = 69;
  }

  let verdict: SafetyVerdict = 'HIGH_RISK';
  let verdictLabel = 'HIGH RISK — BE CAREFUL';
  if (score >= 75 && criticalFlags.length === 0) {
    verdict = 'SAFE';
    verdictLabel = 'SAFE TO EXPLORE';
  } else if (score >= 45) {
    verdict = 'CAUTION';
    verdictLabel = 'PROCEED WITH CAUTION';
  }

  const symbol = tokenData.symbol || 'This token';
  let summary = '';
  if (verdict === 'SAFE') {
    summary = `${symbol} passes core Solana on-chain safety checks with mint/freeze revoked and ${formatUsdCompact(totalLiquidityUsd)} in exit liquidity. Always double-check the mint address before confirming any swap.`;
  } else if (verdict === 'CAUTION') {
    summary = `${symbol} shows mixed safety signals (${score}/100). ${criticalFlags[0] ?? 'Liquidity or pool age warrants smaller test sizes and careful slippage checks.'}`;
  } else {
    summary = `${symbol} triggers high-risk warnings (${score}/100): ${criticalFlags.slice(0, 2).join('; ') || 'very weak liquidity and pool history'}. Beginners should avoid swapping large amounts here.`;
  }

  return {
    mint: mintInfo.mint,
    score,
    verdict,
    verdictLabel,
    summary,
    criticalFlags,
    checks,
    primaryPool,
    analyzedAt: new Date(nowMs).toISOString(),
  };
}

export function estimateSwapRisk(
  tradeUsd: number,
  poolLiquidityUsd: number,
): SwapImpactEstimate {
  const cleanTrade = Math.max(0, tradeUsd);
  if (poolLiquidityUsd <= 0) {
    return {
      tradeUsd: cleanTrade,
      poolLiquidityUsd: 0,
      poolSharePct: 100,
      estimatedPriceImpactPct: 99,
      riskLevel: 'extreme',
      headline: 'No measurable liquidity in top pool',
      advice:
        'Do not swap here until verifiable pool liquidity is confirmed.',
    };
  }

  // Constant-product AMM approximation: pool holds ~50% quote / 50% base
  const oneSideReserveUsd = poolLiquidityUsd / 2;
  const poolSharePct = (cleanTrade / poolLiquidityUsd) * 100;
  const estimatedPriceImpactPct = Math.min(
    99,
    (cleanTrade / (oneSideReserveUsd + cleanTrade)) * 100,
  );

  if (estimatedPriceImpactPct < 0.5) {
    return {
      tradeUsd: cleanTrade,
      poolLiquidityUsd,
      poolSharePct,
      estimatedPriceImpactPct,
      riskLevel: 'low',
      headline: 'Minimal slippage expected',
      advice: `A $${cleanTrade.toLocaleString()} swap is tiny compared to the ${formatUsdCompact(poolLiquidityUsd)} pool.`,
    };
  }
  if (estimatedPriceImpactPct < 2.5) {
    return {
      tradeUsd: cleanTrade,
      poolLiquidityUsd,
      poolSharePct,
      estimatedPriceImpactPct,
      riskLevel: 'moderate',
      headline: 'Noticeable price impact',
      advice:
        'Keep slippage tolerance tight (0.5%–1%) or split into smaller orders.',
    };
  }
  if (estimatedPriceImpactPct < 8) {
    return {
      tradeUsd: cleanTrade,
      poolLiquidityUsd,
      poolSharePct,
      estimatedPriceImpactPct,
      riskLevel: 'high',
      headline: 'High slippage warning',
      advice:
        'Your order is large relative to the pool. You could lose several percent just entering and exiting.',
    };
  }
  return {
    tradeUsd: cleanTrade,
    poolLiquidityUsd,
    poolSharePct,
    estimatedPriceImpactPct,
    riskLevel: 'extreme',
    headline: 'Extreme exit risk — pool too small',
    advice:
      'This trade size would move the pool violently. Either reduce the amount dramatically or skip this token.',
  };
}
