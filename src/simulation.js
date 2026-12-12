import { ground, inCanal, inRice, LIMIT, obstacles } from './map.js';

export const MAG = 24;
export const GOAL = 10;
export const RELOAD_TIME = 1.45;
const RADIUS = .32, ROUND_SPEED = 53, GRAVITY = 3.4;
const TAU = Math.PI * 2;
// Mirrored by alternate opponents, in fractions of the outer patrol radius.
const SWEEP = [[1, 1], [1, -1], [0, -1], [-1, 1], [-1, -1], [0, -1]];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const eye = a => a.y + (a.prone ? .35 : 1.56);
const chest = a => a.y + (a.prone ? .31 : 1.12);
const facing = (x, z) => Math.atan2(-x, -z);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const boxes = obstacles.map(({ x, y, z, w, h, d }) => ({
  left: x - w / 2, right: x + w / 2, near: z - d / 2, far: z + d / 2,
  bottom: y, top: y + h
}));

// Return the first intersection fraction on a finite segment, including rays
// parallel to a face. Horizontal movement uses unbounded vertical slabs.
function entry(x, y, z, dx, dy, dz, l, r, b, t, n, f) {
  let lo = 0, hi = 1;
  if (dx === 0) {
    if (x < l || x > r) return Infinity;
  } else {
    const a = (l - x) / dx, c = (r - x) / dx;
    lo = Math.max(lo, Math.min(a, c));
    hi = Math.min(hi, Math.max(a, c));
    if (lo > hi) return Infinity;
  }
  if (dz === 0) {
    if (z < n || z > f) return Infinity;
  } else {
    const a = (n - z) / dz, c = (f - z) / dz;
    lo = Math.max(lo, Math.min(a, c));
    hi = Math.min(hi, Math.max(a, c));
    if (lo > hi) return Infinity;
  }
  if (dy === 0) {
    if (y < b || y > t) return Infinity;
  } else {
    const a = (b - y) / dy, c = (t - y) / dy;
    lo = Math.max(lo, Math.min(a, c));
    hi = Math.min(hi, Math.max(a, c));
  }
  return lo <= hi ? lo : Infinity;
}

function firstBlock(x, y, z, dx, dy, dz) {
  let t = Infinity;
  for (const box of boxes) {
    if (Math.max(x, x + dx) < box.left || Math.min(x, x + dx) > box.right ||
        Math.max(z, z + dz) < box.near || Math.min(z, z + dz) > box.far) continue;
    t = Math.min(t, entry(x, y, z, dx, dy, dz, box.left, box.right,
      box.bottom, box.top, box.near, box.far));
  }
  return t;
}

function visible(a, b) {
  const y = eye(a), dx = b.x - a.x, dy = chest(b) - y, dz = b.z - a.z;
  if (firstBlock(a.x, y, a.z, dx, dy, dz) <= 1) return false;
  const steps = Math.ceil(Math.hypot(dx, dz) / .6);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (ground(a.x + dx * t, a.z + dz * t) >= y + dy * t) return false;
  }
  return true;
}

function canSpot(a, b, d = distance(a, b)) {
  if (!b.alive || b.protection) return false;
  if (b.disguised) {
    // A witness can still distinguish the player from a farmer. Other
    // opponents only get a chance to recognize them during shot exposure.
    if (!a.recognizesPlayer && !b.exposed) return false;
  } else if (b.hidden) return false;
  const range = b.exposed ? 40 : b.prone ? 16 : inRice(b.x, b.z) ? 27 : 34;
  if (d > range) return false;
  const angle = Math.abs(angleDiff(facing(b.x - a.x, b.z - a.z), a.yaw));
  if (angle > 1.7 && d > 4 && !(b.exposed && d < 23)) return false;
  return visible(a, b);
}

function free(x, z, pad = RADIUS) {
  if (Math.max(Math.abs(x), Math.abs(z)) + pad > LIMIT) return false;
  return !boxes.some(b => x > b.left - pad && x < b.right + pad &&
    z > b.near - pad && z < b.far + pad);
}

