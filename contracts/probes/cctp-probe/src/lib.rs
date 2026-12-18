//! Phase 1 Proof B: can a Soroban contract that holds USDC be the `caller` of
//! Circle CCTP `TokenMessengerMinter.deposit_for_burn`?
//! Throwaway probe. Owner-gated, testnet only, never reused in production.
#![no_std]
use soroban_sdk::{contract, contractclient, contractimpl, symbol_short, token, Address, BytesN, Env};

#[contractclient(name = "TokenMessengerMinterClient")]
#[allow(dead_code)]
pub trait TokenMessengerMinter {
    #[allow(clippy::too_many_arguments)]
    fn deposit_for_burn(
        e: Env,
        caller: Address,
        amount: i128,
        destination_domain: u32,
        mint_recipient: BytesN<32>,
        burn_token: Address,
        destination_caller: BytesN<32>,
        max_fee: i128,
        min_finality_threshold: u32,
    );
}

#[contract]
pub struct CctpProbe;

#[contractimpl]
impl CctpProbe {
    pub fn __constructor(e: Env, owner: Address, usdc: Address, tmm: Address) {
        e.storage().instance().set(&symbol_short!("owner"), &owner);
        e.storage().instance().set(&symbol_short!("usdc"), &usdc);
        e.storage().instance().set(&symbol_short!("tmm"), &tmm);
    }

    /// Approve TMM and burn `amount` (7-decimal stroops) held by THIS contract.
    pub fn burn(e: Env, amount: i128, destination_domain: u32, mint_recipient: BytesN<32>) {
        let owner: Address = e.storage().instance().get(&symbol_short!("owner")).unwrap();
        owner.require_auth();
        let usdc: Address = e.storage().instance().get(&symbol_short!("usdc")).unwrap();
        let tmm: Address = e.storage().instance().get(&symbol_short!("tmm")).unwrap();
        let me = e.current_contract_address();
        let exp = e.ledger().sequence() + 1_000;
        token::TokenClient::new(&e, &usdc).approve(&me, &tmm, &amount, &exp);
        TokenMessengerMinterClient::new(&e, &tmm).deposit_for_burn(
            &me,
            &amount,
            &destination_domain,
            &mint_recipient,
            &usdc,
            &BytesN::from_array(&e, &[0u8; 32]),
            &0i128,
            &2000u32,
        );
    }
}
