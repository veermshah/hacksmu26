// Checks contracts/.env and local tooling before building, testing or deploying.
//
//   npm run validate:env

import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { PublicKey } from "@solana/web3.js";

const root = resolve(__dirname, "..");
const envPath = resolve(root, ".env");
if (existsSync(envPath)) loadEnv({ path: envPath });

const env = (key: string): string => (process.env[key] ?? "").trim();
const commandExists = (cmd: string): boolean =>
  spawnSync("bash", ["-lc", `command -v ${cmd}`], { stdio: "pipe" }).status === 0;
const isJsonArray = (value: string): boolean => {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) && parsed.length === 64;
  } catch {
    return false;
  }
};
const isPubkey = (value: string): boolean => {
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
};

const problems: string[] = [];
const warnings: string[] = [];

const cluster = env("SOLANA_CLUSTER") || "devnet";
const rpcUrl = env("SOLANA_RPC_URL");
const keypairPath = env("SOLANA_KEYPAIR_PATH") || "~/.config/solana/id.json";
const payerSecret = env("SOLANA_PAYER_SECRET");
const programId = env("HACKODDS_PROGRAM_ID") || "5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5";

if (!existsSync(envPath)) warnings.push("No contracts/.env; using defaults (copy .env.example).");
if (cluster === "mainnet-beta" || rpcUrl.includes("mainnet")) problems.push("Mainnet is not supported. Use devnet or localnet.");
if (!["devnet", "localnet"].includes(cluster)) warnings.push(`SOLANA_CLUSTER is "${cluster}"; expected devnet or localnet.`);
if (!isPubkey(programId)) problems.push("HACKODDS_PROGRAM_ID is not a valid public key.");
if (payerSecret && !isJsonArray(payerSecret)) problems.push("SOLANA_PAYER_SECRET must be a 64-number JSON array.");

const resolvedKeypair = keypairPath.startsWith("~/") ? resolve(homedir(), keypairPath.slice(2)) : keypairPath;
const hasKeypair = existsSync(resolvedKeypair);
if (!hasKeypair && !payerSecret) problems.push(`No signer: ${keypairPath} not found and SOLANA_PAYER_SECRET empty.`);

const tools = {
  cargo: commandExists("cargo"),
  solana: commandExists("solana"),
  anchor: commandExists("anchor"),
  "cargo-build-sbf": commandExists("cargo-build-sbf"),
};
const hasIdl = existsSync(resolve(root, "target/idl/hack_odds.json"));
const hasProgramSo = existsSync(resolve(root, "target/deploy/hack_odds.so"));
const hasDeployKey = existsSync(resolve(root, "target/deploy/hack_odds-keypair.json"));

console.log("== HackOdds contracts environment ==");
console.log(`cluster: ${cluster}${rpcUrl ? ` (${rpcUrl})` : ""}`);
console.log(`program: ${programId}`);
console.log(`signer: ${hasKeypair ? resolvedKeypair : payerSecret ? "SOLANA_PAYER_SECRET" : "missing"}`);
console.log("");
console.log("Tooling:");
for (const [name, ok] of Object.entries(tools)) console.log(`- ${name}: ${ok ? "OK" : "MISSING"}`);
console.log("");
console.log("Artifacts:");
console.log(`- target/idl/hack_odds.json: ${hasIdl ? "OK" : "missing (anchor build, or npm run idl)"}`);
console.log(`- target/deploy/hack_odds.so: ${hasProgramSo ? "OK" : "missing (anchor build)"}`);
console.log(`- target/deploy/hack_odds-keypair.json: ${hasDeployKey ? "OK" : "missing (needed to deploy to the declared ID)"}`);
console.log("");
console.log("Readiness:");
console.log(`- host tests (cargo test): ${tools.cargo ? "READY" : "NOT READY"}`);
console.log(`- anchor test (local validator): ${tools.anchor && tools.solana && tools["cargo-build-sbf"] ? "READY" : "NOT READY"}`);
console.log(
  `- deploy: ${tools.anchor && tools.solana && hasProgramSo && hasDeployKey && problems.length === 0 ? "READY" : "NOT READY"}`,
);

if (warnings.length) {
  console.log("\nWarnings:");
  for (const w of warnings) console.log(`- ${w}`);
}
if (problems.length) {
  console.log("\nProblems:");
  for (const p of problems) console.log(`- ${p}`);
  process.exit(1);
}
