<template>
    <div class="wgBlogEditor">
        <template v-if="isAdmin">
            <!-- The bar: back, where it stands, saving, preview, settings, publish. -->
            <header class="wgEdBar">
                <router-link to="/owner/blog" class="wgEdBack" data-testid="editor-back">
                    ← Posts
                </router-link>
                <span v-if="post" class="wgBlogState" :class="`wgBlogState-${post.state}`" data-testid="editor-state">{{ stateLabel }}</span>
                <span class="wgEdSaved wgMuted" role="status" data-testid="editor-saved">{{ saveText }}</span>
                <span class="wgEdBarEnd">
                    <a v-if="post" class="wgBtn wgBtnGhost wgBtnSmall" :href="post.state === 'published' ? `/blog/${post.slug}` : `/blog/preview/${post.id}`" target="_blank" rel="noopener" data-testid="editor-preview">{{ post.state === 'published' ? 'View' : 'Preview' }}</a>
                    <button type="button" class="wgBtn wgBtnGhost wgBtnSmall" :aria-expanded="String(settingsOpen)" data-testid="editor-settings-toggle" @click="settingsOpen = !settingsOpen">Settings</button>
                    <template v-if="post">
                        <button v-if="post.status === 'published'" type="button" class="wgBtn wgBtnGhost wgBtnSmall" data-testid="editor-unpublish" @click="unpublish">Unpublish</button>
                        <button type="button" class="wgBtn wgBtnPrimary wgBtnSmall" :disabled="publishing" data-testid="editor-publish" @click="publish">{{ publishLabel }}</button>
                    </template>
                </span>
            </header>
            <p v-if="error" class="wgEdError" role="alert" data-testid="editor-error">
                {{ error }}
            </p>

            <div v-if="post" class="wgEdLayout" :class="{ wgEdWithSettings: settingsOpen }">
                <main id="wgMain" tabindex="-1" class="wgEdCanvas">
                    <!-- Featured image: the card's picture and the post's opening picture. -->
                    <div class="wgEdFeature" :class="{ wgEdFeatureEmpty: !post.featureImage }" data-testid="editor-feature">
                        <template v-if="post.featureImage">
                            <img :src="post.featureImage" alt="">
                            <input v-model="post.featureAlt" class="wgInput" placeholder="Describe the picture (alt text)" aria-label="Featured image alt text" data-testid="editor-feature-alt" @input="touch('featureAlt')">
                            <button type="button" class="wgEdRemove" aria-label="Remove featured image" @click="post.featureImage = ''; touch('featureImage')">
                                ×
                            </button>
                        </template>
                        <label v-else class="wgEdFeatureAdd">
                            <input type="file" accept="image/jpeg,image/png,image/webp" class="wgVisuallyHidden" data-testid="editor-feature-upload" @change="uploadFeature">
                            <span>{{ uploadingFeature ? 'Uploading…' : '+ Add a featured image' }}</span>
                        </label>
                    </div>

                    <textarea ref="title" v-model="post.title" class="wgEdTitle" rows="1" placeholder="Post title" aria-label="Title" maxlength="140" data-testid="editor-title" @input="touch('title'); grow($event)" />
                    <textarea v-model="post.excerpt" class="wgEdExcerpt" rows="2" placeholder="Excerpt: a sentence or two for cards and search results" aria-label="Excerpt" maxlength="300" data-testid="editor-excerpt" @input="touch('excerpt'); grow($event)" />

                    <!-- The toolbar stays in reach while writing. -->
                    <div v-if="editor" class="wgEdTools" role="toolbar" aria-label="Formatting" data-testid="editor-toolbar">
                        <button v-for="b in tools" :key="b.id" type="button" class="wgEdTool" :class="{ wgActive: b.active && b.active() }" :aria-pressed="b.active ? String(Boolean(b.active())) : undefined" :title="b.label" :aria-label="b.label" :data-testid="`tool-${b.id}`" @click="b.run()">
                            <!-- eslint-disable-next-line vue/no-v-html -- our own fixed icons -->
                            <span v-html="b.icon" />
                        </button>
                        <label class="wgEdTool" title="Picture" aria-label="Add a picture">
                            <input type="file" accept="image/jpeg,image/png,image/webp" class="wgVisuallyHidden" multiple data-testid="tool-image" @change="uploadInline">
                            <!-- eslint-disable-next-line vue/no-v-html -- our own fixed icon -->
                            <span v-html="icons.image" />
                        </label>
                    </div>
                    <editor-content :editor="editor" class="wgEdBody" data-testid="editor-body" />
                    <p class="wgEdHint wgMuted">
                        Tip: paste a gear link (<code>/g/…</code>) or a comparison (<code>/compare?ids=…</code>) on its own line for a live gear card, an Explore link with filters (<code>/explore/…?…</code>) for a live list, or a YouTube link for a video. Drop pictures anywhere.
                    </p>
                </main>

                <aside v-if="settingsOpen" class="wgEdSettings" aria-label="Post settings" data-testid="editor-settings">
                    <h2 class="wgEdSettingsH">
                        Post settings
                    </h2>
                    <label class="wgField">Address
                        <span class="wgEdSlug"><span class="wgMuted">/blog/</span><input v-model="post.slug" class="wgInput" data-testid="editor-slug" @change="touch('slug')"></span>
                    </label>
                    <label class="wgField">Tags
                        <input v-model="tagsText" class="wgInput" placeholder="Gear reviews, Shelters" data-testid="editor-tags" @change="post.tags = splitTags(tagsText); touch('tags')">
                        <span class="wgMuted wgEdNote">Separate with commas. The first is the card's label.</span>
                    </label>
                    <label class="wgField">Publish date
                        <input v-model="dateText" type="datetime-local" class="wgInput" data-testid="editor-date" @change="setDate">
                        <span class="wgMuted wgEdNote">A later date schedules the post: it goes up on its own then.</span>
                    </label>

                    <h3 class="wgEdSettingsH">
                        Search
                    </h3>
                    <label class="wgField"><span class="wgEdLabelRow">Search title <span class="wgEdCount" :class="{ wgEdOver: seoTitle.length > 60 }">{{ seoTitle.length }}/60</span></span>
                        <input v-model="post.seoTitle" class="wgInput" :placeholder="post.title" maxlength="70" data-testid="editor-seo-title" @input="touch('seoTitle')">
                    </label>
                    <label class="wgField"><span class="wgEdLabelRow">Meta description <span class="wgEdCount" :class="{ wgEdOver: seoDescription.length > 155 }">{{ seoDescription.length }}/155</span></span>
                        <textarea v-model="post.seoDescription" class="wgInput" rows="3" :placeholder="post.excerpt" maxlength="160" data-testid="editor-seo-description" @input="touch('seoDescription')" />
                    </label>
                    <!-- Roughly how Google shows it. -->
                    <div class="wgEdGoogle" aria-label="Search result preview" data-testid="editor-google">
                        <span class="wgEdGoogleSite">waymarkgear.com › blog › {{ post.slug }}</span>
                        <span class="wgEdGoogleTitle">{{ truncate(seoTitle, 60) }}</span>
                        <span class="wgEdGoogleDesc">{{ truncate(seoDescription || 'Add an excerpt or a meta description: search engines show it under the title.', 158) }}</span>
                    </div>
                    <!-- And how a shared link looks. -->
                    <div class="wgEdSocial" aria-label="Shared link preview">
                        <img v-if="post.featureImage" :src="post.featureImage" alt="">
                        <span class="wgEdSocialText"><span class="wgMuted">WAYMARKGEAR.COM</span><b>{{ seoTitle }}</b><span>{{ truncate(seoDescription, 110) }}</span></span>
                    </div>

                    <button type="button" class="wgBtn wgBtnGhost wgEdDelete" data-testid="editor-delete" @click="remove">
                        Delete post
                    </button>
                </aside>
            </div>
        </template>
        <main v-else id="wgMain" tabindex="-1" class="wgPage">
            <p>This page is for the site's team.</p>
        </main>
    </div>
