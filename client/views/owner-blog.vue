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
        return { posts: [], loaded: false, creating: false, error: '' };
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
