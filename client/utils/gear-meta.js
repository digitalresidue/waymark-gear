// Shared by the browser and the server.

// What kind of trip a list is for. Explore filters and leaderboards use it.
export const TRIP_TYPES = ['dayhike', 'backpacking', 'section', 'thru'];
export const TRIP_TYPE_LABELS = {
    dayhike: 'Day hike',
    backpacking: 'Backpacking',
    section: 'Section hike',
    thru: 'Thru-hike',
};

// The 11-character video id from a YouTube link, or '' if it isn't one.
export function youTubeId(link) {
    let url;
    try {
        url = new URL(String(link || '').trim());
    } catch {
        return '';
    }
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
        else {
            const m = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
            id = m ? m[1] : '';
        }
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
}

// Profile tags.
export const SEASONS = ['spring', 'summer', 'fall', 'winter'];
export const ACTIVITIES = ['day hiking', 'backpacking', 'section hiking', 'thru-hiking', 'trail running', 'bikepacking', 'packrafting', 'mountaineering', 'ski touring', 'fastpacking'];

// A shakedown asked for in the last 8 hours gets a "New" banner.
export const NEW_SHAKEDOWN_MS = 8 * 60 * 60 * 1000;
export function isNewShakedown(kit, now = Date.now()) {
    if (!kit || !kit.shakedown || !kit.shakedownAt) return false;
    const at = new Date(kit.shakedownAt).getTime();
    return Number.isFinite(at) && now - at < NEW_SHAKEDOWN_MS && now >= at - 60000;
}

export function hoursAgo(when, now = Date.now()) {
    const h = Math.floor((now - new Date(when).getTime()) / 3600000);
    return h < 1 ? 'just now' : `${h}h ago`;
}

// Gear lifecycle.
export const CONDITIONS = ['new', 'good', 'worn', 'replace'];
export const CONDITION_LABELS = { new: 'Like new', good: 'Good', worn: 'Well used', replace: 'Needs replacing' };

// "Replace soon" when you've said so, or it's past its expected life.
export function replaceSoon(item, now = new Date()) {
    if (!item) return false;
    if (item.condition === 'replace') return true;
    if (!item.purchasedOn || !item.lifeYears) return false;
    const [y, m] = item.purchasedOn.split('-').map(Number);
    const ageYears = (now.getFullYear() - y) + (now.getMonth() + 1 - m) / 12;
    return ageYears >= item.lifeYears;
}

export function gearAge(item, now = new Date()) {
    if (!item || !item.purchasedOn) return '';
    const [y, m] = item.purchasedOn.split('-').map(Number);
    const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
    if (months < 1) return 'new this month';
    if (months < 12) return `${months} ${months === 1 ? 'month' : 'months'} old`;
    const years = Math.floor(months / 12);
    return `${years} ${years === 1 ? 'year' : 'years'} old`;
}

