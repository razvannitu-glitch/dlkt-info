import { validNewsNeighborhood } from './local-edition-area.js';
import { currentCountryHint } from './local-startup.js';
import { getLocale, hasReadingLanguageContext, translate as tr, translatedCategory, countryLabel, cityLabel, languageLabel, setupLanguage, applyInterfaceLanguage } from './i18n-browser.js';
import { sourceLanguage, selectNewsLanguage } from './news-sources.js';
import { consistentCards } from './evidence-consistency.js';
import { presentSourceReading, presentPublisherReading } from './news-reading-fields.js';
import { newsEditionExpiry, newsSourceEvidenceEpoch, confirmedReadingFields, newsReadingRevision, newsOriginalLanguage } from './news-page-contracts.js';
import { photoNode, integratePhotoHeadline } from './card-photo-browser.js';
import { setupExplore } from './explore-browser.js';
import { contextForCard } from './context.js';
import { nextDailyEditionDelay, selectContextualToday } from './contextual-today.js';
import { LiveEdition, editionCardSignature, editionStorySignature, editionUpdateLabel, PUBLIC_EDITION_POLL_MS, publicEditionPollDelay } from './live-edition.js';
import { publicEditionState } from './home-edition.js';
import { observeNewsStream, NEWS_PAGE_SIZE } from './news-stream.js';
import { beginNewsScrollSettlement } from './news-scroll-settle.js';
import { captureNewsAppendBoundary } from './news-append-boundary.js';
import { NewsroomEditionReadings } from './reviewed-event-briefs.js';
import { NewsContinuation, fetchNewsroomReadings, continuationItems } from './news-continuation.js';
import { newsUnavailableSourceNode } from './news-unavailable-browser.js';
import { newsUnavailableMessages } from './news-unavailable-messages.js';
import { newsStorySourcesNode, newsReadingUpdatesNode, syncNewsReadingUpdates, presentReviewedEventBrief, reviewedBriefForCurrentSources } from './news-story-browser.js';
import { createEditorialTranslationReader, EDITORIAL_TRANSLATION_READER_ENABLED } from './editorial-translation-reader.js';
import { countryEditionProfile } from './country-editions.js';
import { commercialCardNode } from './commercial-browser.js';
import { NEWS_CATEGORIES, newsCategoryLabel } from './news-taxonomy.js';
import { bindNewsFilters, completeNewsEditionLabel, newsFilterActionLabels } from './news-filters.js';
import { NewsMasonry } from './news-masonry.js';
import { ReaderCardMotion } from './card-motion.js';
import { knowledgeCardNode, independentKnowledgeHeading } from './knowledge-browser.js';
import { KNOWLEDGE_CARDS } from './knowledge-catalog.js';
import { selectInlineKnowledge, isInlineKnowledgeCurrent, appendEligibleKnowledge, selectIndependentKnowledge, orderGeneralKnowledge, GeneralKnowledgeReadingOrder, KnowledgeReadingOrder, readKnowledgeSeen, writeKnowledgeSeen } from './knowledge-stream.js';
import { knowledgeCatalogForReading, nextKnowledgeBoundary } from './knowledge.js';
import { observeKnowledgeExposure, KNOWLEDGE_EXPOSURE_LIMIT } from './knowledge-exposure.js';
import { currentNewsDayWindow, newsPublishedInDay } from './news-day.js';
import { NewsReadingState } from './news-reading-state.js';
import { DiscoveryLoading, renderDiscoveryLoading, bindDiscoveryLoadingActions } from './loading.js';
import { selectHomeLanguage, selectLocalRecoveryNews } from './home-local.js';
import { localCardNode } from './local-card-node.js';
import { localCoverageReading } from './local-presentation.js';
import { validCity, currentLocalSnapshot } from './local-contracts.js';
import { selectReturnBrief, nextReturnDelay } from './return-brief.js';
import { selectSavedUpdates, nextSavedUpdateDelay, SnapshotProgress } from './saved-updates.js';
import { cardLink } from './shared-card-link.js';
import { cardGuideNode } from './card-guide.js';
import { editorialCardPresentation, editorialSourceContext, compactEditionStatus } from './editorial-presentation.js';
import { organizationSetupFromHash, organizationReadingSettings } from './organization-setup.js';
import { cardCreditsNode } from './credits.js';
import { PUBLIC_TOPICS, TOPIC_LABELS } from './topics.js';
import { PUBLIC_EDITORIAL_CATEGORIES, EDITORIAL_CATEGORY_LABELS, editorialCategory as categoryForCard } from './editorial-categories.js';
import { CategoryFollowing } from './follow-browser.js';
import { shareCard } from './shared-card-actions.js';
import { setupEdition } from './edition-browser.js';
import { captureCheckpoint, compareCheckpoint, focusedSnapshot, compareFocusedCheckpoint } from './comparison.js';
import { DeviceMemory, memoryError } from './device-memory.js';
import { safeLink, validCard } from './card-validation.js';
import { pressReviewCitation } from './source-links.js';
import { attachInsight, pruneInsights } from './insight-browser.js';
import { selectReadingCards, savedReadingCards } from './reader.js';
import { PUBLIC_SNAPSHOT_DEGRADED_MAX_AGE_MS } from './contracts.js';
const readerCardMotion = new ReaderCardMotion(document.body);
window.addEventListener('pagehide', event => {
    if (!event.persisted)
        readerCardMotion.disconnect();
});
const TOPICS = PUBLIC_TOPICS;
const labels = TOPIC_LABELS;
function required(selector) {
    const node = document.querySelector(selector);
    if (!node)
        throw new Error('READER_ELEMENT_MISSING');
    return node;
}
const form = required('#preferences');
const query = required('#query'), budget = required('#budget');
const cards = required('#cards'), status = required('#status');
const heading = required('#result-heading'), count = required('#result-count');
const empty = required('#empty'), emptyCopy = required('#empty-copy');
const finish = required('#finish'), finishCopy = required('#finish-copy');
const explore = required('#explore-records'), more = required('#show-all');
const health = required('#source-health'), checked = required('#checked-at');
const refresh = required('#refresh'), briefing = required('#briefing');
const panel = required('#personalise'), template = required('#card-template');
const feedback = required('#selection-note'), announcement = required('#reader-announcement');
const discoveryLoadingElements = {
    panel: required('#discovery-loading'), title: required('#discovery-loading-title'),
    copy: required('#discovery-loading-copy'), personalise: required('#discovery-loading-personalise'),
    hint: required('#discovery-loading-hint'), retry: required('#discovery-loading-retry'),
    status: required('#discovery-status'),
};
const discoveryLoading = new DiscoveryLoading(() => renderDiscovery());
let initialCheckStarted = false;
let snapshot = null, loading = false, mode = 'briefing';
let worldExplorer = null;
const snapshotProgress = new SnapshotProgress();
let lastLoadRegressed = false;
let renderTimer;
let discoveryExpiry;
let publicRefreshTimer;
let savedUpdateExpiry;
let lastPublicCheckAttempt = 0;
const PUBLIC_REFRESH_MS = PUBLIC_EDITION_POLL_MS;
let publicRefreshFailures = 0, publicEtag = null, automaticPublicLoad = false, applyPublicUpdate = false;
let liveEdition = new LiveEdition();
let degradedReadExpiresAt = null, degradedReadTimer;
const newsReading = new NewsReadingState();
let newsMasonry = null;
let displayedNewsReadingId = null;
let unavailableReadingContext = '', unavailableVisibleCount = 20;
let focusAfterNewsroomPresentation = null;
const newsContinuation = new NewsContinuation(fetch, Date.now, () => queueMicrotask(renderDiscovery));
const newsroomEdition = new NewsroomEditionReadings(fetchNewsroomReadings, () => queueMicrotask(renderDiscovery));
let restartNewsEdition = false;
let newsFilter = 'all', stopNewsObserver = () => { };
const entryNewsOptions = new URLSearchParams(location.search);
let completeNewsEdition = entryNewsOptions.get('selection') === 'browse';
let newsPeriod = entryNewsOptions.get('period') === 'today' ? 'today' : 'recent';
let homeDayWindow = null;
let newsSourceScope = 'all';
let newsInteractionKey = '', newsInteractionRevision = 0;
const inlineKnowledgeSeen = readKnowledgeSeen();
let inlineKnowledgeContext = '';
let inlineKnowledgeSelection = [];
const inlineReadingOrder = new KnowledgeReadingOrder();
const generalReadingOrder = new GeneralKnowledgeReadingOrder();
let independentKnowledgeContext = '';
let independentKnowledgeSelection = [];
let stopKnowledgeObserver = () => { };
let lastLocalLanguageRefresh = 0;
const currentCardByNode = new WeakMap();
const editorialTranslations = createEditorialTranslationReader({ host: document.body, locale: getLocale(), enabled: EDITORIAL_TRANSLATION_READER_ENABLED, automatic: true,
    branding: { badgeUrl: '/google-translate-attribution.png', nightBadgeUrl: '/google-translate-attribution-night.png', noticeUrl: '/translation-notice.html' } });
const presentEditorialSource = (node, source, edition) => editorialTranslations.register(node, source, newsSourceEvidenceEpoch(source, edition));
const presentEditorialSourceOnRequest = (node, source, edition) => editorialTranslations.register(node, source, newsSourceEvidenceEpoch(source, edition), 'on-request');
/** A degraded public read has its own hard delivery deadline. Its timer
 * only removes this compatibility snapshot; it never fetches or resets the news corpus. */
function discardExpiredDegradedRead() {
    if (degradedReadExpiresAt === null || Date.now() < degradedReadExpiresAt)
        return false;
    setDegradedReadDeadline(null);
    snapshot = null;
    publicEtag = null;
    lastLoadFailed = true;
    applyPublicUpdate = false;
    liveEdition = new LiveEdition();
    health.replaceChildren();
    checked.textContent = '';
    if (!savedView && !changesView) {
        cards.replaceChildren();
        count.textContent = '';
        status.dataset.level = 'warning';
        status.textContent = tr('storiesUnavailable');
        empty.hidden = false;
        emptyCopy.textContent = tr('refreshHint');
        finish.hidden = true;
        more.hidden = true;
    }
    return true;
}
function setDegradedReadDeadline(deadline) {
    clearTimeout(degradedReadTimer);
    degradedReadExpiresAt = deadline;
    if (deadline !== null)
        degradedReadTimer = setTimeout(() => {
            if (discardExpiredDegradedRead()) {
                renderReturnBrief();
                if (changesView)
                    renderComparison();
                else if (savedView)
                    savedCards();
                memoryControls();
            }
            else if (degradedReadExpiresAt === deadline)
                setDegradedReadDeadline(deadline);
        }, Math.max(0, deadline - Date.now()));
}
function schedulePublicRefresh() {
    clearTimeout(publicRefreshTimer);
    if (document.visibilityState !== 'visible')
        return;
    publicRefreshTimer = setTimeout(() => { if (document.visibilityState === 'visible')
        void load(true); }, Math.max(1000, publicEditionPollDelay(publicRefreshFailures) - (Date.now() - lastPublicCheckAttempt)));
}
const device = new DeviceMemory();
let deviceState = { focus: null, cards: [], rejected: 0 };
let dailyPresent = false;
let contextualCity = null;
let contextualCountry = null;
let contextualCityExplicit = false;
let contextualNeighborhood;
let contextualLocation = null;
let contextualLocationPending = true;
let connectionHintSettled = false;
let contextualLocal = null;
let contextualLocalState = 'idle';
let savedInterests = [];
let visitInterests = null;
let savedView = false, changesView = false, deviceBusy = false, editedFocus = false;
let checkpoint = null, checkpointInvalid = false, checkpointLoaded = false, lastLoadFailed = true;
const memoryMessage = required('#memory-status');
const following = new CategoryFollowing({ device, snapshot: () => snapshot, available: () => !lastLoadFailed && !lastLoadRegressed && !loading,
    loading: () => loading, busy: () => deviceBusy, write: writeDevice, refresh: () => { void load(); }, personalise: openSettings });
