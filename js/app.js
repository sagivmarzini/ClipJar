/**
 * app.js — State management, layout computation, orchestration.
 * Runs after audio.js, physics.js, renderer.js are loaded.
 */
(function () {
  'use strict';

  // ── Config ──────────────────────────────────────────────────────────────────

  const DEFAULT_TOTAL = 21;
  const GOAL_MIN = 3;
  const GOAL_MAX = 60;

  // ── State ───────────────────────────────────────────────────────────────────

  const state = {
    total:           DEFAULT_TOTAL,
    remaining:       DEFAULT_TOTAL,
    completed:       0,
    isSettled:       false,
    isTransferring:  false,
    todayMarbles:    [],
    progressMarbles: [],
    transitMarble:   null,
  };

  let pendingGoal = DEFAULT_TOTAL;

  // ── Local storage ───────────────────────────────────────────────────────────

  const STORAGE_KEY = 'clipjar-state';

  function saveState() {
    const persistent = {
      total: state.total,
      remaining: state.remaining,
      completed: state.completed,
      pendingGoal: pendingGoal,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistent));
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const persistent = JSON.parse(saved);
        state.total = persistent.total || DEFAULT_TOTAL;
        state.remaining = persistent.remaining || state.total;
        state.completed = persistent.completed || 0;
        pendingGoal = persistent.pendingGoal || state.total;
      }
    } catch (e) {
      console.warn('Failed to load saved state:', e);
    }
  }

  // ── DOM refs ────────────────────────────────────────────────────────────────

  const simArea         = document.getElementById('simulation-area');
  const canvas          = document.getElementById('physics-canvas');
  const jarTodayEl      = document.getElementById('jar-today');
  const jarProgressEl   = document.getElementById('jar-progress');
  const btnComplete     = document.getElementById('btn-complete');
  const btnText         = document.getElementById('btn-text');
  const btnReset        = document.getElementById('btn-reset');
  const celebration     = document.getElementById('celebration');
  const celebrationText = document.getElementById('celebration-text');
  const countToday      = document.getElementById('count-today');
  const countProgress   = document.getElementById('count-progress');
  const goalValueEl     = document.getElementById('goal-value');
  const btnGoalDec      = document.getElementById('btn-goal-dec');
  const btnGoalInc      = document.getElementById('btn-goal-inc');
  const btnNewJar       = document.getElementById('btn-new-jar');
  const btnAdjust       = document.getElementById('btn-adjust');
  const adjustModal     = document.getElementById('adjust-modal');
  const adjustValue     = document.getElementById('adjust-value');
  const adjustLabel     = document.getElementById('adjust-label');
  const btnAdjustDec    = document.getElementById('btn-adjust-dec');
  const btnAdjustInc    = document.getElementById('btn-adjust-inc');
  const btnAdjustConfirm = document.getElementById('btn-adjust-confirm');
  const btnAdjustCancel = document.getElementById('btn-adjust-cancel');

  // ── Layout computation ──────────────────────────────────────────────────────

  function computeLayout(total) {
    const rect = simArea.getBoundingClientRect();
    const SW   = rect.width;
    const SH   = rect.height;

    const MARGIN = SW * 0.05;
    const GAP    = SW * 0.10;
    const WALL_T = 24;
    const JAR_W  = (SW - 2 * MARGIN - GAP) / 2;
    const JAR_H  = SH * 0.82;
    const JAR_TOP= SH * 0.05;

    // Centers of each jar interior
    const jarTodayCX    = MARGIN + JAR_W / 2;
    const jarProgressCX = MARGIN + JAR_W + GAP + JAR_W / 2;

    // Marble radius: packing formula η=0.64
    const eta = 0.64;
    let marbleRadius = Math.sqrt((eta * JAR_W * JAR_H) / (total * Math.PI));
    marbleRadius = Math.max(6, Math.min(marbleRadius, JAR_W / 2.5));

    return {
      SW, SH,
      MARGIN, GAP, WALL_T,
      JAR_W, JAR_H,
      JAR_TOP,
      jarTopY: JAR_TOP,     // alias used by physics.js
      jarTodayCX, jarProgressCX,
      marbleRadius,
    };
  }

  // ── Position CSS jar overlays ───────────────────────────────────────────────

  function positionJarOverlays(layout) {
    const { jarTodayCX, jarProgressCX, JAR_W, JAR_H, JAR_TOP } = layout;
    const left1 = jarTodayCX    - JAR_W / 2;
    const left2 = jarProgressCX - JAR_W / 2;

    jarTodayEl.style.cssText    = `left:${left1}px; top:${JAR_TOP}px; width:${JAR_W}px; height:${JAR_H}px;`;
    jarProgressEl.style.cssText = `left:${left2}px; top:${JAR_TOP}px; width:${JAR_W}px; height:${JAR_H}px;`;
  }

  // ── Canvas HiDPI sizing ─────────────────────────────────────────────────────

  function sizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w   = canvas.clientWidth;
    const h   = canvas.clientHeight;
    canvas.width  = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
  }

  // ── Counter UI ──────────────────────────────────────────────────────────────

  function updateCounters() {
    countToday.textContent    = state.remaining;
    countProgress.textContent = state.completed;
  }

  // ── Marble landed callback ──────────────────────────────────────────────────

  function onMarbleLanded(marble) {
    state.transitMarble   = null;
    state.isTransferring  = false;
    state.progressMarbles.push(marble);
    state.remaining--;
    state.completed++;
    updateCounters();
    saveState();
    AudioEngine.clink();

    if (state.completed >= state.total) {
      // All done — show celebration after brief delay
      setTimeout(() => {
        AudioEngine.success();
        celebrationText.textContent = `You moved all ${state.total} balls. Incredible focus.`;
        celebration.classList.remove('hidden');
      }, 600);
      return;
    }

    // Re-enable button after short delay (let marble settle)
    setTimeout(() => {
      if (!state.isSettled) return;
      btnComplete.disabled = false;
      btnText.textContent  = 'Complete Task';
    }, 350);
  }

  // ── Settled poll ────────────────────────────────────────────────────────────

  function startSettledPoll(engine) {
    Matter.Events.on(engine, 'afterUpdate', function poll() {
      if (state.isSettled) {
        Matter.Events.off(engine, 'afterUpdate', poll);
        return;
      }
      if (PhysicsEngine.checkSettled(state.todayMarbles)) {
        state.isSettled      = true;
        btnComplete.disabled = false;
        btnText.textContent  = 'Complete Task';
        Matter.Events.off(engine, 'afterUpdate', poll);
      }
    });
  }

  // ── Complete button ─────────────────────────────────────────────────────────

  btnComplete.addEventListener('click', () => {
    AudioEngine.resume();

    if (!state.isSettled || state.isTransferring || state.remaining === 0) return;

    const marble = PhysicsEngine.getTopmostMarble(state.todayMarbles);
    if (!marble) return;

    state.todayMarbles   = state.todayMarbles.filter(m => m !== marble);
    state.transitMarble  = marble;
    state.isTransferring = true;
    btnComplete.disabled = true;

    AudioEngine.launch();
    PhysicsEngine.launchMarble(marble);
  });

  // ── Goal stepper ────────────────────────────────────────────────────────────

  function updateGoalDisplay() {
    goalValueEl.value   = pendingGoal;
    btnGoalDec.disabled = pendingGoal <= GOAL_MIN;
    btnGoalInc.disabled = pendingGoal >= GOAL_MAX;
  }

  btnGoalDec.addEventListener('click', () => {
    if (pendingGoal > GOAL_MIN) {
      pendingGoal--;
      updateGoalDisplay();
      saveState();
    }
  });

  btnGoalInc.addEventListener('click', () => {
    if (pendingGoal < GOAL_MAX) {
      pendingGoal++;
      updateGoalDisplay();
      saveState();
    }
  });

  goalValueEl.addEventListener('input', () => {
    const v = parseInt(goalValueEl.value, 10);
    if (!isNaN(v)) {
      pendingGoal = Math.max(GOAL_MIN, Math.min(GOAL_MAX, v));
      btnGoalDec.disabled = pendingGoal <= GOAL_MIN;
      btnGoalInc.disabled = pendingGoal >= GOAL_MAX;
    }
  });

  goalValueEl.addEventListener('blur', () => {
    const v = parseInt(goalValueEl.value, 10);
    pendingGoal = isNaN(v)
      ? Math.max(GOAL_MIN, Math.min(GOAL_MAX, pendingGoal))
      : Math.max(GOAL_MIN, Math.min(GOAL_MAX, v));
    updateGoalDisplay();
    saveState();
  });

  goalValueEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') goalValueEl.blur();
  });

  // ── Adjust completed ───────────────────────────────────────────────────────

  function openAdjustModal() {
    adjustValue.value = state.completed;
    adjustValue.max = state.total;
    updateAdjustModal();
    adjustModal.classList.remove('hidden');
  }

  function updateAdjustModal() {
    const v = Math.max(0, Math.min(state.total, parseInt(adjustValue.value, 10) || 0));
    adjustValue.value = v;
    adjustLabel.textContent = `${v} of ${state.total}`;
    btnAdjustDec.disabled = v <= 0;
    btnAdjustInc.disabled = v >= state.total;
  }

  function closeAdjustModal() {
    adjustModal.classList.add('hidden');
  }

  function applyAdjustment() {
    const newCompleted = Math.max(0, Math.min(state.total, parseInt(adjustValue.value, 10) || 0));

    if (newCompleted === state.completed) {
      closeAdjustModal();
      return;
    }

    // Remove all current marbles
    PhysicsEngine.removeBodies([
      ...state.todayMarbles,
      ...state.progressMarbles,
    ]);

    // Update state
    state.completed = newCompleted;
    state.remaining = state.total - state.completed;
    state.todayMarbles = [];
    state.progressMarbles = [];

    // Respawn marbles from top with staggered drop
    state.progressMarbles = PhysicsEngine.spawnMarblesFromTop(state.completed, true);
    state.todayMarbles = PhysicsEngine.spawnMarblesFromTop(state.remaining, false);

    updateCounters();
    saveState();
    closeAdjustModal();
  }

  btnAdjust.addEventListener('click', () => {
    if (state.isSettled && !state.isTransferring) {
      openAdjustModal();
    }
  });

  btnAdjustDec.addEventListener('click', () => {
    const v = parseInt(adjustValue.value, 10) || 0;
    if (v > 0) {
      adjustValue.value = v - 1;
      updateAdjustModal();
    }
  });

  btnAdjustInc.addEventListener('click', () => {
    const v = parseInt(adjustValue.value, 10) || 0;
    if (v < state.total) {
      adjustValue.value = v + 1;
      updateAdjustModal();
    }
  });

  adjustValue.addEventListener('input', updateAdjustModal);

  btnAdjustConfirm.addEventListener('click', applyAdjustment);

  btnAdjustCancel.addEventListener('click', closeAdjustModal);

  // ── New jar ─────────────────────────────────────────────────────────────────

  btnNewJar.addEventListener('click', () => {
    AudioEngine.resume();
    celebration.classList.add('hidden');

    PhysicsEngine.removeBodies([
      ...state.todayMarbles,
      ...state.progressMarbles,
    ]);
    if (state.transitMarble) {
      PhysicsEngine.removeBodies([state.transitMarble]);
    }

    state.total          = pendingGoal;
    state.remaining      = pendingGoal;
    state.completed      = 0;
    state.isSettled      = false;
    state.isTransferring = false;
    state.todayMarbles   = [];
    state.progressMarbles = [];
    state.transitMarble  = null;

    btnComplete.disabled = true;
    btnText.textContent  = 'Settling…';
    updateCounters();
    saveState();
    PhysicsEngine.resetSettled();

    const newLayout = computeLayout(state.total);
    positionJarOverlays(newLayout);
    PhysicsEngine.updateLayout(newLayout);

    const engine = PhysicsEngine.getEngine();
    state.todayMarbles = PhysicsEngine.spawnMarblesFromTop(state.total, false);
    startSettledPoll(engine);
  });

  // ── Reset ───────────────────────────────────────────────────────────────────

  btnReset.addEventListener('click', () => {
    AudioEngine.resume();
    celebration.classList.add('hidden');

    // Remove all marble bodies
    PhysicsEngine.removeBodies([
      ...state.todayMarbles,
      ...state.progressMarbles,
    ]);
    if (state.transitMarble) {
      PhysicsEngine.removeBodies([state.transitMarble]);
    }

    // Reset state (keep same total)
    state.remaining       = state.total;
    state.completed       = 0;
    state.isSettled       = false;
    state.isTransferring  = false;
    state.todayMarbles    = [];
    state.progressMarbles = [];
    state.transitMarble   = null;

    btnComplete.disabled = true;
    btnText.textContent  = 'Settling…';
    updateCounters();
    saveState();

    PhysicsEngine.resetSettled();

    // Re-spawn with same count and layout
    const engine = PhysicsEngine.getEngine();
    state.todayMarbles = PhysicsEngine.spawnMarblesFromTop(state.total, false);
    startSettledPoll(engine);
  });

  // ── Boot sequence ───────────────────────────────────────────────────────────

  function boot() {
    loadState();
    updateGoalDisplay();
    const layout = computeLayout(state.total);
    positionJarOverlays(layout);
    sizeCanvas();
    updateCounters();

    const { engine, runner } = PhysicsEngine.init(layout, onMarbleLanded);

    state.progressMarbles = PhysicsEngine.spawnMarblesFromTop(state.completed, true);
    state.todayMarbles = PhysicsEngine.spawnMarblesFromTop(state.total - state.completed, false);

    // getAllBodies for renderer — walls + marbles
    function getMarbles() {
      return [
        ...state.todayMarbles,
        ...state.progressMarbles,
        ...(state.transitMarble ? [state.transitMarble] : []),
      ];
    }

    Renderer.start(engine, canvas, getMarbles);
    Matter.Runner.run(runner, engine);
    startSettledPoll(engine);
  }

  // Wait for fonts + layout to be ready, defer to first rAF so getBoundingClientRect is valid
  function scheduleBoot() {
    requestAnimationFrame(function() {
      // If simulation-area has no height yet, defer another frame
      if (simArea.getBoundingClientRect().height < 10) {
        requestAnimationFrame(boot);
      } else {
        boot();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBoot);
  } else {
    scheduleBoot();
  }
})();
