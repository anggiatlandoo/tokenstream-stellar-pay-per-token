'use strict';
const DEPOSIT = 10000000; // stroops = 1 XLM
const PRICE = 1000; // stroops per token = 0.0001 XLM
const MAX_TOKENS = 1000;
const WORDS = 'the channel meters every generated token and settles exactly what was produced while the unused deposit returns to the payer without subscriptions or expiring credits'.split(' ');
let tokens = 0, timer = null;
const $ = (id) => document.getElementById(id);
const fmt = (stroops) => (stroops / 1e7).toFixed(7) + ' XLM';
function render() {
  const cost = tokens * PRICE;
  $('tokens').textContent = tokens.toLocaleString('en-US');
  $('cost').textContent = fmt(cost);
  $('earned').textContent = fmt(cost);
  $('refundable').textContent = fmt(DEPOSIT - cost);
  $('fill').style.width = (tokens / MAX_TOKENS * 100) + '%';
}
function stop(label) {
  if (timer) clearInterval(timer);
  timer = null;
  $('start').disabled = false;
  $('settle').disabled = tokens === 0;
  if (label) $('state').textContent = label;
}
$('start').addEventListener('click', () => {
  if (tokens >= MAX_TOKENS) return;
  $('start').disabled = true;
  $('settle').disabled = false;
  $('state').textContent = 'streaming · metering';
  if (tokens === 0) $('stream').textContent = '';
  timer = setInterval(() => {
    const batch = Math.min(7, MAX_TOKENS - tokens);
    for (let i = 0; i < batch; i++) {
      $('stream').textContent += WORDS[tokens % WORDS.length] + ' ';
      tokens++;
    }
    render();
    if (tokens >= MAX_TOKENS) stop('1,000 tokens metered');
  }, 90);
});
$('settle').addEventListener('click', () => {
  stop('settled');
  const cost = tokens * PRICE;
  $('stream').textContent += `\n— settled: provider paid ${fmt(cost)}, payer refunded ${fmt(DEPOSIT - cost)}.`;
  $('settle').disabled = true;
});
$('reset').addEventListener('click', () => {
  stop('channel open');
  tokens = 0;
  $('stream').textContent = 'Press start. Tokens will stream and the balance will tick down per token, exactly as the contract meters them.';
  $('settle').disabled = true;
  render();
});
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('tokenstream-theme', next); } catch (e) {}
});
(function proof() {
  const d = window.TOKENSTREAM_DEMO || {};
  if (d.contractId) {
    $('contract-id').textContent = d.contractId;
    $('contract').href = 'https://stellar.expert/explorer/testnet/contract/' + d.contractId;
  }
  [['tx-open', d.openTx], ['tx-meter', d.meterTx], ['tx-settle', d.settleTx]].forEach(([id, hash]) => {
    if (hash) $(id).href = 'https://stellar.expert/explorer/testnet/tx/' + hash;
  });
})();
render();
