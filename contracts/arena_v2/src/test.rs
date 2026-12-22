extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger},
    Address, Env, String, U256,
};

const E14: i128 = 100_000_000_000_000; // 1 USD at 14 decimals
const T0: u64 = 1_800_000_000;
const HOUR: u64 = 3_600;

// -------------------------------------------------------------- oracle mocks
#[contract]
pub struct MockReflector;
#[contractimpl]
impl MockReflector {
    /// Historical value returned by `price(asset, ts)`; records the requested timestamp.
    pub fn set(e: Env, price: i128, ts: u64) {
        e.storage().instance().set(&0u32, &ReflectorPrice { price, timestamp: ts });
    }
    /// Latest value returned by `lastprice`.
    pub fn set_last(e: Env, price: i128, ts: u64) {
        e.storage().instance().set(&1u32, &ReflectorPrice { price, timestamp: ts });
    }
    pub fn clear_last(e: Env) {
        e.storage().instance().remove(&1u32);
    }
    pub fn price(e: Env, _asset: ReflectorAsset, timestamp: u64) -> Option<ReflectorPrice> {
        e.storage().instance().set(&2u32, &timestamp);
        e.storage().instance().get(&0u32)
    }
    pub fn lastprice(e: Env, _asset: ReflectorAsset) -> Option<ReflectorPrice> {
        e.storage().instance().get(&1u32)
    }
    pub fn asked(e: Env) -> u64 {
        e.storage().instance().get(&2u32).unwrap_or(0)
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
    c: ArenaV2Client<'static>,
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
    let id = e.register(ArenaV2, (admin, refl_id.clone()));
    let c = ArenaV2Client::new(&e, &id);
    c.set_redstone_feed(&symbol_short!("ETH"), &reds_id);
    let mission = c.create_mission(&String::from_str(&e, "ETH Price Challenge"), &MissionKind::MarketForecast, &T0, &(T0 + 30 * 86_400));
    let refl = MockReflectorClient::new(&e, &refl_id);
    let reds = MockRedStoneClient::new(&e, &reds_id);
    refl.set_last(&(1_500 * E14), &(T0 - 60));
    unsafe {
        T {
            c: core::mem::transmute::<ArenaV2Client<'_>, ArenaV2Client<'static>>(c),
            refl: core::mem::transmute::<MockReflectorClient<'_>, MockReflectorClient<'static>>(refl),
            reds: core::mem::transmute::<MockRedStoneClient<'_>, MockRedStoneClient<'static>>(reds),
            e,
            mission,
        }
    }
}

fn tspec(t: &T, asset: Symbol, two: bool) -> TemplateSpec {
    TemplateSpec {
        mission_id: t.mission,
        question: String::from_str(&t.e, "Will ETH/USD finish above its opening reference?"),
        asset,
        comparator: Comparator::Above,
        duration_secs: HOUR,
        max_open_age_secs: 900,
        max_staleness_secs: 600,
        max_skew_secs: HOUR,
        tolerance_bps: 100,
        require_two_sources: two,
        reward_points: 10,
    }
}

/// A one-hour, Reflector-only ETH template.
fn template(t: &T) -> u32 {
    t.c.publish_template(&tspec(t, symbol_short!("ETH"), false))
}

fn players(t: &T, n: usize) -> std::vec::Vec<Address> {
    (0..n)
        .map(|_| {
            let p = Address::generate(&t.e);
            t.c.register(&p);
            p
        })
        .collect()
}

fn opener(t: &T) -> Address {
    Address::generate(&t.e)
}

// -------------------------------------------------------------- missions & templates
#[test]
fn ids_start_after_v1_ranges() {
    let t = setup();
    assert_eq!(t.mission, 11);
    let tid = template(&t);
    assert_eq!(tid, 1);
    let m = t.c.open_round(&opener(&t), &tid);
    assert_eq!(m, 101);
    assert_eq!(t.c.counts(), (1, 1, 1));
}

#[test]
fn mission_requires_valid_window_and_can_be_cancelled_once() {
    let t = setup();
    assert!(t.c.try_create_mission(&String::from_str(&t.e, "x"), &MissionKind::MarketForecast, &T0, &T0).is_err());
    t.c.cancel_mission(&t.mission);
    assert!(t.c.mission(&t.mission).unwrap().cancelled);
    assert!(t.c.try_cancel_mission(&t.mission).is_err());
}

#[test]
fn template_validation() {
    let t = setup();
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.duration_secs = 60; // too short
    assert!(t.c.try_publish_template(&s).is_err());
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.tolerance_bps = 0;
    assert!(t.c.try_publish_template(&s).is_err());
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.tolerance_bps = 1_001;
    assert!(t.c.try_publish_template(&s).is_err());
    // two-source template for an asset without a RedStone feed
    assert!(t.c.try_publish_template(&tspec(&t, symbol_short!("XLM"), true)).is_err());
    // unknown mission
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.mission_id = 99;
    assert!(t.c.try_publish_template(&s).is_err());
    // non-market mission
    let tm = t.c.create_mission(&String::from_str(&t.e, "Risk"), &MissionKind::RiskManagement, &T0, &(T0 + 86_400));
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.mission_id = tm;
    assert!(t.c.try_publish_template(&s).is_err());
    // valid two-source template for ETH (feed registered)
    assert!(t.c.try_publish_template(&tspec(&t, symbol_short!("ETH"), true)).is_ok());
}

#[test]
fn admin_functions_require_admin_auth() {
    let e = Env::default();
    e.ledger().set_timestamp(T0);
    let admin = Address::generate(&e);
    let refl_id = e.register(MockReflector, ());
    let id = e.register(ArenaV2, (admin, refl_id));
    let c = ArenaV2Client::new(&e, &id);
    assert!(c.try_create_mission(&String::from_str(&e, "x"), &MissionKind::MarketForecast, &T0, &(T0 + 10)).is_err());
    assert!(c.try_set_redstone_feed(&symbol_short!("ETH"), &Address::generate(&e)).is_err());
}

// -------------------------------------------------------------- opening rounds
#[test]
fn open_round_captures_fresh_opening_reference_as_threshold() {
    let t = setup();
    let tid = template(&t);
    t.reds.set(&(1_501 * 100_000_000), &((T0 - 120) * 1000));
    let who = opener(&t);
    let id = t.c.open_round(&who, &tid);
    let m = t.c.market(&id).unwrap();
    assert_eq!(m.spec.strike, 1_500 * E14);
    assert_eq!(m.opening.reflector_price, 1_500 * E14);
    assert_eq!(m.opening.reflector_ts, T0 - 60);
    assert_eq!(m.opening.redstone_price, 1_501 * E14);
    assert_eq!(m.opening.redstone_ts, T0 - 120);
    assert_eq!(m.opening.opened_by, who);
    assert_eq!((m.spec.open, m.spec.close, m.spec.resolve_at), (T0, T0 + HOUR, T0 + HOUR));
    assert_eq!(m.status, MarketStatus::Open);
    assert_eq!(m.template_id, tid);
    assert_eq!(t.c.live_round(&tid), Some(id));
}

#[test]
fn open_round_rejects_stale_missing_or_future_opening_price() {
    let t = setup();
    let tid = template(&t);
    t.refl.set_last(&(1_500 * E14), &(T0 - 901)); // older than max_open_age
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    t.refl.set_last(&(1_500 * E14), &(T0 + 5)); // from the future
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    t.refl.set_last(&0, &T0); // non-positive
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    t.refl.clear_last(); // no data
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    assert_eq!(t.c.counts().1, 0);
}

#[test]
fn only_one_live_round_per_template_and_next_round_after_close() {
    let t = setup();
    let tid = template(&t);
    let first = t.c.open_round(&opener(&t), &tid);
    // duplicate open (e.g. a page refresh or a racing keeper) is rejected
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    t.e.ledger().set_timestamp(T0 + HOUR - 1);
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    // once closed, the next round opens with a new reference; the old threshold is unchanged
    t.e.ledger().set_timestamp(T0 + HOUR);
    t.refl.set_last(&(1_620 * E14), &(T0 + HOUR - 30));
    let second = t.c.open_round(&opener(&t), &tid);
    assert_eq!(second, first + 1);
    assert_eq!(t.c.market(&first).unwrap().spec.strike, 1_500 * E14);
    assert_eq!(t.c.market(&second).unwrap().spec.strike, 1_620 * E14);
    assert_eq!(t.c.live_round(&tid), Some(second));
}

#[test]
fn templates_are_independent() {
    let t = setup();
    let a = template(&t);
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.duration_secs = 4 * HOUR;
    let b = t.c.publish_template(&s);
    let ma = t.c.open_round(&opener(&t), &a);
    let mb = t.c.open_round(&opener(&t), &b);
    assert_ne!(ma, mb);
}

#[test]
fn open_round_respects_template_and_mission_state() {
    let t = setup();
    let tid = template(&t);
    t.c.set_template_active(&tid, &false);
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    t.c.set_template_active(&tid, &true);
    assert!(t.c.try_open_round(&opener(&t), &99).is_err()); // unknown template
    // round would end after the mission ends
    t.e.ledger().set_timestamp(T0 + 30 * 86_400 - HOUR + 1);
    t.refl.set_last(&(1_500 * E14), &(T0 + 30 * 86_400 - HOUR));
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
    // cancelled mission
    t.e.ledger().set_timestamp(T0 + 10);
    t.refl.set_last(&(1_500 * E14), &T0);
    t.c.cancel_mission(&t.mission);
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
}

#[test]
fn open_round_before_mission_start_rejected() {
    let t = setup();
    let later = t.c.create_mission(&String::from_str(&t.e, "Later"), &MissionKind::MarketForecast, &(T0 + 86_400), &(T0 + 5 * 86_400));
    let mut s = tspec(&t, symbol_short!("ETH"), false);
    s.mission_id = later;
    let tid = t.c.publish_template(&s);
    assert!(t.c.try_open_round(&opener(&t), &tid).is_err());
}

// -------------------------------------------------------------- predictions
#[test]
fn register_grants_points_once_and_counts_players() {
    let t = setup();
    let p = Address::generate(&t.e);
    assert!(!t.c.is_registered(&p));
    assert_eq!(t.c.register(&p), POINTS_ALLOWANCE);
    assert_eq!(t.c.register(&p), POINTS_ALLOWANCE);
    assert!(t.c.is_registered(&p));
    assert_eq!(t.c.player_count(), 1);
}

#[test]
fn prediction_window_and_rules() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    let ps = players(&t, 2);
    t.c.predict(&ps[0], &id, &true, &100);
    assert_eq!(t.c.points(&ps[0]), 900);
    assert!(t.c.try_predict(&ps[0], &id, &false, &10).is_err()); // one per market
    assert!(t.c.try_predict(&ps[1], &id, &true, &5_000).is_err()); // over balance
    assert!(t.c.try_predict(&ps[1], &id, &true, &0).is_err());
    t.e.ledger().set_timestamp(T0 + HOUR); // close
    assert!(t.c.try_predict(&ps[1], &id, &true, &10).is_err());
    let mk = t.c.market(&id).unwrap();
    assert_eq!((mk.yes_points, mk.yes_count, mk.no_count), (100, 1, 0));
    assert_eq!(t.c.prediction(&id, &ps[0]).unwrap().points, 100);
}

