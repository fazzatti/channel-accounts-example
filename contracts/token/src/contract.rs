// SPDX-License-Identifier: MIT
// Compatible with OpenZeppelin Stellar Soroban Contracts ^0.4.1

use soroban_sdk::{contract, contractimpl, Address, Env, String, Symbol, Vec};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::default_impl;
use stellar_tokens::fungible::{Base, FungibleToken};

#[contract]
pub struct FifoToken;

#[contractimpl]
impl FifoToken {
    pub fn __constructor(e: &Env, admin: Address) {
        Base::set_metadata(
            e,
            18,
            String::from_str(e, "FifoToken"),
            String::from_str(e, "FIFO"),
        );
        access_control::set_admin(e, &admin);
    }

    pub fn grant_role_batch(e: &Env, caller: Address, users: Vec<Address>, role: Symbol) {
        for (index, user) in users.iter().enumerate() {
            if index == 0 {
                access_control::grant_role(e, &caller, &user, &role);
            } else {
                access_control::grant_role_no_auth(e, &caller, &user, &role);
            }
        }
    }
}

#[default_impl]
#[contractimpl]
impl FungibleToken for FifoToken {
    type ContractType = Base;
}

//
// Utils
//

#[default_impl]
#[contractimpl]
impl AccessControl for FifoToken {}
