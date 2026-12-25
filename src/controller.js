import { DJEngine } from './audio/djEngine.js';
import { createSyncChannel } from './sync/channel.js';
import { MOODS, getMoodById } from './visuals/moods.js';
import { StageRenderer } from './visuals/stageRenderer.js';
import { WaveformView } from './ui/waveformCanvas.js';

const engine = new DJEngine();

// --- DOM Elements ---
const previewWrap = document.getElementById('preview-wrap');
const previewCanvas = document.getElementById('preview-canvas');
const previewRenderer = new StageRenderer(previewCanvas);

const btnPopoutStage = document.getElementById('btn-popout-stage');
const stageLinkLed = document.getElementById('stage-link-led');
const stageLinkLabel = document.getElementById('stage-link-label');
const btnFullscreenHere = document.getElementById('btn-fullscreen-here');
const btnAutoMix = document.getElementById('btn-automix');
const btnMixNow = document.getElementById('btn-mix-now');
const btnRecord = document.getElementById('btn-record');
const recLed = document.getElementById('rec-led');
const masterVol = document.getElementById('master-vol');
const masterVolVal = document.getElementById('master-vol-val');

const hudMood = document.getElementById('hud-mood');
const hudLookahead = document.getElementById('hud-lookahead');
const hudNowPlaying = document.getElementById('hud-now-playing');
const meterLow = document.getElementById('meter-low');
const meterMid = document.getElementById('meter-mid');
const meterHigh = document.getElementById('meter-high');

const crossfaderEl = document.getElementById('crossfader');
const xfStatus = document.getElementById('xf-status');
const xfSnapA = document.getElementById('xf-snap-a');
const xfSnapB = document.getElementById('xf-snap-b');

const moodListEl = document.getElementById('mood-list');
const btnAutoMood = document.getElementById('btn-auto-mood');
const vjIntensity = document.getElementById('vj-intensity');
const vjSpeed = document.getElementById('vj-speed');
const vjReact = document.getElementById('vj-react');
const vjIntV = document.getElementById('vj-int-v');
const vjSpdV = document.getElementById('vj-spd-v');
const vjRctV = document.getElementById('vj-rct-v');

const crateListEl = document.getElementById('crate-list');
const dropzoneEl = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const btnAddFiles = document.getElementById('btn-add-files');
const btnOpenFolder = document.getElementById('btn-open-folder');
const statusLogEl = document.getElementById('status-log');

// --- VJ State ---
let autoMood = true;
let manualMoodId = 'solaris';
let stageWindowRef = null;
let stageConnected = false;
let lastStageHelloMs = 0;

const vjControls = {
  intensity: 0.88,
  speed: 1.0,
  reactivity: 0.92,
  fxFlash: false,
  fxWarp: false,
  fxMirror: false,
  fxSolarize: false,
  fxFreeze: false,
  showToasts: true,
};

// --- BroadcastChannel Sync to Second-Window Stage ---
const channel = createSyncChannel('controller', (msg) => {
  if (msg.type === 'stage-hello') {
    stageConnected = true;
    lastStageHelloMs = performance.now();
    updateStageLinkUI();
  } else if (msg.type === 'stage-bye') {
    stageConnected = false;
    updateStageLinkUI();
  }
});

// Ping any already-open Stage window on load
channel.post('controller-ping');

function updateStageLinkUI() {
  if (stageConnected) {
    stageLinkLed.className = 'led on-green';
    stageLinkLabel.textContent = 'Stage Linked (Focus)';
  } else {
    stageLinkLed.className = 'led';
    stageLinkLabel.textContent = 'Pop Out Stage Window';
  }
}

btnPopoutStage.addEventListener('click', () => {
  if (stageWindowRef && !stageWindowRef.closed) {
    stageWindowRef.focus();
    return;
  }
  stageWindowRef = window.open(
    './stage.html',
    'aura-stage-window',
    'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no'
  );
  if (!stageWindowRef) {
    engine.log('Popup blocked by browser — allow popups or open stage.html in a second tab.', 'warn');
  } else {
    engine.log('Stage output window launched — drag to second monitor & press F for Fullscreen.', 'ok');
  }
});

