import BN from "bn.js";
import * as web3 from "@solana/web3.js";
import * as anchor from "@coral-xyz/anchor";
// src/client.ts
import * as anchor from "@project-serum/anchor";
import { PublicKey, Keypair, SystemProgram } from "@solana/web3.js";
import { Program } from "@project-serum/anchor";
import { ValorantAgent } from "../target/types/valorant_agent";
import type { ValorantAgent } from "../target/types/valorant_agent";

// Configure the client to use the local cluster
anchor.setProvider(anchor.AnchorProvider.env());

const program = anchor.workspace.ValorantAgent as anchor.Program<ValorantAgent>;


export class ValorantClient {
  provider: anchor.AnchorProvider;
  program: Program<ValorantAgent>;

  constructor(provider?: anchor.AnchorProvider) {
    this.provider = provider ?? anchor.AnchorProvider.env();
    anchor.setProvider(this.provider);
    this.program = anchor.workspace.ValorantAgent as Program<ValorantAgent>;
  }

  async airdropIfNeeded(pubkey: PublicKey, lamports = 1_000_000_000) {
    const balance = await this.provider.connection.getBalance(pubkey);
    if (balance < lamports / 2) {
      const sig = await this.provider.connection.requestAirdrop(pubkey, lamports);
      await this.provider.connection.confirmTransaction(sig);
    }
  }

  async registerPlayer(authority: Keypair, playerAccount: Keypair) {
    await this.airdropIfNeeded(authority.publicKey);
    await this.program.methods.registerPlayer()
      .accounts({
        player: playerAccount.publicKey,
        authority: authority.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([authority, playerAccount])
      .rpc();
    return playerAccount.publicKey;
  }

  async createAgent(owner: Keypair, agentAccount: Keypair, name: string, role: string, rarity: number) {
    await this.airdropIfNeeded(owner.publicKey);
    await this.program.methods.createAgent(name, role, rarity)
      .accounts({
        agent: agentAccount.publicKey,
        owner: owner.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([owner, agentAccount])
      .rpc();
    return agentAccount.publicKey;
  }

  async deriveDuelPDA(challengerAgentPubkey: PublicKey, opponentAgentPubkey: PublicKey) {
    const [pda, bump] = await PublicKey.findProgramAddress(
      [Buffer.from("duel"), challengerAgentPubkey.toBuffer(), opponentAgentPubkey.toBuffer()],
      this.program.programId
    );
    return { pda, bump };
  }

  async challenge(
    challengerAgent: PublicKey,
    opponentAgent: PublicKey,
    challengerPlayer: Keypair,
    opponentPlayer: Keypair,
    challengerPlayerAuthority: Keypair,
    stake: number
  ) {
    // derive duel PDA
    const { pda: duelPda } = await this.deriveDuelPDA(challengerAgent, opponentAgent);

    await this.airdropIfNeeded(challengerPlayer.publicKey);
    await this.airdropIfNeeded(opponentPlayer.publicKey);

    await this.program.methods.challenge(new anchor.BN(stake))
      .accounts({
        challenger: challengerAgent,
        opponent: opponentAgent,
        challengerPlayer: challengerPlayer.publicKey,
        opponentPlayer: opponentPlayer.publicKey,
        duel: duelPda,
        challengerPlayerAuthority: challengerPlayerAuthority.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([challengerPlayerAuthority])
      .rpc();

    return duelPda;
  }

  async fetchPlayer(pubkey: PublicKey) {
    return await this.program.account.player.fetch(pubkey);
  }

  async fetchAgent(pubkey: PublicKey) {
    return await this.program.account.agent.fetch(pubkey);
  }

  async fetchDuel(pubkey: PublicKey) {
    return await this.program.account.duel.fetch(pubkey);
  }
}