</template>

<script>
import { Editor, EditorContent } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';

import { api } from '../utils/format.js';
import { BlogImage, BlogYouTube, GearCard, GearList, BlogPaste, blockForLink, insertBlock } from '../utils/blog-editor.js';

const SAVE_DELAY = 1200;

const svg = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const icons = {
    h2: svg('<path d="M4 6v12M12 6v12M4 12h8"/><path d="M16 10a2.5 2.5 0 1 1 4 2l-4 5h4"/>'),
    h3: svg('<path d="M4 6v12M12 6v12M4 12h8"/><path d="M16 9h4l-2.5 3a2.5 2.5 0 1 1-1.5 4.5"/>'),
    bold: svg('<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>'),
    italic: svg('<path d="M14 5h-4M14 19h-4M14 5l-4 14"/>'),
    link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    bullets: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
    numbers: svg('<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1.5v4M4 9h3M4 15h3l-3 3.5h3"/>'),
    quote: svg('<path d="M7 17c-2 0-3-1.5-3-4 0-3 2-6 5-7M17 17c-2 0-3-1.5-3-4 0-3 2-6 5-7"/>'),
    divider: svg('<path d="M4 12h16"/><circle cx="8" cy="7" r=".6"/><circle cx="12" cy="7" r=".6"/><circle cx="16" cy="7" r=".6"/>'),
    video: svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10 9.5 4.5 2.5-4.5 2.5z"/>'),
    gear: svg('<path d="M7 7h10l1.5 13h-13z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>'),
    list: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 9v11"/>'),
    image: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>'),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
};

