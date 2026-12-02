import { isNewsCategoryId } from './news-taxonomy.js';
export const DEFAULT_NEWS_FILTERS = Object.freeze({ category: 'all', period: 'recent', sourceScope: 'all' });
/** A draft cannot change reader language, geography or the live selection before Apply. */
export function readNewsFilterSelection(category, period, sourceScope) {
    if (category !== 'all' && category !== 'other' && !isNewsCategoryId(category))
        return null;
    if (period !== 'today' && period !== 'recent' || sourceScope !== 'all' && sourceScope !== 'edition')
        return null;
    return { category, period, sourceScope };
}
const actionRows = {
    en: ['Apply', 'Reset'], ro: ['Aplică', 'Resetează'], fr: ['Appliquer', 'Réinitialiser'], es: ['Aplicar', 'Restablecer'],
    pt: ['Aplicar', 'Repor'], de: ['Anwenden', 'Zurücksetzen'], it: ['Applica', 'Reimposta'], nl: ['Toepassen', 'Herstellen'],
    pl: ['Zastosuj', 'Resetuj'], tr: ['Uygula', 'Sıfırla'], ru: ['Применить', 'Сбросить'], uk: ['Застосувати', 'Скинути'],
    ar: ['تطبيق', 'إعادة ضبط'], he: ['החלה', 'איפוס'], fa: ['اعمال', 'بازنشانی'], ur: ['لاگو کریں', 'دوبارہ ترتیب دیں'],
    hi: ['लागू करें', 'रीसेट करें'], bn: ['প্রয়োগ করুন', 'রিসেট করুন'], 'zh-Hans': ['应用', '重置'], 'zh-Hant': ['套用', '重設'],
    ja: ['適用', 'リセット'], ko: ['적용', '초기화'], id: ['Terapkan', 'Atur ulang'], ms: ['Gunakan', 'Tetapkan semula'],
    vi: ['Áp dụng', 'Đặt lại'], th: ['ใช้', 'รีเซ็ต'], sw: ['Tumia', 'Weka upya'], ta: ['பயன்படுத்து', 'மீட்டமை'],
    te: ['వర్తింపజేయి', 'రీసెట్ చేయి'], fil: ['Ilapat', 'I-reset'],
};
export function newsFilterActionLabels(locale) {
    const [apply, reset] = actionRows[locale];
    return { apply, reset };
}
/** Native modal semantics supply focus containment, inert background and Escape. */
export function bindNewsFilters(elements, read, apply) {
    const { dialog, trigger, form, category, period, source, reset, close: closeButton, city, advanced } = elements;
    let returnFocus = true;
    const write = (selection) => {
        category.value = selection.category;
        period.value = selection.period;
        source.value = selection.sourceScope;
    };
    const close = (restore = true) => {
        if (!dialog.open)
            return;
        returnFocus = restore;
        dialog.close();
        trigger.setAttribute('aria-expanded', 'false');
    };
    trigger.addEventListener('click', () => {
        if (dialog.open)
            return;
        write(read());
        advanced.open = false;
        returnFocus = true;
        dialog.showModal();
        trigger.setAttribute('aria-expanded', 'true');
    });
    reset.addEventListener('click', () => write(DEFAULT_NEWS_FILTERS));
    closeButton.addEventListener('click', () => close());
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('close', () => {
        if (dialog.open)
            return;
        trigger.setAttribute('aria-expanded', 'false');
        if (returnFocus)
            trigger.focus({ preventScroll: true });
        returnFocus = true;
    });
    dialog.addEventListener('click', event => {
        if (event.target !== dialog)
            return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
            close();
    });
    // The city chooser owns the next modal and its return focus.
    city.addEventListener('click', () => close(false), { capture: true });
    form.addEventListener('submit', event => {
        event.preventDefault();
        const selection = readNewsFilterSelection(category.value, period.value, source.value);
        if (!selection)
            return;
        close();
        apply(selection);
    });
}
