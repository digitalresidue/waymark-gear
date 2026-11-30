// The blog editor's building blocks (client/views/owner-blog-edit.vue):
// Tiptap with the blog's own blocks. What it makes is checked again by the
// server (server/blog-content.js), which is the one that decides.
//
//   image     one of our uploads, with alt text and a caption
//   youtube   a video, by id
//   gearCard  one catalog item, or 2–4 compared
//   gearList  what an Explore filter shows today, as a table
//
// Pasting a link on its own line makes the block it stands for: a YouTube
// link a video, a gear page or a comparison a gear card, an Explore link
// (filters and sort and all) a live list.

import { Node, mergeAttributes, Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { VueNodeViewRenderer } from '@tiptap/vue-3';

import { youTubeVideoId, gearLink, exploreLink } from './blog-links.js';
import imageView from '../components/blog-image-node.vue';
import youtubeView from '../components/blog-youtube-node.vue';
import gearView from '../components/blog-gear-node.vue';
import listView from '../components/blog-list-node.vue';

// Our own site's names, for links to gear here.
export const siteHosts = () => [...new Set(['waymarkgear.com', typeof location !== 'undefined' ? location.hostname.replace(/^www\./, '') : ''].filter(Boolean))];

export const BlogImage = Node.create({
    name: 'image',
    group: 'block',
    atom: true,
    draggable: true,
    addAttributes() {
        return {
            src: { default: '' },
            alt: { default: '' },
            caption: { default: '' },
        };
    },
    parseHTML() {
        return [{ tag: 'figure[data-blog-image] img', getAttrs: (el) => ({ src: el.getAttribute('src'), alt: el.getAttribute('alt') || '' }) }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['figure', { 'data-blog-image': '' }, ['img', mergeAttributes({ src: HTMLAttributes.src, alt: HTMLAttributes.alt })]];
    },
    addNodeView() {
        return VueNodeViewRenderer(imageView);
    },
});

export const BlogYouTube = Node.create({
    name: 'youtube',
    group: 'block',
    atom: true,
    draggable: true,
    addAttributes() {
        return { videoId: { default: '' }, caption: { default: '' } };
    },
    parseHTML() {
        return [{ tag: 'div[data-youtube]', getAttrs: (el) => ({ videoId: el.getAttribute('data-youtube') }) }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['div', { 'data-youtube': HTMLAttributes.videoId }];
    },
    addNodeView() {
        return VueNodeViewRenderer(youtubeView);
    },
});

export const GearCard = Node.create({
    name: 'gearCard',
    group: 'block',
    atom: true,
    draggable: true,
    addAttributes() {
        return { ids: { default: [] }, mode: { default: 'item' } };
    },
    parseHTML() {
        return [{ tag: 'div[data-gear-card]', getAttrs: (el) => ({ ids: String(el.getAttribute('data-gear-card') || '').split(',').filter(Boolean) }) }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['div', { 'data-gear-card': (HTMLAttributes.ids || []).join(',') }];
    },
    addNodeView() {
        return VueNodeViewRenderer(gearView);
    },
});

// A live list: what an Explore link shows today (server/explore-data.js).
export const GearList = Node.create({
    name: 'gearList',
    group: 'block',
    atom: true,
    draggable: true,
    addAttributes() {
        return { href: { default: '' }, limit: { default: 10 } };
    },
    parseHTML() {
        return [{ tag: 'div[data-gear-list]', getAttrs: (el) => ({ href: el.getAttribute('data-gear-list') }) }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['div', { 'data-gear-list': HTMLAttributes.href }];
    },
    addNodeView() {
        return VueNodeViewRenderer(listView);
    },
});

/**
 * Put a block in: after a selected card or picture (never over it), else
 * where the cursor is.
 */
export function insertBlock(editor, block) {
    const { selection } = editor.state;
    if (selection.node) editor.chain().focus().insertContentAt(selection.to, block).run();
    else editor.chain().focus().insertContent(block).run();
}

/** What a pasted link stands for: a block to insert, or null. */
export function blockForLink(text) {
    const s = String(text || '').trim();
    if (!s || /\s/.test(s)) return null;
    const gear = gearLink(s, siteHosts());
    if (gear) return { type: 'gearCard', attrs: gear };
    const list = exploreLink(s, siteHosts());
    if (list) return { type: 'gearList', attrs: { href: list.href, limit: 10 } };
    const video = youTubeVideoId(s);
    if (video && /^https?:\/\//.test(s)) return { type: 'youtube', attrs: { videoId: video, caption: '' } };
    return null;
}

// Paste a lone gear or YouTube link: its block. Paste or drop pictures:
// upload them (onFiles) and insert them.
export const BlogPaste = Extension.create({
    name: 'blogPaste',
    addOptions() {
        return { onFiles: null };
    },
    addProseMirrorPlugins() {
        const { onFiles } = this.options;
        const editor = this.editor;
        const pictures = (list) => [...(list || [])].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
        return [new Plugin({
            key: new PluginKey('blogPaste'),
            props: {
                handlePaste(view, event) {
                    const files = pictures(event.clipboardData && event.clipboardData.files);
                    if (files.length && onFiles) {
                        onFiles(files);
                        return true;
                    }
                    const block = blockForLink(event.clipboardData && event.clipboardData.getData('text/plain'));
                    if (!block) return false;
                    insertBlock(editor, block);
                    return true;
                },
                handleDrop(view, event) {
                    const files = pictures(event.dataTransfer && event.dataTransfer.files);
                    if (!files.length || !onFiles) return false;
                    event.preventDefault();
                    onFiles(files);
                    return true;
                },
            },
        })];
    },
});