function openPoint(x, z) {
  x = clamp(x, -LIMIT + 1, LIMIT - 1);
  z = clamp(z, -LIMIT + 1, LIMIT - 1);
  if (free(x, z, .5)) return { x, z };
  for (let r = .65; r < LIMIT * 2; r += .65) {
    for (let i = 0; i < 16; i++) {
      const px = x + Math.cos(TAU * i / 16) * r, pz = z + Math.sin(TAU * i / 16) * r;
      if (free(px, pz, .5)) return { x: px, z: pz };
    }
  }
  throw new Error('No traversable area on the map');
}

function clearPath(a, b) {
  const left = Math.min(a.x, b.x) - RADIUS, right = Math.max(a.x, b.x) + RADIUS;
  const near = Math.min(a.z, b.z) - RADIUS, far = Math.max(a.z, b.z) + RADIUS;
  for (const o of boxes) {
    if (right < o.left || left > o.right || far < o.near || near > o.far) continue;
    if (entry(a.x, 0, a.z, b.x - a.x, 0, b.z - a.z,
      o.left - RADIUS, o.right + RADIUS, -1, 1, o.near - RADIUS, o.far + RADIUS) <= 1) return false;
  }
  return true;
}

// The static visibility graph is shared by all matches. Only route around a
// blocker if the bot cannot walk straight to its next destination.
let corners;
function buildRoutes() {
  corners = [];
  for (const o of boxes) {
    for (const x of [o.left - .66, o.right + .66]) {
      for (const z of [o.near - .66, o.far + .66]) {
        if (free(x, z, .45)) corners.push({ x, z });
      }
    }
  }
}

// Populate only the corners actually expanded by a search. Computing every
// pair before the first frame gets expensive as the village grows.
function neighbors(a) {
  if (a.edges) return a.edges;
  a.edges = [];
  for (let j = 0; j < corners.length; j++) {
    const b = corners[j];
    if (a !== b && clearPath(a, b)) a.edges.push([j, distance(a, b)]);
  }
  return a.edges;
}

function waypoint(start, goal) {
  if (clearPath(start, goal)) return goal;
  if (!corners) buildRoutes();
  const costs = corners.map(p => clearPath(start, p) ? distance(start, p) : Infinity);
  const estimate = corners.map(p => distance(p, goal));
  const done = new Uint8Array(corners.length), first = corners.slice();
  while (true) {
    let best = Infinity, next = -1;
    for (let i = 0; i < costs.length; i++) {
      if (!done[i] && costs[i] + estimate[i] < best) {
        best = costs[i] + estimate[i];
        next = i;
      }
    }
    if (next < 0) return goal;
    if (clearPath(corners[next], goal)) return first[next];
    done[next] = 1;
    for (const [j, cost] of neighbors(corners[next])) {
      if (costs[next] + cost >= costs[j]) continue;
      costs[j] = costs[next] + cost;
      first[j] = first[next];
    }
  }
}

function move(a, dx, dz, speed, dt) {
  const scale = dt * speed / Math.max(1, Math.hypot(dx, dz));
  const slow = inCanal(a.x, a.z) ? .71 : inRice(a.x, a.z) ? .87 : 1;
  const x = a.x + dx * scale * slow, z = a.z + dz * scale * slow;
  const prevX = a.x, prevZ = a.z;
  if (free(x, a.z)) a.x = x;
  if (free(a.x, z)) a.z = z;
  a.vx = (a.x - prevX) / dt;
  a.vz = (a.z - prevZ) / dt;
  a.speed = Math.hypot(a.vx, a.vz);
  a.y = ground(a.x, a.z);
  // Prone cover conceals a player from everyone. A disguise depends on
  // which opponents have kept the player in sight this tick.
  a.hidden = !a.exposed && a.prone && (inCanal(a.x, a.z) || inRice(a.x, a.z));
}

function reset(a, pos) {
  Object.assign(a, {
    ...pos, y: ground(pos.x, pos.z), speed: 0, vx: 0, vz: 0, alive: true, paint: 0,
    firing: 0, cooldown: 0, reload: 0, ammo: MAG, prone: false, disguised: false,
    hidden: false, exposed: 0, respawn: 0, protection: 0, target: null, lastSeen: null,
    recognizesPlayer: false,
    think: 0, react: 0, burst: 0, goal: null, next: null, route: 0, patrol: 0, hiding: 0
  });
}

