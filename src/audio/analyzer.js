/**
 * Ahead-of-time AudioBuffer analyzer for DJ beatmatching and lookahead VJ sync.
 * Extracts:
 *  - High-resolution 3-band RGB waveform peaks for DJ waveform rendering
 *  - 60 Hz pre-baked low / mid / high / RMS / onset flux envelopes
 *  - BPM + phase-aligned beat grid and 4-beat bar markers
 *  - Structural lookahead cues: buildups, drops, breakdowns, mix-in, mix-out
 */

const TIMELINE_HZ = 60;
const WAVEFORM_BINS = 960;

/**
 * Downmix an AudioBuffer to a mono Float32Array for fast analysis.
 */
function getMonoData(audioBuffer) {
  const { numberOfChannels, length } = audioBuffer;
  if (numberOfChannels === 1) {
    return audioBuffer.getChannelData(0);
  }
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.getChannelData(1);
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    mono[i] = 0.5 * (ch0[i] + ch1[i]);
  }
  return mono;
}

/**
 * Compute 60 Hz band envelopes (low, mid, high, rms, flux) in a single pass
 * using cascaded one-pole RC filters (zero external dependencies, very fast).
 */
function computeEnvelopes(mono, sampleRate) {
  const duration = mono.length / sampleRate;
  const frames = Math.max(1, Math.ceil(duration * TIMELINE_HZ));
  const samplesPerFrame = sampleRate / TIMELINE_HZ;

  const lowArr = new Float32Array(frames);
  const midArr = new Float32Array(frames);
  const highArr = new Float32Array(frames);
  const rmsArr = new Float32Array(frames);
  const fluxArr = new Float32Array(frames);

  // One-pole filter coefficients for ~220 Hz and ~2600 Hz splits
  const dt = 1 / sampleRate;
  const rcLow = 1 / (2 * Math.PI * 220);
  const alphaLow = dt / (rcLow + dt);
  const rcMid = 1 / (2 * Math.PI * 2600);
  const alphaMid = dt / (rcMid + dt);

  let lpLow = 0;
  let lpMid = 0;
  let prevLow = 0;
  let prevMid = 0;
  let prevHigh = 0;

  let maxLow = 1e-6;
  let maxMid = 1e-6;
  let maxHigh = 1e-6;
  let maxRms = 1e-6;
  let maxFlux = 1e-6;

  // Step through audio with stride 2 if high sample rate to keep analysis snappy (<40ms)
  const stride = sampleRate >= 44100 ? 2 : 1;
  const aLow = Math.min(0.99, alphaLow * stride);
  const aMid = Math.min(0.99, alphaMid * stride);

  for (let f = 0; f < frames; f++) {
    const start = Math.floor(f * samplesPerFrame);
    const end = Math.min(mono.length, Math.floor((f + 1) * samplesPerFrame));
    let sumLow = 0;
    let sumMid = 0;
    let sumHigh = 0;
    let sumAll = 0;
    let count = 0;

    for (let i = start; i < end; i += stride) {
      const s = mono[i];
      lpLow += aLow * (s - lpLow);
      lpMid += aMid * (s - lpMid);
      const low = lpLow;
      const mid = lpMid - lpLow;
      const high = s - lpMid;

      sumLow += low * low;
      sumMid += mid * mid;
      sumHigh += high * high;
      sumAll += s * s;
      count++;
    }

    if (count === 0) continue;
    const l = Math.sqrt(sumLow / count);
    const m = Math.sqrt(sumMid / count);
    const h = Math.sqrt(sumHigh / count);
    const r = Math.sqrt(sumAll / count);

    // Positive half-wave rectified spectral flux (weighted toward kick/snare transients)
    const flux =
      Math.max(0, l - prevLow) * 1.6 +
      Math.max(0, m - prevMid) * 1.1 +
      Math.max(0, h - prevHigh) * 0.7;

    prevLow = l;
    prevMid = m;
    prevHigh = h;

    lowArr[f] = l;
    midArr[f] = m;
    highArr[f] = h;
    rmsArr[f] = r;
    fluxArr[f] = flux;

    if (l > maxLow) maxLow = l;
    if (m > maxMid) maxMid = m;
    if (h > maxHigh) maxHigh = h;
    if (r > maxRms) maxRms = r;
    if (flux > maxFlux) maxFlux = flux;
  }

  // Normalize to 0..1 using 98th-percentile-ish soft headroom
  const invLow = 1 / maxLow;
  const invMid = 1 / maxMid;
  const invHigh = 1 / maxHigh;
  const invRms = 1 / maxRms;
  const invFlux = 1 / maxFlux;

  for (let f = 0; f < frames; f++) {
    lowArr[f] = Math.min(1, lowArr[f] * invLow);
    midArr[f] = Math.min(1, midArr[f] * invMid);
    highArr[f] = Math.min(1, highArr[f] * invHigh);
    rmsArr[f] = Math.min(1, rmsArr[f] * invRms);
    fluxArr[f] = Math.min(1, fluxArr[f] * invFlux);
  }

  return { frames, low: lowArr, mid: midArr, high: highArr, rms: rmsArr, flux: fluxArr };
}

