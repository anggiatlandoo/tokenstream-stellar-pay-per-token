const $ = id => document.getElementById(id);

// Same theme behavior as Aegis.
$('theme-toggle').addEventListener('click', () => {
  const html = document.documentElement;
  html.setAttribute('data-theme', html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});

// Same ambient particle layer as Aegis, recolored blue/gold and kept light:
// no shadowBlur, capped count, continuous linear orbit.
(function particles() {
  const canvas = $('particle-canvas');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0, height = 0;
  const points = Array.from({length: 90}, (_, i) => ({
    angle: Math.random() * Math.PI * 2,
    radius: 130 + Math.random() * 250,
    speed: .0008 + Math.random() * .0017,
    size: .6 + Math.random() * 2,
    alpha: .25 + Math.random() * .65,
    drift: (Math.random() - .5) * .12,
    gold: i % 5 === 0
  }));
  function resize() {
    width = canvas.width = canvas.offsetWidth;
    height = canvas.height = canvas.offsetHeight;
  }
  addEventListener('resize', resize, {passive: true});
  resize();
  function draw() {
    ctx.clearRect(0, 0, width, height);
    const cx = width / 2, cy = height / 2;
    for (const p of points) {
      p.angle += p.speed;
      p.radius += p.drift;
      if (p.radius > 400 || p.radius < 115) p.drift *= -1;
      const x = cx + Math.cos(p.angle) * p.radius;
      const y = cy + Math.sin(p.angle) * p.radius * .92;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.gold ? `rgba(246,196,83,${p.alpha})` : `rgba(74,190,255,${p.alpha})`;
      ctx.fill();
    }
    if (!reduced) requestAnimationFrame(draw);
  }
  draw();
})();

// ToPayXLM metering demo: exact verified channel parameters.
(function metering() {
  const target = 1000, price = .0001, deposit = 1;
  let tokens = 0, timer = 0;
  const fmt = n => n.toFixed(7) + ' XLM';
  function render() {
    const cost = tokens * price;
    $('tokens').textContent = tokens.toLocaleString('en-US');
    $('cost').textContent = fmt(cost);
    $('earned').textContent = fmt(cost);
    $('refund').textContent = fmt(deposit - cost);
    $('progress-bar').style.width = (tokens / target * 100) + '%';
    if (tokens >= target) {
      $('meter-status').textContent = 'Settled: provider paid 0.1000000 XLM, payer refunded 0.9000000 XLM.';
      $('start-stream').textContent = 'Settled ✓';
      $('start-stream').disabled = true;
    }
  }
  function reset() {
    clearInterval(timer); timer = 0; tokens = 0;
    $('start-stream').disabled = false;
    $('start-stream').textContent = 'Start stream →';
    $('meter-status').textContent = 'Channel open. Press start and watch 1,000 tokens settle into 0.1 XLM paid and 0.9 XLM refunded.';
    render();
  }
  $('start-stream').addEventListener('click', () => {
    if (timer || tokens >= target) return;
    $('meter-status').textContent = 'Streaming simulated inference tokens…';
    timer = setInterval(() => {
      tokens = Math.min(target, tokens + 25);
      render();
      if (tokens >= target) { clearInterval(timer); timer = 0; }
    }, 90);
  });
  $('reset-stream').addEventListener('click', reset);
  render();
})();
