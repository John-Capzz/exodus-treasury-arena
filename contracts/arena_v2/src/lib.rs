//! ORBIT Arena v2: recurring, ORBIT-native YES/NO rounds with virtual points.
//!
//! v1 (`contracts/arena`) needed the admin to create every market by hand, so the Arena went
//! empty once its markets closed. v2 keeps v1's prediction, resolution and claim rules, and adds:
//!
//! - **Round templates** that the admin publishes once (asset, comparator, duration, oracle rules).
//! - **`open_round`**: anyone may open the next round of an active template. The contract reads the
//!   opening reference from Reflector itself (fresh observation required) and fixes it as the
//!   immutable threshold. Only one live round per template exists at a time.
//! - **Permissionless void** after a 24 h grace, so stuck stakes are always refundable.
//! - Checked maths in resolution (an overflow is treated as a dispute, never a forced outcome).
//! - The player counter lives in instance storage as a number, not a growing list.
//!
//! Points are virtual, non-transferable and non-redeemable. There are no deposits and no payouts
//! of value.
#![no_std]

mod types;
#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    contract, contractclient, contractimpl, panic_with_error, Address, Env, String, Symbol, U256,
};

#[contractclient(name = "ReflectorClient")]
#[allow(dead_code)]
pub trait Reflector {
    fn price(e: Env, asset: ReflectorAsset, timestamp: u64) -> Option<ReflectorPrice>;
    fn lastprice(e: Env, asset: ReflectorAsset) -> Option<ReflectorPrice>;
}

#[contractclient(name = "RedStoneClient")]
#[allow(dead_code)]
pub trait RedStone {
    fn read_price_and_timestamp(e: Env) -> (U256, u64);
}

pub const POINTS_ALLOWANCE: i128 = 1_000;
pub const VOID_GRACE_SECS: u64 = 86_400;
pub const MIN_DURATION_SECS: u64 = 600;
pub const MAX_DURATION_SECS: u64 = 7 * 86_400;
const FIRST_MISSION: u64 = 11;
const FIRST_MARKET: u64 = 101;
const PRICE_DECIMALS: u32 = 14; // all prices normalised to Reflector's 14 decimals
const REDSTONE_DECIMALS: u32 = 8;
const INSTANCE_BUMP: u32 = 120_960;
const INSTANCE_THRESHOLD: u32 = 60_480;
const PERSIST_BUMP: u32 = 518_400;
const PERSIST_THRESHOLD: u32 = 259_200;

#[contract]
pub struct ArenaV2;

fn bump(e: &Env) {
    e.storage().instance().extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
}

fn set_p<K: soroban_sdk::IntoVal<Env, soroban_sdk::Val>, V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(e: &Env, k: &K, v: &V) {
    e.storage().persistent().set(k, v);
    e.storage().persistent().extend_ttl(k, PERSIST_THRESHOLD, PERSIST_BUMP);
}

fn cfg(e: &Env) -> ArenaConfig {
    e.storage().instance().get(&Key::Config).unwrap()
}

fn require_admin(e: &Env) -> ArenaConfig {
    let c = cfg(e);
    c.admin.require_auth();
    c
}

fn load_market(e: &Env, id: u64) -> Market {
    e.storage().persistent().get(&Key::Market(id)).unwrap_or_else(|| panic_with_error!(e, ArenaError::MarketNotFound))
}

fn load_mission(e: &Env, id: u64) -> Mission {
    e.storage().persistent().get(&Key::Mission(id)).unwrap_or_else(|| panic_with_error!(e, ArenaError::MissionNotFound))
}

fn load_template(e: &Env, id: u32) -> Template {
    e.storage().persistent().get(&Key::Template(id)).unwrap_or_else(|| panic_with_error!(e, ArenaError::TemplateNotFound))
}

fn points_of(e: &Env, p: &Address) -> i128 {
    e.storage().persistent().get(&Key::Points(p.clone())).unwrap_or(0)
}

fn abs_diff(a: u64, b: u64) -> u64 {
    if a > b { a - b } else { b - a }
}

fn decide(price: i128, strike: i128, cmp: Comparator) -> bool {
    match cmp {
        Comparator::Above => price > strike,
        Comparator::Below => price < strike,
    }
}

fn scale_redstone(price: U256) -> i128 {
    price
        .to_u128()
        .and_then(|v| v.checked_mul(10u128.pow(PRICE_DECIMALS - REDSTONE_DECIMALS)))
        .and_then(|v| i128::try_from(v).ok())
        .unwrap_or(0)
}

