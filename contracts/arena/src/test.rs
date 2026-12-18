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
        T {
            c: core::mem::transmute::<ArenaClient<'_>, ArenaClient<'static>>(c),
            refl: core::mem::transmute::<MockReflectorClient<'_>, MockReflectorClient<'static>>(refl),
            reds: core::mem::transmute::<MockRedStoneClient<'_>, MockRedStoneClient<'static>>(reds),
            e,
            mission,
        }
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


// ================================================================ review additions
// Added by the contract review (docs/contract-review.md).

use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
use soroban_sdk::{IntoVal, Val};

/// Run `f` with only `who` having signed `fn_name(args)` on the arena contract.
fn signed_only_by<R>(t: &T, who: &Address, fn_name: &str, args: soroban_sdk::Vec<Val>, f: impl FnOnce() -> R) -> R {
    let contract = t.c.address.clone();
    t.e.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke { contract: &contract, fn_name, args, sub_invokes: &[] },
    }]);
    let r = f();
    t.e.mock_all_auths();
    r
}

fn err(e: ArenaError) -> soroban_sdk::Error {
    e.into()
}

#[test]
fn non_admin_cannot_call_admin_functions() {
    let t = setup();
    let mallory = Address::generate(&t.e);
    let title = String::from_str(&t.e, "fake");
    let r = signed_only_by(&t, &mallory, "create_mission", (title.clone(), MissionKind::MarketForecast, T0, T0 + 10).into_val(&t.e), || {
        t.c.try_create_mission(&title, &MissionKind::MarketForecast, &T0, &(T0 + 10))
    });
    assert!(r.is_err());
    let s = spec(&t);
    let r = signed_only_by(&t, &mallory, "create_market", (s.clone(),).into_val(&t.e), || t.c.try_create_market(&s));
    assert!(r.is_err());
    let r = signed_only_by(&t, &mallory, "set_redstone_feed", (symbol_short!("ETH"), mallory.clone()).into_val(&t.e), || {
        t.c.try_set_redstone_feed(&symbol_short!("ETH"), &mallory)
    });
    assert!(r.is_err());
    // void: create a disputed market (voidable by the admin) and try as mallory.
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_800, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    let r = signed_only_by(&t, &mallory, "void", (m,).into_val(&t.e), || t.c.try_void(&m));
    assert!(r.is_err());
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Disputed);
    assert_eq!(t.c.counts(), (1, 1));
    assert_ne!(t.c.redstone_feed(&symbol_short!("ETH")), Some(mallory));
    // Sanity: the admin's own signature works.
    let admin = t.c.config().admin;
    signed_only_by(&t, &admin, "void", (m,).into_val(&t.e), || t.c.void(&m));
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Void);
}

#[test]
fn player_actions_require_the_players_signature() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let alice = players(&t, 1).remove(0);
    let mallory = Address::generate(&t.e);
    // Mallory cannot register, predict or claim on Alice's behalf.
    let r = signed_only_by(&t, &mallory, "register", (alice.clone(),).into_val(&t.e), || t.c.try_register(&alice));
    assert!(r.is_err());
    let r = signed_only_by(&t, &mallory, "predict", (alice.clone(), m, false, 1000i128).into_val(&t.e), || t.c.try_predict(&alice, &m, &false, &1000));
    assert!(r.is_err());
    assert_eq!(t.c.points(&alice), POINTS_ALLOWANCE);
    t.c.predict(&alice, &m, &true, &100);
    feed(&t, 1_600, 1_600, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    let r = signed_only_by(&t, &mallory, "claim", (alice.clone(), m).into_val(&t.e), || t.c.try_claim(&alice, &m));
    assert!(r.is_err());
    assert!(!t.c.prediction(&m, &alice).unwrap().claimed);
}

