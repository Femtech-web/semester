//! Allot: prepaid, collectively funded payout schedules.
//!
//! A schedule pays a fixed amount to one recipient at the start of each period.
//! Anyone can prepay any unfunded period. A funded period can't be withdrawn by
//! its funder, re-funded, or paid to anyone but the recipient. Once a funded
//! period starts, anyone can trigger its release to the recipient's token account.
//! Only classic SPL Token mints are accepted: no Token-2022 extension (transfer fees, hooks,
//! permanent delegates) can change what a transfer moves, and every transfer is checked against
//! the vault's balance afterwards.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v");

pub const SCHEDULE_SEED: &[u8] = b"schedule";
pub const MAX_PERIODS: u8 = 26;
pub const MIN_PERIOD_SECS: i64 = 60;
pub const MAX_PERIOD_SECS: i64 = 31 * 86_400;

#[program]
pub mod allot {
    use super::*;

    pub fn create_schedule(
        ctx: Context<CreateSchedule>,
        schedule_id: u64,
        amount_per_period: u64,
        start_ts: i64,
        period_secs: i64,
        periods: u8,
        plan_hash: [u8; 32],
    ) -> Result<()> {
        require_keys_eq!(ctx.accounts.token_program.key(), anchor_spl::token::ID, AllotError::UnsupportedMint);
        require_keys_eq!(*ctx.accounts.mint.to_account_info().owner, anchor_spl::token::ID, AllotError::UnsupportedMint);
        require!(periods >= 1 && periods <= MAX_PERIODS, AllotError::InvalidPeriods);
        require!(amount_per_period > 0, AllotError::InvalidAmount);
        require!(
            (MIN_PERIOD_SECS..=MAX_PERIOD_SECS).contains(&period_secs),
            AllotError::InvalidPeriodLength
        );
        require!(start_ts > 0, AllotError::InvalidStart);
        amount_per_period
            .checked_mul(periods as u64)
            .ok_or(AllotError::MathOverflow)?;
        start_ts
            .checked_add(period_secs.checked_mul(periods as i64).ok_or(AllotError::MathOverflow)?)
            .ok_or(AllotError::MathOverflow)?;

        let s = &mut ctx.accounts.schedule;
        s.version = 1;
        s.bump = ctx.bumps.schedule;
        s.periods = periods;
        s.schedule_id = schedule_id;
        s.recipient = ctx.accounts.recipient.key();
        s.rent_payer = ctx.accounts.payer.key();
        s.mint = ctx.accounts.mint.key();
        s.vault = ctx.accounts.vault.key();
        s.amount_per_period = amount_per_period;
        s.start_ts = start_ts;
        s.period_secs = period_secs;
        s.funded_mask = 0;
        s.released_mask = 0;
        s.total_funded = 0;
        s.total_released = 0;
        s.plan_hash = plan_hash;
        s.funders = [Pubkey::default(); MAX_PERIODS as usize];

        emit!(ScheduleCreated {
            schedule: s.key(),
            recipient: s.recipient,
            mint: s.mint,
            amount_per_period,
            start_ts,
            period_secs,
            periods,
            plan_hash,
        });
        Ok(())
    }

    pub fn fund(ctx: Context<Fund>, first_period: u8, count: u8) -> Result<()> {
        let s = &mut ctx.accounts.schedule;
        require!(count >= 1, AllotError::InvalidPeriods);
        let end = first_period
            .checked_add(count)
            .ok_or(AllotError::PeriodOutOfRange)?;
        require!(end <= s.periods, AllotError::PeriodOutOfRange);

        let mut mask = 0u32;
        for i in first_period..end {
            require!(s.funded_mask & (1 << i) == 0, AllotError::AlreadyFunded);
            mask |= 1 << i;
            s.funders[i as usize] = ctx.accounts.funder.key();
        }
        let amount = s
            .amount_per_period
            .checked_mul(count as u64)
            .ok_or(AllotError::MathOverflow)?;
        s.funded_mask |= mask;
        s.total_funded = s.total_funded.checked_add(amount).ok_or(AllotError::MathOverflow)?;

        let before = ctx.accounts.vault.amount;
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.funder_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.funder.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        ctx.accounts.vault.reload()?;
        require!(ctx.accounts.vault.amount == before.checked_add(amount).ok_or(AllotError::MathOverflow)?, AllotError::AccountingMismatch);

        emit!(Funded {
            schedule: s.key(),
            funder: ctx.accounts.funder.key(),
            first_period,
            count,
            amount,
            funded_mask: s.funded_mask,
        });
        Ok(())
    }