function impact(ball, a, dx, dy, dz) {
  const x = ball.x - a.x, y = ball.y - a.y, z = ball.z - a.z;
  if (Math.abs(x) > 2 + Math.abs(dx) || Math.abs(z) > 2 + Math.abs(dz)) return Infinity;
  if (!a.prone) return entry(x, y, z, dx, dy, dz, -.38, .38, 0, 1.83, -.38, .38);
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  return entry(c*x - s*z, y, s*x + c*z, c*dx - s*dz, dy, s*dx + c*dz,
    -.36, .36, 0, .57, -.92, .92);
}

export class Simulation {
  constructor(mode = 'team', seed = 123) {
    this.mode = mode;
    this.time = 0;
    this.over = this.won = false;
    this.scores = [0, 0];
    this.seed = seed >>> 0;
    this.actors = [];
    this.balls = [];
    this.events = [];
    this.player = this.add(0, 2, 24);
    if (mode === 'team') {
      // One pair contests an outer lane while the opening clash stays close.
      const flank = (seed % 2 ? -1 : 1) * LIMIT * .64;
      for (const [x, z] of [[-3, 18], [6, 17], [flank, 18]]) this.add(0, x, z);
      for (const [x, z] of [[-12, -20], [-4, -17], [5, -19], [flank, -18]]) this.add(1, x, z);
    } else if (mode === 'practice') {
      for (const [x, z] of [[2, 13], [-6, 5], [10, 3], [-46, 19], [46, -9], [9, -46], [12, 46]]) this.add(1, x, z);
    } else if (mode === 'endless') {
      this.player.protection = 2.5;
      this.add(1, 1, -2);
      this.add(1, 14, -13);
    } else throw new Error('Unknown game mode');
    for (const [x, z] of [[-10, 13], [17, 2], [-15, -16], [10, -25], [-28, 45], [44, -32]]) this.add(2, x, z);
  }

  random() {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  add(team, x, z) {
    const home = openPoint(x, z);
    const a = {
      id: this.actors.length, team, home, yaw: team === 1 ? Math.PI : 0,
      pitch: 0, kills: 0, deaths: 0
    };
    reset(a, home);
    this.actors.push(a);
    return a;
  }

  event(type, source, pos, target = null, text) {
    this.events.push({
      type, x: pos.x, y: pos.y, z: pos.z, team: source.team, source: source.id,
      target: target?.id, text
    });
  }

  // Only the first substep consumes button presses. Holding fire and movement
  // continues across substeps even on devices with slower render rates.
  step(dt, input = {}) {
    this.events = [];
    if (this.over || !(dt > 0) || !Number.isFinite(dt)) return this.events;
    const ticks = Math.ceil(dt * 60);
    for (let i = 0; i < ticks && !this.over; i++) {
      this.tick(dt / ticks, input, i === 0);
    }
    return this.events;
  }

  tick(dt, input, pressed) {
    this.time += dt;
    for (const a of this.actors) {
      if (!a.alive) {
        a.respawn = Math.max(0, a.respawn - dt);
        if (!a.respawn) this.revive(a);
        continue;
      }
      a.cooldown = Math.max(0, a.cooldown - dt);
      a.firing = Math.max(0, a.firing - dt);
      a.exposed = Math.max(0, a.exposed - dt);
      a.protection = Math.max(0, a.protection - dt);
      if (a.reload > 0) {
        a.reload = Math.max(0, a.reload - dt);
        if (a.reload === 0) a.ammo = MAG;
      }
      if (a === this.player) this.control(a, dt, input, pressed);
      else if (a.team === 2 || this.mode === 'practice') this.wander(a, dt);
      else this.bot(a, dt);
    }
    this.advanceBalls(dt);
    // Report successful concealment only after every observer has acted.
    const p = this.player;
    if (p.disguised) p.hidden = !p.exposed && !this.actors.some(a => a.alive && a.recognizesPlayer);
  }

  control(a, dt, input, pressed) {
    a.yaw = input.yaw ?? a.yaw;
    a.pitch = input.pitch ?? a.pitch;
    if (pressed && input.prone) {
      a.prone = !a.prone;
      a.disguised = false;
    }
    if (pressed && input.disguise) {
      a.disguised = !a.disguised;
      a.prone = false;
    }
    if (pressed && input.reload && !a.reload && a.ammo < MAG) a.reload = RELOAD_TIME;
    const f = input.forward || 0, r = input.right || 0;
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw);
    move(a, r*c - f*s, -f*c - r*s, a.prone ? 1.23 : a.disguised ? 1.48 : 4.85, dt);
    if (input.fire && !a.reload && !a.cooldown) this.shoot(a);
  }

