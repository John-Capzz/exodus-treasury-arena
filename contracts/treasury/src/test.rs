#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, String,
};

const USDC: i128 = 10_000_000;

// ---------------------------------------------------------------- mock CCTP TMM
// Mirrors Circle's deposit_and_burn: transfer_from(caller -> self) then burn.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BurnCall {
    pub caller: Address,
    pub amount: i128,
    pub domain: u32,
    pub mint_recipient: BytesN<32>,
    pub destination_caller: BytesN<32>,
    pub max_fee: i128,
    pub finality: u32,
}

#[contract]
pub struct MockTmm;

#[contractimpl]
impl MockTmm {
    #[allow(clippy::too_many_arguments)]
    pub fn deposit_for_burn(
        e: Env,
        caller: Address,
        amount: i128,
        destination_domain: u32,
        mint_recipient: BytesN<32>,
        burn_token: Address,
        destination_caller: BytesN<32>,
        max_fee: i128,
        min_finality_threshold: u32,
    ) {
        caller.require_auth();
        assert_eq!(amount % 10, 0, "CCTP requires dust-free amount");
        let me = e.current_contract_address();
        let t = TokenClient::new(&e, &burn_token);
        t.transfer_from(&me, &caller, &me, &amount);
        t.burn(&me, &amount);
        e.storage().instance().set(&0u32, &BurnCall {
            caller, amount, domain: destination_domain, mint_recipient, destination_caller, max_fee, finality: min_finality_threshold,
        });
    }
    pub fn last(e: Env) -> Option<BurnCall> {
        e.storage().instance().get(&0u32)
    }
}

// ---------------------------------------------------------------- fixture
struct T {
    e: Env,
    c: TreasuryClient<'static>,
    id: Address,
    owner: Address,
    agent: Address,
    usdc: Address,
    tmm: Address,
    base_rcpt: BytesN<32>,
    local_rcpt: Address,
}

fn policy(e: &Env, usdc: &Address) -> Policy {
    // The brief's example: max 10, daily 25, approval above 5, Stellar + Base Sepolia.
    Policy {
        max_per_tx: 10 * USDC,
        daily_limit: 25 * USDC,
        approval_threshold: 5 * USDC,
        allowed_assets: vec![e, usdc.clone()],
        allowed_domains: vec![e, 27u32, 6u32],
        min_interval_secs: 0,
        max_fee: 0,
        proposal_ttl_secs: 3600,
    }
}

fn setup() -> T {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(1_800_000_000);
    let owner = Address::generate(&e);
    let agent = Address::generate(&e);
    let issuer = Address::generate(&e);
    let sac = e.register_stellar_asset_contract_v2(issuer);
    let usdc = sac.address();
    let tmm = e.register(MockTmm, ());
    let pol = policy(&e, &usdc);
    let id = e.register(Treasury, (owner.clone(), usdc.clone(), tmm.clone(), String::from_str(&e, "Test"), pol));
    let c = TreasuryClient::new(&e, &id);
    StellarAssetClient::new(&e, &usdc).mint(&id, &(100 * USDC));
    c.set_agent(&agent, &true);
    let base_rcpt = BytesN::from_array(&e, &[7u8; 32]);
    c.set_recipient(&Recipient::Remote(6, base_rcpt.clone()), &true);
    let local_rcpt = Address::generate(&e);
    c.set_recipient(&Recipient::Stellar(local_rcpt.clone()), &true);
    // SAFETY: tests only; extend lifetime of the client for the fixture.
    let c: TreasuryClient<'static> = unsafe { core::mem::transmute(c) };
    T { e, c, id, owner, agent, usdc, tmm, base_rcpt, local_rcpt }
}

fn base_input(t: &T, amount: i128) -> ProposalInput {
    ProposalInput {
        source_domain: 27,
        dest_domain: 6,
        asset: t.usdc.clone(),
        amount,
        recipient: Recipient::Remote(6, t.base_rcpt.clone()),
        max_fee: 0,
        mission_id: 1,
        signal_ref: 1,
        reason_hash: BytesN::from_array(&t.e, &[1u8; 32]),
    }
}

fn local_input(t: &T, amount: i128) -> ProposalInput {
    ProposalInput { dest_domain: 27, recipient: Recipient::Stellar(t.local_rcpt.clone()), ..base_input(t, amount) }
}

// ---------------------------------------------------------------- Guardian verdicts
#[test]
fn small_amount_is_auto_approved() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 3 * USDC));
    assert_eq!(p.status, Status::Approved);
    assert_eq!(p.reject, Reject::None);
    assert!(!p.needs_owner);
}

#[test]
fn above_threshold_needs_owner_approval() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    assert_eq!(p.status, Status::AwaitingApproval);
    // The agent cannot execute before approval.
    assert!(t.c.try_execute(&t.agent, &p.id).is_err());
    t.c.approve(&p.id);
    assert_eq!(t.c.proposal(&p.id).unwrap().status, Status::Approved);
}

