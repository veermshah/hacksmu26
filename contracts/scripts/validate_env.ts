import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const envPath = resolve(root, ".env");

if (!existsSync(envPath)) {
  console.log("Missing .env file in contracts/. Create it from .env.example first.");
  process.exit(1);
}

loadEnv({ path: envPath });

const getEnv = (key: string): string => (process.env[key] ?? "").trim();
const isPlaceholder = (value: string): boolean => !value || value.includes("REPLACE_");

function commandExists(command: string): boolean {
  const result = spawnSync("bash", ["-lc", `command -v ${command}`], {
    stdio: "pipe",
    encoding: "utf8",
  });
  return result.status === 0;
}

function isJsonArray(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

function parseIntStrict(value: string): number | null {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}

const missingEnv: string[] = [];
const warnings: string[] = [];

const cluster = getEnv("SOLANA_CLUSTER");
const rpcUrl = getEnv("SOLANA_RPC_URL");
const keypairPath = getEnv("SOLANA_KEYPAIR_PATH");
const payerSecret = getEnv("SOLANA_PAYER_SECRET");
const decimalsRaw = getEnv("SHC_DECIMALS");
const recipient = getEnv("SHC_RECIPIENT");
const shcMint = getEnv("SHC_MINT");

if (isPlaceholder(cluster)) missingEnv.push("SOLANA_CLUSTER");
if (isPlaceholder(rpcUrl)) missingEnv.push("SOLANA_RPC_URL");
if (isPlaceholder(keypairPath) && isPlaceholder(payerSecret)) {
  missingEnv.push("SOLANA_KEYPAIR_PATH (preferred) or SOLANA_PAYER_SECRET");
}
if (isPlaceholder(decimalsRaw)) missingEnv.push("SHC_DECIMALS");
if (isPlaceholder(recipient)) missingEnv.push("SHC_RECIPIENT");

if (cluster && cluster !== "devnet") {
  warnings.push("SOLANA_CLUSTER should be devnet for HackOdds.");
}
if (payerSecret && !isJsonArray(payerSecret)) {
  warnings.push("SOLANA_PAYER_SECRET is set but not a valid JSON array.");
}

const decimals = parseIntStrict(decimalsRaw);
if (decimals === null || decimals < 0 || decimals > 9) {
  warnings.push("SHC_DECIMALS must be an integer between 0 and 9.");
}

const resolvedKeypairPath = keypairPath.startsWith("~/")
  ? resolve(process.env.HOME ?? "", keypairPath.slice(2))
  : keypairPath;

const hasKeypair = keypairPath ? existsSync(resolvedKeypairPath) : false;
const hasSecret = !!payerSecret && isJsonArray(payerSecret);

const solanaInstalled = commandExists("solana");
const anchorInstalled = commandExists("anchor");
const splInstalled = commandExists("spl-token");

const readyCreateShc =
  missingEnv.length === 0 &&
  cluster === "devnet" &&
  (hasKeypair || hasSecret) &&
  !!decimals &&
  decimals >= 0 &&
  decimals <= 9;

const readyTestProgram =
  cluster === "devnet" &&
  (hasKeypair || hasSecret) &&
  solanaInstalled &&
  anchorInstalled &&
  existsSync(resolve(root, "Anchor.toml"));

const readyDeployProgram =
  readyTestProgram &&
  existsSync(resolve(root, "target", "deploy", "hack_odds-keypair.json"));

console.log("== HackOdds Contracts Environment Check ==");
console.log(`.env: ${envPath}`);
console.log("");

if (missingEnv.length > 0) {
  console.log("Missing required values:");
  for (const item of missingEnv) {
    console.log(`- ${item}`);
  }
  console.log("");
}

if (warnings.length > 0) {
  console.log("Warnings:");
  for (const item of warnings) {
    console.log(`- ${item}`);
  }
  console.log("");
}

console.log("Tooling:");
console.log(`- solana CLI: ${solanaInstalled ? "OK" : "MISSING"}`);
console.log(`- spl-token CLI: ${splInstalled ? "OK" : "MISSING"}`);
console.log(`- anchor CLI: ${anchorInstalled ? "OK" : "MISSING"}`);
console.log("");

console.log("Credentials:");
console.log(`- keypair path: ${keypairPath || "(not set)"}`);
console.log(`- keypair file exists: ${hasKeypair ? "YES" : "NO"}`);
console.log(`- payer secret provided: ${hasSecret ? "YES" : "NO"}`);
console.log("");

console.log("Readiness:");
console.log(`1. Create SHC: ${readyCreateShc ? "READY" : "NOT READY"}`);
console.log(`2. Test Program: ${readyTestProgram ? "READY" : "NOT READY"}`);
console.log(`3. Deploy Program: ${readyDeployProgram ? "READY" : "NOT READY"}`);

if (!shcMint || isPlaceholder(shcMint)) {
  console.log("\nNote: SHC_MINT is not set yet. This is expected before running create:shc.");
}
if (!readyDeployProgram) {
  console.log(
    "Note: Deploy readiness requires target/deploy/hack_odds-keypair.json. Run `anchor build` first if missing.",
  );
}
