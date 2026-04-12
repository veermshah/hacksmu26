import "server-only";

const PINATA_BASE = "https://api.pinata.cloud/pinning";
const PINATA_GATEWAY = "https://gateway.pinata.cloud/ipfs";

function getPinataAuthHeaders(): Record<string, string> {
    const jwt = process.env.PINATA_JWT;
    if (jwt) {
        return { Authorization: `Bearer ${jwt}` };
    }

    const apiKey = process.env.PINATA_API_KEY;
    const apiSecret = process.env.PINATA_API_SECRET;
    if (!apiKey || !apiSecret) {
        throw new Error(
            "Pinata credentials are missing. Set PINATA_JWT or PINATA_API_KEY + PINATA_API_SECRET.",
        );
    }

    return {
        pinata_api_key: apiKey,
        pinata_secret_api_key: apiSecret,
    };
}

export async function pinJsonToIpfs(
    payload: Record<string, unknown>,
    name: string,
): Promise<{ ipfsHash: string; gatewayUrl: string }> {
    const response = await fetch(`${PINATA_BASE}/pinJSONToIPFS`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...getPinataAuthHeaders(),
        },
        body: JSON.stringify({
            pinataOptions: {
                cidVersion: 1,
            },
            pinataMetadata: {
                name,
            },
            pinataContent: payload,
        }),
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Pinata JSON upload failed: ${text}`);
    }

    const data = (await response.json()) as { IpfsHash?: string };
    if (!data.IpfsHash) {
        throw new Error("Pinata JSON upload did not return IpfsHash.");
    }

    return {
        ipfsHash: data.IpfsHash,
        gatewayUrl: `${PINATA_GATEWAY}/${data.IpfsHash}`,
    };
}

export async function pinImageDataUrlToIpfs(
    imageDataUrl: string,
    fileName: string,
): Promise<{ ipfsHash: string; gatewayUrl: string }> {
    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
        throw new Error("Invalid image data format.");
    }

    const mimeType = match[1];
    const base64Data = match[2];
    const bytes = Buffer.from(base64Data, "base64");

    const form = new FormData();
    form.append(
        "file",
        new Blob([bytes], { type: mimeType }),
        fileName,
    );

    form.append(
        "pinataOptions",
        JSON.stringify({
            cidVersion: 1,
        }),
    );

    form.append(
        "pinataMetadata",
        JSON.stringify({
            name: fileName,
        }),
    );

    const response = await fetch(`${PINATA_BASE}/pinFileToIPFS`, {
        method: "POST",
        headers: {
            ...getPinataAuthHeaders(),
        },
        body: form,
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Pinata file upload failed: ${text}`);
    }

    const data = (await response.json()) as { IpfsHash?: string };
    if (!data.IpfsHash) {
        throw new Error("Pinata file upload did not return IpfsHash.");
    }

    return {
        ipfsHash: data.IpfsHash,
        gatewayUrl: `${PINATA_GATEWAY}/${data.IpfsHash}`,
    };
}