#[test]
fn above_cap_is_rejected_on_chain() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 12 * USDC));
    assert_eq!(p.status, Status::Rejected);
    assert_eq!(p.reject, Reject::CapPerTx);
    // The rejection is persisted with its own id.
    assert_eq!(t.c.proposal(&p.id).unwrap().reject, Reject::CapPerTx);
}

#[test]
fn every_policy_rule_rejects() {
    let t = setup();
    let other_asset = t.e.register_stellar_asset_contract_v2(Address::generate(&t.e)).address();
    let cases: std::vec::Vec<(ProposalInput, Reject)> = std::vec![
        (ProposalInput { source_domain: 6, ..base_input(&t, USDC) }, Reject::SourceChain),
        (ProposalInput { asset: other_asset, ..base_input(&t, USDC) }, Reject::Asset),
        (base_input(&t, 0), Reject::Amount),
        (base_input(&t, 9), Reject::Amount), // below one CCTP unit
        (ProposalInput { dest_domain: 0, recipient: Recipient::Remote(0, t.base_rcpt.clone()), ..base_input(&t, USDC) }, Reject::Destination),
        (ProposalInput { recipient: Recipient::Remote(6, BytesN::from_array(&t.e, &[9u8; 32])), ..base_input(&t, USDC) }, Reject::Recipient),
        (ProposalInput { recipient: Recipient::Stellar(t.local_rcpt.clone()), ..base_input(&t, USDC) }, Reject::Recipient), // domain mismatch
        (ProposalInput { max_fee: 1, ..base_input(&t, USDC) }, Reject::Fee),
    ];
    for (input, want) in cases {
        let p = t.c.propose(&t.agent, &input);
        assert_eq!((p.status, p.reject), (Status::Rejected, want));
    }
}

#[test]
fn insufficient_balance_rejects() {
    let t = setup();
    t.c.withdraw(&t.owner, &(98 * USDC));
    let p = t.c.propose(&t.agent, &base_input(&t, 3 * USDC));
    assert_eq!(p.reject, Reject::Balance);
}

#[test]
fn daily_limit_is_enforced_across_executions() {
    let t = setup();
    for _ in 0..2 {
        let p = t.c.propose(&t.agent, &local_input(&t, 10 * USDC));
        t.c.approve(&p.id);
        t.c.execute(&t.agent, &p.id);
    }
    assert_eq!(t.c.spent_today(), 20 * USDC);
    let p = t.c.propose(&t.agent, &local_input(&t, 8 * USDC));
    assert_eq!(p.reject, Reject::CapDaily);
    // Next UTC day the budget resets.
    t.e.ledger().set_timestamp(1_800_000_000 + 86_400);
    let p = t.c.propose(&t.agent, &local_input(&t, 8 * USDC));
    assert_eq!(p.status, Status::AwaitingApproval);
}

// ---------------------------------------------------------------- execution
#[test]
fn local_transfer_executes_once() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, 4 * USDC));
    let done = t.c.execute(&t.agent, &p.id);
    assert_eq!(done.status, Status::Executed);
    let tok = TokenClient::new(&t.e, &t.usdc);
    assert_eq!(tok.balance(&t.local_rcpt), 4 * USDC);
    assert_eq!(tok.balance(&t.id), 96 * USDC);
    // Duplicate execution is impossible.
    let err = t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap();
    assert_eq!(err, Error::AlreadyExecuted.into());
    assert_eq!(tok.balance(&t.local_rcpt), 4 * USDC);
}

#[test]
fn cctp_burn_uses_contract_as_caller_and_strips_dust() {
    let t = setup();
    let amount = 4 * USDC + 7; // 7 stroops of dust
    let p = t.c.propose(&t.agent, &base_input(&t, amount));
    t.c.execute(&t.agent, &p.id);
    let call = MockTmmClient::new(&t.e, &t.tmm).last().unwrap();
    assert_eq!(call.caller, t.id);
    assert_eq!(call.amount, 4 * USDC);
    assert_eq!(call.domain, 6);
    assert_eq!(call.mint_recipient, t.base_rcpt);
    assert_eq!(call.destination_caller, BytesN::from_array(&t.e, &[0u8; 32]));
    assert_eq!(call.max_fee, 0);
    assert_eq!(call.finality, 2000);
    // Dust stays in the treasury.
    assert_eq!(TokenClient::new(&t.e, &t.usdc).balance(&t.id), 96 * USDC);
}

