/** @type {import('next').NextConfig} */
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(projectRoot, "..");

const outputRoot = process.env.NODE_ENV === "production" ? monorepoRoot : projectRoot;

const nextConfig = {
  // Keep dev file watching scoped to frontend to avoid scanning heavy contract artifacts.
  turbopack: {
    root: outputRoot,
  },
  // Ensure Vercel output tracing includes hoisted workspace deps at the repo root.
  outputFileTracingRoot: outputRoot,
};

export default nextConfig;
