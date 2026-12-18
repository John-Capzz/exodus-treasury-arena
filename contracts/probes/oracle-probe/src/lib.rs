//! Phase 1 Proof C: cross-contract reads of Reflector (SEP-40) and RedStone from Soroban.
#![no_std]
use soroban_sdk::{contract, contractclient, contractimpl, contracttype, Address, Env, Symbol, U256};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReflectorPrice {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "ReflectorClient")]
#[allow(dead_code)]
pub trait Reflector {
    fn lastprice(e: Env, asset: Asset) -> Option<ReflectorPrice>;
    fn price(e: Env, asset: Asset, timestamp: u64) -> Option<ReflectorPrice>;
    fn decimals(e: Env) -> u32;
}

#[contractclient(name = "RedStoneClient")]
#[allow(dead_code)]
pub trait RedStone {
    fn read_price_and_timestamp(e: Env) -> (U256, u64);
    fn decimals(e: Env) -> u64;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Probe {
    pub reflector_price: i128,
    pub reflector_ts: u64,
    pub reflector_decimals: u32,
    pub redstone_price: U256,
    pub redstone_ts_ms: u64,
    pub redstone_decimals: u64,
    pub ledger_ts: u64,
}

#[contract]
pub struct OracleProbe;

#[contractimpl]
impl OracleProbe {
    pub fn read(e: Env, reflector: Address, redstone: Address, asset: Symbol) -> Probe {
        let r = ReflectorClient::new(&e, &reflector);
        let p = r.lastprice(&Asset::Other(asset)).expect("reflector: no price");
        let s = RedStoneClient::new(&e, &redstone);
        let (sp, sts) = s.read_price_and_timestamp();
        Probe {
            reflector_price: p.price,
            reflector_ts: p.timestamp,
            reflector_decimals: r.decimals(),
            redstone_price: sp,
            redstone_ts_ms: sts,
            redstone_decimals: s.decimals(),
            ledger_ts: e.ledger().timestamp(),
        }
    }

    pub fn read_at(e: Env, reflector: Address, asset: Symbol, timestamp: u64) -> Option<ReflectorPrice> {
        ReflectorClient::new(&e, &reflector).price(&Asset::Other(asset), &timestamp)
    }
}
