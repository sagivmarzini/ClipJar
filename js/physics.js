/**
 * PhysicsEngine — Matter.js world, jar hitboxes, marble bodies, transfer logic.
 * Exports to window.PhysicsEngine.
 */
window.PhysicsEngine = (() => {
  const { Engine, Runner, Bodies, Body, World, Events, Vector } = Matter;

  let engine, runner, world;
  let layout = {};
  let onMarbleLanded = null;

  // ── Init ─────────────────────────────────────────────────────────────────────

  function init(layoutConstants, landedCallback) {
    layout = layoutConstants;
    onMarbleLanded = landedCallback;

    engine = Engine.create({
      gravity: { x: 0, y: 1.8, scale: 0.001 },
      positionIterations: 12,
      velocityIterations: 8,
      constraintIterations: 4,
    });
    runner = Runner.create();
    world  = engine.world;

    _buildJar('today');
    _buildJar('progress');

    return { engine, runner, world };
  }

  // ── Jar hitbox ───────────────────────────────────────────────────────────────

  function _buildJar(side) {
    const { jarTodayCX, jarProgressCX, jarTopY, JAR_W, JAR_H, WALL_T } = layout;
    const cx = side === 'today' ? jarTodayCX : jarProgressCX;

    const halfW = JAR_W / 2;
    const halfH = JAR_H / 2;
    const midY  = jarTopY + halfH;
    const botY  = jarTopY + JAR_H;
    const opts  = { isStatic: true, friction: 0.5, restitution: 0.25, label: 'wall-' + side };

    const bottom = Bodies.rectangle(cx, botY + WALL_T / 2, JAR_W + WALL_T * 2, WALL_T, opts);
    const left   = Bodies.rectangle(cx - halfW - WALL_T / 2, midY, WALL_T, JAR_H + WALL_T, opts);
    const right  = Bodies.rectangle(cx + halfW + WALL_T / 2, midY, WALL_T, JAR_H + WALL_T, opts);

    World.add(world, [bottom, left, right]);
  }

  // ── Marble factory ───────────────────────────────────────────────────────────

  function createMarble(x, y, label) {
    const r = layout.marbleRadius;
    return Bodies.circle(x, y, r, {
      restitution: 0.15,   // low bounce — settle fast, no wild jitter
      friction:    0.65,
      frictionAir: 0.028,  // enough air drag to damp oscillations quickly
      density:     0.0025,
      label,
    });
  }

  /**
   * Spawn N marbles stacked vertically in a 3-column diagonal pattern.
   * Spreads them left-center-right so they cascade naturally without jamming.
   */
  function spawnMarblesFromTop(count, isProgress = false) {
    const { jarTodayCX, jarProgressCX, jarTopY, JAR_W, marbleRadius: r } = layout;
    const cx = isProgress ? jarProgressCX : jarTodayCX;
    const label = isProgress ? 'marble-progress' : 'marble-today';

    const marbles = [];
    let spawnedCount = 0;
    const STAGGER_FRAMES = 4;
    const topY = jarTopY - r - 20;
    const verticalSpacing = 2 * r + 24;

    // Three spawn positions across jar width: left, center, right
    const spawnPositions = [
      cx - JAR_W * 0.2,  // left
      cx,                 // center
      cx + JAR_W * 0.2,  // right
    ];

    function spawnStep() {
      if (spawnedCount >= count) {
        Events.off(engine, 'afterUpdate', spawnStep);
        return;
      }

      const y = topY - spawnedCount * verticalSpacing;
      const x = spawnPositions[spawnedCount % 3]; // cycle through positions
      const marble = createMarble(x, y, label);
      Body.setVelocity(marble, { x: 0, y: 0.2 });
      World.add(world, marble);
      marbles.push(marble);
      spawnedCount++;
    }

    Events.on(engine, 'afterUpdate', spawnStep);

    for (let i = 0; i < Math.min(STAGGER_FRAMES, count); i++) {
      spawnStep();
    }

    return marbles;
  }

  /**
   * Spawn N marbles hex-packed inside a jar, starting from the bottom
   * and working upward. Marbles that don't fit inside the jar overflow above the
   * opening and fall in naturally. Using a 2-pixel gap between circles prevents
   * any initial overlap, so collision resolution never needs to push them apart
   * and the "jitter" artefact is eliminated.
   */
  function spawnMarbles(count, isProgress = false) {
    const { jarTodayCX, jarProgressCX, jarTopY, JAR_W, JAR_H, marbleRadius: r } = layout;
    const cx = isProgress ? jarProgressCX : jarTodayCX;
    const label = isProgress ? 'marble-progress' : 'marble-today';

    const gap      = 2;                          // px between marble surfaces
    const colStep  = 2 * r + gap;               // center-to-center horizontal
    const rowStep  = Math.sqrt(3) * r + gap;    // center-to-center vertical (hex)

    // How many columns fit within the jar interior
    const usableW = JAR_W - 2 * r;
    const cols    = Math.max(1, Math.floor(usableW / colStep) + 1);

    // Left edge of the column grid (centered in jar)
    const gridW  = (cols - 1) * colStep;
    const startX = cx - gridW / 2;

    // Lowest valid marble center — sits just above the floor
    const floorY = jarTopY + JAR_H - r - 3;

    const marbles = [];

    for (let i = 0; i < count; i++) {
      const row    = Math.floor(i / cols);
      const col    = i % cols;
      const hexOff = (row % 2 === 1) ? colStep / 2 : 0;  // alternate row offset
      const x      = startX + col * colStep + hexOff;
      const y      = floorY - row * rowStep;

      // Hex-offset on odd rows can push the last marble slightly out of bounds;
      // clamp it back inside the jar walls.
      const clampedX = Math.max(cx - JAR_W / 2 + r,
                        Math.min(cx + JAR_W / 2 - r, x));

      marbles.push(createMarble(clampedX, y, label));
    }

    World.add(world, marbles);
    return marbles;
  }

  // ── Settled check ────────────────────────────────────────────────────────────

  let settledFrames = 0;
  const SETTLED_THRESHOLD = 40;   // ~0.67 s at 60 fps; proper spawn means fast settle
  const SPEED_THRESHOLD   = 0.5;

  function checkSettled(marbles) {
    const allSlow = marbles.every(m => Vector.magnitude(m.velocity) < SPEED_THRESHOLD);
    settledFrames = allSlow ? settledFrames + 1 : 0;
    return settledFrames >= SETTLED_THRESHOLD;
  }

  function resetSettled() { settledFrames = 0; }

  // ── Topmost marble ───────────────────────────────────────────────────────────

  function getTopmostMarble(marbles) {
    const { jarTodayCX, JAR_W } = layout;
    const left  = jarTodayCX - JAR_W / 2;
    const right = jarTodayCX + JAR_W / 2;
    const inJar = marbles.filter(m => m.position.x >= left && m.position.x <= right);
    if (inJar.length === 0) return marbles[0] || null;
    return inJar.reduce((top, m) => m.position.y < top.position.y ? m : top);
  }

  // ── Transfer arc (Bezier) ────────────────────────────────────────────────────

  /**
   * Animate marble along a quadratic Bezier arc into the progress jar.
   * During flight the marble is kinematic (static + manually positioned).
   * On arrival it is released into physics — gravity and collisions take over.
   */
  function launchMarble(marble) {
    const { jarProgressCX, jarTopY, JAR_W, JAR_H, marbleRadius: r } = layout;

    // Source point
    const x0 = marble.position.x;
    const y0 = marble.position.y;

    // Target: just inside the progress jar opening, random x for variety
    const xT = jarProgressCX + (Math.random() - 0.5) * JAR_W * 0.3;
    const yT = jarTopY + r * 2;

    // Bezier control point: midpoint horizontally, well above both jars
    const xC = (x0 + xT) / 2;
    const yC = jarTopY - Math.max(70, JAR_H * 0.15);

    // Make marble kinematic — physics won't fight the animation
    Body.setStatic(marble, true);
    marble.label = 'marble-transit-arc';

    const FRAMES = 58;   // ≈ 0.97 s at 60 fps
    let frame = 0;

    function arcStep() {
      frame++;

      if (frame >= FRAMES) {
        Events.off(engine, 'afterUpdate', arcStep);
        // Snap to target and hand back to physics
        Body.setPosition(marble, { x: xT, y: yT });
        Body.setStatic(marble, false);
        Body.setVelocity(marble, { x: (Math.random() - 0.5) * 0.6, y: 1.5 });
        marble.label = 'marble-transit-falling';
        Events.on(engine, 'collisionStart', _landingHandler);
        return;
      }

      // Smoothstep easing: slow start, fast mid, slow finish
      const t  = frame / FRAMES;
      const s  = t * t * (3 - 2 * t);
      const ms = 1 - s;

      // Quadratic Bezier: P = (1-s)²·P0 + 2(1-s)s·Pc + s²·P1
      const bx = ms * ms * x0 + 2 * ms * s * xC + s * s * xT;
      const by = ms * ms * y0 + 2 * ms * s * yC + s * s * yT;

      Body.setPosition(marble, { x: bx, y: by });
      Body.setAngle(marble, frame * 0.07);  // slow spin during flight
    }

    Events.on(engine, 'afterUpdate', arcStep);
    return marble;
  }

  function _landingHandler(event) {
    for (const pair of event.pairs) {
      const { bodyA, bodyB } = pair;
      const transit = bodyA.label === 'marble-transit-falling' ? bodyA
                    : bodyB.label === 'marble-transit-falling' ? bodyB
                    : null;
      if (!transit) continue;

      const other = transit === bodyA ? bodyB : bodyA;
      // Land on the progress jar wall/floor OR on top of another settled marble
      const isValidLanding =
        (other.label && other.label.startsWith('wall-progress')) ||
        other.label === 'marble-progress';

      if (isValidLanding) {
        transit.label = 'marble-progress';
        Events.off(engine, 'collisionStart', _landingHandler);
        if (transit.skipCounterUpdate) {
          // Adjust-launched marble: just mark it settled, don't update counters
          delete transit.skipCounterUpdate;
        } else if (onMarbleLanded) {
          onMarbleLanded(transit);
        }
        return;
      }
    }
  }

  /**
   * Launch marble to a specific jar (today or progress).
   * Used by the adjust completed feature.
   */
  function launchMarbleToJar(marble, destination) {
    if (destination === 'progress') {
      return launchMarble(marble);
    } else if (destination === 'today') {
      // Reverse launch: from progress back to today
      const { jarTodayCX, jarTopY, JAR_W, JAR_H, marbleRadius: r } = layout;

      const x0 = marble.position.x;
      const y0 = marble.position.y;

      const xT = jarTodayCX + (Math.random() - 0.5) * JAR_W * 0.3;
      const yT = jarTopY + r * 2;

      const xC = (x0 + xT) / 2;
      const yC = jarTopY - Math.max(70, JAR_H * 0.15);

      Body.setStatic(marble, true);
      marble.label = 'marble-transit-arc';

      const FRAMES = 58;
      let frame = 0;

      function arcStep() {
        frame++;

        if (frame >= FRAMES) {
          Events.off(engine, 'afterUpdate', arcStep);
          Body.setPosition(marble, { x: xT, y: yT });
          Body.setStatic(marble, false);
          Body.setVelocity(marble, { x: (Math.random() - 0.5) * 0.6, y: 1.5 });
          marble.label = 'marble-today-falling';
          Events.on(engine, 'collisionStart', _reverseMarbleLandingHandler);
          return;
        }

        const t  = frame / FRAMES;
        const s  = t * t * (3 - 2 * t);
        const ms = 1 - s;

        const bx = ms * ms * x0 + 2 * ms * s * xC + s * s * xT;
        const by = ms * ms * y0 + 2 * ms * s * yC + s * s * yT;

        Body.setPosition(marble, { x: bx, y: by });
        Body.setAngle(marble, frame * 0.07);
      }

      Events.on(engine, 'afterUpdate', arcStep);
      return marble;
    }
  }

  function _reverseMarbleLandingHandler(event) {
    for (const pair of event.pairs) {
      const { bodyA, bodyB } = pair;
      const transit = bodyA.label === 'marble-today-falling' ? bodyA
                    : bodyB.label === 'marble-today-falling' ? bodyB
                    : null;
      if (!transit) continue;

      const other = transit === bodyA ? bodyB : bodyA;
      const isValidLanding =
        (other.label && other.label.startsWith('wall-today')) ||
        other.label === 'marble-today';

      if (isValidLanding) {
        transit.label = 'marble-today';
        Events.off(engine, 'collisionStart', _reverseMarbleLandingHandler);
        delete transit.skipCounterUpdate;
        return;
      }
    }
  }

  // ── Reset ────────────────────────────────────────────────────────────────────

  function removeBodies(bodies) {
    bodies.forEach(b => World.remove(world, b));
  }

  function updateLayout(newLayout) {
    layout = newLayout;
  }

  function getEngine() { return engine; }
  function getRunner() { return runner; }
  function getWorld()  { return world;  }

  return {
    init,
    spawnMarbles,
    spawnMarblesFromTop,
    checkSettled,
    resetSettled,
    getTopmostMarble,
    launchMarble,
    launchMarbleToJar,
    removeBodies,
    updateLayout,
    getEngine,
    getRunner,
    getWorld,
  };
})();
