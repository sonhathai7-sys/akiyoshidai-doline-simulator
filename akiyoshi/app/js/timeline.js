// Shared time state for all chapters.
//
// Story mode plays a chapter's beats on a timeline measured in "story seconds"
// (at 1x). Each beat {key, at, to, secs, hold} holds the clock at `at` for
// `hold` seconds, then moves it linearly to `to` over the rest of `secs`.
// Explore mode has no beats: the clock is the visitor's, moved by play/step or
// the time slider at the chapter's exploreRate (Myr per second at 1x).

export const RATES = [0.25, 0.5, 1, 2, 4, 8];
export const RATE_1X = 2;

export function buildStory(beats) {
  let tau = 0;
  const segs = beats.map((b, i) => {
    const s = { ...b, i, hold: b.hold || 0, t0: tau };
    tau += b.secs;
    s.t1 = tau;
    return s;
  });
  return { segs, total: tau };
}

/** Age, beat index and progress (0..1) at story time tau. */
export function storyAt(story, tau) {
  const { segs, total } = story;
  const t = Math.max(0, Math.min(total, tau));
  let s = segs[segs.length - 1];
  for (const g of segs) { if (t < g.t1) { s = g; break; } }
  const local = t - s.t0;
  let age = s.at;
  if (local > s.hold && s.secs > s.hold) {
    const f = Math.min(1, (local - s.hold) / (s.secs - s.hold));
    age = s.at + (s.to - s.at) * f;
  }
  return { age, beat: s.i, p: Math.min(1, local / s.secs), ended: t >= total - 1e-6 };
}

/** Story time that is one step (1 Myr, or 1 s inside a hold) after tau. */
export function storyStep(story, tau, myr = 1) {
  const cur = storyAt(story, tau);
  const s = story.segs[cur.beat];
  const local = tau - s.t0;
  if (local < s.hold - 1e-6 || s.to === s.at) return Math.min(story.total, tau + 1);
  const secPerMyr = (s.secs - s.hold) / Math.abs(s.to - s.at);
  return Math.min(story.total, tau + myr * secPerMyr);
}

/** Index of the beat whose age range contains `age` (for explore captions). */
export function beatForAge(beats, age) {
  let k = 0;
  for (let i = 0; i < beats.length; i++) if (age <= beats[i].at + 1e-6) k = i;
  return k;
}

export class Clock {
  constructor() {
    this.mode = 'story';
    this.playing = true;
    this.rateI = RATE_1X;
    this.tau = 0;        // story time, s
    this.age = 0;        // Ma
    this.story = null;
    this.chapter = null;
  }
  get rate() { return RATES[this.rateI]; }

  load(chapter, mode) {
    this.chapter = chapter;
    this.story = buildStory(chapter.beats);
    this.mode = mode || this.mode;
    this.tau = 0;
    this.age = chapter.start;
  }

  /** Advance by dt seconds of wall time. Returns true if the chapter ended now. */
  tick(dt) {
    if (!this.playing || !this.chapter) return false;
    if (this.mode === 'story') {
      const was = storyAt(this.story, this.tau).ended;
      this.tau = Math.min(this.story.total, this.tau + dt * this.rate);
      const st = storyAt(this.story, this.tau);
      this.age = st.age;
      if (st.ended && !was) { this.playing = false; return true; }
    } else {
      const ch = this.chapter;
      this.age = Math.max(ch.end, this.age - dt * this.rate * ch.exploreRate);
      if (this.age <= ch.end + 1e-9) { this.playing = false; return true; }
    }
    return false;
  }

  step() {
    if (this.mode === 'story') {
      this.tau = storyStep(this.story, this.tau);
      this.age = storyAt(this.story, this.tau).age;
    } else {
      this.age = Math.max(this.chapter.end, Math.round(this.age - 1));
    }
  }

  reset() { this.tau = 0; this.age = this.chapter.start; }

  info() {
    if (this.mode === 'story') return storyAt(this.story, this.tau);
    const b = beatForAge(this.chapter.beats, this.age);
    return { age: this.age, beat: b, p: 0, ended: this.age <= this.chapter.end + 1e-9 };
  }

  gotoBeat(i) {
    const segs = this.story.segs;
    i = Math.max(0, Math.min(segs.length - 1, i));
    this.tau = segs[i].t0;
    this.age = storyAt(this.story, this.tau).age;
  }

  setAge(age) {
    const ch = this.chapter;
    this.age = Math.min(ch.start, Math.max(ch.end, age));
  }
}
