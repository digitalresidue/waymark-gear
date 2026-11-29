// The blog (server/blog.js): posts the owner and admins write in the editor
// (client/views/owner-blog.vue) and everyone reads at /blog.
//
// content is the editor's document (Tiptap JSON), checked against what the
// blog allows when saved (server/blog-content.js) and turned into HTML by
// the server when shown: no HTML is ever stored, so none can be slipped in.
//
// A post is public once status is 'published' and published_at has come
// (a later date schedules it). old_slugs keeps addresses it had while
// public, which redirect to the current one.

export async function up(knex) {
    await knex.raw(`
        create table if not exists blog_posts (
            id uuid primary key default gen_random_uuid(),
            slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
            title text not null default '' check (length(title) <= 140),
            excerpt text not null default '' check (length(excerpt) <= 300),
            content jsonb not null default '{"type":"doc","content":[]}',
            feature_image text not null default '',
            feature_alt text not null default '' check (length(feature_alt) <= 200),
            tags text[] not null default '{}',
            status text not null default 'draft' check (status in ('draft', 'published')),
            published_at timestamptz,
            seo_title text not null default '' check (length(seo_title) <= 70),
            seo_description text not null default '' check (length(seo_description) <= 160),
            old_slugs text[] not null default '{}',
            author_id uuid references users(user_id) on delete set null,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
        );
        create index if not exists blog_posts_public_idx on blog_posts (published_at desc) where status = 'published';
        create index if not exists blog_posts_tags_idx on blog_posts using gin (tags);
        create index if not exists blog_posts_old_slugs_idx on blog_posts using gin (old_slugs);
    `);
}

export async function down(knex) {
    await knex.raw('drop table if exists blog_posts');
}
