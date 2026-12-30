// "Most carried" on a trail page: which part of the kit a catalog item
// belongs to. Goes by what its category means (client/utils/explore.js), not
// by its exact name, so a Tent and a Tarp both count as shelter.

import { parentOf } from '../client/utils/explore.js';
import { specTypeFor } from '../client/utils/gear-specs.js';
import { categoryKey } from '../client/utils/gear-meta.js';
import { clothingLayer } from '../client/utils/insights.js';

// Clothing is split into the two layers that change most from trail to trail.
export const CARRIED = [
    { id: 'shelter', label: 'Shelter' },
    { id: 'sleep', label: 'Sleep' },
    { id: 'packs', label: 'Packs' },
    { id: 'insulation', label: 'Insulation', hint: 'Warmth for cold camps and mornings' },
    { id: 'shell', label: 'Shell layers', hint: 'Rain, snow and wind' },
];

// Parts of a shelter or sleep system. Everyone carries stakes; that
// shouldn't make them the trail's top shelter.
const PARTS = new Set(['Stakes', 'Tent Stakes', 'Suspension', 'Hammock Suspension', 'Ridgeline',
    'Bug Net', 'Bugnet', 'Bug Netting', 'Mosquito Net', 'Pillow'].map(categoryKey));

/** 'shelter' | 'sleep' | 'packs' | 'insulation' | 'shell', or null for anything else. */
export function carriedGroup({ category, name, description }) {
    if (PARTS.has(categoryKey(category))) return null;
    const parent = parentOf(category);
    if (parent === 'shelter') return 'shelter';
    if (parent === 'sleep-system') return 'sleep';
    if (parent === 'pack') return 'packs';
    if (parent !== 'clothing') return null;
    const type = (specTypeFor(category) || {}).id;
    if (type === 'shell') return 'shell';
    if (type === 'outer') return 'insulation';
    // A loose "Clothing" category (or a hat, gloves...): by the item's words.
    return type === 'clothing' ? clothingLayer(name, description) : null;
}
