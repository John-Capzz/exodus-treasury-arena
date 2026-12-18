//! ORBIT Treasury: holds USDC under a human-defined policy.
//!
//! The contract is the Guardian of record. Agents can only *propose*; every
//! proposal is checked against the owner's policy on-chain. Policy violations are
//! recorded as `Rejected` proposals (not panics), so every Guardian decision has
//! a transaction hash. Execution re-validates everything against the *current*
//! policy, marks the proposal `Executed` before any external call, then either
//! transfers USDC on Stellar or burns it through Circle CCTP with this contract
//! as the CCTP `caller` (proven on testnet in Phase 1).
#![no_std]

mod types;
#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    contract, contractclient, contractimpl, panic_with_error, token, Address, BytesN, Env, Vec,
};

/// Circle CCTP v2 TokenMessengerMinter (Stellar). Only the call ORBIT needs.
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

pub const STELLAR_DOMAIN: u32 = 27;
const DAY_SECS: u64 = 86_400;
const STANDARD_FINALITY: u32 = 2000;
const INSTANCE_BUMP: u32 = 120_960; // ~7 days of ledgers
const INSTANCE_THRESHOLD: u32 = 60_480;
const PERSIST_BUMP: u32 = 518_400; // ~30 days
const PERSIST_THRESHOLD: u32 = 259_200;

#[contract]
pub struct Treasury;

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

fn get_cfg(e: &Env) -> Config {
    e.storage()
        .instance()
        .get(&DataKey::Config)
        .unwrap_or_else(|| panic_with_error!(e, Error::NotInitialized))
}

fn get_policy(e: &Env) -> Policy {
    e.storage().instance().get(&DataKey::Policy).unwrap()
}

fn is_paused(e: &Env) -> bool {
    e.storage().instance().get(&DataKey::Paused).unwrap_or(false)
}

fn require_owner(e: &Env) -> Config {
    let cfg = get_cfg(e);
    cfg.owner.require_auth();
    cfg
}

fn is_agent(e: &Env, a: &Address) -> bool {
    e.storage().persistent().get(&DataKey::Agent(a.clone())).unwrap_or(false)
}

fn day_index(e: &Env) -> u64 {
    e.ledger().timestamp() / DAY_SECS
}

fn spent_today(e: &Env) -> i128 {
    e.storage().persistent().get(&DataKey::Spent(day_index(e))).unwrap_or(0)
}

fn recipient_allowed(e: &Env, r: &Recipient) -> bool {
    e.storage().persistent().get(&DataKey::Recipient(r.clone())).unwrap_or(false)
}

fn load_proposal(e: &Env, id: u64) -> Proposal {
    e.storage()
        .persistent()
        .get(&DataKey::Proposal(id))
        .unwrap_or_else(|| panic_with_error!(e, Error::ProposalNotFound))
}

fn save_proposal(e: &Env, p: &Proposal) {
    let k = DataKey::Proposal(p.id);
    e.storage().persistent().set(&k, p);
    e.storage().persistent().extend_ttl(&k, PERSIST_THRESHOLD, PERSIST_BUMP);
}

fn validate_policy(e: &Env, p: &Policy) {
    let ok = p.max_per_tx > 0
        && p.daily_limit >= p.max_per_tx
        && p.approval_threshold >= 0
        && p.approval_threshold <= p.max_per_tx
        && p.max_fee >= 0
        && p.proposal_ttl_secs > 0
        && !p.allowed_assets.is_empty();
    if !ok {
        panic_with_error!(e, Error::InvalidPolicy);
    }
}

fn recipient_matches_domain(r: &Recipient, domain: u32) -> bool {
    match r {
        Recipient::Stellar(_) => domain == STELLAR_DOMAIN,
        Recipient::Remote(d, _) => *d == domain && domain != STELLAR_DOMAIN,
    }
}

