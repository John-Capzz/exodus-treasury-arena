use soroban_sdk::{contracterror, contractevent, contracttype, Address, String, Symbol};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ArenaConfig {
    pub admin: Address,
    /// Reflector Pulse (SEP-40) price oracle.
    pub reflector: Address,
    pub reflector_resolution: u32,
}

/// SEP-40 asset identifier (Reflector).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ReflectorAsset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReflectorPrice {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MissionKind {
    MarketForecast = 0,
    TreasuryStrategy = 1,
    CrossChainExecution = 2,
    AgentReliability = 3,
    RiskManagement = 4,
}

/// A mission groups round templates (market missions) or names an off-chain objective
/// (treasury / agent missions). Its lifecycle window is fixed at creation; it can be cancelled.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Mission {
    pub id: u64,
    pub title: String,
    pub kind: MissionKind,
    pub start: u64,
    pub end: u64,
    pub cancelled: bool,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Comparator {
    Above = 0,
    Below = 1,
}

/// A recurring market definition. Anyone may open the next round of an active template;
/// the contract then reads the opening reference from Reflector itself.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TemplateSpec {
    pub mission_id: u64,
    /// e.g. "Will ETH/USD finish above its opening reference?"
    pub question: String,
    pub asset: Symbol,
    pub comparator: Comparator,
    /// Round length: open → close (= observation time T).
    pub duration_secs: u64,
    /// Max age of the Reflector observation used as the opening reference.
    pub max_open_age_secs: u64,
    /// Max |reflector timestamp - T| accepted at resolution.
    pub max_staleness_secs: u64,
    /// Max |redstone timestamp - T| accepted at resolution.
    pub max_skew_secs: u64,
    /// Max deviation between the two sources, in basis points (1..=1000).
    pub tolerance_bps: u32,
    pub require_two_sources: bool,
    /// XP weight of the market (off-chain scoring), not a payout.
    pub reward_points: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Template {
    pub id: u32,
    pub spec: TemplateSpec,
    pub active: bool,
}

/// Same layout as v1 so readers can share code.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketSpec {
    pub mission_id: u64,
    pub question: String,
    pub asset: Symbol,
    /// Threshold in USD with 14 decimals = the opening reference (immutable).
    pub strike: i128,
    pub comparator: Comparator,
    pub open: u64,
    pub close: u64,
    pub resolve_at: u64,
    pub max_staleness_secs: u64,
    pub max_skew_secs: u64,
    pub tolerance_bps: u32,
    pub require_two_sources: bool,
    pub reward_points: u32,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MarketStatus {
    Open = 0,
    Resolved = 1,
    /// Sources disagree beyond tolerance or on the outcome. Retryable; voidable.
    Disputed = 2,
    /// Data missing or stale. Retryable; voidable.
    Unresolved = 3,
    Void = 4,
}

#[contracttype]
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ResolveCheck {
    NotAttempted = 0,
    Ok = 1,
    MissingPrimary = 2,
    StalePrimary = 3,
    MissingSecondary = 4,
    StaleSecondary = 5,
    Disagree = 6,
    OutcomeSplit = 7,
}

/// Oracle observations recorded at resolution (prices in 14 decimals, timestamps in seconds).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleSnapshot {
    pub reflector_price: i128,
    pub reflector_ts: u64,
    pub redstone_price: i128,
    pub redstone_ts: u64,
    pub deviation_bps: u32,
    pub sources: u32,
}

/// The opening reference, read on-chain when the round opened (evidence).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OpeningRef {
    pub reflector_price: i128,
    pub reflector_ts: u64,
    /// RedStone reading at opening if a feed exists (0 when unavailable). Informational only.
    pub redstone_price: i128,
    pub redstone_ts: u64,
    pub opened_by: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Market {
    pub id: u64,
    pub template_id: u32,
    pub spec: MarketSpec,
    pub opening: OpeningRef,
    pub status: MarketStatus,
    pub outcome: Option<bool>,
    pub yes_points: i128,
    pub no_points: i128,
    pub yes_count: u32,
    pub no_count: u32,
    pub snapshot: OracleSnapshot,
    pub last_check: ResolveCheck,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Prediction {
    pub yes: bool,
    pub points: i128,
    pub at: u64,
    pub claimed: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Key {
    Config,
    NextMission,
    NextMarket,
    NextTemplate,
    PlayerCount,
    RedStone(Symbol),
    Mission(u64),
    Template(u32),
    LiveRound(u32),
    Market(u64),
    Registered(Address),
    Points(Address),
    Prediction(u64, Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ArenaError {
    MarketNotFound = 1,
    MissionNotFound = 2,
    InvalidTimes = 3,
    MarketClosed = 4,
    AlreadyPredicted = 5,
    InsufficientPoints = 6,
    TooEarly = 7,
    InvalidState = 8,
    NoPrediction = 9,
    AlreadyClaimed = 10,
    NotSettled = 11,
    NoSecondSource = 12,
    TemplateNotFound = 13,
    TemplateInactive = 14,
    RoundLive = 15,
    MissionClosed = 16,
    NoOpeningPrice = 17,
    StaleOpeningPrice = 18,
    InvalidTemplate = 19,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MissionCreated {
    #[topic]
    pub id: u64,
    pub kind: MissionKind,
    pub start: u64,
    pub end: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MissionCancelled {
    #[topic]
    pub id: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TemplatePublished {
    #[topic]
    pub id: u32,
    #[topic]
    pub mission_id: u64,
    pub asset: Symbol,
    pub duration_secs: u64,
    pub require_two_sources: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TemplateSet {
    #[topic]
    pub id: u32,
    pub active: bool,
}

/// Same shape as v1's event so the audit trail reads both contracts alike.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketCreated {
    #[topic]
    pub id: u64,
    #[topic]
    pub mission_id: u64,
    pub asset: Symbol,
    pub strike: i128,
    pub resolve_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RoundOpened {
    #[topic]
    pub id: u64,
    #[topic]
    pub template_id: u32,
    pub opening_price: i128,
    pub opening_ts: u64,
    pub close: u64,
    pub opened_by: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Registered {
    #[topic]
    pub player: Address,
    pub points: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Predicted {
    #[topic]
    pub market: u64,
    #[topic]
    pub player: Address,
    pub yes: bool,
    pub points: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketResolved {
    #[topic]
    pub id: u64,
    pub status: MarketStatus,
    pub outcome: bool,
    pub check: ResolveCheck,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Scored {
    #[topic]
    pub market: u64,
    #[topic]
    pub player: Address,
    pub correct: bool,
    pub payout: i128,
    pub void: bool,
}