// datetime-local wants local time without a zone.
const localInput = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default {
    name: 'OwnerBlogEdit',
    components: { EditorContent },
    data() {
        return {
            post: null, editor: null, error: '', dirty: new Set(), saving: false, savedAt: null, timer: null,
            settingsOpen: typeof window !== 'undefined' && window.innerWidth > 1100, publishing: false, uploadingFeature: false,
            tagsText: '', dateText: '', icons,
        };
    },
    computed: {
        isAdmin() {
            return Boolean(this.$store.state.account && this.$store.state.account.isAdmin);
        },
        stateLabel() {
            return { draft: 'Draft', scheduled: 'Scheduled', published: 'Published' }[this.post.state];
        },
        publishLabel() {
            if (!this.post) return 'Publish';
            if (this.post.status === 'published') return this.dirty.size ? 'Update' : 'Updated';
            return this.post.publishedAt && new Date(this.post.publishedAt) > new Date() ? 'Schedule' : 'Publish';
        },
        saveText() {
            if (this.saving) return 'Saving…';
            if (this.dirty.size) return 'Unsaved changes';
            return this.savedAt ? 'Saved' : '';
        },
        seoTitle() {
            return this.post.seoTitle || this.post.title || '';
        },
        seoDescription() {
            return this.post.seoDescription || this.post.excerpt || '';
        },
        tools() {
            const e = this.editor;
            const chain = () => e.chain().focus();
            return [
                { id: 'h2', label: 'Heading', icon: icons.h2, run: () => chain().toggleHeading({ level: 2 }).run(), active: () => e.isActive('heading', { level: 2 }) },
                { id: 'h3', label: 'Subheading', icon: icons.h3, run: () => chain().toggleHeading({ level: 3 }).run(), active: () => e.isActive('heading', { level: 3 }) },
                { id: 'bold', label: 'Bold', icon: icons.bold, run: () => chain().toggleBold().run(), active: () => e.isActive('bold') },
                { id: 'italic', label: 'Italic', icon: icons.italic, run: () => chain().toggleItalic().run(), active: () => e.isActive('italic') },
                { id: 'link', label: 'Link', icon: icons.link, run: () => this.setLink(), active: () => e.isActive('link') },
                { id: 'bullets', label: 'Bullet list', icon: icons.bullets, run: () => chain().toggleBulletList().run(), active: () => e.isActive('bulletList') },
                { id: 'numbers', label: 'Numbered list', icon: icons.numbers, run: () => chain().toggleOrderedList().run(), active: () => e.isActive('orderedList') },
                { id: 'quote', label: 'Quote', icon: icons.quote, run: () => chain().toggleBlockquote().run(), active: () => e.isActive('blockquote') },
                { id: 'divider', label: 'Divider', icon: icons.divider, run: () => chain().setHorizontalRule().run() },
                { id: 'video', label: 'YouTube video', icon: icons.video, run: () => this.insertFromLink('Paste a YouTube link', 'youtube') },
                { id: 'gear', label: 'Gear card', icon: icons.gear, run: () => this.insertFromLink('Paste a link to gear (/g/…) or a comparison (/compare?ids=…)', 'gearCard') },
                { id: 'list', label: 'Live list from Explore', icon: icons.list, run: () => this.insertFromLink('Paste an Explore link with its filters and sort (e.g. /explore/shelter?…&sort=weight)', 'gearList') },
                { id: 'undo', label: 'Undo', icon: icons.undo, run: () => chain().undo().run() },
                { id: 'redo', label: 'Redo', icon: icons.redo, run: () => chain().redo().run() },
            ];
        },
    },
    async mounted() {
        document.title = 'Edit post — Waymark Gear';
        if (!this.isAdmin) return;
        try {
            const { post } = await api(`/api/admin/blog/${encodeURIComponent(this.$route.params.id)}`);
            this.post = post;
            this.tagsText = (post.tags || []).join(', ');
            this.dateText = localInput(post.publishedAt);
            this.savedAt = post.updatedAt;
        } catch (err) {
            this.error = err.message;
            return;
        }
        this.editor = new Editor({
            content: this.post.content,
            extensions: [
                StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'] } }),
                Placeholder.configure({ placeholder: 'Start writing… paste a gear link for a gear card.' }),
                BlogImage,
                BlogYouTube,
                GearCard,
                GearList,
                BlogPaste.configure({ onFiles: (files) => this.uploadFiles(files) }),
            ],
            onUpdate: () => this.touch('content'),
        });
        this.$nextTick(() => {
            this.growAll();
            if (!this.post.title && this.$refs.title) this.$refs.title.focus();
        });
        // Measured again once the big font is in, and when the window changes.
        if (document.fonts) document.fonts.ready.then(() => this.growAll());
        window.addEventListener('resize', this.growAll);
        window.addEventListener('beforeunload', this.warnUnsaved);
    },
    beforeUnmount() {
        window.removeEventListener('beforeunload', this.warnUnsaved);
        window.removeEventListener('resize', this.growAll);
        if (this.dirty.size) this.save();
        if (this.editor) this.editor.destroy();
    },
    methods: {
        touch(field) {
            this.dirty.add(field);
            this.dirty = new Set(this.dirty);
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.save(), SAVE_DELAY);
        },
        async save(extra = {}) {
            clearTimeout(this.timer);
            if (this.saving) {
                // One save at a time; this one follows.
                this.timer = setTimeout(() => this.save(extra), 300);
                return null;
            }
            const fields = [...this.dirty];
            const body = { ...extra };
            for (const f of fields) body[f] = f === 'content' ? this.editor.getJSON() : this.post[f];
            if (!Object.keys(body).length) return this.post;
            this.saving = true;
            this.dirty = new Set();
            try {
                const { post } = await api(`/api/admin/blog/${this.post.id}`, { method: 'PUT', body: JSON.stringify(body) });
                // Keep what's being typed; take what the server decided.
                for (const k of ['slug', 'state', 'status', 'publishedAt', 'updatedAt', 'tags']) this.post[k] = post[k];
                this.tagsText = (post.tags || []).join(', ');
                this.dateText = localInput(post.publishedAt);
                this.savedAt = post.updatedAt;
                this.error = '';
                return post;
            } catch (err) {
                for (const f of fields) this.dirty.add(f);
                this.dirty = new Set(this.dirty);
                this.error = err.message;
                return null;
            } finally {
                this.saving = false;
            }
        },
        async publish() {
            this.publishing = true;
            const scheduled = this.post.publishedAt && new Date(this.post.publishedAt) > new Date();
            await this.save({ status: 'published', ...(scheduled || this.post.publishedAt ? {} : { publishedAt: new Date().toISOString() }) });
            this.publishing = false;
        },
        async unpublish() {
            if (!window.confirm('Take this post off the blog? It stays here as a draft.')) return;  
            await this.save({ status: 'draft' });
        },
        async remove() {
            if (!window.confirm('Delete this post for good?')) return;  
            try {
                await api(`/api/admin/blog/${this.post.id}`, { method: 'DELETE' });
                this.dirty = new Set();
                this.$router.push('/owner/blog');
            } catch (err) {
                this.error = err.message;
            }
        },
        setDate() {
            this.post.publishedAt = this.dateText ? new Date(this.dateText).toISOString() : null;
            this.touch('publishedAt');
        },
        splitTags(text) {
            return text.split(',').map((s) => s.trim()).filter(Boolean);
        },
        setLink() {
            const prev = this.editor.getAttributes('link').href || '';
            const href = window.prompt('Link to', prev);  
            if (href === null) return;
            const chain = this.editor.chain().focus().extendMarkRange('link');
            if (!href.trim()) chain.unsetLink().run();
            else chain.setLink({ href: href.trim() }).run();
        },
        insertFromLink(question, want) {
            const link = window.prompt(question);  
            if (!link) return;
            const block = blockForLink(link);
            if (!block || block.type !== want) {
                this.error = { youtube: 'That isn\'t a YouTube link.', gearList: 'That isn\'t a link to Explore on Waymark Gear.' }[want] || 'That isn\'t a link to gear or a comparison on Waymark Gear.';
                return;
            }
            this.error = '';
            insertBlock(this.editor, block);
        },
        async upload(file) {
            const form = new FormData();
            form.append('image', file);
            const res = await fetch('/api/admin/blog/image', { method: 'POST', body: form, credentials: 'same-origin' });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body.message || 'That upload didn\'t work.');
            return body;
        },
        async uploadFiles(files) {
            for (const file of files) {
                try {
                    const { url } = await this.upload(file);
                    insertBlock(this.editor, { type: 'image', attrs: { src: url, alt: '', caption: '' } });
                } catch (err) {
                    this.error = err.message;
                }
            }
        },
        uploadInline(evt) {
            const files = [...evt.target.files];
            evt.target.value = '';
            this.uploadFiles(files);
        },
        async uploadFeature(evt) {
            const file = evt.target.files[0];
            evt.target.value = '';
            if (!file) return;
            this.uploadingFeature = true;
            try {
                const { url } = await this.upload(file);
                this.post.featureImage = url;
                this.touch('featureImage');
            } catch (err) {
                this.error = err.message;
            } finally {
                this.uploadingFeature = false;
            }
        },
        growAll() {
            if (!this.$el || !this.$el.querySelectorAll) return;
            for (const el of this.$el.querySelectorAll('.wgEdTitle, .wgEdExcerpt')) this.grow({ target: el });
        },
        grow(evt) {
            const el = evt.target;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
        },
        truncate(s, n) {
            const t = String(s || '');
            return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
        },
        warnUnsaved(evt) {
            if (!this.dirty.size) return;
            evt.preventDefault();
            evt.returnValue = '';
        },
    },
};
</script>

