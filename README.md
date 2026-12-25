# AURA — AI Mood DJ / VJ Booth

Full-screen generative WebGL2 mood visualization driven by a dual-deck beatmatch DJ engine with **ahead-of-time waveform, BPM, and drop lookahead**—plus a dedicated **second-window Stage output** synchronized at 60 fps over `BroadcastChannel`.

## Features

- **Dual-Window Architecture:**
  - **Controller Booth (`index.html`):** Dual decks, RGB lookahead waveforms, BPM/phase sync, 3-band EQ, resonant LPF/HPF color filter, AI Auto-Mix, Mood World selector, and live VJ FX pads.
  - **Stage Window (`stage.html`):** Pure edge-to-edge fullscreen WebGL2 canvas (`Pop Out Stage Window` → drag to a second monitor or TV → press `F` for fullscreen).
- **Ahead-of-Time Audio Analysis (`src/audio/analyzer.js`):** Decodes full audio buffers before playback to compute 3-band RGB waveforms, BPM + phase-locked beatgrids, buildup zones, drop timestamps, and smart mix-in / mix-out phrase cues.
- **Beatmatch & AI Auto-Mix (`src/audio/djEngine.js`):** Phase-locked BPM matching with octave folding, automated 8-bar transitions with Bar-5 bass swaps, and built-in master mix recording (`.webm`).
- **15 WebGL2 Visual Worlds (`src/visuals/stageRenderer.js`):**
  - *Moods (5):* Solar Drift, Abyssal Tide, Horizon Tunnel, Prism Fracture, Thermal Aurora
  - *Demoscene (6):* Chrome Blobs (3D raymarched metaballs), Voxel Flight, CRT Plasma, Roto-Checker, Hyper Starfield, Fractal Orbit
  - *Kinetic FX & Live Video (4):* Lissajous Laser, Molten Cells, Analog Tape (VHS), and **Live Video FX** (Camera, Screen/Tab Capture, or looping `.mp4`/`.webm` files with audio-reactive RGB split, edge glow, and shader overlay blend across both windows!)
- **Public Domain Starter Crate + Local Files:** Ships with 12 CC0 Public Domain tracks (7 House & Club + 5 Lo-Fi/Ambient/Synth), plus drag-and-drop / file picker / folder picker (`showDirectoryPicker`) for your own MP3, WAV, FLAC, OGG, or looping MP4/WebM video files.

## Keyboard Shortcuts

- `Space` — Play / Pause active deck
- `M` — Trigger AI 8-bar Beatmatch Mix Now
- `1`–`9` — Quick-switch Visual Worlds (`0` for Auto-Match Track)
- `Q` / `W` / `E` / `R` / `T` — Hold momentary VJ FX (`FLASH`, `WARP`, `MIRROR`, `SOLAR`, `FREEZE`)
- `Z` / `X` / `C` / `V` / `B` — Hold momentary VJ FX (`GLITCH`, `PIXEL`, `KALEIDO`, `CRT`, `STROBE`)
- `Shift` + Click (or `Shift` + FX key) — Latch / unlatch any FX pad
- `F` (in Stage window) — Toggle Fullscreen

## Run Locally

```bash
node server.mjs
```

Then open `http://127.0.0.1:4173` in Chrome.

## Bundled Audio Licenses

All bundled starter tracks in `tracks/` are dedicated to the public domain under **CC0 1.0 Universal**:

### House & Club (Default Starter Set)
- *Funky House* — Of Far Different Nature (CC0 1.0)
- *Liquid Flame* — Of Far Different Nature (CC0 1.0)
- *Bouncer* — Of Far Different Nature (CC0 1.0)
- *Tribal* — Of Far Different Nature (CC0 1.0)
- *AI Contact* — Of Far Different Nature (CC0 1.0)
- *Vengeance Electro* — Of Far Different Nature (CC0 1.0)
- *Synthwave House* — Slampe (CC0 1.0)

### Lo-Fi, Ambient & Electronic
- *Chill Lo-Fi* — OpenGameArt CC0
- *A Cup of Tea* — TAD (CC0)
- *Alison Night* — OpenGameArt CC0
- *ChipWave 01* — ABMU (CC0)
- *Darkness Road (Remake)* — MintoDog (CC0 1.0)