#[test]
fn pause_blocks_agents_but_not_owner_withdrawal() {
    let t = setup();
    let approved = t.c.propose(&t.agent, &local_input(&t, 2 * USDC));
    t.c.pause();
    let p = t.c.propose(&t.agent, &local_input(&t, 2 * USDC));
    assert_eq!(p.reject, Reject::Paused);
    let ex = t.c.execute(&t.agent, &approved.id);
    assert_eq!((ex.status, ex.reject), (Status::Rejected, Reject::Paused));
    t.c.withdraw(&t.owner, &(10 * USDC));
    assert_eq!(TokenClient::new(&t.e, &t.usdc).balance(&t.owner), 10 * USDC);
    t.c.unpause();
    assert!(!t.c.paused());
}

#[test]
fn expired_proposal_cannot_execute() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.e.ledger().set_timestamp(1_800_000_000 + 3601);
    t.c.approve(&p.id); // approval after expiry marks it expired
    let p = t.c.proposal(&p.id).unwrap();
    assert_eq!(p.status, Status::Expired);
    assert!(t.c.try_execute(&t.agent, &p.id).is_err());
}

#[test]
fn tightened_policy_applies_at_execution() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.c.approve(&p.id);
    let mut pol = t.c.policy();
    pol.max_per_tx = 6 * USDC;
    pol.approval_threshold = 5 * USDC;
    t.c.set_policy(&pol);
    let ex = t.c.execute(&t.agent, &p.id);
    assert_eq!((ex.status, ex.reject), (Status::Rejected, Reject::CapPerTx));
}

#[test]
fn lowered_threshold_requires_fresh_owner_approval() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 4 * USDC));
    assert_eq!(p.status, Status::Approved);
    let mut pol = t.c.policy();
    pol.approval_threshold = 2 * USDC;
    t.c.set_policy(&pol);
    let ex = t.c.execute(&t.agent, &p.id);
    assert_eq!(ex.status, Status::AwaitingApproval);
}

#[test]
fn removed_recipient_blocks_execution() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 3 * USDC));
    t.c.set_recipient(&Recipient::Remote(6, t.base_rcpt.clone()), &false);
    let ex = t.c.execute(&t.agent, &p.id);
    assert_eq!(ex.reject, Reject::Recipient);
}

#[test]
fn min_interval_between_executions() {
    let t = setup();
    let mut pol = t.c.policy();
    pol.min_interval_secs = 600;
    t.c.set_policy(&pol);
    let a = t.c.propose(&t.agent, &local_input(&t, USDC));
    let b = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.execute(&t.agent, &a.id);
    assert_eq!(t.c.execute(&t.agent, &b.id).reject, Reject::Interval);
}

// ---------------------------------------------------------------- permissions
#[test]
fn only_registered_agents_can_propose() {
    let t = setup();
    let stranger = Address::generate(&t.e);
    let err = t.c.try_propose(&stranger, &base_input(&t, USDC)).unwrap_err().unwrap();
    assert_eq!(err, Error::NotAgent.into());
    t.c.set_agent(&t.agent, &false);
    assert!(t.c.try_propose(&t.agent, &base_input(&t, USDC)).is_err());
}

#[test]
fn another_agent_cannot_execute_or_cancel() {
    let t = setup();
    let other = Address::generate(&t.e);
    t.c.set_agent(&other, &true);
    let p = t.c.propose(&t.agent, &base_input(&t, USDC));
    assert_eq!(t.c.try_execute(&other, &p.id).unwrap_err().unwrap(), Error::Unauthorized.into());
    assert_eq!(t.c.try_cancel(&other, &p.id).unwrap_err().unwrap(), Error::Unauthorized.into());
    t.c.cancel(&t.agent, &p.id);
    assert_eq!(t.c.proposal(&p.id).unwrap().status, Status::Cancelled);
}

#[test]
fn owner_actions_require_owner_signature() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.c.approve(&p.id);
    let auths = t.e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, t.owner);
    t.c.pause();
    assert_eq!(t.e.auths()[0].0, t.owner);
}

#[test]
fn owner_actions_fail_without_auth() {
    let t = setup();
    t.e.set_auths(&[]);
    assert!(t.c.try_pause().is_err());
    assert!(t.c.try_withdraw(&t.owner, &USDC).is_err());
    assert!(t.c.try_set_policy(&t.c.policy()).is_err());
}

#[test]
fn invalid_policy_is_refused() {
    let t = setup();
    let mut pol = t.c.policy();
    pol.approval_threshold = 20 * USDC; // > max_per_tx
    assert_eq!(t.c.try_set_policy(&pol).unwrap_err().unwrap(), Error::InvalidPolicy.into());
    let mut pol = t.c.policy();
    pol.daily_limit = USDC; // < max_per_tx
    assert!(t.c.try_set_policy(&pol).is_err());
}

#[test]
fn owner_rejection_is_final() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.c.reject(&p.id);
    let p = t.c.proposal(&p.id).unwrap();
    assert_eq!((p.status, p.reject), (Status::Rejected, Reject::Owner));
    assert!(t.c.try_approve(&p.id).is_err());
    assert!(t.c.try_execute(&t.agent, &p.id).is_err());
}