/// The Guardian rule set. Returns `Reject::None` when every rule passes.
/// Order matters: the first failing rule is the recorded reason.
fn guardian_check(e: &Env, input: &ProposalInput, at_execution: bool) -> Reject {
    let policy = get_policy(e);
    if is_paused(e) {
        return Reject::Paused;
    }
    if input.source_domain != STELLAR_DOMAIN {
        return Reject::SourceChain;
    }
    if !policy.allowed_assets.contains(&input.asset) {
        return Reject::Asset;
    }
    // CCTP burns whole 6-decimal units; dust below 10 stroops would burn nothing.
    let min_unit = if input.dest_domain == STELLAR_DOMAIN { 1 } else { 10 };
    if input.amount < min_unit {
        return Reject::Amount;
    }
    if input.amount > policy.max_per_tx {
        return Reject::CapPerTx;
    }
    if spent_today(e) + input.amount > policy.daily_limit {
        return Reject::CapDaily;
    }
    if !policy.allowed_domains.contains(input.dest_domain) {
        return Reject::Destination;
    }
    if !recipient_matches_domain(&input.recipient, input.dest_domain) || !recipient_allowed(e, &input.recipient) {
        return Reject::Recipient;
    }
    if input.max_fee < 0 || input.max_fee > policy.max_fee {
        return Reject::Fee;
    }
    if input.dest_domain != STELLAR_DOMAIN && input.max_fee * 10 >= input.amount {
        // CCTP requires canonical max_fee < canonical amount.
        return Reject::Fee;
    }
    let bal = token::TokenClient::new(e, &input.asset).balance(&e.current_contract_address());
    if bal < input.amount {
        return Reject::Balance;
    }
    if at_execution {
        let last: u64 = e.storage().instance().get(&DataKey::LastExec).unwrap_or(0);
        if last != 0 && e.ledger().timestamp() < last + policy.min_interval_secs {
            return Reject::Interval;
        }
    }
    Reject::None
}

#[contractimpl]
impl Treasury {
    /// Creates the treasury. `owner` is the human authority; `usdc` and `cctp_tmm`
    /// are the verified testnet SAC and Circle TokenMessengerMinter addresses.
    pub fn __constructor(e: Env, owner: Address, usdc: Address, cctp_tmm: Address, name: soroban_sdk::String, policy: Policy) {
        validate_policy(&e, &policy);
        let cfg = Config { owner: owner.clone(), usdc, cctp_tmm, name };
        e.storage().instance().set(&DataKey::Config, &cfg);
        e.storage().instance().set(&DataKey::Policy, &policy);
        e.storage().instance().set(&DataKey::PolicyVersion, &1u32);
        e.storage().instance().set(&DataKey::NextId, &1u64);
        e.storage().instance().set(&DataKey::Paused, &false);
        bump_instance(&e);
        TreasuryCreated { owner, policy_version: 1 }.publish(&e);
    }

    // ---------------------------------------------------------------- owner

    pub fn set_policy(e: Env, policy: Policy) -> u32 {
        require_owner(&e);
        validate_policy(&e, &policy);
        let v: u32 = e.storage().instance().get(&DataKey::PolicyVersion).unwrap_or(0) + 1;
        e.storage().instance().set(&DataKey::Policy, &policy);
        e.storage().instance().set(&DataKey::PolicyVersion, &v);
        bump_instance(&e);
        PolicySet { version: v, max_per_tx: policy.max_per_tx, daily_limit: policy.daily_limit, approval_threshold: policy.approval_threshold }.publish(&e);
        v
    }

    pub fn set_agent(e: Env, agent: Address, active: bool) {
        require_owner(&e);
        let k = DataKey::Agent(agent.clone());
        e.storage().persistent().set(&k, &active);
        e.storage().persistent().extend_ttl(&k, PERSIST_THRESHOLD, PERSIST_BUMP);
        let mut list: Vec<Address> = e.storage().instance().get(&DataKey::AgentList).unwrap_or(Vec::new(&e));
        if !list.contains(&agent) {
            list.push_back(agent.clone());
            e.storage().instance().set(&DataKey::AgentList, &list);
        }
        bump_instance(&e);
        AgentSet { agent, active }.publish(&e);
    }

    pub fn set_recipient(e: Env, recipient: Recipient, allowed: bool) {
        require_owner(&e);
        if let Recipient::Remote(d, _) = &recipient {
            if *d == STELLAR_DOMAIN {
                panic_with_error!(&e, Error::InvalidRecipient);
            }
        }
        let k = DataKey::Recipient(recipient.clone());
        e.storage().persistent().set(&k, &allowed);
        e.storage().persistent().extend_ttl(&k, PERSIST_THRESHOLD, PERSIST_BUMP);
        let mut list: Vec<Recipient> = e.storage().instance().get(&DataKey::RecipientList).unwrap_or(Vec::new(&e));
        if !list.contains(&recipient) {
            list.push_back(recipient.clone());
            e.storage().instance().set(&DataKey::RecipientList, &list);
        }
        bump_instance(&e);
        RecipientSet { recipient, allowed }.publish(&e);
    }

    /// Emergency stop: blocks propose and execute. Always available to the owner.
    pub fn pause(e: Env) {
        require_owner(&e);
        e.storage().instance().set(&DataKey::Paused, &true);
        bump_instance(&e);
        Paused { paused: true }.publish(&e);
    }

    pub fn unpause(e: Env) {
        require_owner(&e);
        e.storage().instance().set(&DataKey::Paused, &false);
        bump_instance(&e);
        Paused { paused: false }.publish(&e);
    }

