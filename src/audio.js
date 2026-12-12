import { canalX, inRice } from './map.js';

const random = (a, b) => a + Math.random() * (b - a);

// Synthesized in the browser. The context is only opened on a user gesture.
export class Soundscape {
  constructor() {
    this.enabled = false;
    this.playing = false;
    this.context = null;
    this.ambience = null;
  }

  enable(on) {
    this.enabled = !!on;
    if (!on && !this.context) return;
    try {
      if (!this.context || this.context.state === 'closed') {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        const ctx = new Audio();
        this.context = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = 0;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.knee.value = 7;
        limiter.ratio.value = 5;
        limiter.attack.value = .004;
        limiter.release.value = .16;
        this.master.connect(limiter);
        limiter.connect(ctx.destination);
        this.noise = ctx.createBuffer(2, 96000, 24000);
        for (let c = 0; c < 2; c++) {
          const data = this.noise.getChannelData(c);
          for (let i = 0; i < data.length; i++) data[i] = random(-1, 1);
        }
      }
      if (on && this.context.state !== 'running') this.context.resume()?.catch(() => {});
      this.master.gain.setTargetAtTime(on ? .63 : 0, this.context.currentTime, .006);
      this.syncAmbience();
    } catch {
      // Games in restricted webviews can still play without sound.
      this.context?.close?.()?.catch(() => {});
      this.context = this.ambience = null;
    }
  }

  active(on) {
    this.playing = !!on;
    this.syncAmbience();
  }

  position(output, pan) {
    if (!this.context.createStereoPanner) return output;
    const panner = this.context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(output);
    return panner;
  }

  // Continuously filtering the raw noise keeps its loop point inaudible.
  bed(output, frequency, width, speed) {
    const ctx = this.context;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = speed;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = width;
    const level = ctx.createGain();
    level.gain.value = 0;
    source.connect(filter);
    filter.connect(level);
    level.connect(output);
    source.start(0, random(0,3.95));
    return { source, level:level.gain };
  }

  syncAmbience() {
    const ctx = this.context;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.enabled && this.playing) {
      if (this.ambience) return;
      const mix = ctx.createGain();
      mix.connect(this.master);
      const pan = this.position(mix,0);
      const breeze = this.bed(mix, 287, .62, .79);
      const water = this.bed(pan, 1270, 1.3, 1.14);
      const insects = this.bed(this.position(mix,.36), 3050, 19, .94);
      const tremolo = ctx.createOscillator();
      const depth = ctx.createGain();
      tremolo.frequency.value = 43;
      depth.gain.value = .004;
      tremolo.connect(depth);
      depth.connect(insects.level);
      tremolo.start();
      this.ambience = { mix, pan, breeze, water, insects, tremolo };
      this.lastUpdate = -Infinity;
      this.nextBird = t + random(2.4, 5);
      this.nextDrop = t + .42;
    } else if (this.ambience) {
      const { mix, breeze, water, insects, tremolo } = this.ambience;
      mix.gain.setTargetAtTime(0,t,.037);
      for (const source of [breeze.source, water.source, insects.source, tremolo]) source.stop(t+.2);
      this.ambience = null;
    }
  }

  update(player, time) {
    const ambient = this.ambience;
    if (!ambient || !player) return;
    const t = this.context.currentTime;
    if (t - this.lastUpdate < .08) return;
    this.lastUpdate = t;
    const distance = canalX(player.z) - player.x;
    const near = 1 / (1 + .115 * distance * distance);
    const rustle = inRice(player.x, player.z) ? Math.min(1, player.speed / 4) : 0;
    ambient.breeze.level.setTargetAtTime(.036 + .012*Math.sin(time*.58) + rustle*.039,t,.34);
    ambient.water.level.setTargetAtTime(.043*near,t,.25);
    const pan = .82 * Math.cos(player.yaw) * Math.tanh(distance * .52);
    ambient.pan.pan?.setTargetAtTime(pan,t,.15);
    const swell = .5 + .5*Math.sin(time*1.6 + Math.sin(.67*time));
    ambient.insects.level.setTargetAtTime(.006 + .018*swell*swell,t,.13);
    if (t > this.nextBird) {
      this.play('bird',random(.35,.71),random(-.89,.89));
      this.nextBird = t + random(6.7,15.4);
    }
    if (near > .23 && t > this.nextDrop) {
      this.play('drop', near*random(.16,.39), pan + random(-.23,.23));
      this.nextDrop = t + random(.23,1.6);
    }
  }

  play(name, volume = 1, pan = 0) {
    const ctx = this.context;
    if (!ctx || !this.enabled || volume <= .001 || ctx.state === 'closed') return;
    const pauseWithGame = name === 'bird' || name === 'drop' || name === 'reload';
    const out = this.position(pauseWithGame && this.ambience ? this.ambience.mix : this.master,pan);
    const now = ctx.currentTime + .003;
    const variation = random(.94, 1.06);
    const voice = (source, node, delay, length, power, attack = .002) => {
      const start = now + delay;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0,start);
      env.gain.linearRampToValueAtTime(power * volume, start + attack);
      env.gain.exponentialRampToValueAtTime(.00002,start + length);
      node.connect(env);
      env.connect(out);
      if (source.buffer) source.start(start, random(0,3));
      else source.start(start);
      source.stop(start + length + .005);
    };
    const tone = (delay,from,to,length,power,attack) => {
      const source = ctx.createOscillator();
      source.frequency.setValueAtTime(from,now + delay);
      source.frequency.exponentialRampToValueAtTime(to,now + delay + length*.68);
      voice(source,source,delay,length,power,attack);
    };
    const air = (delay,frequency,length,power,attack) => {
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = .75;
      filter.frequency.value = frequency * variation;
      source.connect(filter);
      voice(source,filter,delay,length,power,attack);
    };
    const chime = (delay,note,power = .16) => {
      tone(delay,note,note,.45,power,.006);
      tone(delay,note*2.01,note*2,.17,power*.29,.004);
    };
    switch (name) {
      case 'select':
        tone(0,810,650,.12,.11);
        air(0,1800,.05,.09);
        break;
      case 'shot':
        tone(0,372*variation,77,.112,.38);
        air(.002,1530,.093,.43);
        air(.038,580,.155,.18);
        break;
      case 'hit':
        air(0,820,.18,.31);
        tone(.006,410,1330*variation,.109,.18);
        tone(.041,740,1500,.118,.09);
        break;
      case 'hurt':
        air(0,500,.31,.58);
        tone(0,180,65,.28,.42);
        tone(.041,266,101,.19,.16);
        break;
      case 'out':
        chime(0,659);
        chime(.083,988);
        break;
      case 'win':
        [294,440,494,587,740,880].forEach((note,i) => chime(i*.116,note,.21));
        chime(.58,440);
        break;
      case 'loss':
        [370,294,220].forEach((note,i) => chime(i*.18,note,.19));
        break;
      case 'reload':
        for (const delay of [0,.19,.68,.78,1.22]) {
          air(delay,random(960,1900),.12,.19);
          tone(delay,random(350,520),160,.063,.089);
        }
        break;
      case 'hide':
        air(0,770,.32,.25,.063);
        tone(.04,452,301,.11,.11);
        break;
      case 'bird':
        tone(0,1620*variation,1980*variation,.49,.032,.21);
        tone(.52,1850*variation,1460*variation,.145,.03,.032);
        tone(.66,2210*variation,1680*variation,.235,.035,.045);
        break;
      case 'drop':
        tone(0,random(480,790),random(1100,1650),.118,.049,.007);
        break;
    }
  }
}