#[test]
fn invalid_forecasts_are_refused() {
    let t = setup();
    let mut s = spec(&t);
    s.open = T0 + 100;
    let m = t.c.create_market(&s);
    let ps = players(&t, 1);
    let stranger = Address::generate(&t.e); // never registered
    // Before open.
    assert_eq!(t.c.try_predict(&ps[0], &m, &true, &10).unwrap_err().unwrap(), err(ArenaError::MarketClosed));
    t.e.ledger().set_timestamp(T0 + 100);
    // Unregistered player has no points.
    assert_eq!(t.c.try_predict(&stranger, &m, &true, &1).unwrap_err().unwrap(), err(ArenaError::InsufficientPoints));
    // Zero / negative / over balance.
    for pts in [0i128, -1, -1000, i128::MIN, POINTS_ALLOWANCE + 1] {
        assert_eq!(t.c.try_predict(&ps[0], &m, &true, &pts).unwrap_err().unwrap(), err(ArenaError::InsufficientPoints), "{pts}");
    }
    // Unknown market.
    assert_eq!(t.c.try_predict(&ps[0], &999, &true, &10).unwrap_err().unwrap(), err(ArenaError::MarketNotFound));
    // Exactly the whole balance at exactly `open` is fine; a second prediction is not,
    // whatever side or size.
    t.c.predict(&ps[0], &m, &false, &POINTS_ALLOWANCE);
    assert_eq!(t.c.points(&ps[0]), 0);
    assert_eq!(t.c.try_predict(&ps[0], &m, &true, &1).unwrap_err().unwrap(), err(ArenaError::AlreadyPredicted));
    // Re-registering does not refill the allowance.
    assert_eq!(t.c.register(&ps[0]), 0);
    assert_eq!(t.c.points(&ps[0]), 0);
    // One second before close is the last accepted instant.
    let late = players(&t, 2);
    t.e.ledger().set_timestamp(T0 + 3_599);
    t.c.predict(&late[0], &m, &true, &1);
    t.e.ledger().set_timestamp(T0 + 3_600);
    assert_eq!(t.c.try_predict(&late[1], &m, &true, &1).unwrap_err().unwrap(), err(ArenaError::MarketClosed));
    let mk = t.c.market(&m).unwrap();
    assert_eq!((mk.yes_points, mk.no_points, mk.yes_count, mk.no_count), (1, POINTS_ALLOWANCE, 1, 1));
}

#[test]
fn cannot_predict_on_a_settled_market() {
    let t = setup();
    let mut s = spec(&t);
    s.close = T0 + 7_200;
    s.resolve_at = T0 + 7_200;
    let m = t.c.create_market(&s);
    let ps = players(&t, 1);
    feed(&t, 1_600, 1_600, 0);
    t.e.ledger().set_timestamp(T0 + 7_200);
    t.c.resolve(&m);
    assert_eq!(t.c.try_predict(&ps[0], &m, &true, &1).unwrap_err().unwrap(), err(ArenaError::MarketClosed));
}

#[test]
fn invalid_resolutions_are_refused() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_600, 0);
    // One second before resolve_at.
    t.e.ledger().set_timestamp(T0 + 7_199);
    assert_eq!(t.c.try_resolve(&m).unwrap_err().unwrap(), err(ArenaError::TooEarly));
    assert_eq!(t.c.market(&m).unwrap().last_check, ResolveCheck::NotAttempted);
    // Exactly at resolve_at, anyone can resolve.
    t.e.ledger().set_timestamp(T0 + 7_200);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    // Already resolved: final, even if the oracles later change.
    feed(&t, 1_000, 1_000, 0);
    assert_eq!(t.c.try_resolve(&m).unwrap_err().unwrap(), err(ArenaError::InvalidState));
    assert_eq!(t.c.market(&m).unwrap().outcome, Some(true));
    // Unknown market.
    assert_eq!(t.c.try_resolve(&999).unwrap_err().unwrap(), err(ArenaError::MarketNotFound));
    // A void market cannot be resolved.
    let m2 = t.c.create_market(&spec(&t));
    t.e.ledger().set_timestamp(T0 + 7_200 + 86_401);
    t.c.void(&m2);
    assert_eq!(t.c.try_resolve(&m2).unwrap_err().unwrap(), err(ArenaError::InvalidState));
}

#[test]
fn missing_oracles_leave_market_unresolved() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    t.e.ledger().set_timestamp(T0 + 7_300);
    // Reflector has no price at all.
    assert_eq!(t.c.resolve(&m), ResolveCheck::MissingPrimary);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Unresolved);
    // Reflector present, RedStone feed never written (its read panics).
    t.refl.set(&(1_600 * E14), &(T0 + 7_200));
    assert_eq!(t.c.resolve(&m), ResolveCheck::MissingSecondary);
    // RedStone reports a zero price.
    t.reds.set(&0, &((T0 + 7_200) * 1000));
    assert_eq!(t.c.resolve(&m), ResolveCheck::MissingSecondary);
    // RedStone price too large to scale into i128 is treated as missing.
    t.reds.set(&u128::MAX, &((T0 + 7_200) * 1000));
    assert_eq!(t.c.resolve(&m), ResolveCheck::MissingSecondary);
    let mk = t.c.market(&m).unwrap();
    assert_eq!((mk.status, mk.outcome), (MarketStatus::Unresolved, None));
    // RedStone written too far *after* T is stale as well.
    feed(&t, 1_600, 1_600, 3_601);
    assert_eq!(t.c.resolve(&m), ResolveCheck::StaleSecondary);
    // Finally a good pair resolves it.
    feed(&t, 1_600, 1_600, 3_600);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
}

