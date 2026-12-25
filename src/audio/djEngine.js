import { analyzeAudioBuffer, sampleLookahead } from './analyzer.js';

/**
 * Dual-Deck Beatmatch DJ Engine with:
 *  - Sample-accurate AudioContext.currentTime transport
 *  - 3-band isolator EQ + dual-mode resonant LPF/HPF color filter per deck
 *  - True BPM & beat-phase matching with automatic half/double-time octave folding
 *  - AI Auto-DJ phrase-synced 8-bar transitions with Bar-5 bass swap
 *  - Master limiter + live AnalyserNode + MediaRecorder set capture
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Compute octave-folded BPM match ratio so e.g. 82 BPM <-> 164 BPM locks cleanly
 * without extreme playback-rate distortion.
 */
function computeBeatmatchRate(targetBpm, referenceBpm) {
  if (!targetBpm || !referenceBpm) return 1;
  const candidates = [referenceBpm * 0.5, referenceBpm, referenceBpm * 2.0];
  let bestRate = 1;
  let bestDist = Infinity;
  for (const ref of candidates) {
    const rate = ref / targetBpm;
    const dist = Math.abs(Math.log2(rate));
    if (dist < bestDist) {
      bestDist = dist;
      bestRate = rate;
    }
  }
  return clamp(bestRate, 0.84, 1.18);
}

class Deck {
  constructor(id, engine) {
    this.id = id;
    this.engine = engine;
    this.buffer = null;
    this.analysis = null;
    this.trackMeta = null;

    this.isPlaying = false;
    this.playbackRate = 1.0;
    this.offsetSec = 0; // Track position when last started or paused
    this.startedAtCtxTime = 0; // audioCtx.currentTime at playback start

    this.source = null;

    // Channel strip audio nodes (created once AudioContext is initialized)
    this.nodes = null;

    // Mixer parameters
    this.eqLow = 0; // dB (-24 .. +6)
    this.eqMid = 0;
    this.eqHigh = 0;
    this.filterNorm = 0; // -1 (LPF) .. 0 (bypass) .. +1 (HPF)
    this.fader = 1.0; // 0..1
    this.crossfadeGain = id === 'A' ? 1.0 : 0.0;
    this.synced = false;
  }

  initNodes(ctx, destination) {
    if (this.nodes) return;
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 240;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1100;
    eqMid.Q.value = 0.9;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 3600;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 20000;
    lpf.Q.value = 1.2;

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 20;
    hpf.Q.value = 1.2;

    const channelGain = ctx.createGain();
    channelGain.gain.value = this.fader;

    const xfGain = ctx.createGain();
    xfGain.gain.value = this.crossfadeGain;

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(lpf);
    lpf.connect(hpf);
    hpf.connect(channelGain);
    channelGain.connect(xfGain);
    xfGain.connect(destination);

    this.nodes = { eqLow, eqMid, eqHigh, lpf, hpf, channelGain, xfGain };
    this.applyStripParams(ctx.currentTime);
  }

  applyStripParams(now) {
    if (!this.nodes) return;
    const t = now ?? this.engine.ctx.currentTime;
    this.nodes.eqLow.gain.setTargetAtTime(this.eqLow, t, 0.02);
    this.nodes.eqMid.gain.setTargetAtTime(this.eqMid, t, 0.02);
    this.nodes.eqHigh.gain.setTargetAtTime(this.eqHigh, t, 0.02);
    this.nodes.channelGain.gain.setTargetAtTime(this.fader, t, 0.02);
    this.nodes.xfGain.gain.setTargetAtTime(this.crossfadeGain, t, 0.02);

    // Dual DJ color filter
    if (this.filterNorm < -0.02) {
      const amount = -this.filterNorm; // 0..1
      const freq = 20000 * Math.pow(180 / 20000, amount);
      this.nodes.lpf.frequency.setTargetAtTime(freq, t, 0.02);
      this.nodes.lpf.Q.setTargetAtTime(1.2 + amount * 3.8, t, 0.02);
      this.nodes.hpf.frequency.setTargetAtTime(20, t, 0.02);
    } else if (this.filterNorm > 0.02) {
      const amount = this.filterNorm;
      const freq = 20 * Math.pow(7500 / 20, amount);
      this.nodes.hpf.frequency.setTargetAtTime(freq, t, 0.02);
      this.nodes.hpf.Q.setTargetAtTime(1.2 + amount * 3.8, t, 0.02);
      this.nodes.lpf.frequency.setTargetAtTime(20000, t, 0.02);
    } else {
      this.nodes.lpf.frequency.setTargetAtTime(20000, t, 0.02);
      this.nodes.lpf.Q.setTargetAtTime(0.8, t, 0.02);
      this.nodes.hpf.frequency.setTargetAtTime(20, t, 0.02);
      this.nodes.hpf.Q.setTargetAtTime(0.8, t, 0.02);
    }
  }

