// One row per signed-in browser. Before this an account held a single
// session (users.token), so signing in on a phone signed the laptop out.
//
// Everyone signed in now stays signed in: their session moves over. The
// users.token column stays (unused, emptied) so that rolling back to the
// release before this one still starts; people would sign in again.

export async function up(knex) {
    await knex.raw(`
        create table if not exists sessions (
            token_hash text primary key,
            user_id uuid not null references users(user_id) on delete cascade,
            created_at timestamptz not null default now()
        );
        create index if not exists sessions_user_id_idx on sessions(user_id, created_at);
        create index if not exists sessions_created_at_idx on sessions(created_at);

        insert into sessions (token_hash, user_id)
            select token, user_id from users where token <> ''
            on conflict do nothing;
        update users set token = '' where token <> '';
    `);
}

export async function down(knex) {
    // The newest session of each account goes back to being its only one.
    await knex.raw(`
        update users set token = s.token_hash
            from (select distinct on (user_id) user_id, token_hash from sessions order by user_id, created_at desc) s
            where s.user_id = users.user_id;
        drop table if exists sessions;
    `);
}
