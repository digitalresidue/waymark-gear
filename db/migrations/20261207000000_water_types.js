// Water gear gets its type (Filters & purifiers, Bottles, Bladders...) stored
// in specs.water_type, so Explore and the catalog pickers can show Water's
// sub-items, and gear in a loose category such as "Water Kit" lands in the
// right one. Inferred from the category or, for a loose one, the item's name
// (client/utils/explore.js inferWaterType); items that already say keep theirs.

import { parentOf, inferWaterType } from '../../client/utils/explore.js';

export async function up(knex) {
    const rows = await knex('catalog_items').whereRaw("coalesce(specs->>'water_type', '') = ''").select('id', 'category', 'name', 'specs');
    for (const r of rows) {
        if (parentOf(r.category) !== 'water') continue;
        const v = inferWaterType(r.category, r.name);
        if (v) await knex('catalog_items').where({ id: r.id }).update({ specs: JSON.stringify({ ...(r.specs || {}), water_type: v }) });
    }
}

export async function down() {
    // Leaves the types in place: they're ordinary specs the owner may have edited.
}
