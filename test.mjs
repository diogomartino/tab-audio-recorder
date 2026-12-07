// Run: node test.mjs
import assert from 'node:assert';
import { B, computeBuckets, peakRange, stats, quietest, cutChannels, encodeWav } from './audio.js';

// WAV: header, sample range, clipping, gain.
const L = new Float32Array([0, 1, -1, 0.5]), R = new Float32Array([0, -1, 1, 2]);
const fake = { sampleRate: 4, numberOfChannels: 2, getChannelData: (c) => [L, R][c] };
const v = new DataView(await encodeWav(fake, 0.25, 0.75).arrayBuffer()); // samples 1..2
assert.equal(v.byteLength, 44 + 2 * 2 * 2);
assert.equal(v.getUint32(40, true), 8);
assert.deepEqual([2, 4, 6, 8].map((o) => v.getInt16(42 + o, true)), [32767, -32768, -32768, 32767]);
const q = new DataView(await encodeWav(fake, 0.75, 1, 0.5).arrayBuffer()); // sample 3 at half gain
assert.deepEqual([q.getInt16(44, true), q.getInt16(46, true)], [8191, 32767]);

// Buckets: exact and bucketed peak paths agree; RMS of a constant is the constant.
const n = B * 40, sig = new Float32Array(n).fill(0.5);
sig[B * 10 + 3] = 0.9; sig[B * 30] = -0.8;
const bk = computeBuckets([sig, new Float32Array(n)]);
assert.deepEqual(peakRange(bk, 0, n), [-0.8, 0.9].map(Math.fround));
assert.deepEqual(peakRange(bk, B * 10, B * 10 + 10), [0, Math.fround(0.9)]);
const flat = computeBuckets([new Float32Array(n).fill(0.5)]);
assert.ok(Math.abs(stats(flat, 0, n).rms - 0.5) < 1e-6);
assert.equal(stats(flat, 0, n).peak, 0.5);

// Snap: finds the silent gap next to the requested point.
const loud = new Float32Array(48000).fill(0.7);
loud.fill(0, 24500, 25500);
const at = quietest(computeBuckets([loud]), 24000, 2400, 240);
assert.ok(at > 24500 && at < 25500, `snapped to ${at}`);

// Cut: removes the range and joins the rest.
const [cut] = cutChannels([Float32Array.from([1, 2, 3, 4, 5, 6, 7])], 2, 5, 0);
assert.deepEqual([...cut], [1, 2, 6, 7]);

console.log('ok');
