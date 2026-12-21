// Bakes the story's collision run into data/ch3-story.json.
//   node tools/bake.mjs [seed]
// Story mode plays this recording, so every visitor sees the run that the
// captions were written for, and beats can be jumped to at once. Explore mode
// computes the same model live.
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
import { Runner } from '../js/dem/run.js';
import { Track, encode, decode } from '../js/dem/track.js';
import { T_END, STORY } from '../js/dem/story.js';

const seed = +(process.argv[2] || STORY.seed), out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/ch3-story.json');
const run = new Runner(STORY.params, seed), t = new Track(), t0 = Date.now();
run.advance(T_END + 1, (f) => { const s = run.statics(); if (s) t.addStatics(s.from, s.mat, s.rad, s.strat); t.push(f); });
const j = JSON.stringify(encode(t, { params: STORY.params, seed }));
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, j);
const back = decode(JSON.parse(j)), last = back.frames.length - 1;
let bad = 0; for (let i = 0; i < t.frames[last].pos.length; i++) if (t.frames[last].pos[i] !== back.frames[last].pos[i]) bad++;
const m = t.frames[last].meta;
console.log(`${t.frames.length} frames, ${t.n} grains, ${(j.length / 1e6).toFixed(2)} MB (${(zlib.gzipSync(j).length / 1e6).toFixed(2)} MB gzipped), ${((Date.now() - t0) / 1000).toFixed(0)} s, round trip errors ${bad}`);
console.log('events', JSON.stringify(m.ev), 'cap', JSON.stringify(m.cap));
