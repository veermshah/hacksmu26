import "dotenv/config";
import { spawnSync } from "node:child_process";

const run = (script: string) => {
  const result = spawnSync(process.execPath, [script], {
    stdio: "inherit",
    env: process.env,
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

// 1) create mint + recipient ATA (+ optional initial supply)
run("scripts/create_shc.ts");

// 2) optional additional mint if SHC_MINT is set by user
if (process.env.SHC_MINT && process.env.SHC_MINT_AMOUNT) {
  run("scripts/mint_shc.ts");
}