/**
 * Downsample envelopes into high-resolution 3-band waveform bins for canvas rendering.
 */
function buildWaveformBins(env, binCount = WAVEFORM_BINS) {
  const amp = new Float32Array(binCount);
  const low = new Float32Array(binCount);
  const mid = new Float32Array(binCount);
  const high = new Float32Array(binCount);

  const ratio = env.frames / binCount;
  for (let b = 0; b < binCount; b++) {
    const s = Math.floor(b * ratio);
    const e = Math.min(env.frames, Math.max(s + 1, Math.floor((b + 1) * ratio)));
    let maxA = 0;
    let maxL = 0;
    let maxM = 0;
    let maxH = 0;
    for (let i = s; i < e; i++) {
      if (env.rms[i] > maxA) maxA = env.rms[i];
      if (env.low[i] > maxL) maxL = env.low[i];
      if (env.mid[i] > maxM) maxM = env.mid[i];
      if (env.high[i] > maxH) maxH = env.high[i];
    }
    amp[b] = maxA;
    low[b] = maxL;
    mid[b] = maxM;
    high[b] = maxH;
  }
  return { count: binCount, amp, low, mid, high };
}

/**
 * Estimate BPM & best beat-grid phase via autocorrelation of the onset flux envelope.
 */
function detectTempoAndGrid(env, duration) {
  const { flux, low, frames } = env;
  // Combine onset flux + low-end attack for strong kick locking
  const onset = new Float32Array(frames);
  for (let i = 1; i < frames; i++) {
    const lowAttack = Math.max(0, low[i] - low[i - 1]);
    onset[i] = flux[i] * 0.65 + lowAttack * 1.4;
  }

  // Local mean subtraction (adaptive threshold)
  const win = 15; // 0.25s window
  const sharp = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    let cnt = 0;
    for (let k = Math.max(0, i - win); k < Math.min(frames, i + win); k++) {
      sum += onset[k];
      cnt++;
    }
    sharp[i] = Math.max(0, onset[i] - (sum / cnt) * 1.08);
  }

  // Evaluate autocorrelation lags for BPM 70..176
  const minBpm = 70;
  const maxBpm = 176;
  const minLag = Math.floor((60 / maxBpm) * TIMELINE_HZ);
  const maxLag = Math.ceil((60 / minBpm) * TIMELINE_HZ);

  // Limit correlation window to first 90s for speed
  const scanFrames = Math.min(frames, TIMELINE_HZ * 90);
  let bestLag = Math.round((60 / 120) * TIMELINE_HZ);
  let bestScore = -1;

  const scores = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = scanFrames - lag;
    for (let i = 0; i < limit; i++) {
      corr += sharp[i] * sharp[i + lag];
    }
    // Check harmonics (2x lag) to reinforce true beat period
    const lag2 = lag * 2;
    let corr2 = 0;
    if (lag2 < scanFrames) {
      const limit2 = scanFrames - lag2;
      for (let i = 0; i < limit2; i++) {
        corr2 += sharp[i] * sharp[i + lag2];
      }
    }

    const bpmCand = (60 * TIMELINE_HZ) / lag;
    // Slight perceptual prior favoring 92..145 BPM DJ range
    const prior = 1.0 - 0.14 * Math.pow((bpmCand - 118) / 60, 2);
    const total = (corr + 0.55 * corr2) * Math.max(0.75, prior);
    scores[lag] = total;

    if (total > bestScore) {
      bestScore = total;
      bestLag = lag;
    }
  }

  // Parabolic interpolation around bestLag for sub-frame BPM precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = scores[bestLag - 1];
    const y1 = scores[bestLag];
    const y2 = scores[bestLag + 1];
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (Math.abs(denom) > 1e-9) {
      const delta = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
      refinedLag = bestLag + delta;
    }
  }

  let bpm = (60 * TIMELINE_HZ) / refinedLag;
  // Round to nearest 0.5 BPM for clean DJ readouts unless clearly off-grid
  bpm = Math.round(bpm * 2) / 2;
  if (!Number.isFinite(bpm) || bpm < 65 || bpm > 185) bpm = 120;

  const beatDur = 60 / bpm;

  // Phase alignment: sweep 40 candidate offsets within [0, beatDur) to lock onto kicks
  let bestOffset = 0;
  let bestPhaseScore = -1;
  const phaseSteps = 40;
  for (let p = 0; p < phaseSteps; p++) {
    const offset = (p / phaseSteps) * beatDur;
    let score = 0;
    for (let t = offset; t < Math.min(duration, 75); t += beatDur) {
      const idx = Math.round(t * TIMELINE_HZ);
      if (idx >= 0 && idx < frames) {
        score += sharp[idx] * 1.4 + low[idx] * 0.6;
        if (idx > 0) score += sharp[idx - 1] * 0.5;
        if (idx + 1 < frames) score += sharp[idx + 1] * 0.5;
      }
    }
    if (score > bestPhaseScore) {
      bestPhaseScore = score;
      bestOffset = offset;
    }
  }

  // Build beats[] and bars[]
  const beats = [];
  const bars = [];
  let idx = 0;
  for (let t = bestOffset; t < duration; t += beatDur) {
    beats.push(t);
    if (idx % 4 === 0) bars.push(t);
    idx++;
  }

  return { bpm, beatDur, firstBeatSec: bestOffset, beats, bars };
}

