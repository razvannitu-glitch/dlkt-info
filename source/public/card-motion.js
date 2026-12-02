/** Progressive card motion never controls content visibility or the reading order. */
export const CARD_REVEAL_DURATION_MS = 240;
export const CARD_MOTION_IDENTITY_LIMIT = 2_048;
export const CARD_MOTION_CONCURRENCY_LIMIT = 6;
export const READER_CARD_SELECTOR = ':is(#discovery-cards,#home-local-cards,#world-cards,#cards,#daily-cards,#local-cards,#edition-content) article.info-card';
/** Item identity deliberately excludes locale, theme, revision and DOM position. */
export function readerCardMotionKey(card) {
    const data = card.dataset;
    const item = data.storyKey ? ['story', data.storyKey] : data.cardId ? ['card', data.cardId] :
        data.homeLocalId || data.localId ? ['local', data.homeLocalId ?? data.localId] :
            data.knowledgeId ? ['knowledge', data.knowledgeId] : data.dailyId ? ['daily', data.dailyId] :
                data.newsStreamKey ? ['stream', data.newsStreamKey] : null;
    if (item === null || typeof item[1] !== 'string' || item[1].length === 0 || item[1].length > 1_024)
        return null;
    return item[0] + ':' + item[1];
}
/** One instance belongs to the page; a replacement cannot replay an entry that started. */
export class ReaderCardMotion {
    root;
    seen = new Set();
    // A subset of seen: only an unstarted, detached effect grants one replacement attempt.
    retries = new Map();
    pending = new Set();
    active = new Map();
    win;
    intersections = null;
    mutations = null;
    media = null;
    pressed = null;
    pointer = null;
    disposed = false;
    saturated = false;
    constructor(root) {
        this.root = root;
        this.win = root.ownerDocument.defaultView;
        if (this.win === null)
            return;
        root.addEventListener('pointerdown', this.press, { passive: true });
        root.addEventListener('focusin', this.focus);
        this.win.addEventListener('pointerup', this.release);
        this.win.addEventListener('pointercancel', this.release);
        this.win.addEventListener('blur', this.clearPress);
        root.ownerDocument.addEventListener('visibilitychange', this.visibility);
        try {
            this.media = this.win.matchMedia('(prefers-reduced-motion: reduce)');
            if (typeof this.media.addEventListener === 'function')
                this.media.addEventListener('change', this.preference);
            else
                this.media.addListener(this.preference);
            if (typeof IntersectionObserver !== 'function' || typeof MutationObserver !== 'function')
                return;
            this.intersections = new IntersectionObserver(entries => {
                if (this.disposed)
                    return;
                for (const entry of entries)
                    if (entry.isIntersecting && entry.intersectionRatio > 0)
                        this.enter(entry.target);
            }, { threshold: .08 });
            this.mutations = new MutationObserver(records => {
                if (this.disposed)
                    return;
                this.prune();
                for (const record of records)
                    for (const added of record.addedNodes)
                        if (added.nodeType === 1)
                            this.scan(added);
            });
            this.mutations.observe(root, { childList: true, subtree: true });
            this.scan(root);
        }
        catch {
            // Unsupported or failing enhancement APIs must leave every card readable.
            this.stopObserving();
        }
    }
    eligible(card) {
        return card.isConnected && this.root.contains(card) && card.matches(READER_CARD_SELECTOR);
    }
    scan(node) {
        if (this.disposed || this.saturated || !this.intersections)
            return;
        if (node.matches(READER_CARD_SELECTOR))
            this.watch(node);
        for (const card of node.querySelectorAll(READER_CARD_SELECTOR))
            this.watch(card);
    }
    watch(card) {
        if (!this.eligible(card) || this.pending.has(card))
            return;
        const key = readerCardMotionKey(card);
        if (key === null)
            return;
        const seen = this.seen.has(key), retry = this.retries.get(key) === 'ready';
        card.dataset.readerCardMotion = seen && !retry ? 'seen' : 'pending';
        if (seen && !retry)
            return;
        if (this.pending.size >= CARD_MOTION_IDENTITY_LIMIT || !seen && this.seen.size >= CARD_MOTION_IDENTITY_LIMIT) {
            this.saturated = true;
            this.stopObserving();
            return;
        }
        this.pending.add(card);
        try {
            this.intersections?.observe(card);
        }
        catch {
            this.pending.delete(card);
            card.dataset.readerCardMotion = 'seen';
        }
    }
    visible(card) {
        if (!this.eligible(card) || card.getClientRects().length === 0 || this.win === null)
            return false;
        const rect = card.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < this.win.innerHeight && rect.right > 0 && rect.left < this.win.innerWidth;
    }
    enter(card) {
        if (this.disposed || !this.pending.has(card) || !this.visible(card) || this.root.ownerDocument.visibilityState !== 'visible')
            return;
        const key = readerCardMotionKey(card);
        this.pending.delete(card);
        this.intersections?.unobserve(card);
        card.dataset.readerCardMotion = 'seen';
        if (key === null)
            return;
        if (this.seen.has(key)) {
            if (this.retries.get(key) !== 'ready')
                return;
            this.retries.set(key, 'consumed');
        }
        else {
            if (this.seen.size >= CARD_MOTION_IDENTITY_LIMIT) {
                this.saturated = true;
                this.stopObserving();
                return;
            }
            this.seen.add(key);
        }
        if (this.media?.matches !== false || this.pressed === card || card.contains(this.root.ownerDocument.activeElement) || this.active.size >= CARD_MOTION_CONCURRENCY_LIMIT || typeof card.animate !== 'function')
            return;
        try {
            const animation = card.animate([{ transform: 'translateY(8px)', opacity: .94 }, { transform: 'translateY(0px)', opacity: 1 }], { duration: CARD_REVEAL_DURATION_MS, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'none' });
            animation.id = 'dlkt-card-enter';
            this.active.set(card, { key, animation });
            const finished = () => { if (this.active.get(card)?.animation === animation)
                this.active.delete(card); };
            animation.onfinish = finished;
            animation.oncancel = finished;
        }
        catch {
            // No CSS or inline style was hidden, even if the native animation fails.
        }
    }
    cancel(card, detached = false) {
        const active = this.active.get(card), key = active?.key ?? readerCardMotionKey(card);
        if (!detached && key !== null && this.retries.get(key) === 'ready')
            this.retries.set(key, 'consumed');
        if (!active)
            return;
        const { animation } = active;
        // Read native state before cancel() resets it. Connected scope changes never grant a retry.
        if (detached && !card.isConnected && this.seen.has(active.key) && !this.retries.has(active.key) &&
            animation.pending === true && animation.startTime === null && animation.currentTime === 0)
            this.retries.set(active.key, 'ready');
        this.active.delete(card);
        animation.cancel();
    }
    cancelAll() {
        for (const key of this.retries.keys())
            this.retries.set(key, 'consumed');
        for (const card of this.active.keys())
            this.cancel(card);
    }
    prune() {
        for (const card of this.pending)
            if (!this.eligible(card)) {
                this.intersections?.unobserve(card);
                this.pending.delete(card);
            }
        for (const card of this.active.keys())
            if (!this.eligible(card))
                this.cancel(card, true);
        if (this.pressed && !this.eligible(this.pressed))
            this.clearPress();
    }
    target(event) {
        const target = event.target;
        if (target === null || !('nodeType' in target) || target.nodeType !== 1)
            return null;
        const card = target.closest(READER_CARD_SELECTOR);
        return card && this.eligible(card) ? card : null;
    }
    press = (event) => {
        if (this.disposed || event.pointerType !== 'touch' && event.pointerType !== 'pen')
            return;
        this.clearPress();
        const card = this.target(event);
        if (!card)
            return;
        this.cancel(card);
        this.pressed = card;
        this.pointer = event.pointerId;
        card.dataset.readerCardMotion ??= 'seen';
        card.dataset.readerCardPressed = 'true';
    };
    release = (event) => { if (event.pointerId === this.pointer)
        this.clearPress(); };
    clearPress = () => {
        if (this.pressed)
            delete this.pressed.dataset.readerCardPressed;
        this.pressed = null;
        this.pointer = null;
    };
    focus = (event) => {
        const card = this.target(event);
        if (card) {
            card.dataset.readerCardMotion ??= 'seen';
            this.cancel(card);
        }
    };
    preference = () => {
        if (this.media?.matches)
            this.cancelAll();
        for (const card of this.pending)
            this.enter(card);
    };
    visibility = () => {
        if (this.root.ownerDocument.visibilityState !== 'visible') {
            this.cancelAll();
            this.clearPress();
            return;
        }
        for (const card of this.pending)
            this.enter(card);
    };
    stopObserving() {
        this.intersections?.disconnect();
        this.intersections = null;
        this.mutations?.disconnect();
        this.mutations = null;
        for (const card of this.pending)
            card.dataset.readerCardMotion = 'seen';
        this.pending.clear();
    }
    disconnect() {
        if (this.disposed)
            return;
        this.disposed = true;
        this.stopObserving();
        this.cancelAll();
        this.clearPress();
        this.seen.clear();
        this.retries.clear();
        if (this.media) {
            if (typeof this.media.removeEventListener === 'function')
                this.media.removeEventListener('change', this.preference);
            else
                this.media.removeListener(this.preference);
        }
        this.media = null;
        this.root.removeEventListener('pointerdown', this.press);
        this.root.removeEventListener('focusin', this.focus);
        this.win?.removeEventListener('pointerup', this.release);
        this.win?.removeEventListener('pointercancel', this.release);
        this.win?.removeEventListener('blur', this.clearPress);
        this.root.ownerDocument.removeEventListener('visibilitychange', this.visibility);
    }
}