btnFullscreenHere.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    previewWrap.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

// --- Deck UI Binding ---
function bindDeckUI(id, accent) {
  const prefix = `deck${id}`;
  const ui = {
    title: document.getElementById(`${prefix}-title`),
    meta: document.getElementById(`${prefix}-meta`),
    bpm: document.getElementById(`${prefix}-bpm`),
    time: document.getElementById(`${prefix}-time`),
    drop: document.getElementById(`${prefix}-drop`),
    play: document.getElementById(`${prefix}-play`),
    sync: document.getElementById(`${prefix}-sync`),
    back4: document.getElementById(`${prefix}-back4`),
    fwd4: document.getElementById(`${prefix}-fwd4`),
    nudgeL: document.getElementById(`${prefix}-nudge-l`),
    nudgeR: document.getElementById(`${prefix}-nudge-r`),
    low: document.getElementById(`${prefix}-low`),
    mid: document.getElementById(`${prefix}-mid`),
    high: document.getElementById(`${prefix}-high`),
    flt: document.getElementById(`${prefix}-flt`),
    rate: document.getElementById(`${prefix}-rate`),
    fader: document.getElementById(`${prefix}-fader`),
    lowV: document.getElementById(`${prefix}-low-v`),
    midV: document.getElementById(`${prefix}-mid-v`),
    highV: document.getElementById(`${prefix}-high-v`),
    fltV: document.getElementById(`${prefix}-flt-v`),
    rateV: document.getElementById(`${prefix}-rate-v`),
    faderV: document.getElementById(`${prefix}-fader-v`),
    wave: new WaveformView(document.getElementById(`${prefix}-wave`), accent, (sec) => {
      engine.decks[id].seek(sec);
    }),
  };

  ui.play.addEventListener('click', async () => {
    const deck = engine.decks[id];
    if (!deck.analysis) {
      const next = engine.pickNextTrackMeta();
      if (next) await engine.loadTrackToDeck(id, next);
    }
    if (deck.isPlaying) {
      deck.pause();
    } else {
      deck.play();
    }
  });

  ui.sync.addEventListener('click', () => {
    engine.syncDeck(id);
  });

  ui.back4.addEventListener('click', () => engine.decks[id].jumpBars(-4));
  ui.fwd4.addEventListener('click', () => engine.decks[id].jumpBars(4));
  ui.nudgeL.addEventListener('click', () => engine.decks[id].nudgeMs(-25));
  ui.nudgeR.addEventListener('click', () => engine.decks[id].nudgeMs(25));

  ui.low.addEventListener('input', () => {
    const v = parseFloat(ui.low.value);
    engine.decks[id].setEq('low', v);
    ui.lowV.textContent = `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`;
  });
  ui.low.addEventListener('dblclick', () => {
    ui.low.value = '0';
    ui.low.dispatchEvent(new Event('input'));
  });

  ui.mid.addEventListener('input', () => {
    const v = parseFloat(ui.mid.value);
    engine.decks[id].setEq('mid', v);
    ui.midV.textContent = `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`;
  });
  ui.mid.addEventListener('dblclick', () => {
    ui.mid.value = '0';
    ui.mid.dispatchEvent(new Event('input'));
  });

  ui.high.addEventListener('input', () => {
    const v = parseFloat(ui.high.value);
    engine.decks[id].setEq('high', v);
    ui.highV.textContent = `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`;
  });
  ui.high.addEventListener('dblclick', () => {
    ui.high.value = '0';
    ui.high.dispatchEvent(new Event('input'));
  });

  ui.flt.addEventListener('input', () => {
    const v = parseFloat(ui.flt.value);
    engine.decks[id].setFilter(v);
    ui.fltV.textContent = Math.abs(v) < 0.03 ? 'OFF' : v < 0 ? `LP ${Math.round(-v * 100)}` : `HP ${Math.round(v * 100)}`;
  });
  ui.flt.addEventListener('dblclick', () => {
    ui.flt.value = '0';
    ui.flt.dispatchEvent(new Event('input'));
  });

  ui.rate.addEventListener('input', () => {
    const v = parseFloat(ui.rate.value);
    engine.decks[id].setPlaybackRate(v);
    engine.decks[id].synced = false;
    ui.rateV.textContent = `${(v * 100).toFixed(1)}%`;
  });
  ui.rate.addEventListener('dblclick', () => {
    ui.rate.value = '1';
    ui.rate.dispatchEvent(new Event('input'));
  });

  ui.fader.addEventListener('input', () => {
    const v = parseFloat(ui.fader.value);
    engine.decks[id].setFader(v);
    ui.faderV.textContent = `${Math.round(v * 100)}%`;
  });

  return ui;
}

