"use strict";

class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
  }

  init() {
    if (!this.enabled || this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.14;
      this.master.connect(this.ctx.destination);
    }
  }

  play(type) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx || !this.master) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const now = this.ctx.currentTime;
    const profile = {
      paddle: { f: 320, d: 0.05, t: "triangle" },
      brick: { f: 430, d: 0.06, t: "square" },
      brickDamage: { f: 360, d: 0.045, t: "triangle" },
      block: { f: 220, d: 0.07, t: "sawtooth" },
      combo: { f: 640, d: 0.07, t: "square" },
      powerup: { f: 560, d: 0.1, t: "triangle" },
      loseLife: { f: 180, d: 0.14, t: "sawtooth" },
      levelUp: { f: 760, d: 0.13, t: "triangle" },
      win: { f: 880, d: 0.16, t: "triangle" }
    }[type] || { f: 300, d: 0.05, t: "triangle" };

    osc.type = profile.t;
    osc.frequency.setValueAtTime(profile.f, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + profile.d);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + profile.d + 0.02);
  }
}

class Paddle {
  constructor(game) {
    this.game = game;
    this.baseWidth = 120;
    this.width = this.baseWidth;
    this.height = 16;
    this.speed = 620;
    this.x = (game.width - this.width) / 2;
    this.y = game.height - 42;
    this.targetX = this.x;
  }

  reset() {
    this.width = this.baseWidth;
    this.x = (this.game.width - this.width) / 2;
    this.y = this.game.height - 42;
    this.targetX = this.x;
  }

  applyExpand(multiplier) {
    const center = this.x + this.width / 2;
    this.width = Math.min(this.game.width * 0.45, this.baseWidth * multiplier);
    this.x = center - this.width / 2;
    this.clamp();
  }

  update(dt, input) {
    if (input.left) this.x -= this.speed * dt;
    if (input.right) this.x += this.speed * dt;

    if (input.mouseActive) {
      const desired = input.mouseX - this.width / 2;
      const smoothing = 16;
      this.x += (desired - this.x) * Math.min(1, smoothing * dt);
    }

    this.clamp();
  }

  clamp() {
    this.x = Math.max(0, Math.min(this.game.width - this.width, this.x));
  }

  draw(ctx) {
    const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y + this.height);
    grad.addColorStop(0, "#ffd166");
    grad.addColorStop(1, "#ff9f1c");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(this.x, this.y, this.width, this.height, 8);
    ctx.fill();
  }
}

class Ball {
  constructor(game, x, y, speed = 360) {
    this.game = game;
    this.radius = 8;
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;

    const angle = -Math.PI / 4 + Math.random() * (Math.PI / 2);
    this.vx = Math.cos(angle) * speed;
    this.vy = -Math.abs(Math.sin(angle) * speed);
    this.minSpeed = 260;
    this.maxSpeed = 840;
    this.isLost = false;
    this.trail = [];
  }

  update(dt) {
    this.prevX = this.x;
    this.prevY = this.y;

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 9) this.trail.shift();

    this.handleWallCollisions();
    this.handlePaddleCollision();
    this.handleBrickCollision();

