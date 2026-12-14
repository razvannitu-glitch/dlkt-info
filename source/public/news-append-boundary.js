const NEWS_SELECTOR = 'article[data-news-stream-key]:not([data-knowledge-id])';
const READING_SELECTOR = '[data-news-stream-key], [data-knowledge-id]';
/** Preserve an empty mobile reading boundary when the browser anchors to the
 * footer during one synchronous append. The returned function belongs to this
 * render task only; it cannot compensate a later gesture or deferred layout. */
export function captureNewsAppendBoundary(root, control, nextKeys) {
    const doc = root.ownerDocument, view = doc.defaultView;
    if (!view || doc.visibilityState !== 'visible' || doc.body.dataset.entryView !== 'start' || doc.body.dataset.worldExplore
        || root.dataset.newsMasonry === 'true' || !root.isConnected || !control.isConnected || root.hidden || control.hidden
        || doc.getElementById('discovery-cards') !== root || doc.getElementById('home-more-controls') !== control || doc.querySelector('dialog[open]') || view.scrollY <= 1)
        return null;
    const focused = doc.activeElement;
    const closedMenu = focused && focused === doc.getElementById('header-menu') && focused.getAttribute('aria-expanded') === 'false' && doc.getElementById('header-navigation')?.hidden === true;
    if (focused && focused !== doc.body && focused !== doc.documentElement && !root.contains(focused) && !closedMenu)
        return null;
    const prior = [...root.querySelectorAll(NEWS_SELECTOR)];
    if (!prior.length || nextKeys.length <= prior.length || new Set(nextKeys).size !== nextKeys.length || prior.some((node, index) => node.dataset.newsStreamKey !== nextKeys[index]))
        return null;
    const reading = [...root.querySelectorAll(READING_SELECTOR)];
    if (reading.some(node => node.getBoundingClientRect().bottom > 0))
        return null;
    const boundary = prior[prior.length - 1], beforeBoundary = boundary.getBoundingClientRect(), beforeControl = control.getBoundingClientRect(), beforeScroll = view.scrollY;
    if (beforeBoundary.bottom > 0 || beforeBoundary.bottom < -view.innerHeight || beforeBoundary.bottom <= beforeBoundary.top
        || beforeControl.top > view.innerHeight + 600 || beforeControl.bottom < -600 || beforeControl.bottom <= beforeControl.top
        || beforeControl.right <= 0 || beforeControl.left >= view.innerWidth)
        return null;
    const language = root.dataset.newsLanguage, scope = root.dataset.sourceScope, selection = root.dataset.newsSelection;
    const boundaryDocumentBottom = beforeBoundary.bottom + beforeScroll, controlDocumentTop = beforeControl.top + beforeScroll;
    let active = true;
    queueMicrotask(() => { active = false; });
    return () => {
        if (!active)
            return;
        active = false;
        if (doc.visibilityState !== 'visible' || doc.body.dataset.entryView !== 'start' || doc.body.dataset.worldExplore
            || root.dataset.newsMasonry === 'true' || root.dataset.newsLanguage !== language || root.dataset.sourceScope !== scope || root.dataset.newsSelection !== selection
            || !root.isConnected || !control.isConnected || root.hidden || control.hidden || doc.getElementById('discovery-cards') !== root || doc.getElementById('home-more-controls') !== control
            || doc.activeElement !== focused || doc.querySelector('dialog[open]') || closedMenu && (focused?.getAttribute('aria-expanded') !== 'false' || doc.getElementById('header-navigation')?.hidden !== true))
            return;
        const current = [...root.querySelectorAll(NEWS_SELECTOR)];
        if (current.length !== nextKeys.length || current.some((node, index) => node.dataset.newsStreamKey !== nextKeys[index])
            || prior.some((node, index) => current[index] !== node) || reading.some(node => !node.isConnected || !root.contains(node)))
            return;
        // Reading geometry flushes any queued native anchoring before scrollY is read.
        const afterBoundary = boundary.getBoundingClientRect(), afterControl = control.getBoundingClientRect(), tail = current[current.length - 1].getBoundingClientRect(), afterScroll = view.scrollY;
        const scrollJump = afterScroll - beforeScroll, controlShift = afterControl.top + afterScroll - controlDocumentTop;
        if (tail.bottom > 0 || scrollJump <= 1 || controlShift <= 1 || Math.abs(scrollJump - controlShift) > 1
            || Math.abs(afterBoundary.bottom + afterScroll - boundaryDocumentBottom) > 1)
            return;
        view.scrollBy({ left: 0, top: -scrollJump, behavior: 'instant' });
    };
}
