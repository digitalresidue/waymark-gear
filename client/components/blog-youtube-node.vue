<template>
    <node-view-wrapper class="wgEdFigure" :class="{ wgEdSelected: selected }" data-testid="editor-youtube">
        <div class="wgEdVideo" data-drag-handle>
            <iframe :src="`https://www.youtube-nocookie.com/embed/${node.attrs.videoId}`" title="YouTube video" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen />
        </div>
        <div class="wgEdFigureFields" contenteditable="false">
            <input class="wgInput" :value="node.attrs.caption" placeholder="Caption (optional; also the video's title for screen readers)" aria-label="Video caption" @input="updateAttributes({ caption: $event.target.value })">
        </div>
        <button type="button" class="wgEdRemove" aria-label="Remove video" contenteditable="false" @click="deleteNode()">
            ×
        </button>
    </node-view-wrapper>
</template>

<script>
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';

export default {
    name: 'BlogYoutubeNode',
    components: { NodeViewWrapper },
    props: nodeViewProps,
};
</script>