fn empty_snapshot() -> OracleSnapshot {
    OracleSnapshot { reflector_price: 0, reflector_ts: 0, redstone_price: 0, redstone_ts: 0, deviation_bps: 0, sources: 0 }
}

#[contractimpl]
impl ArenaV2 {
    pub fn __constructor(e: Env, admin: Address, reflector: Address) {
        e.storage().instance().set(&Key::Config, &ArenaConfig { admin, reflector, reflector_resolution: 300 });
        e.storage().instance().set(&Key::NextMission, &FIRST_MISSION);
        e.storage().instance().set(&Key::NextMarket, &FIRST_MARKET);
        e.storage().instance().set(&Key::NextTemplate, &1u32);
        e.storage().instance().set(&Key::PlayerCount, &0u32);
        bump(&e);
    }

    // ------------------------------------------------------------ admin (one-time setup)

    /// Register the RedStone feed used as the second source for `asset`.
    pub fn set_redstone_feed(e: Env, asset: Symbol, feed: Address) {
        require_admin(&e);
        e.storage().instance().set(&Key::RedStone(asset), &feed);
        bump(&e);
    }

    pub fn create_mission(e: Env, title: String, kind: MissionKind, start: u64, end: u64) -> u64 {
        require_admin(&e);
        if end <= start {
            panic_with_error!(&e, ArenaError::InvalidTimes);
        }
        let id: u64 = e.storage().instance().get(&Key::NextMission).unwrap();
        e.storage().instance().set(&Key::NextMission, &(id + 1));
        set_p(&e, &Key::Mission(id), &Mission { id, title, kind, start, end, cancelled: false });
        bump(&e);
        MissionCreated { id, kind, start, end }.publish(&e);
        id
    }

    /// Cancel a mission: no new rounds can open. Existing rounds still resolve or void normally.
    pub fn cancel_mission(e: Env, id: u64) {
        require_admin(&e);
        let mut m = load_mission(&e, id);
        if m.cancelled {
            panic_with_error!(&e, ArenaError::InvalidState);
        }
        m.cancelled = true;
        set_p(&e, &Key::Mission(id), &m);
        bump(&e);
        MissionCancelled { id }.publish(&e);
    }

    pub fn publish_template(e: Env, spec: TemplateSpec) -> u32 {
        require_admin(&e);
        let s = &spec;
        if s.duration_secs < MIN_DURATION_SECS
            || s.duration_secs > MAX_DURATION_SECS
            || s.max_open_age_secs == 0
            || s.max_staleness_secs == 0
            || s.tolerance_bps == 0
            || s.tolerance_bps > 1_000
        {
            panic_with_error!(&e, ArenaError::InvalidTemplate);
        }
        if s.require_two_sources && !e.storage().instance().has(&Key::RedStone(s.asset.clone())) {
            panic_with_error!(&e, ArenaError::NoSecondSource);
        }
        let mission = load_mission(&e, s.mission_id);
        if mission.cancelled || mission.kind != MissionKind::MarketForecast {
            panic_with_error!(&e, ArenaError::MissionClosed);
        }
        let id: u32 = e.storage().instance().get(&Key::NextTemplate).unwrap();
        e.storage().instance().set(&Key::NextTemplate, &(id + 1));
        set_p(&e, &Key::Template(id), &Template { id, spec: spec.clone(), active: true });
        bump(&e);
        TemplatePublished {
            id,
            mission_id: spec.mission_id,
            asset: spec.asset,
            duration_secs: spec.duration_secs,
            require_two_sources: spec.require_two_sources,
        }
        .publish(&e);
        id
    }

    pub fn set_template_active(e: Env, id: u32, active: bool) {
        require_admin(&e);
        let mut t = load_template(&e, id);
        t.active = active;
        set_p(&e, &Key::Template(id), &t);
        bump(&e);
        TemplateSet { id, active }.publish(&e);
    }