<style lang="scss">
@import "../css/globals";

// The writing view: a calm page, the toolbar at hand, settings to the side.
.wgBlogEditor {
    background: var(--lp-bg);
    min-height: 100vh;
}

.wgEdBar {
    align-items: center;
    background: var(--lp-surface);
    border-bottom: 1px solid var(--lp-border);
    display: flex;
    gap: 14px;
    padding: 10px 18px;
    position: sticky;
    top: 0;
    z-index: 20;
}

.wgEdBack {
    color: var(--lp-text);
    font-weight: 650;
    text-decoration: none;
}

.wgEdSaved {
    font-size: 14px;
}

.wgEdBarEnd {
    display: flex;
    gap: 8px;
    margin-left: auto;
}

.wgEdError {
    background: var(--lp-alert-bg);
    border-bottom: 1px solid var(--lp-alert-border);
    margin: 0;
    padding: 10px 18px;
}

.wgEdLayout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);

    &.wgEdWithSettings {
        grid-template-columns: minmax(0, 1fr) 360px;
    }
}

.wgEdCanvas {
    margin: 0 auto;
    max-width: 760px;
    padding: 32px 20px 120px;
    width: 100%;
}

.wgEdFeature {
    margin-bottom: 22px;
    position: relative;

    img {
        aspect-ratio: 16 / 9;
        border-radius: 18px;
        display: block;
        margin-bottom: 8px;
        object-fit: cover;
        width: 100%;
    }
}