/**
 * Detect structural events (buildups, drops, breakdowns, mix-in, mix-out)
 * using bar-aligned energy & bass contrast across the full track ahead of time.
 */
function detectStructure(env, grid, duration) {
  const { rms, low, high, frames } = env;
  const { bars, beatDur } = grid;
  const barDur = beatDur * 4;

  // Compute average energy and low-band energy per bar
  const barEnergy = new Float32Array(bars.length);
  const barLow = new Float32Array(bars.length);
  const barHigh = new Float32Array(bars.length);

  let meanEnergy = 0;
  for (let b = 0; b < bars.length; b++) {
    const s = Math.floor(bars[b] * TIMELINE_HZ);
    const e = Math.min(frames, Math.floor((bars[b] + barDur) * TIMELINE_HZ));
    let se = 0;
    let sl = 0;
    let sh = 0;
    let cnt = 0;
    for (let i = s; i < e; i++) {
      se += rms[i];
      sl += low[i];
      sh += high[i];
      cnt++;
    }
    if (cnt > 0) {
      barEnergy[b] = se / cnt;
      barLow[b] = sl / cnt;
      barHigh[b] = sh / cnt;
      meanEnergy += barEnergy[b];
    }
  }
  meanEnergy /= Math.max(1, bars.length);

  // Detect drops: bar where energy + bass jumps sharply over the preceding 2-4 bars
  const drops = [];
  const buildups = [];
  const minDropSpacingSec = Math.max(10, barDur * 6);
  let lastDropSec = -999;

  for (let b = 3; b < bars.length - 2; b++) {
    const prevAvgE = (barEnergy[b - 1] + barEnergy[b - 2] + barEnergy[b - 3]) / 3;
    const prevAvgL = (barLow[b - 1] + barLow[b - 2]) / 2;
    const nextAvgE = (barEnergy[b] + barEnergy[b + 1]) / 2;
    const nextAvgL = (barLow[b] + barLow[b + 1]) / 2;

    const deltaE = nextAvgE - prevAvgE;
    const deltaL = nextAvgL - prevAvgL;
    const score = deltaE * 1.2 + deltaL * 1.1;

    if (
      score > 0.14 &&
      nextAvgE > meanEnergy * 0.85 &&
      bars[b] > 4 &&
      bars[b] < duration - 6 &&
      bars[b] - lastDropSec >= minDropSpacingSec
    ) {
      const dropTime = bars[b];
      const buildStart = Math.max(0, dropTime - barDur * 4);
      drops.push({ time: dropTime, barIndex: b, strength: Math.min(1, score * 2.4) });
      buildups.push({ start: buildStart, end: dropTime, dropTime });
      lastDropSec = dropTime;
    }
  }

  // Fallback: if track is steady/ambient with no huge jump, mark the top 2 phrase peaks
  // so lookahead visual choreography always has musical anchor moments
  if (drops.length === 0 && bars.length >= 12) {
    const candidates = [];
    for (let b = 4; b < bars.length - 4; b += 4) {
      candidates.push({ b, val: barEnergy[b] + barLow[b] * 0.7 });
    }
    candidates.sort((a, c) => c.val - a.val);
    for (const c of candidates.slice(0, 2)) {
      const dropTime = bars[c.b];
      if (drops.every((d) => Math.abs(d.time - dropTime) > barDur * 6)) {
        drops.push({ time: dropTime, barIndex: c.b, strength: 0.75 });
        buildups.push({
          start: Math.max(0, dropTime - barDur * 4),
          end: dropTime,
          dropTime,
        });
      }
    }
    drops.sort((a, b) => a.time - b.time);
    buildups.sort((a, b) => a.start - b.start);
  }

  // Determine smart Mix-In and Mix-Out cues
  let mixInSec = grid.firstBeatSec;
  for (let b = 0; b < bars.length; b++) {
    if (barEnergy[b] > meanEnergy * 0.35) {
      mixInSec = bars[b];
      break;
    }
  }

  // Mix-out roughly 8 bars (or 14-20s) before the track tail drops off
  let tailBar = bars.length - 1;
  for (let b = bars.length - 1; b >= 0; b--) {
    if (barEnergy[b] > meanEnergy * 0.3) {
      tailBar = b;
      break;
    }
  }
  const mixOutBar = Math.max(4, tailBar - 8);
  const mixOutSec =
    bars[mixOutBar] !== undefined
      ? Math.min(duration - 10, bars[mixOutBar])
      : Math.max(8, duration - 16);

  return { drops, buildups, mixInSec, mixOutSec, meanEnergy };
}