    if (this.y - this.radius > this.game.height + 40) {
      this.isLost = true;
    }
  }

  handleWallCollisions() {
    if (this.x - this.radius <= 0) {
      this.x = this.radius;
      this.vx = Math.abs(this.vx);
    } else if (this.x + this.radius >= this.game.width) {
      this.x = this.game.width - this.radius;
      this.vx = -Math.abs(this.vx);
    }

    if (this.y - this.radius <= 0) {
      this.y = this.radius;
      this.vy = Math.abs(this.vy);
    }
  }

  handlePaddleCollision() {
    const p = this.game.paddle;
    const wasAbove = this.prevY + this.radius <= p.y;
    const overlapsX = this.x + this.radius >= p.x && this.x - this.radius <= p.x + p.width;
    const hitsY = this.y + this.radius >= p.y && this.y - this.radius <= p.y + p.height;

    if (this.vy > 0 && wasAbove && overlapsX && hitsY) {
      this.y = p.y - this.radius;

      // Bounce angle depends on hit position to give the player control.
      const relative = (this.x - (p.x + p.width / 2)) / (p.width / 2);
      const clamped = Math.max(-1, Math.min(1, relative));
      const maxAngle = (70 * Math.PI) / 180;
      const angle = clamped * maxAngle;

      const speed = Math.min(this.maxSpeed, this.getSpeed() * 1.015 + this.game.level * 8);
      this.vx = Math.sin(angle) * speed;
      this.vy = -Math.cos(angle) * speed;

      this.game.sound.play("paddle");
    }
  }

  handleBrickCollision() {
    const bricks = this.game.bricks;
    for (let i = 0; i < bricks.length; i += 1) {
      const b = bricks[i];
      if (b.destroyed) continue;

      const nearestX = Math.max(b.x, Math.min(this.x, b.x + b.width));
      const nearestY = Math.max(b.y, Math.min(this.y, b.y + b.height));
      const dx = this.x - nearestX;
      const dy = this.y - nearestY;

      if (dx * dx + dy * dy > this.radius * this.radius) continue;

      const overlapLeft = this.x + this.radius - b.x;
      const overlapRight = b.x + b.width - (this.x - this.radius);
      const overlapTop = this.y + this.radius - b.y;
      const overlapBottom = b.y + b.height - (this.y - this.radius);
      const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

      if (minOverlap === overlapLeft) {
        this.x = b.x - this.radius;
        this.vx = -Math.abs(this.vx);
      } else if (minOverlap === overlapRight) {
        this.x = b.x + b.width + this.radius;
        this.vx = Math.abs(this.vx);
      } else if (minOverlap === overlapTop) {
        this.y = b.y - this.radius;
        this.vy = -Math.abs(this.vy);
      } else {
        this.y = b.y + b.height + this.radius;
        this.vy = Math.abs(this.vy);
      }

      const hitState = b.hit();
      if (hitState === "break") {
        this.game.registerBrickBreak(b.points, b.x + b.width / 2, b.y + b.height / 2);
        this.game.spawnParticles(b.x + b.width / 2, b.y + b.height / 2, b.color);
        this.game.trySpawnPowerUp(b.x + b.width / 2, b.y + b.height / 2);
        this.game.sound.play("brick");
      } else if (hitState === "damage") {
        this.game.score += Math.max(1, Math.floor(b.points * 0.18));
        this.game.sound.play("brickDamage");
      } else {
        this.game.sound.play("block");
      }

      const s = Math.min(this.maxSpeed, Math.max(this.minSpeed, this.getSpeed()));
      this.setSpeed(s);
      break;
    }
  }

  getSpeed() {
    return Math.hypot(this.vx, this.vy);
  }

  setSpeed(speed) {
    const current = this.getSpeed() || 1;
    const factor = speed / current;
    this.vx *= factor;
    this.vy *= factor;
  }

  draw(ctx) {
    if (this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i += 1) {
        const prev = this.trail[i - 1];
        const curr = this.trail[i];
        const alpha = i / this.trail.length;
        ctx.strokeStyle = `rgba(124, 217, 255, ${alpha * 0.35})`;
        ctx.lineWidth = Math.max(1, this.radius * alpha * 0.6);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
    }

    const grad = ctx.createRadialGradient(this.x - 2, this.y - 3, 2, this.x, this.y, this.radius + 1);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#7cd9ff");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

class Brick {
  constructor(x, y, width, height, type = "normal", level = 1) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.type = type;
    this.destroyed = false;

    if (type === "armored") {
      this.hp = 3 + Math.floor((level - 1) / 3);
      this.maxHp = this.hp;
      this.color = "#b79cff";
      this.points = 35;
    } else if (type === "strong") {
      this.hp = 2 + Math.floor((level - 1) / 3);
      this.maxHp = this.hp;
      this.color = "#ff8fa3";
      this.points = 20;
    } else if (type === "unbreakable") {
      this.hp = Number.POSITIVE_INFINITY;
      this.maxHp = this.hp;
      this.color = "#9aa5b1";
      this.points = 0;
    } else {
      this.hp = 1 + Math.floor((level - 1) / 2);
      this.maxHp = 1;
      this.maxHp = this.hp;
      this.color = "#7ef29a";
      this.points = 10;
    }
  }

  isBreakable() {
    return this.type !== "unbreakable";
  }

  hit() {
    if (!this.isBreakable()) return "blocked";
    this.hp -= 1;
    if (this.hp <= 0) {
      this.destroyed = true;
      return "break";
    }
    return "damage";
  }

  draw(ctx) {
    if (this.destroyed) return;

    let fill = this.color;
    if (this.type === "strong" && this.hp === 1) fill = "#ffc6d0";

    const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y + this.height);
    grad.addColorStop(0, "#ffffff33");
    grad.addColorStop(1, "#00000014");

    ctx.fillStyle = fill;
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.fillStyle = grad;
    ctx.fillRect(this.x, this.y, this.width, this.height);

    if (this.isBreakable()) {
      ctx.fillStyle = "#0f2232";
      ctx.font = "bold 12px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(this.hp), this.x + this.width / 2, this.y + this.height / 2 + 0.5);
    }

    if (this.type === "unbreakable") {
      ctx.strokeStyle = "#d6dde3";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this.x + 1, this.y + 1, this.width - 2, this.height - 2);
      ctx.beginPath();
      ctx.moveTo(this.x + 4, this.y + this.height / 2);
      ctx.lineTo(this.x + this.width - 4, this.y + this.height / 2);
      ctx.stroke();
    }
  }
}