.wgEdFeatureAdd {
    border: 1.5px dashed var(--lp-border-strong);
    border-radius: 14px;
    color: var(--lp-text-secondary);
    cursor: pointer;
    display: block;
    font-weight: 600;
    padding: 18px;
    text-align: center;

    &:hover,
    &:focus-within {
        border-color: var(--lp-accent-green-deep);
        color: var(--lp-accent-green-deep);
    }
}

.wgBlogEditor .wgEdTitle,
.wgBlogEditor .wgEdExcerpt {
    background: transparent;
    field-sizing: content;
    border-radius: 0;
    box-shadow: none;
    min-height: 0;
    border: 0;
    color: var(--lp-text);
    display: block;
    outline: none;
    overflow: hidden;
    padding: 0;
    resize: none;
    width: 100%;
}

.wgBlogEditor .wgEdTitle {
    font-family: $font-display;
    font-size: clamp(32px, 5vw, 46px);
    font-stretch: 108%;
    font-weight: 800;
    letter-spacing: -0.015em;
    line-height: 1.1;
    margin-bottom: 12px;
}

.wgBlogEditor .wgEdExcerpt {
    color: var(--lp-text-secondary);
    font-size: 20px;
    line-height: 1.5;
    margin-bottom: 18px;
}

.wgEdTools {
    background: var(--lp-surface);
    border: 1px solid var(--lp-border);
    border-radius: 12px;
    box-shadow: 0 4px 14px rgba(20, 33, 27, 0.06);
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-bottom: 18px;
    padding: 4px;
    position: sticky;
    top: 62px;
    z-index: 10;
}