let toastTimer;
function toast(message) { const item = required('#reader-toast'); clearTimeout(toastTimer); item.textContent = message; item.hidden = false; toastTimer = setTimeout(() => { item.hidden = true; }, 5500); }
let changes = null;
try {
    if (typeof BroadcastChannel === 'function')
        changes = new BroadcastChannel('dlkt-info-device-changes-v1');
}
catch { /* Reading and storage do not depend on cross-tab messaging. */ }
function memoryControls() {
    required('#saved-count').textContent = String(deviceState.cards.length);
    required('#forget-focus').hidden = deviceState.focus === null;
    required('#clear-device').disabled = deviceBusy || (!deviceState.focus && !deviceState.cards.length && !deviceState.rejected && !checkpoint && !checkpointInvalid && !dailyPresent && !following.hasMemory);
    document.querySelectorAll('[data-memory-write]').forEach(b => { b.disabled = deviceBusy; });
    document.querySelectorAll('[data-save-card]').forEach(b => {
        const saved = deviceState.cards.some(entry => entry.id === b.dataset.saveCard);
        const label = b.querySelector('.save-label');
        if (label)
            label.textContent = saved ? tr('savedCard') : tr('saveCard');
        else
            b.textContent = saved ? tr('savedCard') : tr('saveCard');
        b.setAttribute('aria-pressed', String(saved));
        b.title = saved ? tr('savedCard') : tr('saveCard');
        b.disabled = deviceBusy;
    });
    comparisonControls();
    renderReturnBrief();
    following.render();
}
function restoreSettings(s) {
    form.querySelectorAll('input[name=topic]').forEach(i => { i.checked = s.topics.includes(i.value); });
    query.value = s.query;
    budget.value = String(s.budget);
    mode = s.mode;
}
async function readDevice(restore = false) {
    try {
        deviceState = await device.read();
        try {
            const personal = await device.readDaily();
            dailyPresent = personal !== null;
            savedInterests = personal?.profile.topics ?? deviceState.focus?.settings.topics ?? [];
        }
        catch {
            dailyPresent = true;
            savedInterests = [];
        }
        await readComparison();
        try {
            await following.read();
        }
        catch { /* The following panel exposes its own storage error. */ }
        if (restore && deviceState.focus && !editedFocus) {
            restoreSettings(deviceState.focus.settings);
            memoryMessage.textContent = 'Your remembered focus was restored in this browser.';
            void load();
            document.dispatchEvent(new CustomEvent('dlkt:reader-selected', { detail: { restored: true } }));
        }
        if (deviceState.rejected)
            memoryMessage.textContent = 'Some stored data could not be read safely. It is not shown; you can clear this browser data.';
        memoryControls();
        if (savedView || changesView || restore)
            render();
    }
    catch (error) {
        checkpointLoaded = true;
        checkpointInvalid = true;
        try {
            await following.read();
        }
        catch { /* New controls retain their localized unavailable state. */ }
        memoryMessage.textContent = memoryError(error);
        memoryControls();
        if (changesView)
            render();
    }
}
async function writeDevice(action, message, after, localizedErrors = false) {
    if (deviceBusy)
        return;
    deviceBusy = true;
    memoryControls();
    let committed = false;
    try {
        await action();
        committed = true;
        deviceState = await device.read();
        try {
            const personal = await device.readDaily();
            dailyPresent = personal !== null;
            savedInterests = personal?.profile.topics ?? deviceState.focus?.settings.topics ?? [];
        }
        catch {
            dailyPresent = true;
            savedInterests = [];
        }
        await readComparison();
        try {
            await following.read();
        }
        catch (error) {
            if (localizedErrors)
                throw error; /* Invalid following data cannot interrupt a committed saved-card or legacy-check action. */
        }
        memoryMessage.textContent = message;
        announcement.textContent = message;
        toast(message);
        after?.();
        if (savedView)
            render();
        try {
            changes?.postMessage('changed');
        }
        catch { /* A committed write stays successful if messaging is unavailable. */ }
    }
    catch (error) {
        if (error instanceof Error && error.message === 'CHECKPOINT_CONCURRENT_UPDATE') {
            await readComparison();
            if (changesView)
                render();
        }
        let followConflict = false;
        if (error instanceof Error && error.message === 'CATEGORY_FOLLOW_CONCURRENT_UPDATE') {
            try {
                await following.read();
                followConflict = true;
            }
            catch { /* A failed reload is a storage error, never a claimed successful reconciliation. */ }
        }
        memoryMessage.textContent = localizedErrors ? tr(committed ? 'followReloadError' : followConflict ? 'followConflict' : 'followSaveError') : committed ? 'Change saved, but this page could not reload it. Refresh to view the stored data.' : memoryError(error);
        announcement.textContent = memoryMessage.textContent;
        toast(memoryMessage.textContent);
    }
    finally {
        deviceBusy = false;
        memoryControls();
        if (changesView)
            required('#comparison-message').textContent = memoryMessage.textContent;
    }
}
async function readComparison() {
    try {
        checkpoint = await device.readCheckpoint();
        checkpointInvalid = false;
    }
    catch {
        checkpoint = null;
        checkpointInvalid = true;
    }
    finally {
        checkpointLoaded = true;
    }
}
function comparisonControls() {
    let allowed = false;
    if (snapshot && !lastLoadFailed && !loading && !checkpointInvalid && checkpointLoaded) {
        try {
            const selected = settings();
            if (selected)
                captureCheckpoint(focusedSnapshot(snapshot, selected.topics), Date.now(), '11111111-1111-4111-8111-111111111111');
            allowed = selected !== null;
        }
        catch { /* Missing or expired source checks must not replace a baseline. */ }
    }
    required('#save-check').disabled = deviceBusy || !allowed;
    required('#forget-check').hidden = !checkpoint;
    required('#forget-check').disabled = deviceBusy;
}
function annotateComparison(node, difference) {
    node.dataset.comparison = difference.kind;
    const message = difference.kind === 'not-in-saved-check'
        ? 'Not in your saved check. This listing may have been published earlier.'
        : 'Listing updated since your saved check. See the exact changes below.';
    node.querySelector('.card-content')?.prepend(make('p', 'saved-copy-note', message));
    if (!difference.changes.length)
        return;
    const labels = { title: 'Title', date: 'Date', dateLabel: 'Date meaning', deadline: 'Listed closing date', version: 'Version', sourceUrl: 'Source address', publisher: 'Publisher', summary: 'Publisher excerpt', byline: 'Source credits', licenseUrl: 'Source license', context: 'Publisher coverage' };
    const detail = make('details', 'evidence'), list = make('dl', '');
    detail.append(make('summary', '', 'What changed in this listing?'));
    for (const change of difference.changes) {
        list.append(make('dt', '', labels[change.field]), make('dd', '', `Saved: ${change.before ?? 'Not provided'}`), make('dd', '', `Current: ${change.after ?? 'Not provided'}`));
    }
    detail.append(list);
    node.append(detail);
}
function openReturnChanges() {
    const topics = checkpoint ? selectReturnBrief(checkpoint, null, Date.now(), false).topics : [];
    if (topics.length)
        restoreSettings({ topics, query: '', budget: 6, mode: 'records' });
    required('#comparison-saved-only').checked = false;
    changesView = true;
    savedView = false;
    editedFocus = true;
    render();
    if (!snapshot && !loading)
        void load();
    document.dispatchEvent(new CustomEvent('dlkt:reader-selected'));
    heading.focus();
    heading.scrollIntoView({ block: 'start' });
}
function currentSavedUpdates() { return selectSavedUpdates(deviceState.cards, snapshot, Date.now(), !lastLoadFailed && !loading); }
function openSavedCards(id) {
    if (id) {
        const index = savedReadingCards(deviceState.cards.map(item => item.card), Date.now()).findIndex(view => [view.card, ...view.related].some(card => card.id === id));
        if (index >= 0 && Number(budget.value) <= index)
            budget.value = String(index + 1);
    }
    changesView = false;
    savedView = true;
    editedFocus = true;
    render();
    document.dispatchEvent(new CustomEvent('dlkt:reader-selected'));
    heading.focus();
    heading.scrollIntoView({ block: 'start' });
    if (id) {
        const target = [...cards.querySelectorAll('[data-card-id],[data-related-card-id]')].find(node => node.dataset.cardId === id || node.dataset.relatedCardId === id);
        if (target) {
            const related = target.closest('details.related');
            if (related)
                related.open = true;
            target.tabIndex = -1;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'start' });
        }
    }
    // Only the existing public snapshot is requested. Saved identities never leave the browser.
    if (!loading)
        void load();
}
function savedSummary(model) {
    if (loading)
        return 'Checking current sources for your saved cards. Your original copies stay intact.';
    if (model.state === 'unavailable')
        return 'Current checks are unavailable for your saved cards. This is not a no-change result. Your original copies stay intact.';
    const changes = `${model.materialCount} saved card${model.materialCount === 1 ? ' has' : 's have'} a changed listed detail · ${model.wordingCount} with revised publisher wording.`;
    const scope = ` ${model.checkedCount}/${model.items.length} saved listings checked. Comparisons are with the copy you saved, not with your last visit.`;
    const missing = model.missingCount ? ` ${model.missingCount} no longer appear in the checked feed; this does not establish their current status.` : '';
    const unavailable = model.unavailableCount ? ` ${model.unavailableCount} could not be checked.` : '';
    const unsupported = model.notComparableCount ? ` ${model.notComparableCount} have no supported details in both copies to compare.` : '';
    return (lastLoadRegressed ? 'An older source response was ignored. The last verified comparison is shown. ' : '') + changes + scope + missing + unavailable + unsupported + (model.state === 'partial' ? ' Coverage is incomplete.' : '');
}
function annotateSavedUpdate(node, item) {
    node.dataset.savedUpdate = item.state;
    const body = node.querySelector('.card-content') ?? (node.dataset.relatedCardId ? node : null);
    if (!body)
        return;
    const section = make('div', 'saved-update');
    if (item.changes.length) {
        section.append(make('p', 'saved-copy-note', 'Listed details changed since you saved this card.'));
        for (const change of item.changes)
            section.append(make('p', 'card-context', `${change.label}: saved ${change.before} → current ${change.after}.`));
    }
    if (item.wording) {
        const details = make('details', 'evidence');
        details.append(make('summary', '', 'Publisher wording revised'), make('p', 'privacy-note', 'Exact excerpts are compared below. A wording revision does not establish a changed price, schedule, eligibility or personal impact.'), make('p', 'card-context', `Saved: ${item.wording.before}`), make('p', 'card-context', `Current: ${item.wording.after}`));
        section.append(details);
    }
    if (item.state === 'unchanged')
        section.append(make('p', 'saved-copy-note', 'No changes in the supported details compared.'));
    section.append(make('p', 'privacy-note', item.note));
    if (item.checkedAt)
        section.append(make('p', 'card-date', `Current source check: ${formatted(item.checkedAt, false, true)}.`));
    body.append(section);
}
function renderReturnBrief() {
    const host = required('#return-brief'), copy = required('#return-copy'), list = required('#return-highlights'), dates = required('#return-deadlines');
    const button = required('#return-open');
    button.disabled = deviceBusy;
    required('#return-refresh').disabled = loading;
    list.replaceChildren();
    dates.replaceChildren();
    clearTimeout(savedUpdateExpiry);
    if (deviceState.cards.length) {
        const saved = currentSavedUpdates();
        host.dataset.state = loading ? 'pending' : saved.state;
        required('#return-title').textContent = 'Your saved information.';
        button.textContent = 'View saved updates';
        copy.textContent = savedSummary(saved);
        const highlights = saved.items.filter(item => item.changes.length || item.wording).sort((a, b) => Number(b.changes.length > 0) - Number(a.changes.length > 0)).slice(0, 3);
        for (const item of highlights) {
            const row = make('p', 'return-item'), open = make('button', 'text-button', item.saved.card.title);
            open.type = 'button';
            open.addEventListener('click', () => openSavedCards(item.saved.id));
            row.append(make('span', 'privacy-note', item.changes.length ? 'Listed detail changed' : 'Publisher wording revised'), open);
            for (const change of item.changes)
                row.append(make('span', 'privacy-note', `${change.label}: ${change.before} → ${change.after}`));
            list.append(row);
        }
        const delay = nextSavedUpdateDelay(deviceState.cards, snapshot, Date.now());
        if (delay !== null && document.visibilityState === 'visible')
            savedUpdateExpiry = setTimeout(() => { if (savedView)
                render();
            else
                renderReturnBrief(); }, delay);
        return;
    }
    const model = selectReturnBrief(checkpoint, snapshot, Date.now(), !lastLoadFailed && !loading);
    host.dataset.state = checkpointInvalid ? 'invalid' : checkpoint && (loading || !initialCheckStarted) ? 'pending' : model.state;
    required('#return-title').textContent = checkpoint ? 'Since your saved check.' : 'Make your next visit useful.';
    button.textContent = checkpoint ? 'View changes' : 'Set up my return';
    if (checkpointInvalid) {
        copy.textContent = 'Your saved check could not be read safely. Open Personalise to review browser storage.';
        button.textContent = 'Open Personalise';
        return;
    }
    if (!checkpointLoaded) {
        copy.textContent = 'Loading your browser-only saved check…';
        button.disabled = true;
        return;
    }
    if (!checkpoint) {
        copy.textContent = 'Choose your interests and explicitly save a source check. Return here to see what changed. Stored only in this browser.';
        return;
    }
    const scope = model.topics.map(t => labels[t]).join(', ');
    if (model.state === 'invalid') {
        copy.textContent = 'This saved check has no supported public interests. Choose interests and save a new check in Changes.';
        return;
    }
    if (model.state === 'unavailable') {
        copy.textContent = loading ? 'Checking sources for your saved interests…' : !initialCheckStarted ? 'Preparing the source check for your saved interests…' : 'A current comparison is unavailable. This is not a no-change result. Your saved check is kept intact.';
        return;
    }
    const result = model.comparison;
    if (!result)
        return;
    copy.textContent = `${model.newCount} new to this comparison · ${model.updatedCount} listings updated. Saved ${formatted(model.savedAt ?? checkpoint.savedAt)}. ${result.comparableSources}/${result.totalSources} sources comparable. ${model.state === 'partial' ? 'Coverage is incomplete. ' : ''}${model.omittedLegacy ? 'Previously saved software interests are excluded from this homepage summary. ' : ''}Interests: ${scope}.`;
    const boundary = make('p', 'privacy-note', 'New to this comparison may include older publications. Missing feed entries are not confirmed withdrawn. Article text is not compared.');
    list.append(boundary);
    for (const item of model.highlights) {
        const row = make('p', 'return-item'), link = make('a', '', item.card.title);
        link.href = cardLink(item.card);
        row.append(make('span', 'privacy-note', item.kind === 'listing-updated' ? 'Updated listing' : 'New to your saved check'), link, make('span', 'privacy-note', `${item.card.publisher} · ${item.card.dateLabel}: ${formatted(item.card.date, true)}`));
        list.append(row);
    }
    if (model.deadlines.length) {
        dates.append(make('h3', '', 'Listed closing dates · next 7 days'), make('p', 'privacy-note', 'Dates use the publisher region, Europe/Berlin. Confirm exact closing time, current status and eligibility in the original notice.'));
        for (const card of model.deadlines) {
            const row = make('p', 'return-item'), link = make('a', '', `${card.deadline ?? ''} · ${card.title}`);
            link.href = cardLink(card);
            row.append(link);
            dates.append(row);
        }
    }
}
function renderComparison() {
    const intro = required('#comparison-copy');
    heading.textContent = 'Since your saved check';
    cards.dataset.comparisonState = lastLoadFailed ? 'unavailable' : checkpoint ? 'pending' : 'no-baseline';
    cards.replaceChildren();
    pruneInsights();
    finish.hidden = true;
    more.hidden = true;
    feedback.textContent = '';
    count.textContent = '';
    intro.textContent = 'Save a source check for your selected interests, then return to compare listings. Nothing is stored automatically. Article-text changes are not compared.';
    checked.textContent = checkpoint ? `Comparison saved ${formatted(checkpoint.savedAt)}` : 'No comparison check saved';
    empty.hidden = false;
    empty.querySelector('strong')?.replaceChildren(document.createTextNode('No comparison yet.'));
    if (checkpointInvalid) {
        status.textContent = 'The saved comparison could not be read safely.';
        emptyCopy.textContent = 'Use Personalise to clear local data, or retry if browser storage is blocked.';
    }
    else if (!checkpointLoaded) {
        status.textContent = 'Loading your saved source check.';
        emptyCopy.textContent = 'No comparison is available until local storage has been read.';
    }
    else if (!checkpoint) {
        status.textContent = 'Start with Save this source check. Nothing is stored automatically.';
        emptyCopy.textContent = 'Then return to Changes to see listings absent from that check and exact metadata updates.';
    }
    else if (!snapshot || lastLoadFailed) {
        status.textContent = 'Current sources are unavailable. This is not a no-change result.';
        emptyCopy.textContent = 'Your saved check is unchanged. Refresh when the sources are available.';
    }
    else {
        const selected = settings();
        if (!selected || !selected.topics.length) {
            feedback.textContent = 'Choose an interest and a positive whole number for the card budget.';
            comparisonControls();
            return;
        }
        const result = compareFocusedCheckpoint(checkpoint, snapshot, selected.topics, Date.now());
        const savedOnly = required('#comparison-saved-only').checked;
        const savedIds = new Set(deviceState.cards.filter(c => selected.topics.includes(c.card.topic)).map(c => c.id));
        if (savedOnly && !savedIds.size) {
            status.textContent = 'No saved cards in these interests.';
            empty.querySelector('strong')?.replaceChildren(document.createTextNode('Save a card to narrow this comparison.'));
            emptyCopy.textContent = 'This filter compares the explicit source check for your selected interests. It does not start background monitoring.';
            feedback.textContent = result.notes.join(' ');
            cards.dataset.comparisonState = result.state;
            briefing.setAttribute('aria-busy', 'false');
            memoryControls();
            return;
        }
        const relevant = result.cards.filter(d => !savedOnly || savedIds.has(d.card.id));
        const allMatches = selectReadingCards(relevant.map(d => d.card), { ...selected, budget: Math.max(1, relevant.length), mode: 'records' }, Date.now());
        const selection = selectReadingCards(relevant.map(d => d.card), { ...selected, mode: 'records' }, Date.now());
        const indexed = new Map(result.cards.map(d => [d.card.id, d]));
        cards.replaceChildren(...selection.cards.map((view, i) => { const node = cardNode(view, i, selection.cards.length); const diff = indexed.get(view.card.id); if (diff)
            annotateComparison(node, diff); return node; }));
        pruneInsights();
        cards.dataset.comparisonState = result.state;
        count.textContent = `${selection.cards.length} cards`;
        const matchedIds = new Set(allMatches.cards.map(v => v.card.id));
        const newCount = relevant.filter(d => matchedIds.has(d.card.id) && d.kind === 'not-in-saved-check').length, updated = matchedIds.size - newCount;
        status.textContent = result.state === 'unavailable' ? 'Comparison unavailable. No sources have safe matching checks.'
            : `${newCount} listings new to this comparison; ${updated} listings updated in your ${savedOnly ? 'saved-card ' : ''}focus. ${result.state === 'partial' ? 'Coverage is incomplete; this is not an all-clear.' : 'Compared available source listings, not the entire web.'}`;
        if (result.oldestObservation)
            checked.textContent = `Saved ${formatted(checkpoint.savedAt)} · sources checked ${formatted(result.oldestObservation)}${result.newestObservation !== result.oldestObservation ? ' to ' + formatted(result.newestObservation ?? result.oldestObservation) : ''}`;
        empty.hidden = selection.cards.length > 0;
        const title = result.state === 'unavailable' ? 'Comparison unavailable.' : result.cards.length > 0 ? 'No matching differences.' : 'No listing differences found.';
        empty.querySelector('strong')?.replaceChildren(document.createTextNode(title));
        emptyCopy.textContent = result.state === 'unavailable' ? 'The saved check is kept intact. Refresh sources and try again.' : result.cards.length > 0 ? 'Other differences exist, but none match your current focus. Change your filter to inspect them.' : result.state === 'partial' ? 'No differences in the comparable records. Some source coverage is incomplete.' : 'No metadata differences were found in the comparable current listings. Missing feed entries are not confirmed withdrawn; article text and the entire web have not been compared.';
        feedback.textContent = result.notes.join(' ');
        intro.textContent = `Comparison stored only in this browser. ${result.comparableSources}/${result.totalSources} sources comparable. Entries missing from a feed are not treated as withdrawn. Chosen interests: ${selected.topics.map(t => labels[t]).join(', ')}. Saving again replaces the baseline with these interests.`;
        if (selection.cards.length) {
            finish.hidden = false;
            finishCopy.textContent = 'These are source-listing differences, not a record of what you have read.';
            explore.hidden = false;
            more.hidden = selection.cards.length >= selection.availableGroups;
        }
    }
    briefing.setAttribute('aria-busy', 'false');
    memoryControls();
}
function savedCards() {
    const expanded = new Set([...cards.querySelectorAll('details.related[open]')].map(detail => { const article = detail.closest('[data-card-id]'); return article?.dataset.storyKey ?? article?.dataset.cardId; }));
    const active = document.activeElement instanceof HTMLElement && cards.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.closest('[data-related-card-id],[data-card-id]'), focusedId = focused?.dataset.relatedCardId ?? focused?.dataset.cardId, focusedSave = active?.dataset.saveCard;
    empty.querySelector('strong')?.replaceChildren(document.createTextNode('No saved cards.'));
    const entries = deviceState.cards;
    const s = settings();
    if (!s) {
        feedback.textContent = 'Enter a positive whole number for the card budget.';
        return;
    }
    const limit = s.budget;
    const groups = savedReadingCards(entries.map(entry => entry.card), Date.now()), shown = groups.slice(0, limit), byId = new Map(entries.map(entry => [entry.id, entry]));
    const updates = currentSavedUpdates();
    cards.replaceChildren(...shown.map((view, i) => {
        const entry = byId.get(view.card.id);
        if (!entry)
            throw Error('SAVED_STORY_ORIGINAL_MISSING');
        const node = cardNode(view, i, shown.length, entry), update = updates.items.find(item => item.saved.id === entry.id);
        if (update)
            annotateSavedUpdate(node, update);
        for (const row of node.querySelectorAll('[data-related-card-id]')) {
            const relatedUpdate = updates.items.find(item => item.saved.id === row.dataset.relatedCardId);
            if (relatedUpdate)
                annotateSavedUpdate(row, relatedUpdate);
        }
        return node;
    }));
    for (const article of cards.querySelectorAll('[data-card-id]')) {
        const detail = article.querySelector('details.related');
        if (detail && expanded.has(article.dataset.storyKey ?? article.dataset.cardId))
            detail.open = true;
    }
    if (focusedId) {
        const replacement = [...cards.querySelectorAll('[data-related-card-id],[data-card-id]')].find(node => node.dataset.relatedCardId === focusedId || node.dataset.cardId === focusedId);
        if (replacement) {
            const target = focusedSave ? replacement.querySelector('[data-save-card]') ?? replacement : replacement;
            if (target === replacement)
                target.tabIndex = -1;
            target.focus({ preventScroll: true });
        }
    }
    pruneInsights();
    heading.textContent = 'Saved in this browser';
    count.textContent = `${shown.length} / ${groups.length}`;
    status.textContent = entries.length ? savedSummary(updates) : 'Your saved copies, without the current topic filters. Open the original source for its current terms.';
    checked.textContent = 'Browser-only collection · no account sync';
    empty.hidden = shown.length > 0;
    emptyCopy.textContent = 'Use Save here on a card to keep its title, date and original source in this browser.';
    finish.hidden = true;
    feedback.textContent = 'Clearing site data or ending a private-browsing session can remove this collection. Do not use it as your only archive.';
    more.hidden = shown.length >= groups.length;
    if (shown.length < groups.length) {
        finish.hidden = false;
        finishCopy.textContent = 'More saved cards are available.';
        explore.hidden = true;
    }
    briefing.setAttribute('aria-busy', 'false');
    memoryControls();
}
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function string(value, max = 4000) { return typeof value === 'string' && value.length <= max; }
function stamp(value) { return string(value, 100) && Number.isFinite(Date.parse(value)); }
function validHealth(value) {
    return object(value) && string(value.id, 80) && string(value.label, 300) && string(value.scope) && string(value.publisher, 300) && TOPICS.includes(value.topic)
        && ['verified', 'partial', 'stale', 'unavailable'].includes(String(value.state))
        && Number.isSafeInteger(value.count) && Number(value.count) >= 0 && Number.isSafeInteger(value.rejected) && Number(value.rejected) >= 0
        && (value.verifiedAt === null || stamp(value.verifiedAt)) && safeLink(value.termsUrl) !== null;
}
function valid(value) {
    return object(value) && value.version === 'iceo-primary-mesh-1' && value.product === 'dlkt-info'
        && ['current-official-records', 'current-source-records'].includes(String(value.mode)) && value.deltaAvailable === false
        && value.scheduledDelivery === false && value.accountPersistence === false
        && ['ready', 'partial', 'unavailable'].includes(String(value.state)) && stamp(value.generatedAt)
        && Array.isArray(value.cards) && value.cards.length <= 5000 && value.cards.every(validCard)
        && Array.isArray(value.sources) && value.sources.length <= 100 && value.sources.every(validHealth);
}
function formatted(value, dayOnly = false, utc = false, publicationTimeZone = 'UTC') {
    const options = dayOnly ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: publicationTimeZone }
        : { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', ...(utc ? { timeZone: 'UTC' } : {}) };
    return new Intl.DateTimeFormat(getLocale(), options).format(new Date(value));
}
function make(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined)
        node.textContent = text;
    return node;
}
function settings() {
    const n = Number(budget.value);
    budget.setCustomValidity(Number.isSafeInteger(n) && n > 0 ? '' : 'Choose a positive whole number.');
    if (!budget.validity.valid)
        return null;
    return { topics: Array.from(form.querySelectorAll('input[name=topic]:checked')).map(input => input.value), query: query.value.slice(0, 200).trim(), budget: n, mode };
}
function allVisibleTopicsSelected() { return Array.from(form.querySelectorAll('input[name=topic]:not([hidden])')).every(input => input.checked); }
function updateTabs() {
    const context = settings();
    if (context)
        required('#personalise-summary').textContent = `${allVisibleTopicsSelected() ? 'All topics' : context.topics.map(t => labels[t]).join(', ') || 'No topics'} · ${context.budget} cards`;
    if (context && (editedFocus || deviceState.focus !== null))
        document.dispatchEvent(new CustomEvent('dlkt:topic-context', { detail: context }));
    const prepare = document.querySelector('#prepare-edition');
    if (prepare)
        prepare.hidden = savedView || changesView || mode !== 'briefing';
    document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === (changesView ? 'changes' : savedView ? 'saved' : mode))));
    const chosen = Array.from(form.querySelectorAll('input[name=topic]:checked')).map(input => input.value);
    document.querySelectorAll('[data-focus]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.focus === 'all' ? allVisibleTopicsSelected() : chosen.length === 1 && chosen[0] === button.dataset.focus)));
}
function renderHealth() {
    if (!snapshot)
        return;
    health.replaceChildren();
    health.append(make('p', 'privacy-note', `${snapshot.sources.length} source feeds from ${new Set(snapshot.sources.map(source => source.publisher)).size} publishers. Availability is shown below; multiple feeds are not independent confirmations.`));
    for (const source of snapshot.sources) {
        const section = make('article', 'source-health');
        const state = source.state === 'partial' ? 'Some records excluded' : source.state === 'verified' ? 'Available' : source.state === 'stale' ? 'Older verification' : 'Unavailable';
        section.append(make('h3', '', `${source.label} · ${state}`), make('p', '', source.scope));
        section.append(make('p', '', `${source.count} accepted records${source.rejected ? `; ${source.rejected} rejected by validation` : ''}.`));
        section.append(make('p', '', source.verifiedAt ? `Last successful source check: ${formatted(source.verifiedAt, false, true)}.` : 'No successful source check is available.'));
        const url = safeLink(source.termsUrl);
        if (url) {
            const link = make('a', '', 'Source terms');
            link.href = url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            section.append(link);
        }
        health.append(section);
    }
}
async function shareSource(card, button, fallback) {
    const url = safeLink(card.sourceUrl);
    if (!url)
        return;
    try {
        if (typeof navigator.share === 'function')
            await navigator.share({ title: card.title, url });
        else if (navigator.clipboard) {
            await navigator.clipboard.writeText(url);
            button.textContent = 'Link copied';
            announcement.textContent = 'Original source link copied.';
            toast('Original source link copied.');
        }
        else {
            fallback.hidden = false;
            fallback.value = url;
            fallback.focus();
            fallback.select();
        }
    }
    catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError')
            return;
        fallback.hidden = false;
        fallback.value = url;
        fallback.focus();
        fallback.select();
        announcement.textContent = 'Copy the original source link from the selected field.';
    }
}
function cardNode(view, index, total, saved, automaticInsights = true, followPresentation = 'category', publicationTimeZone = 'UTC', showOriginalLanguage = false, editionEpoch = null, registerMainSource = true, deferAutomatic = false, nativeReading, prepared, activation) {
    const fragment = template.content.cloneNode(true);
    const node = fragment.querySelector('article');
    if (!node)
        throw new Error('READER_TEMPLATE_INVALID');
    node.classList.add('editorial-card');
    const put = (selector, value) => { const el = node.querySelector(selector); if (el)
        el.textContent = value; };
    const card = view.card, citation = pressReviewCitation(card.sourceUrl);
    // These reviewed press-review sources are title/date/link only. Avoid photo
    // requests and keep the required source citation ahead of the original title.
    const photograph = citation === null ? photoNode(card) : null;
    if (photograph)
        node.querySelector('header')?.after(photograph);
    const presentation = editorialCardPresentation(view, saved !== undefined);
    node.dataset.notice = view.noticeState;
    node.dataset.cardId = card.id;
    if (view.storyKey)
        node.dataset.storyKey = view.storyKey;
    const originalText = (element, record = card) => { element.dir = 'auto'; element.lang = sourceLanguage(record) ?? ''; element.setAttribute('translate', 'no'); };
    const evidence = node.querySelector('.evidence');
    currentCardByNode.set(node, card);
    const coverage = contextForCard(card);
    if ('reason' in view && typeof view.reason === 'string') {
        const why = make('p', 'contextual-reason', view.reason);
        evidence?.append(why);
        node.dataset.contextual = 'true';
    }
    node.dataset.coverage = coverage.basis;
    const editorialCategory = 'category' in view && typeof view.category === 'string' && PUBLIC_EDITORIAL_CATEGORIES.includes(view.category) ? view.category : categoryForCard(card);
    const unclassified = 'editorial' in view && object(view.editorial) && view.editorial.classification === 'unclassified';
    put('.card-topic', unclassified ? tr('otherTopics') : editorialCategory ? translatedCategory(editorialCategory) : labels[card.topic]);
    if (editorialCategory)
        node.dataset.editorialCategory = editorialCategory;
    put('.card-index', `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`);
    put('.card-kind', presentation.kindLabel);
    const kind = node.querySelector('.card-kind');
    if (kind)
        kind.hidden = !presentation.kindLabel;
    put('h3', presentation.headline);
    const title = node.querySelector('h3'), sourceUrl = safeLink(card.sourceUrl);
    if (title && citation) {
        const credit = make('a', 'privacy-note publisher-citation', citation.label);
        credit.href = citation.homeUrl;
        credit.target = '_blank';
        credit.rel = 'noopener noreferrer';
        title.before(credit);
    }
    for (const original of node.querySelectorAll('h3,.card-publisher'))
        originalText(original);
    if (title && sourceUrl) {
        const titleLink = make('a', 'card-title-link', presentation.headline);
        if (presentation.headline === card.title) {
            titleLink.dataset.editorialOriginalField = 'title';
            originalText(titleLink);
        }
        titleLink.href = sourceUrl;
        titleLink.target = '_blank';
        titleLink.rel = 'noopener noreferrer';
        title.replaceChildren(titleLink);
    }
    else if (title && title.childElementCount === 0 && title.textContent === card.title)
        title.dataset.editorialOriginalField = 'title';
    const credit = cardCreditsNode(card);
    if (credit)
        node.querySelector('.card-meta')?.after(credit);
    put('.card-context', presentation.visibleContext ?? '');
    put('.card-publisher', card.publisher);
    put('.card-date', `${view.dateLabel === 'Published' ? '' : view.dateLabel + ': '}${formatted(card.date, true, false, card.dateLabel === 'Published' ? publicationTimeZone : 'UTC')}`);
    const readingContext = node.querySelector('.card-context'), guide = cardGuideNode(card);
    if (readingContext instanceof HTMLElement) {
        readingContext.hidden = presentation.visibleContext === null;
        if (card.summary !== undefined && presentation.visibleContext === card.summary) {
            const wording = make('span', '', card.summary);
            originalText(wording);
            wording.dataset.editorialOriginalField = 'summary';
            readingContext.replaceChildren(make('strong', '', tr('publisherExcerpt') + ': '), wording);
        }
        else if (presentation.visibleContext !== null)
            readingContext.lang = 'en';
    }
    if (card.kind === 'publication') {
        const provenance = editorialSourceContext(card), context = make('div', 'card-source-context');
        if (provenance.editionLanguage) {
            const originalLanguage = make('p', '', tr('editionLanguage', { language: languageLabel(provenance.editionLanguage) }));
            originalLanguage.dataset.originalLanguage = provenance.editionLanguage;
            context.append(originalLanguage);
        }
        else if (showOriginalLanguage) {
            const originalLanguage = make('p', '', tr('homeUnknownSourceLanguage'));
            originalLanguage.dataset.originalLanguage = 'unknown';
            context.append(originalLanguage);
        }
        if (provenance.publisherCountry)
            context.append(make('p', '', tr('publisherCountry', { country: countryLabel(provenance.publisherCountry.code, provenance.publisherCountry.name) })));
        if (provenance.coverage) {
            const countries = new Intl.ListFormat(getLocale(), { style: 'short', type: 'conjunction' }).format(provenance.coverage.countries.map(country => countryLabel(country.code, country.name)));
            context.append(make('p', '', tr(provenance.coverage.basis === 'publisher-category' ? 'publisherCountryTags' : 'publisherScopeCountries', { countries })));
        }
        if (showOriginalLanguage && registerMainSource) {
            const original = context.querySelector('[data-original-language]');
            if (original) {
                const badge = make('span', 'card-language', provenance.editionLanguage ? languageLabel(provenance.editionLanguage) : original.textContent ?? '');
                badge.dataset.originalLanguage = original.dataset.originalLanguage ?? 'unknown';
                badge.title = original.textContent ?? '';
                node.querySelector('.card-meta')?.append(badge);
            }
        }
        if (context.childNodes.length)
            evidence?.querySelector('summary')?.after(context);
        if (kind && presentation.kindLabel === 'From the publisher')
            kind.hidden = true;
    }
    if (presentation.detailContext)
        evidence?.append(make('p', 'card-detail-context', presentation.detailContext));
    if (presentation.safetyNote)
        readingContext?.after(make('p', 'card-scope-note', presentation.safetyNote));
    if (card.summary !== undefined && card.summary !== presentation.visibleContext) {
        const excerpt = make('p', 'card-context publisher-excerpt');
        const wording = make('span', '', card.summary);
        originalText(wording);
        wording.dataset.editorialOriginalField = 'summary';
        excerpt.append(make('strong', '', tr('publisherExcerpt') + ': '), wording);
        readingContext?.after(excerpt);
    }
    evidence?.append(guide);
    const link = node.querySelector('.source-link');
    if (link) {
        link.href = safeLink(card.sourceUrl) ?? '#';
        const icon = link.querySelector('svg');
        link.replaceChildren(document.createTextNode(tr('openSource') + ' '));
        if (icon)
            link.append(icon);
    }
    const deadline = node.querySelector('.card-deadline');
    if (deadline && card.deadline) {
        deadline.hidden = false;
        deadline.textContent = `Listed closing date: ${formatted(card.deadline, true)}${view.noticeState === 'awarded' ? ' · not an application deadline for this award' : ''}`;
    }
    const details = node.querySelector('.evidence dl');
    for (const [key, value] of [[tr('originalTitle'), card.title], [tr('publisher'), card.publisher], [tr('sourceChecked'), formatted(card.observedAt, false, true)], [tr('published'), formatted(card.date, card.dateLabel === 'Document date')], ['Document identity', card.identity], ['Date meaning', view.dateLabel]]) {
        const detail = make('dd', '', value);
        if (key === tr('sourceChecked'))
            detail.dataset.sourceChecked = 'true';
        if (key === tr('originalTitle') || key === tr('publisher'))
            originalText(detail);
        details?.append(make('dt', '', key), detail);
    }
    details?.append(make('dt', '', 'Publisher coverage'), make('dd', '', coverage.label), make('dt', '', 'Coverage meaning'), make('dd', '', coverage.boundary));
    put('.card-boundary', card.boundary);
    put('.card-attribution', card.attribution);
    put('.evidence summary', tr('sourceDetails'));
    const related = node.querySelector('.related');
    if (related && view.related.length) {
        related.hidden = false;
        const summary = related.querySelector('summary'), publication = card.kind === 'publication';
        if (summary)
            summary.textContent = publication ? tr('storyReports', { count: view.related.length }) : `${view.related.length} other listed version${view.related.length === 1 ? '' : 's'}`;
        if (publication)
            summary?.after(make('p', 'privacy-note', tr('storyReportsNote')));
        const list = related.querySelector('ul');
        for (const item of view.related) {
            const url = safeLink(item.sourceUrl);
            if (!url)
                continue;
            const row = make('li', ''), a = make('a', ''), relatedTitle = make('span', '', item.title);
            originalText(relatedTitle, item);
            relatedTitle.dataset.editorialOriginalField = 'title';
            a.append(document.createTextNode(item.publisher + ': '), relatedTitle);
            originalText(a, item);
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            row.dataset.relatedCardId = item.id;
            currentCardByNode.set(row, item);
            const citation = pressReviewCitation(item.sourceUrl);
            if (citation) {
                const credit = make('a', 'publisher-citation', citation.label);
                credit.href = citation.homeUrl;
                credit.target = '_blank';
                credit.rel = 'noopener noreferrer';
                row.append(credit, document.createTextNode(' · '));
            }
            row.append(a, make('p', 'privacy-note', formatted(item.date)));
            if (citation) {
                const original = make('a', 'text-button', tr('openSource'));
                original.href = url;
                original.target = '_blank';
                original.rel = 'noopener noreferrer';
                row.append(original);
            }
            if (saved) {
                const archived = deviceState.cards.find(entry => entry.id === item.id);
                if (archived)
                    row.append(make('p', 'saved-copy-note', `Saved here ${formatted(archived.savedAt)}. Original source check ${formatted(item.observedAt)}. This saved copy is retained.`));
            }
            const credits = cardCreditsNode(item);
            if (credits)
                row.append(credits);
            const saveRelated = make('button', 'text-button', tr('saveCard'));
            saveRelated.type = 'button';
            saveRelated.dataset.saveCard = item.id;
            saveRelated.addEventListener('click', () => { const exists = deviceState.cards.some(entry => entry.id === item.id); void writeDevice(() => exists ? device.remove(item.id) : device.save(currentCardByNode.get(row) ?? item), exists ? 'Card removed from this browser.' : 'Card saved in this browser only.'); });
            row.append(saveRelated);
            editorialTranslations.register(row, { kind: 'global', card: item }, editionEpoch, registerMainSource && !deferAutomatic ? 'automatic' : 'on-request');
            list?.append(row);
        }
    }
    const button = node.querySelector('.share-source'), fallback = node.querySelector('.share-fallback');
    if (button && fallback) {
        const label = button.querySelector('.share-label');
        if (label)
            label.textContent = tr('shareCard');
        else
            button.textContent = tr('shareCard');
        button.setAttribute('aria-label', tr('shareCard'));
        button.title = tr('shareCard');
        fallback.setAttribute('aria-label', 'DLKT card link to copy');
        button.addEventListener('click', () => { void shareCard(currentCardByNode.get(node) ?? card, { button, fallback, announce: message => { announcement.textContent = message; toast(message); } }); });
    }
    const sourceShare = make('button', 'text-button', 'Share original source');
    sourceShare.type = 'button';
    const sourceFallback = make('input', 'share-fallback');
    sourceFallback.type = 'text';
    sourceFallback.readOnly = true;
    sourceFallback.hidden = true;
    sourceFallback.setAttribute('aria-label', 'Original source link to copy');
    sourceShare.addEventListener('click', () => { void shareSource(card, sourceShare, sourceFallback); });
    node.querySelector('.evidence')?.append(sourceShare, sourceFallback);
    const save = node.querySelector('.save-card');
    if (save) {
        save.dataset.saveCard = card.id;
        save.addEventListener('click', () => {
            const exists = deviceState.cards.some(entry => entry.id === card.id);
            void writeDevice(() => exists ? device.remove(card.id) : device.save(currentCardByNode.get(node) ?? card), exists ? 'Card removed from this browser.' : 'Card saved in this browser only.');
        });
    }
    if (editorialCategory && !unclassified)
        following.attach(node, editorialCategory, followPresentation);
    if (card.kind === 'publication' && evidence) {
        const follow = node.querySelector('.card-follow');
        if (follow)
            evidence.append(follow);
    }
    if (saved) {
        const note = make('p', 'saved-copy-note', `Saved here ${formatted(saved.savedAt)}. Original source check ${formatted(card.observedAt)}. This saved copy is retained; current comparisons appear separately when available.`);
        evidence?.append(note);
    }
    else
        attachInsight(node, card, automaticInsights, () => currentCardByNode.get(node) ?? card);
    if (photograph && title) {
        integratePhotoHeadline(photograph, title, node.querySelector(':scope > header') ?? undefined);
        const photoDetails = photograph.querySelector('.photo-details');
        if (photoDetails && evidence) {
            const photoEvidence = make('div', 'card-photo-evidence'), photoLabel = make('p', 'details-label', tr('photoDetailsLabel'));
            photoLabel.dataset.i18n = 'photoDetailsLabel';
            photoEvidence.append(photoLabel);
            for (const child of [...photoDetails.children])
                if (child.tagName !== 'SUMMARY')
                    photoEvidence.append(child);
            const photoCredit = photograph.querySelector('.card-photo-credit');
            if (photoCredit)
                photoEvidence.append(photoCredit.cloneNode(true));
            evidence.append(photoEvidence);
            photoDetails.remove();
        }
        // A generic source-image link repeats the visible original-source action.
        // Reviewed photograph credits and licence links remain beside their image.
        if (photograph.querySelector('img[data-article-photo]'))
            photograph.querySelector('.card-photo-caption')?.remove();
    }
    if (registerMainSource && card.kind === 'publication' && card.dateLabel === 'Published')
        presentSourceReading(node, { kind: 'global', card }, getLocale(), nativeReading);
    if (registerMainSource && activation === 'prepared-only')
        editorialTranslations.register(node, { kind: 'global', card }, editionEpoch, activation, prepared);
    else if (registerMainSource)
        editorialTranslations.register(node, { kind: 'global', card }, editionEpoch, deferAutomatic ? 'on-request' : 'automatic', prepared);
    return node;
}
function render() {
    renderDiscovery();
    updateTabs();
    required('#comparison-panel').hidden = !changesView;
    if (changesView) {
        renderComparison();
        return;
    }
    if (savedView) {
        savedCards();
        return;
    }
    if (!snapshot) {
        memoryControls();
        return;
    }
    empty.querySelector('strong')?.replaceChildren(document.createTextNode('No matching cards.'));
    const s = settings();
    if (!s) {
        feedback.textContent = 'Enter a positive whole number for the card budget.';
        return;
    }
    const selection = selectReadingCards(snapshot.cards, s, Date.now());
    cards.replaceChildren(...selection.cards.map((card, i) => cardNode(card, i, selection.cards.length)));
    pruneInsights();
    heading.replaceChildren(document.createTextNode(mode === 'briefing' ? 'Topic results' : 'Explore records'), make('span', 'title-dot', '.'));
    count.textContent = `${selection.cards.length} cards`;
    const rejected = snapshot.sources.reduce((n, source) => n + source.rejected, 0);
    status.dataset.level = lastLoadFailed || snapshot.state === 'unavailable' || snapshot.sources.some(source => source.state !== 'verified') || rejected ? 'warning' : 'normal';
    const unavailable = snapshot.sources.some(source => source.state === 'unavailable' || source.state === 'stale');
    status.textContent = lastLoadFailed ? tr('homeRefreshRetained') : snapshot.state === 'unavailable' ? 'Sources are unavailable. This is not a “nothing changed” result.'
        : unavailable ? 'Some sources are unavailable or older. See Sources & coverage.' : rejected ? 'Coverage is partial. Incomplete records are excluded.' : 'Current source selection. Open Changes to compare a saved check.';
    feedback.textContent = mode === 'briefing' ?
        [selection.excludedNotices ? `${selection.excludedNotices} closed or unconfirmed procurement notices kept in Explore.` : '', selection.excludedStale ? `${selection.excludedStale} older source records kept in Explore.` : '', selection.groupedVersions ? `${selection.groupedVersions} additional software versions grouped with their product.` : ''].filter(Boolean).join(' ') : 'Includes closed and unconfirmed notices, each labelled with its available status.';
    checked.textContent = `Checked ${formatted(snapshot.generatedAt)}`;
    empty.hidden = selection.cards.length > 0;
    emptyCopy.textContent = snapshot.state === 'unavailable' ? 'No synthetic substitute is shown. Try a source check again later.' : !s.topics.length ? 'Choose a topic to start.' : selection.excludedNotices > 0 ? 'No current application window is established by the matching notices. Explore keeps the closed and unconfirmed records available.' : 'No available record matches these settings. Try another focus or inspect source coverage.';
    finish.hidden = selection.cards.length === 0;
    finishCopy.textContent = `${selection.cards.length} cards in this selection. You can change your focus or explore the available records.`;
    more.hidden = selection.cards.length >= selection.availableGroups;
    explore.hidden = mode === 'records';
    briefing.setAttribute('aria-busy', 'false');
    memoryControls();
}
async function load(automatic = false, acceptUpdates = !automatic) {
    discardExpiredDegradedRead();
    if (loading)
        return;
    clearTimeout(publicRefreshTimer);
    lastPublicCheckAttempt = Date.now();
    initialCheckStarted = true;
    loading = true;
    discoveryLoading.begin();
    automaticPublicLoad = automatic;
    refresh.disabled = true;
    briefing.setAttribute('aria-busy', 'true');
    if (!automatic)
        status.textContent = 'Checking the available source snapshot…';
    renderDiscovery();
    if (savedView && !automatic)
        savedCards();
    try {
        const headers = { Accept: 'application/json' };
        if (publicEtag && snapshot)
            headers['If-None-Match'] = publicEtag;
        const response = await fetch('/api/iceo', { credentials: 'omit', cache: 'no-cache', headers, signal: AbortSignal.timeout(45000) });
        const degraded = response.headers.get('X-ICEO-Read-State') === 'degraded';
        if (degraded) {
            lastLoadFailed = true;
            applyPublicUpdate = false;
        }
        if (response.status === 304 && snapshot && !degraded) {
            setDegradedReadDeadline(null);
            lastLoadFailed = false;
            lastLoadRegressed = false;
            publicRefreshFailures = 0;
            if (acceptUpdates)
                applyPublicUpdate = true;
            return;
        }
        if (!response.ok)
            throw new Error('SNAPSHOT_UNAVAILABLE');
        const value = await response.json();
        if (!valid(value))
            throw new Error('SNAPSHOT_INVALID');
        let degradedDeadline = null;
        if (degraded) {
            const raw = response.headers.get('X-ICEO-Read-Expires-At') ?? '', deadline = Date.parse(raw);
            if (!Number.isFinite(deadline) || new Date(deadline).toISOString() !== raw || deadline <= Date.now() || deadline > Date.parse(value.generatedAt) + PUBLIC_SNAPSHOT_DEGRADED_MAX_AGE_MS)
                throw new Error('SNAPSHOT_INVALID');
            degradedDeadline = deadline;
        }
        const progress = snapshotProgress.accept(value, Date.now());
        if (progress !== 'accepted')
            throw new Error(progress === 'regressed' ? 'SNAPSHOT_REGRESSED' : 'SNAPSHOT_INVALID');
        snapshot = value;
        setDegradedReadDeadline(degradedDeadline);
        const etag = response.headers.get('etag');
        publicEtag = etag && /^"[a-f0-9]{64}"$/u.test(etag) ? etag : null;
        lastLoadFailed = degraded;
        lastLoadRegressed = false;
        publicRefreshFailures = degraded ? Math.min(2, publicRefreshFailures + 1) : 0;
        if (acceptUpdates && !degraded)
            applyPublicUpdate = true;
        if (!automatic || degraded && (changesView || savedView))
            render();
        else
            renderDiscovery();
        if (degraded) {
            status.dataset.level = 'warning';
            status.textContent = tr('homeRefreshRetained');
        }
        renderHealth();
    }
    catch (error) {
        publicRefreshFailures = Math.min(2, publicRefreshFailures + 1);
        if (error instanceof Error && error.message === 'SNAPSHOT_REGRESSED' && snapshot) {
            lastLoadRegressed = true;
            if (!automatic)
                render();
            else
                renderDiscovery();
            status.textContent = `An older source response was ignored. Showing the snapshot previously verified at ${formatted(snapshot.generatedAt)}.`;
        }
        else {
            lastLoadFailed = true;
            lastLoadRegressed = false;
            if (automatic) {
                renderDiscovery();
            }
            else if (changesView) {
                render();
            }
            else if (snapshot) {
                render();
                status.textContent = `Refresh unavailable. Showing the snapshot previously loaded at ${formatted(snapshot.generatedAt)}; it is not newly verified.`;
            }
            else if (savedView) {
                render();
            }
            else {
                heading.textContent = 'Source check unavailable';
                status.textContent = 'No verified snapshot could be loaded. Retry the source check.';
                empty.hidden = false;
                emptyCopy.textContent = 'No synthetic information is substituted.';
            }
        }
    }
    finally {
        discoveryLoading.finish();
        loading = false;
        automaticPublicLoad = false;
        refresh.disabled = false;
        briefing.setAttribute('aria-busy', 'false');
        if (savedView && !automatic)
            savedCards();
        renderDiscovery();
        memoryControls();
        schedulePublicRefresh();
    }
}
/** Reuse unchanged article nodes, including focused controls and expanded source details. */
function reconcileDiscovery(target, next) {
    const key = (node) => node.dataset.storyKey ? `story:${node.dataset.storyKey}` : node.dataset.cardId ? `card:${node.dataset.cardId}` : node.dataset.homeLocalId ? `local:${node.dataset.homeLocalId}` : node.id;
    const current = new Map([...target.children].filter((node) => node instanceof HTMLElement).map(node => [key(node), node]));
    const restore = { focus: null };
    const desired = [...next.children].filter((node) => node instanceof HTMLElement).map(node => {
        const existing = current.get(key(node));
        if (!existing || !key(node))
            return node;
        const same = node.dataset.liveSignature !== undefined ? existing.dataset.liveSignature === node.dataset.liveSignature : existing.textContent === node.textContent && existing.dataset.weatherRevision === node.dataset.weatherRevision;
        if (!same) {
            if (existing.dataset.newsStreamKey && existing.dataset.newsStreamKey === node.dataset.newsStreamKey) {
                const active = existing.ownerDocument.activeElement;
                for (const selector of [':scope > .evidence', ':scope > .news-story-sources:not([data-news-updates])', ':scope > [data-news-updates]']) {
                    const before = existing.querySelector(selector), after = node.querySelector(selector);
                    if (!before || !after)
                        continue;
                    after.open = before.open;
                    if (active && before.querySelector(':scope > summary') === active)
                        restore.focus = after.querySelector(':scope > summary');
                }
                if (active instanceof HTMLAnchorElement && existing.contains(active)) {
                    restore.focus = Array.from(node.querySelectorAll('a[href]')).find(link => link.href === active.href && link.className === active.className) ?? restore.focus;
                }
            }
            return node;
        }
        syncNewsReadingUpdates(existing, node);
        editorialTranslations.retain(existing, node);
        existing.className = node.className;
        if (node.dataset.editionPart)
            existing.dataset.editionPart = node.dataset.editionPart;
        else
            delete existing.dataset.editionPart;
        const freshCard = currentCardByNode.get(node);
        if (freshCard)
            currentCardByNode.set(existing, freshCard);
        const relatedChecks = new Map([...node.querySelectorAll('[data-related-card-id]')].map(row => [row.dataset.relatedCardId, currentCardByNode.get(row)]));
        for (const row of existing.querySelectorAll('[data-related-card-id]')) {
            const current = relatedChecks.get(row.dataset.relatedCardId);
            if (current)
                currentCardByNode.set(row, current);
        }
        for (const selector of ['.card-index', '.card-date', '.contextual-reason', '.world-card-place', '[data-source-checked]']) {
            const before = existing.querySelector(selector), after = node.querySelector(selector);
            if (before && after)
                before.textContent = after.textContent;
        }
        return existing;
    });
    const keep = new Set(desired);
    for (const node of [...target.children])
        if (!keep.has(node))
            node.remove();
    desired.forEach((node, index) => { if (target.children[index] !== node)
        target.insertBefore(node, target.children[index] ?? null); });
    restore.focus?.focus({ preventScroll: true });
    target.dataset.editionState = next.dataset.editionState ?? '';
    target.dataset.dailyCoverage = next.dataset.dailyCoverage ?? '';
}
/** Previously validated links remain readable; an expired source cursor is never renewed. */
function retainedNewsSourcesNode(item, page, language, presentSource = presentEditorialSource) {
    if (!item.story || Date.parse(page.expiresAt) > Date.now())
        return null;
    const details = document.createElement('details'), summary = document.createElement('summary'), list = document.createElement('ol');
    details.className = 'news-story-sources';
    details.dataset.storyKey = item.story.key;
    details.dataset.sourceTotal = String(item.story.sourceTotal);
    summary.textContent = tr('navSources') + ' · ' + new Intl.NumberFormat(language).format(item.story.sourceTotal);
    const primary = item.kind === 'global' ? { kind: 'global', card: item.card } : { kind: 'local', card: item.card };
    const originals = [primary, ...item.story.related];
    const publishers = make('span', 'news-story-publishers', [...new Set(originals.map(source => source.card.publisher))].slice(0, 3).join(' · '));
    publishers.dir = 'auto';
    publishers.setAttribute('translate', 'no');
    summary.append(publishers);
    list.className = 'news-story-sources-list';
    for (const source of originals) {
        const url = safeLink(source.card.sourceUrl);
        if (!url)
            continue;
        const row = document.createElement('li'), meta = make('p', 'news-story-source-meta', source.card.publisher), link = document.createElement('a'), date = document.createElement('time');
        const citation = pressReviewCitation(url);
        if (citation) {
            const credit = make('a', 'publisher-citation', citation.label);
            credit.href = citation.homeUrl;
            credit.target = '_blank';
            credit.rel = 'noopener noreferrer';
            meta.replaceChildren(credit);
        }
        date.dateTime = source.kind === 'global' ? source.card.date : source.card.news.publishedAt;
        date.title = date.dateTime;
        date.textContent = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: page.day?.timeZone ?? 'UTC' }).format(new Date(date.dateTime));
        meta.append(document.createTextNode(' · '), date);
        link.className = 'news-story-source-link';
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = source.card.title;
        link.dir = 'auto';
        link.lang = newsOriginalLanguage(source) ?? '';
        link.setAttribute('translate', 'no');
        if (link.childElementCount === 0 && link.textContent === source.card.title)
            link.dataset.editorialOriginalField = 'title';
        row.append(meta, link);
        if (citation) {
            const original = make('a', 'text-button', tr('openSource'));
            original.href = url;
            original.target = '_blank';
            original.rel = 'noopener noreferrer';
            row.append(original);
        }
        presentSource(row, source, page);
        list.append(row);
    }
    const note = make('p', 'news-story-sources-status', tr('homeRetainedLinksExpired'));
    details.append(summary, list, note);
    return details;
}
function renderDiscovery() {
    discardExpiredDegradedRead();
    const newsSelection = newsFilter === 'all' && !completeNewsEdition && newsPeriod === 'today' ? 'nf' : 'browse', categoryBrowsing = newsFilter !== 'all';
    clearTimeout(discoveryExpiry);
    stopNewsObserver();
    stopKnowledgeObserver();
    worldExplorer?.update();
    const interactionKey = JSON.stringify([getLocale(), newsSourceScope, newsSelection, newsFilter, newsPeriod, contextualCity?.id ?? null, contextualNeighborhood ?? null, contextualLocation === 'selected' || contextualLocation === 'saved', contextualCity?.countryCode ?? contextualCountry, document.body.dataset.entryView, document.body.dataset.worldExplore ?? null]);
    editorialTranslations.setLocale(getLocale());
    if (restartNewsEdition)
        editorialTranslations.reset();
    if (interactionKey !== newsInteractionKey || restartNewsEdition) {
        newsInteractionKey = interactionKey;
        newsInteractionRevision++;
        newsContinuation.cancelRecovery();
    }
    renderReturnBrief();
    const section = required('#discovery'), target = required('#discovery-cards'), host = document.createElement('div'), note = required('#discovery-status'), button = required('#discovery-refresh');
    const support = required('#home-local-cards'), supportHost = document.createElement('div'), extras = required('#home-local-extras'), extrasHost = document.createElement('div'), controls = required('#home-more-controls'), toolbar = required('#home-news-toolbar'), filterTrigger = required('#home-news-options-toggle');
    button.disabled = loading;
    const recovery = newsContinuation.view().recovery;
    if (recovery)
        target.dataset.newsRecovery = JSON.stringify(recovery);
    else
        delete target.dataset.newsRecovery;
    target.setAttribute('aria-busy', String(loading || newsContinuation.view().loading));
    const homeVisible = document.body.dataset.entryView === 'start';
    const editionContextReady = connectionHintSettled || (contextualCity !== null && hasReadingLanguageContext());
    const showInitialLoading = () => {
        displayedNewsReadingId = null;
        focusAfterNewsroomPresentation = null;
        const phase = homeVisible ? 'initial' : 'hidden';
        section.dataset.loading = phase;
        renderDiscoveryLoading(discoveryLoadingElements, phase, tr);
        if (homeVisible)
            target.setAttribute('aria-busy', 'true');
        newsMasonry?.disconnect();
        newsMasonry = null;
        target.replaceChildren();
        support.replaceChildren();
        extras.replaceChildren();
        controls.replaceChildren();
        toolbar.hidden = true;
        filterTrigger.hidden = true;
        pruneInsights();
        editorialTranslations.afterRender();
    };
    if (!homeVisible || !editionContextReady) {
        editorialTranslations.setContext(JSON.stringify(['inactive', interactionKey]));
        newsroomEdition.reset();
        showInitialLoading();
        return;
    }
    // Keep the current event in view when its language changes its height. Native
    // same-language scrolling keeps the browser's own anchor behavior.
    const anchors = window.scrollY > 1 && (target.dataset.newsMasonry === 'true' || target.dataset.newsLanguage !== getLocale()) ? [...target.querySelectorAll('article')].flatMap(node => { const rect = node.getBoundingClientRect(); return rect.top < innerHeight && rect.bottom > 0 ? [{ node, top: rect.top }] : []; }) : [];
    const now = Date.now();
    // Use the existing refresh path before a five-minute local receipt
    // expires. Retain the same visibility, in-flight and retry guards.
    const dueLocalReport = contextualLocal?.cards.some(card => card.news && Date.parse(card.news.validUntil) <= now + 2 * PUBLIC_REFRESH_MS);
    const localNeedsCheck = contextualLocalState === 'unavailable' || contextualLocal !== null && (dueLocalReport || now - Date.parse(contextualLocal.checkedAt) >= 300_000);
    if (contextualCity && contextualLocalState !== 'loading' && localNeedsCheck && document.visibilityState === 'visible' && now - lastLocalLanguageRefresh >= 120_000) {
        lastLocalLanguageRefresh = now;
        contextualLocalState = 'loading';
        required('#refresh-local').click();
    }
    const city = contextualCity && (contextualLocation === 'selected' || contextualLocation === 'saved') ? { id: contextualCity.id, name: contextualCity.name, countryCode: contextualCity.countryCode, confirmed: true } : undefined;
    const interests = visitInterests ?? savedInterests;
    const context = { countryCode: contextualCity?.countryCode ?? contextualCountry, preferredTopics: interests, ...(city ? { city } : {}) };
    const language = getLocale(), globalContext = { countryCode: null, preferredTopics: [] };
    homeDayWindow = newsPeriod === 'today' ? currentNewsDayWindow(now, contextualCity?.timezone ?? 'UTC', homeDayWindow) : null;
    const local = selectHomeLanguage(contextualLocal, contextualCity, now, language, homeDayWindow, newsSourceScope);
    const awaitingLocal = contextualLocationPending || contextualCity !== null && contextualLocalState === 'loading';
    const candidate = snapshot ? selectContextualToday((newsSourceScope === 'all' ? consistentCards(snapshot.cards) : selectNewsLanguage(snapshot.cards, language)).filter(card => homeDayWindow === null || newsPublishedInDay(card.date, homeDayWindow)), globalContext, now) : { first: [], more: [] };
    const contextKey = JSON.stringify([language, newsSourceScope, context.countryCode, city?.id ?? null, contextualNeighborhood ?? null, contextualLocation === 'selected' || contextualLocation === 'saved', newsPeriod, homeDayWindow?.date ?? null, [...interests].sort()]);
    const live = liveEdition.present(candidate, contextKey, now, applyPublicUpdate, newsReading.hasVisibleLocal(now));
    const today = live.selection, reading = newsReading.present(today, local.cards, contextKey, language, now, applyPublicUpdate);
    void newsContinuation.start({ language, sourceScope: newsSourceScope, selection: newsSelection, cityId: contextualCity?.id ?? null, cityConfirmed: contextualCity !== null && (contextualLocation === 'selected' || contextualLocation === 'saved'), countryCode: context.countryCode, filter: newsFilter, period: newsPeriod, geographicHome: true, ...(contextualNeighborhood ? { neighborhood: contextualNeighborhood } : {}), ...(newsSelection === 'browse' ? { pageLease: true, positionLease: true } : {}), ...(contextualCity ? { city: contextualCity } : {}) }, restartNewsEdition);
    restartNewsEdition = false;
    applyPublicUpdate = false;
    const server = newsContinuation.view(), visible = continuationItems(server.items, now, { language, countryCode: context.countryCode, filter: newsFilter });
    // The continuation owns edition identity. A presentation-only locale change
    // cannot discard complete reading replies already checked for this edition.
    editorialTranslations.setContext(JSON.stringify(['reading', server.readingId, document.body.dataset.entryView, document.body.dataset.worldExplore ?? null]));
    const checkedItems = new Set(server.items);
    for (const item of server.items) {
        const current = newsContinuation.currentSourcesFor(item.key);
        if (current)
            checkedItems.add(current.item);
    }
    const newsroomState = newsroomEdition.sync(server.page, [...checkedItems], language);
    // The already validated local and public snapshots may have observed
    // a displayed original again. They cannot select or replace a story.
    if (newsroomState === 'ready' && checkedItems.size) {
        const localChecks = new Map(contextualLocal?.cards.filter(card => card.news).map(card => [card.id, card]));
        const globalChecks = new Map(snapshot?.cards.map(card => [card.id, card]));
        for (const item of checkedItems) {
            if (item.story || !newsroomEdition.reading(item, language, now))
                continue;
            if (item.kind === 'local') {
                const card = localChecks.get(item.card.id);
                if (contextualCity && card)
                    newsroomEdition.renewLocalEvidence(item, card, contextualCity, now);
            }
            else {
                const card = globalChecks.get(item.card.id);
                if (card)
                    newsroomEdition.renewGlobalEvidence(item, card, now);
            }
        }
    }
    target.dataset.newsroomReadings = newsroomState;
    const deferAutomatic = newsroomState === 'pending';
    if (deferAutomatic) {
        if (displayedNewsReadingId !== server.readingId)
            showInitialLoading();
        else {
            // The selected-language catalog replaces text on this reading. Keep its
            // originals and existing language labels visible while that text is checked.
            target.setAttribute('aria-busy', 'true');
            const next = controls.querySelector('#home-more-button');
            if (next)
                next.disabled = true;
        }
        return;
    }
    const restoreAppendBoundary = displayedNewsReadingId === server.readingId && target.dataset.newsLanguage === language && !server.loading && server.error === null
        ? captureNewsAppendBoundary(target, controls, visible.map(item => item.key)) : null;
    const sourcePresentation = deferAutomatic ? presentEditorialSourceOnRequest : presentEditorialSource;
    const displayedBriefs = new Map();
    if (displayedNewsReadingId === server.readingId) {
        for (const card of target.querySelectorAll(':scope > article[data-news-stream-key][data-event-brief-revision]')) {
            displayedBriefs.set(card.dataset.newsStreamKey, card.dataset.eventBriefRevision);
        }
    }
    const pageItemByKey = new Map(server.items.map(item => [item.key, item]));
    const planCounts = server.page?.counts ?? Object.fromEntries(['other', ...NEWS_CATEGORIES.map(category => category.id)].map(id => [id, 0]));
    const stream = { total: Math.max(0, (server.page?.total ?? 0) - server.unavailableCount), counts: Object.fromEntries(Object.entries(planCounts).map(([category, count]) => [category, Math.max(0, count - (server.unavailableCounts[category] ?? 0))])) };
    const newsUpdates = live.changes.total + reading.pending;
    const topCount = Math.max(0, (server.page?.filteredTotal ?? 0) - server.unavailableCount), remainingCount = Math.max(0, (server.page?.filteredTotal ?? 0) - server.activeResolvedCount), readingTotal = server.retainedCount > 0 ? visible.length : topCount, localNewsCount = server.items.filter(item => item.kind === 'local').length;
    const availableArticleTotal = Math.max(0, (server.page?.articleTotal ?? 0) - server.unavailableSourceCount);
    target.dataset.newsLanguage = language;
    target.dataset.sourceScope = newsSourceScope;
    target.dataset.newsSelection = newsSelection;
    button.textContent = newsUpdates ? tr('homeShowUpdates') + ' · ' + new Intl.NumberFormat(language).format(newsUpdates) : tr('refresh');
    button.setAttribute('aria-label', button.textContent);
    button.title = button.textContent;
    if (newsUpdates)
        button.dataset.updateCount = new Intl.NumberFormat(language).format(Math.min(newsUpdates, 99)) + (newsUpdates > 99 ? '+' : '');
    else
        delete button.dataset.updateCount;
    const globalEditionState = publicEditionState(today, { snapshotState: snapshot?.state ?? null, loading: loading || !initialCheckStarted, failed: lastLoadFailed });
    const editionState = visible.length > 0 ? 'ready' : server.page ? (topCount > 0 ? 'ready' : 'empty') : server.loading ? 'pending' : server.error ? 'unavailable' : globalEditionState;
    const loadingPhase = discoveryLoading.phase({ pending: editionState === 'pending', unavailable: editionState === 'unavailable', firstCount: visible.length, moreCount: remainingCount });
    section.dataset.loading = loadingPhase;
    renderDiscoveryLoading(discoveryLoadingElements, loadingPhase, tr);
    note.classList.add('sr-only');
    toolbar.hidden = false;
    filterTrigger.hidden = false;
    discoveryLoadingElements.hint.textContent = tr('editionLanguage', { language: languageLabel(language) });
    discoveryLoadingElements.personalise.textContent = tr('navPersonalise');
    discoveryLoadingElements.retry.textContent = tr('refresh');
    const suppressLocalPending = (loadingPhase === 'initial' || loadingPhase === 'slow') && !local.supporting.length;
    required('#today-heading').textContent = tr(newsPeriod === 'today' ? 'homeTodayNews' : 'homeRecentNews');
    const editionCountry = server.page?.countryCode ? countryLabel(server.page.countryCode) : null, coverage = server.page?.coverage;
    const countryProfile = newsSourceScope === 'edition' && contextualCity && contextualCity.countryCode !== 'ZZ' ? countryEditionProfile({ code: contextualCity.countryCode, name: contextualCity.country }, language, server.page?.countryCode === contextualCity.countryCode && server.page.language === language && !server.page.geographicPackages ? coverage : undefined) : null;
    section.dataset.countryEditionState = countryProfile?.state ?? 'unknown';
    const nationalLabel = tr('homeNationalSources');
    const internationalLabel = tr('homeInternationalSources');
    const originalSourcesLabel = tr('homeOriginalSources');
    required('#home-location').textContent = server.page && coverage
        ? [contextualNeighborhood, contextualNeighborhood && contextualCity ? cityLabel(contextualCity) : null, editionCountry, ...(contextualCity === null && contextualCountry ? [tr('homeApproximate')] : []), ...(newsSourceScope === 'all' || server.page.geographicPackages ? [] : [coverage.national > 0 ? nationalLabel : internationalLabel])].filter(Boolean).join(' · ')
        : contextualCity ? `${cityLabel(contextualCity)} · ${countryLabel(contextualCity.countryCode, contextualCity.country)}${contextualLocation === 'estimated' ? ' · ' + tr('homeApproximate') : ''}`
            : contextualCountry ? countryLabel(contextualCountry) + ' · ' + tr('homeApproximate')
                : contextualLocationPending ? tr('lookupLoading') : tr('chooseCity');
    const discoveryDelay = nextDailyEditionDelay(today, now), returnDelay = checkpoint ? nextReturnDelay(snapshot, selectReturnBrief(checkpoint, null, now, false).topics, now) : null;
    const localBoundaries = [local.expiresAt, reading.expiresAt, homeDayWindow ? Date.parse(homeDayWindow.end) : null, server.page ? Date.parse(server.page.expiresAt) : null, server.page ? Date.parse(newsEditionExpiry(server.page)) : null].filter((time) => time !== null && time > now);
    const localDelay = localBoundaries.length ? Math.max(25, Math.min(...localBoundaries) - now + 25) : null;
    const knowledgeBoundary = nextKnowledgeBoundary(KNOWLEDGE_CARDS, now, server.page?.day?.timeZone ?? contextualCity?.timezone ?? 'UTC');
    const knowledgeDelay = knowledgeBoundary === null ? null : Math.max(25, knowledgeBoundary - now + 25);
    const delays = [discoveryDelay, returnDelay, localDelay, knowledgeDelay, following.nextDelay(now)].filter((n) => n !== null);
    if (delays.length && document.visibilityState === 'visible')
        discoveryExpiry = setTimeout(renderDiscovery, Math.min(...delays));
    host.replaceChildren();
    const filtersOpen = required('#home-news-options').open;
    required('#home-news-language-caption').textContent = tr('homeNewsSourceLanguage');
    const selectedSourcesLabel = tr('sourceLanguage', { language: languageLabel(language) });
    const sourceScopePicker = required('#home-news-source-scope');
    const allSourceOption = sourceScopePicker.querySelector('option[value="all"]'), editionSourceOption = sourceScopePicker.querySelector('option[value="edition"]');
    if (allSourceOption)
        allSourceOption.textContent = tr('homeAllSourceLanguages');
    if (editionSourceOption)
        editionSourceOption.textContent = languageLabel(language);
    if (!filtersOpen)
        sourceScopePicker.value = newsSourceScope;
    sourceScopePicker.dataset.sourceScope = newsSourceScope;
    const filterActions = newsFilterActionLabels(language);
    required('#home-news-apply').textContent = filterActions.apply;
    required('#home-news-reset').textContent = filterActions.reset;
    const periodPicker = required('#home-news-period');
    required('#home-news-period-label').textContent = tr('homePeriod');
    const todayOption = periodPicker.querySelector('option[value="today"]'), recentOption = periodPicker.querySelector('option[value="recent"]');
    if (todayOption)
        todayOption.textContent = tr('navToday');
    if (recentOption)
        recentOption.textContent = tr('last24Hours');
    if (!filtersOpen)
        periodPicker.value = newsPeriod;
    required('#home-news-options-label').textContent = tr('homeFilters');
    required('#home-news-options-period').textContent = (newsPeriod === 'today' ? todayOption : recentOption)?.textContent ?? '';
    const day = homeDayWindow ?? server.page?.day, dayNote = required('#home-news-day');
    dayNote.textContent = day
        ? new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric', timeZone: day.timeZone }).format(new Date(day.start)) + ' · ' + day.timeZone
        : newsPeriod === 'recent' ? (tr('homeRecentReports')) : '';
    const filterLabel = required('#home-news-category-label');
    filterLabel.textContent = tr('category');
    const picker = required('#home-news-category');
    const countsKey = JSON.stringify([language, newsSourceScope, newsSelection, categoryBrowsing, server.page !== null, stream.total, stream.counts]);
    if (!filtersOpen && picker.dataset.countsKey !== countsKey) {
        const options = [];
        const addOption = (value, label, count) => { const option = make('option', '', !categoryBrowsing || !server.page ? label : label + ' · ' + new Intl.NumberFormat(language).format(count)); option.value = value; options.push(option); };
        addOption('all', tr('allCategories'), stream.total);
        const complete = make('option', '', completeNewsEditionLabel(language));
        complete.value = 'complete';
        options.push(complete);
        for (const category of NEWS_CATEGORIES)
            addOption(category.id, newsCategoryLabel(category.id, language), stream.counts[category.id] ?? 0);
        addOption('other', tr('otherTopics'), stream.counts.other ?? 0);
        picker.replaceChildren(...options);
        picker.dataset.countsKey = countsKey;
    }
    if (!filtersOpen)
        picker.value = completeNewsEdition ? 'complete' : newsFilter;
    required('#home-news-selection').textContent = [completeNewsEdition ? completeNewsEditionLabel(language) : newsFilter === 'all' ? tr('allCategories') : newsFilter === 'other' ? tr('otherTopics') : newsCategoryLabel(newsFilter, language), newsPeriod === 'today' ? tr('navToday') : tr('last24Hours'), newsSourceScope === 'all' ? originalSourcesLabel : selectedSourcesLabel].join(' · ');
    const progress = required('#home-news-progress');
    const progressCopy = !server.page && visible.length === 0 ? '' : server.retainedCount > 0
        ? tr('homeRetainedProgress', { visible: visible.length, received: server.activeReceivedCount, total: topCount })
        : tr('homeShownProgress', { visible: visible.length, total: topCount });
    if (progress.textContent !== progressCopy)
        progress.textContent = progressCopy;
    const filterProgress = required('#home-news-filter-progress');
    if (filterProgress.textContent !== progressCopy)
        filterProgress.textContent = progressCopy;
    progress.hidden = filterProgress.hidden = progressCopy === '';
    progress.title = server.page ? tr(newsSourceScope === 'all' ? 'homeArticleCountAll' : 'homeArticleCountEdition', { stories: stream.total, articles: availableArticleTotal }) : '';
    host.dataset.editionState = editionState;
    host.dataset.dailyCoverage = 'connected-sources';
    // Named categories keep their independent discovery area. On the general
    // feed the editorial cards have reserved positions between news stories.
    const independentContext = { cityId: contextualCity?.id ?? null, countryCode: contextualCity?.countryCode ?? contextualCountry, timeZone: contextualCity?.timezone ?? 'UTC' };
    const readingCatalog = knowledgeCatalogForReading(KNOWLEDGE_CARDS, language);
    const independentDay = homeDayWindow ?? currentNewsDayWindow(now, independentContext.timeZone, null);
    const independentKey = JSON.stringify([language, independentContext, newsSelection, newsFilter, newsPeriod, independentDay?.date ?? null]);
    if (independentKey !== independentKnowledgeContext) {
        independentKnowledgeContext = independentKey;
        independentKnowledgeSelection = [];
    }
    const independentCatalog = !categoryBrowsing ? [] : readingCatalog.filter(card => (newsFilter === 'all' || card.category === newsFilter) &&
        (card.publishAt === undefined || !newsPublishedInDay(card.publishAt, independentDay)));
    independentKnowledgeSelection = !categoryBrowsing ? [] : selectIndependentKnowledge(independentCatalog, independentContext, now, 'discovery:' + String(independentDay?.date ?? ''), inlineKnowledgeSeen, independentKnowledgeSelection);
    const independentIds = new Set(independentKnowledgeSelection.map(item => item.card.id));
    const inlinePage = server.page;
    const knowledgeLocation = { cityId: inlinePage?.cityId ?? null, countryCode: inlinePage?.countryCode ?? null, timeZone: inlinePage?.day?.timeZone ?? contextualCity?.timezone ?? 'UTC' };
    // Named categories retain their dated edition. General-interest interludes
    // retain their own review/calendar rules and do not enter news totals.
    const knowledgeDay = inlinePage?.period === 'today' ? inlinePage.day : null;
    const inlineCatalog = !categoryBrowsing ? [] : (inlinePage?.period === 'today'
        ? (knowledgeDay === null ? [] : readingCatalog.filter(card => card.publishAt !== undefined && newsPublishedInDay(card.publishAt, knowledgeDay)))
        : readingCatalog).filter(card => !independentIds.has(card.id) && (inlinePage?.filter === 'all' || card.category === inlinePage?.filter));
    const inlineContext = inlinePage ? JSON.stringify([server.readingId, language, inlinePage.language, inlinePage.sourceScope ?? 'edition', inlinePage.selection ?? 'browse', inlinePage.cityId, inlinePage.countryCode, inlinePage.filter, inlinePage.period, inlinePage.day?.date ?? null, inlinePage.day?.timeZone ?? null]) : '';
    if (!categoryBrowsing) {
        inlineKnowledgeContext = inlineContext;
        inlineKnowledgeSelection = inlinePage ? orderGeneralKnowledge(selectInlineKnowledge(readingCatalog, knowledgeLocation, now, 'general-home')) : [];
    }
    else if (inlineContext !== inlineKnowledgeContext) {
        inlineKnowledgeContext = inlineContext;
        inlineKnowledgeSelection = inlinePage ? selectInlineKnowledge(inlineCatalog.filter(card => !inlineKnowledgeSeen.has(card.id)), knowledgeLocation, now, inlinePage.epoch + ':' + inlinePage.revision) : [];
    }
    else if (inlinePage) {
        inlineKnowledgeSelection = appendEligibleKnowledge(inlineKnowledgeSelection, inlineCatalog, knowledgeLocation, now, inlinePage.epoch + ':' + inlinePage.revision, inlineKnowledgeSeen);
    }
    if (server.retainedCount > 0)
        host.append(make('p', 'discovery-section-label privacy-note', tr('homeRetainedReading', { count: server.retainedCount })));
    let newsIndex = 0, visibleTailCategory = null;
    const readingEntries = categoryBrowsing
        ? inlineReadingOrder.present(inlineContext, visible, server.rounds, inlineKnowledgeSelection, server.newsExhausted, independentIds)
        : generalReadingOrder.present(inlineContext, visible, inlineKnowledgeSelection, inlineKnowledgeSeen);
    for (const entry of readingEntries) {
        if (entry.kind === 'knowledge') {
            if (categoryBrowsing && !isInlineKnowledgeCurrent(entry.item, knowledgeLocation, now))
                continue;
            const node = knowledgeCardNode(entry.item.card, entry.item.scope);
            if (categoryBrowsing)
                visibleTailCategory = entry.item.card.category;
            else
                node.dataset.editionPart = 'knowledge';
            host.append(node);
            continue;
        }
        const item = entry.item, index = newsIndex++, originalItem = pageItemByKey.get(item.key), originalPage = newsContinuation.editionFor(item.key);
        const currentSources = newsContinuation.currentSourcesFor(item.key);
        const reviewed = reviewedBriefForCurrentSources(originalItem, originalPage, currentSources, language, now, newsroomEdition.reading, displayedBriefs.get(item.key));
        const reviewedSources = reviewed && originalItem?.story && currentSources
            ? newsStorySourcesNode(currentSources.item, currentSources.edition, language, contextualCity ?? undefined, presentEditorialSourceOnRequest, currentSources.edition.positionLease === true ? newsContinuation.planReferenceFor(currentSources.item) : undefined)
                ?? retainedNewsSourcesNode(currentSources.item, currentSources.edition, language, presentEditorialSourceOnRequest) : null;
        const brief = originalItem?.story && !reviewedSources ? null : reviewed;
        if (server.retainedCount > 0 && index === server.retainedCount)
            host.append(make('p', 'discovery-section-label', tr('homeUnseenUpdatedStories')));
        const source = item.kind === 'global' ? { kind: 'global', card: item.view.card } : { kind: 'local', card: item.card };
        const native = confirmedReadingFields(originalItem, source, language);
        const candidate = originalItem?.publisherReading;
        const publisherReading = !brief && candidate?.locale === language && candidate.originalId === source.card.id && candidate.originalRevision === newsReadingRevision(source) ? candidate : null;
        const prepared = !brief && !publisherReading && (!currentSources || currentSources.item === originalItem) ? originalItem?.preparedTranslation : undefined;
        let node;
        if (item.kind === 'global') {
            node = cardNode(item.view, index, readingTotal, undefined, false, 'related', originalPage?.day?.timeZone ?? contextualCity?.timezone ?? 'UTC', newsSourceScope === 'all', newsSourceEvidenceEpoch(source, originalPage), brief === null && !publisherReading, deferAutomatic, native, prepared);
            node.dataset.liveSignature = JSON.stringify([language, newsSourceScope, native, editionCardSignature(item.view.card), editionStorySignature(item.view)]);
        }
        else {
            if (!contextualCity)
                continue;
            node = localCardNode(item.card, contextualCity, now, { sourceReadingPrepared: Boolean(brief), nativeReading: native });
            node.dataset.homeLocalId = item.card.id;
            node.dataset.cityId = contextualCity.id;
            node.dataset.liveSignature = JSON.stringify([language, newsSourceScope, native, item.card]);
            if (!brief)
                editorialTranslations.register(node, { kind: 'local', card: item.card }, newsSourceEvidenceEpoch(source, originalPage), deferAutomatic ? 'on-request' : 'automatic', prepared);
            const originalLanguage = newsOriginalLanguage({ kind: 'local', card: item.card });
            const title = node.querySelector('h3');
            if (title && !node.dataset.readingFields) {
                title.lang = originalLanguage ?? '';
                title.dir = 'auto';
                title.setAttribute('translate', 'no');
            }
            if (newsSourceScope === 'all' && !brief) {
                const sourceLanguageNote = make('p', 'card-date', originalLanguage ? languageLabel(originalLanguage) : tr('homeUnknownSourceLanguage'));
                sourceLanguageNote.dataset.originalLanguage = originalLanguage ?? 'unknown';
                title?.after(sourceLanguageNote);
            }
            const link = node.querySelector('.card-content > .source-link');
            if (link)
                link.textContent = tr('openSource');
            const details = node.querySelector('.evidence > summary');
            if (details)
                details.textContent = tr('sourceDetails');
        }
        if (originalItem?.story && originalPage) {
            node.dataset.storyKey = originalItem.story.key;
            node.dataset.liveSignature = JSON.stringify([node.dataset.liveSignature, originalItem.story, originalPage.epoch, originalPage.revision, originalPage.startedAt, brief?.revision ?? null]);
            const sources = reviewedSources ?? newsStorySourcesNode(originalItem, originalPage, language, contextualCity ?? undefined, sourcePresentation, originalPage.positionLease === true ? newsContinuation.planReferenceFor(originalItem) : undefined) ?? retainedNewsSourcesNode(originalItem, originalPage, language);
            if (sources) {
                if (reviewedSources && currentSources)
                    sources.dataset.reviewedSourcesReceipt = JSON.stringify([currentSources.edition.epoch, currentSources.edition.revision, currentSources.edition.startedAt, currentSources.edition.expiresAt, Date.parse(currentSources.edition.expiresAt) <= now]);
                node.querySelector('.related')?.remove();
                const evidence = node.querySelector('.evidence');
                if (evidence)
                    evidence.before(sources);
                else
                    node.append(sources);
            }
        }
        if (brief) {
            presentReviewedEventBrief(node, brief, language);
            if (!originalItem?.story)
                node.dataset.liveSignature = JSON.stringify([node.dataset.liveSignature, brief.revision]);
        }
        if (publisherReading) {
            presentPublisherReading(node, publisherReading);
            node.dataset.liveSignature = JSON.stringify([node.dataset.liveSignature, publisherReading]);
        }
        const updates = newsReadingUpdatesNode(newsContinuation.updatesFor(item.key), language, contextualCity ?? undefined, currentSources, brief ? presentEditorialSourceOnRequest : sourcePresentation);
        if (updates) {
            const evidence = node.querySelector(':scope > .evidence');
            if (evidence)
                evidence.before(updates);
            else
                node.append(updates);
        }
        node.dataset.editionPart = 'stream';
        node.dataset.newsStreamKey = item.key;
        node.dataset.newsCategory = item.category ?? 'other';
        visibleTailCategory = item.category ?? 'other';
        const label = node.querySelector('.card-topic');
        if (label)
            label.textContent = item.category ? newsCategoryLabel(item.category, language) : tr('otherTopics');
        host.append(node);
    }
    newsContinuation.setVisibleTailCategory(visibleTailCategory);
    if (!visible.length && loadingPhase === 'hidden') {
        let copy;
        if (editionState === 'unavailable')
            copy = tr('storiesUnavailable');
        else if (countryProfile?.state === 'unconnected')
            copy = tr('homeNationalNotConnectedHint', { country: countryLabel(countryProfile.countryCode, countryProfile.countryName), language: languageLabel(language) });
        else if (newsPeriod === 'today')
            copy = [tr(newsSourceScope === 'all' ? 'homeEmptyTodayAll' : 'homeEmptyTodayEdition'), tr('partialCoverage')].join(' ');
        else
            copy = tr(newsSourceScope === 'all' ? 'homeEmptyRecentAll' : 'homeEmptyRecentEdition');
        const message = make('p', 'discovery-section-label privacy-note', copy);
        message.id = 'home-edition-' + editionState;
        host.append(message);
    }
    const streamEnd = document.createElement('div');
    // The first-page loading panel owns recovery until there is an edition to continue.
    if (server.page || visible.length > 0) {
        if (server.limitReached) {
            streamEnd.append(make('p', 'privacy-note', tr('homeReadingLimit')));
            const reset = make('button', 'secondary', tr('homeNewReading'));
            reset.type = 'button';
            reset.dataset.newsReset = 'true';
            streamEnd.append(reset);
        }
        else if (server.error === 'expired') {
            streamEnd.append(make('p', 'privacy-note', tr('homeExpiredContinuation')));
            const planExpired = server.page?.positionLease === true && Date.parse(newsEditionExpiry(server.page)) <= now;
            const update = make('button', 'secondary', tr(planExpired ? 'homeCheckNewStories' : 'homeContinueUnseen'));
            update.type = 'button';
            if (planExpired)
                update.dataset.newsRestart = 'true';
            else {
                update.id = 'home-more-button';
                update.dataset.publicMore = 'true';
            }
            streamEnd.append(update);
        }
        else if (server.loading || server.error || server.canContinue) {
            const label = server.loading ? tr('homeFindingUnseen') : server.error ? tr('homeRetryLoading') : server.manualContinuation || server.retainedCount > 0 || server.queuedCount > 0 ? tr('homeFindUnseen') : tr('showMore', { count: Math.min(NEWS_PAGE_SIZE, remainingCount), remaining: remainingCount });
            if ((server.manualContinuation || server.queuedCount > 0) && !server.page?.nextCursor)
                streamEnd.append(make('p', 'privacy-note', tr('homeManualContinuation')));
            if (server.error)
                streamEnd.append(make('p', 'privacy-note', tr('homeContinuationError')));
            const next = make('button', 'secondary', label);
            next.type = 'button';
            next.disabled = server.loading;
            next.id = 'home-more-button';
            next.dataset.publicMore = 'true';
            streamEnd.append(next);
        }
        else if (visible.length) {
            streamEnd.append(make('p', 'privacy-note', tr('homeReadingExhausted')));
            const update = make('button', 'secondary', tr('homeCheckNewStories'));
            update.type = 'button';
            update.dataset.newsRestart = 'true';
            streamEnd.append(update);
        }
    }
    controls.replaceChildren(...streamEnd.childNodes);
    // A checked publisher headline can be read while the first public page is unavailable.
    // It does not own an edition cursor, total, or national/international coverage.
    const recoveryNews = !server.page && server.error === 'unavailable' && visible.length === 0 && server.retainedCount === 0
        ? selectLocalRecoveryNews(local, language, newsFilter, now, homeDayWindow) : [];
    if (contextualCity && recoveryNews.length) {
        const heading = make('div', 'discovery-section-label');
        heading.id = 'home-local-news-recovery';
        heading.append(make('h2', '', tr(newsPeriod === 'today' ? 'homeTodayNews' : 'homeRecentNews') + ' · ' + cityLabel(contextualCity)));
        supportHost.append(heading);
        for (const original of recoveryNews) {
            const node = localCardNode(original.card, contextualCity, now, { originalHeadlineOnly: true, nativeReading: null });
            node.dataset.homeLocalId = original.card.id;
            node.dataset.cityId = contextualCity.id;
            node.dataset.localNewsRecovery = 'true';
            node.dataset.liveSignature = JSON.stringify([language, original.card]);
            const title = node.querySelector('h3');
            if (title && !node.dataset.readingFields) {
                title.lang = original.language;
                title.dir = 'auto';
                title.setAttribute('translate', 'no');
            }
            node.dataset.newsCategory = original.category ?? 'other';
            supportHost.append(node);
        }
    }
    // Operational city information remains separate from the news stream.
    if (!suppressLocalPending && contextualCity && (local.supporting.length > 0 || localNewsCount > 0)) {
        const label = make('div', 'discovery-section-label');
        label.id = 'home-local-heading';
        label.append(make('h2', '', contextualCity ? tr('todayLocalTitle', { city: cityLabel(contextualCity) }) : tr('navMyCity')));
        supportHost.append(label);
    }
    const unavailableContext = JSON.stringify([server.readingId, server.page?.epoch, server.page?.startedAt, language]);
    if (unavailableContext !== unavailableReadingContext) {
        unavailableReadingContext = unavailableContext;
        unavailableVisibleCount = 20;
    }
    if (server.page && server.unavailableCount) {
        const labels = newsUnavailableMessages(language), heading = make('div', 'discovery-section-label');
        heading.id = 'home-unavailable-reports';
        heading.append(make('h2', '', labels[0] + ' · ' + new Intl.NumberFormat(language).format(server.unavailableCount)), make('p', 'privacy-note', labels[1]));
        extrasHost.append(heading);
        for (const entry of server.unavailableEntries.slice(0, unavailableVisibleCount))
            if (entry.outcome === 'unavailable')
                extrasHost.append(newsUnavailableSourceNode(document, server.page, entry, language, contextualCity ?? undefined));
        const remaining = server.unavailableCount - unavailableVisibleCount;
        if (remaining > 0) {
            const more = make('button', 'secondary', tr('showMore', { count: Math.min(20, remaining), remaining }));
            more.type = 'button';
            more.id = 'home-unavailable-more';
            more.addEventListener('click', () => { unavailableVisibleCount += 20; renderDiscovery(); });
            extrasHost.append(more);
        }
    }
    if (contextualCity) {
        const localCity = contextualCity;
        // Every checked operational record stays in the continuous local grid.
        // Only each card's evidence is collapsible; no card is hidden behind “more”.
        local.supporting.forEach(item => {
            const node = localCardNode(item, localCity, now, { compact: true });
            node.dataset.homeLocalId = item.id;
            node.dataset.cityId = localCity.id;
            node.dataset.liveSignature = JSON.stringify([language, item]);
            supportHost.append(node);
        });
    }
    if (independentKnowledgeSelection.length) {
        extrasHost.append(independentKnowledgeHeading());
        for (const entry of independentKnowledgeSelection) {
            const node = knowledgeCardNode(entry.card, entry.scope);
            node.dataset.editionPart = 'knowledge';
            extrasHost.append(node);
        }
    }
    if (contextualCity && !suppressLocalPending)
        extrasHost.append(commercialCardNode({ city: contextualCity.name, country: countryLabel(contextualCity.countryCode, contextualCity.country) }, language, cityLabel(contextualCity)));
    if (!suppressLocalPending && !local.supporting.length && !localNewsCount && !recoveryNews.length && (contextualCity || contextualLocationPending)) {
        const state = make('div', 'discovery-section-label');
        state.id = 'home-local-state';
        state.setAttribute('role', 'status');
        const expired = contextualLocalState === 'loaded' && contextualLocal !== null && now - Date.parse(contextualLocal.checkedAt) >= 300_000;
        let status;
        if (awaitingLocal)
            status = tr('homeLocalChecking');
        else if (expired)
            status = tr('homeLocalCheckExpired') + ' ' + tr('refreshHint');
        else if (contextualLocalState === 'unavailable')
            status = tr('homeLocalCheckUnavailable') + ' ' + tr('refreshHint');
        else
            status = tr(newsSourceScope === 'all' ? 'homeLocalEmptyAll' : 'homeLocalEmptyLanguage');
        state.append(make('p', 'privacy-note', status));
        extrasHost.append(state);
    }
    if (contextualCity) {
        const details = make('details', 'selection-details discovery-section-label');
        details.id = 'home-coverage';
        details.append(make('summary', '', tr('homeLocalCoverageTitle')));
        if (contextualLocal) {
            for (const item of localCoverageReading(contextualLocal, now, language))
                details.append(make('p', 'privacy-note', item.text));
            details.append(make('p', 'privacy-note', tr('homeLocalCheckedAt', { time: formatted(contextualLocal.checkedAt) })));
        }
        else
            details.append(make('p', 'privacy-note', tr(contextualLocalState === 'loading' ? 'homeLocalChecking' : 'homeLocalUnverifiedCoverage')));
        details.append(make('p', 'privacy-note', contextualNeighborhood ? contextualNeighborhood + ' · ' + cityLabel(contextualCity) : tr('homeLocalCityOnly')));
        extrasHost.append(details);
    }
    displayedNewsReadingId = server.page && visible.length ? server.readingId : null;
    reconcileDiscovery(target, host);
    reconcileDiscovery(support, supportHost);
    reconcileDiscovery(extras, extrasHost);
    pruneInsights();
    editorialTranslations.afterRender();
    if (newsMasonry === null)
        newsMasonry = new NewsMasonry(target);
    newsMasonry.update();
    restoreAppendBoundary?.();
    const sentinel = controls.querySelector('#home-more-button');
    const observerRevision = newsInteractionRevision;
    if (sentinel && !server.loading && (server.error === null || server.error === 'expired' && !server.manualContinuation) && !server.limitReached && server.canContinue && server.page?.nextCursor)
        stopNewsObserver = observeNewsStream(sentinel, input => { void showNewsPage(false, input); }, () => restoreNewsContinuationBoundary(target, sentinel, server.page, server.items.length, observerRevision));
    // Edition generation and per-source verification are different facts. Never use a separate snapshot as a news-edition timestamp.
    const detailParts = [];
    if (server.page)
        detailParts.push(tr('homeEditionGenerated', { time: formatted(server.page.generatedAt) }) + '.');
    if (stream.total) {
        detailParts.push(tr(newsSourceScope === 'all' ? 'homeArticleCountAll' : 'homeArticleCountEdition', { stories: stream.total, articles: availableArticleTotal }) + '.');
        detailParts.push(tr('homeRetainedProgress', { visible: visible.length, received: server.activeReceivedCount, total: topCount }) + '.');
        if (server.retainedCount)
            detailParts.push(tr('homeRetainedReading', { count: server.retainedCount }));
        detailParts.push(tr('homeEditionGrouping'));
    }
    else if (editionState === 'unavailable' || (!server.page && server.error && !server.loading))
        detailParts.push(tr('storiesUnavailable'), tr('refreshHint'));
    else if (server.loading || editionState === 'pending')
        detailParts.push(tr('checkingSources'));
    else if (server.page)
        detailParts.push(tr(newsSourceScope === 'all' ? 'homeEditionEmptyAll' : 'homeEditionEmptyLanguage'));
    else
        detailParts.push(tr('coveragePending'));
    if (lastLoadFailed && snapshot)
        detailParts.push(tr('homeRefreshRetained'));
    else if (loading && !automaticPublicLoad)
        detailParts.push(tr('checkingUpdates'));
    if (snapshot?.state === 'partial' || server.page)
        detailParts.push(tr('partialCoverage') + '.');
    if (localNewsCount)
        detailParts.push(tr('homeLocalReadingCount', { count: localNewsCount }));
    if (awaitingLocal)
        detailParts.push(tr('homeLocalChecking'));
    else if (local.supporting.length)
        detailParts.push(tr('homeLocalSupporting', { count: local.supporting.length }));
    else if (contextualCity)
        detailParts.push(tr('homeLocalCoverageBelow'));
    if (newsUpdates) {
        const updateParts = [editionUpdateLabel(live.changes, tr), reading.pending ? tr('homeUpdateLocal', { count: reading.pending }) : ''].filter(Boolean);
        if (updateParts.length)
            detailParts.push(updateParts.join(' · ') + '.');
        detailParts.push(tr('homeUpdateApplyHint', { action: tr('homeShowUpdates') }));
    }
    if (loadingPhase === 'hidden') {
        const editionTime = server.page ? new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(server.page.generatedAt)) : null;
        const compact = compactEditionStatus({ state: editionState, count: topCount, continuation: 0, editionTime, refreshing: loading && !automaticPublicLoad, refreshFailed: lastLoadFailed && snapshot !== null, partial: true, updates: newsUpdates }, tr);
        if (note.textContent !== compact)
            note.textContent = compact;
    }
    const editionDetails = required('#discovery-details');
    editionDetails.hidden = loadingPhase !== 'hidden';
    const editionSummary = editionDetails.querySelector('summary');
    if (editionSummary)
        editionSummary.textContent = tr('homeAboutEdition');
    const detailCopy = required('#discovery-details-copy');
    if (contextualCity) {
        detailParts.push(tr('homeLocationCity', { city: cityLabel(contextualCity), country: countryLabel(contextualCity.countryCode, contextualCity.country) }));
        if (contextualLocation === 'estimated')
            detailParts.push(tr('homeLocationEstimated'));
        else if (contextualLocation === 'saved')
            detailParts.push(tr('homeLocationSaved'));
        else if (contextualLocation === 'selected')
            detailParts.push(tr('homeLocationSelected'));
    }
    const noteText = detailParts.join(' ');
    if (detailCopy.textContent !== noteText)
        detailCopy.textContent = noteText;
    let languages = editionDetails.querySelector('#edition-language-coverage');
    if (!languages) {
        languages = make('div', '');
        languages.id = 'edition-language-coverage';
        editionDetails.append(languages);
    }
    languages.replaceChildren();
    if (server.page) {
        languages.append(make('p', 'privacy-note', ((server.page.sourceScope ?? 'edition') === 'all' ? originalSourcesLabel : languageLabel(server.page.language)) + ' · ' + tr('matchingStories', { count: server.page.total }) + ' · ' + tr('partialCoverage')));
        if (coverage && server.page.geographicPackages) {
            const counts = [
                [contextualNeighborhood ?? null, coverage.neighborhood ?? 0],
                [contextualCity ? cityLabel(contextualCity) : null, coverage.local],
                [editionCountry, coverage.national],
                [new Intl.DisplayNames([language], { type: 'region' }).of('001') ?? 'World', coverage.international],
            ];
            const geographicCounts = counts.filter(([name]) => name).map(([name, count]) => name + ' · ' + new Intl.NumberFormat(language).format(count));
            languages.append(make('p', 'privacy-note', geographicCounts.join(' | ')));
        }
        else if (coverage) {
            languages.append(make('p', 'privacy-note', tr('homeCoverageBreakdown', { national: coverage.national, local: coverage.local + (coverage.neighborhood ?? 0), international: coverage.international })));
            if (coverage.local + (coverage.neighborhood ?? 0) === 0)
                languages.append(make('p', 'privacy-note', tr('homeNoVerifiedLocal')));
            if (countryProfile && coverage.national === 0) {
                const unconnected = countryProfile.state === 'unconnected';
                languages.append(make('p', 'privacy-note', unconnected ? tr('homeNationalNotConnected', { country: countryLabel(countryProfile.countryCode, countryProfile.countryName) }) : tr('homeNationalNoEligible')));
            }
        }
    }
    for (const anchor of anchors) {
        const key = anchor.node.dataset.newsStreamKey;
        const current = anchor.node.isConnected ? anchor.node : key ? target.querySelector('[data-news-stream-key="' + CSS.escape(key) + '"]') : null;
        if (current) {
            const offset = current.getBoundingClientRect().top - anchor.top;
            if (Math.abs(offset) > 1)
                window.scrollBy(0, offset);
            break;
        }
    }
    stopKnowledgeObserver = observeKnowledgeExposure(section, id => {
        if (inlineKnowledgeSeen.size >= KNOWLEDGE_EXPOSURE_LIMIT || inlineKnowledgeSeen.has(id) || !KNOWLEDGE_CARDS.some(card => card.id === id))
            return;
        inlineKnowledgeSeen.add(id);
        writeKnowledgeSeen(inlineKnowledgeSeen);
    }, { isActive: () => document.body.dataset.entryView === 'start' && !document.body.dataset.worldExplore && !document.querySelector('dialog[open]') });
    memoryControls();
    const focusAdded = focusAfterNewsroomPresentation;
    focusAfterNewsroomPresentation = null;
    focusAdded?.();
}
/** Refresh the paginated edition while preserving every already visible original. */
function refreshNewsEdition() {
    if (newsContinuation.needsReaderUpdate) {
        window.location.reload();
        return;
    }
    restartNewsEdition = true;
    applyPublicUpdate = true;
    renderDiscovery();
    void load();
    if (contextualCity && contextualLocalState !== 'loading') {
        contextualLocalState = 'loading';
        required('#refresh-local').click();
        renderDiscovery();
    }
}
/** A canceled automatic reveal does not revoke a valid checkpoint. A later
 * explicit downward gesture may restore its real boundary before observation. */
