// Views of published packs, a row a pack a day (server/kit-views.js). The
// homepage's featured packs are the most viewed of the last 30 days, picked
// once a day. Rows older than 60 days are pruned.

export async function up(knex) {
    await knex.raw(`
        create table if not exists kit_views (
            external_id text not null references list(external_id) on delete cascade,
            day date not null,
            views integer not null default 0,
            primary key (external_id, day)
        );
        create index if not exists kit_views_day_idx on kit_views (day);
    `);
}

export async function down(knex) {
    await knex.raw('drop table if exists kit_views');
}
