<template>
    <div v-click-outside="hide" :class="{'lpPopover': true, 'lpPopoverShown': shown}">
        <!-- Phone only (display: none above the breakpoint). Without it the tap
             that dismisses the menu carries on into whatever is under it —
             usually an item row, which then opens its editor. Catching that tap
             also makes "anywhere else" a reliable way to close, which is what a
             menu on a touch screen needs since there's no hovering away. -->
        <!-- Teleported out to the body: the menu positions itself against the
             sticky header, which means this would otherwise be trapped in the
             header's stacking context and dim the header along with the page.
             Outside it, the scrim can sit under the app bar and over
             everything else. -->
        <Teleport to="body">
            <transition name="lpPopoverScrim">
                <div v-if="shown" class="lpPopoverScrim" data-testid="popover-scrim" @click.stop="hide" />
            </transition>
        </Teleport>
        <!-- The tap that opens the menu is caught here rather than on a wrapper
             around the whole popover: content and target share that wrapper, so
             taps on the controls inside an open menu were read as taps on the
             button that opens it. -->
        <!-- Opens from the keyboard too: the target is a button unless it
             already holds one of its own. -->
        <div
            ref="target"
            class="lpTarget"
            :role="ownControl ? null : 'button'"
            :tabindex="ownControl ? null : 0"
            :aria-expanded="ownControl ? null : String(shown)"
            :aria-haspopup="ownControl ? null : 'true'"
            @click="$emit('target-tap')"
            @keydown.enter.self.prevent="$emit('target-key')"
            @keydown.space.self.prevent="$emit('target-key')"
        >
            <slot name="target" />
        </div>
        <div class="lpContent">
            <slot name="content" />
        </div>
    </div>
</template>

<script>
export default {
    name: 'Popover',
    props: {
        id: {
            type: String,
            required: false,
        },
        shown: {
            type: Boolean,
            required: true,
        },
    },
    emits: ['hide', 'target-tap', 'target-key'],
    data() {
        return { ownControl: false };
    },
    watch: {
        // Closing with focus inside the menu would drop it on the page;
        // hand it back to what opened the menu.
        shown(open) {
            if (open) {
                this.$nextTick(() => this.fitToViewport());
                return;
            }
            if (this.ownControl) return;
            const content = this.$el.querySelector('.lpContent');
            if (content && content.contains(document.activeElement)) this.$refs.target.focus();
        },
    },
    mounted() {
        const content = this.$el.querySelector('.lpContent');
        if (content && typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.fitToViewport());
            this.resizeObserver.observe(content);
            // Content that changes inside a menu already at its height limit
            // doesn't resize the box, so watch the content too.
            let queued = false;
            this.mutationObserver = new MutationObserver(() => {
                if (queued || !this.shown) return;
                queued = true;
                requestAnimationFrame(() => {
                    queued = false;
                    this.fitToViewport();
                });
            });
            this.mutationObserver.observe(content, { childList: true, subtree: true, characterData: true });
        }
        this.ownControl = !!this.$refs.target?.querySelector('button, a[href], input, select, textarea');
    },
    beforeMount() {
        this.bindEscape();
    },
    beforeUnmount() {
        if (this.resizeObserver) this.resizeObserver.disconnect();
        if (this.mutationObserver) this.mutationObserver.disconnect();
        this.unbindEscape();
    },
    methods: {
        // A long menu near the bottom of the window (Share in the editor's
        // rail) moves up to fit, and scrolls if it's taller than the window.
        fitToViewport() {
            const el = this.$el.querySelector('.lpContent');
            if (!el || !this.shown) return;
            const margin = 8;
            const shift = parseFloat((getComputedStyle(el).translate || '').split(' ')[1]) || 0;
            const top = el.getBoundingClientRect().top - shift;
            const room = window.innerHeight - margin * 2;
            const height = Math.min(el.scrollHeight, room);
            const maxHeight = el.scrollHeight > room ? `${room}px` : '';
            if (el.style.maxHeight !== maxHeight) {
                el.style.maxHeight = maxHeight;
                el.style.overflowY = maxHeight ? 'auto' : '';
            }
            const over = top + height - (window.innerHeight - margin);
            const translate = over > 0 ? `0px ${-Math.round(Math.min(over, top - margin))}px` : '';
            if (el.style.translate !== translate) el.style.translate = translate;
        },
        hide() {
            this.$emit('hide');
        },
        bindEscape() {
            window.addEventListener('keyup', this.closeOnEscape);
        },
        unbindEscape() {
            window.removeEventListener('keyup', this.closeOnEscape);
        },
        closeOnEscape(evt) {
            if (this.shown && evt.keyCode === 27) {
                this.hide();
            }
        },
    },
};
</script>