    /// Void a market that could not be resolved honestly; refunds every stake via `claim`.
    /// The admin may void a Disputed/Unresolved market at once. Anyone may void a market
    /// that is still unsettled 24 h after its observation time.
    pub fn void(e: Env, market: u64) {
        let mut m = load_market(&e, market);
        if m.status == MarketStatus::Resolved || m.status == MarketStatus::Void {
            panic_with_error!(&e, ArenaError::InvalidState);
        }
        let grace_over = e.ledger().timestamp() > m.spec.resolve_at.saturating_add(VOID_GRACE_SECS);
        if !grace_over {
            if !matches!(m.status, MarketStatus::Disputed | MarketStatus::Unresolved) {
                panic_with_error!(&e, ArenaError::InvalidState);
            }
            require_admin(&e);
        }
        m.status = MarketStatus::Void;
        set_p(&e, &Key::Market(market), &m);
        bump(&e);
        MarketResolved { id: market, status: MarketStatus::Void, outcome: false, check: m.last_check }.publish(&e);
    }

    // ------------------------------------------------------------ rounds (permissionless)

    /// Open the next round of an active template. Any account may call; the caller only pays the
    /// fee and is recorded as evidence. The threshold is Reflector's latest observation, which must
    /// be at most `max_open_age_secs` old. It cannot be chosen or changed by anyone.
    pub fn open_round(e: Env, caller: Address, template_id: u32) -> u64 {
        caller.require_auth();
        let t = load_template(&e, template_id);
        if !t.active {
            panic_with_error!(&e, ArenaError::TemplateInactive);
        }
        let s = t.spec;
        let mission = load_mission(&e, s.mission_id);
        let now = e.ledger().timestamp();
        let close = now + s.duration_secs;
        if mission.cancelled || now < mission.start || close > mission.end {
            panic_with_error!(&e, ArenaError::MissionClosed);
        }
        if let Some(prev) = e.storage().persistent().get::<_, u64>(&Key::LiveRound(template_id)) {
            if load_market(&e, prev).spec.close > now {
                panic_with_error!(&e, ArenaError::RoundLive);
            }
        }

        let c = cfg(&e);
        let p = match ReflectorClient::new(&e, &c.reflector).try_lastprice(&ReflectorAsset::Other(s.asset.clone())) {
            Ok(Ok(Some(p))) if p.price > 0 => p,
            _ => panic_with_error!(&e, ArenaError::NoOpeningPrice),
        };
        if p.timestamp > now || now - p.timestamp > s.max_open_age_secs {
            panic_with_error!(&e, ArenaError::StaleOpeningPrice);
        }
        // RedStone at opening is recorded as evidence only; it never blocks a round.
        let (rs_price, rs_ts) = match e.storage().instance().get::<_, Address>(&Key::RedStone(s.asset.clone())) {
            Some(f) => match RedStoneClient::new(&e, &f).try_read_price_and_timestamp() {
                Ok(Ok((price, ts_ms))) => (scale_redstone(price), ts_ms / 1000),
                _ => (0, 0),
            },
            None => (0, 0),
        };

        let id: u64 = e.storage().instance().get(&Key::NextMarket).unwrap();
        e.storage().instance().set(&Key::NextMarket, &(id + 1));
        let spec = MarketSpec {
            mission_id: s.mission_id,
            question: s.question,
            asset: s.asset.clone(),
            strike: p.price,
            comparator: s.comparator,
            open: now,
            close,
            resolve_at: close,
            max_staleness_secs: s.max_staleness_secs,
            max_skew_secs: s.max_skew_secs,
            tolerance_bps: s.tolerance_bps,
            require_two_sources: s.require_two_sources,
            reward_points: s.reward_points,
        };
        let m = Market {
            id,
            template_id,
            spec,
            opening: OpeningRef {
                reflector_price: p.price,
                reflector_ts: p.timestamp,
                redstone_price: rs_price,
                redstone_ts: rs_ts,
                opened_by: caller.clone(),
            },
            status: MarketStatus::Open,
            outcome: None,
            yes_points: 0,
            no_points: 0,
            yes_count: 0,
            no_count: 0,
            snapshot: empty_snapshot(),
            last_check: ResolveCheck::NotAttempted,
        };
        set_p(&e, &Key::Market(id), &m);
        set_p(&e, &Key::LiveRound(template_id), &id);
        bump(&e);
        MarketCreated { id, mission_id: s.mission_id, asset: s.asset, strike: p.price, resolve_at: close }.publish(&e);
        RoundOpened { id, template_id, opening_price: p.price, opening_ts: p.timestamp, close, opened_by: caller }.publish(&e);
        id
    }

    // ------------------------------------------------------------ players

