"use strict";

(() => {
  const canvas = document.getElementById("game");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const game = new RacingGame(canvas);
  game.setPaused(true);

  const overlay = document.getElementById("start");
  let started = false;

  async function start() {
    if (started) return;
    started = true;
    overlay.hidden = true;
    // iOS ต้องขอสิทธิ์เซ็นเซอร์จากการแตะของผู้ใช้; Android ไม่มี requestPermission
    if (typeof DeviceOrientationEvent !== "undefined" &&
        typeof DeviceOrientationEvent.requestPermission === "function") {
      try { await DeviceOrientationEvent.requestPermission(); } catch (_) { /* ใช้ปุ่มแทน */ }
    }
    game.setPaused(false);
  }
  overlay.addEventListener("click", start);

  window.addEventListener("deviceorientation", e => {
    game.tilt = tiltToSteer(e.gamma);
  });

  document.querySelectorAll("[data-action]").forEach(btn => {
    const action = btn.dataset.action;
    btn.addEventListener("contextmenu", e => e.preventDefault());
    if (DRIVE_ACTIONS.includes(action)) {
      btn.addEventListener("pointerdown", e => {
        e.preventDefault();
        if (!started) start();
        game.keyDown(action);
      });
      for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
        btn.addEventListener(type, () => game.keyUp(action));
      }
    } else {
      btn.addEventListener("click", () => {
        if (!started) start();
        game.keyDown(action);
      });
    }
  });

  window.addEventListener("keydown", e => {
    const action = KEY_ACTIONS[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    if (!started) {
      start();
      return;
    }
    if (e.repeat && (action === "pause" || action === "restart")) return;
    game.keyDown(action);
  });
  window.addEventListener("keyup", e => {
    const action = KEY_ACTIONS[e.key.toLowerCase()];
    if (action && DRIVE_ACTIONS.includes(action)) game.keyUp(action);
  });

  // พักเกมเมื่อสลับแอปหรือหน้าจอดับ
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) game.setPaused(true);
  });

  let last = null;
  function frame(now) {
    if (last === null) last = now;
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
    last = now;
    game.update(dt);
    game.draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* ต้องใช้ HTTPS หรือ localhost */ });
  }
})();
