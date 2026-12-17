# TokenStream Channel (Soroban, Rust)

Pay-per-token payment channel: escrow a deposit, meter cumulative generated tokens, settle exact payment + refund unused atomically.

- `open_channel(payer, provider, token, deposit, price_per_token) -> channel_id`
- `meter(channel_id, cumulative_tokens) -> cost_so_far` (provider-authorized, monotonic, capped by deposit)
- `settle(channel_id, caller)` pays provider, refunds payer
- `refund(channel_id)` returns an unused channel in full
- Views: `get_channel`, `channel_count`, `version`

Testnet contract: `CBGYMJWX3SUI7YVRQPGKXIW4JFNO4H6UNXZUXILCPAAMLPZTGIO2TBY2`
Tests: `cargo test` (4 passing). Deploy demo: `scripts/deploy-testnet.js`.
