/**
 * Live Video input manager for WebGL2 shader texturing.
 * Supports:
 *  - Webcam (`getUserMedia`)
 *  - Screen / Window / Tab capture (`getDisplayMedia`)
 *  - Local looping video files (`.mp4`, `.webm`, `.mov`, or Blob synced from Controller)
 */

export class LiveVideoFeed {
  constructor(onStatusChange = () => {}) {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.loop = true;
    this.video.crossOrigin = 'anonymous';

    this.stream = null;
    this.objectUrl = null;
    this.externalBitmap = null;
    this.mode = 'off'; // 'off' | 'camera' | 'screen' | 'file' | 'mirror'
    this.label = 'Off';
    this.onStatusChange = onStatusChange;
  }

  get active() {
    if (this.mode === 'mirror' && this.externalBitmap) return true;
    return this.mode !== 'off' && this.video.readyState >= 2 && this.video.videoWidth > 0;
  }

  get frameSource() {
    return this.mode === 'mirror' ? this.externalBitmap : this.video;
  }

  get width() {
    if (this.mode === 'mirror' && this.externalBitmap) return this.externalBitmap.width;
    return this.video.videoWidth || 1280;
  }

  get height() {
    if (this.mode === 'mirror' && this.externalBitmap) return this.externalBitmap.height;
    return this.video.videoHeight || 720;
  }

  setExternalFrame(bitmap, label = 'Mirrored Screen') {
    if (this.externalBitmap && this.externalBitmap !== bitmap) {
      try {
        this.externalBitmap.close();
      } catch {
        // ignore
      }
    }
    this.externalBitmap = bitmap;
    if (this.mode !== 'mirror') {
      this.mode = 'mirror';
      this.label = label;
      this.onStatusChange(this.getStatus());
    }
  }

  stop() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    if (this.externalBitmap) {
      try {
        this.externalBitmap.close();
      } catch {
        // ignore
      }
      this.externalBitmap = null;
    }
    this.video.pause();
    this.video.srcObject = null;
    this.video.removeAttribute('src');
    this.video.load();
    this.mode = 'off';
    this.label = 'Off';
    this.onStatusChange(this.getStatus());
  }

  async startCamera() {
    this.stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera capture is unavailable in this browser context.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    this.attachStream(stream, 'camera', 'Live Camera');
    return this.getStatus();
  }

  async startScreen() {
    this.stop();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen capture is unavailable in this browser.');
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: false,
    });
    this.attachStream(stream, 'screen', 'Screen Capture');
    return this.getStatus();
  }

  async startBlob(blob, name = 'Video Loop') {
    this.stop();
    const url = URL.createObjectURL(blob);
    this.objectUrl = url;
    this.video.srcObject = null;
    this.video.src = url;
    this.video.loop = true;
    this.video.muted = true;
    await this.video.play();
    this.mode = 'file';
    this.label = name;
    this.onStatusChange(this.getStatus());
    return this.getStatus();
  }

  attachStream(stream, mode, label) {
    this.stream = stream;
    this.video.srcObject = stream;
    this.video.muted = true;
    this.video.play().catch(() => {});
    this.mode = mode;
    this.label = label;

    const [vTrack] = stream.getVideoTracks();
    if (vTrack) {
      vTrack.onended = () => this.stop();
    }
    this.onStatusChange(this.getStatus());
  }

  getStatus() {
    return { mode: this.mode, label: this.label, active: this.active };
  }
}
