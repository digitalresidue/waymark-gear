// Explore gear: the catalog by category (/explore) and one category with
// filters (/explore/shelter). Shared by the server, which renders the page
// and applies a link's filters on first load, and the browser
// (client/explore-gear.js), which filters in place as you go.
//
// Categories sit under six parents, always first and in this order: Pack,
// Shelter, Sleep System, Clothing, Cook Kit, Water (the list groups from
// gear-meta.js, plus packs). Everything else follows A–Z.

import { ratingScore } from './ratings.js';
import { categoryKey, defaultGroupFor } from './gear-meta.js';
import { specTypeFor, SPEC_FIELDS, SPEC_TYPES, filterKind, formatSpec, matchKey, matchKeys } from './gear-specs.js';

export const PARENTS = [
    // Pack's sub-items are its pack types (a spec), not its categories: most
    // packs sit in one "Pack" category (subtypes, below).
    { slug: 'pack', name: 'Pack', note: 'Packs, fastpacks, hydration vests and daypacks', subtypes: 'pack_type' },
    { slug: 'shelter', name: 'Shelter', note: 'Tents, tarps, bivies, hammocks and bug nets' },
    { slug: 'sleep-system', name: 'Sleep System', note: 'Quilts, bags, pads and pillows' },
    { slug: 'clothing', name: 'Clothing', note: 'Layers, shells, pants, gloves, socks and shoes' },
    { slug: 'cook-kit', name: 'Cook Kit', note: 'Stoves, fuel, pots and utensils' },
    // Water's sub-items are its water types too: a "Water Kit" category of a
    // filter and a bottle splits into Filters and Bottles.
    { slug: 'water', name: 'Water', note: 'Bottles, bladders and filters', subtypes: 'water_type' },
    { slug: 'lights-electronics', name: 'Lights & Electronics', note: 'Headlamps, watches, chargers and cables' },
];
const PARENT_BY_GROUP = { Shelter: 'shelter', 'Sleep System': 'sleep-system', Clothing: 'clothing', 'Cook Kit': 'cook-kit', Water: 'water', 'Lights & Electronics': 'lights-electronics' };

