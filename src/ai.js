// Боты: едут по трассе, обгоняют, ошибаются, толкаются, жмут нитро
const wrapAng = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Профиль максимальной скорости по трассе для заданного бокового ускорения
export function speedProfile(track, aLat, brake, vcap) {
  const n = track.n, v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(vcap, Math.sqrt(aLat * track.curv[i].R));
  const ds = 2;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = n - 1; k >= 0; k--) {
      const i = k, j = (k + 1) % n;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * ds));
    }
  }
  return v;
}

export class BotBrain {
  constructor(car, track, rnd, opts = {}) {
    this.car = car; this.track = track; this.r = rnd;
    this.skill = opts.skill ?? (0.97 + rnd() * 0.05);      // насколько близко к пределу проходит повороты
    this.aggr = opts.aggr ?? rnd();                          // агрессия: подрезает и толкает
    this.careful = 1 - this.aggr * 0.5;
    this.baseLane = (rnd() * 2 - 1) * 0.45;
    this.ph = rnd() * 10; this.freq = 0.05 + rnd() * 0.1;
    this.mistake = null; this.mistakeT = 0;
    this.lane = this.baseLane * track.halfWidth;
    this.stuck = 0; this.reverseT = 0;
    this.nitroWish = 0.6 + rnd() * 0.8;
    this.profile = speedProfile(track, car.aLat * 0.75, car.brakeDecel * 0.75, car.vmax);
    this.pushT = 0; this.pushCool = 2 + rnd() * 6;
  }

  think(dt, time, cars, weather, raceStarted) {
    const c = this.car, tr = this.track, r = this.r;
    const inp = c.input;
    if (!raceStarted) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; inp.nitro = false; return; }

    // --- ошибки (зависят от мастерства) ---
    this.mistakeT -= dt;
    if (this.mistakeT <= 0) this.mistake = null;
    if (!this.mistake && r() < dt * 0.012) {
      const k = r();
      this.mistake = k < 0.3 ? 'late' : k < 0.5 ? 'wobble' : 'lift';
      this.mistakeT = 0.4 + r() * 0.8;
    }

    // --- выбор полосы ---
    const hw = tr.halfWidth;
    let lane = (this.baseLane + Math.sin(time * this.freq + this.ph) * 0.25) * hw;
    // ближайшие соперники
    const myLat = c.trackLat || 0;
    let blockAhead = null, beside = null, bestD = 1e9;
    for (const o of cars) {
      if (o === c) continue;
      const dp = o.progress - c.progress;
      const dl = (o.trackLat || 0) - myLat;
      if (dp > 0 && dp < 14 && Math.abs(dl) < 2.6 && o.fwd < c.fwd + 2) { if (dp < bestD) { bestD = dp; blockAhead = o; } }
      if (Math.abs(dp) < 2.5 && Math.abs(dl) < 4.5) beside = o;
    }
    let canPass = true;
    if (blockAhead) {
      // обгон: уходим в сторону, где больше места, только если место есть
      const ol = blockAhead.trackLat || 0;
      const roomL = hw + ol - 1.8, roomR = hw - ol - 1.8; // место слева/справа от соперника
      const side = roomR > roomL ? 1 : -1, room = Math.max(roomL, roomR);
      canPass = room > 2.4;
      if (canPass) lane = ol + side * 3.0;
    }
    // не прижиматься к машине рядом: держим дистанцию сбоку
    if (beside) {
      const bl = beside.trackLat || 0;
      if (Math.abs(bl - myLat) < 3.0) lane = bl + (myLat >= bl ? 1 : -1) * 3.2;
    }
    lane = Math.max(-hw + 2.0, Math.min(hw - 2.0, lane));
    this.lane += (lane - this.lane) * Math.min(1, dt * 0.9);

    // --- руль: цель впереди на линии ---
    // далеко от своей линии или у стенки — смотрим ближе, чтобы вернуться быстрее
    const off = Math.abs(myLat - this.lane) + Math.max(0, Math.abs(myLat) - (hw - 1.2)) * 3;
    const look = (8 + Math.max(0, c.fwd) * 0.75) / 2 / (1 + off / 4);
    const tgt = tr.pointAt(c.idx + look, this.lane);
    const desired = Math.atan2(tgt.x - c.x, tgt.z - c.z);
    const err = wrapAng(desired - c.h);
    // руль с учётом текущего вращения (чтобы не «вилять»)
    let steer = Math.max(-1, Math.min(1, -(err * 1.9 - c.w * 0.45) + c.slipR * 2.0));
    if (this.mistake === 'wobble') steer += Math.sin(time * 9) * 0.15;

    // --- скорость ---
    const ahead = Math.round(c.fwd * 0.12) + 2;
    let vt = this.profile[tr.wrap(c.idx + ahead)] * this.skill * (weather.rain ? 0.9 : 1);
    if (this.mistake === 'late') vt *= 1.04;
    if (c.finished) vt *= 0.6;
    // за соперником без места для обгона — едем следом, не тараним
    if (blockAhead && (!canPass ? bestD < 10 : bestD < 4.5)) vt = Math.min(vt, blockAhead.fwd - (bestD < 6 ? 1.5 : 0));
    let throttle = 0, brake = 0;
    if (c.fwd < vt - 0.3) throttle = 1;
    else if (c.fwd > vt + 1.2) brake = Math.min(1, (c.fwd - vt) / 6);
    else throttle = 0.35;
    if (this.mistake === 'lift') throttle = 0;

    // --- страховка от стенки: куда нас вынесет через полсекунды ---
    const nm = tr.normals[c.idx];
    const vlat = c.vx * nm.x + c.vz * nm.z;
    const latPred = myLat + vlat * 0.6;
    const edge = hw - 0.4;
    if (latPred > edge) { steer = Math.max(steer, Math.min(1, 0.4 + (latPred - edge) * 0.5)); throttle = Math.min(throttle, 0.3); }
    else if (latPred < -edge) { steer = Math.min(steer, -Math.min(1, 0.4 + (-edge - latPred) * 0.5)); throttle = Math.min(throttle, 0.3); }

    // --- нитро: на прямых, когда впереди свободно ---
    let nitro = false;
    if (c.nitro.state === 'ready' || c.nitro.state === 'active') {
      let straight = true;
      for (let k = 4; k < 40; k += 4) if (tr.curv[tr.wrap(c.idx + k + Math.round(c.fwd * 0.06))].R < 140) { straight = false; break; }
      const clear = !blockAhead || bestD > 12;
      if (straight && clear && c.fwd > 12 && (c.nitro.state === 'active' || r() < dt * this.nitroWish)) nitro = true;
    }

    // --- застрял: сдать назад или вернуться на трассу ---
    if (Math.abs(c.fwd) < 1.5) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2 && this.reverseT <= 0) { this.reverseT = 1.2; }
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      throttle = 0; brake = 1; steer = -steer; nitro = false;
      if (this.reverseT <= 0) this.stuck = 0.5;
    }
    if (this.stuck > 6) { c.place(tr, c.idx, 0); c.progress = Math.round(c.progress); this.stuck = 0; }

    inp.throttle = throttle; inp.brake = brake; inp.steer = steer; inp.nitro = nitro; inp.handbrake = false;
  }
}
