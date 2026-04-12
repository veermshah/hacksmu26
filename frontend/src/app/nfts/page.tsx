import { MintedNftGallery } from "@/components/nft/minted-nft-gallery";
import { NftMintForm } from "@/components/nft/nft-mint-form";

export default function NftsPage() {
    return (
        <div className="space-y-6">
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <h1 className="text-2xl font-semibold tracking-tight">NFTs</h1>
                <p className="mt-2 text-sm text-slate-400">
                    Mint funny photo NFTs on Solana devnet using your connected wallet.
                </p>
            </section>

            <NftMintForm />
            <MintedNftGallery />
        </div>
    );
}