export const slugify = (name) => String(name || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Categories that are daypacks ("Daypack", "Day Pack").
const DAYPACK_KEYS = new Set(['daypack']);

// Spec types whose gear is clothes.
const CLOTHING_TYPES = new Set(['clothing', 'outer', 'shell']);

/** The parent a catalog category sits under ('shelter'...), or null. */
export function parentOf(category) {
    const k = categoryKey(category);
    if (!k) return null;
    const type = specTypeFor(category);
    if ((type && type.id === 'pack') || k === 'pack') return 'pack';
    // Clothes by any name the clothing specs know ("Puffy", "Rain Pants").
    if (type && CLOTHING_TYPES.has(type.id)) return 'clothing';
    // Lights and power banks by any name their specs know ("Battery Bank").
    if (type && (type.id === 'light' || type.id === 'power')) return 'lights-electronics';
    const group = defaultGroupFor(category);
    if (PARENT_BY_GROUP[group]) return PARENT_BY_GROUP[group];
    // A category named like the parent itself ("Shelter", "Sleep").
    if (k === 'shelter') return 'shelter';
    if (k === 'sleep' || k === 'sleepsystem') return 'sleep-system';
    if (k === 'clothing' || k === 'clothe') return 'clothing';
    if (k === 'cookkit' || k === 'cooking' || k === 'kitchen') return 'cook-kit';
    if (k === 'water' || k === 'hydration') return 'water';
    return null;
}

/**
 * The /explore page: [{ slug, name, note, count, children: [{ slug, name, count }] }],
 * the parents first (always, even while empty), then other categories A–Z.
 * categories: [{ name, count }] (catalog.categories()).
 */
export function exploreIndex(categories) {
    const parents = PARENTS.map((p) => ({ ...p, count: 0, children: [] }));
    const others = new Map();
    for (const c of categories) {
        if (!c.name || !c.count) continue;
        const parentSlug = parentOf(c.name);
        // "Tent" and "Tents" are one category (categoryKey, as in lists).
        const key = categoryKey(c.name);
        const slug = parentSlug ? key : slugify(c.name);
        if (parentSlug) {
            const parent = parents.find((p) => p.slug === parentSlug);
            parent.count += c.count;
            const child = parent.children.find((x) => x.slug === slug);
            if (child) child.count += c.count;
            else parent.children.push({ slug, name: c.name, count: c.count });
        } else if (others.has(key)) {
            others.get(key).count += c.count;
        } else {
            others.set(key, { slug, name: c.name, count: c.count, children: [] });
        }
    }
    for (const p of parents) p.children.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return [...parents, ...[...others.values()].sort((a, b) => a.name.localeCompare(b.name))];
}

/**
 * What /explore/:slug shows: a parent (all its categories) or one category.
 * Returns { slug, title, note, parent, categories: [names] } or null.
 */
export function resolveSection(slug, categories) {
    const parent = PARENTS.find((p) => p.slug === slug);
    if (parent) {
        return { slug, title: parent.name, note: parent.note, parent: null, categories: categories.filter((c) => parentOf(c.name) === slug).map((c) => c.name) };
    }
    const first = categories.find((c) => slugify(c.name) === slug || categoryKey(c.name) === slug);
    if (!first) return null;
    const names = categories.filter((c) => categoryKey(c.name) === categoryKey(first.name)).map((c) => c.name);
    const parentSlug = parentOf(names[0]);
    return { slug, title: names[0], note: '', parent: parentSlug ? PARENTS.find((p) => p.slug === parentSlug) : null, categories: names };
}

// ---- items and filters ---------------------------------------------------------

/**
 * A brand's filter key: its letters and digits, lowercased, so spellings of
 * one maker ("Therm-a-Rest", "Thermarest", "THERMAREST") are one brand.
 */
export const brandKey = (name) => String(name || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// A pack's type when the catalog hasn't said: from its category ("Fastpack",
// "Hydration Vest"), else a pack. So Pack's sub-items cover every pack.
export function inferPackType(category) {
    const k = categoryKey(category);
    if (DAYPACK_KEYS.has(k)) return 'daypack';
    if (k === 'fastpack') return 'fastpack';
    if (k === 'hydrationvest' || k === 'runningvest') return 'hydration_vest';
    return 'pack';
}

// A water item's type when the catalog hasn't said. Most categories say it
// ("Soft Flask", "Water Tablets"); a loose one ("Water", "Water Kit",
// "Hydration") goes by the item's name ("Sawyer Squeeze" is a filter,
// "Smartwater 1 L" a bottle). With no name to go on, a loose category gives
// null. Catalog saves store the answer (server/catalog.js), so the owner can
// correct it.
const WATER_BY_CATEGORY = {
    filter: ['Filter', 'Water Filter', 'Water Treatment', 'Water Purifier', 'Purifier', 'Water Purification', 'Water Filtration', 'Gravity Filter', 'Squeeze Filter', 'UV Purifier', 'Steripen'],
    treatment: ['Water Tablets', 'Purification Tablets', 'Tablets', 'Drops', 'Water Treatment Drops'],
    bottle: ['Bottle', 'Water Bottle', 'Canteen'],
    soft_flask: ['Soft Flask', 'Flask'],
    bladder: ['Bladder', 'Hydration Bladder', 'Reservoir', 'Hydration Reservoir'],
    storage: ['Water Storage', 'Water Bag', 'Dirty Bag', 'Gravity Bag', 'Water Container'],
    accessory: ['Water Accessories', 'Hose', 'Drinking Tube', 'Bite Valve', 'Scoop', 'Water Scoop', 'Prefilter'],
};
const WATER_TYPE_OF = new Map(Object.entries(WATER_BY_CATEGORY).flatMap(([v, names]) => names.map((n) => [categoryKey(n), v])));
// By name, first match wins: treatment before filter ("Katadyn Micropur
// tablets"), the bits before brands ("Sawyer coupler" is an accessory),
// filter before bags ("Sawyer squeeze pouch" comes with a filter).
const WATER_BY_NAME = [
    ['treatment', /tablet|\bdrops?\b|aquamira|micropur|chlorine|potable aqua/i],
    ['accessory', /hose|tube|bite valve|adapter|coupler|scoop|syringe|backflush|plunger|prefilter|\bcap\b|cleaning/i],
    ['filter', /filter|purif|steripen|sawyer|lifestraw|befree|be free|grayl|gravityworks|quickdraw|squeeze|\buv\b/i],
    ['soft_flask', /flask/i],
    ['bladder', /bladder|reservoir|hydration (pack|system)|crux|big zip|hydrapak shape/i],
    ['storage', /dirty bag|water bag|vecto|jug|dromedary|bucket|gravity bag|collapsible|storage/i],
    ['bottle', /bottle|smartwater|nalgene|canteen|\b\d+(\.\d+)? ?(l|liter|litre|ml|oz)\b/i],
];
export function inferWaterType(category, name = '') {
    const byCategory = WATER_TYPE_OF.get(categoryKey(category));
    if (byCategory) return byCategory;
    const hit = WATER_BY_NAME.find(([, re]) => re.test(String(name || '')));
    if (hit) return hit[0];
    return name ? 'accessory' : null;
}

// The sub-items in order, named as a heading over many ("Fastpacks").
// Daypacks are one of them, apart from Packs: too small for a long trip.
const SUBTYPE_NAMES = {
    pack_type: [['pack', 'Packs'], ['fastpack', 'Fastpacks'], ['hydration_vest', 'Hydration vests'], ['daypack', 'Daypacks']],
    water_type: [['filter', 'Filters & purifiers'], ['treatment', 'Tablets & drops'], ['bottle', 'Bottles'], ['soft_flask', 'Soft flasks'], ['bladder', 'Bladders & reservoirs'], ['storage', 'Bags & storage'], ['accessory', 'Accessories']],
};

/** A catalog entry's sub-item value under its parent ('fastpack', 'filter'), inferred when it isn't set. */
export function subtypeOf(key, category, name, specs = {}) {
    if (specs[key]) return specs[key];
    if (key === 'pack_type') return inferPackType(category);
    if (key === 'water_type') return inferWaterType(category, name);
    return null;
}

/**
 * Of these catalog categories, the ones whose gear is this sub-item when it
 * doesn't say, going by the category alone: for searching by a sub-item the
 * way Explore counts (a "Fastpack" with no pack type is a fastpack, a "Soft
 * Flask" a soft flask). Loose categories ("Water Kit") rely on the stored type.
 */
export const categoriesOfSubtype = (key, categories, value) => categories.filter((c) => subtypeOf(key, c, '') === value);
export const categoriesOfPackType = (categories, value) => categoriesOfSubtype('pack_type', categories, value);

/**
 * A parent's sub-items when they're a spec rather than its categories
 * (Pack: Packs, Fastpacks, Hydration vests), from its filter items:
 * { key, options: [{ value, name, count }] }, those with gear only.
 */
export function subtypesOf(slug, items) {
    const parent = PARENTS.find((p) => p.slug === slug);
    const key = parent && parent.subtypes;
    if (!key) return null;
    const names = SUBTYPE_NAMES[key] || SPEC_FIELDS[key].options;
    const counts = {};
    for (const i of items) {
        const v = i.specs && i.specs[key];
        if (v !== undefined && v !== null && v !== '') counts[v] = (counts[v] || 0) + 1;
    }
    return {
        key,
        options: names.filter(([v]) => counts[v]).map(([v, name]) => ({ value: v, name, count: counts[v] })),
    };
}

// A pack's or water item's sub-item, filled in when the catalog hasn't said.
function withSubtype(type, entry, specs) {
    if (type === 'pack' && !specs.pack_type) return { ...specs, pack_type: inferPackType(entry.category) };
    if ((type === 'water' || type === 'filter') && !specs.water_type) {
        const v = inferWaterType(entry.category, entry.name);
        return v ? { ...specs, water_type: v } : specs;
    }
    return specs;
}

/** A catalog entry as the filters see it. */
export function filterItem(entry) {
    const type = (specTypeFor(entry.category) || {}).id || '';
    const specs = entry.specs || {};
    return {
        id: entry.id,
        cat: categoryKey(entry.category),
        catName: entry.category,
        // Its gear type ('pad', 'quilt'...), for which spec filters apply to it.
        type,
        brand: entry.brand || '',
        weight: Math.round((Number(entry.weightMg) || 0) / 1000 * 10) / 10, // grams
        price: entry.price === null || entry.price === undefined ? null : Number(entry.price),
        specs: withSubtype(type, entry, specs),
        name: entry.name,
        // Ranking score (client/utils/ratings.js) and how many rated it.
        score: ratingScore(entry.rating && entry.rating.average, entry.rating && entry.rating.count),
        ratings: (entry.rating && entry.rating.count) || 0,
    };
}

const optionLabel = (field, v) => {
    const hit = field.options.find(([o]) => String(o) === String(v));
    return hit ? hit[1] : String(v);
};

// A number cleaned to the decimals its step has (0.05 → 2 places).
export function toStep(n, step) {
    const decimals = Math.max(0, Math.min(10, -Math.floor(Math.log10(step)) + 1));
    return Number(n.toFixed(decimals));
}

// Has a slider end really moved off the end of its range? Less than half a
// step is the slider's own rounding, not the reader's choice.
export function movedFrom(value, end, step) {
    return Math.abs(value - end) > (step || 0) / 2;
}

const niceStep = (span, steps = 60) => {
    if (!(span > 0)) return 1;
    const raw = span / steps;
    const p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) || raw;
};

/**
 * The filters a section offers, with counts: categories, brands, weight and
 * price ranges, and its gear types' specs. Only what the section's gear
 * has: an option no gear has, or a spec none of it says, isn't offered
 * (nothing greyed out at 0). `categories` are the section's category names,
 * whose types' specs come first, in their types' order.
 */
export function facetsFor(items, { categories = [] } = {}) {
    const count = (list) => {
        const m = new Map();
        for (const [value, label] of list) {
            const e = m.get(value) || { value, label, count: 0 };
            e.count++;
            m.set(value, e);
        }
        return [...m.values()];
    };
    const span = (min, max) => {
        const step = niceStep(max - min);
        // Rounded to the step's decimals: 76 × 0.1 is 7.6000000000000005 in
        // floating point, and a slider can't sit there, so it read as moved.
        return { min: toStep(Math.floor(min / step) * step, step), max: toStep(Math.ceil(max / step) * step, step), step: toStep(step, step) };
    };
    const range = (values) => {
        const v = values.filter((n) => Number.isFinite(n));
        if (v.length < 2) return null;
        const min = Math.min(...v);
        const max = Math.max(...v);
        if (min === max) return null;
        return span(min, max);
    };

    const cats = count(items.map((i) => [i.cat, i.catName])).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    // One entry per brand however it's spelled, named the way most items spell it.
    const brands = count(items.filter((i) => brandKey(i.brand)).map((i) => [brandKey(i.brand), i.brand])).map((b) => {
        const spellings = new Map();
        for (const i of items) if (brandKey(i.brand) === b.value) spellings.set(i.brand, (spellings.get(i.brand) || 0) + 1);
        const [label] = [...spellings].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
        return { ...b, label };
    }).sort((a, b) => a.label.localeCompare(b.label));

    // Spec fields, in the order their types list them: the section's own
    // types (always offered), then any other types its items have.
    const sectionTypes = new Set(categories.map((c) => specTypeFor(c)).filter(Boolean));
    const keys = [];
    for (const type of SPEC_TYPES) {
        const own = sectionTypes.has(type);
        if (!own && !items.some((i) => specTypeFor(i.catName) === type)) continue;
        for (const k of type.fields) if (!keys.includes(k)) keys.push(k);
    }
    const specs = [];
    for (const key of keys) {
        const field = SPEC_FIELDS[key];
        const held = items.map((i) => i.specs[key]).filter((v) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length));
        if (!held.length) continue;
        // A multi field (charging profiles) counts each option an item has.
        const values = field.kind === 'multi' ? held.flat() : held;
        const kind = filterKind(key);
        if (kind === 'match' && field.kind === 'text') {
            // Free words (fabric): the ones the catalog has, however they're capitalised.
            const opts = count(values.map((v) => [matchKey(key, v), String(v)])).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
            if (opts.length) specs.push({ key, label: field.label, kind: 'match', options: opts });
        } else if (kind === 'match') {
            const seen = new Map(
                (field.kind === 'yesno' ? count(values.map((v) => [String(v), v ? 'Yes' : 'No'])) : count(values.map((v) => [String(v), optionLabel(field, v)])))
                    .map((o) => [o.value, o]),
            );
            // The options some gear has, in the field's own order.
            const all = field.kind === 'yesno' ? [['true', 'Yes'], ['false', 'No']] : field.options.map(([o, label]) => [String(o), label]);
            const opts = all.filter(([value]) => seen.has(value)).map(([value]) => seen.get(value));
            // Worth a filter when it splits the gear: two options, or one that
            // some gear has and some doesn't say.
            if (opts.length > 1 || held.length < items.length) {
                specs.push({ key, label: field.label, kind: 'match', options: opts });
            }
        } else if (kind === 'range') {
            if (field.numeric) {
                // A choice in numbers (fill power): its options are the stops.
                // Its standard stops between the lowest and highest the gear has.
                const lo = Math.min(...values);
                const hi = Math.max(...values);
                const stops = field.options.map(([o]) => Number(o)).filter((o) => o >= lo && o <= hi);
                if (stops.length > 1) specs.push({ key, label: field.label, kind: 'range', min: stops[0], max: stops[stops.length - 1], step: 1, stops });
            } else {
                const r = range(values);
                if (r) specs.push({ key, label: field.label, kind: 'range', ...r });
            }
        }
    }
    return {
        cats,
        brands,
        weight: range(items.map((i) => i.weight)),
        price: range(items.map((i) => i.price).filter((p) => p !== null)),
        specs,
    };
}

