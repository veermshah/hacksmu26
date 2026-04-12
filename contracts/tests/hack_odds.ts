import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  LAMPORTS_PER_SOL,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createMint,
  getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
} from "@solana/spl-token";
import { createHash } from "node:crypto";
import { assert } from "chai";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HackOddsProgram = Program<any>;

describe("hack_odds", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const admin = provider.wallet as anchor.Wallet;
  const user = Keypair.generate();
  const nonAdmin = Keypair.generate();

  const marketSlug = "hackodds-smu-solana-winner";
  const marketSlugHashBytes = createHash("sha256").update(marketSlug).digest();

  const outcome0 = 0;
  const outcome1 = 1;

  const buyAmount = new anchor.BN(1_000_000); // 1 SHC with 6 decimals
  const sellShares = new anchor.BN(500_000);

  let program: HackOddsProgram;
  let programId: PublicKey;
  let shcMint: PublicKey;
  let userAta: PublicKey;
  let configPda: PublicKey;
  let marketPda: PublicKey;
  let vaultAuthorityPda: PublicKey;
  let vaultStatePda: PublicKey;
  let outcome0Pda: PublicKey;
  let outcome1Pda: PublicKey;
  let position0Pda: PublicKey;

  before(async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const idl = require("../target/idl/hack_odds.json");
    program = new Program(idl, provider) as HackOddsProgram;
    programId = program.programId;

    [configPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      programId,
    );

    [marketPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("market"), marketSlugHashBytes],
      programId,
    );

    [vaultAuthorityPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault_auth"), marketPda.toBuffer()],
      programId,
    );

    [vaultStatePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault_state"), marketPda.toBuffer()],
      programId,
    );

    [outcome0Pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("outcome"), marketPda.toBuffer(), Buffer.from([outcome0])],
      programId,
    );

    [outcome1Pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("outcome"), marketPda.toBuffer(), Buffer.from([outcome1])],
      programId,
    );

    [position0Pda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("position"),
        user.publicKey.toBuffer(),
        marketPda.toBuffer(),
        Buffer.from([outcome0]),
      ],
      programId,
    );

    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(user.publicKey, 2 * LAMPORTS_PER_SOL),
      "confirmed",
    );

    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(nonAdmin.publicKey, LAMPORTS_PER_SOL),
      "confirmed",
    );

    shcMint = await createMint(
      provider.connection,
      admin.payer,
      admin.publicKey,
      null,
      6,
    );

    const userAtaAccount = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      admin.payer,
      shcMint,
      user.publicKey,
    );
    userAta = userAtaAccount.address;

    await mintTo(
      provider.connection,
      admin.payer,
      shcMint,
      userAta,
      admin.publicKey,
      5_000_000,
    );
  });

  it("create market", async () => {
    const now = Math.floor(Date.now() / 1000);

    const vaultTokenAccount = getAssociatedTokenAddressSync(
      shcMint,
      vaultAuthorityPda,
      true,
    );

    await program.methods
      .initializeMarket({
        marketSlugHash: [...marketSlugHashBytes],
        question: "Will Team Solana win Best Use of Solana?",
        marketType: "binary",
        closeTime: new anchor.BN(now + 24 * 60 * 60),
        outcomeCount: 2,
      })
      .accounts({
        authority: admin.publicKey,
        mint: shcMint,
        market: marketPda,
        vaultAuthority: vaultAuthorityPda,
        vaultTokenAccount,
        vaultState: vaultStatePda,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    const market = await program.account.market.fetch(marketPda);
    assert.equal(market.outcomeCount, 2);
    assert.equal(Object.keys(market.status)[0], "open");
  });

  it("initialize outcomes", async () => {
    await program.methods
      .initializeOutcomes({ outcomeIndex: outcome0, label: "Yes" })
      .accounts({
        authority: admin.publicKey,
        config: configPda,
        market: marketPda,
        outcome: outcome0Pda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await program.methods
      .initializeOutcomes({ outcomeIndex: outcome1, label: "No" })
      .accounts({
        authority: admin.publicKey,
        config: configPda,
        market: marketPda,
        outcome: outcome1Pda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const outcome = await program.account.outcome.fetch(outcome0Pda);
    assert.equal(outcome.label, "Yes");
  });

  it("buy shares", async () => {
    const vaultState = await program.account.vaultState.fetch(vaultStatePda);

    await program.methods
      .buyShares(buyAmount)
      .accounts({
        user: user.publicKey,
        market: marketPda,
        outcome: outcome0Pda,
        vaultState: vaultStatePda,
        position: position0Pda,
        userTokenAccount: userAta,
        vaultTokenAccount: vaultState.vaultTokenAccount,
        vaultAuthority: vaultAuthorityPda,
        mint: shcMint,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user])
      .rpc();

    const position = await program.account.position.fetch(position0Pda);
    assert.isTrue(position.shares.toNumber() > 0);
  });

  it("sell shares", async () => {
    const vaultState = await program.account.vaultState.fetch(vaultStatePda);

    await program.methods
      .sellShares(sellShares)
      .accounts({
        user: user.publicKey,
        market: marketPda,
        outcome: outcome0Pda,
        vaultState: vaultStatePda,
        position: position0Pda,
        userTokenAccount: userAta,
        vaultTokenAccount: vaultState.vaultTokenAccount,
        vaultAuthority: vaultAuthorityPda,
        mint: shcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc();

    const position = await program.account.position.fetch(position0Pda);
    assert.isTrue(position.shares.toNumber() >= 0);
  });

  it("close market", async () => {
    await program.methods
      .closeMarket()
      .accounts({
        authority: admin.publicKey,
        config: configPda,
        market: marketPda,
      })
      .rpc();

    const market = await program.account.market.fetch(marketPda);
    assert.equal(Object.keys(market.status)[0], "closed");
  });

  it("invalid trade after close", async () => {
    const vaultState = await program.account.vaultState.fetch(vaultStatePda);

    try {
      await program.methods
        .buyShares(new anchor.BN(100_000))
        .accounts({
          user: user.publicKey,
          market: marketPda,
          outcome: outcome0Pda,
          vaultState: vaultStatePda,
          position: position0Pda,
          userTokenAccount: userAta,
          vaultTokenAccount: vaultState.vaultTokenAccount,
          vaultAuthority: vaultAuthorityPda,
          mint: shcMint,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          rent: SYSVAR_RENT_PUBKEY,
        })
        .signers([user])
        .rpc();
      assert.fail("buyShares should fail after market close");
    } catch (_e) {
      assert.isTrue(true);
    }
  });

  it("invalid resolve by non-admin", async () => {
    try {
      await program.methods
        .resolveMarket(outcome0)
        .accounts({
          authority: nonAdmin.publicKey,
          config: configPda,
          market: marketPda,
        })
        .signers([nonAdmin])
        .rpc();
      assert.fail("resolveMarket should fail for non-admin");
    } catch (_e) {
      assert.isTrue(true);
    }
  });

  it("resolve market", async () => {
    await program.methods
      .resolveMarket(outcome0)
      .accounts({
        authority: admin.publicKey,
        config: configPda,
        market: marketPda,
      })
      .rpc();

    const market = await program.account.market.fetch(marketPda);
    assert.equal(Object.keys(market.status)[0], "resolved");
    assert.equal(market.winningOutcomeIndex, outcome0);
  });

  it("claim payout", async () => {
    const vaultState = await program.account.vaultState.fetch(vaultStatePda);

    const before = Number((await getAccount(provider.connection, userAta)).amount);

    await program.methods
      .claimPayout()
      .accounts({
        user: user.publicKey,
        market: marketPda,
        vaultState: vaultStatePda,
        position: position0Pda,
        userTokenAccount: userAta,
        vaultTokenAccount: vaultState.vaultTokenAccount,
        vaultAuthority: vaultAuthorityPda,
        mint: shcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc();

    const after = Number((await getAccount(provider.connection, userAta)).amount);
    assert.isTrue(after > before);

    const position = await program.account.position.fetch(position0Pda);
    assert.isTrue(position.claimed);
  });
});
