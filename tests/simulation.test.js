import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, MAG, GOAL, RELOAD_TIME } from '../src/simulation.js';
import { canalX, ground, LIMIT, bales, houses } from '../src/map.js';

function at(a, x, z) {
  Object.assign(a, { x, y: ground(x, z), z });
}

test('practice has moving targets, working ball travel, paint and respawn', () => {
  const s = new Simulation('practice');
  const victim = s.actors[1], other = s.actors[2];
  const start = other.x;
  const shots = s.step(.08, { fire: true });
  assert.equal(shots[0].type, 'shot');
  assert.equal(s.balls.length, 1);
  assert.equal(victim.paint, 0);
  const events = s.step(.85, { fire: true });
  assert.equal(events.filter(e => e.type === 'hit').length, 5);
  const out = events.find(e => e.type === 'out');
  assert.equal(out.source, 0);
  assert.equal(out.target, victim.id);
  assert.equal(victim.paint, 100);
  assert.equal(victim.alive, false);
  assert.equal(s.player.kills, 1);
  assert.notEqual(start, other.x);
  assert.ok(s.step(2.1).some(e => e.type === 'spawn' && e.source === victim.id));
  assert.equal(victim.paint, 0);
  assert.equal(victim.alive, true);
  assert.equal(s.over, false);
  assert.equal(s.player.paint, 0);
});

test('shots consume paintballs and manual and automatic reloads gate fire', () => {
  const s = new Simulation('practice');
  s.step(.05, { fire: true });
  assert.equal(s.player.ammo, MAG - 1);
  s.step(.05, { reload: true });
  assert.ok(s.player.reload > 0);
  assert.equal(s.step(.9, { fire: true }).filter(e => e.type === 'shot').length, 0);
  s.step(RELOAD_TIME);
  assert.equal(s.player.ammo, MAG);
  s.player.ammo = 1;
  s.step(.1, { fire: true });
  assert.equal(s.player.ammo, 0);
  assert.ok(s.player.reload > 0);
  s.step(RELOAD_TIME);
  assert.equal(s.player.ammo, MAG);
});

test('prone in an earthen canal or rice hides, firing reveals, disguising fools bots', () => {
  const s = new Simulation('endless');
  const a = s.player;
  at(a, canalX(10), 10);
  s.step(.1, { prone: true });
  assert.equal(a.hidden, true);
  assert.equal(a.prone, true);
  s.step(.1, { fire: true });
  assert.equal(a.hidden, false);
  assert.equal(a.prone, true);
  s.step(1.4);
  assert.equal(a.hidden, true);
  at(a, 8, 12);
  s.step(.1);
  assert.equal(a.hidden, true);
  at(a, 2, 24);
  s.step(.1);
  assert.equal(a.hidden, false);
  s.step(.1, { disguise: true });
  assert.equal(a.disguised, true);
  assert.equal(a.prone, false);
  assert.equal(a.hidden, true);
  // Disguise stops acquisition, but cannot erase paintballs already in flight.
  s.step(2);
  const before = a.paint;
  const events = s.step(15);
  assert.ok(!events.some(e => e.type === 'shot'));
  assert.equal(a.paint, before);
  s.step(.1, { fire: true });
  assert.equal(a.disguised, false);
  assert.equal(a.hidden, false);
});

test('endless hiding earns no points and toggling disguise cannot cancel shot exposure', () => {
  const s = new Simulation('endless', 13);
  const idle = s.step(40, { disguise: true });
  assert.equal(idle.length, 0);
  assert.equal(s.player.kills, 0);
  assert.deepEqual(s.scores, [0, 0]);
  // Keep both opponents beyond visual range to isolate the exposure timer.
  at(s.actors[1], -30, -31);
  at(s.actors[2], 28, -29);
  s.step(.1, { fire: true, pitch: -1 });
  s.step(.1, { disguise: true });
  assert.ok(s.player.disguised);
  assert.ok(!s.player.hidden);
  s.step(1.3);
  assert.ok(s.player.hidden);
});

const frame = 1 / 60;

function encounter(mode = 'endless') {
  const s = new Simulation(mode);
  const [witness, other] = s.actors.filter(a => a.team === 1);
  const player = s.player;
  player.protection = 0;
  // Leave an unobstructed stretch of road between the player and the witness.
  // Other actors start outside sight range unless a test places them nearby.
  for (const a of s.actors) {
    if (a !== player && a.team !== 2) at(a, 20 + a.id, -31);
  }
  at(witness, 2, 14);
  witness.yaw = Math.PI;
  return { s, player, witness, other };
}