/**
 * Filters from a query string (a link or the form):
 *   cat=tent,tarp  brand=zpacks  weight_min / weight_max (grams)
 *   price_min / price_max  <spec>=a,b  <spec>_min / <spec>_max (stored units)
 *   sort=rating|weight|price|name (rating, the default: what members rate best)
 */
export function readFilters(params) {
    const get = (k) => (typeof params.get === 'function' ? params.get(k) : params[k]);
    const list = (k) => String(get(k) || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50);
    const num = (k) => {
        const v = get(k);
        return v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);
    };
    const specs = {};
    for (const key of Object.keys(SPEC_FIELDS)) {
        const kind = filterKind(key);
        if (kind === 'match' && list(key).length) specs[key] = { any: list(key).map((v) => matchKey(key, v)) };
        if (kind === 'range' && (num(`${key}_min`) !== undefined || num(`${key}_max`) !== undefined)) specs[key] = { min: num(`${key}_min`), max: num(`${key}_max`) };
    }
    return {
        cats: list('cat'),
        brands: [...new Set(list('brand').map(brandKey).filter(Boolean))],
        weight: { min: num('weight_min'), max: num('weight_max') },
        price: { min: num('price_min'), max: num('price_max') },
        specs,
        sort: ['rating', 'weight', 'price', 'name'].includes(get('sort')) ? get('sort') : 'rating',
    };
}