#[test]
fn stale_primary_is_retryable_and_staleness_bound_is_inclusive() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.refl.set(&(1_600 * E14), &(T0 + 7_200 - 601));
    t.reds.set(&(1_600 * 100_000_000), &((T0 + 7_200) * 1000));
    assert_eq!(t.c.resolve(&m), ResolveCheck::StalePrimary);
    t.refl.set(&(1_600 * E14), &(T0 + 7_200 - 600));
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
}

#[test]
fn disputed_market_is_retryable_by_anyone() {
    // Disputed is not terminal: resolve() accepts Open | Disputed | Unresolved.
    // If the secondary later agrees (still within max_skew of T) the market resolves.
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_700, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Disagree);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Disputed);
    feed(&t, 1_600, 1_601, 60);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    assert_eq!(t.c.market(&m).unwrap().status, MarketStatus::Resolved);
}

#[test]
fn equal_to_strike_is_neither_above_nor_below() {
    let t = setup();
    let m_above = t.c.create_market(&spec(&t));
    let mut s = spec(&t);
    s.comparator = Comparator::Below;
    let m_below = t.c.create_market(&s);
    feed(&t, 1_500, 1_500, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m_above), ResolveCheck::Ok);
    assert_eq!(t.c.resolve(&m_below), ResolveCheck::Ok);
    assert_eq!(t.c.market(&m_above).unwrap().outcome, Some(false));
    assert_eq!(t.c.market(&m_below).unwrap().outcome, Some(false));
}

#[test]
fn tolerance_bound_is_inclusive() {
    let t = setup();
    let m = t.c.create_market(&spec(&t)); // 100 bps
    // 1600 vs 1616 = exactly 100 bps.
    feed(&t, 1_600, 1_616, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Ok);
    assert_eq!(t.c.market(&m).unwrap().snapshot.deviation_bps, 100);
    let m2 = t.c.create_market(&spec(&t));
    feed(&t, 1_600, 1_617, 0);
    assert_eq!(t.c.resolve(&m2), ResolveCheck::Disagree);
}

#[test]
fn claim_rules() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 2);
    let outsider = players(&t, 1).remove(0);
    t.c.predict(&ps[0], &m, &true, &100);
    t.c.predict(&ps[1], &m, &false, &100);
    // Open market.
    assert_eq!(t.c.try_claim(&ps[0], &m).unwrap_err().unwrap(), err(ArenaError::NotSettled));
    // Unresolved and Disputed markets.
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.resolve(&m), ResolveCheck::MissingPrimary);
    assert_eq!(t.c.try_claim(&ps[0], &m).unwrap_err().unwrap(), err(ArenaError::NotSettled));
    feed(&t, 1_600, 1_800, 0);
    assert_eq!(t.c.resolve(&m), ResolveCheck::Disagree);
    assert_eq!(t.c.try_claim(&ps[0], &m).unwrap_err().unwrap(), err(ArenaError::NotSettled));
    // No prediction / unknown market.
    assert_eq!(t.c.try_claim(&outsider, &m).unwrap_err().unwrap(), err(ArenaError::NoPrediction));
    assert_eq!(t.c.try_claim(&ps[0], &999).unwrap_err().unwrap(), err(ArenaError::MarketNotFound));
    // Resolve, then claim twice (winner and loser).
    feed(&t, 1_600, 1_600, 0);
    t.c.resolve(&m);
    assert_eq!(t.c.claim(&ps[0], &m), 200);
    assert_eq!(t.c.claim(&ps[1], &m), 0);
    assert_eq!(t.c.try_claim(&ps[0], &m).unwrap_err().unwrap(), err(ArenaError::AlreadyClaimed));
    assert_eq!(t.c.try_claim(&ps[1], &m).unwrap_err().unwrap(), err(ArenaError::AlreadyClaimed));
    assert_eq!((t.c.points(&ps[0]), t.c.points(&ps[1])), (1_100, 900));
}

#[test]
fn void_claim_cannot_be_repeated() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 1);
    t.c.predict(&ps[0], &m, &true, &250);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m); // MissingPrimary -> Unresolved -> voidable at once
    t.c.void(&m);
    assert_eq!(t.c.claim(&ps[0], &m), 250);
    assert_eq!(t.c.try_claim(&ps[0], &m).unwrap_err().unwrap(), err(ArenaError::AlreadyClaimed));
    assert_eq!(t.c.points(&ps[0]), POINTS_ALLOWANCE);
}

#[test]
fn void_rules() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    // Open after resolve_at but inside the 24h grace: not voidable.
    t.e.ledger().set_timestamp(T0 + 7_200 + 86_400);
    assert_eq!(t.c.try_void(&m).unwrap_err().unwrap(), err(ArenaError::InvalidState));
    // After the grace period an Open (never resolved) market can be voided.
    t.e.ledger().set_timestamp(T0 + 7_200 + 86_401);
    t.c.void(&m);
    assert_eq!(t.c.try_void(&m).unwrap_err().unwrap(), err(ArenaError::InvalidState)); // twice
    assert_eq!(t.c.try_void(&999).unwrap_err().unwrap(), err(ArenaError::MarketNotFound));
}

