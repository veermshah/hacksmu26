/**
 * Once the program branch writes the prod-v2 IDL (lib/solana/idl/hack-odds.json with
 * `register_user`), this checks the hand-written client against it: instruction and
 * account discriminators, account names per instruction, and argument names/types.
 * Skips while the bundled IDL is still the pre-v2 one.
 */
import { describe, expect, it } from "vitest";
import { getProdV2Idl } from "../idl";
import { ACCOUNT_DISCRIMINATOR, ACCOUNT_NAMES, EVENT_DISCRIMINATOR, IX_DISCRIMINATOR } from "../discriminators";
import { DEFAULT_ACCOUNTS } from "../instructions";

const idl = getProdV2Idl();

const EXPECTED_ARGS: Record<string, [string, unknown][]> = {
  set_organizer: [["active", "bool"]],
  register_user: [],
  create_market: [
    ["slug_hash", { array: ["u8", 32] }],
    ["question", "string"],
    ["outcome_labels", { vec: "string" }],
    ["liquidity_b", "u64"],
    ["close_time", "i64"],
  ],
  buy: [["outcome", "u8"], ["shares", "u64"], ["max_cost", "u64"]],
  sell: [["outcome", "u8"], ["shares", "u64"], ["min_proceeds", "u64"]],
  close_market: [],
  resolve_market: [["winning_outcome", "u8"]],
  claim: [],
};

describe.skipIf(!idl)("prod-v2 IDL conformance", () => {
  for (const [name, accounts] of Object.entries(DEFAULT_ACCOUNTS)) {
    it(`${name}: discriminator, accounts and args`, () => {
      const ix = idl!.instructions.find((i) => i.name === name);
      expect(ix, `IDL has ${name}`).toBeTruthy();
      if (ix!.discriminator) expect(ix!.discriminator).toEqual([...IX_DISCRIMINATOR[name as keyof typeof IX_DISCRIMINATOR]]);
      expect(ix!.accounts.map((a) => ({ name: a.name, writable: Boolean(a.writable), signer: Boolean(a.signer), optional: Boolean(a.optional) }))).toEqual(
        accounts.map((a) => ({ name: a.name, writable: Boolean(a.writable), signer: Boolean(a.signer), optional: Boolean(a.optional) })),
      );
      expect(ix!.args.map((a) => [a.name, a.type])).toEqual(EXPECTED_ARGS[name]);
    });
  }

  it("account discriminators", () => {
    for (const name of ACCOUNT_NAMES) {
      const acc = idl!.accounts?.find((a) => a.name === name);
      expect(acc, `IDL has account ${name}`).toBeTruthy();
      if (acc!.discriminator) expect(acc!.discriminator).toEqual([...ACCOUNT_DISCRIMINATOR[name]]);
    }
    const traded = idl!.events?.find((e) => e.name === "Traded");
    if (traded?.discriminator) expect(traded.discriminator).toEqual([...EVENT_DISCRIMINATOR.Traded]);
  });
});