class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 210;
    this.vy = (Math.random() - 0.5) * 210;
    this.life = 0.45 + Math.random() * 0.3;
    this.maxLife = this.life;
    this.size = 2 + Math.random() * 2.2;
    this.color = color;
  }

  update(dt) {
    this.life -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 240 * dt;
    this.vx *= 0.987;
  }

  draw(ctx) {
    if (this.life <= 0) return;
    const alpha = Math.max(0, this.life / this.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

class PowerUp {
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.width = 22;
    this.height = 22;
    this.type = type;
    this.speed = 170;
    this.caught = false;

    this.styles = {
      expand: { color: "#70e000", label: "E" },
      multiball: { color: "#40c4ff", label: "M" },
      slow: { color: "#fcbf49", label: "S" }
    };
  }

  update(dt) {
    this.y += this.speed * dt;
  }

  collidesWith(paddle) {
    return (
      this.x < paddle.x + paddle.width &&
      this.x + this.width > paddle.x &&
      this.y < paddle.y + paddle.height &&
      this.y + this.height > paddle.y
    );
  }

  draw(ctx) {
    const style = this.styles[this.type];
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.roundRect(this.x, this.y, this.width, this.height, 6);
    ctx.fill();

    ctx.fillStyle = "#102a43";
    ctx.font = "bold 13px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(style.label, this.x + this.width / 2, this.y + this.height / 2 + 0.5);
  }
}

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");

    this.width = 900;
    this.height = 506;
    this.dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));

    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMultiplier = 1;

    this.state = "start";
    this.input = {
      left: false,
      right: false,
      mouseX: 0,
      mouseActive: false
    };

    this.sound = new SoundManager();

    this.paddle = new Paddle(this);
    this.balls = [];
    this.bricks = [];
    this.particles = [];
    this.powerUps = [];

    this.expandTimer = 0;
    this.slowTimer = 0;
    this.slowFactor = 0.65;
    this.slowApplied = false;

    this.eventState = "None";
    this.eventTicker = 10;
    this.activeEvent = null;
    this.activeEventTimer = 0;
    this.shakeTimer = 0;
    this.shakeAmount = 0;
    this.toastTimer = null;
    this.dropRate = 0.22;

    this.lastTime = 0;

    this.setupCanvasSize();
    this.bindEvents();
    this.createLevel();
    this.spawnInitialBall();
    this.updateHud();
    this.draw();

    requestAnimationFrame((t) => this.loop(t));
  }

  getLevelPattern(level) {
    const patterns = [
      [
        "..NNNNNN..",
        ".NNSSSSNN.",
        "NNNNNNNNNN",
        ".NN....NN.",
        "..NNNNNN.."
      ],
      [
        "N.NNNNNN.N",
        "NSS....SSN",
        "NNN.UU.NNN",
        "NSS....SSN",
        "N.NNNNNN.N"
      ],
      [
        "NNNAAAAANN",
        "NSSN..NSSN",
        "NNNN..NNNN",
        "N..NUUN..N",
        "NNSSNNSSNN",
        "..NNNNNN.."
      ],
      [
        "NANANANANA",
        ".S.SS.SS.S",
        "NNNUUUNNNN",
        "S.SS.SS.S.",
        "ANANANANAN",
        "..NNNNNN.."
      ],
      [
        "AAAAA..AAA",
        "NSSSN..NSS",
        "NNNNNUUNNN",
        "NSSSN..NSS",
        "AAAAA..AAA",
        "...NNNN..."
      ],
      [
        "ANUANUANUA",
        "NSSNSSNSSN",
        "NNNNNNNNNN",
        "SSNSSNSSNS",
        "AUNAUNAUNA",
        "..ANNNNA.."
      ]
    ];
    return patterns[(level - 1) % patterns.length];
  }

  showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.remove("show"), 1200);
  }

  nudgeShake(amount, duration = 0.12) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  registerBrickBreak(points, x, y) {
    this.combo += 1;
    this.comboTimer = 2.8;
    this.comboMultiplier = 1 + Math.min(4, Math.floor(this.combo / 3));
    const gained = points * this.comboMultiplier;
    this.score += gained;

    if (this.combo > 0 && this.combo % 6 === 0) {
      this.nudgeShake(3.2, 0.2);
      this.showToast(`Combo Surge x${this.comboMultiplier}`);
      this.sound.play("combo");
    }

    if (this.activeEvent && this.activeEvent.type === "pointsStorm") {
      this.score += Math.ceil(points * 0.5);
    }

    this.spawnParticles(x, y, "#ffffff");
  }

  resetCombo() {
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMultiplier = 1;
  }

  startRandomEvent() {
    if (this.activeEvent) return;
    const events = ["drift", "pointsStorm", "luckyRain"];
    const type = events[Math.floor(Math.random() * events.length)];

    if (type === "drift") {
      this.activeEvent = { type, name: "Neon Drift", duration: 8 };
      this.showToast("Arena Event: Neon Drift");
    } else if (type === "pointsStorm") {
      this.activeEvent = { type, name: "Points Storm", duration: 7 };
      this.showToast("Arena Event: Points Storm");
    } else {
      this.activeEvent = { type, name: "Lucky Rain", duration: 9 };
      this.showToast("Arena Event: Lucky Rain");
    }

    this.activeEventTimer = this.activeEvent.duration;
    this.eventState = this.activeEvent.name;
  }

  updateEvents(dt) {
    if (!this.activeEvent) {
      this.eventTicker -= dt;
      if (this.eventTicker <= 0) {
        this.startRandomEvent();
      }
      return;
    }

    this.activeEventTimer -= dt;
    if (this.activeEvent.type === "drift") {
      const wave = Math.sin(performance.now() * 0.007) * 34;
      for (const ball of this.balls) {
        ball.vx += wave * dt;
        const speed = Math.min(ball.maxSpeed, Math.max(ball.minSpeed, ball.getSpeed()));
        ball.setSpeed(speed);
      }
    }

    if (this.activeEventTimer <= 0) {
      this.activeEvent = null;
      this.eventState = "None";
      this.eventTicker = 14 + Math.random() * 4;
      this.showToast("Arena calm");
    }
  }

  bindEvents() {
    window.addEventListener("resize", () => this.setupCanvasSize());

    window.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") this.input.left = true;
      if (e.key === "ArrowRight") this.input.right = true;
      if (e.key.toLowerCase() === "p") this.togglePause();
    });

    window.addEventListener("keyup", (e) => {
      if (e.key === "ArrowLeft") this.input.left = false;
      if (e.key === "ArrowRight") this.input.right = false;
    });

    const moveHandler = (clientX) => {
      const rect = this.canvas.getBoundingClientRect();
      this.input.mouseX = ((clientX - rect.left) / rect.width) * this.width;
      this.input.mouseActive = true;
    };

    this.canvas.addEventListener("mousemove", (e) => moveHandler(e.clientX));
    this.canvas.addEventListener("touchstart", (e) => {
      if (e.touches[0]) moveHandler(e.touches[0].clientX);
      e.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener("touchmove", (e) => {
      if (e.touches[0]) moveHandler(e.touches[0].clientX);
      e.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener("touchend", () => {
      this.input.mouseActive = false;
    });
  }

  setupCanvasSize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect.width || this.width));
    const cssH = Math.max(200, Math.floor(rect.height || this.height));
    this.width = cssW;
    this.height = cssH;

    this.canvas.width = cssW * this.dpr;
    this.canvas.height = cssH * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.paddle.y = this.height - 42;
    this.paddle.clamp();

    // Keep balls in bounds if the viewport changed significantly.
    for (const ball of this.balls) {
      ball.x = Math.max(ball.radius, Math.min(this.width - ball.radius, ball.x));
      ball.y = Math.max(ball.radius, Math.min(this.height - 60, ball.y));
    }
  }

  createLevel() {
    this.bricks = [];
    const pattern = this.getLevelPattern(this.level);
    const rows = pattern.length;
    const cols = pattern[0].length;

    const padding = Math.max(5, Math.floor(this.width * 0.007));
    const top = Math.max(46, Math.floor(this.height * 0.11));
    const side = Math.max(12, Math.floor(this.width * 0.03));
    const brickHeight = Math.max(18, Math.floor(this.height * 0.045));
    const totalPaddingX = (cols - 1) * padding;
    const brickWidth = Math.floor((this.width - side * 2 - totalPaddingX) / cols);

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const marker = pattern[row][col];
        if (marker === ".") continue;

        const x = side + col * (brickWidth + padding);
        const y = top + row * (brickHeight + padding);

        const map = {
          N: "normal",
          S: "strong",
          A: "armored",
          U: "unbreakable"
        };
        const type = map[marker] || "normal";
        this.bricks.push(new Brick(x, y, brickWidth, brickHeight, type, this.level));
      }
    }
  }

  spawnInitialBall() {
    const speed = 320 + (this.level - 1) * 52;
    const x = this.paddle.x + this.paddle.width / 2;
    const y = this.paddle.y - 16;
    this.balls = [new Ball(this, x, y, speed)];
  }

  spawnMultiBall(originBall) {
    const clones = 2;
    for (let i = 0; i < clones; i += 1) {
      const b = new Ball(this, originBall.x, originBall.y, originBall.getSpeed());
      const tweak = (Math.random() * 0.8 + 0.6) * (i === 0 ? -1 : 1);
      b.vx = originBall.vx * tweak;
      b.vy = -Math.abs(originBall.vy * (0.85 + Math.random() * 0.25));
      if (this.slowApplied) b.setSpeed(b.getSpeed() * this.slowFactor);
      this.balls.push(b);
    }
  }

  trySpawnPowerUp(x, y) {
    const luckyBoost = this.activeEvent && this.activeEvent.type === "luckyRain" ? 0.2 : 0;
    if (Math.random() > this.dropRate + luckyBoost) return;
    const kinds = ["expand", "multiball", "slow"];
    const type = kinds[Math.floor(Math.random() * kinds.length)];
    this.powerUps.push(new PowerUp(x - 11, y - 11, type));
  }

  applyPowerUp(type) {
    if (type === "expand") {
      this.expandTimer = Math.max(this.expandTimer, 12);
      this.paddle.applyExpand(1.6);
    } else if (type === "multiball") {
      const source = this.balls[0] || new Ball(this, this.width / 2, this.height / 2, 350);
      if (!this.balls.length) this.balls.push(source);
      this.spawnMultiBall(source);
    } else if (type === "slow") {
      this.slowTimer = Math.max(this.slowTimer, 8);
      if (!this.slowApplied) {
        for (const ball of this.balls) {
          ball.setSpeed(ball.getSpeed() * this.slowFactor);
        }
        this.slowApplied = true;
      }
    }

    this.sound.play("powerup");
  }

  updateEffects(dt) {
    if (this.expandTimer > 0) {
      this.expandTimer -= dt;
      if (this.expandTimer <= 0) {
        this.paddle.applyExpand(1);
      }
    }

    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0 && this.slowApplied) {
        for (const ball of this.balls) {
          ball.setSpeed(ball.getSpeed() / this.slowFactor);
        }
        this.slowApplied = false;
      }
    }
  }

  spawnParticles(x, y, color) {
    const count = 14;
    for (let i = 0; i < count; i += 1) {
      this.particles.push(new Particle(x, y, color));
    }
  }

  togglePause() {
    if (this.state === "start" || this.state === "gameover" || this.state === "win") return;
    if (this.state === "paused") {
      this.state = "running";
      this.hideOverlay("pauseScreen");
      this.lastTime = performance.now();
    } else {
      this.state = "paused";
      this.showOverlay("pauseScreen");
    }
    this.syncPauseButton();
  }

  startGame() {
    this.state = "running";
    this.sound.init();
    this.hideOverlay("startScreen");
    this.hideOverlay("endScreen");
    this.hideOverlay("pauseScreen");
    this.syncPauseButton();
    this.showToast("Break bricks and build combos");
    this.lastTime = performance.now();
  }

  restartGame() {
    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.eventTicker = 10;
    this.activeEvent = null;
    this.activeEventTimer = 0;
    this.eventState = "None";
    this.expandTimer = 0;
    this.slowTimer = 0;
    this.slowApplied = false;
    this.particles = [];
    this.powerUps = [];
    this.resetCombo();

    this.paddle.reset();
    this.createLevel();
    this.spawnInitialBall();
    this.updateHud();

    this.state = "running";
    this.hideOverlay("endScreen");
    this.hideOverlay("startScreen");
    this.hideOverlay("pauseScreen");
    this.syncPauseButton();
    this.lastTime = performance.now();
  }

  loseLife() {
    this.lives -= 1;
    this.sound.play("loseLife");
    this.resetCombo();
    this.nudgeShake(6, 0.25);

    if (this.lives <= 0) {
      this.state = "gameover";
      this.showEnd(false);
      return;
    }

    this.paddle.reset();
    this.spawnInitialBall();
    this.powerUps = [];
    this.expandTimer = 0;
    this.slowTimer = 0;
    this.slowApplied = false;
  }

  checkLevelComplete() {
    const remaining = this.bricks.some((b) => b.isBreakable() && !b.destroyed);
    if (remaining) return;

    if (this.level >= 12) {
      this.state = "win";
      this.sound.play("win");
      this.showEnd(true);
      return;
    }

    this.level += 1;
    this.powerUps = [];
    this.particles = [];
    this.resetCombo();
    this.expandTimer = 0;
    this.slowTimer = 0;
    this.slowApplied = false;

    this.paddle.reset();
    this.createLevel();
    this.spawnInitialBall();
    this.sound.play("levelUp");
    this.showToast(`Level ${this.level}`);
    this.updateHud();
  }

  update(dt) {
    this.paddle.update(dt, this.input);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.resetCombo();
    }

    for (const ball of this.balls) {
      ball.update(dt);
    }

    this.balls = this.balls.filter((b) => !b.isLost);
    if (this.balls.length === 0) {
      this.loseLife();
    }

    for (const p of this.particles) p.update(dt);
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const item of this.powerUps) {
      item.update(dt);
      if (item.collidesWith(this.paddle)) {
        item.caught = true;
        this.applyPowerUp(item.type);
      }
      if (item.y > this.height + 20) item.caught = true;
    }
    this.powerUps = this.powerUps.filter((item) => !item.caught);

    this.updateEffects(dt);
    this.updateEvents(dt);
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      if (this.shakeTimer <= 0) this.shakeAmount = 0;
    }
    this.checkLevelComplete();
    this.updateHud();
  }

  drawBackground() {
    const pulse = this.activeEvent ? 0.12 : 0;
    const g = this.ctx.createLinearGradient(0, 0, 0, this.height);
    g.addColorStop(0, "#0b2132");
    g.addColorStop(0.6, this.activeEvent && this.activeEvent.type === "pointsStorm" ? "#4a2b4f" : "#133d5b");
    g.addColorStop(1, "#0b2a42");

    this.ctx.fillStyle = g;
    this.ctx.fillRect(0, 0, this.width, this.height);

    this.ctx.globalAlpha = 0.15 + pulse;
    this.ctx.fillStyle = "#9ee5ff";
    for (let i = 0; i < 30; i += 1) {
      const x = ((i * 197) % this.width) + (performance.now() * 0.006) % this.width;
      const y = (i * 83) % this.height;
      this.ctx.fillRect(x % this.width, y, 2, 2);
    }
    this.ctx.globalAlpha = 1;
  }

  drawEffectsText() {
    const labels = [];
    if (this.expandTimer > 0) labels.push(`Expand ${Math.ceil(this.expandTimer)}s`);
    if (this.slowTimer > 0) labels.push(`Slow ${Math.ceil(this.slowTimer)}s`);

    if (!labels.length) return;
    this.ctx.font = "bold 14px Trebuchet MS";
    this.ctx.fillStyle = "#ffe7aa";
    this.ctx.textAlign = "left";
    this.ctx.fillText(labels.join("  |  "), 18, this.height - 16);
  }

  draw() {
    this.ctx.save();
    if (this.shakeTimer > 0 && this.shakeAmount > 0) {
      const x = (Math.random() - 0.5) * this.shakeAmount;
      const y = (Math.random() - 0.5) * this.shakeAmount;
      this.ctx.translate(x, y);
    }

    this.drawBackground();

    for (const brick of this.bricks) brick.draw(this.ctx);
    for (const p of this.particles) p.draw(this.ctx);
    for (const item of this.powerUps) item.draw(this.ctx);
    this.paddle.draw(this.ctx);
    for (const ball of this.balls) ball.draw(this.ctx);

    this.drawEffectsText();
    this.ctx.restore();
  }

  loop(timestamp) {
    const dt = Math.min(0.033, Math.max(0.001, (timestamp - this.lastTime) / 1000 || 0.016));
    this.lastTime = timestamp;

    if (this.state === "running") {
      this.update(dt);
    }

    this.draw();
    requestAnimationFrame((t) => this.loop(t));
  }

  updateHud() {
    document.getElementById("score").textContent = String(this.score);
    document.getElementById("lives").textContent = String(this.lives);
    document.getElementById("level").textContent = String(this.level);
    document.getElementById("combo").textContent = `x${this.comboMultiplier}`;
    document.getElementById("eventState").textContent = this.eventState;
    const obj = document.getElementById("objective");
    if (obj) {
      const remaining = this.bricks.filter((b) => b.isBreakable() && !b.destroyed).length;
      obj.textContent = `Clear ${remaining} breakable bricks`;
    }
  }

  syncPauseButton() {
    document.getElementById("pauseBtn").textContent = this.state === "paused" ? "Resume" : "Pause";
  }

  showOverlay(id) {
    document.getElementById(id).classList.add("visible");
  }

  hideOverlay(id) {
    document.getElementById(id).classList.remove("visible");
  }

  showEnd(win) {
    const title = document.getElementById("endTitle");
    const message = document.getElementById("endMessage");

    if (win) {
      title.textContent = "You Win";
      message.textContent = `Victory score: ${this.score}`;
    } else {
      title.textContent = "Game Over";
      message.textContent = `Final score: ${this.score}`;
    }

    this.showOverlay("endScreen");
    this.hideOverlay("pauseScreen");
    this.syncPauseButton();
  }
}

