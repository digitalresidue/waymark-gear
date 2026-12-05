<template>
    <article class="wgKitCard" data-testid="kit-card">
        <div class="wgKitCardTop">
            <div class="wgKitCardTitle">
                <h3><a :href="`/r/${kit.externalId}`" class="wgStretch" data-testid="kit-card-link">{{ kit.name }}</a></h3>
                <p class="wgMuted">
                    by <a :href="`/@${kit.username}`" class="wgByLink" data-testid="kit-card-author">@{{ kit.username }}</a>
                </p>
                <!-- What kind of trip and where it stands, as words with space
                     between them (no dot-joined meta). -->
                <p v-if="tripLabel || kit.featured || kit.shakedown" class="wgKitCardFacts">
                    <span v-if="tripLabel">{{ tripLabel }}</span>
                    <span v-if="kit.featured" class="wgKitFeatured">Featured</span>
                    <span v-if="kit.shakedown" class="wgKitShakedown" data-testid="kit-shakedown">Shakedown requested</span>
                    <span v-if="newShakedown" class="wgNewTag" title="Asked in the last 8 hours" data-testid="shakedown-new">New</span>
                </p>
            </div>
            <span class="wgKitCardWeight wgMono">{{ baseWeight }}</span>
        </div>
        <div class="wgWeightBar" aria-hidden="true">
            <span v-for="(seg, i) in segments" :key="i" :class="`wgData${i + 1}`" :style="{ width: seg.pct + '%' }" />
        </div>
        <p class="wgKitCardMeta">
            <span class="wgKitCardCounts">
                <span>{{ kit.itemCount }} {{ kit.itemCount === 1 ? 'item' : 'items' }}</span>
                <span v-if="kit.score" data-testid="kit-score">{{ kit.score > 0 ? '▲' : '▼' }} {{ Math.abs(kit.score) }}</span>
                <span v-if="kit.shakedown && kit.commentCount !== undefined">{{ kit.commentCount }} {{ kit.commentCount === 1 ? 'suggestion' : 'suggestions' }}</span>
            </span>
            <span>{{ topCategories }}</span>
        </p>
    </article>
</template>

<script>
import { bigWeightUnit } from '../utils/i18n-app.js';
import { formatWeightMg } from '../utils/format.js';
import { TRIP_TYPE_LABELS, isNewShakedown } from '../utils/gear-meta.js';

export default {
    name: 'KitCard',
    props: {
        kit: { type: Object, required: true },
    },
    computed: {
        newShakedown() {
            return isNewShakedown(this.kit);
        },
        tripLabel() {
            return TRIP_TYPE_LABELS[this.kit.tripType] || '';
        },
        baseWeight() {
            return formatWeightMg(this.kit.baseWeightMg, bigWeightUnit());
        },
        sorted() {
            return (this.kit.categories || []).filter((c) => c.weightMg > 0).sort((a, b) => b.weightMg - a.weightMg);
        },
        segments() {
            const total = this.sorted.reduce((sum, c) => sum + c.weightMg, 0) || 1;
            const top = this.sorted.slice(0, 5);
            const rest = this.sorted.slice(5).reduce((sum, c) => sum + c.weightMg, 0);
            const segs = top.map((c) => ({ pct: (c.weightMg / total) * 100 }));
            if (rest) segs.push({ pct: (rest / total) * 100 });
            return segs;
        },
        topCategories() {
            return this.sorted.slice(0, 3).map((c) => c.name).join(', ');
        },
    },
};
</script>

<style lang="scss">
@import "../css/_globals";

.wgKitCard {
    background: var(--lp-surface);
    overflow: hidden;
    position: relative;
    border: 1px solid var(--lp-border);
    border-radius: $radius-lg;
    color: var(--lp-text);
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
    text-decoration: none;
    transition: border-color 0.15s;

    &:hover {
        border-color: var(--lp-border-strong);
    }

    h3 {
        font-size: 18px;
        font-weight: 700;
        line-height: 1.25;
        margin: 0;
        overflow-wrap: anywhere;
    }

    p {
        margin: 4px 0 0;
    }
}

.wgKitCardTop {
    align-items: flex-start;
    display: flex;
    gap: 12px;
    justify-content: space-between;
}

.wgKitCardTitle {
    min-width: 0;

    .wgMuted {
        font-size: 14px;
    }
}

.wgKitCardFacts {
    color: var(--lp-text-secondary);
    display: flex;
    flex-wrap: wrap;
    font-size: 14px;
    gap: 4px 12px;
}

.wgKitShakedown,
.wgKitFeatured {
    color: var(--lp-text);
    font-weight: 500;
}

.wgKitCardCounts {
    display: flex;
    gap: 12px;
}

.wgKitCardWeight {
    font-size: 21px;
    font-weight: 600;
    white-space: nowrap;
}

.wgKitCardMeta {
    color: var(--lp-text-secondary);
    display: flex;
    font-size: 14px;
    gap: 12px;
    justify-content: space-between;
    margin: 0 !important;

    span:last-child {
        overflow: hidden;
        text-align: right;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}
</style>