  wander(a, dt) {
    a.think -= dt;
    const farmer = a.team === 2;
    if (a.think <= 0) {
      a.think = farmer ? 4 + this.random() * 5 : 3 + this.random() * 2;
      // Alternate short walks and tending crops. Practice opponents keep
      // moving, except for an initial pause on the closest one.
      const pause = farmer ? this.random() < .36 : a.id === 1 && this.time < .1;
      const goal = openPoint(a.home.x + (this.random() - .5) * (farmer ? 6 : 10),
        a.home.z + (this.random() - .5) * (farmer ? 5 : 2));
      a.next = pause ? null : waypoint(a, goal);
    }
    const d = a.next && distance(a, a.next);
    if (!(d > .18)) return move(a, 0, 0, 0, dt);
    const x = (a.next.x - a.x) / d, z = (a.next.z - a.z) / d;
    a.yaw += clamp(angleDiff(facing(x, z), a.yaw), -3 * dt, 3 * dt);
    move(a, x, z, farmer ? .63 : 1.28, dt);
  }

  scan(a) {
    // Seeing the player and choosing a target are separate decisions. A
    // witness may briefly prioritize a closer teammate without losing sight.
    a.recognizesPlayer = a.team === 1 && canSpot(a, this.player);
    let target = null, best = Infinity;
    for (const b of this.actors) {
      if (b.team === 2 || b.team === a.team) continue;
      const d = distance(a, b);
      const priority = d * (a.target === b ? .65 : 1);
      if (priority >= best) continue;
      if (b === this.player ? !a.recognizesPlayer : !canSpot(a, b, d)) continue;
      best = priority;
      target = b;
    }
    if (a.target !== target) {
      a.target = target;
      a.react = .47 + this.random() * .58;
      a.burst = 0;
      a.route = 0;
    }
    // A lost target leaves just a location. No following hidden actors.
    if (target) {
      a.lastSeen = { x: target.x, z: target.z, expires: this.time + 4 };
    } else if (a.lastSeen && (a.lastSeen.expires < this.time || distance(a, a.lastSeen) < 1.2)) {
      a.lastSeen = null;
      a.route = 0;
    }
  }

  plan(a) {
    const b = a.target;
    if (b) {
      const d = Math.max(.1, distance(a, b)), dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
      const forward = d > 17 ? 6 : d < 7 ? -3.5 : 0;
      const strafe = (this.random() > .5 ? 1 : -1) * (2 + this.random() * 4);
      a.next = waypoint(a, openPoint(a.x + dx * forward + dz * strafe,
        a.z + dz * forward - dx * strafe));
      a.route = 1.2 + this.random() * 1.35;
      a.goal = null;
    } else {
      if (!a.goal || distance(a, a.goal) < 1.3 || this.time > a.goal.expires) {
        if (this.mode === 'endless' && a.patrol > 0) {
          // Sweep the outer fields and the ring road, then cross the village.
          // Patrols are independent of the player's current or hidden position.
          const [x, z] = SWEEP[(a.patrol - 1) % SWEEP.length];
          const span = LIMIT * .75, side = a.id % 2 ? -1 : 1;
          a.goal = openPoint(side * (x * span + this.random() * 8 - 4), -side * z * span);
        } else {
          const lane = (this.time < 10 ? a.home.x : a.x * .4) + (this.random() - .5) * 11;
          const opposite = (a.team === 1 ? 1 : -1) * (this.mode === 'endless' ? 22 : 13);
          const z = Math.abs(a.z - opposite) < 8 ? -opposite : opposite;
          a.goal = openPoint(lane, z);
        }
        a.patrol++;
        a.goal.expires = this.time + Math.max(20, distance(a, a.goal) / 2);
      }
      a.next = waypoint(a, a.lastSeen || a.goal);
      a.route = 2.4;
    }
  }