#[test]
fn unregistered_player_cannot_predict() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    assert!(t.c.try_predict(&Address::generate(&t.e), &id, &true, &10).is_err());
}

// -------------------------------------------------------------- resolution
#[test]
fn cannot_resolve_before_close() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    t.refl.set(&(1_600 * E14), &(T0 + HOUR));
    t.e.ledger().set_timestamp(T0 + HOUR - 1);
    assert!(t.c.try_resolve(&id).is_err());
}

#[test]
fn resolves_with_observation_at_close_time() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    let ps = players(&t, 2);
    t.c.predict(&ps[0], &id, &true, &100);
    t.c.predict(&ps[1], &id, &false, &300);
    // Resolve 3 h late: the contract still asks Reflector for the slot at T, not "now".
    t.e.ledger().set_timestamp(T0 + 4 * HOUR);
    t.refl.set(&(1_510 * E14), &(T0 + HOUR));
    assert_eq!(t.c.resolve(&id), ResolveCheck::Ok);
    let t_obs = T0 + HOUR;
    assert_eq!(t.refl.asked(), t_obs - t_obs % 300);
    let m = t.c.market(&id).unwrap();
    assert_eq!((m.status, m.outcome), (MarketStatus::Resolved, Some(true)));
    assert_eq!(m.snapshot.sources, 1);
    // winner: 100 + 100*300/100 = 400; loser: 0
    assert_eq!(t.c.claim(&ps[0], &id), 400);
    assert_eq!(t.c.claim(&ps[1], &id), 0);
    assert_eq!(t.c.points(&ps[0]), 1_300);
    assert_eq!(t.c.points(&ps[1]), 700);
    assert!(t.c.try_claim(&ps[0], &id).is_err()); // no double claim
    assert!(t.c.try_resolve(&id).is_err()); // final
}