test('only the opponent who spotted the player keeps attacking through disguise', () => {
  const { s, player, witness, other } = encounter();
  at(other, 1, 13);
  other.yaw = 0;
  s.scan(witness);
  s.scan(other);
  assert.equal(witness.target, player);
  assert.equal(other.target, null);
  s.step(frame, { disguise: true });
  assert.ok(player.disguised);
  assert.equal(player.hidden, false);
  other.yaw = Math.PI;
  s.scan(witness);
  s.scan(other);
  assert.equal(witness.target, player);
  assert.equal(other.target, null);
  const shots = s.step(1.4).filter(e => e.type === 'shot');
  assert.ok(shots.some(e => e.source === witness.id));
  assert.ok(!shots.some(e => e.source === other.id));
  assert.equal(player.hidden, false);
});

test('an opponent who sees the exposed player remembers them after the shot timer expires', () => {
  const { s, player, witness } = encounter();
  s.step(frame, { disguise: true });
  assert.ok(player.hidden);
  assert.equal(witness.target, null);
  // Fire into the ground and immediately resume the disguise before the next scan.
  s.step(frame, { fire: true, pitch: -1 });
  s.step(frame, { disguise: true });
  s.scan(witness);
  assert.equal(witness.target, player);
  assert.ok(player.disguised);
  s.step(1.5);
  assert.equal(player.exposed, 0);
  s.scan(witness);
  assert.equal(witness.target, player);
  assert.equal(player.hidden, false);
});

test('a single frame behind a farmhouse breaks recognition until disguise is removed', () => {
  const { s, player, witness } = encounter();
  const { x, z, d } = houses[0];
  const near = z - d/2 - 1;
  at(witness, x, near - 2);
  at(player, x, near);
  s.scan(witness);
  assert.equal(witness.target, player);
  s.step(frame, { disguise: true });
  assert.equal(witness.target, player);
  at(player, x, z + d/2 + 1);
  s.step(frame);
  assert.equal(witness.target, null);
  assert.ok(player.hidden);
  at(player, x, near);
  s.scan(witness);
  assert.equal(witness.target, null);
  s.step(frame, { disguise: true });
  s.scan(witness);
  assert.equal(witness.target, player);
});

test('each witness loses recognition independently, including when the player goes prone in rice', () => {
  const { s, player, witness, other } = encounter();
  at(player, 9, 12);
  at(witness, 9, 4);
  at(other, 8, 4);
  s.scan(witness);
  s.scan(other);
  assert.equal(witness.target, player);
  assert.equal(other.target, player);
  s.step(frame, { disguise: true });
  witness.yaw = 0;
  s.scan(witness);
  s.step(frame);
  assert.equal(witness.target, null);
  assert.equal(other.target, player);
  assert.equal(player.hidden, false);
  witness.yaw = Math.PI;
  s.scan(witness);
  assert.equal(witness.target, null);
  s.step(frame, { prone: true });
  assert.ok(player.prone && player.hidden);
  assert.equal(other.target, null);
  s.step(frame, { disguise: true });
  s.scan(other);
  assert.ok(player.disguised && player.hidden);
  assert.equal(other.target, null);
});

test('recognition survives switching targets but not losing sight while targeting a teammate', () => {
  const { s, player, witness } = encounter('team');
  const ally = s.actors.find(a => a.team === player.team && a !== player);
  // The player is in plain view when a closer teammate draws attention.
  at(ally, 1, 17);
  s.scan(witness);
  assert.equal(witness.target, ally);
  s.step(frame, { disguise: true });
  assert.equal(player.hidden, false);
  at(ally, 21, -31);
  s.scan(witness);
  assert.equal(witness.target, player);
  at(ally, 1, 17);
  s.scan(witness);
  assert.equal(witness.target, ally);
  at(player, 2, 4);
  s.scan(witness);
  assert.equal(witness.target, ally);
  at(player, 2, 24);
  at(ally, 21, -31);
  s.scan(witness);
  assert.equal(witness.target, null);
});

test('bales block travel, sight and paintballs, and movement stays in bounds', () => {
  const s = new Simulation('endless');
  const a = s.player, b = s.actors[1];
  const bale = bales.find(o => o.h > 1.6);
  at(a, bale.x, bale.z + 3);
  at(b, bale.x, bale.z - 3);
  a.protection = 0;
  s.scan(b);
  assert.equal(b.target, null);
  const events = s.step(.1, { fire: true, pitch: -.25 });
  assert.ok(events.some(e => e.type === 'splat' && e.source === 0));
  assert.equal(b.paint, 0);
  s.step(1, { forward: 1 });
  assert.ok(a.z > bale.z + bale.d / 2);
  at(a, LIMIT - .5, 20);
  s.step(.5, { right: 1 });
  assert.ok(a.x < LIMIT);
});

