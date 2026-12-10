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
  bodyAngle?: number; bodySpin?: number; headAngle?: number; headSpin?: number;
  armLAngle?: number; armLSpin?: number; armRAngle?: number; armRSpin?: number;
  legLAngle?: number; legLSpin?: number; legRAngle?: number; legRSpin?: number;
};
type Game = { p: V; e: V; b: V; s: [number, number]; cpuKickCooldown: number; cpuSwipeCooldown: number; cpuSwipeSide: number; cameraShake: number };

const makePlayer = (x: number, y: number): V => ({
  x, y, vx: 0, vy: 0, gait: Math.random() * Math.PI * 2,
  bodyAngle: 0, bodySpin: 0, headAngle: 0, headSpin: 0,
  armLAngle: 0, armLSpin: 0, armRAngle: 0, armRSpin: 0,
  legLAngle: 0, legLSpin: 0, legRAngle: 0, legRSpin: 0
});
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const FLOOR_Y = 420;
const PLAYER_FLOOR_Y = 390;
const BALL_FLOOR_Y = 398;
const pOnGround = (p: V) => p.y >= PLAYER_FLOOR_Y - 0.5;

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
  const ballTrail = useRef<{ x: number; y: number }[]>([]);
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
    a.p = makePlayer(175, 390);
    a.e = makePlayer(625, 390);
    a.b = { x: 400, y: 405, vx: 0, vy: 0, gait: 0 };
    ballTrail.current = [];
    a.cpuKickCooldown = 0;
    a.cpuSwipeCooldown = 0;
    a.cpuSwipeSide = 1;
  };

  const start = (isTournament = tournament, opponentRound = round) => {
    const order = teams.map((_, i) => i).filter(i => i !== team);
    const rival = isTournament ? (order[opponentRound] ?? (team + 1) % teams.length) : (team + 1) % teams.length;
    setOpponent(rival);
    g.current = { p: makePlayer(175, 390), e: makePlayer(625, 390), b: { x: 400, y: 405, vx: 0, vy: 0, gait: 0 }, s: [0, 0], cpuKickCooldown: 0, cpuSwipeCooldown: 0, cpuSwipeSide: 1, cameraShake: 0 };
    ballTrail.current = [];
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
    // Convert screen coordinates back into pitch coordinates after CSS rotation,
    // including the letterbox margins created by object-fit: contain.
    if (window.innerHeight > window.innerWidth) {
      const contentHeight = Math.min(r.height, r.width * 800 / 480);
      const contentWidth = contentHeight * 480 / 800;
      const top = r.top + (r.height - contentHeight) / 2;
      return {
        x: clamp((ev.clientY - top) / contentHeight * 800, 0, 800),
        y: clamp((r.right - ev.clientX) / contentWidth * 480, 0, 480)
      };
    }
    const contentWidth = Math.min(r.width, r.height * 800 / 480);
    const contentHeight = contentWidth * 480 / 800;
    const left = r.left + (r.width - contentWidth) / 2;
    const top = r.top + (r.height - contentHeight) / 2;
    return {
      x: clamp((ev.clientX - left) / contentWidth * 800, 0, 800),
      y: clamp((ev.clientY - top) / contentHeight * 480, 0, 480)
    };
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
        // One normalized swipe vector gives the same launch speed in every
        // direction. Only the direction changes; equal swipe lengths mean equal power.
        const power = clamp(d / 7, 0.8, 25);
        a.p.vx = clamp(a.p.vx + (dx / d) * power, -30, 30);
        a.p.vy = clamp(a.p.vy + (dy / d) * power, -36, 24);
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
      // Keep gameplay at full speed while aiming; no slow-motion effect.
      const dt = Math.min(1.5, (now - last) / 16.67 || 1);
      last = now;
      const goalTopBase = 210;
      const goalsMoving = clock.current <= 10;
      const goalTop = goalsMoving ? goalTopBase + Math.sin(now * 0.006) * 38 : goalTopBase;
      const { p, e, b } = a;

      // Side-view platform physics: players move horizontally and gravity pulls
      // them back to the floor. Their vertical position is their actual screen Y.
      for (const pl of [p, e]) {
        // A short hang-time near the jump apex gives the jump a floaty feel.
        const nearApex = pl.y < PLAYER_FLOOR_Y - 8 && Math.abs(pl.vy) < 2.4;
        pl.vy += (nearApex ? 0.12 : 0.48) * dt;
        pl.y += pl.vy * dt;
        if (pl.y >= PLAYER_FLOOR_Y) { pl.y = PLAYER_FLOOR_Y; pl.vy = 0; }
        // Keep airborne players inside the arena; ceiling impacts add to the chaos.
        if (pl.y < 34) { pl.y = 34; pl.vy = Math.abs(pl.vy) * 0.58; }
      }

      const playerMaxSpeed = 26;
      p.vx = clamp(p.vx, -playerMaxSpeed, playerMaxSpeed);
      p.x = clamp(p.x + p.vx * dt, 35, 765);
      p.gait += Math.abs(p.vx) * 0.11 * dt;
      p.vx *= Math.pow(0.945, dt);

      // CPU runs along the floor to get under the ball and jumps for airborne balls.
      a.cpuKickCooldown = Math.max(0, a.cpuKickCooldown - dt);
      a.cpuSwipeCooldown = Math.max(0, a.cpuSwipeCooldown - dt);
      if (a.cpuSwipeCooldown <= 0) {
        const direction = Math.sign(b.x - e.x) || -1;
        const desiredSpeed = clamp(5.5 + Math.abs(b.x - e.x) * 0.018 + diff * 0.5, 5.5, 12.5);
        e.vx += direction * clamp(desiredSpeed - Math.abs(e.vx), 1.0, 4.8);
        a.cpuSwipeSide *= -1;
        a.cpuSwipeCooldown = [24, 21, 18, 15][diff];
      }
      e.vx = clamp(e.vx, -12.5, 12.5);
      e.x = clamp(e.x + e.vx * dt, 35, 765);
      e.vx *= Math.pow(0.94, dt);
      e.gait += Math.abs(e.vx) * 0.14 * dt;
      if (b.y < FLOOR_Y - 25 && Math.abs(b.x - e.x) < 145 && pOnGround(e) && Math.random() < 0.075 * (diff + 1)) e.vy = -[9.0, 10.0, 11.0, 12.0][diff];

      // Player-to-player impacts have a stronger knockback so they visibly
      // spring apart instead of sliding through or sticking together.
      if (Math.abs(e.x - p.x) < 42 && Math.abs(e.y - p.y) < 48) {
        const dir = Math.sign(e.x - p.x) || 1;
        const overlap = 42 - Math.abs(e.x - p.x);
        const separation = 22 + overlap * 0.55;
        p.x = clamp(p.x - dir * separation, 35, 765);
        e.x = clamp(e.x + dir * separation, 35, 765);
        const relative = (p.vx - e.vx) * dir;
        const impact = Math.max(3.5, Math.abs(relative) * 0.85);
        p.vx = clamp(p.vx - dir * impact, -26, 26);
        e.vx = clamp(e.vx + dir * impact, -18, 18);
        if (pOnGround(p) && p.vy === 0) p.vy = -2.2;
        if (pOnGround(e) && e.vy === 0) e.vy = -2.2;
        // A sharp collision jolts the camera and sends both players tumbling.
        const shake = clamp(4 + impact * 0.75, 5, 11);
        a.cameraShake = Math.max(a.cameraShake, shake);
        p.bodySpin = (p.bodySpin || 0) - dir * (0.24 + impact * 0.012) * 0.38;
        e.bodySpin = (e.bodySpin || 0) + dir * (0.24 + impact * 0.012) * 0.38;
        p.armLSpin = (p.armLSpin || 0) + dir * 0.07;
        p.armRSpin = (p.armRSpin || 0) - dir * 0.06;
        e.armLSpin = (e.armLSpin || 0) - dir * 0.07;
        e.armRSpin = (e.armRSpin || 0) + dir * 0.06;
        p.legLSpin = (p.legLSpin || 0) + dir * 0.045;
        p.legRSpin = (p.legRSpin || 0) - dir * 0.045;
        e.legLSpin = (e.legLSpin || 0) - dir * 0.045;
        e.legRSpin = (e.legRSpin || 0) + dir * 0.045;
        p.headSpin = (p.headSpin || 0) - dir * 0.07;
        e.headSpin = (e.headSpin || 0) + dir * 0.07;
      }

      // The ball moves freely in X/Y, with gravity pulling it down onto the floor.
      const ballRadius = 22;
      b.vy += 0.29 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y >= BALL_FLOOR_Y) {
        b.y = BALL_FLOOR_Y;
        if (Math.abs(b.vy) > 0.9) b.vy = -Math.abs(b.vy) * 0.72;
        else b.vy = 0;
      }
      b.vx *= Math.pow(0.997, dt);

      // Resolve both players' contact against the same pre-impact ball position.
      // If they arrive together, the orb is pinched between them and pops sharply
      // upward rather than being repositioned through either player's body.
      const pContact = Math.hypot(b.x - p.x, b.y - (p.y + 2)) < 47;
      const eContact = Math.hypot(b.x - e.x, b.y - (e.y + 2)) < 47;
      if (pContact && eContact) {
        const midX = (p.x + e.x) * 0.5;
        b.x = clamp(midX, ballRadius + 2, 800 - ballRadius - 2);
        b.y = Math.min(b.y, Math.min(p.y, e.y) - 4);
        b.vx = clamp((p.vx + e.vx) * 0.28 + (p.x < e.x ? 1 : -1) * 1.8, -6, 6);
        b.vy = -16.5;
        // Give both players a little recoil from the simultaneous challenge.
        const pushDir = Math.sign(e.x - p.x) || 1;
        p.vx = clamp(p.vx - pushDir * 3.2, -26, 26);
        e.vx = clamp(e.vx + pushDir * 3.2, -18, 18);
        a.cpuKickCooldown = Math.max(a.cpuKickCooldown, 12);
      } else {
        // A single clean contact kicks the orb forward and upward.
        const pl = pContact ? p : eContact ? e : null;
        if (pl) {
          const dx = b.x - pl.x;
          const direction = dx >= 0 ? 1 : -1;
          const approach = Math.max(0, pl.vx * direction);
          b.x = pl.x + direction * 40;
          b.y = Math.min(b.y, pl.y + 4);
          b.vx = direction * clamp(7.5 + approach * 0.65, 7.5, 13) + pl.vx * 0.12;
          b.vy = -clamp(7.5 + approach * 0.22 + Math.max(0, -pl.vy) * 0.16, 7.5, 10.5);
          if (pl === e && a.cpuKickCooldown <= 0) {
            b.vx = -[7.5, 8.5, 9.5, 10.5][diff];
            b.vy = -[7.0, 7.5, 8.0, 8.5][diff];
            e.vx += -2.2;
            a.cpuKickCooldown = [42, 34, 27, 22][diff];
          }
        }
      }

      // Goal frame: keep the rear uprights solid, but leave the front
      // goal-line posts out of the ball path so clean shots can enter the net.
      const goalLeft = 86, goalRight = 714, goalFloor = FLOOR_Y;
      const postRadius = 11;
      // Uprights at the back of each goal are solid and kick the orb back
      // into play instead of letting it pass through the frame.
      for (const postX of [5, 795]) {
        if (b.y + ballRadius > goalTop && b.y - ballRadius < goalFloor &&
            Math.abs(b.x - postX) < ballRadius + postRadius) {
          const side = b.x < postX ? -1 : 1;
          b.x = postX + side * (ballRadius + postRadius);
          b.vx = side * Math.max(5.5, Math.abs(b.vx) * 0.78);
        }
      }
      // The front corners of the goal mouth are real posts too. Use circular
      // collision only at the top and ground corners so the open mouth remains playable.
      for (const post of [{x:goalLeft,y:goalTop},{x:goalRight,y:goalTop},
                          {x:goalLeft,y:goalFloor},{x:goalRight,y:goalFloor}]) {
        const dx = b.x - post.x, dy = b.y - post.y;
        const distance = Math.hypot(dx, dy);
        const minDistance = ballRadius + postRadius;
        if (distance < minDistance && distance > 0.001) {
          const nx = dx / distance, ny = dy / distance;
          b.x = post.x + nx * minDistance;
          b.y = post.y + ny * minDistance;
          const impact = b.vx * nx + b.vy * ny;
          if (impact < 0) {
            b.vx -= 1.72 * impact * nx;
            b.vy -= 1.72 * impact * ny;
          }
        }
      }
      // Crossbars only span the actual goal frames, not the whole pitch.
      const inLeftCrossbar = b.x + ballRadius > 5 && b.x - ballRadius < goalLeft;
      const inRightCrossbar = b.x + ballRadius > goalRight && b.x - ballRadius < 795;
      if ((inLeftCrossbar || inRightCrossbar) &&
          b.y - ballRadius < goalTop + postRadius &&
          b.y + ballRadius > goalTop - postRadius) {
        if (b.y > goalTop) b.y = goalTop + postRadius + ballRadius;
        else b.y = goalTop - postRadius - ballRadius;
        b.vy = b.y < goalTop ? -Math.max(4, Math.abs(b.vy) * 0.72) : Math.max(4, Math.abs(b.vy) * 0.72);
      }

      const insideGoal = b.y > goalTop + 8 && b.y < goalFloor - 5;
      if (b.x <= goalLeft && insideGoal) {
        goalFx.current = { until: now + 1650, label: teams[opponent][0] + " GOAL!" };
        a.s[1]++; Q([...a.s]); reset();
      } else if (b.x >= goalRight && insideGoal) {
        goalFx.current = { until: now + 1650, label: "GOAL!" };
        a.s[0]++; Q([...a.s]); reset();
      } else {
        // Arena boundaries: the orb rebounds from the roof and side walls
        // instead of disappearing beyond the visible play area.
        if (b.x < ballRadius) { b.x = ballRadius; b.vx = Math.abs(b.vx) * 0.86; }
        if (b.x > 800 - ballRadius) { b.x = 800 - ballRadius; b.vx = -Math.abs(b.vx) * 0.86; }
        if (b.y < ballRadius) { b.y = ballRadius; b.vy = Math.abs(b.vy) * 0.82; }
      }

      // Fully limp ragdolls: no upright pose, gait animation or spring joints.
      // The body and every limb carry momentum and slowly settle.
      for (const pl of [p, e]) {
        pl.bodySpin = (pl.bodySpin || 0) * Math.pow(0.90, dt);
        pl.bodyAngle = (pl.bodyAngle || 0) + (pl.bodySpin || 0) * dt;
        const joints = [
          ["headAngle", "headSpin"], ["armLAngle", "armLSpin"],
          ["armRAngle", "armRSpin"], ["legLAngle", "legLSpin"], ["legRAngle", "legRSpin"]
        ] as const;
        for (const [angleKey, spinKey] of joints) {
          pl[spinKey] = (pl[spinKey] || 0) * Math.pow(0.93, dt);
          pl[angleKey] = (pl[angleKey] || 0) + (pl[spinKey] || 0) * dt;
        }
      }
      a.cameraShake *= Math.pow(0.78, dt);

      ballTrail.current.unshift({ x: b.x, y: b.y });
      if (ballTrail.current.length > 9) ballTrail.current.length = 9;

      // International stadium stands, with each side wearing its team's colours.
      x.clearRect(0, 0, 800, 480);
      x.save();
      if (a.cameraShake > 0.25) {
        x.translate((Math.random() - 0.5) * a.cameraShake, (Math.random() - 0.5) * a.cameraShake);
      }
      const sky = x.createLinearGradient(0, 0, 0, 480);
      sky.addColorStop(0, "#071323"); sky.addColorStop(0.52, "#172d46"); sky.addColorStop(1, "#17613c");
      x.fillStyle = sky; x.fillRect(0, 0, 800, 480);
      x.fillStyle = "#0a1424"; x.fillRect(0, 0, 800, 174);
      x.fillStyle = "#1c2c40"; x.fillRect(0, 24, 800, 132);
      x.fillStyle = "#33445a"; x.fillRect(0, 22, 800, 8);
      x.fillStyle = "#111e31"; x.fillRect(0, 154, 800, 14);
      // Rows of tiny supporters; home fans fill the left stand, away fans the right.
      const home = teams[team], away = teams[opponent];
      for (let row = 0; row < 4; row++) {
        const y = 42 + row * 27;
        for (let col = 0; col < 40; col++) {
          const xx = 10 + col * 20 + (row % 2) * 8;
          const isHomeSide = xx < 400;
          const kit = isHomeSide ? home : away;
          const fanX = xx + Math.sin(col * 8.7 + row * 4.1) * 2;
          const fanY = y + Math.cos(col * 5.2 + row) * 1.5;
          x.fillStyle = "#d7b69b"; x.beginPath(); x.arc(fanX, fanY - 5, 4.2, 0, Math.PI * 2); x.fill();
          x.fillStyle = kit[2]; x.fillRect(fanX - 5, fanY, 10, 11);
          x.fillStyle = kit[3]; x.fillRect(fanX - 5, fanY + 4, 10, 3);
          x.fillStyle = "#172033"; x.fillRect(fanX - 5, fanY + 10, 4, 5); x.fillRect(fanX + 1, fanY + 10, 4, 5);
        }
      }
      // Roof lights and a subtle stadium glow.
      for (const lx of [70, 230, 570, 730]) {
        const glow = x.createRadialGradient(lx, 12, 2, lx, 12, 58);
        glow.addColorStop(0, "#dff6ffbb"); glow.addColorStop(1, "#dff6ff00");
        x.fillStyle = glow; x.fillRect(lx - 58, 0, 116, 72);
        x.fillStyle = "#e9f8ff"; x.fillRect(lx - 12, 5, 24, 4);
      }
      // A proper side-on football pitch: cut-grass bands and recognisable markings.
      const grass = x.createLinearGradient(0, 165, 0, 480);
      grass.addColorStop(0, "#238447"); grass.addColorStop(1, "#0c542e");
      x.fillStyle = grass; x.fillRect(0, 165, 800, 315);
      for (let i = 0; i < 10; i++) {
        x.fillStyle = i % 2 === 0 ? "#ffffff0b" : "#001d1010";
        x.fillRect(i * 80, 165, 80, 255);
      }
      // Pitch markings are painted onto the field plane.
      x.save();
      x.strokeStyle = "#e8f7e2cc"; x.lineWidth = 2.5;
      x.strokeRect(9, 177, 782, 242);
      x.beginPath(); x.moveTo(400, 177); x.lineTo(400, 419); x.stroke();
      x.beginPath(); x.ellipse(400, 298, 62, 62, 0, 0, Math.PI * 2); x.stroke();
      x.fillStyle = "#eff9e8"; x.beginPath(); x.arc(400, 298, 3, 0, Math.PI * 2); x.fill();
      x.strokeRect(9, 225, 92, 145); x.strokeRect(699, 225, 92, 145);
      x.strokeRect(9, 258, 42, 80); x.strokeRect(749, 258, 42, 80);
      x.beginPath(); x.arc(77, 298, 3, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.arc(723, 298, 3, 0, Math.PI * 2); x.fill();
      x.restore();
      x.fillStyle = "#7fdb91"; x.fillRect(0, FLOOR_Y, 800, 4);
      x.fillStyle = "#d8f4dd"; x.fillRect(0, FLOOR_Y + 4, 800, 2);

      // During the final 15 in-game minutes, both goals continuously rise and fall.
      // The same animated goalTop is used for collision and scoring above.
      // Goals stay anchored to the floor while their crossbars move.
      const goal = (left: boolean) => {
        const gx = left ? goalLeft : goalRight;
        const back = left ? 5 : 795;
        x.save();
        x.fillStyle = "#dcebe01c";
        x.fillRect(Math.min(gx, back), goalTop, Math.abs(back - gx), goalFloor - goalTop);
        x.strokeStyle = "#dcebe0aa"; x.lineWidth = 1.5;
        for (let yy = goalTop + 10; yy < goalFloor; yy += 12) {
          x.beginPath(); x.moveTo(gx, yy); x.lineTo(back, yy); x.stroke();
        }
        for (let xx = Math.min(gx, back) + 8; xx < Math.max(gx, back); xx += 8) {
          x.beginPath(); x.moveTo(xx, goalTop); x.lineTo(xx, goalFloor); x.stroke();
        }
        // Solid rear upright and crossbar. The open goal mouth stays clear;
        // reinforced corner caps are the front posts that can deflect the orb.
        x.strokeStyle = "#f4f6f4"; x.lineWidth = 19; x.lineCap = "square";
        x.beginPath(); x.moveTo(gx, goalTop); x.lineTo(back, goalTop); x.moveTo(back, goalTop); x.lineTo(back, goalFloor); x.stroke();
        x.fillStyle = "#ffffff";
        for (const py of [goalTop, goalFloor]) {
          x.beginPath(); x.arc(gx, py, 9.5, 0, Math.PI * 2); x.fill();
        }
        x.strokeStyle = "#ffffff"; x.lineWidth = 6; x.lineCap = "butt";
        x.beginPath(); x.moveTo(gx, goalTop + 2); x.lineTo(left ? 5 : 795, goalTop + 2); x.stroke();
        x.restore();
      };
      goal(true); goal(false);
      x.strokeStyle = "#e5ffe0aa"; x.lineWidth = 2;
      x.beginPath(); x.moveTo(0, FLOOR_Y); x.lineTo(800, FLOOR_Y); x.stroke();

      const pixelPlayer = (pl: V, shirt: string, trim: string) => {
        // Limbs hang freely; no running-cycle pose is applied.
        x.save();
        x.save(); x.globalAlpha = 0.22; x.fillStyle = "#00150d"; x.beginPath(); x.ellipse(pl.x, FLOOR_Y + 5, 18, 6, 0, 0, Math.PI * 2); x.fill(); x.restore();
        x.translate(pl.x, pl.y);
        // Movement gives the whole ragdoll a visible lean; airborne motion adds a
        // little extra tumble without locking the character into an upright pose.
        const movingLean = clamp(-pl.vx * 0.022, -0.58, 0.58);
        const airborneTilt = pl.y < PLAYER_FLOOR_Y - 2 ? clamp(-pl.vy * 0.018, -0.34, 0.34) : 0;
        x.rotate((pl.bodyAngle || 0) + movingLean + airborneTilt);
        x.scale(1.62, 1.68);
        x.imageSmoothingEnabled = false;
        // Arms.
        x.fillStyle = "#e9b995";
        x.save(); x.translate(-9, -5); x.rotate((pl.armLAngle || 0) + (pOnGround(pl) ? Math.sin(pl.gait) * 0.78 : Math.sin(pl.gait) * 0.22)); x.fillRect(-4, 0, 8, 17); x.fillRect(-4, 14, 8, 5); x.fillStyle = "#d99f7f"; x.fillRect(-3, 17, 6, 4); x.restore();
        x.save(); x.translate(9, -5); x.rotate((pl.armRAngle || 0) - (pOnGround(pl) ? Math.sin(pl.gait) * 0.78 : Math.sin(pl.gait) * 0.22)); x.fillRect(-4, 0, 8, 17); x.fillRect(-4, 14, 8, 5); x.fillStyle = "#d99f7f"; x.fillRect(-3, 17, 6, 4); x.restore();
        // Legs.
        x.fillStyle = "#202b38";
        x.save(); x.translate(-6, 8); x.rotate((pl.legLAngle || 0) - (pOnGround(pl) ? Math.sin(pl.gait) * 0.88 : Math.sin(pl.gait) * 0.26)); x.fillRect(-5, 0, 10, 18); x.fillStyle = "#e8edf5"; x.fillRect(-5, 12, 10, 5); x.fillStyle = "#f2f4f7"; x.fillRect(-7, 16, 14, 6); x.fillStyle = "#7ccfff"; x.fillRect(-5, 20, 4, 2); x.restore();
        x.fillStyle = "#202b38";
        x.save(); x.translate(6, 8); x.rotate((pl.legRAngle || 0) + (pOnGround(pl) ? Math.sin(pl.gait) * 0.88 : Math.sin(pl.gait) * 0.26)); x.fillRect(-5, 0, 10, 18); x.fillStyle = "#e8edf5"; x.fillRect(-5, 12, 10, 5); x.fillStyle = "#f2f4f7"; x.fillRect(-7, 16, 14, 6); x.fillStyle = "#7ccfff"; x.fillRect(1, 20, 4, 2); x.restore();
        // Torso.
        x.fillStyle = "#172536"; x.fillRect(-13, 8, 26, 7);
        x.fillStyle = shirt; x.fillRect(-15, -15, 30, 26);
        x.fillStyle = trim; x.fillRect(-15, -5, 30, 5);
        x.fillStyle = "#ffffffbb"; x.fillRect(-2, -14, 4, 24);
        x.fillStyle = "#f4f7fb"; x.fillRect(-4, -16, 8, 3);
        x.fillStyle = "#172536"; x.fillRect(-15, 7, 30, 5);
        x.fillStyle = trim; x.fillRect(-12, -13, 3, 7); x.fillRect(9, -13, 3, 7);
        x.fillStyle = "#f5d76e"; x.fillRect(5, -9, 4, 4);
        // Head is a separate pivoted piece with its own damped ragdoll motion.
        x.save();
        x.translate(0, -19);
        x.rotate(pl.headAngle || 0);
        x.fillStyle = "#e9b995"; x.fillRect(-8, -8, 16, 14);
        x.fillStyle = "#d49a78"; x.fillRect(-8, 1, 16, 4);
        x.fillStyle = "#30251f"; x.fillRect(-9, -11, 18, 6);
        x.fillStyle = "#30251f"; x.fillRect(-9, -8, 4, 4);
        x.fillStyle = "#202a36"; x.fillRect(-5, -2, 2, 2); x.fillRect(4, -2, 2, 2);
        x.fillStyle = "#ffffff"; x.fillRect(-5, -3, 1, 1); x.fillRect(4, -3, 1, 1);
        x.restore();
        x.restore();
      };
      pixelPlayer(p, teams[team][2], teams[team][3]);
      pixelPlayer(e, teams[opponent][2], teams[opponent][3]);

      // The orb casts a shadow on the floor while its actual Y position follows gravity.
      const orbR = 22 * (1 + Math.sin(now * 0.009) * 0.035);
      x.save(); x.globalAlpha = 0.26; x.fillStyle = "#00140b"; x.beginPath(); x.ellipse(b.x, FLOOR_Y + 5, 18, 6, 0, 0, Math.PI * 2); x.fill(); x.restore();
      // Fading particle echoes create a short blue motion-blur trail.
      x.save(); x.globalCompositeOperation = "lighter";
      for (let i = ballTrail.current.length - 1; i >= 1; i--) {
        const point = ballTrail.current[i];
        const fade = (1 - i / ballTrail.current.length) * 0.24;
        const radius = 3.5 + (1 - i / ballTrail.current.length) * 8;
        x.globalAlpha = fade;
        const blur = x.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 2.2);
        blur.addColorStop(0, "#8cddff"); blur.addColorStop(0.45, "#258cff"); blur.addColorStop(1, "#258cff00");
        x.fillStyle = blur; x.beginPath(); x.arc(point.x, point.y, radius * 2.2, 0, Math.PI * 2); x.fill();
      }
      x.restore();
      x.save(); x.translate(b.x, b.y); x.globalCompositeOperation = "lighter";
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
        x.beginPath(); x.arc(burstX, 335, 22 + progress * 155, 0, Math.PI * 2); x.stroke();
        x.globalAlpha = 1; x.textAlign = "center"; x.textBaseline = "middle";
        x.font = "900 62px Inter, sans-serif"; x.shadowColor = "#32aaff"; x.shadowBlur = 24;
        x.fillStyle = "#f4fbff"; x.fillText(goalFx.current.label, 400, 190 - progress * 12);
        x.font = "800 17px Inter, sans-serif"; x.shadowBlur = 10; x.fillStyle = "#8edfff";
        x.fillText("Z.E.R.O. BALL", 400, 238); x.restore();
      }

      if (aim.current.active) {
        const dx = aim.current.dx, dy = aim.current.dy;
        const d = Math.hypot(dx, dy) || 1;
        const nx = dx / d, ny = dy / d;
        const len = 38 + aim.current.power * 125;
        const tipX = p.x + nx * len, tipY = p.y - 24 + ny * len;
        const angle = Math.atan2(ny, nx);
        x.save(); x.strokeStyle = "#fff"; x.fillStyle = "#fff"; x.lineWidth = 4;
        x.beginPath(); x.moveTo(p.x, p.y - 24); x.lineTo(tipX, tipY); x.stroke();
        x.beginPath(); x.moveTo(tipX, tipY);
        x.lineTo(tipX - Math.cos(angle - 0.48) * 15, tipY - Math.sin(angle - 0.48) * 15);
        x.lineTo(tipX - Math.cos(angle + 0.48) * 15, tipY - Math.sin(angle + 0.48) * 15);
        x.closePath(); x.fill();
        x.fillStyle = "#071522"; x.fillRect(p.x - 20, p.y - 48, 40, 6);
        x.fillStyle = "#65d5ff"; x.fillRect(p.x - 20, p.y - 48, 40 * aim.current.power, 6);
        x.restore();
      }
      x.restore();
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
    <main className={screen === "match" ? "zero-match fixed inset-0 w-screen h-[100dvh] overflow-hidden bg-[#050e1a] text-sky-50 p-0 flex flex-col" : "min-h-screen w-full bg-[#050e1a] text-sky-50 p-3 sm:p-6 flex items-center justify-center"}>
      <div className={screen === "match" ? "zero-match-stage w-full h-full flex flex-col min-h-0 gap-0" : "w-full max-w-5xl rounded-3xl border border-sky-900/80 bg-[#081827] p-4 sm:p-6 shadow-2xl"}>
        {screen !== "match" && <header className="flex justify-center mb-5 shrink-0"><b className="tracking-[.2em]">Z.E.R.O. <span className="text-sky-400">●</span> BALL</b></header>}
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
          <div className="h-9 shrink-0 flex items-center justify-between gap-3 border-b border-sky-400/70 bg-[#061a2d] px-3 shadow-[0_2px_12px_rgba(35,150,255,.16)]">
            <div className="flex items-center gap-2 text-xs font-bold tabular-nums"><span className="text-sky-200">YOU</span><span className="text-lg leading-none">{score[0]}</span><span className="text-sky-400/70">—</span><span className="text-lg leading-none">{score[1]}</span><span className="text-sky-200">{teams[opponent][0]}</span></div>
            <div className="text-sm font-black tabular-nums text-sky-300">{minute}'</div>
            <button onClick={() => { setTournament(false); S("menu"); }} className="text-[11px] font-bold text-sky-100/70 px-2 py-1">QUIT</button>
          </div>
          <canvas ref={canvas} width={800} height={480} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="block w-full flex-1 min-h-0 h-full border-0 rounded-none touch-none select-none cursor-crosshair" />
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