// Two category names that mean the same thing: case, spaces, hyphens and a
// plural "s" don't matter, so "Mid Layer", "Mid-layer", "Midlayer" and
// "Mid Layers" are one category. Used to put catalog gear into the category
// the person already has instead of making a near-duplicate.
export function categoryKey(name) {
    const k = String(name || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
    if (k.length <= 3) return k;
    return k.replace(/ies$/, 'y').replace(/(?<!s)s$/, '');
}

// Parent groups that catalog types go in by default when they're added to
// a list: a new Mid Layer category lands under Clothing, a new Top Quilt
// under Sleep System. Names match like categories do (categoryKey), so
// "Under Quilt", "Underquilts" and "Underquilt" are one. Types not listed
// stay categories of their own.
export const DEFAULT_GROUPS = [
    {
        name: 'Clothing',
        types: ['Base Layer', 'Mid Layer', 'Outer Layer', 'Insulation', 'Insulating Layer', 'Shell',
            'Rain Gear', 'Rainwear', 'Rain Jacket', 'Rain Shell', 'Wind Shell', 'Wind Layer', 'Outerwear',
            'Socks', 'Shoes', 'Footwear', 'Hat', 'Underwear',
            'Pants', 'Trousers', 'Shorts', 'Gloves', 'Mittens', 'Fanny', 'Fanny Pack',
            'Dress', 'Dresses', 'Kilt', 'Skirt', 'Skort'],
        // Any "... Layer" too.
        also: (k) => /layer$/.test(k),
    },
    {
        name: 'Sleep System',
        types: ['Sleeping Pad', 'Sleep Pad', 'Top Quilt', 'Backpacking Quilt', 'Quilt', 'Underquilt', 'Sleeping Bag', 'Pillow'],
    },
    {
        name: 'Shelter',
        types: ['Tent', 'Bivy', 'Bivvy', 'Bivy Sack', 'Hammock', 'Tarp',
            'Suspension', 'Hammock Suspension', 'Ridgeline', 'Stakes', 'Tent Stakes',
            'Bug Net', 'Bugnet', 'Bug Netting', 'Mosquito Net'],
    },
    {
        name: 'Cook Kit',
        types: ['Stove', 'Fuel', 'Lighter', 'Pot', 'Cook Pot', 'Cookware', 'Utensil', 'Spoon', 'Spork'],
    },
    {
        name: 'Water',
        types: ['Bottle', 'Water Bottle', 'Bladder', 'Hydration Bladder', 'Reservoir', 'Filter', 'Water Filter',
            // Every name a filter or treatment goes by (the filter spec type's categories).
            'Water Treatment', 'Water Purifier', 'Purifier', 'Water Purification', 'Water Filtration', 'Gravity Filter', 'Squeeze Filter',
            'UV Purifier', 'Steripen', 'Water Tablets', 'Purification Tablets', 'Tablets', 'Drops', 'Water Treatment Drops',
            // And the rest of the water gear (the water spec type's categories).
            'Water Kit', 'Water System', 'Water Gear', 'Hydration', 'Hydration System', 'Hydration Reservoir',
            'Soft Flask', 'Flask', 'Canteen', 'Water Storage', 'Water Bag', 'Dirty Bag', 'Gravity Bag', 'Water Container',
            'Water Accessories', 'Hose', 'Drinking Tube', 'Bite Valve', 'Scoop', 'Water Scoop', 'Prefilter'],
    },
    {
        name: 'Lights & Electronics',
        types: ['Lights and Electronics', 'Lights & Electronics', 'Electronics', 'Lights', 'Light', 'Headlamp', 'Head Lamp',
            'Flashlight', 'Lantern', 'Watch', 'Watches', 'GPS Watch', 'Cable', 'Cables', 'Charging Cable', 'Charger', 'Chargers',
            'Battery', 'Batteries', 'Power Bank', 'Battery Pack', 'Phone', 'GPS', 'Satellite Messenger', 'Satellite Communicator'],
    },
];
const GROUP_BY_TYPE = new Map(DEFAULT_GROUPS.flatMap((g) => g.types.map((t) => [categoryKey(t), g.name])));
export const CLOTHING_GROUP = 'Clothing';
export const SLEEP_GROUP = 'Sleep System';
export const SHELTER_GROUP = 'Shelter';
export const COOK_GROUP = 'Cook Kit';
export const WATER_GROUP = 'Water';
export const ELECTRONICS_GROUP = 'Lights & Electronics';

/** The group a catalog type goes in by default ('Clothing', 'Sleep System', 'Shelter', 'Cook Kit', 'Water', 'Lights & Electronics'), or ''. */
export function defaultGroupFor(type) {
    const k = categoryKey(type);
    if (!k) return '';
    if (GROUP_BY_TYPE.has(k)) return GROUP_BY_TYPE.get(k);
    const loose = DEFAULT_GROUPS.find((g) => g.also && g.also(k));
    return loose ? loose.name : '';
}
