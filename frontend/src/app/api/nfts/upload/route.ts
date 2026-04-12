import { NextResponse } from "next/server";
import { pinImageDataUrlToIpfs, pinJsonToIpfs } from "@/lib/server/pinata";

function clampText(value: string | undefined, max: number): string {
    return (value ?? "").trim().slice(0, max);
}

function isSupportedImageDataUrl(value: string): boolean {
    return /^data:image\/(png|jpeg|jpg);base64,/i.test(value);
}

export async function POST(request: Request) {
    try {
        const body = (await request.json()) as {
            title?: string;
            caption?: string;
            subjectName?: string;
            imageDataUrl?: string;
        };

        const title = clampText(body.title, 64);
        const caption = clampText(body.caption, 240);
        const subjectName = clampText(body.subjectName, 64);
        const imageDataUrl = body.imageDataUrl ?? "";

        if (!title || !subjectName || !imageDataUrl) {
            return NextResponse.json(
                { error: "Missing title, subjectName, or imageDataUrl." },
                { status: 400 },
            );
        }

        if (!isSupportedImageDataUrl(imageDataUrl)) {
            return NextResponse.json(
                { error: "Only jpg, jpeg, and png images are supported." },
                { status: 400 },
            );
        }

        const fileExt = imageDataUrl.startsWith("data:image/png")
            ? "png"
            : "jpg";
        const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30);
        const baseName = `hackodds-${safeTitle || "nft"}-${Date.now()}`;

        const imagePin = await pinImageDataUrlToIpfs(
            imageDataUrl,
            `${baseName}.${fileExt}`,
        );

        const metadata = {
            name: title,
            symbol: "FUNNY",
            description: caption
                ? `${caption} | Subject: ${subjectName}`
                : `Subject: ${subjectName}`,
            image: imagePin.gatewayUrl,
            external_url: "https://explorer.solana.com",
            attributes: [
                { trait_type: "subject", value: subjectName },
                { trait_type: "app", value: "HackOdds" },
            ],
            properties: {
                category: "image",
                files: [{ uri: imagePin.gatewayUrl, type: "image/*" }],
            },
        };

        const metadataPin = await pinJsonToIpfs(metadata, `${baseName}.json`);

        return NextResponse.json({
            metadataUri: metadataPin.gatewayUrl,
            imageUrl: imagePin.gatewayUrl,
            metadataIpfsHash: metadataPin.ipfsHash,
            imageIpfsHash: imagePin.ipfsHash,
        });
    } catch (error) {
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Failed to upload NFT metadata.",
            },
            { status: 500 },
        );
    }
}
