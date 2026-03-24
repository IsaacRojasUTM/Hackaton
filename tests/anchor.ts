import BN from "bn.js";
import * as web3 from "@solana/web3.js";
import * as anchor from "@coral-xyz/anchor";
// tests/valorant_agent.ts
import * as anchor from "@project-serum/anchor";
import { Program } from "@project-serum/anchor";
import { ValorantAgent } from "../target/types/valorant_agent";
import { Keypair, PublicKey } from "@solana/web3.js";
import { expect } from "chai";
import { ValorantClient } from "../src/client";
import type { ValorantAgent } from "../target/types/valorant_agent";

describe("valorant_agent tests", () => {
  // Configure the client to use the local cluster
  anchor.setProvider(anchor.AnchorProvider.env());

  const program = anchor.workspace.ValorantAgent as anchor.Program<ValorantAgent>;
  
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.ValorantAgent as Program<ValorantAgent>;
  const client = new ValorantClient(provider);

  // Keypairs for players and agents
  const playerAAuth = Keypair.generate();
  const playerBAuth = Keypair.generate();
  const playerAAccount = Keypair.generate();
  const playerBAccount = Keypair.generate();

  const agentAAccount = Keypair.generate();
  const agentBAccount = Keypair.generate();

  before(async () => {
    // Airdrop to authorities so they can pay for account creation
    await provider.connection.requestAirdrop(playerAAuth.publicKey, 2_000_000_000);
    await provider.connection.requestAirdrop(playerBAuth.publicKey, 2_000_000_000);
    // Wait confirmations
    await new Promise((r) => setTimeout(r, 500));
  });

  it("registers two players", async () => {
    await client.registerPlayer(playerAAuth, playerAAccount);
    await client.registerPlayer(playerBAuth, playerBAccount);

    const playerA = await program.account.player.fetch(playerAAccount.publicKey);
    const playerB = await program.account.player.fetch(playerBAccount.publicKey);

    expect(playerA.authority.toBase58()).to.equal(playerAAuth.publicKey.toBase58());
    expect(playerB.authority.toBase58()).to.equal(playerBAuth.publicKey.toBase58());
    expect(playerA.balance).to.be.a("number");
    expect(playerB.balance).to.be.a("number");
  });

  it("creates two agents", async () => {
    await client.createAgent(playerAAuth, agentAAccount, "Jett", "Duelist", 3);
    await client.createAgent(playerBAuth, agentBAccount, "Sage", "Sentinel", 2);

    const agentA = await program.account.agent.fetch(agentAAccount.publicKey);
    const agentB = await program.account.agent.fetch(agentBAccount.publicKey);

    expect(agentA.owner.toBase58()).to.equal(playerAAuth.publicKey.toBase58());
    expect(agentB.owner.toBase58()).to.equal(playerBAuth.publicKey.toBase58());
    expect(agentA.name).to.equal("Jett");
    expect(agentB.name).to.equal("Sage");
  });

  it("runs a duel and updates balances and duel account", async () => {
    // For this program the challenger_player_authority must sign the challenge
    const stake = 10_000;

    // Derive duel PDA to pass as account
    const [duelPda] = await PublicKey.findProgramAddress(
      [Buffer.from("duel"), agentAAccount.publicKey.toBuffer(), agentBAccount.publicKey.toBuffer()],
      program.programId
    );

    // Execute challenge: agentA challenges agentB
    await program.methods.challenge(new anchor.BN(stake))
      .accounts({
        challenger: agentAAccount.publicKey,
        opponent: agentBAccount.publicKey,
        challengerPlayer: playerAAccount.publicKey,
        opponentPlayer: playerBAccount.publicKey,
        duel: duelPda,
        challengerPlayerAuthority: playerAAuth.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([playerAAuth])
      .rpc();

    // Fetch updated players and duel
    const updatedA = await program.account.player.fetch(playerAAccount.publicKey);
    const updatedB = await program.account.player.fetch(playerBAccount.publicKey);
    const duel = await program.account.duel.fetch(duelPda);

    // Balances should still be numbers and duel should record winner
    expect(updatedA.balance).to.be.a("number");
    expect(updatedB.balance).to.be.a("number");
    expect(duel.winner).to.be.instanceOf(PublicKey);
    // winner must be either challenger or opponent
    const winnerStr = duel.winner.toBase58();
    const validWinners = [agentAAccount.publicKey.toBase58(), agentBAccount.publicKey.toBase58()];
    expect(validWinners).to.include(winnerStr);
  });
});