function restoreNewsContinuationBoundary(target, sentinel, page, count, revision) {
    const current = newsContinuation.view(), doc = target.ownerDocument, view = doc.defaultView;
    if (!view || revision !== newsInteractionRevision || doc.visibilityState !== 'visible' || doc.body.dataset.entryView !== 'start' || doc.body.dataset.worldExplore || target.dataset.newsMasonry === 'true'
        || !target.isConnected || doc.getElementById('discovery-cards') !== target || doc.getElementById('home-more-button') !== sentinel || !sentinel.isConnected || doc.querySelector('dialog[open]')
        || current.page !== page || !page?.nextCursor || current.items.length !== count || current.loading || current.error !== null || !current.manualContinuation || !current.canContinue || current.limitReached)
        return false;
    const active = doc.activeElement;
    const closedMenu = active && active === doc.getElementById('header-menu') && active.getAttribute('aria-expanded') === 'false' && doc.getElementById('header-navigation')?.hidden === true;
    if (active && active !== doc.body && active !== doc.documentElement && !target.contains(active) && !closedMenu)
        return false;
    const control = doc.getElementById('home-more-controls'), boundary = sentinel.getBoundingClientRect();
    if (!control || control.hidden || !control.contains(sentinel) || boundary.bottom >= -600 || boundary.right <= 0 || boundary.left >= view.innerWidth)
        return false;
    const reading = [...target.querySelectorAll('[data-news-stream-key], [data-knowledge-id]')];
    if (!reading.length || reading.some(node => node.getBoundingClientRect().bottom > 0))
        return false;
    control.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const restored = sentinel.getBoundingClientRect();
    return restored.top >= 0 && restored.bottom <= view.innerHeight && restored.bottom > restored.top;
}
async function showNewsPage(focus, input) {
    const state = newsContinuation.view();
    if (document.visibilityState !== 'visible' || document.body.dataset.entryView !== 'start' || document.body.dataset.worldExplore || state.loading || state.limitReached || !focus && (!state.page?.nextCursor || state.error !== null && (state.error !== 'expired' || state.manualContinuation)) || !state.canContinue)
        return;
    const target = required('#discovery-cards'), before = new Set([...target.querySelectorAll('[data-news-stream-key]')].map(node => node.dataset.newsStreamKey));
    const language = getLocale(), sourceScope = newsSourceScope, filter = newsFilter, period = newsPeriod, cityId = contextualCity?.id ?? null, countryCode = contextualCity?.countryCode ?? contextualCountry, revision = newsInteractionRevision, previousCount = state.items.length;
    // A native single-column reader can pass the sentinel while a renewed edition
    // is arriving. Capture only the continuation initiated near that boundary.
    const view = focus || target.dataset?.newsMasonry === 'true' ? null : target.ownerDocument?.defaultView;
    const initialControls = view ? target.ownerDocument.getElementById('home-more-controls')?.getBoundingClientRect() : undefined;
    const scrollAtStart = view && initialControls && initialControls.top <= view.innerHeight + 600 && initialControls.bottom >= -600 && view.scrollY > 1 ? view.scrollY : null;
    const focusedAtStart = view ? target.ownerDocument.activeElement : null;
    const closedMenuAtStart = focusedAtStart && focusedAtStart === target.ownerDocument.getElementById('header-menu') && focusedAtStart.getAttribute('aria-expanded') === 'false' && target.ownerDocument.getElementById('header-navigation')?.hidden === true ? focusedAtStart : null;
    const ownsContext = () => revision === newsInteractionRevision && sourceScope === newsSourceScope && period === newsPeriod && language === getLocale() && filter === newsFilter && cityId === (contextualCity?.id ?? null) && countryCode === (contextualCity?.countryCode ?? contextualCountry) && document.body.dataset.entryView === 'start' && !document.body.dataset.worldExplore;
    // Capture the active native touch before awaiting the response, so neither a
    // held finger nor the inertia after touchend can race a duplicate-only reveal.
    const settlement = view && scrollAtStart !== null && input ? beginNewsScrollSettlement(view, input, ownsContext) : null;
    try {
        await newsContinuation.next(true);
    }
    catch (error) {
        settlement?.cancel();
        throw error;
    }
    if (!ownsContext()) {
        settlement?.cancel();
        return;
    }
    try {
        renderDiscovery();
    }
    catch (error) {
        settlement?.cancel();
        throw error;
    }
    if (focus && newsContinuation.view().items.length > previousCount) {
        const focusAdded = () => {
            if (revision !== newsInteractionRevision || document.visibilityState !== 'visible')
                return;
            const added = [...target.querySelectorAll('[data-news-stream-key]')].find(node => !before.has(node.dataset.newsStreamKey));
            const title = added?.querySelector('h3');
            if (title) {
                title.tabIndex = -1;
                title.focus({ preventScroll: true });
                const rect = title.getBoundingClientRect();
                if (rect.top < 0 || rect.bottom > innerHeight)
                    title.scrollIntoView({ block: 'nearest', behavior: 'auto' });
            }
            announcement.textContent = tr('homeMoreReportsAvailable');
        };
        if (target.dataset?.newsroomReadings === 'pending')
            focusAfterNewsroomPresentation = focusAdded;
        else
            focusAdded();
    }
    else if (view && scrollAtStart !== null) {
        const completed = newsContinuation.view();
        const ownsPresentation = () => {
            if (!ownsContext() || document.visibilityState !== 'visible' || target.dataset?.newsMasonry === 'true')
                return false;
            const doc = target.ownerDocument, active = doc.activeElement;
            // Escape restores focus to the closed menu before touch scrolling resumes.
            // That unchanged focus is not a new navigation action; open settings or
            // a newly focused external control must still retain ownership.
            const inheritedMenuFocus = active && active === closedMenuAtStart && active === doc.getElementById('header-menu') && active.getAttribute('aria-expanded') === 'false' && doc.getElementById('header-navigation')?.hidden === true && !doc.querySelector('dialog[open]');
            return !active || active === doc.body || active === doc.documentElement || target.contains(active) || Boolean(inheritedMenuFocus);
        };
        const ownsDuplicate = () => {
            const current = newsContinuation.view();
            return current.page === completed.page && current.page !== state.page && Boolean(current.page?.nextCursor) && current.page?.nextCursor !== state.page?.nextCursor
                && !current.loading && current.error === null && current.manualContinuation && current.canContinue && !current.limitReached && current.items.length === previousCount;
        };
        const revealAdded = () => {
            let retained = false;
            try {
                if (!ownsPresentation())
                    return;
                const displacement = view.scrollY - scrollAtStart;
                if (displacement < -1 || !settlement && displacement > 2 * view.innerHeight)
                    return;
                const doc = target.ownerDocument, controlNode = doc.getElementById('home-more-controls'), controls = controlNode?.getBoundingClientRect();
                if (!controlNode || controlNode.hidden || !controls)
                    return;
                const added = [...target.querySelectorAll('article[data-news-stream-key]:not([data-knowledge-id])')].filter(node => node.isConnected && !before.has(node.dataset.newsStreamKey));
                const first = added[0], last = added[added.length - 1];
                // Never reposition a reader whose new tail is still in or below the viewport.
                // Recover skipped reports only; do not focus an element or reset the edition.
                if (displacement <= 2 * view.innerHeight && controls.bottom < 0 && controls.bottom >= -view.innerHeight && completed.items.length > previousCount && first && last && last.getBoundingClientRect().bottom <= 0) {
                    first.scrollIntoView({ block: 'start', behavior: 'instant' });
                    return;
                }
                if (added.length || !ownsDuplicate() || settlement && !settlement.active())
                    return;
                const movedForward = displacement > 1;
                const scrollRoot = doc.scrollingElement;
                if (!settlement && (controls.bottom >= 0 || !movedForward && (!initialControls || initialControls.bottom >= 0 || controls.bottom < -view.innerHeight || !scrollRoot || view.scrollY + view.innerHeight < scrollRoot.scrollHeight - 1)))
                    return;
                const revealControl = () => {
                    if (!ownsPresentation() || !ownsDuplicate() || doc.getElementById('home-more-controls') !== controlNode || controlNode.hidden || controlNode.getBoundingClientRect().bottom >= 0)
                        return;
                    const reading = [...target.querySelectorAll('[data-news-stream-key], [data-knowledge-id]')];
                    if (reading.length && reading.every(node => node.getBoundingClientRect().bottom <= 0))
                        controlNode.scrollIntoView({ block: settlement || movedForward ? 'nearest' : 'end', behavior: 'instant' });
                };
                // The exact committed cursor and the completed native motion are separate
                // prerequisites. Check content/focus again after inertia; revealing never loads.
                if (settlement)
                    retained = settlement.complete(revealControl);
                else
                    revealControl();
            }
            finally {
                if (!retained)
                    settlement?.cancel();
            }
        };
        if (target.dataset?.newsroomReadings === 'pending')
            focusAfterNewsroomPresentation = revealAdded;
        else
            revealAdded();
    }
}
required('#discovery').addEventListener('click', event => {
    if (!(event.target instanceof Element))
        return;
    if (event.target.closest('[data-news-reset]')) {
        newsInteractionRevision++;
        inlineKnowledgeContext = '';
        void newsContinuation.reset();
        renderDiscovery();
    }
    else if (event.target.closest('[data-news-restart]'))
        refreshNewsEdition();
    else if (event.target.closest('[data-public-more]')) {
        if (newsContinuation.needsReaderUpdate)
            refreshNewsEdition();
        else
            void showNewsPage(true);
    }
});
bindNewsFilters({
    dialog: required('#home-news-options'),
    trigger: required('#home-news-options-toggle'),
    form: required('#home-news-options-form'),
    category: required('#home-news-category'),
    period: required('#home-news-period'),
    source: required('#home-news-source-scope'),
    reset: required('#home-news-reset'),
    close: required('#home-news-options-close'),
    city: required('#home-city'),
    advanced: required('#home-news-advanced'),
}, () => ({ category: newsFilter, period: newsPeriod, sourceScope: newsSourceScope, complete: completeNewsEdition }), selection => {
    completeNewsEdition = selection.complete === true;
    newsFilter = selection.category;
    newsPeriod = selection.period;
    newsSourceScope = selection.sourceScope;
    renderDiscovery();
});
// Automatic location and saved choices inform this page without choosing a view or writing memory.
document.addEventListener('dlkt:country-detected', event => {
    if (!(event instanceof CustomEvent))
        return;
    const country = currentCountryHint(event.detail, contextualCity, contextualCityExplicit);
    if (country === null || country === contextualCountry)
        return;
    contextualCountry = country;
    // Wait for the bounded city lookup to settle before starting a country-only edition.
    if (!contextualLocationPending)
        renderDiscovery();
});
document.addEventListener('dlkt:city-selected', event => {
    if (!(event instanceof CustomEvent) || !object(event.detail) || !validCity(event.detail.city))
        return;
    const automatic = event.detail.restored === true || event.detail.estimated === true;
    if (automatic && contextualCityExplicit)
        return;
    if (!automatic)
        contextualCityExplicit = true;
    contextualNeighborhood = !automatic && validNewsNeighborhood(event.detail.neighborhood, event.detail.city) ? event.detail.neighborhood : undefined;
    contextualCity = event.detail.city;
    contextualCountry = contextualCity.countryCode;
    contextualLocationPending = false;
    contextualLocation = event.detail.estimated === true ? 'estimated' : event.detail.restored === true ? 'saved' : 'selected';
    contextualLocal = null;
    contextualLocalState = 'loading';
    lastLocalLanguageRefresh = Date.now();
    renderDiscovery();
});
document.addEventListener('dlkt:local-snapshot', event => {
    if (!(event instanceof CustomEvent) || !object(event.detail) || event.detail.origin === 'daily' || !validCity(event.detail.city) || !contextualCity || event.detail.city.id !== contextualCity.id)
        return;
    contextualLocal = currentLocalSnapshot(event.detail.snapshot, contextualCity, Date.now()) ? event.detail.snapshot : null;
    contextualLocalState = contextualLocal ? 'loaded' : 'unavailable';
    lastLocalLanguageRefresh = Date.now();
    renderDiscovery();
});
document.addEventListener('dlkt:location-settled', () => { connectionHintSettled = true; contextualLocationPending = false; renderDiscovery(); });
required('#return-open').addEventListener('click', () => { if (deviceState.cards.length)
    openSavedCards();
else if (checkpointInvalid)
    openSettings();
else
    openReturnChanges(); });
