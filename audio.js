// Pure audio helpers (no DOM), shared by the editor and tests. Sample data is arrays of Float32Array channels.

export const B = 256; // samples per bucket

// Per-bucket min/max (across channels) and summed mean-square, so drawing and loudness are fast at any zoom.
export function computeBuckets(chans) {
  const len = chans[0].length, n = Math.ceil(len / B);
  const mins = new Float32Array(n), maxs = new Float32Array(n), sq = new Float64Array(n);
  for (const d of chans) {
    for (let j = 0; j < n; j++) {
      let lo = mins[j], hi = maxs[j], s = 0;
      for (let i = j * B, end = Math.min(len, i + B); i < end; i++) {
        const v = d[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        s += v * v;
      }
      mins[j] = lo; maxs[j] = hi; sq[j] += s / chans.length;
    }
  }
  return { mins, maxs, sq, len, chans };
}

// [min, max] over samples [s0, s1): exact when zoomed in, bucket-level when zoomed out.
export function peakRange(bk, s0, s1) {
  s0 = Math.max(0, Math.floor(s0));
  s1 = Math.min(bk.len, Math.max(s0 + 1, Math.ceil(s1)));
  let lo = 0, hi = 0;
  if (s1 - s0 < 4 * B) {
    for (const d of bk.chans) for (let i = s0; i < s1; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
  } else {
    for (let j = Math.floor(s0 / B); j < Math.ceil(s1 / B); j++) { if (bk.mins[j] < lo) lo = bk.mins[j]; if (bk.maxs[j] > hi) hi = bk.maxs[j]; }
  }
  return [lo, hi];
}

// Peak and RMS over the buckets touching [s0, s1). Rounds outward, so peak never underestimates.
export function stats(bk, s0, s1) {
  const j0 = Math.max(0, Math.floor(s0 / B)), j1 = Math.min(bk.mins.length, Math.max(j0 + 1, Math.ceil(s1 / B)));
  let peak = 0, sq = 0;
  for (let j = j0; j < j1; j++) { peak = Math.max(peak, -bk.mins[j], bk.maxs[j]); sq += bk.sq[j]; }
  const n = Math.min(bk.len, j1 * B) - j0 * B;
  return { peak, rms: n > 0 ? Math.sqrt(sq / n) : 0 };
}

// Sample index of the quietest `win`-sized spot within `radius` of `center`; ties go to the closest one.
export function quietest(bk, center, radius, win) {
  let best = center, bestScore = Infinity;
  for (let c = Math.max(0, center - radius); c <= Math.min(bk.len, center + radius); c += win / 2) {
    const [lo, hi] = peakRange(bk, c - win / 2, c + win / 2);
    const score = Math.max(-lo, hi) + (Math.abs(c - center) / radius) * 1e-3;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}

// Remove samples [i0, i1), with a short fade on each side of the seam so it doesn't click.
export function cutChannels(chans, i0, i1, fade) {
  return chans.map((d) => {
    const out = new Float32Array(d.length - (i1 - i0));
    out.set(d.subarray(0, i0));
    out.set(d.subarray(i1), i0);
    const n = Math.min(fade, i0, out.length - i0);
    for (let j = 0; j < n; j++) { out[i0 - 1 - j] *= j / n; out[i0 + j] *= j / n; }
    return out;
  });
}

// Encode [start, end) seconds of an AudioBuffer-like object as 16-bit PCM WAV, scaled by gain.
export function encodeWav(buf, start, end, gain = 1) {
  const sr = buf.sampleRate, ch = buf.numberOfChannels;
  const from = Math.floor(start * sr), n = Math.floor(end * sr) - from;
  const bytes = n * ch * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));

  str(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * ch * 2, true);
  view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, bytes, true);

  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = from; i < from + n; i++) {
    for (let c = 0; c < ch; c++, o += 2) {
      const v = Math.max(-1, Math.min(1, data[c][i] * gain));
      view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

// MP3 via lamejs (global `lamejs`, loaded from vendor/lame.min.js).
// ponytail: encodes on the main thread; move to a Worker if long exports freeze the page.
export function encodeMp3(buf, kbps) {
  const enc = new lamejs.Mp3Encoder(buf.numberOfChannels, buf.sampleRate, kbps);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) =>
    Int16Array.from(buf.getChannelData(c), (v) => Math.max(-1, Math.min(1, v)) * 0x7fff));
  const out = [];
  for (let i = 0; i < chans[0].length; i += 1152) out.push(enc.encodeBuffer(...chans.map((d) => d.subarray(i, i + 1152))));
  out.push(enc.flush());
  return new Blob(out, { type: 'audio/mpeg' });
}