    pub fn release(ctx: Context<Release>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &mut ctx.accounts.schedule;
        let due = s.funded_mask & !s.released_mask & started_mask(s, now);
        require!(due != 0, AllotError::NothingDue);
        let amount = s
            .amount_per_period
            .checked_mul(due.count_ones() as u64)
            .ok_or(AllotError::MathOverflow)?;
        s.released_mask |= due;
        s.total_released = s.total_released.checked_add(amount).ok_or(AllotError::MathOverflow)?;

        let recipient = s.recipient;
        let id = s.schedule_id.to_le_bytes();
        let seeds: &[&[u8]] = &[SCHEDULE_SEED, recipient.as_ref(), &id, &[s.bump]];
        let before = ctx.accounts.vault.amount;
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.recipient_token.to_account_info(),
                    authority: s.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        ctx.accounts.vault.reload()?;
        require!(before.checked_sub(amount) == Some(ctx.accounts.vault.amount), AllotError::AccountingMismatch);

        emit!(Released {
            schedule: s.key(),
            recipient,
            periods_mask: due,
            amount,
            released_mask: s.released_mask,
        });
        Ok(())
    }

    pub fn close_schedule(ctx: Context<CloseSchedule>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let s = &ctx.accounts.schedule;
        let end = s.start_ts + s.period_secs * s.periods as i64;
        require!(now >= end, AllotError::NotEnded);
        require!(s.released_mask == s.funded_mask, AllotError::Outstanding);

        let recipient = s.recipient;
        let id = s.schedule_id.to_le_bytes();
        let seeds: &[&[u8]] = &[SCHEDULE_SEED, recipient.as_ref(), &id, &[s.bump]];
        // tokens sent to the vault outside `fund` belong to the recipient
        let stray = ctx.accounts.vault.amount;
        if stray > 0 {
            token_interface::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.key(),
                    TransferChecked {
                        from: ctx.accounts.vault.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.recipient_token.to_account_info(),
                        authority: s.to_account_info(),
                    },
                    &[seeds],
                ),
                stray,
                ctx.accounts.mint.decimals,
            )?;
        }
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.rent_payer.to_account_info(),
                authority: s.to_account_info(),
            },
            &[seeds],
        ))?;

        emit!(ScheduleClosed {
            schedule: s.key(),
            total_funded: s.total_funded,
            total_released: s.total_released,
            stray,
        });
        Ok(())
    }
}

/// Bit i is set when period i has started (now >= start + i * period).
pub fn started_mask(s: &Schedule, now: i64) -> u32 {
    if now < s.start_ts {
        return 0;
    }
    let started = ((now - s.start_ts) / s.period_secs + 1).min(s.periods as i64) as u32;
    if started >= 32 {
        u32::MAX
    } else {
        (1u32 << started) - 1
    }
}

#[account]
#[derive(InitSpace)]
pub struct Schedule {
    pub version: u8,
    pub bump: u8,
    pub periods: u8,
    pub schedule_id: u64,
    pub recipient: Pubkey,
    pub rent_payer: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub amount_per_period: u64,
    pub start_ts: i64,
    pub period_secs: i64,
    pub funded_mask: u32,
    pub released_mask: u32,
    pub total_funded: u64,
    pub total_released: u64,
    pub plan_hash: [u8; 32],
    pub funders: [Pubkey; 26],
}