required('#return-refresh').addEventListener('click', () => { void load(); });
required('#comparison-saved-only').addEventListener('change', () => { if (changesView)
    render(); });
required('#discovery-refresh').addEventListener('click', refreshNewsEdition);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        renderDiscovery();
        if (savedView)
            savedCards();
        if (Date.now() - lastPublicCheckAttempt >= PUBLIC_REFRESH_MS)
            void load(true);
        else
            schedulePublicRefresh();
    }
    else {
        newsContinuation.cancelRecovery();
        editorialTranslations.reset();
        clearTimeout(discoveryExpiry);
        clearTimeout(publicRefreshTimer);
        clearTimeout(savedUpdateExpiry);
    }
});
window.addEventListener('pagehide', () => { newsContinuation.cancelRecovery(); editorialTranslations.reset(); stopNewsObserver(); stopKnowledgeObserver(); newsMasonry?.disconnect(); newsMasonry = null; });
window.addEventListener('pageshow', () => { renderDiscovery(); schedulePublicRefresh(); });
document.addEventListener('dlkt:entry-view', event => {
    if (!(event instanceof CustomEvent) || !object(event.detail))
        return;
    if (event.detail.view === 'start' && !snapshot && !loading)
        void load();
    else
        renderDiscovery();
});
function openSettings() { if (!panel.open)
    panel.showModal(); query.focus(); }