(function init() {
  const canvas = document.getElementById("gameCanvas");
  const game = new Game(canvas);

  const playBtn = document.getElementById("playBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const soundBtn = document.getElementById("soundBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartBtn = document.getElementById("restartBtn");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const mobileLeft = document.getElementById("mobileLeft");
  const mobileRight = document.getElementById("mobileRight");

  soundBtn.textContent = game.sound.enabled ? "Sound: On" : "Sound: Off";

  const bindHoldButton = (button, onStart, onEnd) => {
    if (!button) return;
    button.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      onStart();
    });
    button.addEventListener("pointerup", onEnd);
    button.addEventListener("pointercancel", onEnd);
    button.addEventListener("pointerleave", onEnd);
  };

  playBtn.addEventListener("click", () => game.startGame());
  pauseBtn.addEventListener("click", () => game.togglePause());
  resumeBtn.addEventListener("click", () => game.togglePause());
  soundBtn.addEventListener("click", () => {
    game.sound.enabled = !game.sound.enabled;
    soundBtn.textContent = game.sound.enabled ? "Sound: On" : "Sound: Off";
    game.showToast(game.sound.enabled ? "Sound enabled" : "Sound muted");
  });
  restartBtn.addEventListener("click", () => game.restartGame());
  playAgainBtn.addEventListener("click", () => game.restartGame());

  bindHoldButton(
    mobileLeft,
    () => {
      game.input.left = true;
      game.input.right = false;
      game.input.mouseActive = false;
    },
    () => {
      game.input.left = false;
    }
  );

  bindHoldButton(
    mobileRight,
    () => {
      game.input.right = true;
      game.input.left = false;
      game.input.mouseActive = false;
    },
    () => {
      game.input.right = false;
    }
  );
})();
