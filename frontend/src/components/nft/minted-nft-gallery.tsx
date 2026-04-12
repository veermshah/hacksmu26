"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ExplorerLink } from "@/components/ui/explorer-link";
import {
  fetchMintedNftsByOwnerFromRpc,
  getCachedMintedNfts,
  onMintedNft,
  type MintedNft,
} from "../../../lib/solana/nft";

function mergeNfts(chainNfts: MintedNft[], cachedNfts: MintedNft[]): MintedNft[] {
  const map = new Map<string, MintedNft>();
  for (const nft of [...cachedNfts, ...chainNfts]) {
    if (!map.has(nft.mintAddress)) {
      map.set(nft.mintAddress, nft);
    }
  }
  return Array.from(map.values());
}

export function MintedNftGallery() {
  const wallet = useWallet();
  const walletAddress = wallet.publicKey?.toBase58();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nfts, setNfts] = useState<MintedNft[]>([]);

  const refresh = useCallback(async () => {
    if (!walletAddress) {
      setNfts([]);
      setError(null);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const [chainNfts, cachedNfts] = await Promise.all([
        fetchMintedNftsByOwnerFromRpc(walletAddress),
        Promise.resolve(getCachedMintedNfts(walletAddress)),
      ]);

      setNfts(mergeNfts(chainNfts, cachedNfts));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load NFTs.");
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    refresh().catch(() => {
      // Error is surfaced in state.
    });
  }, [refresh]);

  useEffect(() => {
    const unsubscribe = onMintedNft((ownerAddress) => {
      if (!walletAddress || ownerAddress !== walletAddress) {
        return;
      }
      refresh().catch(() => {
        // Error is surfaced in state.
      });
    });

    return unsubscribe;
  }, [refresh, walletAddress]);

  const subtitle = useMemo(() => {
    if (!walletAddress) {
      return "Connect a wallet to view your minted NFTs.";
    }
    if (loading) {
      return "Loading your NFTs...";
    }
    return `Showing NFTs for ${walletAddress}`;
  }, [walletAddress, loading]);

  return (
    <Card>
      <CardTitle>My Minted NFTs</CardTitle>
      <p className="mt-2 text-sm text-slate-400">{subtitle}</p>

      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}

      {!walletAddress ? (
        <div className="mt-4">
          <EmptyState
            title="Wallet not connected"
            description="Connect your Solana wallet to see minted NFTs."
          />
        </div>
      ) : null}

      {walletAddress && !loading && nfts.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No minted NFTs yet"
            description="Mint your first funny photo NFT above."
          />
        </div>
      ) : null}

      {walletAddress && nfts.length > 0 ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {nfts.map((nft) => (
            <article
              key={nft.mintAddress}
              className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70"
            >
              <img
                src={nft.imageUrl}
                alt={nft.title}
                className="h-40 w-full object-cover"
              />
              <div className="space-y-2 p-3">
                <p className="line-clamp-1 text-sm font-semibold">{nft.title}</p>
                {nft.caption ? (
                  <p className="line-clamp-2 text-xs text-slate-400">{nft.caption}</p>
                ) : null}
                <p className="break-all text-xs text-slate-500">{nft.mintAddress}</p>
                <ExplorerLink type="mint" value={nft.mintAddress} label="Open in Explorer" />
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
