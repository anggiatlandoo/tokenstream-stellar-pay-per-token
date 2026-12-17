//! TokenStream — pay-per-token inference payment channels on Stellar.
//!
//! A payer escrows a deposit in this Soroban contract at an agreed
//! price per generated token. As inference streams, cumulative token
//! counts are metered on-chain (monotonic, signed-style accounting:
//! every update must exceed the last, and total cost can never exceed
//! the deposit). On settle, the provider is paid exactly
//! `tokens_metered * price_per_token` and the unused remainder is
//! refunded to the payer in the same transaction. No subscription,
//! no prepaid credits that expire, no overcharge: you pay for the
//! tokens that were actually generated, and nothing else.

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
};

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Channel {
    pub payer: Address,
    pub provider: Address,
    pub token: Address,
    pub deposit: i128,
    pub price_per_token: i128,
    pub tokens_metered: u64,
    pub opened_at: u64,
    pub closed: bool,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Channel(u64),
    NextId,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    ChannelNotFound = 2,
    ChannelClosed = 3,
    NonMonotonicMeter = 4,
    ExceedsDeposit = 5,
    NothingToRefund = 6,
}

#[contractevent(topics = ["channel_opened"])]
#[derive(Clone, Debug, PartialEq)]
pub struct ChannelOpened {
    #[topic]
    pub channel_id: u64,
    pub payer: Address,
    pub provider: Address,
    pub deposit: i128,
    pub price_per_token: i128,
}

#[contractevent(topics = ["tokens_metered"])]
#[derive(Clone, Debug, PartialEq)]
pub struct TokensMetered {
    #[topic]
    pub channel_id: u64,
    pub cumulative_tokens: u64,
    pub cost_so_far: i128,
}

#[contractevent(topics = ["channel_settled"])]
#[derive(Clone, Debug, PartialEq)]
pub struct ChannelSettled {
    #[topic]
    pub channel_id: u64,
    pub tokens_metered: u64,
    pub paid_to_provider: i128,
    pub refunded_to_payer: i128,
}

#[contract]
pub struct TokenStreamChannel;

#[contractimpl]
impl TokenStreamChannel {
    /// Open a channel: escrow `deposit` of `token` from payer into the
    /// contract at `price_per_token` (smallest token unit per token).
    pub fn open_channel(
        env: Env,
        payer: Address,
        provider: Address,
        token: Address,
        deposit: i128,
        price_per_token: i128,
    ) -> Result<u64, Error> {
        payer.require_auth();
        if deposit <= 0 || price_per_token <= 0 {
            return Err(Error::InvalidAmount);
        }
        token::Client::new(&env, &token).transfer(
            &payer,
            &env.current_contract_address(),
            &deposit,
        );
        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap_or(0);
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        let channel = Channel {
            payer: payer.clone(),
            provider: provider.clone(),
            token,
            deposit,
            price_per_token,
            tokens_metered: 0,
            opened_at: env.ledger().timestamp(),
            closed: false,
        };
        env.storage().persistent().set(&DataKey::Channel(id), &channel);
        ChannelOpened { channel_id: id, payer, provider, deposit, price_per_token }.publish(&env);
        Ok(id)
    }

    /// Meter a new cumulative token count. Provider authorizes; the
    /// count must strictly increase and its cost must fit the deposit.
    pub fn meter(env: Env, channel_id: u64, cumulative_tokens: u64) -> Result<i128, Error> {
        let mut channel = Self::load(&env, channel_id)?;
        channel.provider.require_auth();
        if channel.closed {
            return Err(Error::ChannelClosed);
        }
        if cumulative_tokens <= channel.tokens_metered {
            return Err(Error::NonMonotonicMeter);
        }
        let cost = cumulative_tokens as i128 * channel.price_per_token;
        if cost > channel.deposit {
            return Err(Error::ExceedsDeposit);
        }
        channel.tokens_metered = cumulative_tokens;
        env.storage().persistent().set(&DataKey::Channel(channel_id), &channel);
        TokensMetered { channel_id, cumulative_tokens, cost_so_far: cost }.publish(&env);
        Ok(cost)
    }