  bot(a, dt) {
    a.think -= dt;
    a.hiding = Math.max(0, a.hiding - dt);
    a.prone = a.hiding > 0;
    // Don't miss a break in line of sight between regular target scans.
    if (a.think <= 0 || (a.target && (!a.target.alive || a.target.hidden)) ||
        (a.recognizesPlayer && !canSpot(a, this.player))) {
      this.scan(a);
      a.think = .12 + this.random() * .14;
    }
    a.react -= dt;
    a.route -= dt;
    const b = a.target;
    if (a.route <= 0 || (!b && a.next && distance(a, a.next) < .28)) this.plan(a);
    const d = Math.max(.01, distance(a, a.next));
    let dx = (a.next.x - a.x) / d, dz = (a.next.z - a.z) / d;
    // Give nearby walkers room to pass, avoiding clumps behind cover.
    for (const other of this.actors) {
      if (other === a || !other.alive) continue;
      const gap = distance(a, other);
      if (gap >= 1.35 || gap <= .001) continue;
      dx += (a.x - other.x) * (1.35 - gap) / gap;
      dz += (a.z - other.z) * (1.35 - gap) / gap;
    }
    const speed = a.prone ? .85 : b ? 1.55 : 2.92;
    // A waypoint can sit just beyond a tight corner. Stopping short of it
    // keeps selecting the same obstructed turn until the patrol goal expires.
    move(a, dx, dz, Math.min(speed, d / dt), dt);
    const yaw = b ? facing(b.x - a.x, b.z - a.z) : facing(dx, dz);
    a.yaw += clamp(angleDiff(yaw, a.yaw), -4.3 * dt, 4.3 * dt);
    a.pitch = b ? Math.atan2(chest(b) - eye(a), distance(a, b)) : 0;
    if (!b || a.prone || a.reload || a.cooldown || a.react > 0 ||
        Math.abs(angleDiff(yaw, a.yaw)) > .1 || !visible(a, b)) return;
    if (!a.burst) a.burst = 2 + Math.floor(this.random() * 3);
    this.shoot(a, b);
    if (--a.burst === 0) a.cooldown = .73 + this.random() * .88;
  }

  // Forgiving near-misses help with touch controls. The camera never moves,
  // and aim assistance only considers exposed opponents near the reticle.
  assist(a) {
    let best = .045, target = null;
    for (const b of this.actors) {
      if (!b.alive || b.team !== 1 || b.hidden || b.protection) continue;
      const d = distance(a, b);
      if (d > 43) continue;
      const yaw = angleDiff(facing(b.x - a.x, b.z - a.z), a.yaw);
      const pitch = Math.atan2(chest(b) - eye(a), d) - a.pitch;
      const error = Math.hypot(yaw, pitch * .71);
      if (error < best && visible(a, b)) {
        target = b;
        best = error;
      }
    }
    return target;
  }

  shoot(a, botTarget) {
    const target = botTarget || this.assist(a);
    let yaw = a.yaw, pitch = a.pitch;
    if (target) {
      const t = distance(a, target) / ROUND_SPEED;
      const lead = t * (botTarget ? .48 : .82);
      const x = target.x - a.x + target.vx * lead;
      const z = target.z - a.z + target.vz * lead;
      yaw = facing(x, z);
      pitch = Math.atan2(chest(target) - eye(a) + GRAVITY * t * t / 2, Math.hypot(x, z));
      if (botTarget) {
        const spread = (this.mode === 'endless' ? .092 : .065) + .18 / Math.max(2, distance(a, target));
        yaw += (this.random() * 2 - 1) * spread;
        pitch += (this.random() * 2 - 1) * spread * .67;
      }
    }
    a.ammo--;
    if (!a.ammo) a.reload = RELOAD_TIME;
    a.firing = .13;
    a.cooldown = botTarget ? .25 : .155;
    a.exposed = 1.3;
    a.hidden = a.disguised = false;
    a.protection = 0;
    const v = Math.cos(pitch) * ROUND_SPEED;
    const ball = {
      team: a.team, source: a.id, x: a.x, y: eye(a), z: a.z,
      vx: -Math.sin(yaw) * v, vy: Math.sin(pitch) * ROUND_SPEED, vz: -Math.cos(yaw) * v,
      life: 2
    };
    this.balls.push(ball);
    this.event('shot', a, ball);
  }

