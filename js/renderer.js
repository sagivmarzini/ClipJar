/**
 * Renderer — custom canvas draw loop using Matter.js afterUpdate event.
 * Draws crisp pastel marbles (Duolingo-style, no blurs or gradients).
 * Exports to window.Renderer.
 */
window.Renderer = (() => {
  let _canvas, _ctx, _getMarbles;

  // Pastel color palette: [r, g, b]
  const PALETTE = [
    [255, 153, 153],  // coral
    [255, 184, 140],  // peach
    [255, 224, 130],  // yellow
    [153, 220, 168],  // mint
    [153, 196, 255],  // periwinkle
    [196, 163, 255],  // lavender
    [255, 171, 214],  // pink
    [133, 218, 213],  // aqua
    [255, 200, 140],  // amber
    [160, 214, 255],  // sky
  ];

  function _colorForId(id) {
    return PALETTE[id % PALETTE.length];
  }

  function start(engine, canvas, getMarbles) {
    _canvas     = canvas;
    _ctx        = canvas.getContext('2d');
    _getMarbles = getMarbles;

    Matter.Events.on(engine, 'afterUpdate', _frame);
  }

  function stop(engine) {
    Matter.Events.off(engine, 'afterUpdate', _frame);
  }

  function _frame() {
    const dpr = window.devicePixelRatio || 1;
    const w   = _canvas.clientWidth;
    const h   = _canvas.clientHeight;

    if (_canvas.width !== Math.round(w * dpr) || _canvas.height !== Math.round(h * dpr)) {
      _canvas.width  = Math.round(w * dpr);
      _canvas.height = Math.round(h * dpr);
      _ctx.scale(dpr, dpr);
    }

    _ctx.clearRect(0, 0, w, h);

    const marbles = _getMarbles();
    for (const m of marbles) {
      if (!m.label || m.label.startsWith('wall')) continue;
      _drawMarble(m.position.x, m.position.y, m.circleRadius, m.id);
    }
  }

  function _drawMarble(x, y, r, id) {
    const ctx = _ctx;
    const [cr, cg, cb] = _colorForId(id);
    const alpha = 0.58;

    // Radial gradient: lighter off-centre highlight fading to a deeper edge
    const grad = ctx.createRadialGradient(
      x - r * 0.28, y - r * 0.28, r * 0.05,
      x, y, r
    );
    grad.addColorStop(0, `rgba(${Math.min(255, cr + 50)}, ${Math.min(255, cg + 50)}, ${Math.min(255, cb + 50)}, ${alpha})`);
    grad.addColorStop(1, `rgba(${Math.round(cr * 0.70)}, ${Math.round(cg * 0.70)}, ${Math.round(cb * 0.70)}, ${alpha})`);

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // White shine spot — glass highlight
    const hx = x - r * 0.28;
    const hy = y - r * 0.30;
    const hr = r * 0.22;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.70)';
    ctx.fill();

    // Thin translucent rim
    ctx.beginPath();
    ctx.arc(x, y, r - 0.75, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${Math.round(cr * 0.75)}, ${Math.round(cg * 0.75)}, ${Math.round(cb * 0.75)}, 0.45)`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  return { start, stop };
})();
