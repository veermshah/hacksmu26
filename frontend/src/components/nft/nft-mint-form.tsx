"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletConnectButton } from "@/components/wallet/wallet-connect-button";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ExplorerLink } from "@/components/ui/explorer-link";
import {
  FUNNY_PHOTO_PRESETS,
  cacheMintedNft,
  emitMintedNftEvent,
  mintFunnyNftOnDevnet,
  type MintedNft,
} from "../../../lib/solana/nft";

const ALLOWED_FILE_TYPES = ["image/jpeg", "image/jpg", "image/png"];

export function NftMintForm() {
  const wallet = useWallet();
  const walletAddress = wallet.publicKey?.toBase58();

  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState(FUNNY_PHOTO_PRESETS[0]?.id ?? "");
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [minting, setMinting] = useState(false);
  const [mintError, setMintError] = useState<string | null>(null);
  const [minted, setMinted] = useState<MintedNft | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedPreset = useMemo(
    () => FUNNY_PHOTO_PRESETS.find((item) => item.id === selectedPresetId) ?? null,
    [selectedPresetId],
  );

  const activeImageDataUrl = uploadedImageDataUrl ?? selectedPreset?.imageDataUrl ?? "";

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startCamera = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera is not supported in this browser.");
        return;
      }

      setCameraError(null);
      stopCamera();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
        },
      });

      streamRef.current = stream;
      setCameraEnabled(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (error) {
      setCameraError(
        error instanceof Error
          ? error.message
          : "Could not access camera.",
      );
      setCameraEnabled(false);
    }
  };

  const captureFromCamera = () => {
    if (!videoRef.current) {
      setCameraError("Camera preview is not ready.");
      return;
    }

    const video = videoRef.current;
    const width = video.videoWidth;
    const height = video.videoHeight;

    if (!width || !height) {
      setCameraError("Camera frame is not ready yet. Try again.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");

    if (!context) {
      setCameraError("Could not capture image from camera.");
      return;
    }

    context.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);

    setUploadedImageDataUrl(dataUrl);
    setUploadError(null);
    setSelectedPresetId("");
    stopCamera();
    setCameraEnabled(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const onUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      setUploadError("Only jpg, jpeg, and png are supported.");
      return;
    }

    setUploadError(null);
    setCameraError(null);

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("Failed to read uploaded file."));
      reader.readAsDataURL(file);
    });

    setUploadedImageDataUrl(dataUrl);
    stopCamera();
    setCameraEnabled(false);
  };

  const onMint = async () => {
    if (!wallet.connected || !wallet.publicKey) {
      setMintError("Connect a wallet first.");
      return;
    }

    if (!title.trim() || !subjectName.trim() || !activeImageDataUrl) {
      setMintError("Title, recipient/subject, and a photo are required.");
      return;
    }

    try {
      setMinting(true);
      setMintError(null);
      setMinted(null);

      const result = await mintFunnyNftOnDevnet({
        wallet,
        title: title.trim(),
        caption: caption.trim() || undefined,
        subjectName: subjectName.trim(),
        imageDataUrl: activeImageDataUrl,
        presetId: uploadedImageDataUrl ? undefined : selectedPresetId,
      });

      const owner = wallet.publicKey.toBase58();
      cacheMintedNft(owner, result);
      emitMintedNftEvent(owner);
      setMinted(result);
    } catch (error) {
      setMintError(error instanceof Error ? error.message : "Mint failed.");
    } finally {
      setMinting(false);
    }
  };

  return (
    <Card>
      <CardTitle>Mint NFT</CardTitle>
      <div className="mt-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-400">Use your connected wallet on devnet.</p>
          <WalletConnectButton />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {FUNNY_PHOTO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSelectedPresetId(preset.id);
                setUploadedImageDataUrl(null);
              }}
              className={`overflow-hidden rounded-xl border p-2 text-left transition ${
                selectedPresetId === preset.id && !uploadedImageDataUrl
                  ? "border-cyan-500 bg-cyan-950/30"
                  : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
              }`}
            >
              <img
                src={preset.imageDataUrl}
                alt={preset.label}
                className="h-24 w-full rounded-lg object-cover"
              />
              <p className="mt-2 text-xs text-slate-300">{preset.label}</p>
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <label className="text-xs text-slate-400" htmlFor="photo-upload">
            Upload Photo (jpg, jpeg, png)
          </label>
          <Input
            id="photo-upload"
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/jpg,image/png"
            onChange={onUpload}
          />
          {uploadError ? <p className="text-sm text-rose-300">{uploadError}</p> : null}
        </div>

        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <p className="text-xs text-slate-400">Or take a photo with camera</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={startCamera}>
              Open Camera
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={captureFromCamera}
              disabled={!cameraEnabled}
            >
              Capture Photo
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                stopCamera();
                setCameraEnabled(false);
              }}
              disabled={!cameraEnabled}
            >
              Close Camera
            </Button>
          </div>
          {cameraEnabled ? (
            <video
              ref={videoRef}
              className="mt-2 h-56 w-full rounded-xl border border-slate-800 object-cover"
              muted
              playsInline
              autoPlay
            />
          ) : null}
          {cameraError ? (
            <p className="text-sm text-rose-300">{cameraError}</p>
          ) : null}
        </div>

        {activeImageDataUrl ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <p className="mb-2 text-xs text-slate-400">Preview</p>
            <img src={activeImageDataUrl} alt="NFT preview" className="h-52 w-full rounded-xl object-cover" />
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs text-slate-400" htmlFor="nft-title">
              Title
            </label>
            <Input
              id="nft-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Example: Meme of the Day"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-slate-400" htmlFor="nft-subject">
              Recipient / Subject Name
            </label>
            <Input
              id="nft-subject"
              value={subjectName}
              onChange={(event) => setSubjectName(event.target.value)}
              placeholder="Example: Veer"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs text-slate-400" htmlFor="nft-caption">
            Caption / Description (optional)
          </label>
          <Input
            id="nft-caption"
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Funny context for this NFT"
          />
        </div>

        <Button
          type="button"
          onClick={onMint}
          disabled={minting || !wallet.connected || !walletAddress}
          className="w-full"
        >
          {minting ? "Minting..." : "Mint NFT on Devnet"}
        </Button>

        {mintError ? <p className="text-sm text-rose-300">{mintError}</p> : null}

        {minted ? (
          <div className="space-y-2 rounded-xl border border-emerald-700/50 bg-emerald-900/20 p-3">
            <p className="text-sm font-semibold text-emerald-300">Minted successfully</p>
            <p className="break-all text-xs text-slate-300">Mint: {minted.mintAddress}</p>
            <p className="break-all text-xs text-slate-300">Tx: {minted.txSignature}</p>
            <div className="flex flex-wrap gap-2">
              <ExplorerLink type="mint" value={minted.mintAddress} label="View Mint" />
              <ExplorerLink type="tx" value={minted.txSignature} label="View Transaction" />
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