const deckUIs = {
  A: bindDeckUI('A', '#f59e0b'),
  B: bindDeckUI('B', '#2dd4bf'),
};

// --- Mixer Controls ---
crossfaderEl.addEventListener('input', () => {
  engine.transition = null; // Manual override cancels auto-transition
  engine.setCrossfader(parseFloat(crossfaderEl.value));
});
xfSnapA.addEventListener('click', () => {
  engine.transition = null;
  engine.setCrossfader(0);
  crossfaderEl.value = '0';
});
xfSnapB.addEventListener('click', () => {
  engine.transition = null;
  engine.setCrossfader(1);
  crossfaderEl.value = '1';
});

masterVol.addEventListener('input', () => {
  const v = parseFloat(masterVol.value);
  engine.setMasterVolume(v);
  masterVolVal.textContent = `${Math.round(v * 100)}%`;
});

btnAutoMix.addEventListener('click', () => {
  engine.autoMix = !engine.autoMix;
  btnAutoMix.textContent = `AI Auto-Mix: ${engine.autoMix ? 'ON' : 'OFF'}`;
  btnAutoMix.classList.toggle('btn-active', engine.autoMix);
});

btnMixNow.addEventListener('click', () => {
  engine.triggerMixNow();
});

btnRecord.addEventListener('click', () => {
  const on = engine.toggleRecording();
  btnRecord.classList.toggle('btn-rec-on', on);
  recLed.className = on ? 'led on-coral' : 'led';
});

