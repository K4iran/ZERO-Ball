import React, { useEffect, useRef, useState } from "react";

const teams = [
  ["Scotland", "🏴", "#2455a6", "#ffffff"],
  ["Brazil", "🇧🇷", "#f5d426", "#16854a"],
  ["France", "🇫🇷", "#234c9a", "#e94b58"],
  ["Japan", "🇯🇵", "#f5f5f5", "#d94354"],
  ["Argentina", "🇦🇷", "#8ed8ef", "#ffffff"],
  ["Germany", "🇩🇪", "#252525", "#e84b4b"],
  ["Portugal", "🇵🇹", "#16834d", "#c93434"],
  ["Netherlands", "🇳🇱", "#f17b28", "#3154a5"]
];

type V = {
  x: number; y: number; vx: number; vy: number; gait: number;
  z?: number; vz?: number;
  bodyAngle?: number; bodySpin?: number; headAngle?: number; headSpin?: number;
};
type Game = { p: V; e: V; b: V; s: [number, number]; cpuKickCooldown: number; cpuSwipeCooldown: number; cpuSwipeSide: number };

const makePlayer = (x: number, y: number): V => ({
  x, y, vx: 0, vy: 0, gait: Math.random() * Math.PI * 2, z: 0, vz: 0,
  bodyAngle: 0, bodySpin: 0, headAngle: 0, headSpin: 0
});
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export const ZEROBall = () => {
  const [team, T] = useState(0);
  const [diff, D] = useState(0);
  const [screen, S] = useState("menu");
  const [score, Q] = useState<[number, number]>([0, 0]);
  const [time, U] = useState(60);
  const [result, R] = useState("");
  const [tournament, setTournament] = useState(false);
  const [round, setRound] = useState(0);
  const [opponent, setOpponent] = useState(1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const g = useRef<Game | null>(null);
  const raf = useRef(0);
  const timer = useRef(0);
  const aim = useRef({ active: false, x: 0, y: 0, power: 0, dx: 0, dy: 0 });
  const clock = useRef(60);
  const goalFx = useRef({ until: 0, label: "GOAL!" });
  const tournamentOrder = teams.map((_, i) => i).filter(i => i !== team);

  const reset = () => {
    const a = g.current;
    if (!a) return;
    a.p = makePlayer(175, 240);
    a.e = makePlayer(625, 240);
    a.b = { x: 400, y: 240, vx: 0, vy: 0, gait: 0, z: 0, vz: 0 };
    a.cpuKickCooldown = 0;
    a.cpuSwipeCooldown = 0;
    a.cpuSwipeSide = 1;
  };

  const start = (isTournament = tournament, opponentRound = round) => {
    const order = teams.map((_, i) => i).filter(i => i !== team);
    const rival = isTournament ? (order[opponentRound] ?? (team + 1) % teams.length) : (team + 1) % teams.length;
    setOpponent(rival);
    g.current = { p: makePlayer(175, 240), e: makePlayer(625, 240), b: { x: 400, y: 240, vx: 0, vy: 0, gait: 0, z: 0, vz: 0 }, s: [0, 0], cpuKickCooldown: 0, cpuSwipeCooldown: 0, cpuSwipeSide: 1 };
    Q([0, 0]);
    goalFx.current = { until: 0, label: "GOAL!" };
    clock.current = 60;
    U(60);
    aim.current.active = false;
    S("match");
  };

  const finish = () => {
    const a = g.current;
    if (!a) return;
    cancelAnimationFrame(raf.current);
    clearInterval(timer.current);
    Q([...a.s]);
    const won = a.s[0] > a.s[1];
    R(won ? (tournament ? "ROUND WON" : "VICTORY") : a.s[0] < a.s[1] ? "FULL TIME" : "DRAW");
    S("end");
  };

  const pointerPos = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * 800, y: (ev.clientY - r.top) / r.height * 480 };
  };
  const down = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!g.current) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const pt = pointerPos(ev);
    aim.current = { active: true, x: pt.x, y: pt.y, power: 0, dx: 0, dy: 0 };
  };
  const move = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aim.current.active) return;
    const pt = pointerPos(ev);
    const dx = pt.x - aim.current.x;
    const dy = pt.y - aim.current.y;
    aim.current.dx = dx;
    aim.current.dy = dy;
    aim.current.power = Math.min(1, Math.hypot(dx, dy) / 125);
  };
  const up = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aim.current.active) return;
    const pt = pointerPos(ev);
    const a = g.current;
    if (a) {
      const dx = pt.x - aim.current.x;
      const dy = pt.y - aim.current.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        // Drag distance controls the launch: a short swipe gives a gentle
        // nudge, while a long swipe builds speed up to the shared top-speed cap.
        const power = 0.35 + aim.current.power * 9.2;
        a.p.vx += dx / d * power;
        a.p.vy += dy / d * power;
        const speed = Math.hypot(a.p.vx, a.p.vy);
        const maxSpeed = 7.4;
        if (speed > maxSpeed) { a.p.vx = a.p.vx / speed * maxSpeed; a.p.vy = a.p.vy / speed * maxSpeed; }
        a.p.bodySpin = (a.p.bodySpin || 0) + clamp(dx * dy / 12000, -0.18, 0.18);
        // An upward swipe also makes the player jump; gravity brings them back down.
        if (dy < -22 && (a.p.z || 0) <= 0.5) a.p.vz = clamp(3.8 + Math.abs(dy) * 0.035, 4.5, 8.5);
      }
    }
    aim.current.active = false;
    aim.current.power = 0;
  };

  useEffect(() => {
    if (screen !== "match") return;
    let last = performance.now();
    const tick = (now: number) => {
      const a = g.current;
      const c = canvas.current;
      if (!a || !c) return;
      const x = c.getContext("2d");
      if (!x) return;
      const dt = Math.min(2, (now - last) / 16.67 || 1);
      last = now;
      const { p, e, b } = a;

      // Gravity acts on both players. An upward swipe launches a short jump;
      // the players return to the pitch and cannot drift below ground level.
      for (const pl of [p, e]) {
        pl.z = Math.max(0, (pl.z || 0) + (pl.vz || 0) * dt);
        pl.vz = (pl.vz || 0) - 0.48 * dt;
        if ((pl.z || 0) <= 0) { pl.z = 0; pl.vz = 0; }
      }

      // Human-controlled player: momentum, friction and a little rotational inertia.
      const playerSpeed = Math.hypot(p.vx, p.vy);
      const playerMaxSpeed = 7.4;
      if (playerSpeed > playerMaxSpeed) {
        p.vx = p.vx / playerSpeed * playerMaxSpeed;
        p.vy = p.vy / playerSpeed * playerMaxSpeed;
      }
      p.x = clamp(p.x + p.vx * dt, 35, 765);
      p.y = clamp(p.y + p.vy * dt, 42, 438);
      p.gait += Math.hypot(p.vx, p.vy) * 0.11 * dt;
      p.vx *= Math.pow(0.985, dt);
      p.vy *= Math.pow(0.985, dt);

      // CPU movement uses deliberate swipe bursts instead of continuously
      // walking straight at the orb. Each burst changes its lateral direction.
      a.cpuKickCooldown = Math.max(0, a.cpuKickCooldown - dt);
      a.cpuSwipeCooldown = Math.max(0, a.cpuSwipeCooldown - dt);
      if (a.cpuSwipeCooldown <= 0) {
        const toX = b.x - e.x;
        const toY = b.y - e.y;
        const length = Math.hypot(toX, toY) || 1;
        const nx = toX / length;
        const ny = toY / length;
        const side = a.cpuSwipeSide;
        const swipeX = nx - ny * side * 0.58;
        const swipeY = ny + nx * side * 0.58;
        const swipeLength = Math.hypot(swipeX, swipeY) || 1;
        // The CPU varies its pace with the distance to the orb and difficulty,
        // but shares the same maximum speed as the human-controlled player.
        const desiredSpeed = clamp(3.0 + length * 0.012 + diff * 0.35, 3.0, 7.4);
        const currentSpeed = Math.hypot(e.vx, e.vy);
        const burst = clamp(desiredSpeed - currentSpeed, 1.0, 4.8);
        e.vx += swipeX / swipeLength * burst;
        e.vy += swipeY / swipeLength * burst;
        a.cpuSwipeSide *= -1;
        a.cpuSwipeCooldown = [39, 34, 29, 25][diff];
      }
      const cpuMaxSpeed = 7.4;
      const cpuVelocity = Math.hypot(e.vx, e.vy);
      if (cpuVelocity > cpuMaxSpeed) {
        e.vx = e.vx / cpuVelocity * cpuMaxSpeed;
        e.vy = e.vy / cpuVelocity * cpuMaxSpeed;
      }
      e.x = clamp(e.x + e.vx * dt, 35, 765);
      e.y = clamp(e.y + e.vy * dt, 42, 438);
      e.vx *= Math.pow(0.90, dt);
      e.vy *= Math.pow(0.90, dt);
      e.gait += Math.hypot(e.vx, e.vy) * 0.14 * dt;

      // Players collide with the four goal posts instead of passing through them.
      const playerPostRadius = 17 + 9;
      const goalPosts = [{ x: 27, y: 130 }, { x: 27, y: 350 }, { x: 773, y: 130 }, { x: 773, y: 350 }];
      for (const pl of [p, e]) {
        for (const post of goalPosts) {
          const dx = pl.x - post.x;
          const dy = pl.y - post.y;
          const distance = Math.hypot(dx, dy) || 1;
          if (distance < playerPostRadius) {
            const nx = dx / distance;
            const ny = dy / distance;
            pl.x = post.x + nx * playerPostRadius;
            pl.y = post.y + ny * playerPostRadius;
            const impact = pl.vx * nx + pl.vy * ny;
            if (impact < 0) {
              pl.vx -= 1.65 * impact * nx;
              pl.vy -= 1.65 * impact * ny;
            }
          }
        }
      }

      // Player-to-player contact separates bodies and transfers momentum.
      {
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const distance = Math.hypot(dx, dy) || 1;
        const minDistance = 52;
        if (distance < minDistance && (b.z || 0) < 68) {
          const nx = dx / distance;
          const ny = dy / distance;
          const overlap = minDistance - distance;
          p.x -= nx * overlap * 0.52; p.y -= ny * overlap * 0.52;
          e.x += nx * overlap * 0.48; e.y += ny * overlap * 0.48;
          const relative = (p.vx - e.vx) * nx + (p.vy - e.vy) * ny;
          if (relative > 0) {
            const impulse = relative * 0.72;
            p.vx -= impulse * nx; p.vy -= impulse * ny;
            e.vx += impulse * nx; e.vy += impulse * ny;
          }
          p.vx -= nx * 0.45; p.vy -= ny * 0.45;
          e.vx += nx * 0.45; e.vy += ny * 0.45;
          p.bodySpin = (p.bodySpin || 0) + (Math.random() - 0.5) * 0.05;
          e.bodySpin = (e.bodySpin || 0) + (Math.random() - 0.5) * 0.05;
        }
      }

      // Ball contact. The CPU's deliberate lunge kick is applied after contact
      // resolution so it cannot be overwritten by the generic collision response.
      for (const pl of [p, e]) {
        const dx = b.x - pl.x;
        const dy = b.y - pl.y;
        const d = Math.hypot(dx, dy);
        if (d < 41 && Math.abs((b.z || 0) - (pl.z || 0)) < 38) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          b.x = pl.x + nx * 41;
          b.y = pl.y + ny * 41;
          const approach = pl.vx * nx + pl.vy * ny;
          const kick = Math.max(3.5, Math.min(21, 4.2 + Math.max(0, approach) * 1.8));
          b.vx = nx * kick + pl.vx * 0.22;
          b.vy = ny * kick + pl.vy * 0.22;
          b.vz = Math.max(b.vz || 0, 2.0 + Math.max(0, approach) * 0.38 + (pl.z || 0) * 0.08);
          if (pl === e && a.cpuKickCooldown <= 0) {
            const aimX = -1;
            const aimY = clamp((240 - b.y) / 190, -0.42, 0.42);
            const aimLen = Math.hypot(aimX, aimY);
            const swipePower = [8.0, 10.0, 12.5, 15.0][diff];
            b.vx = aimX / aimLen * swipePower + e.vx * 0.3;
            b.vy = aimY / aimLen * swipePower + e.vy * 0.3;
            b.vz = 3.2 + diff * 0.45;
            e.vx += aimX * 2.2;
            e.vy += aimY * 1.1;
            e.bodySpin = (e.bodySpin || 0) + clamp(aimY * 0.16, -0.12, 0.12);
            a.cpuKickCooldown = [42, 34, 27, 22][diff];
          }
        }
      }

      // Ball flight: vertical velocity is reduced by gravity, then the ball
      // bounces and loses energy when it lands on the pitch.
      b.z = (b.z || 0) + (b.vz || 0) * dt;
      b.vz = (b.vz || 0) - 0.34 * dt;
      if ((b.z || 0) < 0) {
        b.z = 0;
        if (Math.abs(b.vz || 0) > 1.1) b.vz = Math.abs(b.vz || 0) * 0.48;
        else b.vz = 0;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.986, dt);
      b.vy *= Math.pow(0.986, dt);
      const ballEdge = 24;
      if (b.y < ballEdge) { b.y = ballEdge; b.vy = Math.abs(b.vy) * 0.88; }
      if (b.y > 480 - ballEdge) { b.y = 480 - ballEdge; b.vy = -Math.abs(b.vy) * 0.88; }

      // Four thick, square goal-frame corners.
      const postRadius = 9;
      const orbRadius = 22;
      for (const post of [{ x: 27, y: 130 }, { x: 27, y: 350 }, { x: 773, y: 130 }, { x: 773, y: 350 }]) {
        const dx = b.x - post.x;
        const dy = b.y - post.y;
        const distance = Math.hypot(dx, dy);
        const minDistance = orbRadius + postRadius;
        if (distance < minDistance) {
          const nx = dx / (distance || 1);
          const ny = dy / (distance || 1);
          b.x = post.x + nx * minDistance;
          b.y = post.y + ny * minDistance;
          const impact = b.vx * nx + b.vy * ny;
          if (impact < 0) { b.vx -= 1.75 * impact * nx; b.vy -= 1.75 * impact * ny; }
        }
      }
      const mouth = b.y > 130 + orbRadius + postRadius && b.y < 350 - orbRadius - postRadius && (b.z || 0) < 68;
      if (b.x <= 27 && mouth) {
        goalFx.current = { until: now + 1650, label: teams[opponent][0] + " GOAL!" };
        a.s[1]++; Q([...a.s]); reset();
      } else if (b.x >= 773 && mouth) {
        goalFx.current = { until: now + 1650, label: "GOAL!" };
        a.s[0]++; Q([...a.s]); reset();
      } else {
        if (b.x < ballEdge) { b.x = ballEdge; b.vx = Math.max(2.2, Math.abs(b.vx) * 0.86); }
        if (b.x > 800 - ballEdge) { b.x = 800 - ballEdge; b.vx = -Math.max(2.2, Math.abs(b.vx) * 0.86); }
        if (Math.abs(b.vx) < 0.45 && (b.x <= ballEdge + 1 || b.x >= 799 - ballEdge)) b.vx = b.x < 400 ? 1.4 : -1.4;
      }

      // Natural body turning: velocity determines facing, with damped spin so
      // players lean/rotate into direction changes rather than snapping upright.
      for (const pl of [p, e]) {
        const speed = Math.hypot(pl.vx, pl.vy);
        const targetAngle = speed > 0.35 ? Math.atan2(pl.vy, pl.vx) + Math.PI / 2 : (pl.bodyAngle ?? 0);
        const current = pl.bodyAngle ?? 0;
        const turn = angleDelta(current, targetAngle);
        pl.bodySpin = (pl.bodySpin || 0) + turn * 0.055 * dt;
        pl.bodySpin *= Math.pow(0.82, dt);
        pl.bodyAngle = current + (pl.bodySpin || 0) * dt + turn * Math.min(0.12, 0.035 * dt);
        const headTarget = clamp(-(pl.bodySpin || 0) * 1.8, -0.42, 0.42);
        pl.headSpin = (pl.headSpin || 0) + (headTarget - (pl.headAngle || 0)) * 0.12 * dt;
        pl.headSpin *= Math.pow(0.72, dt);
        pl.headAngle = clamp((pl.headAngle || 0) + (pl.headSpin || 0) * dt, -0.58, 0.58);
      }

      // Pitch.
      x.clearRect(0, 0, 800, 480);
      x.fillStyle = "#17653f"; x.fillRect(0, 0, 800, 480);
      for (let i = 0; i < 10; i++) {
        x.fillStyle = i % 2 ? "#ffffff08" : "#002b1510";
        x.fillRect(i * 80, 0, 80, 480);
      }

      // Proper rectangular goals: vertical uprights, horizontal crossbars,
      // and a square net. No perspective skew or leaning geometry.
      const goal = (left: boolean) => {
        const gx = left ? 27 : 773;
        const outer = left ? 3 : 797;
        const back = left ? 58 : 742;
        const top = 130, bot = 350;
        x.save();
        x.strokeStyle = "#dcebe0aa"; x.lineWidth = 1.5;
        for (let yy = top + 12; yy < bot; yy += 12) {
          x.beginPath(); x.moveTo(gx, yy); x.lineTo(back, yy); x.stroke();
        }
        for (let xx = Math.min(gx, back) + 8; xx < Math.max(gx, back); xx += 8) {
          x.beginPath(); x.moveTo(xx, top); x.lineTo(xx, bot); x.stroke();
        }
        x.strokeStyle = "#f4f6f4"; x.lineWidth = 17; x.lineCap = "square";
        x.beginPath();
        x.moveTo(gx, top); x.lineTo(gx, bot);
        x.moveTo(gx, top); x.lineTo(outer, top);
        x.moveTo(gx, bot); x.lineTo(outer, bot);
        x.stroke();
        x.strokeStyle = "#ffffff"; x.lineWidth = 5; x.lineCap = "butt";
        x.beginPath();
        x.moveTo(gx + (left ? 3 : -3), top + 2); x.lineTo(gx + (left ? 3 : -3), bot - 2);
        x.moveTo(gx, top + 2); x.lineTo(outer, top + 2);
        x.moveTo(gx, bot - 2); x.lineTo(outer, bot - 2);
        x.stroke();
        x.restore();
      };
      goal(true); goal(false);

      x.strokeStyle = "#e5ffe0cc"; x.lineWidth = 3;
      x.strokeRect(25, 22, 750, 436);
      x.beginPath(); x.moveTo(400, 22); x.lineTo(400, 458); x.stroke();
      x.beginPath(); x.arc(400, 240, 66, 0, Math.PI * 2); x.stroke();
      x.strokeRect(25, 125, 120, 230); x.strokeRect(655, 125, 120, 230);

      const pixelPlayer = (pl: V, shirt: string, trim: string) => {
        const moving = Math.min(1, Math.hypot(pl.vx, pl.vy) / 5);
        const phase = pl.gait;
        const legSwing = Math.sin(phase) * 1.18 * Math.max(0.35, moving);
        const armSwing = Math.sin(phase + Math.PI) * 1.35 * Math.max(0.35, moving);
        const armFlare = Math.cos(phase * 0.72) * 0.72;
        const legKick = Math.sin(phase * 1.04 + 0.8) * 0.28;
        x.save();
        // The sprite rises while its ground shadow stays attached to the pitch.
        x.save(); x.globalAlpha = Math.max(0.12, 0.28 - (pl.z || 0) * 0.012);
        x.fillStyle = "#00150d"; x.beginPath(); x.ellipse(pl.x, pl.y + 15, 17 + (pl.z || 0) * 0.12, 7, 0, 0, Math.PI * 2); x.fill(); x.restore();
        x.translate(Math.round(pl.x), Math.round(pl.y - (pl.z || 0)));
        x.rotate(pl.bodyAngle || 0);
        x.scale(1.22, 1.22);
        x.imageSmoothingEnabled = false;
        // Arms.
        x.fillStyle = "#e9b995";
        x.save(); x.translate(-8, -5); x.rotate(armSwing - 0.12 + armFlare); x.fillRect(-3, 0, 6, 16); x.fillRect(-3, 13, 6, 5); x.restore();
        x.save(); x.translate(8, -5); x.rotate(-armSwing + 0.12 - armFlare); x.fillRect(-3, 0, 6, 16); x.fillRect(-3, 13, 6, 5); x.restore();
        // Legs.
        x.fillStyle = "#202b38";
        x.save(); x.translate(-5, 8); x.rotate(legSwing + legKick); x.fillRect(-4, 0, 8, 15); x.fillStyle = "#f2f4f7"; x.fillRect(-5, 12, 11, 5); x.restore();
        x.fillStyle = "#202b38";
        x.save(); x.translate(5, 8); x.rotate(-legSwing - legKick); x.fillRect(-4, 0, 8, 15); x.fillStyle = "#f2f4f7"; x.fillRect(-5, 12, 11, 5); x.restore();
        // Torso.
        x.fillStyle = shirt; x.fillRect(-12, -12, 24, 21);
        x.fillStyle = trim; x.fillRect(-12, -4, 24, 4);
        // Head is a separate pivoted piece with its own damped ragdoll motion.
        x.save();
        x.translate(0, -19);
        x.rotate(pl.headAngle || 0);
        x.fillStyle = "#e9b995"; x.fillRect(-7, -7, 14, 13);
        x.fillStyle = "#30251f"; x.fillRect(-7, -9, 14, 5);
        x.restore();
        x.restore();
      };
      pixelPlayer(p, teams[team][2], teams[team][3]);
      pixelPlayer(e, teams[opponent][2], teams[opponent][3]);

      // The orb's shadow remains on the pitch while the particle sphere rises.
      const orbR = 22 * (1 + Math.sin(now * 0.009) * 0.035);
      x.save(); x.globalAlpha = Math.max(0.12, 0.34 - (b.z || 0) * 0.0035);
      x.fillStyle = "#00140b"; x.beginPath(); x.ellipse(b.x, b.y + 8, orbR * (1 - Math.min(0.45, (b.z || 0) * 0.004)), 7, 0, 0, Math.PI * 2); x.fill(); x.restore();
      x.save(); x.translate(b.x, b.y - (b.z || 0)); x.scale(1 + Math.min(0.22, (b.z || 0) * 0.002), 1 + Math.min(0.22, (b.z || 0) * 0.002)); x.globalCompositeOperation = "lighter";
      const haze = x.createRadialGradient(0, 0, 2, 0, 0, orbR * 1.8);
      haze.addColorStop(0, "rgba(24,115,255,0.10)"); haze.addColorStop(1, "rgba(0,55,160,0)");
      x.fillStyle = haze; x.beginPath(); x.arc(0, 0, orbR * 1.8, 0, Math.PI * 2); x.fill();
      const particleCount = 190;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < particleCount; i++) {
        const t = (i + 0.5) / particleCount;
        const z = 1 - 2 * t;
        const angle = i * goldenAngle + now * 0.00038;
        const depth = Math.cos(angle * 0.72 + z * 2.1);
        const radial = Math.sqrt(t) * orbR;
        const px = Math.cos(angle) * radial;
        const py = Math.sin(angle) * radial * (0.72 + (depth + 1) * 0.10);
        const edge = Math.min(1, Math.hypot(px, py) / orbR);
        const twinkle = 0.55 + (Math.sin(now * 0.007 + i * 1.73) + 1) * 0.22;
        const size = 0.75 + (1 - Math.abs(z)) * 1.15 + i % 5 * 0.12;
        x.globalAlpha = Math.min(1, twinkle * (0.72 + (depth + 1) * 0.14));
        x.fillStyle = i % 13 === 0 ? "#e9fbff" : i % 4 === 0 ? "#70d6ff" : "#238cff";
        x.beginPath(); x.arc(px, py, size, 0, Math.PI * 2); x.fill();
        if (i % 11 === 0 || (edge > 0.94 && i % 3 === 0)) {
          x.globalAlpha = 0.85 * twinkle; x.fillStyle = "#bceeff";
          x.beginPath(); x.arc(px, py, size * 0.52, 0, Math.PI * 2); x.fill();
        }
      }
      for (let i = 0; i < 28; i++) {
        const angle = i * 2.399 + now * 0.0008;
        const radius = orbR * (0.18 + i % 7 * 0.085);
        x.globalAlpha = 0.35 + (Math.sin(now * 0.008 + i) + 1) * 0.25;
        x.fillStyle = i % 3 === 0 ? "#e5faff" : "#3daaff";
        x.beginPath(); x.arc(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.82, 0.8 + i % 3 * 0.25, 0, Math.PI * 2); x.fill();
      }
      x.globalAlpha = 1; x.restore();

      if (now < goalFx.current.until) {
        const elapsed = 1650 - (goalFx.current.until - now);
        const progress = clamp(elapsed / 1650, 0, 1);
        x.save();
        x.fillStyle = "rgba(7,18,43," + (0.2 * (1 - progress)) + ")";
        x.fillRect(0, 0, 800, 480); x.globalCompositeOperation = "lighter";
        const burstX = goalFx.current.label === "GOAL!" ? 740 : 60;
        for (let i = 0; i < 96; i++) {
          const angle = i * 2.399 + 0.4;
          const travel = progress * (115 + i % 9 * 18);
          const px = burstX + Math.cos(angle) * travel;
          const py = 240 + Math.sin(angle) * travel + 150 * progress * progress;
          x.fillStyle = ["#53c8ff", "#b6edff", "#ffffff", "#347dff"][i % 4];
          x.globalAlpha = Math.max(0, 1 - progress); x.fillRect(px, py, 3 + i % 4, 3 + i % 4);
        }
        x.globalAlpha = 0.8 * (1 - progress); x.strokeStyle = "#8edfff"; x.lineWidth = 5;
        x.beginPath(); x.arc(burstX, 240, 22 + progress * 155, 0, Math.PI * 2); x.stroke();
        x.globalAlpha = 1; x.textAlign = "center"; x.textBaseline = "middle";
        x.font = "900 62px Inter, sans-serif"; x.shadowColor = "#32aaff"; x.shadowBlur = 24;
        x.fillStyle = "#f4fbff"; x.fillText(goalFx.current.label, 400, 210 - progress * 12);
        x.font = "800 17px Inter, sans-serif"; x.shadowBlur = 10; x.fillStyle = "#8edfff";
        x.fillText("Z.E.R.O. BALL", 400, 258); x.restore();
      }

      if (aim.current.active) {
        const dx = aim.current.dx, dy = aim.current.dy;
        const d = Math.hypot(dx, dy) || 1;
        const nx = dx / d, ny = dy / d;
        const len = 38 + aim.current.power * 125;
        x.save(); x.strokeStyle = "#fff"; x.fillStyle = "#fff"; x.lineWidth = 4;
        x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + nx * len, p.y + ny * len); x.stroke();
        x.beginPath();
        x.moveTo(p.x + nx * len, p.y + ny * len);
        x.lineTo(p.x + nx * len - nx * 12 - ny * 7, p.y + ny * len - ny * 12 + nx * 7);
        x.lineTo(p.x + nx * len - nx * 12 + ny * 7, p.y + ny * len - ny * 12 - nx * 7);
        x.closePath(); x.fill();
        x.fillStyle = "#071522"; x.fillRect(p.x - 20, p.y - 34, 40, 6);
        x.fillStyle = "#65d5ff"; x.fillRect(p.x - 20, p.y - 34, 40 * aim.current.power, 6);
        x.restore();
      }
      raf.current = requestAnimationFrame(tick);
    };

    raf.current = requestAnimationFrame(tick);
    timer.current = window.setInterval(() => {
      clock.current = Math.max(0, clock.current - 1);
      U(clock.current);
      if (clock.current === 0) finish();
    }, 1000);
    return () => { cancelAnimationFrame(raf.current); clearInterval(timer.current); };
  }, [screen, diff, team, opponent, tournament]);

  const minute = Math.ceil(time * 1.5);
  const buttonBase = "rounded-2xl border p-4 text-left transition-colors";
  return (
    <main className={screen === "match" ? "zero-match w-full min-h-screen overflow-hidden bg-[#050e1a] text-sky-50 p-2 sm:p-3 flex flex-col" : "min-h-screen w-full bg-[#050e1a] text-sky-50 p-3 sm:p-6 flex items-center justify-center"}>
      <div className={screen === "match" ? "w-full h-full flex flex-col min-h-0" : "w-full max-w-5xl rounded-3xl border border-sky-900/80 bg-[#081827] p-4 sm:p-6 shadow-2xl"}>
        <header className="flex justify-center mb-5 shrink-0"><b className="tracking-[.2em]">Z.E.R.O. <span className="text-sky-400">●</span> BALL</b></header>
        {screen === "menu" && <>
          <div className="relative overflow-hidden rounded-2xl border border-sky-500/40 bg-gradient-to-br from-[#102f55] via-[#071a30] to-[#050d19] p-6 sm:p-9 mb-6">
            <div className="absolute -right-8 -top-12 h-48 w-48 rounded-full border-[18px] border-sky-400/10 shadow-[0_0_80px_20px_rgba(40,150,255,.18)]" />
            <div className="relative"><h1 className="mt-3 text-center text-4xl sm:text-6xl font-black tracking-tight">Z.E.R.O. <span className="text-sky-400">BALL</span></h1></div>
          </div>
          <h2 className="text-2xl font-black">Choose your nation</h2>
          <p className="text-sky-100/60 mt-1">Represent your colours on the pitch.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-6">
            {teams.map((t, i) => <button key={t[0]} onClick={() => T(i)} className={"rounded-xl border p-3 text-sm " + (team === i ? "border-sky-300 bg-sky-900/60" : "border-sky-900 bg-slate-900")}>
              <span className="block text-2xl">{t[1]}</span>{t[0]}
              <span className="flex h-1.5 w-10 mx-auto mt-2"><i className="w-1/2" style={{ background: t[2] }} /><i className="w-1/2" style={{ background: t[3] }} /></span>
            </button>)}
          </div>
          <div className="my-5 grid sm:grid-cols-2 gap-3">
            <button onClick={() => { setTournament(false); setRound(0); D(0); start(false, 0); }} className={buttonBase + " border-sky-700 bg-slate-900 hover:border-sky-300"}><span className="block text-xl font-black">PLAY NOW</span></button>
            <button onClick={() => { setTournament(true); setRound(0); D(0); }} className={buttonBase + " border-blue-400/60 bg-gradient-to-br from-blue-950 to-slate-900 hover:border-sky-200"}><span className="block text-xl font-black">ENTER TOURNAMENT</span></button>
          </div>
          {tournament && <div className="mb-4 rounded-xl border border-sky-400/40 bg-sky-950/40 p-3">
            <div className="font-bold text-sky-200">WORLD CUP PATH</div>
            <div className="mt-2 flex flex-wrap gap-2">{tournamentOrder.map((idx, i) => <span key={idx} className={"rounded-lg border px-2 py-1 text-xs " + (i < round ? "border-emerald-400/50 bg-emerald-900/30 text-emerald-200" : i === round ? "border-sky-300 bg-sky-400/20 text-white" : "border-sky-900 text-sky-100/45")}>{teams[idx][1]} {teams[idx][0]}</span>)}</div>
            <button onClick={() => start(true, round)} className="mt-3 rounded-xl bg-sky-400 px-5 py-3 font-black text-slate-950">START ROUND {round + 1} →</button>
          </div>}
        </>}
        {screen === "match" && <>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 mb-4 rounded-2xl border border-sky-900/80 bg-[#061321] px-4 py-3">
            <div className="text-center"><div className="text-[10px] tracking-widest text-sky-200/50">YOU</div><div className="text-5xl sm:text-6xl leading-none font-black tabular-nums">{score[0]}</div></div>
            <div className="text-center min-w-16"><div className="text-2xl sm:text-3xl font-black tabular-nums text-sky-300">{minute}'</div><div className="text-[9px] tracking-widest text-sky-100/40">MATCH TIME</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-sky-200/50">{teams[opponent][0]}</div><div className="text-5xl sm:text-6xl leading-none font-black tabular-nums">{score[1]}</div></div>
          </div>
          <canvas ref={canvas} width={800} height={480} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="w-full flex-1 min-h-0 rounded-xl border-2 border-sky-700/80 touch-none select-none cursor-crosshair" />
          <div className="mt-2 flex items-center justify-between gap-2 shrink-0"><span className="text-[10px] sm:text-xs text-sky-100/55">SWIPE TO MOVE · SWIPE UP TO JUMP · THE ORB HAS GRAVITY</span><button onClick={() => { setTournament(false); S("menu"); }} className="text-xs border border-sky-900 rounded-lg px-3 py-2">QUIT</button></div>
        </>}
        {screen === "end" && <div className="text-center py-10">
          <h1 className="text-4xl font-black">{result}</h1><p className="my-3 text-sky-100/60">Final score: {score[0]} — {score[1]}</p>
          {tournament && score[0] > score[1] && round < teams.length - 2
            ? <button onClick={() => { const next = round + 1; setRound(next); D(v => Math.min(3, v + 1)); start(true, next); }} className="rounded-xl bg-sky-400 px-5 py-3 font-black text-slate-950 mr-2">NEXT ROUND →</button>
            : <button onClick={() => { setTournament(false); start(false, 0); }} className="rounded-xl bg-sky-400 px-5 py-3 font-black text-slate-950 mr-2">PLAY AGAIN</button>}
          <button onClick={() => { setTournament(false); setRound(0); S("menu"); }} className="rounded-xl border border-sky-800 px-5 py-3">TEAM SELECT</button>
        </div>}
      </div>
    </main>
  );
};