/** The same filters as a query string (only what's set), for links and the URL bar. */
export function filtersToQuery(f) {
    const p = new URLSearchParams();
    if (f.cats.length) p.set('cat', f.cats.join(','));
    if (f.brands.length) p.set('brand', f.brands.join(','));
    for (const [name, r] of [['weight', f.weight], ['price', f.price]]) {
        if (r.min !== undefined) p.set(`${name}_min`, String(r.min));
        if (r.max !== undefined) p.set(`${name}_max`, String(r.max));
    }
    for (const [key, s] of Object.entries(f.specs)) {
        if (s.any) p.set(key, s.any.join(','));
        if (s.min !== undefined) p.set(`${key}_min`, String(s.min));
        if (s.max !== undefined) p.set(`${key}_max`, String(s.max));
    }
    if (f.sort && f.sort !== 'rating') p.set('sort', f.sort);
    return p.toString();
}

const inRange = (v, r) => (r.min === undefined || (v !== null && v !== undefined && v >= r.min)) && (r.max === undefined || (v !== null && v !== undefined && v <= r.max));

// Which gear types have a spec: R-value is a pad's, temperature limit a
// quilt's and a bag's.
const TYPES_BY_FIELD = new Map();
for (const t of Object.values(SPEC_TYPES)) for (const key of t.fields) TYPES_BY_FIELD.set(key, [...(TYPES_BY_FIELD.get(key) || []), t.id]);