    /// One-time allowance of virtual points per player.
    pub fn register(e: Env, player: Address) -> i128 {
        player.require_auth();
        let k = Key::Registered(player.clone());
        if e.storage().persistent().has(&k) {
            return points_of(&e, &player);
        }
        set_p(&e, &k, &true);
        set_p(&e, &Key::Points(player.clone()), &POINTS_ALLOWANCE);
        let n: u32 = e.storage().instance().get(&Key::PlayerCount).unwrap_or(0);
        e.storage().instance().set(&Key::PlayerCount, &(n + 1));
        bump(&e);
        Registered { player, points: POINTS_ALLOWANCE }.publish(&e);
        POINTS_ALLOWANCE
    }

    pub fn predict(e: Env, player: Address, market: u64, yes: bool, points: i128) {
        player.require_auth();
        let mut m = load_market(&e, market);
        let now = e.ledger().timestamp();
        if m.status != MarketStatus::Open || now < m.spec.open || now >= m.spec.close {
            panic_with_error!(&e, ArenaError::MarketClosed);
        }
        let pk = Key::Prediction(market, player.clone());
        if e.storage().persistent().has(&pk) {
            panic_with_error!(&e, ArenaError::AlreadyPredicted);
        }
        let bal = points_of(&e, &player);
        if points <= 0 || points > bal {
            panic_with_error!(&e, ArenaError::InsufficientPoints);
        }
        set_p(&e, &Key::Points(player.clone()), &(bal - points));
        set_p(&e, &pk, &Prediction { yes, points, at: now, claimed: false });
        if yes {
            m.yes_points += points;
            m.yes_count += 1;
        } else {
            m.no_points += points;
            m.no_count += 1;
        }
        set_p(&e, &Key::Market(market), &m);
        bump(&e);
        Predicted { market, player, yes, points }.publish(&e);
    }

    /// Anyone may call at or after the observation time T (= close). Uses Reflector's
    /// historical price for T (never a later price) and, for two-source rounds, RedStone
    /// accepted only within `max_skew_secs` of T. Resolves only on fresh, agreeing data;
    /// otherwise the market is Disputed or Unresolved and can be retried or voided.
    pub fn resolve(e: Env, market: u64) -> ResolveCheck {
        let mut m = load_market(&e, market);
        let now = e.ledger().timestamp();
        if now < m.spec.resolve_at {
            panic_with_error!(&e, ArenaError::TooEarly);
        }
        if !matches!(m.status, MarketStatus::Open | MarketStatus::Disputed | MarketStatus::Unresolved) {
            panic_with_error!(&e, ArenaError::InvalidState);
        }
        let c = cfg(&e);
        let s = m.spec.clone();
        let t = s.resolve_at;
        let slot = t - t % c.reflector_resolution as u64;
        let mut snap = empty_snapshot();

        // Source 1: Reflector historical price at T.
        let check = match ReflectorClient::new(&e, &c.reflector).try_price(&ReflectorAsset::Other(s.asset.clone()), &slot) {
            Ok(Ok(Some(p))) if p.price > 0 && abs_diff(p.timestamp, t) <= s.max_staleness_secs => {
                snap.reflector_price = p.price;
                snap.reflector_ts = p.timestamp;
                snap.sources = 1;
                ResolveCheck::Ok
            }
            Ok(Ok(Some(_))) => ResolveCheck::StalePrimary,
            _ => ResolveCheck::MissingPrimary,
        };

        // Source 2: RedStone latest value, accepted only if written close to T.
        let check = if check != ResolveCheck::Ok || !s.require_two_sources {
            check
        } else {
            let feed: Option<Address> = e.storage().instance().get(&Key::RedStone(s.asset.clone()));
            match feed.map(|f| RedStoneClient::new(&e, &f).try_read_price_and_timestamp()) {
                Some(Ok(Ok((price, ts_ms)))) => {
                    let ts = ts_ms / 1000; // RedStone timestamps are milliseconds
                    let scaled = scale_redstone(price);
                    snap.redstone_price = scaled;
                    snap.redstone_ts = ts;
                    if scaled <= 0 {
                        ResolveCheck::MissingSecondary
                    } else if abs_diff(ts, t) > s.max_skew_secs {
                        ResolveCheck::StaleSecondary
                    } else {
                        snap.sources = 2;
                        let bps = (snap.reflector_price - scaled)
                            .checked_abs()
                            .and_then(|d| d.checked_mul(10_000))
                            .map(|d| d / snap.reflector_price);
                        match bps {
                            None => ResolveCheck::Disagree,
                            Some(bps) => {
                                snap.deviation_bps = u32::try_from(bps).unwrap_or(u32::MAX);
                                if bps > s.tolerance_bps as i128 {
                                    ResolveCheck::Disagree
                                } else if decide(snap.reflector_price, s.strike, s.comparator) != decide(scaled, s.strike, s.comparator) {
                                    ResolveCheck::OutcomeSplit
                                } else {
                                    ResolveCheck::Ok
                                }
                            }
                        }
                    }
                }
                _ => ResolveCheck::MissingSecondary,
            }
        };

        m.last_check = check;
        m.snapshot = snap.clone();
        m.status = match check {
            ResolveCheck::Ok => {
                m.outcome = Some(decide(snap.reflector_price, s.strike, s.comparator));
                MarketStatus::Resolved
            }
            ResolveCheck::Disagree | ResolveCheck::OutcomeSplit => MarketStatus::Disputed,
            _ => MarketStatus::Unresolved,
        };
        set_p(&e, &Key::Market(market), &m);
        bump(&e);
        MarketResolved { id: market, status: m.status, outcome: m.outcome.unwrap_or(false), check }.publish(&e);
        check
    }

