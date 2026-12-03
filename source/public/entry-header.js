import { translate, cityLabel } from './i18n-browser.js';
import { object, validCity } from './local-contracts.js';
/** Permanent primary navigation and a separate settings disclosure on every viewport. */
export function setupHeader() {
    const toggle = document.getElementById('header-menu');
    const nav = document.getElementById('header-navigation');
    const primary = document.getElementById('reader-primary-nav');
    const header = nav?.closest('.site-header');
    if (!(toggle instanceof HTMLButtonElement) || !nav || !header)
        return;
    const label = toggle.querySelector('[data-menu-label]');
    const cityControl = document.getElementById('entry-show-city');
    let selectedCity = null;
    const renderCity = () => {
        const text = selectedCity ? cityLabel(selectedCity) : translate('navMyCity');
        if (cityControl && cityControl.textContent !== text)
            cityControl.textContent = text;
    };
    const first = () => nav.querySelector('button:not([hidden]),a[href],select');
    const expanded = (open) => {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', translate(open ? 'closeMenu' : 'openMenu'));
        const text = translate(open ? 'close' : 'menu');
        if (label && label.textContent !== text)
            label.textContent = text;
    };
    const close = (restore = nav.contains(document.activeElement)) => {
        expanded(false);
        nav.hidden = true;
        if (restore)
            toggle.focus();
    };
    const current = () => {
        for (const id of ['entry-today', 'entry-return', 'world-nav', 'entry-saved']) {
            document.getElementById(id)?.removeAttribute('aria-current');
        }
        const view = document.body.dataset.entryView;
        const selected = document.body.dataset.worldExplore === 'active' ? 'world-nav' : view === 'start' ? 'entry-today' : view === 'topics' && document.querySelector('[data-view="saved"][aria-pressed="true"]') ? 'entry-saved' : null;
        if (selected)
            document.getElementById(selected)?.setAttribute('aria-current', 'page');
    };
    toggle.addEventListener('click', () => {
        if (toggle.getAttribute('aria-expanded') === 'true') {
            close(true);
            return;
        }
        nav.hidden = false;
        expanded(true);
        first()?.focus();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
            event.preventDefault();
            close(true);
        }
    });
    document.addEventListener('click', event => {
        if (event.target instanceof Node && !nav.contains(event.target) && !toggle.contains(event.target))
            close();
    });
    nav.addEventListener('click', event => {
        if (!(event.target instanceof Element))
            return;
        const action = event.target.closest('button,a');
        if (!action || action.id === 'reader-theme-toggle')
            return;
        const dialog = document.querySelector('dialog[open]');
        close();
        if (dialog)
            dialog.addEventListener('close', () => {
                queueMicrotask(() => {
                    if (document.activeElement === document.body || nav.contains(document.activeElement) || dialog.contains(document.activeElement))
                        toggle.focus();
                });
            }, { once: true });
        queueMicrotask(current);
    });
    nav.addEventListener('focusout', event => {
        const next = event.relatedTarget;
        if (next instanceof Node && !nav.contains(next) && next !== toggle)
            close(false);
    });
    primary?.addEventListener('click', () => queueMicrotask(current));
    document.addEventListener('dlkt:language-changed', () => {
        expanded(toggle.getAttribute('aria-expanded') === 'true');
        renderCity();
    });
    document.addEventListener('dlkt:city-selected', event => {
        if (!(event instanceof CustomEvent) || !object(event.detail) || !validCity(event.detail.city))
            return;
        selectedCity = event.detail.city;
        renderCity();
    });
    document.addEventListener('dlkt:entry-view', current);
    document.addEventListener('dlkt:explore-view', current);
    document.addEventListener('dlkt:reader-selected', () => queueMicrotask(current));
    // Reserve the measured mobile bar, including safe area and enlarged text.
    const reservePrimary = () => {
        if (primary)
            document.documentElement.style.setProperty('--reader-nav-space', Math.ceil(primary.getBoundingClientRect().height) + 'px');
    };
    if (primary && typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(reservePrimary);
        observer.observe(primary);
    }
    window.addEventListener('resize', reservePrimary);
    toggle.hidden = false;
    nav.hidden = true;
    expanded(false);
    renderCity();
    current();
    header.dataset.navigationReady = 'true';
    reservePrimary();
}
