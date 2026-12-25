/**
 * High-DPI RGB Lookahead Waveform canvas for DJ decks.
 * Renders frequency-colored waveform bars, beat/bar ticks, buildup zones,
 * drop markers, mix-in/mix-out cues, and a live lookahead scanner beam.
 */

export class WaveformView {
  constructor(canvas, deckAccent, onSeek) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.accent = deckAccent; // '#f59e0b' (A) or '#2dd4bf' (B)
    this.onSeek = onSeek;
    this.analysis = null;
    this.dragging = false;

    this.bindEvents();
  }

  bindEvents() {
    const seekFromEvent = (e) => {
      if (!this.analysis) return;
      const rect = this.canvas.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      this.onSeek(frac * this.analysis.duration);
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.canvas.setPointerCapture(e.pointerId);
      seekFromEvent(e);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.dragging) seekFromEvent(e);
    });
    this.canvas.addEventListener('pointerup', () => {
      this.dragging = false;
    });
  }

  setAnalysis(analysis) {
    this.analysis = analysis;
  }

  draw(currentSec, isPlaying) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // Subtle recessed dark trough
    ctx.fillStyle = '#0c0e12';
    ctx.fillRect(0, 0, w, h);

    // Center zero-line
    const midY = h * 0.52;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (!this.analysis) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = `${11 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DROP AUDIO OR LOAD TRACK FROM CRATE', w / 2, h / 2);
      return;
    }

    const { waveform, duration, bars, buildups, drops, mixInSec, mixOutSec } = this.analysis;
    const xOf = (sec) => (sec / Math.max(0.01, duration)) * w;

    // 1. Buildup lookahead zones
    for (const b of buildups) {
      const x0 = xOf(b.start);
      const x1 = xOf(b.end);
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, 'rgba(249, 115, 22, 0.02)');
      grad.addColorStop(1, 'rgba(251, 113, 133, 0.24)');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
    }

    // 2. Live lookahead scanner beam (+4s ahead of playhead)
    const playX = xOf(currentSec);
    if (isPlaying || currentSec > 0) {
      const lookX = xOf(Math.min(duration, currentSec + 4.5));
      const beam = ctx.createLinearGradient(playX, 0, lookX, 0);
      beam.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      beam.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = beam;
      ctx.fillRect(playX, 0, Math.max(4, lookX - playX), h);
    }

    // 3. Subtle phrase bar ticks (every 4 bars)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = dpr;
    for (let i = 0; i < bars.length; i += 4) {
      const bx = xOf(bars[i]);
      ctx.beginPath();
      ctx.moveTo(bx, h - 10 * dpr);
      ctx.lineTo(bx, h);
      ctx.stroke();
    }

    // 4. RGB Frequency-Colored Waveform
    const count = waveform.count;
    const barW = Math.max(dpr, w / count);
    const maxAmpH = h * 0.4;

    for (let i = 0; i < count; i++) {
      const x = (i / count) * w;
      const amp = waveform.amp[i];
      if (amp < 0.008) continue;

      const low = waveform.low[i];
      const mid = waveform.mid[i];
      const high = waveform.high[i];
      const played = x <= playX;

      // Frequency-to-color mapping (low=warm amber, mid=slate-ivory, high=crisp cyan)
      const r = Math.min(255, Math.round(135 + low * 120 + high * 30));
      const g = Math.min(255, Math.round(115 + mid * 105 + high * 65));
      const b = Math.min(255, Math.round(95 + high * 155 + mid * 35));
      const alpha = played ? 0.92 : 0.46;

      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      const bh = Math.max(dpr, amp * maxAmpH);
      ctx.fillRect(x, midY - bh, Math.max(dpr * 0.85, barW * 0.82), bh * 2);
    }

    // 5. Mix-In & Mix-Out cue lines
    const drawCue = (sec, label, color) => {
      if (sec <= 0 || sec >= duration) return;
      const cx = xOf(sec);
      ctx.strokeStyle = color;
      ctx.lineWidth = dpr;
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = cx > w - 40 * dpr ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, cx + (cx > w - 40 * dpr ? -4 * dpr : 4 * dpr), 4 * dpr);
    };
    drawCue(mixInSec, 'IN', 'rgba(52, 211, 153, 0.72)');
    drawCue(mixOutSec, 'MIX', 'rgba(45, 212, 191, 0.78)');

    // 6. Drop cue flags
    for (const d of drops) {
      const dx = xOf(d.time);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.92)';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.moveTo(dx, 0);
      ctx.lineTo(dx, h);
      ctx.stroke();

      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(dx, 0);
      ctx.lineTo(dx + 6 * dpr, 4.5 * dpr);
      ctx.lineTo(dx, 9 * dpr);
      ctx.closePath();
      ctx.fill();
    }

    // 7. Playhead needle
    ctx.strokeStyle = this.accent;
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, h);
    ctx.stroke();
  }
}
