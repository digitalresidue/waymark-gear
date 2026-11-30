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
                <section class="wgCard wgDevCard">
                    <p v-if="loaded && !posts.length" class="wgMuted" data-testid="blog-none">
                        No posts yet. Start one with “New post”.
                    </p>
                    <div v-else class="wgOwnerTableWrap">
                        <table class="wgDevTable" data-testid="blog-table">
                            <thead>
                                <tr><th>Post</th><th>State</th><th>Date</th><th>Tags</th><th>Words</th><th><span class="wgVisuallyHidden">Actions</span></th></tr>
                            </thead>
                            <tbody>
                                <tr v-for="p in posts" :key="p.id" data-testid="blog-row">
                                    <td>
                                        <router-link :to="`/owner/blog/${p.id}`" class="wgBlogRowTitle">
                                            {{ p.title || 'Untitled' }}
                                        </router-link>
                                        <span class="wgMuted wgBlogRowSlug">/blog/{{ p.slug }}</span>
                                    </td>
                                    <td><span class="wgBlogState" :class="`wgBlogState-${p.state}`" data-testid="blog-state">{{ stateLabel(p.state) }}</span></td>
                                    <td class="wgMuted">
                                        {{ dateOf(p) }}
                                    </td>
                                    <td class="wgMuted">
                                        {{ (p.tags || []).join(', ') }}
                                    </td>
                                    <td class="wgMono">
                                        {{ p.words }}
                                    </td>
                                    <td class="wgBlogRowActions">
                                        <a v-if="p.state === 'published'" :href="`/blog/${p.slug}`" target="_blank" rel="noopener">View</a>
                                        <a v-else :href="`/blog/preview/${p.id}`" target="_blank" rel="noopener">Preview</a>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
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
.wgOwnerBlog {
    max-width: 1100px;

    .wgBlogRowTitle {
        font-weight: 650;
    }

    .wgBlogRowSlug {
        display: block;
        font-size: 13px;
    }

    .wgBlogRowActions {
        white-space: nowrap;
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
