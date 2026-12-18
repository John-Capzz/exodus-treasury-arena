use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, String, Vec};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub owner: Address,
    pub usdc: Address,
    pub cctp_tmm: Address,
    pub name: String,
}

/// Owner-defined boundaries. Amounts are USDC stroops (7 decimals).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub max_per_tx: i128,
    pub daily_limit: i128,
    /// Amounts strictly above this need the owner's approval.
    pub approval_threshold: i128,
    pub allowed_assets: Vec<Address>,
    /// CCTP domain ids. 27 = Stellar (local transfer), 6 = Base Sepolia.
    pub allowed_domains: Vec<u32>,
    pub min_interval_secs: u64,
    /// Max CCTP fee (stroops). 0 = Standard transfers only.
    pub max_fee: i128,
    pub proposal_ttl_secs: u64,
}

/// Destination of a treasury action.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Recipient {
    /// A Stellar account or contract (local USDC transfer).
    Stellar(Address),
    /// A CCTP mint recipient on another domain: (domain, 32-byte address).
    Remote(u32, BytesN<32>),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProposalInput {
    pub source_domain: u32,
    pub dest_domain: u32,
    pub asset: Address,
    pub amount: i128,
    pub recipient: Recipient,
    pub max_fee: i128,
    /// ORBIT arena mission and market that motivated this proposal.
    pub mission_id: u64,
    pub signal_ref: u64,
    /// sha256 of the off-chain explanation JSON (agent reasoning, signals used).
    pub reason_hash: BytesN<32>,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Rejected = 0,
    AwaitingApproval = 1,
    Approved = 2,
    Executed = 3,
    Cancelled = 4,
    Expired = 5,
}

/// Guardian rejection reasons (first failing rule).
#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Reject {
    None = 0,
    Paused = 1,
    SourceChain = 2,
    Asset = 3,
    Amount = 4,
    CapPerTx = 5,
    CapDaily = 6,
    Destination = 7,
    Recipient = 8,
    Fee = 9,
    Balance = 10,
    Interval = 11,
    Expired = 12,
    Owner = 13,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ExecKind {
    LocalTransfer = 0,
    CctpBurn = 1,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Proposal {
    pub id: u64,
    pub agent: Address,
    pub input: ProposalInput,
    pub policy_version: u32,
    pub created_at: u64,
    pub expires_at: u64,
    pub approved_at: u64,
    pub executed_at: u64,
    pub status: Status,
    pub reject: Reject,
    pub needs_owner: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    Policy,
    PolicyVersion,
    Paused,
    NextId,
    LastExec,
    AgentList,
    RecipientList,
    Agent(Address),
    Recipient(Recipient),
    Proposal(u64),
    Spent(u64),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotInitialized = 1,
    InvalidPolicy = 2,
    NotAgent = 3,
    Unauthorized = 4,
    ProposalNotFound = 5,
    InvalidState = 6,
    AlreadyExecuted = 7,
    InvalidAmount = 8,
    InvalidRecipient = 9,
}

// ------------------------------------------------------------------ events

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TreasuryCreated {
    #[topic]
    pub owner: Address,
    pub policy_version: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicySet {
    pub version: u32,
    pub max_per_tx: i128,
    pub daily_limit: i128,
    pub approval_threshold: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentSet {
    #[topic]
    pub agent: Address,
    pub active: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecipientSet {
    pub recipient: Recipient,
    pub allowed: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Paused {
    pub paused: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdrawn {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProposalCreated {
    #[topic]
    pub id: u64,
    #[topic]
    pub agent: Address,
    pub status: Status,
    pub reject: Reject,
    pub amount: i128,
    pub dest_domain: u32,
    pub mission_id: u64,
    pub signal_ref: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProposalStatus {
    #[topic]
    pub id: u64,
    pub status: Status,
    pub reject: Reject,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Executed {
    #[topic]
    pub id: u64,
    pub kind: ExecKind,
    pub amount: i128,
    pub burned: i128,
    pub dest_domain: u32,
}