/**
 * In a section mixing gear types, what a spec filter covers ("sleeping pads",
 * "quilts and sleeping bags"), or '' when it covers everything there.
 */
export function specAppliesLabel(key, categories, t = null) {
    const types = TYPES_BY_FIELD.get(key);
    if (!types) return '';
    const all = categories.map((c) => (specTypeFor(c) || {}).id || '');
    if (all.every((x) => types.includes(x))) return '';
    const ids = SPEC_TYPES.filter((x) => types.includes(x.id) && all.includes(x.id)).map((x) => x.id);
    const english = (id) => `${SPEC_TYPES.find((x) => x.id === id).label.toLowerCase()}s`;
    const names = ids.map((id) => (t ? t(`spec.types.${id}`, {}, english(id)) : english(id)));
    const locale = (t && t.locale) || 'en';
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
}

/** The gear types that have a spec ('r_value' → ['pad']). */
export function specTypes(key) {
    return TYPES_BY_FIELD.get(key) || [];
}

/**
 * The gear types the ticked categories are (Tent → tent), or null when none
 * are ticked and the whole section's filters stand. items: filterItem()s.
 */
export function chosenTypes(f, items) {
    if (!f.cats.length) return null;
    return new Set(items.filter((i) => f.cats.includes(i.cat)).map((i) => i.type).filter(Boolean));
}