bindDiscoveryLoadingActions(discoveryLoadingElements, { personalise: openSettings, retry: () => required('#discovery-refresh').click() }, { settings: panel, settingsFallback: required('#personalise-button'), menuFallback: required('#header-menu'), retryTarget: required('#entry-title') });
function closeSettings() { panel.close(); }
required('#close-focus').addEventListener('click', closeSettings);
required('#focus-summary-button').addEventListener('click', openSettings);
required('#empty-edit-focus').addEventListener('click', openSettings);
panel.addEventListener('click', event => { if (event.target !== panel)
    return; const rect = panel.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
    closeSettings(); });
const options = required('#reader-more');
document.addEventListener('click', event => { if (event.target instanceof Node && !options.contains(event.target))
    options.open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && options.open) {
    options.open = false;
    options.querySelector('summary')?.focus();
} });
options.querySelector('a')?.addEventListener('click', () => { options.open = false; const sourceDetails = document.querySelector('#sources>details'); if (sourceDetails)
    sourceDetails.open = true; });
required('#personalise-button').addEventListener('click', openSettings);
required('#edit-focus').addEventListener('click', openSettings);
form.addEventListener('input', () => { editedFocus = true; clearTimeout(renderTimer); renderTimer = setTimeout(render, 80); });
form.addEventListener('submit', event => { event.preventDefault(); changesView = false; savedView = false; mode = 'briefing'; editedFocus = true; clearTimeout(renderTimer); render(); if (settings()) {
    if (!snapshot)
        void load();
    const localEdition = !query.value.trim();
    if (localEdition)
        visitInterests = settings()?.topics ?? [];
    document.dispatchEvent(new CustomEvent('dlkt:reader-selected', { detail: localEdition ? { view: 'start' } : undefined }));
    renderDiscovery();
    panel.close();
    const destination = localEdition ? required('#entry-title') : heading;
    destination.focus();
    destination.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
} });
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { options.open = false; if (button.dataset.view === 'saved') {
    openSavedCards();
    return;
} changesView = button.dataset.view === 'changes'; savedView = false; if (!changesView)
    mode = button.dataset.view === 'records' ? 'records' : 'briefing'; editedFocus = true; render(); if (!snapshot)
    void load(); document.dispatchEvent(new CustomEvent('dlkt:reader-selected')); }));