<style lang="scss">
@import "../css/_globals";

.lpPopover {
    display: block;
    position: relative;

    .lpTarget {
        cursor: default;
        display: inline-block;
        margin-bottom: -10px;
        padding-bottom: 10px;
        position: relative;
    }

    .lpContent {
        background: var(--lp-surface);
        // Three corners rounded; the call site squares off whichever corner
        // sits closest to the target, so the menu reads as growing out of it.
        border-radius: 10px;
        // Same lift as a dragged row — the menu floats above the page.
        box-shadow: var(--lp-lift-shadow);
        color: var(--lp-text);
        left: 50%;
        margin-top: 15px;
        min-width: 100%;
        opacity: 0;
        padding: 16px;
        pointer-events: none;
        position: absolute;
        top: 100%;
        transform: translateX(-50%);
        // Fitting to the window (fitToViewport) moves it at once, so the
        // menu can be measured while it fades in.
        transition: opacity 0.15s, transform 0.15s, visibility 0.15s;
        // Hidden menus are out of the tab order and the accessibility tree,
        // not just transparent. (visibility flips at the visible end of the
        // fade, so the fade still plays both ways.)
        visibility: hidden;
        white-space: nowrap;
        z-index: $dialog;

        // Invisible bridge across the margin gap to the target: without it a
        // slow mouse move from target to menu crosses dead space and the
        // hover-triggered menu dismisses. pointer-events is inherited, so the
        // bridge is only live while the menu is shown (parent flips to `all`).
        &::before {
            content: "";
            height: 18px;
            left: 0;
            position: absolute;
            right: 0;
            top: -18px;
        }

        & > *:first-child {
            margin-top: 0;
        }

        & > *:last-child {
            margin-bottom: 0;
        }

        h3 {
            margin-bottom: 0;
        }

        ul, a {
            line-height: 25px;
        }

        hr {
            border-color: var(--lp-border-strong);
            margin: 7px -0;
            padding: 0;
        }
    }

    &.lpPopoverShown {
        .lpTarget {
            z-index: $aboveDialog;
        }

        .lpContent {
            margin-top: 10px;
            opacity: 1;
            pointer-events: all;
            visibility: visible;
        }
    }
}

.lpPopoverScrim {
    display: none;
}

// A backstop for any popover that isn't given phone placement of its own (the
// header menus get theirs in dashboard.vue): stop it growing wider than the
// screen. Deliberately not touching white-space — these menus size themselves
// off their widest line, so letting them wrap collapsed the drawer's list menu
// to one word per line.
@media only screen and (width <= $mobile) {
    .lpPopover .lpContent {
        max-width: calc(100vw - 24px);
    }

    // Same dimming as the drawer, so an open menu reads as the same kind of
    // "tap anywhere to get out of this". Under the app bar ($mobileHeader), so
    // the header and the menu it carries stay lit while the page behind dims.
    .lpPopoverScrim {
        background: rgba(0, 0, 0, 0.35);
        display: block;
        inset: 0;
        position: fixed;
        z-index: $popoverScrim;
    }

    // Fades rather than snapping in, matching the drawer's scrim.
    .lpPopoverScrim-enter-active,
    .lpPopoverScrim-leave-active {
        transition: opacity $transitionDuration;
    }

    .lpPopoverScrim-enter-from,
    .lpPopoverScrim-leave-to {
        opacity: 0;
    }
}

</style>