  get effectiveBpm() {
    return this.analysis ? this.analysis.bpm * this.playbackRate : 120;
  }

  get currentTime() {
    if (!this.buffer) return 0;
    if (!this.isPlaying || !this.engine.ctx) return this.offsetSec;
    const elapsed = (this.engine.ctx.currentTime - this.startedAtCtxTime) * this.playbackRate;
    return clamp(this.offsetSec + elapsed, 0, this.buffer.duration);
  }

  get duration() {
    return this.buffer ? this.buffer.duration : 0;
  }

  setEq(band, db) {
    const val = clamp(db, -24, 6);
    if (band === 'low') this.eqLow = val;
    if (band === 'mid') this.eqMid = val;
    if (band === 'high') this.eqHigh = val;
    if (this.nodes) this.applyStripParams();
  }

  setFilter(norm) {
    this.filterNorm = clamp(norm, -1, 1);
    if (this.nodes) this.applyStripParams();
  }

  setFader(val) {
    this.fader = clamp(val, 0, 1);
    if (this.nodes) this.applyStripParams();
  }

  setPlaybackRate(rate) {
    const next = clamp(rate, 0.72, 1.32);
    if (this.isPlaying && this.engine.ctx) {
      // Snapshot current position before changing rate so position stays exact
      this.offsetSec = this.currentTime;
      this.startedAtCtxTime = this.engine.ctx.currentTime;
      if (this.source) {
        this.source.playbackRate.setTargetAtTime(next, this.engine.ctx.currentTime, 0.015);
      }
    }
    this.playbackRate = next;
  }

  load(buffer, analysis, meta) {
    this.stop();
    this.buffer = buffer;
    this.analysis = analysis;
    this.trackMeta = meta;
    this.offsetSec = analysis.mixInSec || 0;
    this.playbackRate = 1.0;
    this.synced = false;
  }

  play(atOffset = null, whenCtxTime = null) {
    if (!this.buffer) return;
    const ctx = this.engine.ensureContext();
    this.initNodes(ctx, this.engine.masterBus);

    this.stopSourceOnly();

    const startOffset = clamp(atOffset !== null ? atOffset : this.offsetSec, 0, Math.max(0, this.buffer.duration - 0.05));
    const when = whenCtxTime !== null ? Math.max(ctx.currentTime, whenCtxTime) : ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.nodes.eqLow);

    src.onended = () => {
      if (this.source === src) {
        this.isPlaying = false;
        this.source = null;
        this.offsetSec = 0;
        this.engine.emitState();
      }
    };

    src.start(when, startOffset);
    this.source = src;
    this.offsetSec = startOffset;
    this.startedAtCtxTime = when;
    this.isPlaying = true;
    this.engine.emitState();
  }

  pause() {
    if (!this.isPlaying) return;
    this.offsetSec = this.currentTime;
    this.stopSourceOnly();
    this.isPlaying = false;
    this.engine.emitState();
  }

  stop() {
    this.stopSourceOnly();
    this.isPlaying = false;
    this.offsetSec = this.analysis ? this.analysis.mixInSec || 0 : 0;
    this.engine.emitState();
  }

  stopSourceOnly() {
    if (this.source) {
      const old = this.source;
      this.source = null;
      try {
        old.onended = null;
        old.stop();
        old.disconnect();
      } catch {
        // already stopped
      }
    }
  }

  seek(sec) {
    if (!this.buffer) return;
    const target = clamp(sec, 0, Math.max(0, this.buffer.duration - 0.05));
    if (this.isPlaying) {
      this.play(target);
    } else {
      this.offsetSec = target;
      this.engine.emitState();
    }
  }

  jumpBars(deltaBars) {
    if (!this.analysis) return;
    const barDur = this.analysis.beatDur * 4;
    this.seek(this.currentTime + deltaBars * barDur);
  }

  nudgeMs(ms) {
    if (!this.buffer) return;
    this.seek(this.currentTime + ms / 1000);
  }
}

