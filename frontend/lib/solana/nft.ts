import { createV1, mplCore } from "@metaplex-foundation/mpl-core";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  generateSigner,
  publicKey,
  type PublicKey as UmiPublicKey,
} from "@metaplex-foundation/umi";
import { walletAdapterIdentity } from "@metaplex-foundation/umi-signer-wallet-adapters";
import bs58 from "bs58";
import { getSolanaRpcUrl } from "./connection";

const NFT_EVENT_NAME = "hackodds:nft-minted";
const NFT_CACHE_PREFIX = "hackodds:nfts:";
const FALLBACK_IMAGE_DATA_URL = makeSvgDataUri("#0ea5e9", "🖼️", "HackOdds NFT");
const MAX_CORE_NAME_LEN = 32;
const MAX_CORE_URI_LEN = 200;
const DEFAULT_METADATA_URI = "https://example.com/hackodds/nft/default.json";

export type FunnyPhotoPreset = {
  id: string;
  label: string;
  imageDataUrl: string;
};

export type MintedNft = {
  mintAddress: string;
  title: string;
  caption?: string;
  imageUrl: string;
  txSignature?: string;
};

export type MintFunnyNftInput = {
  wallet: unknown;
  title: string;
  caption?: string;
  subjectName: string;
  imageDataUrl: string;
  presetId?: string;
};

function clampText(value: string | undefined, max: number): string {
  return (value ?? "").trim().slice(0, max);
}

function buildCompactMetadataUri(input: {
  title: string;
  caption?: string;
  subjectName: string;
}): string {
  void input;

  const uri = DEFAULT_METADATA_URI;

  if (uri.length > MAX_CORE_URI_LEN) {
    throw new Error("Metadata URI is too long for minting. Please retry.");
  }

  return uri;
}

async function uploadMetadataViaPinata(input: {
  title: string;
  caption?: string;
  subjectName: string;
  imageDataUrl: string;
}): Promise<string> {
  const response = await fetch("/api/nfts/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    const fallbackMessage = "Failed to upload NFT metadata to IPFS.";
    try {
      const payload = (await response.json()) as { error?: string };
      throw new Error(payload.error ?? fallbackMessage);
    } catch {
      throw new Error(fallbackMessage);
    }
  }

  const payload = (await response.json()) as { metadataUri?: string };
  if (!payload.metadataUri) {
    throw new Error("Pinata response did not include metadata URI.");
  }

  return payload.metadataUri;
}