#[test]
fn payouts_never_exceed_the_pool() {
    // Integer division rounds every winner's share down, so the sum of payouts is
    // at most the total staked: points cannot be created by claiming.
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 5);
    let stakes = [(true, 1i128), (true, 1), (true, 1), (false, 2), (false, 999)];
    for (p, (yes, pts)) in ps.iter().zip(stakes) {
        t.c.predict(p, &m, &yes, &pts);
    }
    feed(&t, 1_600, 1_600, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    let paid: i128 = ps.iter().map(|p| t.c.claim(p, &m)).sum();
    let pool: i128 = stakes.iter().map(|s| s.1).sum();
    assert!(paid <= pool, "paid {paid} > pool {pool}");
    assert_eq!(paid, 3 * (1 + 1001 / 3)); // 3 winners, each 1 + floor(1*1001/3)
    let total: i128 = ps.iter().map(|p| t.c.points(p)).sum();
    assert!(total <= 5 * POINTS_ALLOWANCE);
}

#[test]
fn nobody_on_winning_side_burns_the_pool() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    let ps = players(&t, 2);
    t.c.predict(&ps[0], &m, &false, &100);
    t.c.predict(&ps[1], &m, &false, &50);
    feed(&t, 1_600, 1_600, 0);
    t.e.ledger().set_timestamp(T0 + 7_300);
    t.c.resolve(&m);
    assert_eq!(t.c.claim(&ps[0], &m), 0);
    assert_eq!(t.c.claim(&ps[1], &m), 0);
}

#[test]
fn sybil_registration_is_unlimited_per_address() {
    // Accepted limitation (A-02): any fresh address receives a new allowance.
    let t = setup();
    let ps = players(&t, 25);
    let total: i128 = ps.iter().map(|p| t.c.points(p)).sum();
    assert_eq!(total, 25 * POINTS_ALLOWANCE);
    assert_eq!(t.c.players().len(), 25);
}

#[test]
#[ignore = "BUG(A-01, Medium): Players list lives in instance storage; after ~1.6k registrations the instance entry exceeds the 64 KiB ledger-entry limit and register() fails for everyone (slow: ~2 min) — fix requires redeploy, pending lead/user decision"]
fn registration_keeps_working_after_many_players() {
    let t = setup();
    for _ in 0..2_000 {
        t.c.register(&Address::generate(&t.e));
    }
    let late = Address::generate(&t.e);
    assert_eq!(t.c.register(&late), POINTS_ALLOWANCE);
}

#[test]
#[ignore = "BUG(A-03, Low): an absurd RedStone price (fits i128 after scaling) overflows `diff * 10_000` and aborts resolve() instead of recording Disagree — fix requires redeploy, pending lead/user decision"]
fn absurd_secondary_price_is_disputed_not_aborted() {
    let t = setup();
    let m = t.c.create_market(&spec(&t));
    t.refl.set(&(1_600 * E14), &(T0 + 7_200));
    t.reds.set(&1_000_000_000_000_000_000_000_000_000_000u128, &((T0 + 7_200) * 1000)); // 1e30 (8 dec)
    t.e.ledger().set_timestamp(T0 + 7_300);
    assert_eq!(t.c.try_resolve(&m), Ok(Ok(ResolveCheck::Disagree)));
}

#[test]
fn invalid_market_specs_more_cases() {
    let t = setup();
    let cases: std::vec::Vec<fn(&mut MarketSpec)> = std::vec![
        |s| s.resolve_at = s.close - 1,
        |s| s.strike = 0,
        |s| s.strike = -1,
        |s| s.tolerance_bps = 0,
        |s| s.tolerance_bps = 1_001,
        |s| s.open = s.close + 1,
    ];
    for f in cases {
        let mut s = spec(&t);
        f(&mut s);
        assert_eq!(t.c.try_create_market(&s).unwrap_err().unwrap(), err(ArenaError::InvalidTimes));
    }
    let mut s = spec(&t);
    s.mission_id = 42;
    assert_eq!(t.c.try_create_market(&s).unwrap_err().unwrap(), err(ArenaError::MissionNotFound));
    // Single-source markets do not need a RedStone feed.
    let mut s = spec(&t);
    s.asset = symbol_short!("DOGE");
    s.require_two_sources = false;
    assert!(t.c.try_create_market(&s).is_ok());
    // Mission end must be after start.
    assert_eq!(
        t.c.try_create_mission(&String::from_str(&t.e, "x"), &MissionKind::RiskManagement, &T0, &T0).unwrap_err().unwrap(),
        err(ArenaError::InvalidTimes)
    );
}