    /// Owner withdrawal. Works while paused so the human never loses control.
    pub fn withdraw(e: Env, to: Address, amount: i128) {
        let cfg = require_owner(&e);
        if amount <= 0 {
            panic_with_error!(&e, Error::InvalidAmount);
        }
        token::TokenClient::new(&e, &cfg.usdc).transfer(&e.current_contract_address(), &to, &amount);
        bump_instance(&e);
        Withdrawn { to, amount }.publish(&e);
    }

    pub fn approve(e: Env, id: u64) {
        require_owner(&e);
        let mut p = load_proposal(&e, id);
        if p.status != Status::AwaitingApproval {
            panic_with_error!(&e, Error::InvalidState);
        }
        if e.ledger().timestamp() > p.expires_at {
            p.status = Status::Expired;
            save_proposal(&e, &p);
            ProposalStatus { id, status: Status::Expired, reject: Reject::Expired }.publish(&e);
            return;
        }
        p.status = Status::Approved;
        p.approved_at = e.ledger().timestamp();
        save_proposal(&e, &p);
        ProposalStatus { id, status: Status::Approved, reject: Reject::None }.publish(&e);
    }

    pub fn reject(e: Env, id: u64) {
        require_owner(&e);
        let mut p = load_proposal(&e, id);
        if p.status != Status::AwaitingApproval && p.status != Status::Approved {
            panic_with_error!(&e, Error::InvalidState);
        }
        p.status = Status::Rejected;
        p.reject = Reject::Owner;
        save_proposal(&e, &p);
        ProposalStatus { id, status: Status::Rejected, reject: Reject::Owner }.publish(&e);
    }

    // ---------------------------------------------------------------- agents

    /// Submit a proposal. Never panics on a policy violation: the proposal is
    /// stored as `Rejected` with the first failing rule, giving on-chain evidence.
    pub fn propose(e: Env, agent: Address, input: ProposalInput) -> Proposal {
        agent.require_auth();
        if !is_agent(&e, &agent) {
            panic_with_error!(&e, Error::NotAgent);
        }
        let policy = get_policy(&e);
        let id: u64 = e.storage().instance().get(&DataKey::NextId).unwrap_or(1);
        e.storage().instance().set(&DataKey::NextId, &(id + 1));
        let now = e.ledger().timestamp();
        let verdict = guardian_check(&e, &input, false);
        let status = if verdict != Reject::None {
            Status::Rejected
        } else if input.amount > policy.approval_threshold {
            Status::AwaitingApproval
        } else {
            Status::Approved
        };
        let p = Proposal {
            id,
            agent: agent.clone(),
            input,
            policy_version: e.storage().instance().get(&DataKey::PolicyVersion).unwrap_or(1),
            created_at: now,
            expires_at: now + policy.proposal_ttl_secs,
            approved_at: if status == Status::Approved { now } else { 0 },
            executed_at: 0,
            status: status.clone(),
            reject: verdict.clone(),
            needs_owner: status == Status::AwaitingApproval,
        };
        save_proposal(&e, &p);
        bump_instance(&e);
        ProposalCreated {
            id,
            agent,
            status,
            reject: verdict,
            amount: p.input.amount,
            dest_domain: p.input.dest_domain,
            mission_id: p.input.mission_id,
            signal_ref: p.input.signal_ref,
        }
        .publish(&e);
        p
    }