    /// Settle: pay provider for metered tokens, refund the rest.
    /// Either party may trigger settlement.
    pub fn settle(env: Env, channel_id: u64, caller: Address) -> Result<Channel, Error> {
        caller.require_auth();
        let mut channel = Self::load(&env, channel_id)?;
        if channel.closed {
            return Err(Error::ChannelClosed);
        }
        let paid = channel.tokens_metered as i128 * channel.price_per_token;
        let refund = channel.deposit - paid;
        let client = token::Client::new(&env, &channel.token);
        if paid > 0 {
            client.transfer(&env.current_contract_address(), &channel.provider, &paid);
        }
        if refund > 0 {
            client.transfer(&env.current_contract_address(), &channel.payer, &refund);
        }
        channel.closed = true;
        env.storage().persistent().set(&DataKey::Channel(channel_id), &channel);
        ChannelSettled {
            channel_id,
            tokens_metered: channel.tokens_metered,
            paid_to_provider: paid,
            refunded_to_payer: refund,
        }
        .publish(&env);
        Ok(channel)
    }

    /// Refund an unused channel (no tokens metered yet) to the payer.
    pub fn refund(env: Env, channel_id: u64) -> Result<i128, Error> {
        let mut channel = Self::load(&env, channel_id)?;
        channel.payer.require_auth();
        if channel.closed {
            return Err(Error::ChannelClosed);
        }
        if channel.tokens_metered > 0 {
            return Err(Error::NothingToRefund);
        }
        token::Client::new(&env, &channel.token).transfer(
            &env.current_contract_address(),
            &channel.payer,
            &channel.deposit,
        );
        channel.closed = true;
        env.storage().persistent().set(&DataKey::Channel(channel_id), &channel);
        ChannelSettled {
            channel_id,
            tokens_metered: 0,
            paid_to_provider: 0,
            refunded_to_payer: channel.deposit,
        }
        .publish(&env);
        Ok(channel.deposit)
    }

    pub fn get_channel(env: Env, channel_id: u64) -> Result<Channel, Error> {
        Self::load(&env, channel_id)
    }

    pub fn channel_count(env: Env) -> u64 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }

    pub fn version(env: Env) -> u32 {
        let _ = env;
        1
    }

    fn load(env: &Env, channel_id: u64) -> Result<Channel, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Channel(channel_id))
            .ok_or(Error::ChannelNotFound)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::token::StellarAssetClient;

    fn setup() -> (Env, TokenStreamChannelClient<'static>, Address, Address, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TokenStreamChannel, ());
        let client = TokenStreamChannelClient::new(&env, &contract_id);
        let payer = Address::generate(&env);
        let provider = Address::generate(&env);
        let issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(issuer);
        let token = sac.address();
        StellarAssetClient::new(&env, &token).mint(&payer, &10_000_000);
        (env, client, payer, provider, token)
    }

    #[test]
    fn open_meter_settle_refunds_unused() {
        let (env, client, payer, provider, token) = setup();
        let id = client.open_channel(&payer, &provider, &token, &10_000_000, &1_000);
        assert_eq!(client.meter(&id, &400), 400_000);
        assert_eq!(client.meter(&id, &1_000), 1_000_000);
        let settled = client.settle(&id, &payer);
        assert!(settled.closed);
        let tc = token::Client::new(&env, &token);
        assert_eq!(tc.balance(&provider), 1_000_000);
        assert_eq!(tc.balance(&payer), 9_000_000);
    }

    #[test]
    fn meter_must_be_monotonic_and_fit_deposit() {
        let (_env, client, payer, provider, token) = setup();
        let id = client.open_channel(&payer, &provider, &token, &10_000_000, &1_000);
        client.meter(&id, &500);
        assert!(client.try_meter(&id, &500).is_err());
        assert!(client.try_meter(&id, &10_001).is_err());
    }

    #[test]
    fn refund_unused_channel() {
        let (env, client, payer, provider, token) = setup();
        let id = client.open_channel(&payer, &provider, &token, &10_000_000, &1_000);
        assert_eq!(client.refund(&id), 10_000_000);
        assert_eq!(token::Client::new(&env, &token).balance(&payer), 10_000_000);
        assert!(client.try_settle(&id, &payer).is_err());
    }

    #[test]
    fn rejects_invalid_amounts() {
        let (_env, client, payer, provider, token) = setup();
        assert!(client.try_open_channel(&payer, &provider, &token, &0, &1_000).is_err());
        assert!(client.try_open_channel(&payer, &provider, &token, &100, &0).is_err());
    }
}
