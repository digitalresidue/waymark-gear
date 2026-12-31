<template>
    <!-- Beside every button that can make an account. Opens in a new tab, so
         a half-filled form isn't lost. -->
    <p class="wgSignupNotice wgMuted" data-testid="signup-notice">
        <template v-for="(part, i) in parts" :key="i">
            <a v-if="part.href" :href="part.href" target="_blank" rel="noopener">{{ part.text }}</a>
            <span v-else>{{ part.text }}</span>
        </template>
    </p>
</template>

<script>
export default {
    name: 'SignupNotice',
    computed: {
        // The sentence as each language orders it: {terms} and {privacy} are links.
        parts() {
            const links = {
                '{terms}': { href: '/terms', text: this.$t('auth.termsLink') },
                '{privacy}': { href: '/privacy', text: this.$t('auth.privacyLink') },
            };
            return this.$t('auth.signupNotice').split(/(\{terms\}|\{privacy\})/).filter(Boolean)
                .map((text) => links[text] || { text });
        },
    },
};
</script>

<style lang="scss">
.wgSignupNotice {
    font-size: 13px;
    line-height: 1.5;
    margin: 0 0 16px;

    .wgAuthSubtitle + & {
        margin-top: 12px;
    }
}
</style>