  advanceBalls(dt) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i], source = this.actors[ball.source];
      const dx = ball.vx * dt, dy = ball.vy * dt, dz = ball.vz * dt;
      ball.vy -= GRAVITY * dt;
      ball.life -= dt;
      let t = firstBlock(ball.x, ball.y, ball.z, dx, dy, dz), target;
      for (const f of [.5, 1]) {
        if (f > t) break;
        if (ball.y + dy*f > ground(ball.x + dx*f, ball.z + dz*f)) continue;
        let lo = f - .5, hi = f;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) / 2;
          if (ball.y + dy*mid > ground(ball.x + dx*mid, ball.z + dz*mid)) lo = mid;
          else hi = mid;
        }
        t = lo;
        break;
      }
      for (const a of this.actors) {
        if (a.team === ball.team || a.team === 2 || !a.alive || a.protection) continue;
        const contact = impact(ball, a, dx, dy, dz);
        if (contact < t) {
          t = contact;
          target = a;
        }
      }
      ball.x += dx * Math.min(t, 1);
      ball.y += dy * Math.min(t, 1);
      ball.z += dz * Math.min(t, 1);
      if (t <= 1) {
        this.balls.splice(i, 1);
        if (target) this.hit(source, target, ball);
        else this.event('splat', source, ball);
        if (this.over) return;
      } else if (ball.life <= 0 || Math.max(Math.abs(ball.x), Math.abs(ball.z)) > LIMIT + 8) {
        this.balls.splice(i, 1);
      }
    }
  }

  hit(source, target, point) {
    target.paint += 20;
    this.event('hit', source, point, target);
    if (target.paint < 100) {
      if (target !== this.player && this.mode !== 'practice' && !target.hiding &&
          (inRice(target.x, target.z) || inCanal(target.x, target.z)) && this.random() < .18) {
        target.hiding = 1.6 + this.random();
      }
      return;
    }
    source.kills++;
    target.deaths++;
    target.alive = target.hidden = target.disguised = false;
    target.speed = target.firing = target.reload = 0;
    target.respawn = this.mode === 'practice' ? 2 : 3;
    this.scores[source.team]++;
    this.event('out', source, point, target);
    if (this.mode === 'team' && this.scores[source.team] >= GOAL) {
      this.over = true;
      this.won = source.team === 0;
    } else if (this.mode === 'endless') {
      if (target === this.player) {
        this.over = true;
        target.respawn = 0;
        return;
      }
      if (this.player.paint > 0) {
        this.player.paint -= 20;
        this.event('message', this.player, this.player, null, '撃破ボーナス　ペイント −20%');
      }
      const count = this.player.kills;
      if (count % 3 === 0 && count <= 12) {
        const p = this.spawnPoint(1);
        const extra = this.add(1, p.x, p.z);
        extra.protection = 1;
        this.event('spawn', extra, extra);
        this.event('message', extra, extra, null, '増援が到着　敵 ' + (2 + count / 3) + ' 人');
      }
    }
  }

  spawnPoint(team) {
    let best, maxGap = -1;
    for (let i = 0; i < 12; i++) {
      // Use the width of the village, keeping most spawns near the action.
      const span = LIMIT * .8;
      const x = (this.random() * 2 - 1) * span;
      const z = (team === 1 ? -1 : 1) * (17 + this.random() ** 2 * (span - 17));
      const pos = openPoint(x, z);
      if (inCanal(pos.x, pos.z)) continue;
      let gap = Infinity;
      for (const b of this.actors) {
        if (b.alive && b.team !== 2) gap = Math.min(gap, distance(pos, b) * (b.team === team ? 4 : 1));
      }
      if (gap > maxGap) {
        best = pos;
        maxGap = gap;
      }
      if (gap > 17) break;
    }
    return best || openPoint(2, team === 1 ? -24 : 24);
  }

  revive(a) {
    reset(a, this.mode === 'practice' ? a.home : this.spawnPoint(a.team));
    // Preserve the player's view direction to avoid a sudden camera turn.
    if (a !== this.player) a.yaw = a.team === 1 ? Math.PI : 0;
    a.protection = this.mode === 'practice' ? 0 : 1.5;
    this.event('spawn', a, a);
  }
}
