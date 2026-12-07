import { getLocale } from './i18n-browser.js';
import { knowledgeReadingLanguage, knowledgeReading, knowledgeRightsForCard } from './knowledge.js';
const labels = {
    en: { discover: 'Useful discoveries', know: 'Did you know?', history: 'On this day', recipe: 'Recipe idea', care: 'Together for good', useful: 'One useful thing', elsewhere: 'Works elsewhere', context: 'The useful bit', source: 'Open source', careSource: 'See official initiative', careNotice: 'Independent information. No DLKT partnership or fundraising is implied.', checked: 'Checked', global: 'General knowledge', adapted: 'Original DLKT synthesis and translations', terms: 'Source terms' },
    ro: { discover: 'Descoperiri utile', know: 'Stiati ca?', history: 'S-a intamplat azi', recipe: 'Idee de reteta', care: 'Impreuna pentru bine', useful: 'Un lucru util', elsewhere: 'Functioneaza in alta parte', context: 'Ce merita retinut', source: 'Deschide sursa', careSource: 'Vezi initiativa oficiala', careNotice: 'Informare independenta. Nu este anuntat un parteneriat si DLKT nu colecteaza donatii.', checked: 'Verificat', global: 'Fapt general', adapted: 'Sinteza originala si traduceri DLKT', terms: 'Termenii sursei' },
    fr: { discover: 'Découvertes utiles', know: 'Le saviez-vous ?', history: 'Ce jour-là', recipe: 'Idée de recette', care: 'Agir ensemble', useful: 'Conseil pratique', elsewhere: 'Ailleurs dans le monde', context: 'À retenir', source: 'Consulter la source', careSource: 'Consulter le site de l’organisme', careNotice: 'Information indépendante. DLKT ne mène pas de collecte de fonds et ne revendique aucun partenariat avec cet organisme.', checked: 'Source vérifiée le', global: 'Culture générale', adapted: 'Synthèse et traductions de DLKT', terms: 'Conditions de la source' },
    it: { discover: 'Scoperte utili', know: 'Lo sapevi?', history: 'Accadde oggi', recipe: 'Idea ricetta', care: 'Insieme per il bene', useful: 'Una cosa utile', elsewhere: 'Funziona altrove', context: 'Da ricordare', source: 'Apri la fonte', careSource: 'Vedi iniziativa ufficiale', careNotice: 'Informazione indipendente. Nessuna partnership DLKT o raccolta fondi e implicata.', checked: 'Verificato', global: 'Conoscenza generale', adapted: 'Sintesi originale e traduzioni DLKT', terms: 'Condizioni della fonte' },
};
function make(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}
/** The heading is separate from Today's news and uses the actual card language. */
export function independentKnowledgeHeading() {
    const language = knowledgeReadingLanguage(getLocale());
    const node = make('div', 'discovery-section-label');
    node.id = 'home-knowledge-heading';
    node.lang = language;
    node.append(make('h2', '', labels[language].discover));
    return node;
}
/** Reuse the reviewed knowledge card presentation in both reading lanes. */
export function knowledgeCardNode(card, scope) {
    const rights = knowledgeRightsForCard(card);
    const { language, copy: value, geographyLabel } = knowledgeReading(card, getLocale()), copy = labels[language];
    const article = make('article', 'knowledge-card knowledge-card-inline');
    article.id = 'news-know-' + card.id;
    article.dataset.knowledgeId = card.id;
    article.dataset.newsStreamKey = 'knowledge:' + card.id;
    article.dataset.newsCategory = card.category;
    article.dataset.knowledgeScope = scope;
    article.dataset.knowledgeFormat = card.format ?? 'did-you-know';
    article.dataset.liveSignature = JSON.stringify([card.id, card.revision, language, scope]);
    article.dataset.editionPart = 'stream';
    article.lang = language;
    article.dir = 'auto';
    article.tabIndex = -1;
    const formatLabels = { 'did-you-know': copy.know, 'on-this-day': copy.history, recipe: copy.recipe, care: copy.care, useful: copy.useful, elsewhere: copy.elsewhere };
    const originLabel = scope === 'global' && card.distribution !== 'cross-border' ? copy.global : (geographyLabel ?? copy.global);
    const meta = make('div', 'knowledge-card-meta');
    meta.append(make('span', 'knowledge-category-tag', formatLabels[card.format ?? 'did-you-know']), make('span', 'knowledge-topic', originLabel));
    const title = make('h3', 'knowledge-card-title', value.title);
    title.id = 'news-know-title-' + card.id;
    article.setAttribute('aria-labelledby', title.id);
    const detail = make('details', 'knowledge-context');
    detail.append(make('summary', '', copy.context), make('p', '', value.connection));
    const provenance = make('p', 'knowledge-provenance'), reviewed = make('time', '', new Intl.DateTimeFormat(language, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(card.reviewedAt)));
    reviewed.dateTime = card.reviewedAt;
    reviewed.title = card.reviewedAt;
    provenance.append(document.createTextNode(card.source.publisher + ' · ' + copy.checked + ' '), reviewed);
    if (rights !== null) {
        const license = make('a', '', 'CC BY 4.0'), terms = make('a', '', copy.terms);
        license.href = rights.licenseUrl;
        terms.href = rights.policyUrl;
        for (const link of [license, terms]) {
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
        }
        provenance.append(document.createTextNode(' · ' + rights.credit + ' · ' + copy.adapted + ' · '), license, document.createTextNode(' · '), terms);
    }
    const actions = make('div', 'knowledge-actions'), source = make('a', 'knowledge-source', card.format === 'care' ? copy.careSource : copy.source);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', '16');
    icon.setAttribute('height', '16');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    path.setAttribute('d', 'M7 17 17 7M7 7h10v10');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    icon.append(path);
    source.append(icon);
    source.href = card.source.url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.setAttribute('aria-label', (card.format === 'care' ? copy.careSource : copy.source) + ' · ' + card.source.publisher);
    actions.append(source);
    article.append(meta, title, make('p', 'knowledge-explanation', value.explanation), detail, provenance, actions);
    if (card.format === 'care')
        article.append(make('p', 'knowledge-care-notice', copy.careNotice));
    return article;
}