document.querySelectorAll('[data-focus]').forEach(button => button.addEventListener('click', () => { savedView = false; editedFocus = true; form.querySelectorAll('input[name=topic]').forEach(input => { input.checked = !input.hidden && (button.dataset.focus === 'all' || input.value === button.dataset.focus); }); render(); if (!snapshot)
    void load(); document.dispatchEvent(new CustomEvent('dlkt:reader-selected')); }));
explore.addEventListener('click', () => { changesView = false; savedView = false; mode = 'records'; render(); if (!snapshot)
    void load(); document.dispatchEvent(new CustomEvent('dlkt:reader-selected')); heading.focus(); heading.scrollIntoView({ block: 'start' }); });
more.addEventListener('click', () => { if (changesView && checkpoint && snapshot) {
    const selected = settings();
    if (selected?.topics.length)
        budget.value = String(compareFocusedCheckpoint(checkpoint, snapshot, selected.topics, Date.now()).cards.length || 6);
    render();
    return;
} if (savedView) {
    budget.value = String(deviceState.cards.length || 6);
    render();
    return;
} const s = settings(); if (snapshot && s) {
    budget.value = String(selectReadingCards(snapshot.cards, s, Date.now()).availableGroups || s.budget);
    render();
} });
refresh.addEventListener('click', () => { void load(); });
required('#remember-focus').addEventListener('click', () => {
    const s = settings();
    if (!s) {
        budget.reportValidity();
        return;
    }
    editedFocus = true;
    void writeDevice(() => device.remember(s), 'Focus remembered in this browser. Future changes are saved only when you press Remember again.');
});
required('#forget-focus').addEventListener('click', () => { void writeDevice(() => device.forgetFocus(), 'Remembered focus removed. Your saved cards are unchanged.'); });
const confirmation = required('#clear-confirmation');
required('#clear-device').addEventListener('click', () => { confirmation.hidden = false; required('#cancel-clear').focus(); });
required('#cancel-clear').addEventListener('click', () => { confirmation.hidden = true; required('#clear-device').focus(); });
required('#confirm-clear').addEventListener('click', () => { void writeDevice(() => device.clear(), 'Remembered focus, saved cards and comparison check removed from this browser.', () => { confirmation.hidden = true; visitInterests = null; document.dispatchEvent(new CustomEvent('dlkt:daily-cleared')); changesView = false; savedView = false; editedFocus = true; form.reset(); mode = 'briefing'; render(); }); });
let pendingCheck = null;
const checkConfirmation = required('#check-confirmation');
function doCheck(pending) {
    if (pending.action === 'save' && pending.snapshot) {
        const snap = pending.snapshot;
        void writeDevice(() => device.saveCheckpoint(snap, pending.expected), 'Source check saved for your chosen interests in this browser. Nothing is checked in the background.', () => { checkConfirmation.hidden = true; pendingCheck = null; render(); });
    }
    else if (pending.action === 'forget' && pending.expected) {
        const revision = pending.expected;
        void writeDevice(() => device.forgetCheckpoint(revision), 'Comparison check removed. Saved cards and focus are unchanged.', () => { checkConfirmation.hidden = true; pendingCheck = null; render(); });
    }
}
required('#save-check').addEventListener('click', () => {
    if (!snapshot || lastLoadFailed || loading || deviceBusy)
        return;
    const selected = settings();
    if (!selected || !selected.topics.length)
        return;
    let scoped;
    try {
        scoped = focusedSnapshot(snapshot, selected.topics);
    }
    catch {
        return;
    }
    const pending = { action: 'save', snapshot: scoped, expected: checkpoint?.revision ?? null };
    if (!checkpoint) {
        doCheck(pending);
        return;
    }
    pendingCheck = pending;
    required('#check-confirmation-copy').textContent = 'Replace the saved source check? Future comparisons will start from the currently loaded source snapshot for your chosen interests. Previously saved interests outside this selection will no longer be tracked by this baseline. Your saved cards stay unchanged.';
    checkConfirmation.hidden = false;
    required('#cancel-check').focus();
});
required('#forget-check').addEventListener('click', () => {
    if (!checkpoint || deviceBusy)
        return;
    pendingCheck = { action: 'forget', snapshot: null, expected: checkpoint.revision };
    required('#check-confirmation-copy').textContent = 'Remove this comparison baseline? Your saved cards and focus will remain.';
    checkConfirmation.hidden = false;
    required('#cancel-check').focus();
});
required('#cancel-check').addEventListener('click', () => { pendingCheck = null; checkConfirmation.hidden = true; required('#save-check').focus(); });
required('#confirm-check').addEventListener('click', () => { if (pendingCheck)
    doCheck(pendingCheck); });