test('patrol completes a tight turn instead of stopping just short of the waypoint', () => {
  const s = new Simulation('endless', 35), bot = s.actors[2];
  // Southeast corner of the tree on the northern cross-path.
  at(bot, -4.4894, -15.05855);
  bot.goal = { x: -23.83, z: 22, expires: 100 };
  s.step(2, { disguise: true });
  assert.ok(bot.z > -12, 'bot should continue around the tree');
});

test('players can cross the old boundary and reach the new edge on all four sides', () => {
  assert.equal(LIMIT,60);
  for (const [x,z,input,axis,sign] of [
    [32,8,{right:1},'x',1],[-30,8,{right:-1},'x',-1],
    [7,30,{forward:-1},'z',1],[1,-30,{forward:1},'z',-1]
  ]) {
    const s = new Simulation('practice');
    at(s.player,x,z);
    s.step(9,input);
    const end = sign*s.player[axis];
    assert.ok(end > LIMIT-.5 && end < LIMIT, axis+' stopped at '+s.player[axis]);
    assert.equal(s.player.y,ground(s.player.x,s.player.z));
  }
});

test('the extended waterway and outer paddies conceal a prone player', () => {
  for (const z of [-52,52]) {
    for (const x of [canalX(z),-25,47]) {
      const s = new Simulation('practice');
      at(s.player,x,z);
      s.step(frame,{prone:true});
      assert.ok(s.player.hidden);
      assert.ok(s.player.y<0);
    }
  }
});

test('practice targets cover each outer sector and teams contest a flank as well as the center', () => {
  const practice = new Simulation('practice');
  const targets = practice.actors.filter(a => a.team === 1);
  for (const axis of ['x', 'z']) {
    for (const sign of [-1, 1]) assert.ok(targets.some(a => sign * a[axis] > 36));
  }
  const team = new Simulation('team');
  for (const side of [0, 1]) {
    const bots = team.actors.filter(a => a.team === side && a !== team.player);
    assert.ok(bots.some(a => Math.abs(a.x) > 36));
    assert.ok(bots.some(a => Math.abs(a.x) < 10));
    const spawns = Array.from({length: 60}, () => team.spawnPoint(side));
    assert.ok(spawns.some(p => Math.abs(p.x) > 36));
    assert.ok(spawns.some(p => Math.abs(p.z) > 36));
    assert.ok(spawns.every(p => Math.max(Math.abs(p.x), Math.abs(p.z)) < LIMIT));
  }
});

test('endless opponents visit all four outer sectors while a disguised player remains unseen', () => {
  const s = new Simulation('endless', 13);
  const reached = new Set();
  for (let i = 0; i < 90; i++) {
    const events = s.step(1, { disguise: i === 0 });
    assert.ok(!events.some(e => e.type === 'shot'));
    for (const bot of s.actors.filter(a => a.team === 1)) {
      assert.equal(bot.target, null);
      for (const axis of ['x', 'z']) {
        if (Math.abs(bot[axis]) > 36) reached.add(axis + Math.sign(bot[axis]));
      }
    }
  }
  assert.equal(reached.size, 4);
});

test('team play is repeatable and first to goal ends the match', () => {
  const s = new Simulation('team', 12), copy = new Simulation('team', 12);
  for (const team of [0, 1]) assert.equal(s.actors.filter(a => a.team === team).length, 4);
  assert.ok(s.actors.some(a => a.team === 2));
  const events = s.step(120);
  assert.deepEqual(events, copy.step(120));
  assert.ok(events.some(e => e.type === 'spawn'));
  assert.ok(events.some(e => e.type === 'hit'));
  assert.ok(s.over);
  assert.equal(Math.max(...s.scores), GOAL);
  assert.equal(s.won, s.scores[0] === GOAL);
  assert.ok(s.actors.filter(a => a.team === 2).every(a => a.paint === 0));
  const t = s.time;
  assert.deepEqual(s.step(.1, { fire: true }), []);
  assert.equal(s.time, t);
});

test('endless cleans paint on elimination, adds opponents and ends on the first loss', () => {
  const s = new Simulation('endless');
  const a = s.player, b = s.actors[1];
  a.paint = 60;
  for (let k = 1; k <= 15; k++) {
    for (let i = 0; i < 5; i++) s.hit(a, b, b);
    assert.equal(a.kills, k);
    assert.equal(a.paint, Math.max(0, 60 - k * 20));
    assert.equal(s.actors.filter(t => t.team === 1).length, Math.min(6, 2 + Math.floor(k / 3)));
    s.revive(b);
  }
  s.step(90);
  assert.ok(s.over);
  assert.equal(a.deaths, 1);
  assert.equal(a.paint, 100);
  assert.equal(a.respawn, 0);
  assert.equal(s.won, false);
});