/**
 * Full ahead-of-time analysis of a decoded AudioBuffer.
 */
export async function analyzeAudioBuffer(audioBuffer, meta = {}) {
  const mono = getMonoData(audioBuffer);
  const { sampleRate, duration } = audioBuffer;

  // Yield a macro-frame before heavy DSP so UI loading indicator paints smoothly
  await new Promise((r) => setTimeout(r, 0));

  const env = computeEnvelopes(mono, sampleRate);
  const waveform = buildWaveformBins(env, WAVEFORM_BINS);
  const grid = detectTempoAndGrid(env, duration);
  const structure = detectStructure(env, grid, duration);

  return {
    id: meta.id || crypto.randomUUID(),
    title: meta.title || 'Untitled Track',
    artist: meta.artist || 'Local Audio',
    license: meta.license || 'Local File',
    mood: meta.mood || pickMoodFromBpmAndEnergy(grid.bpm, structure.meanEnergy),
    tag: meta.tag || `${Math.round(grid.bpm)} BPM`,
    duration,
    sampleRate,
    timelineHz: TIMELINE_HZ,
    bpm: grid.bpm,
    beatDur: grid.beatDur,
    firstBeatSec: grid.firstBeatSec,
    beats: grid.beats,
    bars: grid.bars,
    drops: structure.drops,
    buildups: structure.buildups,
    mixInSec: structure.mixInSec,
    mixOutSec: structure.mixOutSec,
    meanEnergy: structure.meanEnergy,
    env,
    waveform,
  };
}

