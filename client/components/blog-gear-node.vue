<template>
    <node-view-wrapper class="wgEdGear" :class="{ wgEdSelected: selected }" data-testid="editor-gear-card">
        <div class="wgEdGearHead" contenteditable="false" data-drag-handle>
            <span class="wgEdGearKind">{{ items.length > 1 ? `Comparison · ${items.length} items` : 'Gear card' }}</span>
            <span class="wgMuted">Live from the catalog: weight, price and photo stay current.</span>
        </div>
        <p v-if="error" class="wgMuted" contenteditable="false">
            {{ error }}
        </p>
        <div v-else class="wgEdGearItems" :style="{ '--cols': Math.max(1, items.length) }" contenteditable="false">
            <div v-for="i in items" :key="i.id" class="wgEdGearItem" data-testid="editor-gear-item">
                <img v-if="i.imageUrl" :src="i.imageUrl" alt="">
                <span v-else class="wgEdGearNoPhoto" aria-hidden="true">{{ (i.name || '?').charAt(0) }}</span>
                <span class="wgEdGearText">
                    <span class="wgMuted">{{ i.brand }}</span>
                    <b>{{ i.name }}</b>
                    <span class="wgMono">{{ weight(i) }}<template v-if="i.community"> · ✓ {{ i.community.count }} weighed</template></span>
                </span>
            </div>
            <p v-if="!loading && !items.length" class="wgMuted">
                None of this gear is in the catalog.
            </p>
        </div>
        <button type="button" class="wgEdRemove" aria-label="Remove gear card" contenteditable="false" @click="deleteNode()">
            ×
        </button>
    </node-view-wrapper>
</template>

<script>
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import { api, formatWeightMg } from '../utils/format.js';

export default {
    name: 'BlogGearNode',
    components: { NodeViewWrapper },
    props: nodeViewProps,
    data() {
        return { items: [], loading: true, error: '' };
    },
    watch: {
        'node.attrs.ids': { handler: 'load', immediate: true },
    },
    methods: {
        async load() {
            const ids = (this.node.attrs.ids || []).join(',');
            this.loading = true;
            try {
                this.items = (await api(`/api/admin/blog/gear?ids=${encodeURIComponent(ids)}`)).items;
                this.error = '';
            } catch (err) {
                this.error = err.message;
            } finally {
                this.loading = false;
            }
        },
        weight(i) {
            const unit = (this.$store && this.$store.state.library && this.$store.state.library.totalUnit) || 'oz';
            return formatWeightMg(i.weightMg, ['g', 'kg'].includes(unit) ? 'g' : 'oz');
        },
    },
};
</script>
