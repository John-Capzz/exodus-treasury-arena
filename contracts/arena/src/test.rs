#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger},
    Address, Env, String, U256,
};

const E14: i128 = 100_000_000_000_000; // 1 USD at 14 decimals
const T0: u64 = 1_800_000_000;

// -------------------------------------------------------------- oracle mocks
#[contract]
pub struct MockReflector;
#[contractimpl]
impl MockReflector {
    pub fn set(e: Env, price: i128, ts: u64) {
        e.storage().instance().set(&0u32, &ReflectorPrice { price, timestamp: ts });
    }
    pub fn price(e: Env, _asset: ReflectorAsset, _timestamp: u64) -> Option<ReflectorPrice> {
        e.storage().instance().get(&0u32)
    }
}

#[contract]
pub struct MockRedStone;
#[contractimpl]
impl MockRedStone {
    /// price with 8 decimals, ts in milliseconds
    pub fn set(e: Env, price: u128, ts_ms: u64) {
        e.storage().instance().set(&0u32, &(price, ts_ms));
    }
    pub fn read_price_and_timestamp(e: Env) -> (U256, u64) {
        let (p, t): (u128, u64) = e.storage().instance().get(&0u32).unwrap();
        (U256::from_u128(&e, p), t)
    }
}

struct T {
    e: Env,
    c: ArenaClient<'static>,
    refl: MockReflectorClient<'static>,
    reds: MockRedStoneClient<'static>,
    mission: u64,
}

fn setup() -> T {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let admin = Address::generate(&e);
    let refl_id = e.register(MockReflector, ());
    let reds_id = e.register(MockRedStone, ());
    let id = e.register(Arena, (admin, refl_id.clone()));
    let c = ArenaClient::new(&e, &id);
    c.set_redstone_feed(&symbol_short!("ETH"), &reds_id);
    let mission = c.create_mission(&String::from_str(&e, "ETH week"), &MissionKind::MarketForecast, &T0, &(T0 + 7 * 86_400));
    let refl = MockReflectorClient::new(&e, &refl_id);
    let reds = MockRedStoneClient::new(&e, &reds_id);
    unsafe {
        T { c: core::mem::transmute(c), refl: core::mem::transmute(refl), reds: core::mem::transmute(reds), e, mission }
    }
}

fn spec(t: &T) -> MarketSpec {
    MarketSpec {
        mission_id: t.mission,
        question: String::from_str(&t.e, "Will ETH/USD be above $1,500 at T?"),
        asset: symbol_short!("ETH"),
        strike: 1_500 * E14,
        comparator: Comparator::Above,
        open: T0,
        close: T0 + 3_600,
        resolve_at: T0 + 7_200,
        max_staleness_secs: 600,
        max_skew_secs: 3_600,
        tolerance_bps: 100,
        require_two_sources: true,
        reward_points: 10,
    }
}

/// Feed both oracles with prices (USD, whole numbers) around T.
fn feed(t: &T, refl_usd: i128, reds_usd: u128, reds_offset_secs: i64) {
    let at = T0 + 7_200;
    t.refl.set(&(refl_usd * E14), &at);
    let ts = (at as i64 + reds_offset_secs) as u64 * 1000;
    t.reds.set(&(reds_usd * 100_000_000), &ts);
}

fn players(t: &T, n: usize) -> std::vec::Vec<Address> {
    (0..n).map(|_| {
        let p = Address::generate(&t.e);
        t.c.register(&p);
        p
    }).collect()
}

// -------------------------------------------------------------- predictions
#[test]
fn register_grants_points_once() {
    let t = setup();
    let p = Address::generate(&t.e);
    assert_eq!(t.c.register(&p), POINTS_ALLOWANCE);
    assert_eq!(t.c.register(&p), POINTS_ALLOWANCE);
    assert_eq!(t.c.points(&p), POINTS_ALLOWANCE);
}

#[test]
fn prediction_window_and_rules() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 2);
    t.c.predict(&ps[0], &m, &true, &100);
    assert_eq!(t.c.points(&ps[0]), 900);
    assert!(t.c.try_predict(&ps[0], &m, &false, &10).is_err()); // one per market
    assert!(t.c.try_predict(&ps[1], &m, &true, &5_000).is_err()); // over balance
    assert!(t.c.try_predict(&ps[1], &m, &true, &0).is_err());
    t.e.ledger().set_timestamp(T0 + 3_600); // close
    assert!(t.c.try_predict(&ps[1], &m, &true, &10).is_err());
    let mk = t.c.market(&m).unwrap();
    assert_eq!((mk.yes_points, mk.yes_count, mk.no_count), (100, 1, 0));
}

