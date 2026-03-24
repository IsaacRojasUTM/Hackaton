use anchor_lang::prelude::*;

declare_id!("Ho49YjHMpWPAv9uwG9Nm7UyctpxunWAMB9SgHecuf5Y9");

#[program]
pub mod valorant_agent {
    use super::*;

    pub fn register_player(ctx: Context<RegisterPlayer>) -> Result<()> {
        let player = &mut ctx.accounts.player;
        player.authority = *ctx.accounts.authority.key;
        player.balance = 1_000_000;
        Ok(())
    }

    pub fn create_agent(
        ctx: Context<CreateAgent>,
        name: String,
        role: String,
        rarity: u8,
    ) -> Result<()> {
        let agent = &mut ctx.accounts.agent;
        agent.owner = *ctx.accounts.owner.key;
        agent.name = name;
        agent.role = role;
        agent.rarity = rarity;
        agent.power = 10 + (rarity as u64) * 5;
        Ok(())
    }

    pub fn challenge(ctx: Context<Challenge>, stake: u64) -> Result<()> {
        let challenger = &mut ctx.accounts.challenger;
        let opponent = &mut ctx.accounts.opponent;
        let challenger_player = &mut ctx.accounts.challenger_player;
        let opponent_player = &mut ctx.accounts.opponent_player;

        require!(challenger_player.balance >= stake, ErrorCode::InsufficientFunds);
        require!(opponent_player.balance >= stake, ErrorCode::InsufficientFunds);

        let clock = Clock::get()?;
        let seed = clock.slot
            .wrapping_add(challenger.to_account_info().key.to_bytes()[0] as u64)
            .wrapping_add(opponent.to_account_info().key.to_bytes()[0] as u64);
        let rand = (seed % 100) as u8;

        let c_power = challenger.power + (challenger.rarity as u64) * 2;
        let o_power = opponent.power + (opponent.rarity as u64) * 2;
        let total = c_power + o_power;
        let threshold = ((c_power * 100) / total) as u8;
        let challenger_wins = rand < threshold;

        if challenger_wins {
            challenger_player.balance = challenger_player.balance.checked_sub(stake).unwrap();
            opponent_player.balance = opponent_player.balance.checked_sub(stake).unwrap();
            challenger_player.balance = challenger_player.balance.checked_add(stake * 2).unwrap();
        } else {
            challenger_player.balance = challenger_player.balance.checked_sub(stake).unwrap();
            opponent_player.balance = opponent_player.balance.checked_sub(stake).unwrap();
            opponent_player.balance = opponent_player.balance.checked_add(stake * 2).unwrap();
        }

        let duel = &mut ctx.accounts.duel;
        duel.challenger = *challenger.to_account_info().key;
        duel.opponent = *opponent.to_account_info().key;
        duel.winner = if challenger_wins { *challenger.to_account_info().key } else { *opponent.to_account_info().key };
        duel.slot = clock.slot;

        Ok(())
    }
}

#[account]
pub struct Player {
    pub authority: Pubkey,
    pub balance: u64,
}

#[account]
pub struct Agent {
    pub owner: Pubkey,
    pub name: String,
    pub role: String,
    pub rarity: u8,
    pub power: u64,
}

#[account]
pub struct Duel {
    pub challenger: Pubkey,
    pub opponent: Pubkey,
    pub winner: Pubkey,
    pub slot: u64,
}

#[derive(Accounts)]
pub struct RegisterPlayer<'info> {
    #[account(init, payer = authority, space = 8 + 32 + 8)]
    pub player: Account<'info, Player>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateAgent<'info> {
    #[account(init, payer = owner, space = 8 + 32 + 4 + 32 + 4 + 32 + 1 + 8)]
    pub agent: Account<'info, Agent>,
    #[account(mut)]
    pub owner: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Challenge<'info> {
    #[account(mut)]
    pub challenger: Account<'info, Agent>,
    #[account(mut)]
    pub opponent: Account<'info, Agent>,
    #[account(mut)]
    pub challenger_player: Account<'info, Player>,
    #[account(mut)]
    pub opponent_player: Account<'info, Player>,
    #[account(init_if_needed, payer = challenger_player_authority, space = 8 + 32 + 32 + 32 + 8, seeds = [b"duel", challenger.key().as_ref(), opponent.key().as_ref()], bump)]
    pub duel: Account<'info, Duel>,
    #[account(mut)]
    pub challenger_player_authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Insufficient funds")]
    InsufficientFunds,
}