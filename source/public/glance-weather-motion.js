import { validWeatherSymbol, validWeatherSymbols } from './local-contracts.js';
import { getLocale } from './i18n-browser.js';
const UNKNOWN = Object.freeze({ condition: 'unknown', light: 'unspecified', label: 'Condition unavailable', precipitation: null });
/** Map the publisher's exact code. No weather is inferred from prose, precipitation totals or a local clock. */
export function weatherVisual(symbol) {
    if (!validWeatherSymbol(symbol))
        return UNKNOWN;
    const [raw, period] = symbol.split('_'), base = raw ?? '';
    const light = period === 'day' ? 'day' : period === 'night' ? 'night' : period === 'polartwilight' ? 'twilight' : 'unspecified';
    const precipitation = base.includes('sleet') ? 'sleet' : base.includes('snow') ? 'snow' : base.includes('rain') ? 'rain' : null;
    const condition = base.includes('thunder') ? 'thunder' : precipitation ?? { clearsky: 'clear', fair: 'fair', partlycloudy: 'partly-cloudy', cloudy: 'cloudy', fog: 'fog' }[base] ?? 'unknown';
    const amount = base.startsWith('light') ? 'Light ' : base.startsWith('heavy') ? 'Heavy ' : '';
    const weather = precipitation ? `${amount}${precipitation}${base.includes('showers') ? ' showers' : ''}${base.includes('thunder') ? ' and thunder' : ''}` : { clearsky: 'Clear sky', fair: 'Mostly clear', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog' }[base];
    const label = (weather ?? 'Condition unavailable').replace(/^./u, first => first.toUpperCase()) + (light === 'night' ? ' · Night' : light === 'twilight' ? ' · Polar twilight' : '');
    return Object.freeze({ condition, light, label, precipitation });
}
/** Only the source interval covering this hour may drive motion. A future or expired code stays neutral. */
export function weatherPresentation(card, now) {
    const missing = (state, nextAt = null) => ({ ...UNKNOWN, label: state === 'expired' ? 'Forecast expired' : 'Condition unavailable', state, symbol: null, nextAt });
    if (!card || card.kind !== 'forecast' || !Number.isFinite(now))
        return missing('unavailable');
    const checked = Date.parse(card.checkedAt), issued = Date.parse(card.sourceUpdatedAt ?? ''), end = Date.parse(card.validTo);
    if (!Number.isFinite(checked) || checked > now + 5000 || !Number.isFinite(issued) || issued > now + 300000 || !Number.isFinite(end))
        return missing('unavailable');
    const expires = Math.min(end, checked + 18 * 3600000, issued + 18 * 3600000);
    if (expires <= now)
        return missing('expired');
    if (!validWeatherSymbols(card.weatherSymbols, card.validFrom, card.validTo))
        return missing('unavailable', expires);
    const current = card.weatherSymbols.find(row => Date.parse(row.at) <= now && now < Date.parse(row.at) + 3600000);
    const nextTimes = [expires, ...card.weatherSymbols.flatMap(row => [Date.parse(row.at), Date.parse(row.at) + 3600000])].filter(at => at > now);
    const nextAt = nextTimes.length ? Math.min(...nextTimes) : null;
    return current ? { ...weatherVisual(current.symbol), state: 'current', symbol: current.symbol, nextAt } : missing('unavailable', nextAt);
}
/** The pure weather projection is available even in SSR/test environments without a URL. */
const motionLocale = () => { try {
    return getLocale();
}
catch {
    return 'en';
} };
const NS = 'http://www.w3.org/2000/svg';
function svgElement(name, attributes = {}) {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes))
        node.setAttribute(key, value);
    return node;
}
function graphic(view) {
    const svg = svgElement('svg', { viewBox: '0 0 112 80', 'aria-hidden': 'true', focusable: 'false', class: 'weather-graphic' });
    const path = (d, className = '') => svgElement('path', { d, ...(className ? { class: className } : {}) });
    if (view.condition === 'unknown') {
        svg.append(svgElement('circle', { cx: '56', cy: '37', r: '19', class: 'weather-outline weather-muted' }), path('M48 37h16', 'weather-outline weather-muted'));
        return svg;
    }
    const celestial = view.condition === 'clear' || view.condition === 'fair' || view.condition === 'partly-cloudy' || view.precipitation !== null && view.light !== 'unspecified';
    if (celestial) {
        const group = svgElement('g', { class: 'weather-celestial' }), x = view.condition === 'clear' ? 56 : 75, y = view.condition === 'clear' ? 37 : 25;
        if (view.light === 'night') {
            group.append(path(`M${x + 8} ${y - 15}a17 17 0 1 0 8 27a16 16 0 0 1-8-27Z`, 'weather-outline weather-moon'));
            group.append(path(`M${x - 21} ${y - 18}v6m-3-3h6m35 11v4m-2-2h4`, 'weather-outline weather-loop weather-stars'));
        }
        else if (view.light === 'twilight') {
            group.append(path(`M${x - 13} ${y + 4}a13 13 0 0 1 26 0m-31 3h36m-29 6h22`, 'weather-outline weather-accent weather-loop weather-haze'));
        }
        else if (view.light === 'day') {
            group.append(svgElement('circle', { cx: String(x), cy: String(y), r: '11', class: 'weather-sun weather-accent' }));
            const rays = svgElement('g', { class: 'weather-outline weather-accent weather-loop weather-rays' });
            rays.append(path(`M${x} ${y - 24}v6m0 36v6m-24-24h6m36 0h6m-41-17 4 4m26 26 4 4m0-34-4 4m-26 26-4 4`));
            group.append(rays);
        }
        svg.append(group);
    }
    if (view.condition !== 'clear') {
        const cloud = svgElement('g', { class: 'weather-loop weather-cloud' });
        cloud.append(path('M30 52a13 13 0 1 1 1-26a19 19 0 0 1 36-2a14 14 0 1 1 9 28Z', 'weather-outline weather-cloud-shape'));
        svg.append(cloud);
    }
    if (view.condition === 'fog') {
        const fog = svgElement('g', { class: 'weather-outline weather-loop weather-haze' });
        fog.append(path('M24 57h56m-47 8h57m-67 8h48'));
        svg.append(fog);
    }
    if (view.precipitation === 'rain' || view.precipitation === 'sleet') {
        const rain = svgElement('g', { class: 'weather-outline weather-accent weather-loop weather-rain' });
        rain.append(path('M37 59l-4 9m22-9-4 9m22-9-4 9'));
        svg.append(rain);
    }
    if (view.precipitation === 'snow' || view.precipitation === 'sleet') {
        const snow = svgElement('g', { class: 'weather-outline weather-loop weather-snow' });
        for (const [x, y] of (view.precipitation === 'sleet' ? [[45, 65], [78, 66]] : [[35, 65], [56, 69], [77, 63]]))
            snow.append(path(`M${x} ${Number(y) - 3}v6m-3-3h6`));
        svg.append(snow);
    }
    if (view.condition === 'thunder')
        svg.append(path('M59 47l-10 17h9l-5 12 19-22H61l6-7Z', 'weather-bolt weather-accent'));
    return svg;
}
const mounted = new Map();
let initialized = false, scheduled = false, timer, reduced = null;
/** Shared observer/timer prevents detached card renderers from leaving animations or timers behind. */
function syncAll() {
    scheduled = false;
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    for (const [element, entry] of mounted) {
        if (!element.isConnected) {
            mounted.delete(element);
            continue;
        }
        const view = weatherPresentation(entry.card, now), key = JSON.stringify([view.state, view.symbol, motionLocale()]);
        if (entry.key !== key) {
            renderMotion(element, view);
            entry.key = key;
        }
        const rect = element.getBoundingClientRect(), visible = document.visibilityState === 'visible' && element.getClientRects().length > 0 && rect.bottom > 0 && rect.top < innerHeight && (!dialogs.length || dialogs.some(dialog => dialog.contains(element)));
        element.dataset.active = String(visible && !reduced?.matches && view.state === 'current');
        if (visible && view.nextAt !== null)
            next = Math.min(next, view.nextAt);
    }
    if (Number.isFinite(next))
        timer = setTimeout(syncAll, Math.min(2147483647, Math.max(25, next - now + 5)));
}
function schedule() { if (scheduled)
    return; scheduled = true; queueMicrotask(syncAll); }
