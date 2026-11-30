<template>
    <node-view-wrapper class="wgEdGear" :class="{ wgEdSelected: selected }" data-testid="editor-gear-list">
        <div class="wgEdGearHead" contenteditable="false" data-drag-handle>
            <span class="wgEdGearKind">Live list</span>
            <span class="wgMuted">{{ title ? `${title}: ` : '' }}{{ total }} match today{{ sortText ? `, ${sortText}` : '' }}. It updates itself as the catalog changes.</span>
        </div>
        <div class="wgEdListBar" contenteditable="false">
            <a :href="node.attrs.href" target="_blank" rel="noopener" class="wgEdListHref">{{ node.attrs.href }}</a>
            <label class="wgEdListLimit">Show
                <select :value="node.attrs.limit" data-testid="editor-list-limit" @change="updateAttributes({ limit: Number($event.target.value) })">
                    <option v-for="n in [5, 10, 15, 20, 25]" :key="n" :value="n">{{ n }}</option>
                </select>
            </label>
        </div>
        <p v-if="error" class="wgMuted" contenteditable="false">
            {{ error }}
        </p>
        <ol v-else class="wgEdListItems" contenteditable="false">
            <li v-for="i in items" :key="i.id" data-testid="editor-list-item">
                <span class="wgEdListName"><span class="wgMuted">{{ i.brand }}</span> {{ i.name }}</span>
                <span class="wgMono">{{ weight(i) }}</span>
            </li>
            <li v-if="!loading && !items.length" class="wgMuted">
                Nothing matches these filters today.
            </li>
        </ol>
        <button type="button" class="wgEdRemove" aria-label="Remove list" contenteditable="false" @click="deleteNode()">
            ×
        </button>
    </node-view-wrapper>
</template>

<script>
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import { api, formatWeightMg } from '../utils/format.js';

const SORTS = { weight: 'lightest first', price: 'cheapest first', rating: 'top rated first', name: 'by name' };

export default {
    name: 'BlogListNode',
    components: { NodeViewWrapper },
    props: nodeViewProps,
    data() {
        return { items: [], title: '', total: 0, sort: '', loading: true, error: '' };
    },
    computed: {
        sortText() {
            return SORTS[this.sort] || '';
        },
    },
    watch: {
        'node.attrs.href': { handler: 'load', immediate: true },
        'node.attrs.limit': 'load',
    },
    methods: {
        async load() {
            this.loading = true;
            try {
                const r = await api(`/api/admin/blog/list?href=${encodeURIComponent(this.node.attrs.href)}&limit=${this.node.attrs.limit}`);
                Object.assign(this, { items: r.items, title: r.title, total: r.total, sort: r.sort, error: '' });
            } catch (err) {
                this.error = err.message;
            } finally {
                this.loading = false;
            }
        },
        weight(i) {
            return formatWeightMg(i.weightMg, 'g');
        },
    },
};
</script>