.wgEdTool {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 8px;
    color: var(--lp-text);
    cursor: pointer;
    display: inline-flex;
    height: 36px;
    justify-content: center;
    width: 36px;

    &:hover,
    &:focus-within {
        background: var(--lp-hover-bg);
    }

    &.wgActive {
        background: var(--lp-primary);
        color: var(--lp-primary-ink);
    }

    span {
        display: inline-flex;
    }
}

// The writing area looks like the post will.
.wgEdBody .tiptap {
    font-size: 19px;
    line-height: 1.72;
    min-height: 320px;
    outline: none;

    > * + * {
        margin-top: 1.1em;
    }

    p,
    ul,
    ol,
    blockquote {
        margin-bottom: 0;
    }

    h2,
    h3,
    h4 {
        font-family: $font-display;
        line-height: 1.25;
        margin-bottom: 0;
    }

    h2 {
        font-size: 30px;
    }

    h3 {
        font-size: 24px;
    }

    a {
        color: var(--lp-link-blue);
        text-decoration: underline;
    }

    blockquote {
        border-left: 4px solid var(--lp-accent);
        font-style: italic;
        margin-left: 0;
        padding-left: 20px;
    }

    hr {
        border: 0;
        border-top: 2px dotted var(--lp-border-strong);
        margin: 2em 0;
    }

    p.is-editor-empty:first-child::before {
        color: var(--lp-text-secondary);
        content: attr(data-placeholder);
        float: left;
        height: 0;
        pointer-events: none;
    }
}

.wgEdHint {
    font-size: 14px;
    margin-top: 32px;
}

// Pictures, videos and gear cards in the editor.
.wgEdFigure,
.wgEdGear {
    border: 2px solid transparent;
    border-radius: 18px;
    position: relative;

    &.wgEdSelected {
        border-color: var(--lp-accent-green);
    }
}

.wgEdFigure img {
    border-radius: 14px;
    display: block;
    width: 100%;
}

.wgEdVideo {
    aspect-ratio: 16 / 9;
    background: #000;
    border-radius: 14px;
    overflow: hidden;

    iframe {
        border: 0;
        height: 100%;
        pointer-events: none;
        width: 100%;
    }
}

.wgEdFigureFields {
    display: grid;
    gap: 6px;
    margin-top: 8px;

    .wgInput {
        font-size: 14px;
    }
}

.wgEdMissing {
    border-color: var(--lp-warning-border);
}