if (changes)
    changes.onmessage = event => { if (event.data === 'changed' && !deviceBusy)
        void readDevice(); };
window.addEventListener('focus', () => { if (!deviceBusy)
    void readDevice(); });
function openOrganizationFocus() {
    const linked = organizationSetupFromHash(window.location.hash);
    if (!linked)
        return false;
    editedFocus = true;
    changesView = false;
    savedView = false;
    restoreSettings(organizationReadingSettings(linked));
    render();
    if (!snapshot && !loading)
        void load();
    document.dispatchEvent(new CustomEvent('dlkt:reader-selected'));
    return true;
}
setupLanguage();
/** Explore consumes the same verified originals, text rights and complete source drawers as Home,
 * without touching the Home location/reading state or triggering visibility-based paid work. */
function exploreReadingCard(original, page, city, index, total, verifiedBrief) {
    const language = getLocale(), now = Date.now(), item = continuationItems([original], now, { language, countryCode: page.countryCode, filter: page.filter })[0];
    if (!item)
        throw Error('EXPLORE_READING_ITEM_MISSING');
    const source = item.kind === 'global' ? { kind: 'global', card: item.view.card } : { kind: 'local', card: item.card };
    const native = confirmedReadingFields(original, source, language), candidate = original.publisherReading;
    const sources = original.story ? newsStorySourcesNode(original, page, language, city ?? undefined, presentEditorialSourceOnRequest)
        ?? retainedNewsSourcesNode(original, page, language, presentEditorialSourceOnRequest) : null;
    const brief = original.story && !sources ? null : verifiedBrief;
    const publisher = !brief && candidate?.locale === language && candidate.originalId === source.card.id && candidate.originalRevision === newsReadingRevision(source) ? candidate : null;
    const prepared = brief || publisher ? undefined : original.preparedTranslation;
    let node;
    if (item.kind === 'global') {
        node = cardNode(item.view, index, total, undefined, false, 'related', city?.timezone ?? 'UTC', true, newsSourceEvidenceEpoch(source, page), !brief && !publisher, true, native, prepared, 'prepared-only');
    }
    else {
        const localOrigin = city ?? (source.kind === 'local' ? source.card.originCity : undefined);
        if (!localOrigin)
            throw Error('EXPLORE_READING_CITY_MISSING');
        node = localCardNode(item.card, localOrigin, now, { sourceReadingPrepared: Boolean(brief), nativeReading: native });
        node.dataset.homeLocalId = item.card.id;
        node.dataset.cityId = localOrigin.id;
        if (!brief)
            editorialTranslations.register(node, source, newsSourceEvidenceEpoch(source, page), 'prepared-only', prepared);
        const title = node.querySelector('h3'), originalLanguage = newsOriginalLanguage(source);
        if (title && !node.dataset.readingFields) {
            title.lang = originalLanguage ?? '';
            title.dir = 'auto';
            title.setAttribute('translate', 'no');
        }
        const note = make('p', 'card-date', originalLanguage ? languageLabel(originalLanguage) : tr('homeUnknownSourceLanguage'));
        note.dataset.originalLanguage = originalLanguage ?? 'unknown';
        if (!brief)
            title?.after(note);
        const link = node.querySelector('.card-content > .source-link');
        if (link)
            link.textContent = tr('openSource');
        const details = node.querySelector('.evidence > summary');
        if (details)
            details.textContent = tr('sourceDetails');
    }
    if (original.story) {
        node.dataset.storyKey = original.story.key;
        if (sources) {
            node.querySelector('.related')?.remove();
            const evidence = node.querySelector('.evidence');
            if (evidence)
                evidence.before(sources);
            else
                node.append(sources);
        }
    }
    if (brief)
        presentReviewedEventBrief(node, brief, language);
    if (publisher)
        presentPublisherReading(node, publisher);
    node.dataset.newsStreamKey = item.key;
    node.dataset.newsCategory = item.category ?? 'other';
    const category = node.querySelector('.card-topic');
    if (category)
        category.textContent = item.category ? newsCategoryLabel(item.category, language) : tr('otherTopics');
    return node;
}
worldExplorer = setupExplore({ card: exploreReadingCard, reconcile: reconcileDiscovery, saved: memoryControls });
document.addEventListener('dlkt:language-changed', () => { editorialTranslations.setLocale(getLocale()); applyInterfaceLanguage(); render(); });
const organizationPreview = openOrganizationFocus();
window.addEventListener('hashchange', openOrganizationFocus);
// Public cards do not wait for browser storage, location or a saved-profile restoration.
if (!organizationPreview)
    void load(false, false);
void readDevice(true);
setupEdition(settings);
document.addEventListener('dlkt:topic-request', event => {
    if (!(event instanceof CustomEvent) || !object(event.detail) || typeof event.detail.query !== 'string' || event.detail.query.length > 200)
        return;
    const topic = event.detail.topic;
    if (topic !== 'all' && !TOPICS.includes(topic))
        return;
    editedFocus = true;
    changesView = false;
    savedView = false;
    mode = 'briefing';
    query.value = event.detail.query;
    form.querySelectorAll('input[name=topic]').forEach(input => { input.checked = topic === 'all' ? !input.hidden : input.value === topic; });
    render();
    if (!snapshot)
        void load();
    document.dispatchEvent(new CustomEvent('dlkt:reader-selected'));
});