export class DJEngine {
  constructor() {
    this.ctx = null;
    this.masterBus = null;
    this.limiter = null;
    this.analyser = null;
    this.masterGain = null;
    this.recordDest = null;
    this.freqData = null;

    this.decks = {
      A: new Deck('A', this),
      B: new Deck('B', this),
    };

    this.crossfader = 0.0; // 0 = full A, 1 = full B
    this.masterVolume = 0.92;

    // Cache of decoded buffers & analyses by track ID
    this.cache = new Map();

    // Library / crate
    this.library = [];
    this.queueCursor = 0;

    // AI Auto-DJ state
    this.autoMix = true;
    this.transition = null; // Active transition object
    this.pendingPreloadId = null;

    // Recorder
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.isRecording = false;

    this.listeners = new Set();
    this.logListeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onLog(fn) {
    this.logListeners.add(fn);
    return () => this.logListeners.delete(fn);
  }

  log(msg, type = 'info') {
    for (const fn of this.logListeners) fn({ msg, type, ts: Date.now() });
  }

  emitState() {
    for (const fn of this.listeners) fn(this);
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterBus = this.ctx.createGain();
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -1.5;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.recordDest = this.ctx.createMediaStreamDestination();

      this.masterBus.connect(this.limiter);
      this.limiter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.masterGain.connect(this.recordDest);

      this.decks.A.initNodes(this.ctx, this.masterBus);
      this.decks.B.initNodes(this.ctx, this.masterBus);
      this.setCrossfader(this.crossfader);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setMasterVolume(val) {
    this.masterVolume = clamp(val, 0, 1.2);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  setCrossfader(val) {
    this.crossfader = clamp(val, 0, 1);
    // Equal-power DJ crossfade curve
    const gainA = Math.cos(this.crossfader * Math.PI * 0.5);
    const gainB = Math.sin(this.crossfader * Math.PI * 0.5);
    this.decks.A.crossfadeGain = gainA;
    this.decks.B.crossfadeGain = gainB;
    if (this.ctx) {
      this.decks.A.applyStripParams(this.ctx.currentTime);
      this.decks.B.applyStripParams(this.ctx.currentTime);
    }
  }

  async loadAndAnalyzeTrack(trackMeta) {
    if (this.cache.has(trackMeta.id)) {
      return this.cache.get(trackMeta.id);
    }
    const ctx = this.ensureContext();
    this.log(`Decoding & pre-analyzing "${trackMeta.title}"...`, 'info');

    let arrayBuffer;
    if (trackMeta.file) {
      arrayBuffer = await trackMeta.file.arrayBuffer();
    } else {
      const resp = await fetch(trackMeta.url);
      if (!resp.ok) throw new Error(`Failed to fetch ${trackMeta.url} (${resp.status})`);
      arrayBuffer = await resp.arrayBuffer();
    }

    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const analysis = await analyzeAudioBuffer(audioBuffer, trackMeta);

    const entry = { buffer: audioBuffer, analysis, meta: { ...trackMeta, bpm: analysis.bpm, duration: analysis.duration } };
    this.cache.set(trackMeta.id, entry);

    // Update library item metadata with detected BPM & drops count
    const idx = this.library.findIndex((t) => t.id === trackMeta.id);
    if (idx >= 0) {
      this.library[idx] = {
        ...this.library[idx],
        bpm: analysis.bpm,
        duration: analysis.duration,
        dropsCount: analysis.drops.length,
        analyzed: true,
      };
    }

    this.log(
      `Ready: "${analysis.title}" · ${analysis.bpm.toFixed(1)} BPM · ${analysis.drops.length} drop cues detected`,
      'ok'
    );
    this.emitState();
    return entry;
  }

  async loadTrackToDeck(deckId, trackMeta) {
    const entry = await this.loadAndAnalyzeTrack(trackMeta);
    const deck = this.decks[deckId];
    deck.load(entry.buffer, entry.analysis, entry.meta);
    this.emitState();
    return entry;
  }

  /**
   * True Beatmatch + Phase Lock:
   * Matches targetDeck's BPM (with octave folding) and beat phase to sourceDeck.
   */
  syncDeck(targetId, sourceId = null) {
    const otherId = sourceId || (targetId === 'A' ? 'B' : 'A');
    const target = this.decks[targetId];
    const source = this.decks[otherId];
    if (!target.analysis || !source.analysis) return false;

    const rate = computeBeatmatchRate(target.analysis.bpm, source.effectiveBpm);
    target.setPlaybackRate(rate);
    target.synced = true;

    // Align beat phase if source is currently playing
    if (source.isPlaying) {
      const srcLook = sampleLookahead(source.analysis, source.currentTime);
      const targetPos = target.currentTime;
      const targetLook = sampleLookahead(target.analysis, targetPos);

      // Shortest signed phase delta in [-0.5, 0.5] beats
      let deltaBeats = srcLook.beatPhase - targetLook.beatPhase;
      if (deltaBeats > 0.5) deltaBeats -= 1;
      if (deltaBeats < -0.5) deltaBeats += 1;

      const alignedSec = clamp(
        targetPos + deltaBeats * target.analysis.beatDur,
        0,
        Math.max(0, target.duration - 0.1)
      );
      if (target.isPlaying) {
        target.play(alignedSec);
      } else {
        target.offsetSec = alignedSec;
      }
    }

    this.log(
      `Deck ${targetId} locked to Deck ${otherId} (${source.effectiveBpm.toFixed(1)} BPM · rate ${(rate * 100).toFixed(1)}%)`,
      'sync'
    );
    this.emitState();
    return true;
  }

  getActiveDeckId() {
    const a = this.decks.A;
    const b = this.decks.B;
    if (a.isPlaying && !b.isPlaying) return 'A';
    if (b.isPlaying && !a.isPlaying) return 'B';
    return this.crossfader <= 0.5 ? 'A' : 'B';
  }

  pickNextTrackMeta(excludeIds = []) {
    if (this.library.length === 0) return null;
    for (let i = 0; i < this.library.length; i++) {
      const candidate = this.library[(this.queueCursor + i) % this.library.length];
      if (!excludeIds.includes(candidate.id)) {
        this.queueCursor = (this.queueCursor + i + 1) % this.library.length;
        return candidate;
      }
    }
    return this.library[0];
  }

  /**
   * Launch an immediate AI-choreographed 8-bar beatmatched transition with Bar-5 bass swap.
   */
  async triggerMixNow() {
    if (this.transition) return;
    const fromId = this.getActiveDeckId();
    const toId = fromId === 'A' ? 'B' : 'A';
    const fromDeck = this.decks[fromId];
    const toDeck = this.decks[toId];

    if (!fromDeck.analysis) {
      // Nothing playing yet: load first track onto A and start
      const first = this.pickNextTrackMeta();
      if (!first) return;
      await this.loadTrackToDeck('A', first);
      this.setCrossfader(0);
      this.decks.A.play();
      return;
    }

    // Load next track onto standby deck if empty or same track
    if (!toDeck.analysis || toDeck.analysis.id === fromDeck.analysis.id) {
      const next = this.pickNextTrackMeta([fromDeck.analysis.id]);
      if (!next) return;
      await this.loadTrackToDeck(toId, next);
    }

    this.ensureContext();
    if (!fromDeck.isPlaying) {
      fromDeck.play();
    }

    // Match incoming BPM to outgoing BPM + align phase
    const startRate = computeBeatmatchRate(toDeck.analysis.bpm, fromDeck.effectiveBpm);
    toDeck.setPlaybackRate(startRate);
    toDeck.synced = true;

    // Schedule phase-locked start on the next beat
    const srcLook = sampleLookahead(fromDeck.analysis, fromDeck.currentTime);
    const beatRemainingSec = ((1 - srcLook.beatPhase) * fromDeck.analysis.beatDur) / fromDeck.playbackRate;
    const when = this.ctx.currentTime + (beatRemainingSec < 0.04 ? 0 : beatRemainingSec);

    // Prep incoming deck: lows cut for clean mix-in
    toDeck.setEq('low', -22);
    toDeck.setEq('mid', 0);
    toDeck.setEq('high', -2);
    toDeck.setFilter(0);
    toDeck.play(toDeck.analysis.mixInSec || toDeck.analysis.firstBeatSec || 0, when);

    const barDurSec = (fromDeck.analysis.beatDur * 4) / fromDeck.playbackRate;
    const transitionDur = clamp(barDurSec * 8, 8, 22);

    this.transition = {
      fromId,
      toId,
      startCtxTime: when,
      durationSec: transitionDur,
      startXf: this.crossfader,
      targetXf: toId === 'B' ? 1.0 : 0.0,
      startRate,
      targetRate: 1.0,
      bassSwapped: false,
      progress: 0,
    };

    this.log(
      `AI DJ mixing Deck ${fromId} → Deck ${toId} ("${toDeck.analysis.title}") · 8-bar beatmatch + bass swap`,
      'mix'
    );
    this.emitState();
  }

  /**
   * Called every animation frame to step active transitions & Auto-DJ preloading.
   */
  tick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Step active AI transition
    if (this.transition) {
      const tr = this.transition;
      const fromDeck = this.decks[tr.fromId];
      const toDeck = this.decks[tr.toId];

      if (now >= tr.startCtxTime) {
        const p = clamp((now - tr.startCtxTime) / tr.durationSec, 0, 1);
        tr.progress = p;

        // Smooth S-curve crossfader glide
        const ease = p * p * (3 - 2 * p);
        this.setCrossfader(tr.startXf + (tr.targetXf - tr.startXf) * ease);

        // Bar-5 (50%) Bass Swap + gentle outgoing HPF sweep
        if (p < 0.48) {
          toDeck.setEq('low', -22 + (p / 0.48) * 8);
          toDeck.setEq('high', -2 + (p / 0.48) * 2);
        } else {
          if (!tr.bassSwapped) {
            tr.bassSwapped = true;
            this.log(`Bar 5 downbeat · Bass swap → Deck ${tr.toId}`, 'sync');
          }
          const p2 = (p - 0.48) / 0.52;
          toDeck.setEq('low', -14 * (1 - p2));
          fromDeck.setEq('low', -22 * p2);
          fromDeck.setFilter(p2 * 0.48); // Smooth HPF exit sweep
        }

        // Smoothly glide tempo back toward incoming track's natural BPM in final third
        if (p > 0.65) {
          const tp = (p - 0.65) / 0.35;
          const nextRate = tr.startRate + (tr.targetRate - tr.startRate) * tp;
          toDeck.setPlaybackRate(nextRate);
        }

        if (p >= 1) {
          fromDeck.pause();
          fromDeck.setEq('low', 0);
          fromDeck.setEq('mid', 0);
          fromDeck.setEq('high', 0);
          fromDeck.setFilter(0);
          toDeck.setEq('low', 0);
          toDeck.setEq('high', 0);
          toDeck.setPlaybackRate(1.0);
          this.setCrossfader(tr.targetXf);
          this.transition = null;
          this.log(`Transition complete · Deck ${tr.toId} solo`, 'ok');
          this.emitState();
        }
      }
      return;
    }

    // Auto-DJ lookahead watcher: pre-load standby deck and trigger mix at mixOutSec
    if (this.autoMix) {
      const activeId = this.getActiveDeckId();
      const idleId = activeId === 'A' ? 'B' : 'A';
      const activeDeck = this.decks[activeId];
      const idleDeck = this.decks[idleId];

      if (activeDeck.isPlaying && activeDeck.analysis) {
        const remainingToMixOut = activeDeck.analysis.mixOutSec - activeDeck.currentTime;

        // Pre-load & analyze next track ~15s ahead of mix-out
        if (
          remainingToMixOut < 16 &&
          remainingToMixOut > 1 &&
          (!idleDeck.analysis || idleDeck.analysis.id === activeDeck.analysis.id) &&
          !this.pendingPreloadId
        ) {
          const nextMeta = this.pickNextTrackMeta([activeDeck.analysis.id]);
          if (nextMeta) {
            this.pendingPreloadId = nextMeta.id;
            this.loadTrackToDeck(idleId, nextMeta).finally(() => {
              this.pendingPreloadId = null;
            });
          }
        }

        // Fire transition cleanly at mix-out cue
        if (remainingToMixOut <= 0.15 && activeDeck.duration > 18) {
          this.triggerMixNow();
        }
      }
    }
  }

  /**
   * Compute blended lookahead + live-FFT frame telemetry for the VJ WebGL2 Stage.
   */
  getVisualTelemetry(activeMoodOverride = null) {
    const deckA = this.decks.A;
    const deckB = this.decks.B;

    const lookA = deckA.isPlaying && deckA.analysis ? sampleLookahead(deckA.analysis, deckA.currentTime) : null;
    const lookB = deckB.isPlaying && deckB.analysis ? sampleLookahead(deckB.analysis, deckB.currentTime) : null;

    const wA = deckA.isPlaying ? deckA.crossfadeGain * deckA.fader : 0;
    const wB = deckB.isPlaying ? deckB.crossfadeGain * deckB.fader : 0;
    const wSum = wA + wB;

    let low = 0;
    let mid = 0;
    let high = 0;
    let energy = 0;
    let energyAhead = 0;
    let beatPhase = 0;
    let barPhase = 0;
    let buildupTension = 0;
    let dropImpact = 0;
    let nextDropInBars = -1;
    let bpm = 120;
    let playing = wSum > 0.001;

    if (wSum > 0.001) {
      const nA = wA / wSum;
      const nB = wB / wSum;

      if (lookA) {
        const lowMulA = Math.pow(10, deckA.eqLow / 24);
        low += lookA.low * nA * lowMulA;
        mid += lookA.mid * nA;
        high += lookA.high * nA;
        energy += lookA.energy * nA;
        energyAhead += lookA.energyAhead * nA;
        buildupTension = Math.max(buildupTension, lookA.buildupTension * nA);
        dropImpact = Math.max(dropImpact, lookA.dropImpact * nA);
      }
      if (lookB) {
        const lowMulB = Math.pow(10, deckB.eqLow / 24);
        low += lookB.low * nB * lowMulB;
        mid += lookB.mid * nB;
        high += lookB.high * nB;
        energy += lookB.energy * nB;
        energyAhead += lookB.energyAhead * nB;
        buildupTension = Math.max(buildupTension, lookB.buildupTension * nB);
        dropImpact = Math.max(dropImpact, lookB.dropImpact * nB);
      }

      const dominant = nA >= nB ? deckA : deckB;
      const domLook = nA >= nB ? lookA : lookB;
      if (domLook) {
        beatPhase = domLook.beatPhase;
        barPhase = domLook.barPhase;
        nextDropInBars = domLook.nextDropInBars;
        bpm = dominant.effectiveBpm;
      }
    }

    // Blend in subtle live master FFT micro-punch for crisp snare/hi-hat sparkle
    if (this.analyser && this.freqData && playing) {
      this.analyser.getByteFrequencyData(this.freqData);
      let liveLow = 0;
      let liveHigh = 0;
      for (let i = 1; i < 10; i++) liveLow += this.freqData[i];
      for (let i = 45; i < 120; i++) liveHigh += this.freqData[i];
      liveLow /= 9 * 255;
      liveHigh /= 75 * 255;
      low = clamp(low * 0.65 + liveLow * 0.55, 0, 1.3);
      high = clamp(high * 0.65 + liveHigh * 0.65, 0, 1.3);
    }

    const moodA = activeMoodOverride || deckA.analysis?.mood || 'solaris';
    const moodB = activeMoodOverride || deckB.analysis?.mood || moodA;
    const moodMix = activeMoodOverride ? 0 : wSum > 0.001 ? wB / wSum : 0;

    const dominantDeck = wA >= wB ? deckA : deckB;

    return {
      playing,
      bpm,
      low: clamp(low, 0, 1.4),
      mid: clamp(mid, 0, 1.4),
      high: clamp(high, 0, 1.4),
      energy: clamp(energy, 0, 1.4),
      energyAhead: clamp(energyAhead, 0, 1.4),
      beatPhase,
      barPhase,
      buildupTension: clamp(buildupTension, 0, 1),
      dropImpact: clamp(dropImpact, 0, 1),
      nextDropInBars,
      moodA,
      moodB,
      moodMix,
      transitionProgress: this.transition ? this.transition.progress : 0,
      nowPlayingTitle: dominantDeck.analysis?.title || '',
      nowPlayingArtist: dominantDeck.analysis?.artist || '',
    };
  }

  /**
   * Record the master DJ mix cleanly from Web Audio into a downloadable .webm file.
   */
  toggleRecording() {
    this.ensureContext();
    if (this.isRecording && this.mediaRecorder) {
      this.mediaRecorder.stop();
      this.isRecording = false;
      this.emitState();
      return false;
    }

    if (typeof MediaRecorder === 'undefined') {
      this.log('MediaRecorder is unavailable in this browser.', 'warn');
      return false;
    }

    this.recordedChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    const recorder = new MediaRecorder(this.recordDest.stream, { mimeType });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recordedChunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(this.recordedChunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aura-dj-set-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.log('Mix recording saved (.webm)', 'ok');
    };

    recorder.start(250);
    this.mediaRecorder = recorder;
    this.isRecording = true;
    this.log('Recording live master mix...', 'mix');
    this.emitState();
    return true;
  }
}
