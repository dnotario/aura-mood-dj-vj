/**
 * Mood World registry shared by Controller booth and fullscreen Stage renderer.
 */

export const MOODS = [
  {
    id: 'solaris',
    index: 0,
    name: 'Solar Drift',
    vibe: 'Warm Amber · Golden Plasma',
    swatch: ['#f59e0b', '#d97706', '#fef3c7'],
  },
  {
    id: 'abyssal',
    index: 1,
    name: 'Abyssal Tide',
    vibe: 'Bioluminescent · Fluid Caustics',
    swatch: ['#14b8a6', '#0ea5e9', '#99f6e4'],
  },
  {
    id: 'monolith',
    index: 2,
    name: 'Horizon Tunnel',
    vibe: 'Raymarched Gates · Hypnotic',
    swatch: ['#f97316', '#e2e8f0', '#38bdf8'],
  },
  {
    id: 'kaleido',
    index: 3,
    name: 'Prism Fracture',
    vibe: 'Crystalline · Kinetic Dispersion',
    swatch: ['#fb7185', '#fbbf24', '#2dd4bf'],
  },
  {
    id: 'ember',
    index: 4,
    name: 'Thermal Aurora',
    vibe: 'Nocturnal Silk · Soft Drift',
    swatch: ['#fb923c', '#34d399', '#cbd5e1'],
  },
];

export const MOOD_INDEX_BY_ID = Object.fromEntries(MOODS.map((m) => [m.id, m.index]));

export function getMoodById(id) {
  return MOODS.find((m) => m.id === id) || MOODS[0];
}