#[test]
fn equal_to_threshold_is_no_for_above() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    t.e.ledger().set_timestamp(T0 + HOUR);
    t.refl.set(&(1_500 * E14), &(T0 + HOUR));
    assert_eq!(t.c.resolve(&id), ResolveCheck::Ok);
    assert_eq!(t.c.market(&id).unwrap().outcome, Some(false));
}

#[test]
fn stale_or_missing_primary_is_unresolved_then_retryable() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    t.e.ledger().set_timestamp(T0 + HOUR);
    assert_eq!(t.c.resolve(&id), ResolveCheck::MissingPrimary);
    t.refl.set(&(1_600 * E14), &(T0 + HOUR - 601)); // beyond max_staleness
    assert_eq!(t.c.resolve(&id), ResolveCheck::StalePrimary);
    assert_eq!(t.c.market(&id).unwrap().status, MarketStatus::Unresolved);
    t.refl.set(&(1_600 * E14), &(T0 + HOUR - 100));
    assert_eq!(t.c.resolve(&id), ResolveCheck::Ok);
}

#[test]
fn two_source_round_agree_disagree_split_and_stale() {
    let t = setup();
    let tid = t.c.publish_template(&tspec(&t, symbol_short!("ETH"), true));
    let close = T0 + HOUR;

    // agree
    let a = t.c.open_round(&opener(&t), &tid);
    t.e.ledger().set_timestamp(close);
    t.refl.set(&(1_600 * E14), &close);
    t.reds.set(&(1_601 * 100_000_000), &((close - 600) * 1000));
    assert_eq!(t.c.resolve(&a), ResolveCheck::Ok);
    let m = t.c.market(&a).unwrap();
    assert_eq!((m.snapshot.sources, m.snapshot.redstone_price), (2, 1_601 * E14));

    // disagree beyond tolerance (100 bps) → Disputed
    t.refl.set_last(&(1_600 * E14), &close);
    let b = t.c.open_round(&opener(&t), &tid);
    let close_b = close + HOUR;
    t.e.ledger().set_timestamp(close_b);
    t.refl.set(&(1_700 * E14), &close_b);
    t.reds.set(&(1_800 * 100_000_000), &(close_b * 1000));
    assert_eq!(t.c.resolve(&b), ResolveCheck::Disagree);
    assert_eq!(t.c.market(&b).unwrap().status, MarketStatus::Disputed);

    // within tolerance but on opposite sides of the threshold → OutcomeSplit (Disputed)
    t.refl.set_last(&(2_000 * E14), &close_b);
    let c = t.c.open_round(&opener(&t), &tid);
    let close_c = close_b + HOUR;
    t.e.ledger().set_timestamp(close_c);
    t.refl.set(&(2_001 * E14), &close_c);
    t.reds.set(&(1_999 * 100_000_000), &(close_c * 1000));
    assert_eq!(t.c.resolve(&c), ResolveCheck::OutcomeSplit);

    // RedStone too far from T → Unresolved (never uses an arbitrary later price)
    t.refl.set_last(&(2_000 * E14), &close_c);
    let d = t.c.open_round(&opener(&t), &tid);
    let close_d = close_c + HOUR;
    t.e.ledger().set_timestamp(close_d + 3 * HOUR);
    t.refl.set(&(2_050 * E14), &close_d);
    t.reds.set(&(2_050 * 100_000_000), &((close_d + 2 * HOUR) * 1000));
    assert_eq!(t.c.resolve(&d), ResolveCheck::StaleSecondary);
    assert_eq!(t.c.market(&d).unwrap().status, MarketStatus::Unresolved);
}

