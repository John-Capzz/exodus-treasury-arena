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

// ================================================================ review additions
// Added by the contract review (docs/contract-review.md). Each test pins down one
// authorization rule, state transition or policy edge of the deployed logic.

use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
use soroban_sdk::{testutils::storage::Persistent as _, IntoVal, Val};

/// Run `f` with only `who` having signed an invocation of `fn_name(args)` on the treasury.
/// Restores `mock_all_auths` afterwards.
fn signed_only_by<R>(t: &T, who: &Address, fn_name: &str, args: soroban_sdk::Vec<Val>, f: impl FnOnce() -> R) -> R {
    t.e.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke { contract: &t.id, fn_name, args, sub_invokes: &[] },
    }]);
    let r = f();
    t.e.mock_all_auths();
    r
}

#[test]
fn non_owner_cannot_call_any_owner_function() {
    let t = setup();
    let mallory = Address::generate(&t.e);
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    let pol = t.c.policy();
    let rcpt = Recipient::Stellar(mallory.clone());
    // Each owner function signed by an attacker (and by the registered agent) must fail.
    for who in [mallory.clone(), t.agent.clone()] {
        assert!(signed_only_by(&t, &who, "approve", (p.id,).into_val(&t.e), || t.c.try_approve(&p.id)).is_err());
        assert!(signed_only_by(&t, &who, "reject", (p.id,).into_val(&t.e), || t.c.try_reject(&p.id)).is_err());
        assert!(signed_only_by(&t, &who, "pause", ().into_val(&t.e), || t.c.try_pause()).is_err());
        assert!(signed_only_by(&t, &who, "unpause", ().into_val(&t.e), || t.c.try_unpause()).is_err());
        assert!(signed_only_by(&t, &who, "set_policy", (pol.clone(),).into_val(&t.e), || t.c.try_set_policy(&pol)).is_err());
        assert!(signed_only_by(&t, &who, "set_agent", (who.clone(), true).into_val(&t.e), || t.c.try_set_agent(&who, &true)).is_err());
        assert!(signed_only_by(&t, &who, "set_recipient", (rcpt.clone(), true).into_val(&t.e), || t.c.try_set_recipient(&rcpt, &true)).is_err());
        assert!(signed_only_by(&t, &who, "withdraw", (who.clone(), USDC).into_val(&t.e), || t.c.try_withdraw(&who, &USDC)).is_err());
    }
    // Nothing changed.
    assert_eq!(t.c.proposal(&p.id).unwrap().status, Status::AwaitingApproval);
    assert!(!t.c.paused());
    assert_eq!(t.c.balance(), 100 * USDC);
    assert!(!t.c.recipients().contains((rcpt, true)));
    assert!(!t.c.agents().contains((mallory.clone(), true)));
    // Sanity: the owner's own signature is accepted for the same call.
    signed_only_by(&t, &t.owner, "approve", (p.id,).into_val(&t.e), || t.c.approve(&p.id));
    assert_eq!(t.c.proposal(&p.id).unwrap().status, Status::Approved);
}

#[test]
fn propose_requires_the_agents_own_signature() {
    let t = setup();
    let mallory = Address::generate(&t.e);
    let input = base_input(&t, USDC);
    // Mallory signs, but names the registered agent as proposer.
    let r = signed_only_by(&t, &mallory, "propose", (t.agent.clone(), input.clone()).into_val(&t.e), || t.c.try_propose(&t.agent, &input));
    assert!(r.is_err());
    // Even the owner cannot propose on behalf of an agent.
    let r = signed_only_by(&t, &t.owner, "propose", (t.agent.clone(), input.clone()).into_val(&t.e), || t.c.try_propose(&t.agent, &input));
    assert!(r.is_err());
    // The owner itself is not an agent unless registered.
    assert_eq!(t.c.try_propose(&t.owner, &input).unwrap_err().unwrap(), Error::NotAgent.into());
    assert_eq!(t.c.next_id(), 1);
}

