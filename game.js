"use strict";

// Port of racing_game.py for the browser. Logic and constants match the Python version.

const WIDTH = 500, HEIGHT = 640;
const ROW = 6;                       // ความสูงของแถบถนนที่วาดต่อหนึ่งแถว (px)
const PLAYER_SY = 500;               // ตำแหน่งแนวตั้งของรถเราบนจอ (คงที่)
const CAR_W = 34, CAR_H = 60;
const CX = WIDTH / 2;
const CURVE_AMP = 80;
const CURVE_FREQ = 0.0035;
const ROAD_HALF = 140;
const LANES = [-70, 0, 70];
const MAX_SPEED = 320;
const OFFROAD_SPEED = 110;
const OFFROAD_DECEL = 250;
const ACCEL = 140;
const BRAKE = 320;
const DRAG = 60;
const STEER = 240;
const LIVES = 3;
const INVULN_TIME = 1.5;
const SPAWN_AHEAD = 700;
const SPAWN_INTERVAL = [0.6, 1.4];
const TRAFFIC_SPEED = [150, 240];
const OVERTAKE_POINTS = 50;
const PLAYER_COLOR = "#e74c3c";
const CAR_COLORS = ["#2e86de", "#f1c40f", "#8e44ad", "#ecf0f1", "#16a085", "#d35400"];

// การเอียงเครื่อง (gamma, องศา) ที่ใช้เลี้ยว: ต่ำกว่า deadzone ถือว่าไม่เลี้ยว, ถึง TILT_FULL เลี้ยวสุด
const TILT_DEADZONE = 3;
const TILT_FULL = 25;

function clamp(x, lo, hi) {
  return Math.min(Math.max(x, lo), hi);
}

function tiltToSteer(gamma) {
  if (typeof gamma !== "number" || Number.isNaN(gamma)) return 0;
  const a = Math.abs(gamma) - TILT_DEADZONE;
  if (a <= 0) return 0;
  return Math.sign(gamma) * clamp(a / (TILT_FULL - TILT_DEADZONE), 0, 1);
}

// keydown/keyup (ตัวพิมพ์เล็ก) -> action ของเกม
const KEY_ACTIONS = {
  arrowup: "gas", w: "gas",
  arrowdown: "brake", s: "brake",
  arrowleft: "left", a: "left",
  arrowright: "right", d: "right",
  p: "pause", r: "restart",
};
const DRIVE_ACTIONS = ["gas", "brake", "left", "right"];

class RacingGame {
  constructor(canvas, rng = Math.random) {
    this.ctx = canvas.getContext("2d");
    this.rng = rng;
    this.keys = new Set();
    this.tilt = 0;                   // -1..1 จากการเอียงเครื่อง
    this.reset();
  }

  // ---------- state ----------
  reset() {
    this.d = 0;                      // ระยะที่รถเราวิ่งไป
    this.v = 0;
    this.px = CX;                    // ตำแหน่ง X ของรถเราบนจอ
    this.traffic = [];
    this.spawnT = 1.0;
    this.lives = LIVES;
    this.invuln = 0;
    this.overtakes = 0;
    this.elapsed = 0;
    this.state = "playing";          // playing / paused / over
  }

  roadCenter(w) {
    return CX + CURVE_AMP * Math.sin(w * CURVE_FREQ);
  }

  screenY(w) {
    return PLAYER_SY - (w - this.d);
  }

  trafficX(t) {
    return this.roadCenter(t.w) + t.lane;
  }

  offroad() {
    return Math.abs(this.px - this.roadCenter(this.d)) > ROAD_HALF;
  }

  score() {
    return Math.trunc(this.d / 10) + this.overtakes * OVERTAKE_POINTS;
  }

  // ---------- input ----------
  setPaused(paused) {
    if (this.state === "over") return;
    this.state = paused ? "paused" : "playing";
  }

  togglePause() {
    if (this.state === "playing") this.state = "paused";
    else if (this.state === "paused") this.state = "playing";
  }

  keyDown(action) {
    if (action === "pause") this.togglePause();
    else if (action === "restart") this.reset();
    else this.keys.add(action);
  }

  keyUp(action) {
    this.keys.delete(action);
  }

  // ---------- logic ----------
  randUniform(a, b) {
    return a + (b - a) * this.rng();
  }

  randChoice(arr) {
    return arr[Math.floor(this.rng() * arr.length)];
  }

  spawnTraffic() {
    const w = this.d + SPAWN_AHEAD;
    const lane = this.randChoice(LANES);
    if (this.traffic.some(t => t.lane === lane && Math.abs(t.w - w) < 160)) return;
    this.traffic.push({
      w,
      lane,
      speed: this.randUniform(TRAFFIC_SPEED[0], TRAFFIC_SPEED[1]),
      color: this.randChoice(CAR_COLORS),
    });
  }

