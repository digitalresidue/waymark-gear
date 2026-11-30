<template>
    <div class="wgHome">
        <siteHeader active="owner" />
        <template v-if="isAdmin">
            <ownerNav active="blog" />
            <main id="wgMain" tabindex="-1" class="wgPage wgOwner wgOwnerBlog">
                <div class="wgSectionHead">
                    <div>
                        <h1 class="wgH2">
                            Blog posts
                        </h1>
                        <p class="wgLede">
                            Write for <a href="/blog">the blog</a>. Paste a link to gear or a comparison on its own line and it becomes a live gear card.
                        </p>
                    </div>
                    <button type="button" class="wgBtn wgBtnPrimary" :disabled="creating" data-testid="blog-new" @click="create">
                        + New post
                    </button>
                </div>
                <p v-if="error" class="wgCard wgOwnerNotice" role="alert">
                    {{ error }}
                </p>
                <!-- Before promising a data post: is there enough data? -->
                <section v-if="checks" class="wgCard wgDevCard wgBlogChecks" data-testid="blog-data-checks">
                    <h2 class="wgH3">
                        Data for posts
                    </h2>
                    <div class="wgBlogCheckGrid">
                        <div>
                            <h3>Claimed vs actual</h3>
                            <p><b class="wgMono">{{ n(checks.weights.weighIns) }}</b> weigh-ins (members' own weights) across <b class="wgMono">{{ n(checks.weights.items) }}</b> catalog items.</p>
                            <p><b class="wgMono" data-testid="check-items3">{{ n(checks.weights.items3) }}</b> items have 3+ people weighing them; <b class="wgMono">{{ n(checks.weights.differ3) }}</b> of those differ from the listed weight by 5% or more (<b class="wgMono">{{ n(checks.weights.heavier3) }}</b> heavier).</p>
                            <p><b class="wgMono">{{ n(checks.weights.community) }}</b> have a community weight (10+ agreeing).</p>
                            <p class="wgBlogCheckVerdict" :class="checks.weights.items3 >= 20 ? 'wgOk' : 'wgWait'">
                                {{ checks.weights.items3 >= 20 ? 'Enough for a claimed-vs-actual post.' : 'Not yet: aim for 20+ items with 3+ weigh-ins.' }}
                            </p>
                        </div>
                        <div>
                            <h3>Price watch</h3>
                            <p><b class="wgMono">{{ n(checks.prices.priced) }}</b> catalog items have a price; <b class="wgMono" data-testid="check-tracked">{{ n(checks.prices.tracked) }}</b> have a price history (2+ prices).</p>
                            <p><b class="wgMono">{{ n(checks.prices.dropped) }}</b> are 5% or more under their 90-day high.</p>
                            <p class="wgBlogCheckVerdict" :class="checks.prices.dropped >= 10 ? 'wgOk' : 'wgWait'">
                                {{ checks.prices.dropped >= 10 ? 'Enough for a price-watch post.' : 'Not yet: aim for 10+ drops. Update catalog prices first.' }}
                            </p>
                        </div>
                    </div>
                </section>
                <section class="wgCard wgBlogPosts">
                    <p v-if="loaded && !posts.length" class="wgMuted" data-testid="blog-none">
                        No posts yet. Start one with “New post”.
                    </p>
                    <ul v-else class="wgBlogRows" data-testid="blog-table">
                        <li v-for="p in posts" :key="p.id" class="wgBlogRow" data-testid="blog-row">
                            <div class="wgBlogRowMain">
                                <router-link :to="`/owner/blog/${p.id}`" class="wgBlogRowTitle">
                                    {{ p.title || 'Untitled' }}
                                </router-link>
                                <span class="wgBlogRowSlug">/blog/{{ p.slug }}</span>
                            </div>
                            <div class="wgBlogRowMeta">
                                <span class="wgBlogState" :class="`wgBlogState-${p.state}`" data-testid="blog-state">{{ stateLabel(p.state) }}</span>
                                <span class="wgBlogRowDate">{{ dateOf(p) }}</span>
                                <span class="wgBlogRowWords">{{ n(p.words) }} {{ p.words === 1 ? 'word' : 'words' }}</span>
                                <span v-if="(p.tags || []).length" class="wgBlogRowTags">{{ p.tags.join(', ') }}</span>
                            </div>
                            <div class="wgBlogRowActions">
                                <router-link :to="`/owner/blog/${p.id}`" class="wgBtn wgBtnGhost wgBtnSmall">
                                    Edit
                                </router-link>
                                <a v-if="p.state === 'published'" :href="`/blog/${p.slug}`" target="_blank" rel="noopener" class="wgBtn wgBtnGhost wgBtnSmall">View</a>
                                <a v-else :href="`/blog/preview/${p.id}`" target="_blank" rel="noopener" class="wgBtn wgBtnGhost wgBtnSmall">Preview</a>
                            </div>
                        </li>
                    </ul>
                </section>
            </main>
        </template>
        <main v-else id="wgMain" tabindex="-1" class="wgPage">
            <p>This page is for the site's team.</p>
        </main>
        <siteFooter />
    </div>
</template>

<script>
import siteHeader from '../components/site-header.vue';
import siteFooter from '../components/site-footer.vue';
import ownerNav from '../components/owner-nav.vue';
import { api } from '../utils/format.js';

export default {
    name: 'OwnerBlog',
    components: { siteHeader, siteFooter, ownerNav },
    data() {
        return { posts: [], loaded: false, creating: false, error: '', checks: null };
    },
    computed: {
        isAdmin() {
            return Boolean(this.$store.state.account && this.$store.state.account.isAdmin);
        },
    },
    async mounted() {
        document.title = 'Blog posts — Waymark Gear';
        if (this.isAdmin) await this.load();
    },
    methods: {
        async load() {
            try {
                this.posts = (await api('/api/admin/blog')).posts;
            } catch (err) {
                this.error = err.message;
            }
            this.loaded = true;
            api('/api/admin/blog/data-checks').then((c) => { this.checks = c; }).catch(() => {});
        },
        async create() {
            this.creating = true;
            try {
                const { post } = await api('/api/admin/blog', { method: 'POST', body: JSON.stringify({ title: '' }) });
                this.$router.push(`/owner/blog/${post.id}`);
            } catch (err) {
                this.error = err.message;
            } finally {
                this.creating = false;
            }
        },
        n(v) {
            return Number(v || 0).toLocaleString();
        },
        stateLabel(s) {
            return { draft: 'Draft', scheduled: 'Scheduled', published: 'Published' }[s] || s;
        },
        dateOf(p) {
            const d = p.state === 'draft' ? p.updatedAt : p.publishedAt;
            return d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
        },
    },
};
</script>

<style lang="scss">
@import "../css/globals";

.wgOwnerBlog {
    max-width: 1100px;

    .wgSectionHead {
        align-items: flex-start;
        display: flex;
        gap: 20px;
        justify-content: space-between;
    }

    .wgLede {
        max-width: 60ch;
    }
}

// One row a post: what it is on the left, where it stands in the middle,
// what to do on the right. Stacks on a phone.
.wgBlogPosts {
    padding: 6px 0;
}

// Rows share the list's columns (subgrid), so states and dates line up.
.wgBlogRows {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    list-style: none;
    margin: 0;
    padding: 0;
}

.wgBlogRow {
    align-items: center;
    border-bottom: 1px solid var(--lp-border);
    display: grid;
    gap: 8px 24px;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    padding: 16px 22px;

    &:last-child {
        border-bottom: 0;
    }

    &:hover {
        background: var(--lp-hover-bg);
    }
}

.wgBlogRowMain {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.wgBlogRowTitle {
    color: var(--lp-text);
    font-family: $font-display;
    font-size: 18px;
    font-weight: 650;
    line-height: 1.3;
    text-decoration: none;

    &:hover {
        color: var(--lp-accent-green-deep);
        text-decoration: underline;
    }
}

.wgBlogRowSlug {
    color: var(--lp-text-secondary);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.wgBlogRowMeta {
    align-items: center;
    color: var(--lp-text-secondary);
    display: flex;
    flex-wrap: wrap;
    font-size: 14px;
    gap: 6px 14px;
    justify-content: flex-start;
}

// Fixed widths keep state, date and words in columns down the list.
.wgBlogRowMeta .wgBlogState {
    min-width: 92px;
    text-align: center;
}

.wgBlogRowDate {
    min-width: 96px;
}

.wgBlogRowWords {
    min-width: 76px;
}

.wgBlogRowTags {
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.wgBlogRowWords {
    font-family: $font-mono;
    font-size: 13px;
}

.wgBlogRowActions {
    display: flex;
    gap: 8px;
}

@media (max-width: 760px) {
    .wgOwnerBlog .wgSectionHead {
        flex-direction: column;
    }

    .wgBlogRows,
    .wgBlogRow {
        grid-template-columns: 1fr;
        padding: 14px 16px;
    }

}

.wgBlogChecks {
    margin-bottom: 18px;

    h3 {
        font-size: 15px;
        margin: 0 0 6px;
    }

    p {
        font-size: 14px;
        margin: 0 0 6px;
    }
}

.wgBlogCheckGrid {
    display: grid;
    gap: 22px;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
}

.wgBlogCheckVerdict {
    font-weight: 650;

    &.wgOk {
        color: var(--lp-accent-green-deep);
    }

    &.wgWait {
        color: var(--lp-warning-text);
    }
}

.wgBlogState {
    border-radius: 999px;
    font-size: 13px;
    font-weight: 650;
    padding: 2px 10px;
    white-space: nowrap;
}

.wgBlogState-draft {
    background: var(--lp-surface-sunken);
    color: var(--lp-text-secondary);
}

.wgBlogState-scheduled {
    background: var(--lp-warning-bg);
    color: var(--lp-warning-text);
}

.wgBlogState-published {
    background: var(--lp-active-bg);
    color: var(--lp-accent-green-deep);
}
</style>