function initialize() {
    if (initialized)
        return;
    initialized = true;
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
    reduced.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('dlkt:language-changed', schedule);
    window.addEventListener('pageshow', schedule);
    window.addEventListener('pagehide', () => { clearTimeout(timer); for (const element of mounted.keys())
        element.dataset.active = 'false'; });
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
}
const motionMessages = {
    "en": {
        "currentCaption": "Forecast this hour",
        "statusCaption": "Forecast condition",
        "clear": "Clear sky",
        "fair": "Mostly clear",
        "partly-cloudy": "Partly cloudy",
        "cloudy": "Cloudy",
        "fog": "Fog",
        "rain": "Rain",
        "snow": "Snow",
        "sleet": "Sleet",
        "thunder": "Thunder",
        "unknown": "Condition unavailable",
        "expired": "Forecast expired",
        "light": "Light precipitation",
        "heavy": "Heavy precipitation",
        "showers": "Showers",
        "night": "Night",
        "twilight": "Polar twilight",
        "currentNote": "MET Norway forecast for the current hourly interval, not measured conditions.",
        "missingNote": "No verified condition symbol for this hour. Numerical forecast values may remain available."
    },
    "ro": {
        "currentCaption": "Prognoza pentru aceasta ora",
        "statusCaption": "Starea prognozei",
        "clear": "Senin",
        "fair": "Mai mult senin",
        "partly-cloudy": "Partial noros",
        "cloudy": "Innorat",
        "fog": "Ceata",
        "rain": "Ploaie",
        "snow": "Ninsoare",
        "sleet": "Lapovita",
        "thunder": "Tunete",
        "unknown": "Conditie indisponibila",
        "expired": "Prognoza expirata",
        "light": "Intensitate slaba",
        "heavy": "Intensitate ridicata",
        "showers": "Averse",
        "night": "Noaptea",
        "twilight": "Amurg polar",
        "currentNote": "Prognoza MET Norway pentru ora curenta. Nu reprezinta o masuratoare.",
        "missingNote": "Simbolul meteo nu a fost verificat pentru aceasta ora. Valorile numerice ale prognozei pot fi disponibile."
    },
    "fr": {
        "currentCaption": "Prévisions pour cette heure",
        "statusCaption": "État des prévisions",
        "clear": "Ciel dégagé",
        "fair": "Ciel plutôt dégagé",
        "partly-cloudy": "Ciel partiellement nuageux",
        "cloudy": "Ciel couvert",
        "fog": "Brouillard",
        "rain": "Pluie",
        "snow": "Neige",
        "sleet": "Pluie et neige mêlées",
        "thunder": "Tonnerre",
        "unknown": "Conditions indisponibles",
        "expired": "Prévisions expirées",
        "light": "Faible intensité",
        "heavy": "Forte intensité",
        "showers": "Averses",
        "night": "Nuit",
        "twilight": "Crépuscule polaire",
        "currentNote": "Prévisions de MET Norway pour l’heure en cours. Il ne s’agit pas de mesures.",
        "missingNote": "Aucun symbole météo vérifié pour cette heure. Les prévisions chiffrées peuvent rester disponibles."
    },
    "it": {
        "currentCaption": "Previsioni per questa ora",
        "statusCaption": "Stato delle previsioni",
        "clear": "Sereno",
        "fair": "Prevalentemente sereno",
        "partly-cloudy": "Parzialmente nuvoloso",
        "cloudy": "Nuvoloso",
        "fog": "Nebbia",
        "rain": "Pioggia",
        "snow": "Neve",
        "sleet": "Pioggia mista a neve",
        "thunder": "Tuoni",
        "unknown": "Condizioni non disponibili",
        "expired": "Previsione scaduta",
        "light": "Intensità debole",
        "heavy": "Intensità forte",
        "showers": "Rovesci",
        "night": "Notte",
        "twilight": "Crepuscolo polare",
        "currentNote": "Previsione di MET Norway per l’ora in corso. Non è una misurazione.",
        "missingNote": "Nessun simbolo meteo verificato per questa ora. I valori numerici della previsione potrebbero essere disponibili."
    },
    "es": {
        "currentCaption": "Pronóstico para esta hora",
        "statusCaption": "Estado del pronóstico",
        "clear": "Despejado",
        "fair": "Mayormente despejado",
        "partly-cloudy": "Parcialmente nublado",
        "cloudy": "Nublado",
        "fog": "Niebla",
        "rain": "Lluvia",
        "snow": "Nieve",
        "sleet": "Aguanieve",
        "thunder": "Truenos",
        "unknown": "Condiciones no disponibles",
        "expired": "Pronóstico vencido",
        "light": "Intensidad débil",
        "heavy": "Intensidad fuerte",
        "showers": "Chubascos",
        "night": "Noche",
        "twilight": "Crepúsculo polar",
        "currentNote": "Pronóstico de MET Norway para la hora actual. No es una medición.",
        "missingNote": "No hay un símbolo verificado para esta hora. Puede haber datos numéricos del pronóstico."
    },
    "de": {
        "currentCaption": "Vorhersage für diese Stunde",
        "statusCaption": "Stand der Vorhersage",
        "clear": "Klar",
        "fair": "Überwiegend klar",
        "partly-cloudy": "Teilweise bewölkt",
        "cloudy": "Bewölkt",
        "fog": "Nebel",
        "rain": "Regen",
        "snow": "Schnee",
        "sleet": "Schneeregen",
        "thunder": "Donner",
        "unknown": "Wetterlage nicht verfügbar",
        "expired": "Vorhersage abgelaufen",
        "light": "Leichter Niederschlag",
        "heavy": "Starker Niederschlag",
        "showers": "Schauer",
        "night": "Nacht",
        "twilight": "Polardämmerung",
        "currentNote": "Vorhersage von MET Norway für die aktuelle Stunde. Keine Messung.",
        "missingNote": "Für diese Stunde liegt kein geprüftes Wettersymbol vor. Zahlenwerte der Vorhersage können verfügbar sein."
    },
    "pt": {
        "currentCaption": "Previsão para esta hora",
        "statusCaption": "Estado da previsão",
        "clear": "Céu limpo",
        "fair": "Céu pouco nublado",
        "partly-cloudy": "Parcialmente nublado",
        "cloudy": "Nublado",
        "fog": "Nevoeiro",
        "rain": "Chuva",
        "snow": "Neve",
        "sleet": "Chuva com neve",
        "thunder": "Trovões",
        "unknown": "Condições indisponíveis",
        "expired": "Previsão expirada",
        "light": "Intensidade fraca",
        "heavy": "Intensidade forte",
        "showers": "Aguaceiros",
        "night": "Noite",
        "twilight": "Crepúsculo polar",
        "currentNote": "Previsão do MET Norway para a hora atual. Não é uma medição.",
        "missingNote": "Não há um símbolo meteorológico verificado para esta hora. Os valores numéricos da previsão podem estar disponíveis."
    },
    "nl": {
        "currentCaption": "Verwachting voor dit uur",
        "statusCaption": "Status van de verwachting",
        "clear": "Helder",
        "fair": "Overwegend helder",
        "partly-cloudy": "Licht bewolkt",
        "cloudy": "Bewolkt",
        "fog": "Mist",
        "rain": "Regen",
        "snow": "Sneeuw",
        "sleet": "Natte sneeuw",
        "thunder": "Donder",
        "unknown": "Weersomstandigheden onbekend",
        "expired": "Verwachting verlopen",
        "light": "Lichte neerslag",
        "heavy": "Zware neerslag",
        "showers": "Buien",
        "night": "Nacht",
        "twilight": "Polaire schemering",
        "currentNote": "Verwachting van MET Norway voor het huidige uur. Dit is geen meting.",
        "missingNote": "Voor dit uur is geen geverifieerd weersymbool beschikbaar. Cijfers uit de verwachting kunnen wel beschikbaar zijn."
    },
    "pl": {
        "currentCaption": "Prognoza na tę godzinę",
        "statusCaption": "Stan prognozy",
        "clear": "Bezchmurnie",
        "fair": "Przeważnie pogodnie",
        "partly-cloudy": "Częściowe zachmurzenie",
        "cloudy": "Pochmurno",
        "fog": "Mgła",
        "rain": "Deszcz",
        "snow": "Śnieg",
        "sleet": "Deszcz ze śniegiem",
        "thunder": "Grzmoty",
        "unknown": "Brak danych o warunkach",
        "expired": "Prognoza wygasła",
        "light": "Słaby opad",
        "heavy": "Silny opad",
        "showers": "Opady przelotne",
        "night": "Noc",
        "twilight": "Zmierzch polarny",
        "currentNote": "Prognoza MET Norway na bieżącą godzinę. To nie jest pomiar.",
        "missingNote": "Brak sprawdzonego symbolu pogody na tę godzinę. Dane liczbowe prognozy mogą być dostępne."
    },
    "tr": {
        "currentCaption": "Bu saatin tahmini",
        "statusCaption": "Tahmin durumu",
        "clear": "Açık",
        "fair": "Genellikle açık",
        "partly-cloudy": "Parçalı bulutlu",
        "cloudy": "Bulutlu",
        "fog": "Sis",
        "rain": "Yağmur",
        "snow": "Kar",
        "sleet": "Karla karışık yağmur",
        "thunder": "Gök gürültüsü",
        "unknown": "Hava durumu bilgisi yok",
        "expired": "Tahminin süresi doldu",
        "light": "Hafif yağış",
        "heavy": "Kuvvetli yağış",
        "showers": "Sağanak",
        "night": "Gece",
        "twilight": "Kutup alacakaranlığı",
        "currentNote": "MET Norway tarafından bu saat için verilen tahmindir. Ölçüm değildir.",
        "missingNote": "Bu saat için doğrulanmış hava simgesi yok. Sayısal tahmin değerleri mevcut olabilir."
    },
    "ru": {
        "currentCaption": "Прогноз на этот час",
        "statusCaption": "Состояние прогноза",
        "clear": "Ясно",
        "fair": "Преимущественно ясно",
        "partly-cloudy": "Переменная облачность",
        "cloudy": "Облачно",
        "fog": "Туман",
        "rain": "Дождь",
        "snow": "Снег",
        "sleet": "Дождь со снегом",
        "thunder": "Гром",
        "unknown": "Нет данных об условиях",
        "expired": "Срок прогноза истёк",
        "light": "Слабые осадки",
        "heavy": "Сильные осадки",
        "showers": "Ливневые осадки",
        "night": "Ночь",
        "twilight": "Полярные сумерки",
        "currentNote": "Прогноз MET Norway на текущий час. Это не данные измерений.",
        "missingNote": "Для этого часа нет проверенного значка погоды. Числовые значения прогноза могут быть доступны."
    },
    "uk": {
        "currentCaption": "Прогноз на цю годину",
        "statusCaption": "Стан прогнозу",
        "clear": "Ясно",
        "fair": "Переважно ясно",
        "partly-cloudy": "Мінлива хмарність",
        "cloudy": "Хмарно",
        "fog": "Туман",
        "rain": "Дощ",
        "snow": "Сніг",
        "sleet": "Дощ зі снігом",
        "thunder": "Грім",
        "unknown": "Немає даних про умови",
        "expired": "Термін прогнозу минув",
        "light": "Слабкі опади",
        "heavy": "Сильні опади",
        "showers": "Зливові опади",
        "night": "Ніч",
        "twilight": "Полярні сутінки",
        "currentNote": "Прогноз MET Norway на поточну годину. Це не дані вимірювань.",
        "missingNote": "Для цієї години немає перевіреного символу погоди. Числові дані прогнозу можуть бути доступні."
    },
    "ar": {
        "currentCaption": "توقعات هذه الساعة",
        "statusCaption": "حالة التوقعات",
        "clear": "سماء صافية",
        "fair": "صحو في الغالب",
        "partly-cloudy": "غائم جزئياً",
        "cloudy": "غائم",
        "fog": "ضباب",
        "rain": "مطر",
        "snow": "ثلج",
        "sleet": "مطر ممزوج بالثلج",
        "thunder": "رعد",
        "unknown": "وصف الطقس غير متاح",
        "expired": "انتهت صلاحية التوقعات",
        "light": "هطول خفيف",
        "heavy": "هطول غزير",
        "showers": "زخات",
        "night": "ليلاً",
        "twilight": "شفق قطبي عند الأفق",
        "currentNote": "توقعات MET Norway للساعة الحالية وليست قياسات فعلية.",
        "missingNote": "لا يتوفر رمز طقس موثّق لهذه الساعة. قد تبقى القيم الرقمية للتوقعات متاحة."
    },
    "he": {
        "currentCaption": "התחזית לשעה זו",
        "statusCaption": "מצב התחזית",
        "clear": "בהיר",
        "fair": "בהיר לרוב",
        "partly-cloudy": "מעונן חלקית",
        "cloudy": "מעונן",
        "fog": "ערפל",
        "rain": "גשם",
        "snow": "שלג",
        "sleet": "גשם מעורב בשלג",
        "thunder": "רעמים",
        "unknown": "אין מידע על תנאי מזג האוויר",
        "expired": "תוקף התחזית פג",
        "light": "משקעים קלים",
        "heavy": "משקעים כבדים",
        "showers": "ממטרים",
        "night": "לילה",
        "twilight": "דמדומי קוטב",
        "currentNote": "תחזית MET Norway לשעה הנוכחית. אין מדובר במדידה.",
        "missingNote": "אין סמל מזג אוויר מאומת לשעה זו. ייתכן שערכי התחזית המספריים זמינים."
    },
    "fa": {
        "currentCaption": "پیش‌بینی این ساعت",
        "statusCaption": "وضعیت پیش‌بینی",
        "clear": "آسمان صاف",
        "fair": "عمدتاً صاف",
        "partly-cloudy": "نیمه‌ابری",
        "cloudy": "ابری",
        "fog": "مه",
        "rain": "باران",
        "snow": "برف",
        "sleet": "باران و برف",
        "thunder": "رعد",
        "unknown": "شرایط جوی در دسترس نیست",
        "expired": "اعتبار پیش‌بینی پایان یافته",
        "light": "بارش سبک",
        "heavy": "بارش سنگین",
        "showers": "رگبار",
        "night": "شب",
        "twilight": "گرگ‌ومیش قطبی",
        "currentNote": "پیش‌بینی MET Norway برای ساعت جاری است و حاصل اندازه‌گیری نیست.",
        "missingNote": "برای این ساعت نماد جوی تأییدشده‌ای وجود ندارد. ممکن است مقادیر عددی پیش‌بینی در دسترس باشند."
    },
    "ur": {
        "currentCaption": "اس گھنٹے کی پیش گوئی",
        "statusCaption": "پیش گوئی کی صورت حال",
        "clear": "صاف آسمان",
        "fair": "زیادہ تر صاف",
        "partly-cloudy": "جزوی طور پر ابر آلود",
        "cloudy": "ابر آلود",
        "fog": "دھند",
        "rain": "بارش",
        "snow": "برف باری",
        "sleet": "بارش اور برف",
        "thunder": "بادلوں کی گرج",
        "unknown": "موسمی کیفیت دستیاب نہیں",
        "expired": "پیش گوئی کی مدت ختم",
        "light": "ہلکی شدت",
        "heavy": "زیادہ شدت",
        "showers": "وقفے وقفے سے بارش یا برف",
        "night": "رات",
        "twilight": "قطبی شفق",
        "currentNote": "یہ MET Norway کی رواں گھنٹے کی پیش گوئی ہے، پیمائش نہیں۔",
        "missingNote": "اس گھنٹے کے لیے کوئی تصدیق شدہ موسمی علامت نہیں۔ پیش گوئی کے عددی اعداد دستیاب ہو سکتے ہیں۔"
    },
    "hi": {
        "currentCaption": "इस घंटे का पूर्वानुमान",
        "statusCaption": "पूर्वानुमान की स्थिति",
        "clear": "साफ़ आसमान",
        "fair": "अधिकतर साफ़",
        "partly-cloudy": "आंशिक रूप से बादल",
        "cloudy": "बादल छाए हैं",
        "fog": "कोहरा",
        "rain": "बारिश",
        "snow": "बर्फ़बारी",
        "sleet": "बारिश के साथ बर्फ़",
        "thunder": "बादलों की गरज",
        "unknown": "मौसम की स्थिति उपलब्ध नहीं",
        "expired": "पूर्वानुमान की अवधि समाप्त",
        "light": "हल्की तीव्रता",
        "heavy": "तेज़ तीव्रता",
        "showers": "बौछारें",
        "night": "रात",
        "twilight": "ध्रुवीय गोधूलि",
        "currentNote": "यह चालू घंटे के लिए MET Norway का पूर्वानुमान है, माप नहीं।",
        "missingNote": "इस घंटे के लिए कोई सत्यापित मौसम चिह्न उपलब्ध नहीं है। पूर्वानुमान के संख्यात्मक मान उपलब्ध हो सकते हैं।"
    },
    "bn": {
        "currentCaption": "এই ঘণ্টার পূর্বাভাস",
        "statusCaption": "পূর্বাভাসের অবস্থা",
        "clear": "পরিষ্কার আকাশ",
        "fair": "বেশির ভাগ সময় পরিষ্কার",
        "partly-cloudy": "আংশিক মেঘলা",
        "cloudy": "মেঘলা",
        "fog": "কুয়াশা",
        "rain": "বৃষ্টি",
        "snow": "তুষারপাত",
        "sleet": "বৃষ্টি ও তুষার",
        "thunder": "বজ্রধ্বনি",
        "unknown": "আবহাওয়ার বিবরণ নেই",
        "expired": "পূর্বাভাসের মেয়াদ শেষ",
        "light": "হালকা মাত্রা",
        "heavy": "প্রবল মাত্রা",
        "showers": "দফায় দফায় বর্ষণ",
        "night": "রাত",
        "twilight": "মেরু গোধূলি",
        "currentNote": "এটি চলতি ঘণ্টার জন্য MET Norway-এর পূর্বাভাস, সরাসরি পরিমাপ নয়।",
        "missingNote": "এই ঘণ্টার জন্য যাচাই করা আবহাওয়ার প্রতীক নেই। পূর্বাভাসের সংখ্যাগত মান পাওয়া যেতে পারে।"
    },
    "zh-Hans": {
        "currentCaption": "本小时预报",
        "statusCaption": "预报状态",
        "clear": "晴朗",
        "fair": "大致晴朗",
        "partly-cloudy": "局部多云",
        "cloudy": "多云",
        "fog": "雾",
        "rain": "雨",
        "snow": "雪",
        "sleet": "雨夹雪",
        "thunder": "雷鸣",
        "unknown": "暂无天气状况",
        "expired": "预报已过期",
        "light": "强度弱",
        "heavy": "强度大",
        "showers": "阵性降水",
        "night": "夜间",
        "twilight": "极地暮光",
        "currentNote": "这是挪威气象研究所对当前小时的预报，并非实测值。",
        "missingNote": "本小时没有已核实的天气图标，仍可能有数值预报。"
    },
    "zh-Hant": {
        "currentCaption": "本小時預報",
        "statusCaption": "預報狀態",
        "clear": "晴朗",
        "fair": "大致晴朗",
        "partly-cloudy": "局部多雲",
        "cloudy": "多雲",
        "fog": "霧",
        "rain": "雨",
        "snow": "雪",
        "sleet": "雨夾雪",
        "thunder": "雷鳴",
        "unknown": "暫無天氣狀況",
        "expired": "預報已過期",
        "light": "強度弱",
        "heavy": "強度大",
        "showers": "陣性降水",
        "night": "夜間",
        "twilight": "極地曙暮光",
        "currentNote": "這是挪威氣象研究所對當前一小時的預報，並非實測值。",
        "missingNote": "本小時沒有經查核的天氣圖示，仍可能有數值預報。"
    },
    "ja": {
        "currentCaption": "この時間の予報",
        "statusCaption": "予報の状態",
        "clear": "快晴",
        "fair": "おおむね晴れ",
        "partly-cloudy": "晴れ時々曇り",
        "cloudy": "曇り",
        "fog": "霧",
        "rain": "雨",
        "snow": "雪",
        "sleet": "みぞれ",
        "thunder": "雷",
        "unknown": "天気の情報なし",
        "expired": "予報の有効期限切れ",
        "light": "弱い降水",
        "heavy": "強い降水",
        "showers": "にわか雨やにわか雪",
        "night": "夜間",
        "twilight": "極地の薄明",
        "currentNote": "現在の1時間についてのノルウェー気象研究所の予報です。実測値ではありません。",
        "missingNote": "この時間の確認済みの天気記号はありません。数値予報を利用できる場合があります。"
    },
    "ko": {
        "currentCaption": "이번 시간 예보",
        "statusCaption": "예보 상태",
        "clear": "맑음",
        "fair": "대체로 맑음",
        "partly-cloudy": "구름 조금",
        "cloudy": "흐림",
        "fog": "안개",
        "rain": "비",
        "snow": "눈",
        "sleet": "진눈깨비",
        "thunder": "천둥",
        "unknown": "기상 상태 정보 없음",
        "expired": "예보 유효 기간 만료",
        "light": "약한 강수",
        "heavy": "강한 강수",
        "showers": "소나기성 강수",
        "night": "야간",
        "twilight": "극지방의 박명",
        "currentNote": "노르웨이 기상연구소의 이번 시간 예보입니다. 실측값이 아닙니다.",
        "missingNote": "이 시간에 확인된 날씨 기호가 없습니다. 수치 예보는 제공될 수 있습니다."
    },
    "id": {
        "currentCaption": "Prakiraan jam ini",
        "statusCaption": "Status prakiraan",
        "clear": "Cerah",
        "fair": "Sebagian besar cerah",
        "partly-cloudy": "Berawan sebagian",
        "cloudy": "Berawan",
        "fog": "Kabut",
        "rain": "Hujan",
        "snow": "Salju",
        "sleet": "Hujan bercampur salju",
        "thunder": "Guntur",
        "unknown": "Kondisi tidak tersedia",
        "expired": "Prakiraan kedaluwarsa",
        "light": "Intensitas ringan",
        "heavy": "Intensitas tinggi",
        "showers": "Hujan atau salju sesaat",
        "night": "Malam",
        "twilight": "Temaram kutub",
        "currentNote": "Prakiraan MET Norway untuk jam ini, bukan hasil pengukuran.",
        "missingNote": "Tidak ada simbol cuaca terverifikasi untuk jam ini. Angka prakiraan mungkin masih tersedia."
    },
    "ms": {
        "currentCaption": "Ramalan bagi jam ini",
        "statusCaption": "Status ramalan",
        "clear": "Langit cerah",
        "fair": "Kebanyakannya cerah",
        "partly-cloudy": "Separa berawan",
        "cloudy": "Berawan",
        "fog": "Kabus",
        "rain": "Hujan",
        "snow": "Salji",
        "sleet": "Hujan bercampur salji",
        "thunder": "Guruh",
        "unknown": "Keadaan tidak tersedia",
        "expired": "Ramalan tamat tempoh",
        "light": "Keamatan rendah",
        "heavy": "Keamatan tinggi",
        "showers": "Kerpasan berselang",
        "night": "Malam",
        "twilight": "Senja kutub",
        "currentNote": "Ramalan MET Norway bagi jam semasa, bukan ukuran sebenar.",
        "missingNote": "Tiada simbol cuaca yang disahkan untuk jam ini. Nilai angka ramalan mungkin masih tersedia."
    },
    "vi": {
        "currentCaption": "Dự báo trong giờ này",
        "statusCaption": "Trạng thái dự báo",
        "clear": "Trời quang",
        "fair": "Trời ít mây",
        "partly-cloudy": "Có mây rải rác",
        "cloudy": "Nhiều mây",
        "fog": "Sương mù",
        "rain": "Mưa",
        "snow": "Tuyết",
        "sleet": "Mưa lẫn tuyết",
        "thunder": "Sấm",
        "unknown": "Chưa có thông tin thời tiết",
        "expired": "Dự báo đã hết hạn",
        "light": "Cường độ nhẹ",
        "heavy": "Cường độ mạnh",
        "showers": "Mưa hoặc tuyết từng đợt",
        "night": "Ban đêm",
        "twilight": "Chạng vạng vùng cực",
        "currentNote": "Dự báo của MET Norway cho giờ hiện tại, không phải số liệu đo.",
        "missingNote": "Chưa có biểu tượng thời tiết đã xác minh cho giờ này. Các giá trị dự báo bằng số vẫn có thể có."
    },
    "th": {
        "currentCaption": "พยากรณ์ในชั่วโมงนี้",
        "statusCaption": "สถานะพยากรณ์",
        "clear": "ท้องฟ้าแจ่มใส",
        "fair": "แจ่มใสเป็นส่วนใหญ่",
        "partly-cloudy": "มีเมฆบางส่วน",
        "cloudy": "มีเมฆมาก",
        "fog": "หมอก",
        "rain": "ฝน",
        "snow": "หิมะ",
        "sleet": "ฝนปนหิมะ",
        "thunder": "ฟ้าร้อง",
        "unknown": "ไม่มีข้อมูลสภาพอากาศ",
        "expired": "พยากรณ์หมดอายุ",
        "light": "ความแรงเล็กน้อย",
        "heavy": "ความแรงมาก",
        "showers": "ตกเป็นช่วง ๆ",
        "night": "กลางคืน",
        "twilight": "แสงสนธยาขั้วโลก",
        "currentNote": "นี่คือพยากรณ์รายชั่วโมงของ MET Norway ไม่ใช่ค่าที่วัดได้จริง",
        "missingNote": "ไม่มีสัญลักษณ์สภาพอากาศที่ตรวจสอบแล้วสำหรับชั่วโมงนี้ แต่อาจยังมีค่าพยากรณ์เชิงตัวเลข"
    },
    "sw": {
        "currentCaption": "Utabiri wa saa hii",
        "statusCaption": "Hali ya utabiri",
        "clear": "Anga safi",
        "fair": "Anga safi kwa sehemu kubwa",
        "partly-cloudy": "Mawingu kiasi",
        "cloudy": "Mawingu",
        "fog": "Ukungu",
        "rain": "Mvua",
        "snow": "Theluji",
        "sleet": "Mvua iliyochanganyika na theluji",
        "thunder": "Ngurumo",
        "unknown": "Hali haipatikani",
        "expired": "Muda wa utabiri umeisha",
        "light": "Kiwango kidogo",
        "heavy": "Kiwango kikubwa",
        "showers": "Manyunyu ya vipindi",
        "night": "Usiku",
        "twilight": "Mwangaza wa machweo ya ncha za dunia",
        "currentNote": "Utabiri wa MET Norway kwa saa hii, si vipimo halisi.",
        "missingNote": "Hakuna alama ya hali ya hewa iliyothibitishwa kwa saa hii. Thamani za utabiri kwa namba zinaweza kupatikana."
    },
    "ta": {
        "currentCaption": "இந்த மணிநேரத்திற்கான முன்னறிவிப்பு",
        "statusCaption": "முன்னறிவிப்பின் நிலை",
        "clear": "தெளிவான வானம்",
        "fair": "பெரும்பாலும் தெளிவு",
        "partly-cloudy": "ஓரளவு மேகமூட்டம்",
        "cloudy": "மேகமூட்டம்",
        "fog": "மூடுபனி",
        "rain": "மழை",
        "snow": "பனிப்பொழிவு",
        "sleet": "மழையுடன் பனிப்பொழிவு",
        "thunder": "இடி",
        "unknown": "வானிலை விவரம் கிடைக்கவில்லை",
        "expired": "முன்னறிவிப்பின் காலம் முடிந்தது",
        "light": "குறைந்த தீவிரம்",
        "heavy": "அதிக தீவிரம்",
        "showers": "விட்டு விட்டுப் பொழிவு",
        "night": "இரவு",
        "twilight": "துருவ அந்திவெளிச்சம்",
        "currentNote": "இது தற்போதைய மணிநேரத்திற்கான MET Norway முன்னறிவிப்பு; நேரடி அளவீடு அல்ல.",
        "missingNote": "இந்த மணிநேரத்திற்கு உறுதிசெய்யப்பட்ட வானிலைச் சின்னம் இல்லை. முன்னறிவிப்பு எண்கள் கிடைக்கலாம்."
    },
    "te": {
        "currentCaption": "ఈ గంట వాతావరణ సూచన",
        "statusCaption": "సూచన స్థితి",
        "clear": "నిర్మలమైన ఆకాశం",
        "fair": "చాలావరకు నిర్మలం",
        "partly-cloudy": "పాక్షిక మేఘావృతం",
        "cloudy": "మేఘావృతం",
        "fog": "పొగమంచు",
        "rain": "వర్షం",
        "snow": "హిమపాతం",
        "sleet": "మంచుతో కూడిన వర్షం",
        "thunder": "ఉరుములు",
        "unknown": "వాతావరణ సమాచారం అందుబాటులో లేదు",
        "expired": "సూచన గడువు ముగిసింది",
        "light": "తక్కువ తీవ్రత",
        "heavy": "ఎక్కువ తీవ్రత",
        "showers": "విడతలుగా కురవడం",
        "night": "రాత్రి",
        "twilight": "ధ్రువ ప్రాంత సంధ్యాకాంతి",
        "currentNote": "ఇది ప్రస్తుత గంటకు MET Norway ఇచ్చిన సూచన. ఇది ప్రత్యక్ష కొలత కాదు.",
        "missingNote": "ఈ గంటకు ధ్రువీకరించిన వాతావరణ చిహ్నం లేదు. సూచనకు సంబంధించిన సంఖ్యలు అందుబాటులో ఉండవచ్చు."
    },
    "fil": {
        "currentCaption": "Taya para sa oras na ito",
        "statusCaption": "Kalagayan ng taya",
        "clear": "Maaliwalas",
        "fair": "Kadalasang maaliwalas",
        "partly-cloudy": "Bahagyang maulap",
        "cloudy": "Maulap",
        "fog": "Hamog",
        "rain": "Ulan",
        "snow": "Niyebe",
        "sleet": "Ulan na may kasamang niyebe",
        "thunder": "Kulog",
        "unknown": "Walang datos sa lagay ng panahon",
        "expired": "Lampas na sa bisa ang taya",
        "light": "Mahinang pag-ulan o pagniyebe",
        "heavy": "Malakas na pag-ulan o pagniyebe",
        "showers": "Pabugso-bugsong pag-ulan o pagniyebe",
        "night": "Gabi",
        "twilight": "Takipsilim sa rehiyong polar",
        "currentNote": "Taya ng MET Norway para sa kasalukuyang oras. Hindi ito aktuwal na sukat.",
        "missingNote": "Walang napatunayang simbolo ng panahon para sa oras na ito. Maaaring mayroon pa ring numerong datos ng taya."
    }
};
export function weatherMotionText(view, locale) {
    const messages = motionMessages[locale];
    if (view.state !== 'current')
        return { caption: messages.statusCaption, condition: view.state === 'expired' ? messages.expired : messages.unknown, note: messages.missingNote };
    if (locale === 'en')
        return { caption: messages.currentCaption, condition: view.label, note: messages.currentNote };
    const parts = [messages[view.precipitation ?? view.condition]];
    const symbol = view.symbol ?? '';
    if (symbol.startsWith('light'))
        parts.push(messages.light);
    if (symbol.startsWith('heavy'))
        parts.push(messages.heavy);
    if (symbol.includes('showers'))
        parts.push(messages.showers);
    if (view.condition === 'thunder' && view.precipitation !== null)
        parts.push(messages.thunder);
    if (view.light === 'night' || view.light === 'twilight')
        parts.push(messages[view.light]);
    return { caption: messages.currentCaption, condition: parts.join(' · '), note: messages.currentNote };
}
function renderMotion(element, view) {
    const copy = document.createElement('span');
    copy.className = 'weather-motion-copy';
    const text = weatherMotionText(view, motionLocale());
    const caption = document.createElement('small');
    caption.textContent = text.caption;
    const label = document.createElement('strong');
    label.textContent = text.condition;
    copy.append(caption, label);
    element.replaceChildren(graphic(view), copy);
    element.dataset.condition = view.condition;
    element.dataset.state = view.state;
    element.dataset.light = view.light;
    element.dataset.active = 'false';
    element.title = text.note;
}
export function updateWeatherMotion(element, card, now = Date.now()) {
    initialize();
    const view = weatherPresentation(card, now), key = JSON.stringify([view.state, view.symbol, motionLocale()]), previous = mounted.get(element);
    if (previous?.key !== key)
        renderMotion(element, view);
    mounted.set(element, { card, key });
    schedule();
}
export function weatherMotionNode(card, now = Date.now(), compact = false) {
    const element = document.createElement('span');
    element.className = 'weather-motion' + (compact ? ' weather-motion-compact' : '');
    updateWeatherMotion(element, card, now);
    return element;
}
