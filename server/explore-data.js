// An Explore filter, run on the server: what /explore/<section>?<filters>
// shows, without the page. Blog gear lists (server/blog.js) use it so a
// roundup shows what matches today, the same way Explore would.

import knex from './db.js';
import { categories as catalogCategories, toApi } from './catalog.js';
import { resolveSection, filterItem, readFilters, chosenTypes, withoutHiddenSpecs, matchesFilters, sortItems, filtersToQuery } from '../client/utils/explore.js';

const MAX_SECTION_ITEMS = 3000;

/**
 * The gear an Explore link shows: { slug, title, categories, href, sort,
 * filtered (the spec keys filtered on), total, items } with items as the
 * catalog's API entries (best weight, community, price...), first `limit`.
 * A roundup sorts lightest first unless its link says otherwise. null when
 * the section doesn't exist.
 */
export async function exploreList(href, { limit = 10 } = {}) {
    const u = new URL(href, 'https://local.invalid');
    const slug = u.pathname.split('/')[2];
    const cats = await catalogCategories();
    const section = resolveSection(slug, cats);
    if (!section) return null;
    const rows = section.categories.length
        ? await knex('catalog_items').where({ status: 'published' }).whereIn('category', section.categories).limit(MAX_SECTION_ITEMS)
        : [];
    const entries = rows.map(toApi);
    const items = entries.map(filterItem);
    const params = new URLSearchParams(u.search);
    if (!params.get('sort')) params.set('sort', 'weight');
    const parsed = readFilters(params);
    const filters = withoutHiddenSpecs(parsed, chosenTypes(parsed, items));
    const shown = sortItems(items.filter((i) => matchesFilters(i, filters)), filters.sort);
    const byId = new Map(entries.map((e) => [e.id, e]));
    const query = filtersToQuery(filters);
    return {
        slug: section.slug,
        title: section.title,
        categories: section.categories,
        // The live filter, sorted as the list is ("See all" goes there).
        href: `/explore/${section.slug}${query ? `?${query}` : ''}`,
        sort: filters.sort,
        filtered: Object.keys(filters.specs),
        total: shown.length,
        items: shown.slice(0, limit).map((i) => byId.get(i.id)),
    };
}
