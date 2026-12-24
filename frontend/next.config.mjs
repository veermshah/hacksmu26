/** @type {import('next').NextConfig} */
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(projectRoot, "..");

const outputRoot = process.env.NODE_ENV === "production" ? monorepoRoot : projectRoot;

// Optional peer dependencies of @privy-io/react-auth that HackOdds never loads (Privy's fiat
// on-ramp and Farcaster mini apps). Mapping them to an empty module keeps them out of the bundle.
const emptyModule = "./src/lib/stubs/empty-module.js";
const unusedOptionalPeers = ["@stripe/stripe-js", "@farcaster/mini-app-solana"];

const nextConfig = {
  // Ensure Vercel output tracing includes hoisted workspace deps at the repo root.
  outputFileTracingRoot: outputRoot,
  turbopack: {
    resolveAlias: Object.fromEntries(unusedOptionalPeers.map((name) => [name, emptyModule])),
  },
  webpack: (config) => {
    for (const name of unusedOptionalPeers) {
      config.resolve.alias[name] = path.join(projectRoot, emptyModule);
    }
    return config;
  },
};

export default nextConfig;
