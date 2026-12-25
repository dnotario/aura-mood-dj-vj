import { createSyncChannel } from './sync/channel.js';
import { StageRenderer } from './visuals/stageRenderer.js';
import { LiveVideoFeed } from './visuals/liveVideo.js';
import { getMoodById } from './visuals/moods.js';

const canvas = document.getElementById('stage-canvas');
const overlay = document.getElementById('stage-overlay');
const led = document.getElementById('stage-led');
const statusText = document.getElementById('stage-status-text');
const fsBtn = document.getElementById('stage-fs-btn');
const toast = document.getElementById('stage-toast');
const toastTitle = document.getElementById('stage-toast-title');
const toastSub = document.getElementById('stage-toast-sub');

const renderer = new StageRenderer(canvas);
const videoFeed = new LiveVideoFeed();
renderer.setVideoFeed(videoFeed);

let linked = false;
let lastPacketMs = 0;
let lastTrackTitle = '';
let hideOverlayTimer = null;
let hideToastTimer = null;
let showTrackToasts = true;

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function revealOverlayTemporarily() {
  document.body.classList.add('cursor-visible');
  overlay.classList.remove('hidden');
  clearTimeout(hideOverlayTimer);
  hideOverlayTimer = setTimeout(() => {
    if (linked) {
      overlay.classList.add('hidden');
      document.body.classList.remove('cursor-visible');
    }
  }, 2600);
}

function showTrackBanner(title, artist, moodId) {
  if (!showTrackToasts || !title) return;
  const mood = getMoodById(moodId);
  toastTitle.textContent = title;
  toastSub.textContent = `${artist || 'Public Domain'} · ${mood.name}`;
  toast.classList.remove('hidden');
  clearTimeout(hideToastTimer);
  hideToastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 4200);
}

const channel = createSyncChannel('stage', async (msg) => {
  if (msg.type === 'frame') {
    lastPacketMs = performance.now();
    if (!linked) {
      linked = true;
      led.className = 'led on-green';
      statusText.textContent = 'LINKED TO CONTROLLER · PRESS F FOR FULLSCREEN';
      revealOverlayTemporarily();
    }
    if (msg.controls?.showToasts !== undefined) {
      showTrackToasts = msg.controls.showToasts;
    }
    renderer.updateTarget(msg.telemetry, msg.controls);

    if (msg.telemetry?.nowPlayingTitle && msg.telemetry.nowPlayingTitle !== lastTrackTitle) {
      lastTrackTitle = msg.telemetry.nowPlayingTitle;
      showTrackBanner(
        msg.telemetry.nowPlayingTitle,
        msg.telemetry.nowPlayingArtist,
        msg.telemetry.moodA
      );
    }
  } else if (msg.type === 'video-control') {
    try {
      if (msg.mode === 'off') {
        videoFeed.stop();
      } else if (msg.mode === 'camera') {
        await videoFeed.startCamera();
      } else if (msg.mode === 'file' && msg.blob) {
        await videoFeed.startBlob(msg.blob, msg.name || 'Video Loop');
      }
    } catch {
      // Fallback: Controller will still mirror frames if camera permission wasn't shared
    }
  } else if (msg.type === 'video-frame' && msg.bitmap) {
    // Only use mirrored screen/camera frames if Stage doesn't have its own native stream
    if (videoFeed.mode === 'off' || videoFeed.mode === 'mirror') {
      videoFeed.setExternalFrame(msg.bitmap, msg.label || 'Live Video');
    } else {
      try {
        msg.bitmap.close();
      } catch {
        // ignore
      }
    }
  } else if (msg.type === 'controller-ping') {
    channel.post('stage-hello', { fullscreen: Boolean(document.fullscreenElement) });
  }
});

channel.post('stage-hello', { fullscreen: false });
const helloInterval = setInterval(() => {
  if (!linked || performance.now() - lastPacketMs > 3000) {
    channel.post('stage-hello', { fullscreen: Boolean(document.fullscreenElement) });
  }
}, 1200);

window.addEventListener('beforeunload', () => {
  clearInterval(helloInterval);
  videoFeed.stop();
  channel.post('stage-bye');
  channel.close();
});

window.addEventListener('resize', () => renderer.resize(2));
window.addEventListener('mousemove', revealOverlayTemporarily);
canvas.addEventListener('dblclick', toggleFullscreen);
fsBtn.addEventListener('click', toggleFullscreen);

window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    toggleFullscreen();
  }
});

document.addEventListener('fullscreenchange', () => {
  fsBtn.textContent = document.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen';
  revealOverlayTemporarily();
});

function frame(now) {
  if (!linked || now - lastPacketMs > 1800) {
    if (linked && now - lastPacketMs > 2500) {
      linked = false;
      led.className = 'led on-amber';
      statusText.textContent = 'CONTROLLER DISCONNECTED · STANDBY DRIFT';
      overlay.classList.remove('hidden');
      document.body.classList.add('cursor-visible');
    }
    const t = now / 1000;
    renderer.updateTarget(
      {
        low: 0.14 + 0.08 * Math.sin(t * 0.8),
        mid: 0.12 + 0.06 * Math.cos(t * 0.5),
        high: 0.08,
        energy: 0.15,
        energyAhead: 0.15,
        beatPhase: (t * 0.5) % 1,
        barPhase: (t * 0.125) % 1,
        buildupTension: 0,
        dropImpact: 0,
        moodA: 'solaris',
        moodB: 'solaris',
        moodMix: 0,
      },
      { intensity: 0.82, speed: 0.65, reactivity: 0.7 }
    );
  }

  renderer.resize(2);
  renderer.render(now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
