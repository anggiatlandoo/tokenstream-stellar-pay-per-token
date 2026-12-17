// Deploy TokenStream channel to Stellar testnet and run the demo:
// open (1 XLM escrow) -> meter 1,000 tokens -> settle (0.1 paid, 0.9 refunded).
// Disposable Friendbot accounts; secrets are generated in memory, never printed.
const fs = require('fs');
const path = require('path');
const StellarSdk = require('@stellar/stellar-sdk');

const RPC_URL = 'https://soroban-testnet.stellar.org';
const PASSPHRASE = StellarSdk.Networks.TESTNET;
const WASM_PATH = path.join(__dirname, '..', 'target', 'wasm32v1-none', 'release', 'tokenstream_channel.wasm');
const server = new StellarSdk.rpc.Server(RPC_URL);
const payer = StellarSdk.Keypair.random();
const provider = StellarSdk.Keypair.random();

async function friendbot(pub) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${pub}`);
  if (!r.ok) throw new Error('friendbot failed ' + r.status);
}
async function submit(tx, signer, label) {
  const sim = await server.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) throw new Error(`${label} sim: ${sim.error}`);
  const prepared = StellarSdk.rpc.assembleTransaction(tx, sim).build();
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') throw new Error(`${label} send: ${JSON.stringify(sent.errorResult)}`);
  let result = await server.getTransaction(sent.hash);
  for (let i = 0; i < 30 && result.status === 'NOT_FOUND'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    result = await server.getTransaction(sent.hash);
  }
  if (result.status !== 'SUCCESS') throw new Error(`${label} status ${result.status}`);
  console.log(`${label}: ${sent.hash}`);
  return { hash: sent.hash, result };
}
async function buildTx(signer, operation) {
  const account = await server.getAccount(signer.publicKey());
  return new StellarSdk.TransactionBuilder(account, { fee: '1000000', networkPassphrase: PASSPHRASE })
    .addOperation(operation).setTimeout(120).build();
}

(async () => {
  console.log('payer:', payer.publicKey());
  console.log('provider:', provider.publicKey());
  await friendbot(payer.publicKey());
  await friendbot(provider.publicKey());

  const wasm = fs.readFileSync(WASM_PATH);
  const upload = await submit(await buildTx(payer, StellarSdk.Operation.uploadContractWasm({ wasm })), payer, 'upload wasm');
  const wasmHash = Buffer.from(StellarSdk.scValToNative(upload.result.returnValue)).toString('hex');
  const create = await submit(await buildTx(payer, StellarSdk.Operation.createCustomContract({
    address: StellarSdk.Address.fromString(payer.publicKey()),
    wasmHash: Buffer.from(wasmHash, 'hex'),
    salt: StellarSdk.hash(Buffer.from('tokenstream-channel-v0.1.0')),
  })), payer, 'create contract');
  const contractId = StellarSdk.scValToNative(create.result.returnValue);
  console.log('contract ID:', contractId);
  const contract = new StellarSdk.Contract(contractId);
  const nativeSac = StellarSdk.Asset.native().contractId(PASSPHRASE);
  console.log('native SAC:', nativeSac);

  const open = await submit(await buildTx(payer, contract.call(
    'open_channel',
    StellarSdk.Address.fromString(payer.publicKey()).toScVal(),
    StellarSdk.Address.fromString(provider.publicKey()).toScVal(),
    StellarSdk.Address.fromString(nativeSac).toScVal(),
    StellarSdk.nativeToScVal(10000000n, { type: 'i128' }),
    StellarSdk.nativeToScVal(1000n, { type: 'i128' }),
  )), payer, 'open channel');
  const channelId = StellarSdk.scValToNative(open.result.returnValue);
  console.log('channel id:', channelId.toString());

  const meter = await submit(await buildTx(provider, contract.call(
    'meter',
    StellarSdk.nativeToScVal(channelId, { type: 'u64' }),
    StellarSdk.nativeToScVal(1000n, { type: 'u64' }),
  )), provider, 'meter 1000 tokens');

  const settle = await submit(await buildTx(payer, contract.call(
    'settle',
    StellarSdk.nativeToScVal(channelId, { type: 'u64' }),
    StellarSdk.Address.fromString(payer.publicKey()).toScVal(),
  )), payer, 'settle');

  const readTx = await buildTx(payer, contract.call('get_channel', StellarSdk.nativeToScVal(channelId, { type: 'u64' })));
  const sim = await server.simulateTransaction(readTx);
  const channel = StellarSdk.scValToNative(sim.result.retval);
  console.log('read-back:', JSON.stringify(channel, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

  const demo = {
    contractId, channelId: channelId.toString(),
    payer: payer.publicKey(), provider: provider.publicKey(),
    depositStroops: '10000000', pricePerTokenStroops: '1000', tokensMetered: 1000,
    paidStroops: '1000000', refundedStroops: '9000000',
    createTx: create.hash, openTx: open.hash, meterTx: meter.hash, settleTx: settle.hash,
  };
  const root = path.join(__dirname, '..', '..', '..');
  fs.writeFileSync(path.join(root, 'demo.json'), JSON.stringify(demo, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'demo-data.js'),
    'window.TOKENSTREAM_DEMO = ' + JSON.stringify(demo, null, 2) + ';\n');
  console.log('demo.json + demo-data.js written');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
