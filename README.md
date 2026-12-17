# TokenStream — Pay Per Token on Stellar

**1,000 tokens metered, 0.1 XLM paid, 0.9 XLM refunded — streaming micropayments for AI inference on Stellar.**

AI inference is sold in subscriptions and expiring credit packs. TokenStream bills it the way it is actually produced: per generated token. A payer escrows a deposit in a Soroban payment-channel contract at an agreed price per token. As tokens stream, cumulative counts are metered on-chain. On settle, the provider is paid exactly `tokens × price` and the unused remainder is refunded to the payer in the same transaction.

## Results first

Real run on Stellar testnet, read back and verified:

| Step | Amount | Transaction |
|---|---|---|
| Channel opened, deposit escrowed | 1.0000000 XLM | [b6af6c4f…](https://stellar.expert/explorer/testnet/tx/b6af6c4fd087d0d74d9cc8d214d7148f1d6adb858a3deb0854a3c436b9f04153) |
| Tokens metered (cumulative) | 1,000 tokens | [86a6dc0c…](https://stellar.expert/explorer/testnet/tx/86a6dc0c9f9f551ac1969916f55d66e4525592c3e458d394b4bebae94176d015) |
| Settled: provider paid | 0.1000000 XLM | [19880a73…](https://stellar.expert/explorer/testnet/tx/19880a73dff875d8e8dc3c630bc41231cec83aea760ff2c4ff3577358e2129f4) |
| Settled: payer refunded | 0.9000000 XLM | same transaction |

- Contract (testnet): [`CBGYMJWX3SUI7YVRQPGKXIW4JFNO4H6UNXZUXILCPAAMLPZTGIO2TBY2`](https://stellar.expert/explorer/testnet/contract/CBGYMJWX3SUI7YVRQPGKXIW4JFNO4H6UNXZUXILCPAAMLPZTGIO2TBY2)
- Price: 1,000 stroops (0.0001 XLM) per token · Deposit: 10,000,000 stroops (1 XLM)
- Full record: [`demo.json`](demo.json)

![TokenStream](panels/panel-1-hero.gif)
![Token flow](panels/panel-4-flow.gif)
![How it works](panels/panel-2-how.gif)
![Anchored on-chain](panels/panel-3-proof.gif)

## Try it in 30 seconds

Open `index.html` (or serve the folder) and press **Start stream**. Tokens generate, cost ticks up per token, refundable balance ticks down. **Settle now** shows the exact provider payment and payer refund. No wallet connection is needed to view the demo.

Honest labels: the inference stream on the page is simulated; the escrow, metering, settlement, and refund above are real Soroban contract calls on Stellar testnet.

## How it works

1. **Open** — `open_channel(payer, provider, token, deposit, price_per_token)` escrows the deposit in the contract.
2. **Meter** — `meter(channel_id, cumulative_tokens)` records monotonic cumulative counts, authorized by the provider. Counts must strictly increase; total cost can never exceed the deposit.
3. **Settle** — `settle(channel_id, caller)` pays the provider `tokens × price` and refunds the remainder atomically. Either party can trigger it.
4. **Refund** — `refund(channel_id)` returns an unused channel in full to the payer.

Events: `channel_opened`, `tokens_metered`, `channel_settled`. Views: `get_channel`, `channel_count`, `version`.

## Run it

Website (no build step):

```bash
npx serve .
```

Contract tests:

```bash
cd contracts/tokenstream-channel
cargo test
cargo build --release --target wasm32v1-none
```

Redeploy the testnet demo (disposable Friendbot accounts, secrets generated in memory and never printed):

```bash
npm install
node contracts/tokenstream-channel/scripts/deploy-testnet.js
```

## Limits, stated plainly

- Testnet demonstration, not audited, not for mainnet funds.
- Metering is on-chain per checkpoint; production would add signed off-chain meter updates between checkpoints to cut fees.
- The provider authorizes meter updates; a production version would use payer-signed cumulative vouchers so neither side can inflate the count.

## License

MIT © 2026 Lando (anggiatlandoo). See [LICENSE](LICENSE).