.wgEdRemove {
    align-items: center;
    background: var(--lp-surface);
    border: 1px solid var(--lp-border-strong);
    border-radius: 50%;
    cursor: pointer;
    display: inline-flex;
    font-size: 18px;
    height: 30px;
    justify-content: center;
    position: absolute;
    right: 10px;
    top: 10px;
    width: 30px;
}

.wgEdGear {
    background: var(--lp-surface);
    border-color: var(--lp-border);
    padding: 14px;
}

.wgEdGearHead {
    display: flex;
    flex-wrap: wrap;
    font-size: 13px;
    gap: 4px 10px;
    margin-bottom: 10px;
    padding-right: 36px;
}

.wgEdGearKind {
    color: var(--lp-accent-green-deep);
    font-weight: 700;
    text-transform: uppercase;
}

.wgEdGearItems {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(var(--cols, 1), minmax(0, 1fr));
}

.wgEdGearItem {
    align-items: center;
    display: flex;
    gap: 10px;
    min-width: 0;

    img,
    .wgEdGearNoPhoto {
        background: #fff;
        border: 1px solid var(--lp-border);
        border-radius: 10px;
        flex: none;
        height: 56px;
        object-fit: contain;
        width: 56px;
    }

    .wgEdGearNoPhoto {
        align-items: center;
        display: inline-flex;
        font-weight: 700;
        justify-content: center;
    }
}

.wgEdListBar {
    align-items: center;
    display: flex;
    font-size: 13px;
    gap: 12px;
    justify-content: space-between;
    margin-bottom: 8px;
}

.wgEdListHref {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.wgEdListLimit {
    flex: none;
}

.wgEdListItems {
    font-size: 14px;
    margin: 0;
    padding-left: 22px;

    li {
        display: flex;
        gap: 12px;
        justify-content: space-between;
        padding: 3px 0;
    }
}

.wgEdGearText {
    display: flex;
    flex-direction: column;
    font-size: 14px;
    line-height: 1.35;
    min-width: 0;
}

// Settings.
.wgEdSettings {
    background: var(--lp-surface);
    border-left: 1px solid var(--lp-border);
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-height: calc(100vh - 57px);
    overflow-y: auto;
    padding: 20px;
    position: sticky;
    top: 57px;

    .wgField {
        display: flex;
        flex-direction: column;
        font-size: 14px;
        font-weight: 600;
        gap: 4px;
    }
}

.wgEdSettingsH {
    font-family: $font-display;
    font-size: 18px;
    margin: 6px 0 0;
}

.wgEdSlug {
    align-items: center;
    display: flex;
    gap: 4px;
    font-weight: 400;
}

.wgEdNote {
    font-size: 13px;
    font-weight: 400;
}

.wgEdLabelRow {
    display: flex;
    justify-content: space-between;
}

.wgEdCount {
    color: var(--lp-text-secondary);
    font-weight: 400;

    &.wgEdOver {
        color: var(--lp-danger);
    }
}

.wgEdGoogle {
    border: 1px solid var(--lp-border);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    font-family: Arial, sans-serif;
    gap: 2px;
    padding: 12px;
}

.wgEdGoogleSite {
    color: var(--lp-text-secondary);
    font-size: 12px;
}

.wgEdGoogleTitle {
    color: #1a0dab;
    font-size: 18px;
    line-height: 1.3;

    [data-theme="dark"] & {
        color: #8ab4f8;
    }
}

.wgEdGoogleDesc {
    color: var(--lp-text-secondary);
    font-size: 13px;
    line-height: 1.5;
}

.wgEdSocial {
    border: 1px solid var(--lp-border);
    border-radius: 12px;
    overflow: hidden;

    img {
        aspect-ratio: 1.91;
        display: block;
        object-fit: cover;
        width: 100%;
    }
}

.wgEdSocialText {
    display: flex;
    flex-direction: column;
    font-size: 13px;
    gap: 2px;
    padding: 10px 12px;
}

.wgEdDelete {
    align-self: flex-start;
    color: var(--lp-danger);
    margin-top: 10px;
}

@media (max-width: 1100px) {
    .wgEdLayout.wgEdWithSettings {
        grid-template-columns: minmax(0, 1fr);
    }

    .wgEdSettings {
        border-left: 0;
        border-top: 1px solid var(--lp-border);
        max-height: none;
        position: static;
    }
}
</style>
