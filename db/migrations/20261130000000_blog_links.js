// What each blog post shows from the catalog (server/blog.js), so gear pages
// can list the posts they're featured in, and Explore sections the posts
// built on them: gear_ids from its gear cards, explore_slugs from its gear
// lists (/explore/<slug>?...). Kept up to date when the post is saved.

function walk(nodes, fn) {
    for (const n of nodes || []) {
        fn(n);
        if (n && n.content) walk(n.content, fn);
    }
}

export async function up(knex) {
    await knex.raw(`
        alter table blog_posts
            add column if not exists gear_ids uuid[] not null default '{}',
            add column if not exists explore_slugs text[] not null default '{}';
        create index if not exists blog_posts_gear_ids_idx on blog_posts using gin (gear_ids);
        create index if not exists blog_posts_explore_slugs_idx on blog_posts using gin (explore_slugs);
    `);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const post of await knex('blog_posts').select('id', 'content')) {
        const ids = new Set();
        const slugs = new Set();
        walk(post.content && post.content.content, (n) => {
            if (n.type === 'gearCard') for (const id of (n.attrs && n.attrs.ids) || []) if (uuid.test(id)) ids.add(id);
            if (n.type === 'gearList') {
                const m = String((n.attrs && n.attrs.href) || '').match(/^\/explore\/([a-z0-9-]+)/);
                if (m) slugs.add(m[1]);
            }
        });
        await knex('blog_posts').where({ id: post.id }).update({ gear_ids: [...ids], explore_slugs: [...slugs] });
    }
}

export async function down(knex) {
    await knex.raw(`
        drop index if exists blog_posts_gear_ids_idx;
        drop index if exists blog_posts_explore_slugs_idx;
        alter table blog_posts drop column if exists gear_ids, drop column if exists explore_slugs;
    `);
}