// --- Mood Worlds UI ---
function renderMoodList() {
  moodListEl.innerHTML = '';
  for (const mood of MOODS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mood-btn${!autoMood && manualMoodId === mood.id ? ' selected' : ''}`;
    btn.dataset.mood = mood.id;
    btn.innerHTML = `
      <div>
        <div class="mood-name">${mood.name}</div>
        <div class="mood-vibe">${mood.vibe}</div>
      </div>
      <div class="mood-swatches">
        ${mood.swatch.map((c) => `<span style="background:${c}"></span>`).join('')}
      </div>
    `;
    btn.addEventListener('click', () => {
      autoMood = false;
      manualMoodId = mood.id;
      btnAutoMood.classList.remove('btn-active');
      renderMoodList();
      engine.log(`Mood world locked to "${mood.name}"`, 'info');
    });
    moodListEl.appendChild(btn);
  }
}

btnAutoMood.addEventListener('click', () => {
  autoMood = !autoMood;
  btnAutoMood.classList.toggle('btn-active', autoMood);
  renderMoodList();
});

vjIntensity.addEventListener('input', () => {
  vjControls.intensity = parseFloat(vjIntensity.value);
  vjIntV.textContent = `${Math.round(vjControls.intensity * 100)}%`;
});
vjSpeed.addEventListener('input', () => {
  vjControls.speed = parseFloat(vjSpeed.value);
  vjSpdV.textContent = `${vjControls.speed.toFixed(1)}x`;
});
vjReact.addEventListener('input', () => {
  vjControls.reactivity = parseFloat(vjReact.value);
  vjRctV.textContent = `${Math.round(vjControls.reactivity * 100)}%`;
});

// Momentary FX Pads
const fxPadButtons = Array.from(document.querySelectorAll('.fx-pad'));
function setFx(name, active) {
  vjControls[name] = active;
  for (const b of fxPadButtons) {
    if (b.dataset.fx === name) b.classList.toggle('active', active);
  }
}
for (const btn of fxPadButtons) {
  const fx = btn.dataset.fx;
  btn.addEventListener('pointerdown', (e) => {
    btn.setPointerCapture(e.pointerId);
    setFx(fx, true);
  });
  const release = () => setFx(fx, false);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
}

// --- Crate & Local Audio File Loader ---
function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function renderCrate() {
  crateListEl.innerHTML = '';
  for (const track of engine.library) {
    const row = document.createElement('div');
    row.className = 'crate-row';
    const bpmText = track.bpm ? `${track.bpm.toFixed(1)} BPM` : track.tag || 'CC0';
    const dropsText = track.dropsCount !== undefined ? ` · ${track.dropsCount} drops` : '';
    const moodName = getMoodById(track.mood).name;

    row.innerHTML = `
      <div class="crate-info">
        <div class="crate-title">${track.title}</div>
        <div class="crate-sub">${track.artist} · ${bpmText}${dropsText} · ${moodName}</div>
      </div>
      <div class="crate-actions">
        <button class="btn btn-sm load-a" type="button">A</button>
        <button class="btn btn-sm load-b" type="button">B</button>
      </div>
    `;
    row.querySelector('.load-a').addEventListener('click', () => engine.loadTrackToDeck('A', track));
    row.querySelector('.load-b').addEventListener('click', () => engine.loadTrackToDeck('B', track));
    crateListEl.appendChild(row);
  }
}

async function ingestLocalFiles(files) {
  const audioFiles = Array.from(files).filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(f.name));
  if (audioFiles.length === 0) return;

  let firstAdded = null;
  for (const file of audioFiles) {
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    const meta = {
      id: `local-${file.name}-${file.size}-${Date.now()}`,
      title: cleanTitle,
      artist: 'Local Audio',
      license: 'Local File',
      file,
      mood: MOODS[engine.library.length % MOODS.length].id,
      tag: 'Local',
    };
    engine.library.unshift(meta);
    if (!firstAdded) firstAdded = meta;
  }

  renderCrate();
  engine.log(`Added ${audioFiles.length} local file(s) to crate — pre-analyzing first track...`, 'ok');

  if (firstAdded) {
    const targetDeck = !engine.decks.A.isPlaying ? 'A' : !engine.decks.B.isPlaying ? 'B' : 'B';
    await engine.loadTrackToDeck(targetDeck, firstAdded);
  }
}

btnAddFiles.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  if (fileInput.files?.length) ingestLocalFiles(fileInput.files);
  fileInput.value = '';
});

btnOpenFolder.addEventListener('click', async () => {
  if (typeof window.showDirectoryPicker !== 'function') {
    fileInput.click();
    return;
  }
  try {
    const dirHandle = await window.showDirectoryPicker();
    const collected = [];
    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file' && /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(entry.name)) {
        collected.push(await entry.getFile());
      }
    }
    if (collected.length) {
      await ingestLocalFiles(collected);
    } else {
      engine.log('No supported audio files found in that folder.', 'warn');
    }
  } catch {
    // User cancelled picker
  }
});

dropzoneEl.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzoneEl.classList.add('dragover');
});
dropzoneEl.addEventListener('dragleave', () => dropzoneEl.classList.remove('dragover'));
dropzoneEl.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzoneEl.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) ingestLocalFiles(e.dataTransfer.files);
});

// --- Keyboard Shortcuts ---
const FX_KEY_MAP = { q: 'fxFlash', w: 'fxWarp', e: 'fxMirror', r: 'fxSolarize', t: 'fxFreeze' };
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const key = e.key.toLowerCase();
  if (FX_KEY_MAP[key]) {
    setFx(FX_KEY_MAP[key], true);
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    const active = engine.decks[engine.getActiveDeckId()];
    if (active.isPlaying) active.pause();
    else deckUIs[engine.getActiveDeckId()].play.click();
  } else if (key === 'm') {
    engine.triggerMixNow();
  } else if (key >= '1' && key <= '5') {
    const mood = MOODS[parseInt(key, 10) - 1];
    if (mood) {
      autoMood = false;
      manualMoodId = mood.id;
      btnAutoMood.classList.remove('btn-active');
      renderMoodList();
    }
  } else if (key === '0') {
    autoMood = true;
    btnAutoMood.classList.add('btn-active');
    renderMoodList();
  }
});
window.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  if (FX_KEY_MAP[key]) setFx(FX_KEY_MAP[key], false);
});

// --- Engine State Sync to Booth UI ---
function syncBoothUI() {
  for (const id of ['A', 'B']) {
    const deck = engine.decks[id];
    const ui = deckUIs[id];
    ui.wave.setAnalysis(deck.analysis);

    if (deck.analysis) {
      ui.title.textContent = deck.analysis.title;
      ui.meta.textContent = `${deck.analysis.artist} · ${deck.analysis.drops.length} drops · ${getMoodById(deck.analysis.mood).name}`;
      ui.bpm.textContent = deck.effectiveBpm.toFixed(1);
    } else {
      ui.title.textContent = id === 'A' ? 'Ready to Load' : 'Standby';
      ui.meta.textContent = 'Select a public domain track or drop files';
      ui.bpm.textContent = '---.-';
    }

    ui.play.textContent = deck.isPlaying ? 'Pause' : 'Play';
    ui.sync.classList.toggle('btn-active', deck.synced);
  }
  renderCrate();
}

engine.onChange(syncBoothUI);
engine.onLog(({ msg }) => {
  statusLogEl.textContent = msg;
});

// --- Main 60fps Booth + Lookahead Broadcast Loop ---
function frame(now) {
  engine.tick();

  // Keep sliders synchronized during automated transitions
  if (engine.transition) {
    crossfaderEl.value = engine.crossfader.toFixed(3);
    const pct = Math.round(engine.transition.progress * 100);
    xfStatus.textContent = `AI BEATMATCH MIXING · ${pct}%${engine.transition.bassSwapped ? ' · BASS SWAPPED' : ''}`;
    for (const id of ['A', 'B']) {
      const d = engine.decks[id];
      const ui = deckUIs[id];
      ui.low.value = d.eqLow.toFixed(1);
      ui.lowV.textContent = `${d.eqLow > 0 ? '+' : ''}${d.eqLow.toFixed(0)}dB`;
      ui.flt.value = d.filterNorm.toFixed(2);
      ui.fltV.textContent = Math.abs(d.filterNorm) < 0.03 ? 'OFF' : `HP ${Math.round(d.filterNorm * 100)}`;
      ui.rate.value = d.playbackRate.toFixed(3);
      ui.rateV.textContent = `${(d.playbackRate * 100).toFixed(1)}%`;
    }
  } else {
    xfStatus.textContent = 'CROSSFADER · EQUAL POWER';
  }

  // Update Deck waveforms & timers
  for (const id of ['A', 'B']) {
    const deck = engine.decks[id];
    const ui = deckUIs[id];
    const cur = deck.currentTime;
    ui.wave.draw(cur, deck.isPlaying);
    ui.time.textContent = `${formatTime(cur)} / ${formatTime(deck.duration)}`;
    if (deck.analysis) {
      ui.bpm.textContent = deck.effectiveBpm.toFixed(1);
    }
  }

  // Compute blended lookahead visual telemetry
  const telemetry = engine.getVisualTelemetry(autoMood ? null : manualMoodId);

  // If idle, gently animate ambient preview so canvas feels alive
  const visualPacket = telemetry.playing
    ? telemetry
    : {
        ...telemetry,
        low: 0.14 + 0.08 * Math.sin(now / 900),
        mid: 0.12 + 0.06 * Math.cos(now / 1200),
        high: 0.09,
        energy: 0.16,
        energyAhead: 0.16,
        beatPhase: ((now / 1000) * 0.5) % 1,
        barPhase: ((now / 1000) * 0.125) % 1,
        moodA: autoMood ? engine.decks.A.analysis?.mood || 'solaris' : manualMoodId,
        moodB: autoMood ? engine.decks.B.analysis?.mood || 'solaris' : manualMoodId,
        moodMix: 0,
      };

  // Render inline mirror preview
  previewRenderer.resize(1.5);
  previewRenderer.updateTarget(visualPacket, vjControls);
  previewRenderer.render(now);

  // Broadcast 60fps frame packet to Stage window
  channel.post('frame', { telemetry: visualPacket, controls: vjControls });

  // Update HUD chips & meters
  const moodObj = getMoodById(visualPacket.moodA);
  hudMood.textContent = `STAGE · ${moodObj.name.toUpperCase()}${visualPacket.moodMix > 0.05 ? ' ⇄ ' + getMoodById(visualPacket.moodB).name.toUpperCase() : ''}`;

  if (telemetry.playing && telemetry.nextDropInBars >= 0 && telemetry.nextDropInBars <= 8) {
    hudLookahead.textContent =
      telemetry.buildupTension > 0.05
        ? `BUILDUP ${Math.round(telemetry.buildupTension * 100)}% · DROP IN ${telemetry.nextDropInBars.toFixed(1)} BARS`
        : `DROP IN ${telemetry.nextDropInBars.toFixed(1)} BARS`;
    hudLookahead.classList.add('drop-alert');
  } else if (telemetry.dropImpact > 0.25) {
    hudLookahead.textContent = 'DROP IMPACT';
    hudLookahead.classList.add('drop-alert');
  } else if (telemetry.playing) {
    hudLookahead.textContent = `SYNC ${telemetry.bpm.toFixed(1)} BPM · LOOKAHEAD LOCKED`;
    hudLookahead.classList.remove('drop-alert');
  } else {
    hudLookahead.textContent = 'LOOKAHEAD STANDBY';
    hudLookahead.classList.remove('drop-alert');
  }

  if (telemetry.nowPlayingTitle) {
    hudNowPlaying.textContent = `${telemetry.nowPlayingTitle} — ${telemetry.nowPlayingArtist}`;
  }

  meterLow.style.transform = `scaleY(${Math.max(0.12, Math.min(1, visualPacket.low))})`;
  meterMid.style.transform = `scaleY(${Math.max(0.12, Math.min(1, visualPacket.mid))})`;
  meterHigh.style.transform = `scaleY(${Math.max(0.12, Math.min(1, visualPacket.high))})`;

  // Track if stage window closed
  if (stageWindowRef && stageWindowRef.closed && stageConnected) {
    stageConnected = false;
    updateStageLinkUI();
  }

  requestAnimationFrame(frame);
}

// --- Boot: Load Public Domain CC0 Manifest & Preload Deck A + B ---
async function boot() {
  renderMoodList();
  try {
    const resp = await fetch('./tracks/manifest.json');
    const data = await resp.json();
    engine.library = data.tracks || [];
    renderCrate();

    if (engine.library.length >= 1) {
      // Load Track 1 onto Deck A and Track 2 onto Deck B ahead of time
      // Note: AudioContext can decodeAudioData on load even while suspended!
      await engine.loadTrackToDeck('A', engine.library[0]);
      engine.queueCursor = 1;
      if (engine.library.length >= 2) {
        await engine.loadTrackToDeck('B', engine.library[1]);
        engine.queueCursor = 2 % engine.library.length;
      }
      engine.log('Deck A & Deck B pre-analyzed ahead of playback. Click Play or Pop Out Stage Window!', 'ok');
    }
  } catch (err) {
    engine.log(`Could not load starter manifest: ${err.message}`, 'warn');
  }
}

boot();
requestAnimationFrame(frame);