#[test]
fn huge_prices_do_not_panic_resolution() {
    let t = setup();
    let tid = t.c.publish_template(&tspec(&t, symbol_short!("ETH"), true));
    let id = t.c.open_round(&opener(&t), &tid);
    t.e.ledger().set_timestamp(T0 + HOUR);
    t.refl.set(&(i128::MAX / 2), &(T0 + HOUR));
    t.reds.set(&1, &((T0 + HOUR) * 1000));
    // overflow in the deviation maths is treated as a dispute
    assert_eq!(t.c.resolve(&id), ResolveCheck::Disagree);
}

// -------------------------------------------------------------- void
#[test]
fn void_rules_admin_early_and_anyone_after_grace() {
    let t = setup();
    let tid = template(&t);
    let id = t.c.open_round(&opener(&t), &tid);
    let ps = players(&t, 1);
    t.c.predict(&ps[0], &id, &true, &250);
    // Open market inside grace: nobody may void it
    t.e.ledger().set_timestamp(T0 + HOUR);
    assert!(t.c.try_void(&id).is_err());
    // Unresolved: admin may void (mock_all_auths covers admin auth)
    assert_eq!(t.c.resolve(&id), ResolveCheck::MissingPrimary);
    t.c.void(&id);
    assert_eq!(t.c.market(&id).unwrap().status, MarketStatus::Void);
    assert_eq!(t.c.claim(&ps[0], &id), 250); // refund
    assert!(t.c.try_void(&id).is_err());
}

