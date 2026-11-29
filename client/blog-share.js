// The blog's share buttons (templates/blog*.mustache): the phone's share
// sheet where there is one, else the link is copied, and the button says so.

export function initBlogShare() {
    for (const btn of document.querySelectorAll('[data-blog-share]')) {
        btn.addEventListener('click', async () => {
            const url = btn.dataset.blogShare;
            const title = btn.dataset.shareTitle || document.title;
            if (navigator.share) {
                try {
                    await navigator.share({ title, url });
                    return;
                } catch (err) {
                    // Closed without sharing: nothing to do.
                    if (err && err.name === 'AbortError') return;
                }
            }
            try {
                await navigator.clipboard.writeText(url);
                btn.classList.add('wgBlogShared');
                btn.setAttribute('data-copied', document.documentElement.lang && document.documentElement.lang !== 'en' ? '✓' : 'Link copied');
                setTimeout(() => {
                    btn.classList.remove('wgBlogShared');
                    btn.removeAttribute('data-copied');
                }, 2000);
            } catch {
                window.prompt('Copy this link', url);  
            }
        });
    }
}