    /// Execute an approved proposal. Callable by the proposing agent or the owner.
    /// Parameters come only from the stored proposal, so execution can never differ
    /// from what was approved.
    pub fn execute(e: Env, caller: Address, id: u64) -> Proposal {
        caller.require_auth();
        let cfg = get_cfg(&e);
        let mut p = load_proposal(&e, id);
        if caller != cfg.owner && caller != p.agent {
            panic_with_error!(&e, Error::Unauthorized);
        }
        if !is_agent(&e, &p.agent) && caller != cfg.owner {
            panic_with_error!(&e, Error::NotAgent);
        }
        if p.status == Status::Executed {
            panic_with_error!(&e, Error::AlreadyExecuted);
        }
        if p.status != Status::Approved {
            panic_with_error!(&e, Error::InvalidState);
        }
        let now = e.ledger().timestamp();
        if now > p.expires_at {
            p.status = Status::Expired;
            p.reject = Reject::Expired;
            save_proposal(&e, &p);
            ProposalStatus { id, status: Status::Expired, reject: Reject::Expired }.publish(&e);
            return p;
        }
        // Re-run the Guardian against the current policy, pause flag, balance and limits.
        let verdict = guardian_check(&e, &p.input, true);
        if verdict != Reject::None {
            p.status = Status::Rejected;
            p.reject = verdict.clone();
            save_proposal(&e, &p);
            ProposalStatus { id, status: Status::Rejected, reject: verdict }.publish(&e);
            return p;
        }
        // Approval threshold may have tightened since approval was automatic.
        let policy = get_policy(&e);
        if !p.needs_owner && p.input.amount > policy.approval_threshold {
            p.status = Status::AwaitingApproval;
            p.needs_owner = true;
            save_proposal(&e, &p);
            ProposalStatus { id, status: Status::AwaitingApproval, reject: Reject::None }.publish(&e);
            return p;
        }

        // Effects before interactions.
        p.status = Status::Executed;
        p.executed_at = now;
        save_proposal(&e, &p);
        let day = DataKey::Spent(day_index(&e));
        let spent: i128 = e.storage().persistent().get(&day).unwrap_or(0);
        e.storage().persistent().set(&day, &(spent + p.input.amount));
        e.storage().persistent().extend_ttl(&day, PERSIST_THRESHOLD, PERSIST_BUMP);
        e.storage().instance().set(&DataKey::LastExec, &now);
        bump_instance(&e);

        let me = e.current_contract_address();
        let usdc = token::TokenClient::new(&e, &p.input.asset);
        match &p.input.recipient {
            Recipient::Stellar(to) => {
                usdc.transfer(&me, to, &p.input.amount);
                Executed { id, kind: ExecKind::LocalTransfer, amount: p.input.amount, burned: 0, dest_domain: STELLAR_DOMAIN }.publish(&e);
            }
            Recipient::Remote(domain, mint_recipient) => {
                let burned = p.input.amount - p.input.amount % 10;
                usdc.approve(&me, &cfg.cctp_tmm, &burned, &(e.ledger().sequence() + 100));
                TokenMessengerMinterClient::new(&e, &cfg.cctp_tmm).deposit_for_burn(
                    &me,
                    &burned,
                    domain,
                    mint_recipient,
                    &p.input.asset,
                    &BytesN::from_array(&e, &[0u8; 32]),
                    &p.input.max_fee,
                    &STANDARD_FINALITY,
                );
                Executed { id, kind: ExecKind::CctpBurn, amount: p.input.amount, burned, dest_domain: *domain }.publish(&e);
            }
        }
        p
    }

    /// The proposing agent or the owner may cancel a proposal that has not executed.
    pub fn cancel(e: Env, caller: Address, id: u64) {
        caller.require_auth();
        let cfg = get_cfg(&e);
        let mut p = load_proposal(&e, id);
        if caller != cfg.owner && caller != p.agent {
            panic_with_error!(&e, Error::Unauthorized);
        }
        if p.status != Status::AwaitingApproval && p.status != Status::Approved {
            panic_with_error!(&e, Error::InvalidState);
        }
        p.status = Status::Cancelled;
        save_proposal(&e, &p);
        ProposalStatus { id, status: Status::Cancelled, reject: Reject::None }.publish(&e);
    }

    // ---------------------------------------------------------------- views

    /// Dry-run of the Guardian (no state change). Used for advisory pre-checks.
    pub fn check(e: Env, input: ProposalInput) -> Reject {
        guardian_check(&e, &input, true)
    }

    pub fn config(e: Env) -> Config {
        get_cfg(&e)
    }
    pub fn policy(e: Env) -> Policy {
        get_policy(&e)
    }
    pub fn policy_version(e: Env) -> u32 {
        e.storage().instance().get(&DataKey::PolicyVersion).unwrap_or(0)
    }
    pub fn paused(e: Env) -> bool {
        is_paused(&e)
    }
    pub fn spent_today(e: Env) -> i128 {
        spent_today(&e)
    }
    pub fn proposal(e: Env, id: u64) -> Option<Proposal> {
        e.storage().persistent().get(&DataKey::Proposal(id))
    }
    pub fn next_id(e: Env) -> u64 {
        e.storage().instance().get(&DataKey::NextId).unwrap_or(1)
    }
    pub fn agents(e: Env) -> Vec<(Address, bool)> {
        let list: Vec<Address> = e.storage().instance().get(&DataKey::AgentList).unwrap_or(Vec::new(&e));
        let mut out = Vec::new(&e);
        for a in list.iter() {
            let active = is_agent(&e, &a);
            out.push_back((a, active));
        }
        out
    }
    pub fn recipients(e: Env) -> Vec<(Recipient, bool)> {
        let list: Vec<Recipient> = e.storage().instance().get(&DataKey::RecipientList).unwrap_or(Vec::new(&e));
        let mut out = Vec::new(&e);
        for r in list.iter() {
            let ok = recipient_allowed(&e, &r);
            out.push_back((r, ok));
        }
        out
    }
    pub fn balance(e: Env) -> i128 {
        let cfg = get_cfg(&e);
        token::TokenClient::new(&e, &cfg.usdc).balance(&e.current_contract_address())
    }
}