  update(dt) {
    if (this.state !== "playing") return;
    this.elapsed += dt;
    this.invuln = Math.max(0, this.invuln - dt);

    const k = this.keys;
    if (k.has("gas")) this.v += ACCEL * dt;
    else if (k.has("brake")) this.v -= BRAKE * dt;
    else this.v -= DRAG * dt;
    const limit = this.offroad() ? OFFROAD_SPEED : MAX_SPEED;
    if (this.v > limit) this.v = Math.max(limit, this.v - OFFROAD_DECEL * dt);
    this.v = Math.max(0, this.v);

    const kbSteer = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
    const steer = clamp(kbSteer + this.tilt, -1, 1);
    this.px += steer * STEER * (this.v / MAX_SPEED) * dt;
    this.px = clamp(this.px, CAR_W / 2, WIDTH - CAR_W / 2);

    this.d += this.v * dt;
    for (const t of this.traffic) t.w += t.speed * dt;

    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnTraffic();
      this.spawnT = this.randUniform(SPAWN_INTERVAL[0], SPAWN_INTERVAL[1]);
    }

    const keep = [];
    for (const t of this.traffic) {
      const sy = this.screenY(t.w);
      if (sy > HEIGHT + CAR_H) {
        this.overtakes += 1;         // เราแซงผ่านไปแล้ว
        continue;
      }
      if (sy < -300) continue;       // อยู่ไกลเกินไปข้างหน้า
      const hit = this.invuln <= 0
        && Math.abs(sy - PLAYER_SY) < CAR_H
        && Math.abs(this.trafficX(t) - this.px) < CAR_W;
      if (hit) {
        this.lives -= 1;
        this.invuln = INVULN_TIME;
        this.v *= 0.3;
        if (this.lives <= 0) this.state = "over";
        continue;                    // รถคันที่ชนหายไป
      }
      keep.push(t);
    }
    this.traffic = keep;
  }

  // ---------- drawing ----------
  rect(x, y, w, h, fill) {
    this.ctx.fillStyle = fill;
    this.ctx.fillRect(x, y, w, h);
  }

  drawCar(x, sy, fill) {
    const x1 = x - CAR_W / 2, y1 = sy - CAR_H / 2;
    this.rect(x1, y1, CAR_W, CAR_H, fill);
    this.ctx.strokeStyle = "#111";
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(x1 + 0.5, y1 + 0.5, CAR_W - 1, CAR_H - 1);
    this.rect(x1 + 5, y1 + 10, CAR_W - 10, 10, "#9fd8ff");
    this.rect(x1 + 5, y1 + CAR_H - 18, CAR_W - 10, 10, "#222");
    for (const wx of [x1 - 3, x1 + CAR_W - 3]) {
      this.rect(wx, y1 + 8, 3, 12, "#000");
      this.rect(wx, y1 + CAR_H - 20, 3, 12, "#000");
    }
  }

  draw() {
    const c = this.ctx;
    c.clearRect(0, 0, WIDTH, HEIGHT);
    // วาดแต่ละแถวให้สูงกว่า ROW 1px เพื่อไม่ให้เกิดรอยขาวเวลาย่อ canvas
    const h = ROW + 1;
    for (let sy = 0; sy < HEIGHT; sy += ROW) {
      const w = this.d + (PLAYER_SY - sy);
      const cen = this.roadCenter(w);
      const band = Math.floor(w / 60) % 2 === 0;
      this.rect(0, sy, WIDTH, h, band ? "#3e9b3e" : "#46a846");
      this.rect(cen - ROAD_HALF, sy, ROAD_HALF * 2, h, band ? "#4a4a50" : "#505058");
      const edge = band ? "#ffffff" : "#e74c3c";
      this.rect(cen - ROAD_HALF, sy, 6, h, edge);
      this.rect(cen + ROAD_HALF - 6, sy, 6, h, edge);
      if (Math.floor(w / 80) % 2 === 0) {
        for (const lane of [-35, 35]) this.rect(cen + lane - 2, sy, 4, h, "#f5f5f5");
      }
    }

    for (const t of this.traffic) {
      const sy = this.screenY(t.w);
      if (sy > -CAR_H && sy < HEIGHT + CAR_H) this.drawCar(this.trafficX(t), sy, t.color);
    }

    const blinkOff = this.invuln > 0 && Math.trunc(this.elapsed * 10) % 2 === 0;
    if (!blinkOff) this.drawCar(this.px, PLAYER_SY, PLAYER_COLOR);

    c.fillStyle = "#fff";
    c.textBaseline = "top";
    c.textAlign = "left";
    c.font = "bold 12px Arial";
    c.fillText(`Score: ${this.score()}   Distance: ${Math.trunc(this.d / 10)} m`, 10, 8);
    c.fillText(`Speed: ${Math.trunc(this.v * 0.5)} km/h   Lives: ${this.lives}   Overtakes: ${this.overtakes}`, 10, 28);

    c.textBaseline = "middle";
    c.textAlign = "center";
    if (this.state === "paused") {
      c.font = "bold 26px Arial";
      c.fillText("PAUSED", WIDTH / 2, HEIGHT / 2);
    } else if (this.state === "over") {
      c.font = "bold 28px Arial";
      c.fillText("GAME OVER", WIDTH / 2, HEIGHT / 2 - 20);
      c.font = "bold 14px Arial";
      c.fillText(`Score: ${this.score()}   (R or restart button = new game)`, WIDTH / 2, HEIGHT / 2 + 20);
    }
  }
}

if (typeof module !== "undefined") {
  module.exports = { RacingGame, tiltToSteer, KEY_ACTIONS, DRIVE_ACTIONS, WIDTH, HEIGHT, CAR_W, CAR_H,
    PLAYER_SY, ROAD_HALF, MAX_SPEED, OFFROAD_SPEED, LIVES, INVULN_TIME, OVERTAKE_POINTS };
}