/**
 * How many items each brand has in the ticked categories ({ brandKey: n }),
 * or in the whole section with nothing ticked. A brand with none there is
 * left out of the brand filter: Pad ticked in Sleep System lists pad makers,
 * not every quilt maker too.
 */
export function brandCounts(f, items) {
    const counts = {};
    for (const i of items) {
        const k = brandKey(i.brand);
        if (!k) continue;
        if (f.cats.length && !f.cats.includes(i.cat)) continue;
        counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
}

/**
 * Is a spec filter offered for the ticked categories? With Shell ticked in
 * Clothing, only a shell's specs; with Tent ticked in Shelter, none of a
 * tarp's. Nothing ticked: every filter the section has.
 */
export function specShown(key, types) {
    return types === null || specTypes(key).some((t) => types.has(t));
}

/** The filters without spec filters the ticked categories don't offer. */
export function withoutHiddenSpecs(f, types) {
    if (types === null) return f;
    return { ...f, specs: Object.fromEntries(Object.entries(f.specs).filter(([key]) => specShown(key, types))) };
}

/** Does a spec filter apply to this item? Only to gear of a type that has the spec. */
export function specApplies(item, key) {
    const types = TYPES_BY_FIELD.get(key);
    return !types || types.includes(item.type);
}

/**
 * Does an item pass the filters? A spec filter only judges gear it's about:
 * in Sleep System, an R-value filter narrows the pads and leaves quilts, bags
 * and pillows alone. Gear of that type without the spec filled in doesn't pass.
 */
export function matchesFilters(item, f) {
    if (f.cats.length && !f.cats.includes(item.cat)) return false;
    if (f.brands.length && !f.brands.includes(brandKey(item.brand))) return false;
    if ((f.weight.min !== undefined || f.weight.max !== undefined) && !inRange(item.weight, f.weight)) return false;
    if ((f.price.min !== undefined || f.price.max !== undefined) && !inRange(item.price, f.price)) return false;
    for (const [key, s] of Object.entries(f.specs)) {
        if (!specApplies(item, key)) continue;
        const v = item.specs[key];
        if (s.any && (v === undefined || v === null || !matchKeys(key, v).some((k) => s.any.includes(k)))) return false;
        if ((s.min !== undefined || s.max !== undefined) && !inRange(typeof v === 'number' ? v : null, s)) return false;
    }
    return true;
}

/** Sort for the results: top rated, lightest, cheapest, or by name. */
export function sortItems(items, sort = 'rating') {
    const by = {
        rating: (a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.ratings || 0) - (a.ratings || 0) || a.weight - b.weight,
        weight: (a, b) => a.weight - b.weight || a.name.localeCompare(b.name),
        price: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.weight - b.weight,
        name: (a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`),
    };
    return [...items].sort(by[sort] || by.rating);
}

/** How many filters are on (for "Clear 3 filters"). */
export function activeFilterCount(f) {
    return f.cats.length + f.brands.length
        + (f.weight.min !== undefined || f.weight.max !== undefined ? 1 : 0)
        + (f.price.min !== undefined || f.price.max !== undefined ? 1 : 0)
        + Object.keys(f.specs).length;
}

// ---- showing values -------------------------------------------------------------

/** A weight in grams as people read it: "21.6 oz (612 g)", "3.1 lb (1.4 kg)". */
export function formatWeightG(g, system = null) {
    const oz = g / 28.349523125;
    const imperial = oz < 32 ? `${Math.round(oz * 10) / 10} oz` : `${Math.round(oz / 16 * 10) / 10} lb`;
    const metric = g < 1000 ? `${Math.round(g)} g` : `${Math.round(g / 100) / 10} kg`;
    if (system === 'imperial') return imperial;
    if (system === 'metric') return metric;
    // Both, for places that don't know the reader's choice.
    return oz < 32 ? `${imperial} (${Math.round(g)} g)` : `${imperial} (${Math.round(g / 100) / 10} kg)`;
}

/** One end of a filter range, by what it filters: weight, price or a spec. */
export function formatFilterValue(key, v, system = null) {
    if (key === 'weight') return formatWeightG(v, system);
    if (key === 'price') return `$${Math.round(v)}`;
    return formatSpec(key, v, system);
}

/** "Any", "Up to 3.1 lb (1.4 kg)", "At least 850 fill", "$200 – $400". */
// The words around a range, in English unless the page says otherwise
// (server/i18n.js; the browser gets them from the page).
export const RANGE_WORDS = { any: 'Any', upTo: 'Up to {value}', atLeast: 'At least {value}' };

export function rangeLabel(key, lo, hi, facet, words = RANGE_WORDS, system = null) {
    const atMin = lo === undefined || lo <= facet.min;
    const atMax = hi === undefined || hi >= facet.max;
    const show = (v) => formatFilterValue(key, v, system);
    if (atMin && atMax) return words.any;
    if (atMin) return words.upTo.replace('{value}', show(hi));
    if (atMax) return words.atLeast.replace('{value}', show(lo));
    return `${show(lo)} – ${show(hi)}`;
}

