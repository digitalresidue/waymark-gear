<template>
    <node-view-wrapper class="wgEdFigure" :class="{ wgEdSelected: selected }" data-testid="editor-image">
        <img :src="node.attrs.src" :alt="node.attrs.alt" draggable="false" data-drag-handle>
        <div class="wgEdFigureFields" contenteditable="false">
            <input class="wgInput" :value="node.attrs.caption" placeholder="Caption (optional)" aria-label="Caption" data-testid="image-caption" @input="updateAttributes({ caption: $event.target.value })">
            <input class="wgInput" :value="node.attrs.alt" :class="{ wgEdMissing: !node.attrs.alt }" placeholder="Describe the picture for screen readers and search (alt text)" aria-label="Alt text" data-testid="image-alt" @input="updateAttributes({ alt: $event.target.value })">
        </div>
        <button type="button" class="wgEdRemove" aria-label="Remove picture" contenteditable="false" @click="deleteNode()">
            ×
        </button>
    </node-view-wrapper>
</template>

<script>
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';

export default {
    name: 'BlogImageNode',
    components: { NodeViewWrapper },
    props: nodeViewProps,
};
</script>
