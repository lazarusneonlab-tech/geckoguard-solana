import type { SolanaMintInfo, TokenProgramType } from './types.ts';

export const DEFAULT_SOLANA_RPC_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SOLANA_RPC_URL) ||
  'https://solana-rpc.publicnode.com';

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const DANGEROUS_TOKEN_2022_EXTENSIONS = new Set([
  'permanentDelegate',
  'transferFeeConfig',
  'nonTransferable',
  'defaultAccountState',
]);

export function isValidSolanaAddress(input: string): boolean {
  return BASE58_REGEX.test(input.trim());
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

async function callSolanaRpc<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
): Promise<T> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`Solana RPC HTTP ${response.status} from ${rpcUrl}`);
  }

  const payload = (await response.json()) as {
    result?: T;
    error?: { code?: number; message?: string };
  };

  if (payload.error) {
    throw new Error(
      `Solana RPC error (${payload.error.code ?? 'unknown'}): ${payload.error.message ?? 'Unknown error'}`,
    );
  }

  if (payload.result === undefined) {
    throw new Error('Solana RPC returned empty result');
  }

  return payload.result;
}

interface ParsedAccountInfoResult {
  context: { slot: number };
  value: {
    owner: string;
    lamports: number;
    data:
      | {
          program: string;
          parsed?: {
            type?: string;
            info?: {
              decimals?: number;
              freezeAuthority?: string | null;
              mintAuthority?: string | null;
              isInitialized?: boolean;
              supply?: string;
              extensions?: Array<{ extension: string; state?: unknown }>;
            };
          };
        }
      | unknown;
  } | null;
}

export async function fetchSolanaMintInfo(
  mint: string,
  rpcUrl = DEFAULT_SOLANA_RPC_URL,
): Promise<SolanaMintInfo> {
  const cleanMint = mint.trim();
  if (!isValidSolanaAddress(cleanMint)) {
    throw new Error('Invalid Solana token mint address.');
  }

  const activeRpc = rpcUrl.trim() || DEFAULT_SOLANA_RPC_URL;
  const result = await callSolanaRpc<ParsedAccountInfoResult>(
    activeRpc,
    'getAccountInfo',
    [cleanMint, { encoding: 'jsonParsed' }],
  );

  if (!result.value) {
    throw new Error('Token mint account was not found on Solana Mainnet.');
  }

  const owner = result.value.owner;
  let program: TokenProgramType = 'unknown';
  if (owner === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') {
    program = 'spl-token';
  } else if (owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') {
    program = 'spl-token-2022';
  }

  const data = result.value.data as {
    program?: string;
    parsed?: {
      type?: string;
      info?: {
        decimals?: number;
        freezeAuthority?: string | null;
        mintAuthority?: string | null;
        isInitialized?: boolean;
        supply?: string;
        extensions?: Array<{ extension: string; state?: unknown }>;
      };
    };
  };

  if (data?.parsed?.type !== 'mint' || !data.parsed.info) {
    throw new Error(
      'This Solana address exists, but it is not an SPL token mint account.',
    );
  }

  const info = data.parsed.info;
  const extensions = (info.extensions ?? []).map((ext) => ext.extension);
  const dangerousExtensions = extensions.filter((ext) =>
    DANGEROUS_TOKEN_2022_EXTENSIONS.has(ext),
  );

  return {
    mint: cleanMint,
    program,
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    supply: info.supply ?? '0',
    decimals: info.decimals ?? 0,
    isInitialized: Boolean(info.isInitialized),
    slot: result.context.slot,
    extensions,
    dangerousExtensions,
    rpcUrl: activeRpc,
  };
}

export async function fetchSolBalance(
  publicKey: string,
  rpcUrl = DEFAULT_SOLANA_RPC_URL,
): Promise<number> {
  const cleanKey = publicKey.trim();
  if (!isValidSolanaAddress(cleanKey)) {
    throw new Error('Invalid Solana wallet address.');
  }
  const activeRpc = rpcUrl.trim() || DEFAULT_SOLANA_RPC_URL;
  const result = await callSolanaRpc<{ value: number }>(activeRpc, 'getBalance', [
    cleanKey,
  ]);
  return (result.value ?? 0) / 1_000_000_000;
}

interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
  disconnect?: () => Promise<void>;
}

declare global {
  interface Window {
    phantom?: { solana?: InjectedSolanaProvider };
    solana?: InjectedSolanaProvider;
    solflare?: InjectedSolanaProvider;
  }
}

export function detectInjectedWallet(): {
  provider: InjectedSolanaProvider;
  name: string;
} | null {
  if (typeof window === 'undefined') return null;
  if (window.phantom?.solana) {
    return { provider: window.phantom.solana, name: 'Phantom' };
  }
  if (window.solflare) {
    return { provider: window.solflare, name: 'Solflare' };
  }
  if (window.solana) {
    const name = window.solana.isPhantom
      ? 'Phantom'
      : window.solana.isSolflare
        ? 'Solflare'
        : 'Solana Wallet';
    return { provider: window.solana, name };
  }
  return null;
}

export async function connectInjectedWallet(): Promise<{
  providerName: string;
  publicKey: string;
}> {
  const detected = detectInjectedWallet();
  if (!detected) {
    throw new Error(
      'No browser wallet found. Install Phantom or Solflare, or paste any Solana wallet address in read-only mode.',
    );
  }
  const resp = await detected.provider.connect();
  const publicKey = resp.publicKey?.toString?.();
  if (!publicKey) {
    throw new Error('Wallet connected but did not return a public key.');
  }
  return { providerName: detected.name, publicKey };
}

export async function disconnectInjectedWallet(): Promise<void> {
  const detected = detectInjectedWallet();
  if (detected?.provider.disconnect) {
    await detected.provider.disconnect();
  }
}