#[test]
fn cannot_resolve_early() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_600, 0);
    assert!(t.c.try_resolve(&m).is_err());
}

// -------------------------------------------------------------- resolution guard
#[test]
fn resolves_when_sources_agree_and_pays_pro_rata() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 3);
    t.c.predict(&ps[0], &m, &true, &300);
    t.c.predict(&ps[1], &m, &true, &100);
    t.c.predict(&ps[2], &m, &false, &200);
    feed(&t, 1_600, 1_598, -120);
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    let mk = t.c.market(&m).unwrap();
    assert_eq!((mk.status, mk.outcome), (MarketStatus::Resolved, Some(true)));
    let snap = mk.snapshot;
    assert_eq!(snap.sources, 2);
    assert_eq!(snap.redstone_price, 1_598 * E14); // 8 -> 14 decimals
    assert_eq!(snap.deviation_bps, 12);
    // winners split the losing pool pro rata
    assert_eq!(t.c.claim(&ps[0], &m), 300 + 300 * 200 / 400);
    assert_eq!(t.c.claim(&ps[1], &m), 100 + 100 * 200 / 400);
    assert_eq!(t.c.claim(&ps[2], &m), 0);
    assert!(t.c.try_claim(&ps[0], &m).is_err()); // no double claim
    assert_eq!(t.c.points(&ps[0]), 700 + 450);
}

#[test]
fn disagreement_marks_disputed() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_700, 0); // ~6% apart
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Disagree);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Disputed);
    assert_eq!(t.c.market(&m).unwrap().outcome, None);
}

#[test]
fn sources_on_opposite_sides_of_strike_is_disputed() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_501, 1_499, 0); // within tolerance but straddling the strike
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::OutcomeSplit);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Disputed);
}

#[test]
fn stale_secondary_is_unresolved_and_retryable() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_600, -5_000); // RedStone 83 min before T, beyond 1h skew
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::StaleSecondary);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Unresolved);
    // a fresh RedStone write near T lets anyone retry
    feed(&t, 1_600, 1_601, 300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    assert!(t.c.try_resolve(&m).is_err()); // final
}

#[test]
fn stale_or_missing_primary_is_unresolved() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    t.refl.set(&(1_600 * E14), &(T0 + 7_200 - 3_000)); // 50 min stale
    t.reds.set(&(1_600 * 100_000_000), &((T0 + 7_200) * 1000));
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::StalePrimary);
    let m2 = t.c.create_market(&spec(&t));
    t.refl.set(&0, &(T0 + 7_200)); // invalid price
    assert_eq!(t.c.resolve(&m2), ResolveCheck::StalePrimary); // a zero price is never accepted
}


#[test]
fn void_refunds_stakes() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 1);
    t.c.predict(&ps[0], &m, &true, &250);
    feed(&t, 1_600, 1_800, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m); // disputed
    t.c.void(&m);
    assert_eq!(t.c.claim(&ps[0], &m), 250);
    assert_eq!(t.c.points(&ps[0]), POINTS_ALLOWANCE);
}

#[test]
fn cannot_void_a_resolved_market_or_too_early() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    assert!(t.c.try_void(&m).is_err()); // open, before grace
    feed(&t, 1_600, 1_600, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    assert!(t.c.try_void(&m).is_err());
}

#[test]
fn below_comparator() {
    let t = setup();
    let mut s = spec(&t);
    s.comparator = Comparator::Below;
    let m = t.c.create_market(&s);
    feed(&t, 1_400, 1_401, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    assert_eq!(t.c.market(&m).unwrap().outcome, Some(true));
}

#[test]
fn single_source_market_is_flagged() {
    let t = setup();
    let mut s = spec(&t);
    s.require_two_sources = false;
    let m = t.c.create_market(&s);
    feed(&t, 1_600, 1_000, 0); // secondary ignored
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    assert_eq!(t.c.market(&m).unwrap().snapshot.sources, 1);
}

#[test]
fn invalid_market_specs_are_refused() {
    let t = setup();
    let mut s = spec(&t);
    s.close = s.open;
    assert!(t.c.try_create_market(&s).is_err());
    let mut s = spec(&t);
    s.asset = symbol_short!("DOGE"); // no RedStone feed registered
    assert!(t.c.try_create_market(&s).is_err());
}
