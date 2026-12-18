//! ORBIT Arena: missions, objective YES/NO markets with virtual points, and
//! oracle-guarded resolution.
//!
//! Points are virtual, non-transferable and non-redeemable. There are no deposits
//! and no payouts of value.
//!
//! Resolution reads two independent oracles (Reflector Pulse, SEP-40, and RedStone)
//! and only resolves when both are fresh, agree within a tolerance, and agree on
//! the outcome. Otherwise the market is marked Disputed or Unresolved; nothing is forced.
#![no_std]

mod types;
#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    contract, contractclient, contractimpl, panic_with_error, Address, Env, String, Symbol, Vec, U256,
};

#[contractclient(name = "ReflectorClient")]
#[allow(dead_code)]
pub trait Reflector {
    fn price(e: Env, asset: ReflectorAsset, timestamp: u64) -> Option<ReflectorPrice>;
}

#[contractclient(name = "RedStoneClient")]
#[allow(dead_code)]
pub trait RedStone {
    fn read_price_and_timestamp(e: Env) -> (U256, u64);
}

pub const POINTS_ALLOWANCE: i128 = 1_000;
const PRICE_DECIMALS: u32 = 14; // all prices normalised to Reflector's 14 decimals
const REDSTONE_DECIMALS: u32 = 8;
const INSTANCE_BUMP: u32 = 120_960;
const INSTANCE_THRESHOLD: u32 = 60_480;
const PERSIST_BUMP: u32 = 518_400;
const PERSIST_THRESHOLD: u32 = 259_200;

#[contract]
pub struct Arena;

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

#[contractimpl]
impl Arena {
    pub fn __constructor(e: Env, admin: Address, reflector: Address) {
        e.storage().instance().set(&Key::Config, &ArenaConfig { admin, reflector, reflector_resolution: 300 });
        e.storage().instance().set(&Key::NextMission, &1u64);
        e.storage().instance().set(&Key::NextMarket, &1u64);
        bump(&e);
    }

    // ------------------------------------------------------------ admin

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
        let m = Mission { id, title, kind, start, end, markets: Vec::new(&e) };
        set_p(&e, &Key::Mission(id), &m);
        bump(&e);
        MissionCreated { id, kind, start, end }.publish(&e);
        id
    }

    pub fn create_market(e: Env, spec: MarketSpec) -> u64 {
        require_admin(&e);
        let s = &spec;
        if !(s.open < s.close && s.close <= s.resolve_at) || s.strike <= 0 || s.tolerance_bps == 0 || s.tolerance_bps > 1_000 {
            panic_with_error!(&e, ArenaError::InvalidTimes);
        }
        if s.require_two_sources && !e.storage().instance().has(&Key::RedStone(s.asset.clone())) {
            panic_with_error!(&e, ArenaError::NoSecondSource);
        }
        let mut mission = load_mission(&e, s.mission_id);
        let id: u64 = e.storage().instance().get(&Key::NextMarket).unwrap();
        e.storage().instance().set(&Key::NextMarket, &(id + 1));
        let m = Market {
            id,
            spec: spec.clone(),
            status: MarketStatus::Open,
            outcome: None,
            yes_points: 0,
            no_points: 0,
            yes_count: 0,
            no_count: 0,
            snapshot: OracleSnapshot { reflector_price: 0, reflector_ts: 0, redstone_price: 0, redstone_ts: 0, deviation_bps: 0, sources: 0 },
            last_check: ResolveCheck::NotAttempted,
        };
        set_p(&e, &Key::Market(id), &m);
        mission.markets.push_back(id);
        set_p(&e, &Key::Mission(spec.mission_id), &mission);
        bump(&e);
        MarketCreated { id, mission_id: spec.mission_id, asset: spec.asset, strike: spec.strike, resolve_at: spec.resolve_at }.publish(&e);
        id
    }

    /// Void a market that could not be resolved honestly. Refunds every stake via `claim`.
    pub fn void(e: Env, market: u64) {
        require_admin(&e);
        let mut m = load_market(&e, market);
        let grace_over = e.ledger().timestamp() > m.spec.resolve_at + 86_400;
        let unresolvable = matches!(m.status, MarketStatus::Disputed | MarketStatus::Unresolved);
        if m.status == MarketStatus::Resolved || m.status == MarketStatus::Void || !(grace_over || unresolvable) {
            panic_with_error!(&e, ArenaError::InvalidState);
        }
        m.status = MarketStatus::Void;
        set_p(&e, &Key::Market(market), &m);
        MarketResolved { id: market, status: MarketStatus::Void, outcome: false, check: m.last_check }.publish(&e);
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
        let mut list: Vec<Address> = e.storage().instance().get(&Key::Players).unwrap_or(Vec::new(&e));
        list.push_back(player.clone());
        e.storage().instance().set(&Key::Players, &list);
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

    /// Anyone may call after `resolve_at`. Resolves only on fresh, agreeing data.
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
        let mut snap = OracleSnapshot {
            reflector_price: 0, reflector_ts: 0, redstone_price: 0, redstone_ts: 0, deviation_bps: 0, sources: 0,
        };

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
                    let scaled = price
                        .to_u128()
                        .and_then(|v| v.checked_mul(10u128.pow(PRICE_DECIMALS - REDSTONE_DECIMALS)))
                        .and_then(|v| i128::try_from(v).ok())
                        .unwrap_or(0);
                    snap.redstone_price = scaled;
                    snap.redstone_ts = ts;
                    if scaled <= 0 {
                        ResolveCheck::MissingSecondary
                    } else if abs_diff(ts, t) > s.max_skew_secs {
                        ResolveCheck::StaleSecondary
                    } else {
                        snap.sources = 2;
                        let diff = (snap.reflector_price - scaled).abs();
                        let bps = diff * 10_000 / snap.reflector_price;
                        snap.deviation_bps = bps as u32;
                        if bps > s.tolerance_bps as i128 {
                            ResolveCheck::Disagree
                        } else if decide(snap.reflector_price, s.strike, s.comparator) != decide(scaled, s.strike, s.comparator) {
                            ResolveCheck::OutcomeSplit
                        } else {
                            ResolveCheck::Ok
                        }
                    }
                }
                _ => ResolveCheck::MissingSecondary,
            }
        };

        m.last_check = check;
        m.snapshot = snap.clone();
        let outcome = decide(snap.reflector_price, s.strike, s.comparator);
        m.status = match check {
            ResolveCheck::Ok => {
                m.outcome = Some(outcome);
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

    /// Settle a player's prediction: winners get stake + pro-rata share of the
    /// losing pool; void markets refund. Emits the scoring event used for XP.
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
    pub fn market(e: Env, id: u64) -> Option<Market> {
        e.storage().persistent().get(&Key::Market(id))
    }
    pub fn prediction(e: Env, market: u64, player: Address) -> Option<Prediction> {
        e.storage().persistent().get(&Key::Prediction(market, player))
    }
    pub fn points(e: Env, player: Address) -> i128 {
        points_of(&e, &player)
    }
    pub fn counts(e: Env) -> (u64, u64) {
        let a: u64 = e.storage().instance().get(&Key::NextMission).unwrap_or(1);
        let b: u64 = e.storage().instance().get(&Key::NextMarket).unwrap_or(1);
        (a - 1, b - 1)
    }
    pub fn players(e: Env) -> Vec<Address> {
        e.storage().instance().get(&Key::Players).unwrap_or(Vec::new(&e))
    }
    pub fn redstone_feed(e: Env, asset: Symbol) -> Option<Address> {
        e.storage().instance().get(&Key::RedStone(asset))
    }
}