function makeSvgDataUri(bg: string, emoji: string, label: string): string {
  const svg = `<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1024\" height=\"1024\" viewBox=\"0 0 1024 1024\"><defs><linearGradient id=\"g\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop stop-color=\"${bg}\" offset=\"0\"/><stop stop-color=\"#0f172a\" offset=\"1\"/></linearGradient></defs><rect width=\"1024\" height=\"1024\" fill=\"url(#g)\" rx=\"80\"/><text x=\"512\" y=\"490\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-size=\"320\">${emoji}</text><text x=\"512\" y=\"820\" text-anchor=\"middle\" font-size=\"62\" fill=\"#e2e8f0\" font-family=\"ui-sans-serif,system-ui\">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const FUNNY_PHOTO_PRESETS: FunnyPhotoPreset[] = [
  {
    id: "laugh-cat",
    label: "Laugh Cat",
    imageDataUrl: makeSvgDataUri("#16a34a", "😹", "Laugh Cat"),
  },
  {
    id: "sus-duck",
    label: "Suspicious Duck",
    imageDataUrl: makeSvgDataUri("#0284c7", "🦆", "Suspicious Duck"),
  },
  {
    id: "oops-doge",
    label: "Oops Doge",
    imageDataUrl: makeSvgDataUri("#ea580c", "🐕", "Oops Doge"),
  },
];

function asWalletAdapter(wallet: unknown): {
  connected: boolean;
  publicKey?: { toBase58: () => string } | null;
} {
  return wallet as {
    connected: boolean;
    publicKey?: { toBase58: () => string } | null;
  };
}

function createNftUmi(wallet: unknown) {
  return createUmi(getSolanaRpcUrl()).use(mplCore()).use(walletAdapterIdentity(wallet as never));
}

export async function mintFunnyNftOnDevnet(input: MintFunnyNftInput): Promise<MintedNft> {
  const adapter = asWalletAdapter(input.wallet);
  if (!adapter.connected || !adapter.publicKey) {
    throw new Error("Connect a wallet to mint NFTs.");
  }

  const ownerAddress = adapter.publicKey.toBase58();
  const umi = createNftUmi(input.wallet);
  const asset = generateSigner(umi);

  let metadataUri = buildCompactMetadataUri({
    title: input.title,
    caption: input.caption,
    subjectName: input.subjectName,
  });

  try {
    metadataUri = await uploadMetadataViaPinata({
      title: input.title,
      caption: input.caption,
      subjectName: input.subjectName,
      imageDataUrl: input.imageDataUrl,
    });
  } catch {
    // Keep minting path available in dev if Pinata is not configured.
  }

  if (metadataUri.length > MAX_CORE_URI_LEN) {
    throw new Error("Metadata URI is too long for minting. Use a shorter gateway URI.");
  }

  const tx = await createV1(umi, {
    asset,
    name: clampText(input.title, MAX_CORE_NAME_LEN),
    uri: metadataUri,
    owner: publicKey(ownerAddress) as UmiPublicKey,
  }).sendAndConfirm(umi);

  const txSignature = bs58.encode(tx.signature);

  return {
    mintAddress: String(asset.publicKey),
    title: input.title,
    caption: input.caption?.trim() || undefined,
    imageUrl: input.imageDataUrl,
    txSignature,
  };
}

export async function fetchMintedNftsByOwnerFromRpc(
  ownerAddress: string,
): Promise<MintedNft[]> {
  try {
    const response = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "hackodds-nfts",
        method: "getAssetsByOwner",
        params: {
          ownerAddress,
          page: 1,
          limit: 50,
        },
      }),
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as {
      result?: {
        items?: Array<{
          id: string;
          content?: {
            json_uri?: string;
            metadata?: {
              name?: string;
              description?: string;
            };
            files?: Array<{ uri?: string }>;
          };
        }>;
      };
    };

    const items = payload.result?.items ?? [];
    return items
      .map((item) => ({
        mintAddress: item.id,
        title: item.content?.metadata?.name ?? "Untitled NFT",
        caption: item.content?.metadata?.description,
        imageUrl: item.content?.files?.[0]?.uri ?? FALLBACK_IMAGE_DATA_URL,
      }));
  } catch {
    return [];
  }
}

export function getCachedMintedNfts(ownerAddress: string): MintedNft[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(`${NFT_CACHE_PREFIX}${ownerAddress}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MintedNft[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function cacheMintedNft(ownerAddress: string, nft: MintedNft): void {
  if (typeof window === "undefined") {
    return;
  }

  const existing = getCachedMintedNfts(ownerAddress);
  const deduped = [nft, ...existing.filter((item) => item.mintAddress !== nft.mintAddress)].slice(0, 100);
  window.localStorage.setItem(`${NFT_CACHE_PREFIX}${ownerAddress}`, JSON.stringify(deduped));
}

export function emitMintedNftEvent(ownerAddress: string): void {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent(NFT_EVENT_NAME, {
      detail: { ownerAddress },
    }),
  );
}

export function onMintedNft(
  callback: (ownerAddress: string) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handler = (event: Event) => {
    const custom = event as CustomEvent<{ ownerAddress?: string }>;
    callback(custom.detail?.ownerAddress ?? "");
  };

  window.addEventListener(NFT_EVENT_NAME, handler);
  return () => window.removeEventListener(NFT_EVENT_NAME, handler);
}

// TODO: For production NFTs, replace data-URI metadata/images with Arweave/IPFS-hosted metadata.