    /// Settle a player's prediction: winners get stake + pro-rata share of the losing pool;
    /// void markets refund. Emits the scoring event used for XP.
    pub fn claim(e: Env, player: Address, market: u64) -> i128 {
        player.require_auth();
        let m = load_market(&e, market);
        let pk = Key::Prediction(market, player.clone());
        let mut pr: Prediction = e.storage().persistent().get(&pk).unwrap_or_else(|| panic_with_error!(&e, ArenaError::NoPrediction));
        if pr.claimed {
            panic_with_error!(&e, ArenaError::AlreadyClaimed);
        }
        let (payout, correct) = match (m.status, m.outcome) {
            (MarketStatus::Void, _) => (pr.points, false),
            (MarketStatus::Resolved, Some(out)) => {
                if pr.yes == out {
                    let (win, lose) = if out { (m.yes_points, m.no_points) } else { (m.no_points, m.yes_points) };
                    (pr.points + pr.points * lose / win, true)
                } else {
                    (0, false)
                }
            }
            _ => panic_with_error!(&e, ArenaError::NotSettled),
        };
        pr.claimed = true;
        set_p(&e, &pk, &pr);
        if payout > 0 {
            let bal = points_of(&e, &player);
            set_p(&e, &Key::Points(player.clone()), &(bal + payout));
        }
        bump(&e);
        Scored { market, player, correct, payout, void: m.status == MarketStatus::Void }.publish(&e);
        payout
    }

    // ------------------------------------------------------------ views

    pub fn config(e: Env) -> ArenaConfig {
        cfg(&e)
    }
    pub fn mission(e: Env, id: u64) -> Option<Mission> {
        e.storage().persistent().get(&Key::Mission(id))
    }
    pub fn template(e: Env, id: u32) -> Option<Template> {
        e.storage().persistent().get(&Key::Template(id))
    }
    /// The most recent round opened for a template (may already be closed).
    pub fn live_round(e: Env, template_id: u32) -> Option<u64> {
        e.storage().persistent().get(&Key::LiveRound(template_id))
    }
    pub fn market(e: Env, id: u64) -> Option<Market> {
        e.storage().persistent().get(&Key::Market(id))
    }
    pub fn prediction(e: Env, market: u64, player: Address) -> Option<Prediction> {
        e.storage().persistent().get(&Key::Prediction(market, player))
    }
    pub fn points(e: Env, player: Address) -> i128 {
        points_of(&e, &player)
    }
    pub fn is_registered(e: Env, player: Address) -> bool {
        e.storage().persistent().has(&Key::Registered(player))
    }
    /// (missions created, markets created, templates published). Mission ids start at 11,
    /// market ids at 101, template ids at 1.
    pub fn counts(e: Env) -> (u64, u64, u32) {
        let a: u64 = e.storage().instance().get(&Key::NextMission).unwrap_or(FIRST_MISSION);
        let b: u64 = e.storage().instance().get(&Key::NextMarket).unwrap_or(FIRST_MARKET);
        let c: u32 = e.storage().instance().get(&Key::NextTemplate).unwrap_or(1);
        (a - FIRST_MISSION, b - FIRST_MARKET, c - 1)
    }
    pub fn player_count(e: Env) -> u32 {
        e.storage().instance().get(&Key::PlayerCount).unwrap_or(0)
    }
    pub fn redstone_feed(e: Env, asset: Symbol) -> Option<Address> {
        e.storage().instance().get(&Key::RedStone(asset))
    }
}