function pickMoodFromBpmAndEnergy(bpm, meanEnergy) {
  if (bpm >= 140) return 'kaleido';
  if (bpm >= 122) return 'monolith';
  if (bpm >= 104) return meanEnergy > 0.45 ? 'solaris' : 'abyssal';
  return meanEnergy > 0.4 ? 'ember' : 'abyssal';
}

/**
 * Zero-allocation-friendly lookahead sampler at an exact playback timestamp.
 * Queries BOTH current frame `t` AND lookahead windows (`t + 1.8s`, upcoming drops/buildups).
 */
export function sampleLookahead(analysis, timeSec) {
  if (!analysis || !analysis.env) {
    return {
      low: 0,
      mid: 0,
      high: 0,
      energy: 0,
      flux: 0,
      energyAhead: 0,
      beatPhase: 0,
      barPhase: 0,
      beatIndex: 0,
      barIndex: 0,
      buildupTension: 0,
      dropImpact: 0,
      nextDropInSec: -1,
      nextDropInBars: -1,
    };
  }

  const { env, timelineHz, beatDur, firstBeatSec, drops, buildups } = analysis;
  const clampedT = Math.max(0, Math.min(analysis.duration - 0.001, timeSec));
  const fExact = clampedT * timelineHz;
  const f0 = Math.min(env.frames - 1, Math.floor(fExact));
  const f1 = Math.min(env.frames - 1, f0 + 1);
  const frac = fExact - f0;

  const lerp = (arr) => arr[f0] + (arr[f1] - arr[f0]) * frac;
  const low = lerp(env.low);
  const mid = lerp(env.mid);
  const high = lerp(env.high);
  const energy = lerp(env.rms);
  const flux = lerp(env.flux);

  // Lookahead energy delta (+1.6s ahead averaged over 0.4s)
  const aheadCenter = Math.min(env.frames - 1, Math.floor((clampedT + 1.6) * timelineHz));
  const aheadStart = Math.max(0, aheadCenter - 12);
  const aheadEnd = Math.min(env.frames - 1, aheadCenter + 12);
  let aheadSum = 0;
  let aheadCnt = 0;
  for (let i = aheadStart; i <= aheadEnd; i++) {
    aheadSum += env.rms[i];
    aheadCnt++;
  }
  const energyAhead = aheadCnt > 0 ? aheadSum / aheadCnt : energy;

  // Beat & bar phase
  const rel = clampedT - firstBeatSec;
  const beatFloat = rel / beatDur;
  const beatIndex = Math.floor(beatFloat);
  const beatPhase = ((beatFloat % 1) + 1) % 1;
  const barFloat = beatFloat / 4;
  const barIndex = Math.floor(barFloat);
  const barPhase = ((barFloat % 1) + 1) % 1;

  // Lookahead buildup tension (0..1 ramping across 4 bars before next drop)
  let buildupTension = 0;
  for (let i = 0; i < buildups.length; i++) {
    const b = buildups[i];
    if (clampedT >= b.start && clampedT <= b.end) {
      const p = (clampedT - b.start) / Math.max(0.01, b.end - b.start);
      // Exponential tension curve peaking right before impact
      buildupTension = Math.max(buildupTension, Math.pow(p, 1.6));
    }
  }

  // Drop impact decay + countdown to next drop
  let dropImpact = 0;
  let nextDropInSec = -1;
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    const dt = clampedT - d.time;
    if (dt >= 0 && dt < 2.2) {
      dropImpact = Math.max(dropImpact, Math.exp(-dt * 2.6) * d.strength);
    }
    if (d.time > clampedT && nextDropInSec < 0) {
      nextDropInSec = d.time - clampedT;
    }
  }

  const barDur = beatDur * 4;
  const nextDropInBars = nextDropInSec >= 0 ? nextDropInSec / barDur : -1;

  return {
    low,
    mid,
    high,
    energy,
    flux,
    energyAhead,
    beatPhase,
    barPhase,
    beatIndex,
    barIndex,
    buildupTension,
    dropImpact,
    nextDropInSec,
    nextDropInBars,
  };
}