#[derive(Accounts)]
#[instruction(schedule_id: u64)]
pub struct CreateSchedule<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub recipient: Signer<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = payer,
        space = 8 + Schedule::INIT_SPACE,
        seeds = [SCHEDULE_SEED, recipient.key().as_ref(), &schedule_id.to_le_bytes()],
        bump
    )]
    pub schedule: Box<Account<'info, Schedule>>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = schedule,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = recipient,
        associated_token::token_program = token_program
    )]
    pub recipient_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    pub funder: Signer<'info>,
    #[account(mut, has_one = mint @ AllotError::WrongMint, has_one = vault @ AllotError::WrongVault)]
    pub schedule: Box<Account<'info, Schedule>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = funder, token::token_program = token_program)]
    pub funder_token: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Release<'info> {
    #[account(mut, has_one = mint @ AllotError::WrongMint, has_one = vault @ AllotError::WrongVault)]
    pub schedule: Box<Account<'info, Schedule>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::token_program = token_program,
        constraint = recipient_token.owner == schedule.recipient @ AllotError::WrongRecipientAccount
    )]
    pub recipient_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct CloseSchedule<'info> {
    #[account(
        mut,
        close = rent_payer,
        has_one = mint @ AllotError::WrongMint,
        has_one = vault @ AllotError::WrongVault,
        has_one = rent_payer @ AllotError::WrongRentPayer
    )]
    pub schedule: Box<Account<'info, Schedule>>,
    /// CHECK: receives the rent back; bound to the schedule by `has_one`.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::token_program = token_program,
        constraint = recipient_token.owner == schedule.recipient @ AllotError::WrongRecipientAccount
    )]
    pub recipient_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[event]
pub struct ScheduleCreated {
    pub schedule: Pubkey,
    pub recipient: Pubkey,
    pub mint: Pubkey,
    pub amount_per_period: u64,
    pub start_ts: i64,
    pub period_secs: i64,
    pub periods: u8,
    pub plan_hash: [u8; 32],
}

#[event]
pub struct Funded {
    pub schedule: Pubkey,
    pub funder: Pubkey,
    pub first_period: u8,
    pub count: u8,
    pub amount: u64,
    pub funded_mask: u32,
}

#[event]
pub struct Released {
    pub schedule: Pubkey,
    pub recipient: Pubkey,
    pub periods_mask: u32,
    pub amount: u64,
    pub released_mask: u32,
}

#[event]
pub struct ScheduleClosed {
    pub schedule: Pubkey,
    pub total_funded: u64,
    pub total_released: u64,
    pub stray: u64,
}

#[error_code]
pub enum AllotError {
    #[msg("A schedule has 1 to 26 periods")]
    InvalidPeriods,
    #[msg("The amount per period must be above zero")]
    InvalidAmount,
    #[msg("A period lasts between 1 minute and 31 days")]
    InvalidPeriodLength,
    #[msg("The start time is invalid")]
    InvalidStart,
    #[msg("That period is outside the schedule")]
    PeriodOutOfRange,
    #[msg("That period is already funded")]
    AlreadyFunded,
    #[msg("Nothing is due yet")]
    NothingDue,
    #[msg("The schedule hasn't ended")]
    NotEnded,
    #[msg("Funded periods are still waiting to be paid")]
    Outstanding,
    #[msg("Amount overflow")]
    MathOverflow,
    #[msg("Wrong vault for this schedule")]
    WrongVault,
    #[msg("Wrong mint for this schedule")]
    WrongMint,
    #[msg("Payouts go only to the recipient's own token account")]
    WrongRecipientAccount,
    #[msg("Rent goes back only to whoever paid it")]
    WrongRentPayer,
    #[msg("Only classic SPL Token mints are supported")]
    UnsupportedMint,
    #[msg("A transfer didn't move exactly the expected amount")]
    AccountingMismatch,
}