#[test]
fn permissionless_void_after_grace_needs_no_admin() {
    let e = Env::default();
    e.ledger().set_timestamp(T0);
    let admin = Address::generate(&e);
    let refl_id = e.register(MockReflector, ());
    let id = e.register(ArenaV2, (admin.clone(), refl_id.clone()));
    let c = ArenaV2Client::new(&e, &id);
    let refl = MockReflectorClient::new(&e, &refl_id);
    refl.set_last(&(1_500 * E14), &(T0 - 10));
    // admin setup and the round opening use mocked auth; void itself is checked without it
    e.mock_all_auths();
    let mission = c.create_mission(&String::from_str(&e, "m"), &MissionKind::MarketForecast, &T0, &(T0 + 10 * 86_400));
    let tid = c.publish_template(&TemplateSpec {
        mission_id: mission,
        question: String::from_str(&e, "q"),
        asset: symbol_short!("ETH"),
        comparator: Comparator::Above,
        duration_secs: HOUR,
        max_open_age_secs: 900,
        max_staleness_secs: 600,
        max_skew_secs: HOUR,
        tolerance_bps: 100,
        require_two_sources: false,
        reward_points: 10,
    });
    let m = c.open_round(&Address::generate(&e), &tid);
    e.set_auths(&[]);
    e.ledger().set_timestamp(T0 + HOUR + VOID_GRACE_SECS); // not yet past grace
    assert!(c.try_void(&m).is_err());
    e.ledger().set_timestamp(T0 + HOUR + VOID_GRACE_SECS + 1);
    c.void(&m); // no auth at all
    assert_eq!(c.market(&m).unwrap().status, MarketStatus::Void);
}

#[test]
fn resolved_market_cannot_be_voided_and_open_market_cannot_be_claimed() {
    let t = setup();
    let id = t.c.open_round(&opener(&t), &template(&t));
    let ps = players(&t, 1);
    t.c.predict(&ps[0], &id, &false, &10);
    assert!(t.c.try_claim(&ps[0], &id).is_err()); // not settled
    t.e.ledger().set_timestamp(T0 + HOUR);
    t.refl.set(&(1_400 * E14), &(T0 + HOUR));
    t.c.resolve(&id);
    assert!(t.c.try_void(&id).is_err());
    t.e.ledger().set_timestamp(T0 + HOUR + 2 * VOID_GRACE_SECS);
    assert!(t.c.try_void(&id).is_err());
    assert_eq!(t.c.claim(&ps[0], &id), 10); // sole NO winner gets stake back (empty losing pool)
}