#[test]
fn execute_and_cancel_require_the_callers_signature() {
    let t = setup();
    let mallory = Address::generate(&t.e);
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    // Mallory claims to be the agent / owner without their signature.
    assert!(signed_only_by(&t, &mallory, "execute", (t.agent.clone(), p.id).into_val(&t.e), || t.c.try_execute(&t.agent, &p.id)).is_err());
    assert!(signed_only_by(&t, &mallory, "execute", (t.owner.clone(), p.id).into_val(&t.e), || t.c.try_execute(&t.owner, &p.id)).is_err());
    assert!(signed_only_by(&t, &mallory, "cancel", (t.agent.clone(), p.id).into_val(&t.e), || t.c.try_cancel(&t.agent, &p.id)).is_err());
    // Mallory signing as herself is simply not authorised.
    let r = signed_only_by(&t, &mallory, "execute", (mallory.clone(), p.id).into_val(&t.e), || t.c.try_execute(&mallory, &p.id));
    assert_eq!(r.unwrap_err().unwrap(), Error::Unauthorized.into());
    assert_eq!(t.c.proposal(&p.id).unwrap().status, Status::Approved);
    assert_eq!(t.c.balance(), 100 * USDC);
}

#[test]
fn invalid_amounts_are_rejected_not_panicking() {
    let t = setup();
    for amount in [0, -1, -10 * USDC, i128::MIN] {
        let p = t.c.propose(&t.agent, &local_input(&t, amount));
        assert_eq!((p.status, p.reject), (Status::Rejected, Reject::Amount), "local amount {amount}");
        let p = t.c.propose(&t.agent, &base_input(&t, amount));
        assert_eq!((p.status, p.reject), (Status::Rejected, Reject::Amount), "cctp amount {amount}");
    }
    // A local transfer may move a single stroop; a CCTP burn needs >= 10.
    assert_eq!(t.c.propose(&t.agent, &local_input(&t, 1)).status, Status::Approved);
    assert_eq!(t.c.propose(&t.agent, &base_input(&t, 10)).status, Status::Approved);
    // Negative fee.
    let p = t.c.propose(&t.agent, &ProposalInput { max_fee: -1, ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Fee);
    // Owner withdrawal of zero / negative.
    assert_eq!(t.c.try_withdraw(&t.owner, &0).unwrap_err().unwrap(), Error::InvalidAmount.into());
    assert_eq!(t.c.try_withdraw(&t.owner, &-1).unwrap_err().unwrap(), Error::InvalidAmount.into());
}

#[test]
fn guardian_rule_order_and_remaining_reasons() {
    let t = setup();
    let other_asset = t.e.register_stellar_asset_contract_v2(Address::generate(&t.e)).address();
    // Wrong source domain wins over everything else.
    let p = t.c.propose(&t.agent, &ProposalInput { source_domain: 6, asset: other_asset.clone(), ..base_input(&t, -5) });
    assert_eq!(p.reject, Reject::SourceChain);
    // Asset before amount.
    let p = t.c.propose(&t.agent, &ProposalInput { asset: other_asset, ..base_input(&t, -5) });
    assert_eq!(p.reject, Reject::Asset);
    // Per-tx cap before daily cap / destination.
    let p = t.c.propose(&t.agent, &ProposalInput { dest_domain: 0, ..base_input(&t, 11 * USDC) });
    assert_eq!(p.reject, Reject::CapPerTx);
    // Exactly max_per_tx is allowed (needs approval: above threshold).
    assert_eq!(t.c.propose(&t.agent, &base_input(&t, 10 * USDC)).status, Status::AwaitingApproval);
    // Exactly the threshold is auto-approved (threshold is strict ">").
    assert_eq!(t.c.propose(&t.agent, &base_input(&t, 5 * USDC)).status, Status::Approved);
    // Fee above the policy fee cap.
    let mut pol = t.c.policy();
    pol.max_fee = 100;
    t.c.set_policy(&pol);
    let p = t.c.propose(&t.agent, &ProposalInput { max_fee: 101, ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Fee);
    // Interval is only evaluated at execution (dry-run `check` uses execution rules).
    pol.min_interval_secs = 600;
    t.c.set_policy(&pol);
    t.c.execute(&t.agent, &t.c.propose(&t.agent, &local_input(&t, USDC)).id);
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    assert_eq!(p.status, Status::Approved); // propose ignores the interval
    assert_eq!(t.c.check(&local_input(&t, USDC)), Reject::Interval);
    t.e.ledger().set_timestamp(1_800_000_000 + 600);
    assert_eq!(t.c.check(&local_input(&t, USDC)), Reject::None);
    assert_eq!(t.c.execute(&t.agent, &p.id).status, Status::Executed);
}

#[test]
fn fee_guard_is_stricter_than_cctp() {
    // The Guardian requires max_fee * 10 < amount. With max_fee in 7-decimal local
    // units (docs/cctp-integration-research.md) this caps the fee below 10% of the
    // amount, which is stricter than CCTP's own canonical check: safe, never reverts.
    let t = setup();
    let mut pol = t.c.policy();
    pol.max_fee = USDC;
    t.c.set_policy(&pol);
    let p = t.c.propose(&t.agent, &ProposalInput { max_fee: USDC / 10, ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Fee);
    let p = t.c.propose(&t.agent, &ProposalInput { max_fee: USDC / 10 - 1, ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::None);
    // A fee is never allowed on a local transfer beyond the policy cap, but a local
    // transfer ignores max_fee otherwise (no CCTP call).
    let p = t.c.propose(&t.agent, &ProposalInput { max_fee: USDC, ..local_input(&t, USDC) });
    assert_eq!(p.reject, Reject::None);
}

#[test]
fn recipient_and_destination_mismatches_are_rejected() {
    let t = setup();
    let other = BytesN::from_array(&t.e, &[5u8; 32]);
    // A Remote recipient registered for domain 5 cannot be used for a domain-6 burn.
    t.c.set_recipient(&Recipient::Remote(5, other.clone()), &true);
    let p = t.c.propose(&t.agent, &ProposalInput { recipient: Recipient::Remote(5, other.clone()), ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Recipient);
    // And domain 5 itself is not an allowed destination.
    let p = t.c.propose(&t.agent, &ProposalInput { dest_domain: 5, recipient: Recipient::Remote(5, other), ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Destination);
    // A Remote recipient with a Stellar (27) destination.
    let p = t.c.propose(&t.agent, &ProposalInput { dest_domain: 27, ..base_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Recipient);
    // A Stellar recipient with a remote destination (already in every_policy_rule_rejects), and
    // a non-allowlisted Stellar recipient.
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    assert_eq!(p.reject, Reject::None);
    let p = t.c.propose(&t.agent, &ProposalInput { recipient: Recipient::Stellar(Address::generate(&t.e)), ..local_input(&t, USDC) });
    assert_eq!(p.reject, Reject::Recipient);
    // A Remote recipient on the Stellar domain can never be allowlisted.
    let r = t.c.try_set_recipient(&Recipient::Remote(27, BytesN::from_array(&t.e, &[1u8; 32])), &true);
    assert_eq!(r.unwrap_err().unwrap(), Error::InvalidRecipient.into());
}

#[test]
fn daily_cap_is_rechecked_at_execution_for_preapproved_proposals() {
    let t = setup();
    // Six auto-approved 5 USDC proposals (30 USDC) against a 25 USDC daily limit:
    // each passes at propose time because nothing has been spent yet.
    let ids: std::vec::Vec<u64> = (0..6).map(|_| {
        let p = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
        assert_eq!(p.status, Status::Approved);
        p.id
    }).collect();
    for id in &ids[..5] {
        assert_eq!(t.c.execute(&t.agent, id).status, Status::Executed);
    }
    assert_eq!(t.c.spent_today(), 25 * USDC);
    let ex = t.c.execute(&t.agent, &ids[5]);
    assert_eq!((ex.status, ex.reject), (Status::Rejected, Reject::CapDaily));
    assert_eq!(TokenClient::new(&t.e, &t.usdc).balance(&t.local_rcpt), 25 * USDC);
    // A rejected proposal is terminal, even after the day rolls over.
    t.e.ledger().set_timestamp(1_800_000_000 + 86_400);
    assert_eq!(t.c.try_execute(&t.agent, &ids[5]).unwrap_err().unwrap(), Error::InvalidState.into());
}

#[test]
fn daily_window_is_a_fixed_utc_day() {
    let t = setup();
    // 1_800_000_000 = day 20833 + 28_800 s. Move to one second before midnight UTC.
    let midnight = (1_800_000_000u64 / 86_400 + 1) * 86_400;
    t.e.ledger().set_timestamp(midnight - 1);
    for _ in 0..3 {
        let p = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
        t.c.execute(&t.agent, &p.id);
    }
    let a = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
    let b = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
    t.c.execute(&t.agent, &a.id);
    t.c.execute(&t.agent, &b.id);
    assert_eq!(t.c.spent_today(), 25 * USDC);
    assert_eq!(t.c.check(&local_input(&t, 1)), Reject::CapDaily);
    // One second later a fresh budget is available: the cap is per calendar day,
    // not a rolling 24h window (documented as finding T-06).
    t.e.ledger().set_timestamp(midnight);
    assert_eq!(t.c.spent_today(), 0);
    let p = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
    assert_eq!(t.c.execute(&t.agent, &p.id).status, Status::Executed);
    assert_eq!(t.c.spent_today(), 5 * USDC);
}

#[test]
fn proposed_before_midnight_counts_on_execution_day() {
    let t = setup();
    let midnight = (1_800_000_000u64 / 86_400 + 1) * 86_400;
    t.e.ledger().set_timestamp(midnight - 10);
    let p = t.c.propose(&t.agent, &local_input(&t, 5 * USDC));
    t.e.ledger().set_timestamp(midnight + 10);
    t.c.execute(&t.agent, &p.id);
    assert_eq!(t.c.spent_today(), 5 * USDC);
    t.e.ledger().set_timestamp(midnight - 10);
    assert_eq!(t.c.spent_today(), 0);
}

#[test]
fn absurd_policy_limits_fail_closed_on_overflow() {
    // With i128::MAX caps, spent_today + amount overflows. overflow-checks are on in
    // the release profile and in tests, so the call aborts (no state change) instead
    // of wrapping into an approval.
    let t = setup();
    let mut pol = t.c.policy();
    pol.max_per_tx = i128::MAX;
    pol.daily_limit = i128::MAX;
    pol.approval_threshold = i128::MAX;
    t.c.set_policy(&pol);
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.execute(&t.agent, &p.id);
    let next = t.c.next_id();
    assert!(t.c.try_propose(&t.agent, &local_input(&t, i128::MAX)).is_err());
    assert_eq!(t.c.next_id(), next);
    assert_eq!(t.c.spent_today(), USDC);
}

#[test]
fn invalid_approval_and_rejection_transitions() {
    let t = setup();
    // Double approve.
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.c.approve(&p.id);
    assert_eq!(t.c.try_approve(&p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    // Approving an auto-approved proposal.
    let auto = t.c.propose(&t.agent, &base_input(&t, USDC));
    assert_eq!(t.c.try_approve(&auto.id).unwrap_err().unwrap(), Error::InvalidState.into());
    // Approving a Guardian-rejected proposal cannot resurrect it.
    let bad = t.c.propose(&t.agent, &base_input(&t, 50 * USDC));
    assert_eq!(bad.status, Status::Rejected);
    assert_eq!(t.c.try_approve(&bad.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_reject(&bad.id).unwrap_err().unwrap(), Error::InvalidState.into());
    // Cancelled proposals cannot be approved, rejected or executed.
    let c = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.c.cancel(&t.agent, &c.id);
    assert_eq!(t.c.try_approve(&c.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_reject(&c.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_cancel(&t.agent, &c.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_execute(&t.agent, &c.id).unwrap_err().unwrap(), Error::InvalidState.into());
    // The owner may reject an already-approved proposal before execution.
    t.c.reject(&p.id);
    assert_eq!(t.c.proposal(&p.id).unwrap().reject, Reject::Owner);
    assert_eq!(t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    // Unknown ids.
    assert_eq!(t.c.try_approve(&999).unwrap_err().unwrap(), Error::ProposalNotFound.into());
    assert_eq!(t.c.try_reject(&999).unwrap_err().unwrap(), Error::ProposalNotFound.into());
    assert_eq!(t.c.try_execute(&t.agent, &999).unwrap_err().unwrap(), Error::ProposalNotFound.into());
    assert_eq!(t.c.try_cancel(&t.agent, &999).unwrap_err().unwrap(), Error::ProposalNotFound.into());
    assert!(t.c.proposal(&999).is_none());
}

#[test]
fn executed_proposal_cannot_be_replayed_rejected_or_cancelled() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 3 * USDC));
    t.c.execute(&t.agent, &p.id);
    assert_eq!(t.c.balance(), 97 * USDC);
    // Replay by the agent and by the owner.
    assert_eq!(t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap(), Error::AlreadyExecuted.into());
    assert_eq!(t.c.try_execute(&t.owner, &p.id).unwrap_err().unwrap(), Error::AlreadyExecuted.into());
    assert_eq!(t.c.try_reject(&p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_approve(&p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_cancel(&t.agent, &p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.balance(), 97 * USDC);
    assert_eq!(t.c.spent_today(), 3 * USDC);
    // Re-proposing identical input creates a *new* id that is checked again.
    let again = t.c.propose(&t.agent, &base_input(&t, 3 * USDC));
    assert_ne!(again.id, p.id);
}

#[test]
fn auto_approved_proposal_expires_at_execution() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    let q = t.c.propose(&t.agent, &local_input(&t, USDC));
    // Exactly at expires_at a proposal is still executable.
    t.e.ledger().set_timestamp(p.expires_at);
    assert_eq!(t.c.execute(&t.agent, &p.id).status, Status::Executed);
    // One second later it has expired.
    t.e.ledger().set_timestamp(q.expires_at + 1);
    let ex = t.c.execute(&t.agent, &q.id);
    assert_eq!((ex.status, ex.reject), (Status::Expired, Reject::Expired));
    assert_eq!(t.c.proposal(&q.id).unwrap().status, Status::Expired);
    assert_eq!(t.c.try_execute(&t.agent, &q.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_cancel(&t.agent, &q.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.try_approve(&q.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.balance(), 99 * USDC);
}

#[test]
fn owner_approved_proposal_expires_at_execution() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, 8 * USDC));
    t.c.approve(&p.id);
    t.e.ledger().set_timestamp(p.expires_at + 1);
    assert_eq!(t.c.execute(&t.agent, &p.id).status, Status::Expired);
    assert_eq!(t.c.balance(), 100 * USDC);
}

#[test]
#[ignore = "BUG(T-09, Info): approve() on an expired proposal stores reject=None while its event says Reject::Expired — fix requires redeploy, pending lead/user decision"]
fn approve_after_expiry_records_expired_reason() {
    let t = setup();
    let p = t.c.propose(&t.agent, &base_input(&t, 8 * USDC));
    t.e.ledger().set_timestamp(p.expires_at + 1);
    t.c.approve(&p.id);
    let p = t.c.proposal(&p.id).unwrap();
    assert_eq!((p.status, p.reject), (Status::Expired, Reject::Expired));
}

#[test]
fn paused_rejection_is_terminal_after_unpause() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.pause();
    assert_eq!(t.c.check(&local_input(&t, USDC)), Reject::Paused);
    let ex = t.c.execute(&t.agent, &p.id);
    assert_eq!(ex.reject, Reject::Paused);
    // Owner execution is also blocked while paused.
    let q = t.c.propose(&t.agent, &local_input(&t, USDC));
    assert_eq!(q.reject, Reject::Paused);
    t.c.unpause();
    // The proposal stays Rejected: a fresh proposal is required (finding T-05).
    assert_eq!(t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    assert_eq!(t.c.balance(), 100 * USDC);
}

#[test]
fn owner_execution_is_also_guarded_while_paused() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.pause();
    let ex = t.c.execute(&t.owner, &p.id);
    assert_eq!((ex.status, ex.reject), (Status::Rejected, Reject::Paused));
    assert_eq!(t.c.balance(), 100 * USDC);
}

#[test]
fn deactivated_agent_cannot_execute_but_owner_can() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.set_agent(&t.agent, &false);
    assert_eq!(t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap(), Error::NotAgent.into());
    // The deactivated agent can still cancel its own pending proposal; the owner can execute.
    assert_eq!(t.c.execute(&t.owner, &p.id).status, Status::Executed);
    // The owner is not an agent and cannot propose.
    assert_eq!(t.c.try_propose(&t.owner, &local_input(&t, USDC)).unwrap_err().unwrap(), Error::NotAgent.into());
}

#[test]
fn cctp_allowance_is_fully_consumed_and_dust_counts_toward_daily_spend() {
    let t = setup();
    let amount = 2 * USDC + 9;
    let p = t.c.propose(&t.agent, &base_input(&t, amount));
    let ex = t.c.execute(&t.agent, &p.id);
    assert_eq!(ex.status, Status::Executed);
    let tok = TokenClient::new(&t.e, &t.usdc);
    // No residual allowance is left for the TokenMessengerMinter.
    assert_eq!(tok.allowance(&t.id, &t.tmm), 0);
    assert_eq!(MockTmmClient::new(&t.e, &t.tmm).last().unwrap().amount, 2 * USDC);
    assert_eq!(tok.balance(&t.id), 100 * USDC - 2 * USDC);
    // The full requested amount (incl. 9 stroops dust that stayed home) is charged
    // to the daily budget: conservative by < 10 stroops (finding T-10).
    assert_eq!(t.c.spent_today(), amount);
}

#[test]
fn raised_threshold_does_not_auto_approve_pending_proposal() {
    let t = setup();
    let p = t.c.propose(&t.agent, &local_input(&t, 8 * USDC));
    assert_eq!(p.status, Status::AwaitingApproval);
    let mut pol = t.c.policy();
    pol.approval_threshold = 10 * USDC;
    t.c.set_policy(&pol);
    assert_eq!(t.c.try_execute(&t.agent, &p.id).unwrap_err().unwrap(), Error::InvalidState.into());
    t.c.approve(&p.id);
    assert_eq!(t.c.execute(&t.agent, &p.id).status, Status::Executed);
}

#[test]
fn withdraw_is_bounded_by_balance_and_pays_only_usdc() {
    let t = setup();
    assert!(t.c.try_withdraw(&t.owner, &(101 * USDC)).is_err());
    t.c.withdraw(&t.owner, &(100 * USDC));
    assert_eq!(t.c.balance(), 0);
    // Approved proposals then fail closed on Balance at execution.
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    assert_eq!(p.reject, Reject::Balance);
}

#[test]
fn allowlist_entries_are_not_ttl_bumped_by_use() {
    // Agent / recipient flags are persistent entries whose TTL is only extended by
    // set_agent / set_recipient. propose/execute do not bump them (finding T-07).
    let t = setup();
    let ttl = |k: DataKey| t.e.as_contract(&t.id, || t.e.storage().persistent().get_ttl(&k));
    let agent_ttl = ttl(DataKey::Agent(t.agent.clone()));
    let rcpt_ttl = ttl(DataKey::Recipient(Recipient::Stellar(t.local_rcpt.clone())));
    t.e.ledger().set_sequence_number(t.e.ledger().sequence() + 1_000);
    let p = t.c.propose(&t.agent, &local_input(&t, USDC));
    t.c.execute(&t.agent, &p.id);
    assert_eq!(ttl(DataKey::Agent(t.agent.clone())), agent_ttl - 1_000);
    assert_eq!(ttl(DataKey::Recipient(Recipient::Stellar(t.local_rcpt.clone()))), rcpt_ttl - 1_000);
    // A proposal itself is bumped on every save.
    assert!(ttl(DataKey::Proposal(p.id)) >= 259_200);
}
