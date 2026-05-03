/**
 * Renderer — custom canvas draw loop using Matter.js afterUpdate event.
 * Draws modern glass marbles: opaque pastel base, gradient specular, subtle bottom reflection.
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
    const lt = (c, a) => Math.min(255, c + a);
    const dk = (c, f) => Math.round(c * f);

    // Base: solid pastel sphere with gentle depth — opaque enough to feel real
    {
      const g = ctx.createRadialGradient(x - r * 0.20, y - r * 0.22, 0, x, y, r);
      g.addColorStop(0,    `rgba(${lt(cr,48)},${lt(cg,48)},${lt(cb,48)},0.92)`);
      g.addColorStop(0.55, `rgba(${cr},${cg},${cb},0.88)`);
      g.addColorStop(1,    `rgba(${dk(cr,0.70)},${dk(cg,0.70)},${dk(cb,0.70)},0.94)`);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }

    // Specular highlight: gradient blob (not a solid circle) — this is what makes glass vs plastic
    {
      const hx = x - r * 0.26, hy = y - r * 0.28, hr = r * 0.38;
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      g.addColorStop(0,    `rgba(255,255,255,0.82)`);
      g.addColorStop(0.42, `rgba(255,255,255,0.38)`);
      g.addColorStop(0.78, `rgba(255,255,255,0.08)`);
      g.addColorStop(1,    `rgba(255,255,255,0)`);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }

    // Sparkle: tiny bright dot for the "designed glass" sparkle
    {
      const hx = x - r * 0.36, hy = y - r * 0.42, hr = r * 0.10;
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      g.addColorStop(0,   `rgba(255,255,255,1)`);
      g.addColorStop(0.5, `rgba(255,255,255,0.55)`);
      g.addColorStop(1,   `rgba(255,255,255,0)`);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }

    // Bottom reflection: subtle hint of light bouncing back — distinguishes glass from plastic
    {
      const hx = x + r * 0.08, hy = y + r * 0.58, hr = r * 0.28;
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      g.addColorStop(0,   `rgba(255,255,255,0.22)`);
      g.addColorStop(1,   `rgba(255,255,255,0)`);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }

    // Thin rim stroke
    ctx.beginPath();
    ctx.arc(x, y, r - 0.75, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${dk(cr,0.62)},${dk(cg,0.62)},${dk(cb,0.62)},0.55)`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  return { start, stop };
})();
