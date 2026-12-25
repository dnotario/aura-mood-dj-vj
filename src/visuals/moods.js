/**
 * Visual World registry (15 total: 5 Moods + 6 Demoscene + 3 Kinetic FX + Live Video)
 * shared by the Controller booth and the fullscreen Stage renderer.
 */

export const MOODS = [
  // --- Ambient & Mood Worlds (0..4) ---
  {
    id: 'solaris',
    index: 0,
    group: 'mood',
    name: 'Solar Drift',
    vibe: 'Warm Amber · Plasma',
    swatch: ['#f59e0b', '#d97706', '#fef3c7'],
  },
  {
    id: 'abyssal',
    index: 1,
    group: 'mood',
    name: 'Abyssal Tide',
    vibe: 'Fluid Caustics · Teal',
    swatch: ['#14b8a6', '#0ea5e9', '#99f6e4'],
  },
  {
    id: 'monolith',
    index: 2,
    group: 'mood',
    name: 'Horizon Tunnel',
    vibe: 'Beat Gates · Deep',
    swatch: ['#f97316', '#e2e8f0', '#38bdf8'],
  },
  {
    id: 'kaleido',
    index: 3,
    group: 'mood',
    name: 'Prism Fracture',
    vibe: 'Crystalline · Kinetic',
    swatch: ['#fb7185', '#fbbf24', '#2dd4bf'],
  },
  {
    id: 'ember',
    index: 4,
    group: 'mood',
    name: 'Thermal Aurora',
    vibe: 'Silk Ribbons · Drift',
    swatch: ['#fb923c', '#34d399', '#cbd5e1'],
  },

  // --- Classic Demoscene Worlds (5..10) ---
  {
    id: 'metaballs',
    index: 5,
    group: 'demo',
    name: 'Chrome Blobs',
    vibe: 'Demoscene · 3D Metaballs',
    swatch: ['#e2e8f0', '#f59e0b', '#38bdf8'],
  },
  {
    id: 'voxelcity',
    index: 6,
    group: 'demo',
    name: 'Voxel Flight',
    vibe: 'Demoscene · Raymarched Grid',
    swatch: ['#fb923c', '#2dd4bf', '#1e293b'],
  },
  {
    id: 'plasma90s',
    index: 7,
    group: 'demo',
    name: 'CRT Plasma',
    vibe: 'Demoscene · Amiga Sine',
    swatch: ['#f97316', '#14b8a6', '#fde047'],
  },
  {
    id: 'rotozoom',
    index: 8,
    group: 'demo',
    name: 'Roto-Checker',
    vibe: 'Demoscene · 3D Moiré',
    swatch: ['#f59e0b', '#f8fafc', '#0f172a'],
  },
  {
    id: 'starwarp',
    index: 9,
    group: 'demo',
    name: 'Hyper Starfield',
    vibe: 'Demoscene · Warp Trails',
    swatch: ['#e0f2fe', '#38bdf8', '#fbbf24'],
  },
  {
    id: 'mandelbulb',
    index: 10,
    group: 'demo',
    name: 'Fractal Orbit',
    vibe: 'Demoscene · Julia Filigree',
    swatch: ['#fbbf24', '#0ea5e9', '#fb7185'],
  },

  // --- Kinetic FX & Live Video (11..14) ---
  {
    id: 'oscilloscope',
    index: 11,
    group: 'fx',
    name: 'Lissajous Laser',
    vibe: 'Vector Scope · Club Beams',
    swatch: ['#34d399', '#a7f3d0', '#f59e0b'],
  },
  {
    id: 'voronoi',
    index: 12,
    group: 'fx',
    name: 'Molten Cells',
    vibe: 'Voronoi · Magma Cracks',
    swatch: ['#ef4444', '#f59e0b', '#fef08a'],
  },
  {
    id: 'vhsglitch',
    index: 13,
    group: 'fx',
    name: 'Analog Tape',
    vibe: 'VHS Horizon · RGB Drift',
    swatch: ['#fb7185', '#f59e0b', '#38bdf8'],
  },
  {
    id: 'livevideo',
    index: 14,
    group: 'video',
    name: 'Live Video FX',
    vibe: 'Camera · Screen · Loop',
    swatch: ['#34d399', '#f1f5f9', '#fb7185'],
  },
];

export const MOOD_INDEX_BY_ID = Object.fromEntries(MOODS.map((m) => [m.id, m.index]));

export function getMoodById(id) {
  return MOODS.find((m) => m.id === id) || MOODS[0];
}
