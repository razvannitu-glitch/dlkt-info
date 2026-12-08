import { editionPlaceSearch, validNewsNeighborhood } from './local-edition-area.js';
import { initializeCountryLanguage } from './i18n-country-hint.js';
import { initializeCurrentCity, coarseLocationRequest } from './local-startup.js';
import { localCardNode } from './local-card-node.js';
import { localDiscovery, cardInterest } from './local-discovery.js';
import { contextPhotoNode } from './card-photo-browser.js';
import { object, validCity, validLocalSnapshot, currentLocalSnapshot, localCoverageNotes } from './local-contracts.js';
import { localCoverageReading, localDiscoveryLabel } from './local-presentation.js';
import { readLocalMemory, writeLocalMemory, compareLocal } from './local-memory.js';
import { cityLabel, countryLabel, getLocale, translate } from './i18n-browser.js';
const placeCopy = {
    'en': {
        placeholder: "City or city / neighborhood",
        hint: "Type a city or city / neighborhood, then choose a result.",
        results: "Matching cities",
        locate: "Use my location",
        nearby: "Choose a nearby city. Proximity does not establish your address.",
        waiting: "Waiting for location permission…",
        denied: "Location permission was declined. Search for your city.",
        timedOut: "Location request timed out. Search for your city.",
        unavailable: "Location unavailable. Search for your city.",
        imprecise: "The position is old or too imprecise. Choose your city manually.",
        privacy: "Location is optional. DLKT receives rounded coordinates once to suggest nearby cities. They are not saved as your address or sent to a geocoding provider. You choose the city. Forecasts use its centre.",
        directory: "GeoNames lists larger cities and capitals. Smaller places may be missing.",
    },
    'ro': {
        placeholder: "Oraș / cartier (opțional)",
        hint: "Scrie numele orașului. Poți adăuga / cartier înainte de a alege un rezultat.",
        results: "Orașe găsite",
        locate: "Folosește locația mea",
        nearby: "Alege un oraș din apropiere. Distanța nu îți stabilește adresa.",
        waiting: "Se așteaptă permisiunea de localizare…",
        denied: "Accesul la locație a fost refuzat. Caută orașul manual.",
        timedOut: "Timpul de localizare a expirat. Caută orașul manual.",
        unavailable: "Locația nu este disponibilă. Caută orașul manual.",
        imprecise: "Poziția este veche sau prea imprecisă. Alege orașul manual.",
        privacy: "Localizarea este opțională. DLKT primește o singură dată coordonate rotunjite pentru a sugera orașe apropiate. Nu le salvează ca adresă și nu le trimite unui serviciu de geocodare. Tu alegi orașul. Prognoza folosește centrul acestuia.",
        directory: "GeoNames include orașe mari și capitale. Localitățile mai mici pot lipsi.",
    },
    'fr': {
        placeholder: "Ville ou ville / quartier",
        hint: "Saisissez une ville ou une ville / un quartier, puis choisissez un résultat.",
        results: "Villes trouvées",
        locate: "Utiliser ma position",
        nearby: "Choisissez une ville proche. La proximité ne détermine pas votre adresse.",
        waiting: "En attente de l’autorisation de localisation…",
        denied: "Localisation refusée. Recherchez votre ville.",
        timedOut: "Le délai de localisation a expiré. Recherchez votre ville.",
        unavailable: "Position indisponible. Recherchez votre ville.",
        imprecise: "Position trop ancienne ou imprécise. Choisissez votre ville manuellement.",
        privacy: "La localisation est facultative. DLKT reçoit une fois des coordonnées arrondies pour suggérer des villes proches. Elles ne sont ni enregistrées comme adresse ni transmises à un service de géocodage. Vous choisissez la ville. La météo utilise son centre.",
        directory: "GeoNames répertorie les grandes villes et les capitales. Des petites localités peuvent manquer.",
    },
    'it': {
        placeholder: "Città o città / quartiere",
        hint: "Scrivi la città o la città / il quartiere, poi scegli un risultato.",
        results: "Città trovate",
        locate: "Usa la mia posizione",
        nearby: "Scegli una città vicina. La vicinanza non determina il tuo indirizzo.",
        waiting: "In attesa del permesso di localizzazione…",
        denied: "Accesso alla posizione negato. Cerca la tua città.",
        timedOut: "Tempo per la localizzazione scaduto. Cerca la tua città.",
        unavailable: "Posizione non disponibile. Cerca la tua città.",
        imprecise: "Posizione vecchia o troppo imprecisa. Scegli la città manualmente.",
        privacy: "La posizione è facoltativa. DLKT riceve una volta le coordinate arrotondate per suggerire città vicine. Non le salva come indirizzo né le invia a un servizio di geocodifica. Scegli tu la città. Le previsioni usano il suo centro.",
        directory: "GeoNames elenca le città maggiori e le capitali. Le località più piccole possono mancare.",
    },
    'es': {
        placeholder: "Ciudad o ciudad / barrio",
        hint: "Escribe la ciudad o la ciudad / el barrio y elige un resultado.",
        results: "Ciudades encontradas",
        locate: "Usar mi ubicación",
        nearby: "Elige una ciudad cercana. La proximidad no determina tu dirección.",
        waiting: "Esperando permiso de ubicación…",
        denied: "Se denegó el permiso de ubicación. Busca tu ciudad.",
        timedOut: "Se agotó el tiempo de localización. Busca tu ciudad.",
        unavailable: "Ubicación no disponible. Busca tu ciudad.",
        imprecise: "La posición es antigua o poco precisa. Elige la ciudad manualmente.",
        privacy: "La ubicación es opcional. DLKT recibe una sola vez coordenadas redondeadas para sugerir ciudades cercanas. No las guarda como dirección ni las envía a un servicio de geocodificación. Tú eliges la ciudad. El pronóstico usa su centro.",
        directory: "GeoNames incluye ciudades grandes y capitales. Pueden faltar localidades pequeñas.",
    },
    'pt': {
        placeholder: "Cidade ou cidade / bairro",
        hint: "Escreva a cidade ou a cidade / o bairro e escolha um resultado.",
        results: "Cidades encontradas",
        locate: "Usar a minha localização",
        nearby: "Escolha uma cidade próxima. A proximidade não determina a sua morada.",
        waiting: "A aguardar autorização de localização…",
        denied: "Autorização de localização recusada. Pesquise a sua cidade.",
        timedOut: "O pedido de localização expirou. Pesquise a sua cidade.",
        unavailable: "Localização indisponível. Pesquise a sua cidade.",
        imprecise: "A posição é antiga ou pouco precisa. Escolha a cidade manualmente.",
        privacy: "A localização é opcional. A DLKT recebe uma vez coordenadas arredondadas para sugerir cidades próximas. Não as guarda como morada nem as envia a serviços de geocodificação. A cidade é escolhida por si. A previsão usa o centro da cidade.",
        directory: "O GeoNames inclui cidades maiores e capitais. Algumas localidades mais pequenas podem faltar.",
    },
    'de': {
        placeholder: "Stadt oder Stadt / Stadtteil",
        hint: "Gib die Stadt oder Stadt / Stadtteil ein und wähle einen Treffer.",
        results: "Gefundene Städte",
        locate: "Meinen Standort verwenden",
        nearby: "Wähle eine Stadt in der Nähe. Die Entfernung bestimmt nicht deine Adresse.",
        waiting: "Warten auf Standortfreigabe…",
        denied: "Standortfreigabe abgelehnt. Suche nach deiner Stadt.",
        timedOut: "Zeit für die Standortabfrage abgelaufen. Suche nach deiner Stadt.",
        unavailable: "Standort nicht verfügbar. Suche nach deiner Stadt.",
        imprecise: "Die Position ist veraltet oder zu ungenau. Wähle die Stadt selbst.",
        privacy: "Die Standortfreigabe ist freiwillig. DLKT erhält einmal gerundete Koordinaten für Vorschläge in der Nähe. Sie werden weder als Adresse gespeichert noch an einen Geokodierungsdienst gesendet. Du wählst die Stadt. Vorhersagen beziehen sich auf ihr Zentrum.",
        directory: "GeoNames führt größere Städte und Hauptstädte. Kleinere Orte können fehlen.",
    },
    'nl': {
        placeholder: "Stad of stad / wijk",
        hint: "Typ de stad of stad / wijk en kies een resultaat.",
        results: "Gevonden steden",
        locate: "Mijn locatie gebruiken",
        nearby: "Kies een stad in de buurt. Nabijheid bepaalt je adres niet.",
        waiting: "Wachten op toestemming voor locatie…",
        denied: "Locatietoegang geweigerd. Zoek je stad.",
        timedOut: "Het locatieverzoek is verlopen. Zoek je stad.",
        unavailable: "Locatie niet beschikbaar. Zoek je stad.",
        imprecise: "De positie is verouderd of te onnauwkeurig. Kies je stad handmatig.",
        privacy: "Locatie delen is optioneel. DLKT ontvangt één keer afgeronde coördinaten om steden in de buurt voor te stellen. Ze worden niet als adres opgeslagen of naar een geocodeerdienst gestuurd. Jij kiest de stad. De weersverwachting gebruikt het stadscentrum.",
        directory: "GeoNames bevat grotere steden en hoofdsteden. Kleinere plaatsen kunnen ontbreken.",
    },
    'pl': {
        placeholder: "Miasto lub miasto / dzielnica",
        hint: "Wpisz miasto lub miasto / dzielnicę i wybierz wynik.",
        results: "Znalezione miasta",
        locate: "Użyj mojej lokalizacji",
        nearby: "Wybierz miasto w pobliżu. Odległość nie wskazuje Twojego adresu.",
        waiting: "Oczekiwanie na zgodę na lokalizację…",
        denied: "Odmówiono dostępu do lokalizacji. Wyszukaj miasto.",
        timedOut: "Upłynął czas ustalania lokalizacji. Wyszukaj miasto.",
        unavailable: "Lokalizacja niedostępna. Wyszukaj miasto.",
        imprecise: "Pozycja jest nieaktualna lub niedokładna. Wybierz miasto ręcznie.",
        privacy: "Lokalizacja jest opcjonalna. DLKT jednorazowo otrzymuje zaokrąglone współrzędne, aby zaproponować pobliskie miasta. Nie zapisuje ich jako adresu ani nie wysyła do usługi geokodowania. Ty wybierasz miasto. Prognoza dotyczy jego centrum.",
        directory: "GeoNames obejmuje większe miasta i stolice. Mniejszych miejscowości może brakować.",
    },
    'tr': {
        placeholder: "Şehir veya şehir / mahalle",
        hint: "Şehri ya da şehir / mahalle yazıp bir sonuç seçin.",
        results: "Bulunan şehirler",
        locate: "Konumumu kullan",
        nearby: "Yakındaki bir şehri seçin. Yakınlık adresinizi belirlemez.",
        waiting: "Konum izni bekleniyor…",
        denied: "Konum izni reddedildi. Şehrinizi arayın.",
        timedOut: "Konum isteği zaman aşımına uğradı. Şehrinizi arayın.",
        unavailable: "Konum kullanılamıyor. Şehrinizi arayın.",
        imprecise: "Konum eski veya yeterince hassas değil. Şehrinizi kendiniz seçin.",
        privacy: "Konum isteğe bağlıdır. DLKT, yakın şehirleri önermek için yuvarlanmış koordinatları bir kez alır. Bunları adresiniz olarak kaydetmez veya bir coğrafi kodlama hizmetine göndermez. Şehri siz seçersiniz. Hava tahmini şehir merkezini esas alır.",
        directory: "GeoNames büyük şehirleri ve başkentleri listeler. Küçük yerleşimler eksik olabilir.",
    },
    'ru': {
        placeholder: "Город или город / район",
        hint: "Введите город или город / район и выберите результат.",
        results: "Найденные города",
        locate: "Определить моё местоположение",
        nearby: "Выберите ближайший город. Расстояние не определяет ваш адрес.",
        waiting: "Ожидается разрешение на определение местоположения…",
        denied: "Доступ к местоположению отклонён. Найдите город вручную.",
        timedOut: "Время запроса истекло. Найдите город вручную.",
        unavailable: "Местоположение недоступно. Найдите город вручную.",
        imprecise: "Позиция устарела или недостаточно точна. Выберите город вручную.",
        privacy: "Передавать местоположение необязательно. DLKT один раз получает округлённые координаты, чтобы предложить города поблизости. Они не сохраняются как адрес и не передаются службе геокодирования. Город выбираете вы. Прогноз погоды относится к его центру.",
        directory: "В GeoNames указаны крупные города и столицы. Небольших населённых пунктов может не быть.",
    },
    'uk': {
        placeholder: "Місто або місто / район",
        hint: "Введіть місто або місто / район і виберіть результат.",
        results: "Знайдені міста",
        locate: "Використати моє місцезнаходження",
        nearby: "Виберіть місто поблизу. Відстань не визначає вашу адресу.",
        waiting: "Очікуємо дозволу на визначення місцезнаходження…",
        denied: "Доступ до місцезнаходження відхилено. Знайдіть місто вручну.",
        timedOut: "Час запиту вичерпано. Знайдіть місто вручну.",
        unavailable: "Місцезнаходження недоступне. Знайдіть місто вручну.",
        imprecise: "Дані застаріли або недостатньо точні. Виберіть місто вручну.",
        privacy: "Передавати місцезнаходження необов’язково. DLKT один раз отримує округлені координати, щоб запропонувати міста поблизу. Вони не зберігаються як адреса й не передаються службі геокодування. Місто обираєте ви. Прогноз погоди стосується його центру.",
        directory: "GeoNames містить великі міста та столиці. Деяких невеликих населених пунктів може не бути.",
    },
    'ar': {
        placeholder: "مدينة أو مدينة / حي",
        hint: "اكتب المدينة أو المدينة / الحي ثم اختر إحدى النتائج.",
        results: "المدن المطابقة",
        locate: "استخدم موقعي",
        nearby: "اختر مدينة قريبة. القرب لا يحدد عنوانك.",
        waiting: "بانتظار إذن استخدام الموقع…",
        denied: "رُفض إذن الموقع. ابحث عن مدينتك.",
        timedOut: "انتهت مهلة تحديد الموقع. ابحث عن مدينتك.",
        unavailable: "الموقع غير متاح. ابحث عن مدينتك.",
        imprecise: "الموقع قديم أو غير دقيق بما يكفي. اختر مدينتك يدويًا.",
        privacy: "مشاركة الموقع اختيارية. يتلقى DLKT إحداثيات مقرّبة مرة واحدة لاقتراح مدن قريبة. لا يحفظها كعنوان لك ولا يرسلها إلى خدمة ترميز جغرافي. أنت تختار المدينة، ويستند توقع الطقس إلى مركزها.",
        directory: "يسرد GeoNames المدن الكبرى والعواصم. وقد تغيب بعض البلدات الصغيرة.",
    },
    'he': {
        placeholder: "עיר או עיר / שכונה",
        hint: "הקלידו עיר או עיר / שכונה ובחרו תוצאה.",
        results: "ערים שנמצאו",
        locate: "שימוש במיקום שלי",
        nearby: "בחרו עיר סמוכה. הקרבה אינה קובעת את כתובתכם.",
        waiting: "בהמתנה לאישור גישה למיקום…",
        denied: "הגישה למיקום נדחתה. חפשו את העיר.",
        timedOut: "תם הזמן לאיתור המיקום. חפשו את העיר.",
        unavailable: "המיקום אינו זמין. חפשו את העיר.",
        imprecise: "המיקום ישן או לא מדויק מספיק. בחרו עיר באופן ידני.",
        privacy: "שיתוף המיקום הוא רשות. DLKT מקבל פעם אחת קואורדינטות מעוגלות כדי להציע ערים סמוכות. הן אינן נשמרות ככתובת ואינן נשלחות לשירות קידוד גאוגרפי. אתם בוחרים את העיר. התחזית מתייחסת למרכזה.",
        directory: "GeoNames כולל ערים גדולות וערי בירה. ייתכן שיישובים קטנים חסרים.",
    },
    'fa': {
        placeholder: "شهر یا شهر / محله",
        hint: "شهر یا شهر / محله را بنویسید و یک نتیجه را انتخاب کنید.",
        results: "شهرهای یافت‌شده",
        locate: "استفاده از موقعیت من",
        nearby: "یک شهر نزدیک را انتخاب کنید. نزدیکی، نشانی شما را تعیین نمی‌کند.",
        waiting: "در انتظار اجازه دسترسی به موقعیت…",
        denied: "اجازه دسترسی به موقعیت داده نشد. شهرتان را جست‌وجو کنید.",
        timedOut: "مهلت مکان‌یابی پایان یافت. شهرتان را جست‌وجو کنید.",
        unavailable: "موقعیت در دسترس نیست. شهرتان را جست‌وجو کنید.",
        imprecise: "موقعیت قدیمی یا کم‌دقت است. شهر را دستی انتخاب کنید.",
        privacy: "اشتراک موقعیت اختیاری است. DLKT فقط یک‌بار مختصات گرد‌شده را برای پیشنهاد شهرهای نزدیک دریافت می‌کند. آن را به‌عنوان نشانی ذخیره نمی‌کند یا به سرویس کدگذاری جغرافیایی نمی‌فرستد. شهر را شما انتخاب می‌کنید. پیش‌بینی هوا برای مرکز آن است.",
        directory: "GeoNames شهرهای بزرگ و پایتخت‌ها را فهرست می‌کند. ممکن است مکان‌های کوچک‌تر در آن نباشند.",
    },
    'ur': {
        placeholder: "شہر یا شہر / محلہ",
        hint: "شہر یا شہر / محلہ لکھیں اور نتیجہ منتخب کریں۔",
        results: "ملنے والے شہر",
        locate: "میرا مقام استعمال کریں",
        nearby: "قریبی شہر منتخب کریں۔ قربت سے آپ کا پتہ متعین نہیں ہوتا۔",
        waiting: "مقام کی اجازت کا انتظار ہے…",
        denied: "مقام کی اجازت نہیں ملی۔ اپنا شہر تلاش کریں۔",
        timedOut: "مقام معلوم کرنے کا وقت ختم ہو گیا۔ اپنا شہر تلاش کریں۔",
        unavailable: "مقام دستیاب نہیں۔ اپنا شہر تلاش کریں۔",
        imprecise: "مقام پرانا یا غیر واضح ہے۔ شہر خود منتخب کریں۔",
        privacy: "مقام دینا اختیاری ہے۔ قریبی شہر تجویز کرنے کے لیے DLKT کو ایک بار گول کیے ہوئے جغرافیائی نقاط ملتے ہیں۔ یہ آپ کے پتے کے طور پر محفوظ نہیں کیے جاتے اور نہ جیوکوڈنگ سروس کو بھیجے جاتے ہیں۔ شہر آپ منتخب کرتے ہیں۔ موسم کی پیش گوئی اس کے مرکز کے لیے ہوتی ہے۔",
        directory: "GeoNames میں بڑے شہر اور دارالحکومت درج ہیں۔ چھوٹی آبادیاں فہرست سے غائب ہو سکتی ہیں۔",
    },
    'hi': {
        placeholder: "शहर या शहर / मोहल्ला",
        hint: "शहर या शहर / मोहल्ला लिखें और कोई नतीजा चुनें।",
        results: "मिलते-जुलते शहर",
        locate: "मेरी लोकेशन इस्तेमाल करें",
        nearby: "पास का कोई शहर चुनें। नज़दीकी से आपका पता तय नहीं होता।",
        waiting: "लोकेशन की अनुमति का इंतज़ार है…",
        denied: "लोकेशन की अनुमति नहीं मिली। अपना शहर खोजें।",
        timedOut: "लोकेशन अनुरोध का समय खत्म हो गया। अपना शहर खोजें।",
        unavailable: "लोकेशन उपलब्ध नहीं है। अपना शहर खोजें।",
        imprecise: "लोकेशन पुरानी है या पर्याप्त सटीक नहीं है। शहर स्वयं चुनें।",
        privacy: "लोकेशन साझा करना वैकल्पिक है। पास के शहर सुझाने के लिए DLKT को एक बार मोटे तौर पर तय किए गए निर्देशांक मिलते हैं। इन्हें आपके पते के रूप में नहीं सहेजा जाता और किसी जियोकोडिंग सेवा को नहीं भेजा जाता। शहर आप चुनते हैं। मौसम का पूर्वानुमान उसके केंद्र पर आधारित है।",
        directory: "GeoNames में बड़े शहर और राजधानियाँ हैं। छोटी बस्तियाँ सूची से छूट सकती हैं।",
    },
    'bn': {
        placeholder: "শহর অথবা শহর / পাড়া",
        hint: "শহর বা শহর / পাড়া লিখে একটি ফলাফল বেছে নিন।",
        results: "মিলে যাওয়া শহর",
        locate: "আমার অবস্থান ব্যবহার করুন",
        nearby: "কাছের একটি শহর বেছে নিন। নৈকট্য আপনার ঠিকানা নির্ধারণ করে না।",
        waiting: "অবস্থান ব্যবহারের অনুমতির অপেক্ষায়…",
        denied: "অবস্থান ব্যবহারের অনুমতি মেলেনি। শহর খুঁজুন।",
        timedOut: "অবস্থান জানার সময় পেরিয়ে গেছে। শহর খুঁজুন।",
        unavailable: "অবস্থান পাওয়া যাচ্ছে না। শহর খুঁজুন।",
        imprecise: "অবস্থানের তথ্য পুরোনো বা যথেষ্ট নির্ভুল নয়। নিজে শহর বেছে নিন।",
        privacy: "অবস্থান জানানো ঐচ্ছিক। কাছের শহর দেখাতে DLKT একবার আনুমানিক স্থানাঙ্ক পায়। সেগুলো ঠিকানা হিসেবে সংরক্ষণ করে না বা জিওকোডিং পরিষেবায় পাঠায় না। শহর আপনি বেছে নেন। আবহাওয়ার পূর্বাভাস শহরের কেন্দ্রের জন্য।",
        directory: "GeoNames-এ বড় শহর ও রাজধানীর তালিকা আছে। ছোট জনপদ বাদ পড়তে পারে।",
    },
    'zh-Hans': {
        placeholder: "城市或城市 / 街区",
        hint: "输入城市或城市 / 街区，再从结果中选择。",
        results: "匹配的城市",
        locate: "使用我的位置",
        nearby: "请选择附近的城市。距离远近不能确定您的地址。",
        waiting: "正在等待定位授权…",
        denied: "定位权限被拒绝。请搜索您的城市。",
        timedOut: "定位请求超时。请搜索您的城市。",
        unavailable: "无法获取位置。请搜索您的城市。",
        imprecise: "位置数据已过时或精度不足。请手动选择城市。",
        privacy: "您可自行决定是否使用定位。DLKT 仅接收一次经过取整的坐标，用于推荐附近城市。坐标不会保存为您的地址，也不会发给地理编码服务。城市由您选择，天气预报以市中心为准。",
        directory: "GeoNames 收录较大城市和首都。部分较小的居民点可能未被收录。",
    },
    'zh-Hant': {
        placeholder: "城市或城市 / 街區",
        hint: "輸入城市或城市 / 街區，再從結果中選擇。",
        results: "符合的城市",
        locate: "使用我的位置",
        nearby: "請選擇附近的城市。距離遠近不能確定您的地址。",
        waiting: "正在等待定位授權…",
        denied: "定位權限遭拒。請搜尋您的城市。",
        timedOut: "定位要求逾時。請搜尋您的城市。",
        unavailable: "無法取得位置。請搜尋您的城市。",
        imprecise: "位置資料已過時或精確度不足。請手動選擇城市。",
        privacy: "您可自行決定是否使用定位。DLKT 僅接收一次經過四捨五入的座標，用來推薦附近城市。座標不會儲存為您的地址，也不會傳給地理編碼服務。城市由您選擇，天氣預報以市中心為準。",
        directory: "GeoNames 收錄較大城市和首都。部分較小的聚落可能未收錄。",
    },
    'ja': {
        placeholder: "都市名、または都市名 / 地区名",
        hint: "都市名、または都市名 / 地区名を入力し、候補から選んでください。",
        results: "候補の都市",
        locate: "現在地を使う",
        nearby: "近くの都市を選んでください。距離から住所を特定することはありません。",
        waiting: "位置情報の利用許可を待っています…",
        denied: "位置情報の利用が許可されませんでした。都市名で検索してください。",
        timedOut: "位置情報の取得がタイムアウトしました。都市名で検索してください。",
        unavailable: "位置情報を取得できません。都市名で検索してください。",
        imprecise: "位置情報が古いか、精度が足りません。都市を手動で選んでください。",
        privacy: "位置情報の利用は任意です。近くの都市を提案するため、DLKT は丸めた座標を一度だけ受け取ります。住所として保存したり、ジオコーディングサービスに送ったりしません。都市はご自身で選択し、天気予報にはその中心部を使います。",
        directory: "GeoNames には主要都市と首都が収録されています。小さな町が見つからない場合があります。",
    },
    'ko': {
        placeholder: "도시 또는 도시 / 동네",
        hint: "도시 또는 도시 / 동네를 입력한 뒤 결과를 선택하세요.",
        results: "검색된 도시",
        locate: "내 위치 사용",
        nearby: "가까운 도시를 선택하세요. 거리가 가깝다고 주소가 정해지는 것은 아닙니다.",
        waiting: "위치 권한을 기다리는 중…",
        denied: "위치 권한이 거부되었습니다. 도시를 검색하세요.",
        timedOut: "위치 요청 시간이 초과되었습니다. 도시를 검색하세요.",
        unavailable: "위치를 확인할 수 없습니다. 도시를 검색하세요.",
        imprecise: "위치 정보가 오래되었거나 정확도가 낮습니다. 도시를 직접 선택하세요.",
        privacy: "위치 제공은 선택 사항입니다. DLKT는 인근 도시를 제안하기 위해 반올림한 좌표를 한 번만 받습니다. 주소로 저장하거나 지오코딩 서비스로 보내지 않습니다. 도시는 직접 선택하며, 일기예보는 도심을 기준으로 합니다.",
        directory: "GeoNames에는 주요 도시와 수도가 수록됩니다. 작은 지역은 빠질 수 있습니다.",
    },
    'id': {
        placeholder: "Kota atau kota / lingkungan",
        hint: "Ketik kota atau kota / lingkungan, lalu pilih hasilnya.",
        results: "Kota yang cocok",
        locate: "Gunakan lokasi saya",
        nearby: "Pilih kota terdekat. Jarak tidak menentukan alamat Anda.",
        waiting: "Menunggu izin lokasi…",
        denied: "Izin lokasi ditolak. Cari kota Anda.",
        timedOut: "Permintaan lokasi kehabisan waktu. Cari kota Anda.",
        unavailable: "Lokasi tidak tersedia. Cari kota Anda.",
        imprecise: "Posisi sudah lama atau kurang akurat. Pilih kota secara manual.",
        privacy: "Berbagi lokasi bersifat opsional. DLKT menerima koordinat yang dibulatkan satu kali untuk menyarankan kota sekitar. Koordinat tidak disimpan sebagai alamat atau dikirim ke layanan geokode. Anda memilih kotanya. Prakiraan cuaca memakai pusat kota.",
        directory: "GeoNames memuat kota besar dan ibu kota. Tempat yang lebih kecil mungkin tidak tercantum.",
    },
    'ms': {
        placeholder: "Bandar atau bandar / kawasan",
        hint: "Taip bandar atau bandar / kawasan, kemudian pilih hasilnya.",
        results: "Bandar yang sepadan",
        locate: "Gunakan lokasi saya",
        nearby: "Pilih bandar berdekatan. Jarak tidak menentukan alamat anda.",
        waiting: "Menunggu kebenaran lokasi…",
        denied: "Kebenaran lokasi ditolak. Cari bandar anda.",
        timedOut: "Permintaan lokasi tamat masa. Cari bandar anda.",
        unavailable: "Lokasi tidak tersedia. Cari bandar anda.",
        imprecise: "Kedudukan sudah lama atau kurang tepat. Pilih bandar secara manual.",
        privacy: "Perkongsian lokasi adalah pilihan. DLKT menerima koordinat yang dibundarkan sekali untuk mencadangkan bandar berdekatan. Koordinat tidak disimpan sebagai alamat atau dihantar kepada perkhidmatan geokod. Anda memilih bandar. Ramalan cuaca menggunakan pusat bandar itu.",
        directory: "GeoNames menyenaraikan bandar besar dan ibu negara. Tempat yang lebih kecil mungkin tiada dalam senarai.",
    },
    'vi': {
        placeholder: "Thành phố hoặc thành phố / khu phố",
        hint: "Nhập thành phố hoặc thành phố / khu phố rồi chọn một kết quả.",
        results: "Thành phố phù hợp",
        locate: "Dùng vị trí của tôi",
        nearby: "Chọn một thành phố gần đây. Khoảng cách không xác định địa chỉ của bạn.",
        waiting: "Đang chờ quyền truy cập vị trí…",
        denied: "Quyền truy cập vị trí đã bị từ chối. Hãy tìm thành phố.",
        timedOut: "Yêu cầu vị trí đã hết thời gian chờ. Hãy tìm thành phố.",
        unavailable: "Không có dữ liệu vị trí. Hãy tìm thành phố.",
        imprecise: "Vị trí đã cũ hoặc chưa đủ chính xác. Hãy chọn thành phố thủ công.",
        privacy: "Chia sẻ vị trí là tùy chọn. DLKT nhận tọa độ đã làm tròn một lần để gợi ý các thành phố lân cận. Tọa độ không được lưu làm địa chỉ hay gửi đến dịch vụ mã hóa địa lý. Bạn chọn thành phố. Dự báo thời tiết dùng vị trí trung tâm thành phố.",
        directory: "GeoNames liệt kê các thành phố lớn và thủ đô. Một số địa phương nhỏ có thể không có trong danh sách.",
    },
    'th': {
        placeholder: "เมือง หรือ เมือง / ย่าน",
        hint: "พิมพ์ชื่อเมือง หรือ เมือง / ย่าน แล้วเลือกจากผลการค้นหา",
        results: "เมืองที่ตรงกัน",
        locate: "ใช้ตำแหน่งของฉัน",
        nearby: "เลือกเมืองใกล้เคียง ระยะทางไม่ได้ระบุที่อยู่ของคุณ",
        waiting: "กำลังรออนุญาตให้เข้าถึงตำแหน่ง…",
        denied: "ไม่ได้รับอนุญาตให้เข้าถึงตำแหน่ง กรุณาค้นหาเมือง",
        timedOut: "คำขอตำแหน่งหมดเวลา กรุณาค้นหาเมือง",
        unavailable: "ไม่สามารถระบุตำแหน่งได้ กรุณาค้นหาเมือง",
        imprecise: "ตำแหน่งเก่าหรือไม่แม่นยำพอ กรุณาเลือกเมืองเอง",
        privacy: "การแชร์ตำแหน่งเป็นทางเลือก DLKT รับพิกัดที่ปัดเศษเพียงครั้งเดียวเพื่อแนะนำเมืองใกล้เคียง พิกัดจะไม่ถูกบันทึกเป็นที่อยู่หรือส่งไปยังบริการแปลงที่อยู่เป็นพิกัด คุณเลือกเมืองเอง พยากรณ์อากาศอ้างอิงใจกลางเมืองนั้น",
        directory: "GeoNames แสดงเมืองใหญ่และเมืองหลวง บางชุมชนขนาดเล็กอาจไม่อยู่ในรายการ",
    },
    'sw': {
        placeholder: "Jiji au jiji / mtaa",
        hint: "Andika jiji au jiji / mtaa kisha uchague tokeo.",
        results: "Majiji yaliyopatikana",
        locate: "Tumia eneo langu",
        nearby: "Chagua jiji la karibu. Ukaribu hauamui anwani yako.",
        waiting: "Inasubiri ruhusa ya kutumia eneo…",
        denied: "Ruhusa ya kutumia eneo imekataliwa. Tafuta jiji lako.",
        timedOut: "Muda wa kutafuta eneo umeisha. Tafuta jiji lako.",
        unavailable: "Eneo halipatikani. Tafuta jiji lako.",
        imprecise: "Taarifa ya eneo ni ya zamani au si sahihi vya kutosha. Chagua jiji mwenyewe.",
        privacy: "Kushiriki eneo ni hiari. DLKT hupokea mara moja viwianishi vilivyokadiriwa ili kupendekeza majiji ya karibu. Havihifadhiwi kama anwani yako wala kutumwa kwa huduma ya usimbaji wa maeneo. Unachagua jiji. Utabiri wa hali ya hewa hutumia kitovu chake.",
        directory: "GeoNames huorodhesha majiji makubwa na miji mikuu. Baadhi ya makazi madogo yanaweza kukosekana.",
    },
    'ta': {
        placeholder: "நகரம் அல்லது நகரம் / பகுதி",
        hint: "நகரம் அல்லது நகரம் / பகுதி என உள்ளிட்டு ஒரு முடிவைத் தேர்வு செய்யுங்கள்.",
        results: "பொருந்தும் நகரங்கள்",
        locate: "என் இருப்பிடத்தைப் பயன்படுத்து",
        nearby: "அருகிலுள்ள நகரத்தைத் தேர்வு செய்யுங்கள். அருகாமை உங்கள் முகவரியை உறுதிசெய்யாது.",
        waiting: "இருப்பிட அனுமதிக்காகக் காத்திருக்கிறது…",
        denied: "இருப்பிட அனுமதி மறுக்கப்பட்டது. நகரத்தைத் தேடுங்கள்.",
        timedOut: "இருப்பிடக் கோரிக்கைக்கான நேரம் முடிந்தது. நகரத்தைத் தேடுங்கள்.",
        unavailable: "இருப்பிடம் கிடைக்கவில்லை. நகரத்தைத் தேடுங்கள்.",
        imprecise: "இருப்பிடம் பழையது அல்லது போதிய துல்லியமில்லை. நகரத்தை நீங்களே தேர்வு செய்யுங்கள்.",
        privacy: "இருப்பிடத்தைப் பகிர்வது விருப்பத்துக்குரியது. அருகிலுள்ள நகரங்களைப் பரிந்துரைக்க DLKT ஒரு முறை மட்டும் தோராயமாக்கிய ஆயங்களைப் பெறுகிறது. அவற்றை முகவரியாகச் சேமிப்பதோ புவிக்குறியீட்டுச் சேவைக்கு அனுப்புவதோ இல்லை. நகரத்தை நீங்கள் தேர்ந்தெடுக்கிறீர்கள். வானிலை முன்னறிவிப்பு அதன் மையத்தைப் பயன்படுத்துகிறது.",
        directory: "GeoNames பெரிய நகரங்களையும் தலைநகரங்களையும் பட்டியலிடுகிறது. சிறிய ஊர்கள் விடுபட்டிருக்கலாம்.",
    },
    'te': {
        placeholder: "నగరం లేదా నగరం / పరిసరం",
        hint: "నగరం లేదా నగరం / పరిసరం నమోదు చేసి ఫలితాన్ని ఎంచుకోండి.",
        results: "సరిపోలిన నగరాలు",
        locate: "నా స్థానాన్ని ఉపయోగించు",
        nearby: "సమీప నగరాన్ని ఎంచుకోండి. దగ్గరగా ఉండటం మీ చిరునామాను నిర్ధారించదు.",
        waiting: "స్థాన అనుమతి కోసం వేచి ఉంది…",
        denied: "స్థాన అనుమతి నిరాకరించబడింది. మీ నగరాన్ని వెతకండి.",
        timedOut: "స్థాన అభ్యర్థన గడువు ముగిసింది. మీ నగరాన్ని వెతకండి.",
        unavailable: "స్థానం అందుబాటులో లేదు. మీ నగరాన్ని వెతకండి.",
        imprecise: "స్థాన సమాచారం పాతది లేదా తగినంత ఖచ్చితంగా లేదు. నగరాన్ని మీరే ఎంచుకోండి.",
        privacy: "స్థానాన్ని పంచుకోవడం ఐచ్ఛికం. సమీప నగరాలను సూచించడానికి DLKT ఒకసారి మాత్రమే గుండ్రం చేసిన నిర్దేశాంకాలను పొందుతుంది. వాటిని మీ చిరునామాగా భద్రపరచదు, జియోకోడింగ్ సేవకు పంపదు. నగరాన్ని మీరే ఎంచుకుంటారు. వాతావరణ సూచన ఆ నగర కేంద్రానికి వర్తిస్తుంది.",
        directory: "GeoNames పెద్ద నగరాలు, రాజధానులను జాబితా చేస్తుంది. చిన్న ప్రదేశాలు అందులో ఉండకపోవచ్చు.",
    },
    'fil': {
        placeholder: "Lungsod o lungsod / distrito",
        hint: "I-type ang lungsod o lungsod / distrito at pumili ng resulta.",
        results: "Mga tumugmang lungsod",
        locate: "Gamitin ang lokasyon ko",
        nearby: "Pumili ng kalapit na lungsod. Hindi matutukoy ang iyong address sa lapit lamang.",
        waiting: "Hinihintay ang pahintulot sa lokasyon…",
        denied: "Hindi pinayagan ang paggamit ng lokasyon. Hanapin ang lungsod mo.",
        timedOut: "Lumipas ang oras para sa kahilingan. Hanapin ang lungsod mo.",
        unavailable: "Hindi makuha ang lokasyon. Hanapin ang lungsod mo.",
        imprecise: "Luma o hindi sapat ang katumpakan ng lokasyon. Pumili ng lungsod nang manu-mano.",
        privacy: "Opsyonal ang pagbabahagi ng lokasyon. Isang beses lang tumatanggap ang DLKT ng tinantiyang koordinado upang magmungkahi ng kalapit na lungsod. Hindi ito itinatago bilang address o ipinapadala sa serbisyong geocoding. Ikaw ang pipili ng lungsod. Sa sentro nito nakabatay ang taya ng panahon.",
        directory: "Nakalista sa GeoNames ang malalaking lungsod at mga kabisera. Maaaring wala ang maliliit na pamayanan.",
    },
};
function placeStatusText(key) {
    switch (key) {
        case 'chooseCity':
        case 'lookupLoading':
        case 'lookupError':
        case 'lookupEmpty': return translate(key);
        default: return placeCopy[getLocale()][key];
    }
}
const node = (tag, text = '', className = '') => { const n = document.createElement(tag); n.textContent = text; n.className = className; return n; };
function get(id) { const n = document.getElementById(id); if (!n)
    throw Error('LOCAL_ELEMENT_MISSING'); return n; }
async function json(url, init = {}) { const response = await fetch(url, { credentials: 'omit', ...init, headers: { Accept: 'application/json', ...init.headers }, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000) }); if (!response.ok)
    throw Error('LOCAL_REQUEST_FAILED'); const text = await response.text(); if (text.length > 150000)
    throw Error('LOCAL_RESPONSE_TOO_LARGE'); return JSON.parse(text); }
const format = (time, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(time));
/** Directory references retain their own source; a generic photo never claims to show the venue. */
export function renderLocalPlace(place, c, placeCheck = null, now = Date.now()) {
    const article = node('article', '', 'info-card local-card local-place');
    article.dataset.placeId = place.id;
    const category = place.category === 'outdoors' ? 'environment' : place.category;
    article.dataset.editorialCategory = category;
    const head = node('header');
    head.append(node('span', place.category === 'food' ? 'Food & drink' : place.category === 'culture' ? 'Arts & museums' : 'Outdoors', 'card-topic'), node('span', 'Place reference', 'card-index'));
    const body = node('div', '', 'card-content');
    body.append(node('h3', place.name), node('p', `${place.type.charAt(0).toUpperCase() + place.type.slice(1)}${place.address ? ' · ' + place.address : ''}`, 'card-context'), node('p', `${place.source === 'wikidata' ? 'Reference place in ' + c.name : 'Mapped near ' + c.name + ' city centre'}. Check opening hours, access and bookings with the venue.`, 'card-context'));
    const link = node('a', 'Explore this place ↗', 'source-link');
    link.href = place.sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link, node('p', place.source === 'wikidata' ? 'Wikidata structured data · CC0. Reference reviewed 17 November 2026. Confirm current venue details at the source.' : '© OpenStreetMap contributors · ODbL. A map entry, not an open-now check, recommendation or scheduled event.', 'card-boundary'));
    if (placeCheck?.checkedAt)
        body.append(node('p', `Map fetched ${format(placeCheck.checkedAt, c.timezone)}. Data as of ${placeCheck.dataAsOf ? format(placeCheck.dataAsOf, c.timezone) : 'unknown'}.`, 'card-date'));
    const sharing = node('details', '', 'evidence');
    sharing.append(node('summary', 'Share this place'));
    const native = node('button', 'Share place', 'text-button');
    native.type = 'button';
    const feedback = node('p', '', 'privacy-note');
    feedback.setAttribute('role', 'status');
    native.addEventListener('click', () => { void (async () => { try {
        if (navigator.share) {
            await navigator.share({ title: place.name, text: `${place.name} · discovered with DLKT. Check details at the source.`, url: place.sourceUrl });
            feedback.textContent = 'Share sheet opened.';
        }
        else {
            await navigator.clipboard.writeText(place.sourceUrl);
            feedback.textContent = 'Place link copied.';
        }
    }
    catch (error) {
        feedback.textContent = error instanceof DOMException && error.name === 'AbortError' ? 'Sharing cancelled.' : 'Sharing is unavailable here. Use a network link or open the source.';
    } })(); });
    sharing.append(native);
    for (const [name, href] of [['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(place.sourceUrl)], ['X', 'https://twitter.com/intent/tweet?url=' + encodeURIComponent(place.sourceUrl) + '&text=' + encodeURIComponent(place.name + ' · DLKT')], ['Threads', 'https://www.threads.net/intent/post?text=' + encodeURIComponent(place.name + ' · DLKT ' + place.sourceUrl)]]) {
        if (!name || !href)
            continue;
        const link = node('a', name, 'text-button');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        sharing.append(link);
    }
    sharing.append(feedback);
    article.append(head);
    // Venue names can contain people, sports or place words without supplying image evidence.
    const photograph = contextPhotoNode({ title: '', sourceUrl: place.sourceUrl, editorialCategory: category }, now);
    if (photograph)
        article.append(photograph);
    article.append(body, sharing);
    return article;
}
export function setupLocal() {
    const chooser = get('place-dialog'), input = get('place-query'), results = get('place-results'), message = get('place-message'), location = get('choose-place'), section = get('local-briefing'), cards = get('local-cards'), status = get('local-status'), follow = get('follow-place'), forget = get('forget-place'), refresh = get('refresh-local'), difference = get('local-changes');
    let expiryTimer, manualSelection = false, autoSuppressed = document.body.dataset.entryView !== 'start';
    let city = null, snapshot = null, memory = null, sequence = 0, searchSequence = 0, lookup = null, localLoad = null, timer, busy = false, storageFailed = false, storageLoaded = false, estimatedCity = false;
    let interest = 'all';
    document.addEventListener('input', event => { if (event.target instanceof Element && event.target.closest('#entry-search,#place-dialog'))
        autoSuppressed = true; }, { capture: true });
    document.addEventListener('dlkt:entry-view', event => { if (event instanceof CustomEvent && object(event.detail) && event.detail.view !== 'start')
        autoSuppressed = true; });
    let placeStatus = 'hint';
    const candidateLabels = new Map();
    function setPlaceStatus(next) {
        placeStatus = next;
        message.textContent = placeStatusText(next);
    }
    function localizeChooser() {
        const copy = placeCopy[getLocale()];
        input.placeholder = copy.placeholder;
        results.setAttribute('aria-label', copy.results);
        get('locate-place').textContent = copy.locate;
        const privacy = document.getElementById('place-privacy'), directory = document.getElementById('place-directory');
        if (privacy)
            privacy.textContent = copy.privacy;
        if (directory)
            directory.textContent = copy.directory;
        location.textContent = city ? cityLabel(city) + ', ' + city.countryCode + ' · ' + translate('changeCity') : translate('chooseCity');
        setPlaceStatus(placeStatus);
        for (const [button, label] of candidateLabels)
            button.textContent = label();
    }
    localizeChooser();
    document.addEventListener('dlkt:language-changed', localizeChooser);
    const feedback = (text) => { get('local-feedback').textContent = text; };
    const interests = get('local-interests');
    interests.addEventListener('click', event => { const target = event.target; if (!(target instanceof Element))
        return; const button = target.closest('[data-local-interest]'); if (!button)
        return; const value = button.dataset.localInterest; if (!['all', 'events', 'food', 'culture', 'administration', 'transport', 'outdoors', 'local'].includes(value ?? ''))
        return; interest = value; for (const b of interests.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b === button)); render(); });
    const open = () => { autoSuppressed = true; if (!chooser.open)
        chooser.showModal(); input.focus(); };
    location.addEventListener('click', open);
    get('close-place').addEventListener('click', () => chooser.close());
    chooser.addEventListener('click', e => { if (e.target === chooser) {
        const r = chooser.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            chooser.close();
    } });
    function cancelCandidates() { ++searchSequence; clearTimeout(timer); lookup?.abort(); lookup = null; candidateLabels.clear(); results.replaceChildren(); }
    function showCandidates(list, nearby = false, neighborhood) {
        const ticket = searchSequence;
        candidateLabels.clear();
        results.replaceChildren();
        for (const candidate of list) {
            const area = validNewsNeighborhood(neighborhood, candidate) ? neighborhood : undefined;
            const label = () => [area, cityLabel(candidate), candidate.region === candidate.name ? undefined : candidate.region, countryLabel(candidate.countryCode, candidate.country)].filter(Boolean).join(' · ');
            const button = node('button', label(), 'secondary place-option');
            candidateLabels.set(button, label);
            button.type = 'button';
            button.dataset.cityId = candidate.id;
            button.addEventListener('click', () => {
                if (ticket !== searchSequence || !chooser.open)
                    return;
                cancelCandidates();
                chooser.close();
                void select(candidate, false, false, area);
            });
            results.append(button);
        }
        setPlaceStatus(list.length ? (nearby ? 'nearby' : 'chooseCity') : 'lookupEmpty');
    }
    async function search() {
        const q = input.value.trim();
        cancelCandidates();
        if (!chooser.open)
            return;
        const ticket = searchSequence;
        if (!q) {
            setPlaceStatus('hint');
            return;
        }
        const area = editionPlaceSearch(q);
        if (!area) {
            setPlaceStatus('hint');
            return;
        }
        const controller = lookup = new AbortController();
        setPlaceStatus('lookupLoading');
        try {
            const data = await json('/api/places?q=' + encodeURIComponent(area.cityQuery), { signal: controller.signal });
            if (ticket !== searchSequence || !chooser.open)
                return;
            if (!object(data) || !Array.isArray(data.cities) || !data.cities.every(validCity))
                throw Error('CITY_RESPONSE_INVALID');
            showCandidates(data.cities.filter(candidate => !area.cityId || area.cityId === candidate.id), false, area.neighborhood);
        }
        catch (e) {
            if (ticket !== searchSequence || !chooser.open || e instanceof DOMException && e.name === 'AbortError')
                return;
            setPlaceStatus('lookupError');
        }
        finally {
            if (lookup === controller)
                lookup = null;
        }
    }
    input.addEventListener('input', () => { cancelCandidates(); timer = setTimeout(() => { void search(); }, 100); });
    document.getElementById('glance-locate')?.addEventListener('click', () => { autoSuppressed = true; if (!chooser.open)
        chooser.showModal(); const locate = get('locate-place'); locate.focus(); locate.click(); });
    get('locate-place').addEventListener('click', () => {
        autoSuppressed = true;
        cancelCandidates();
        const ticket = searchSequence;
        if (!navigator.geolocation) {
            setPlaceStatus('unavailable');
            return;
        }
        const current = () => ticket === searchSequence && chooser.open;
        setPlaceStatus('waiting');
        navigator.geolocation.getCurrentPosition(position => {
            if (!current())
                return;
            const { latitude, longitude, accuracy } = position.coords;
            const coarse = coarseLocationRequest(latitude, longitude, accuracy, position.timestamp, Date.now());
            if (coarse === null) {
                setPlaceStatus('imprecise');
                return;
            }
            const controller = lookup = new AbortController();
            void (async () => {
                try {
                    const data = await json('/api/places', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'X-DLKT-Info-Request': 'local-place-1' }, body: JSON.stringify(coarse) });
                    if (!current())
                        return;
                    if (!object(data) || !Array.isArray(data.nearby) || !data.nearby.every(r => object(r) && validCity(r.city)))
                        throw Error('CITY_RESPONSE_INVALID');
                    showCandidates(data.nearby.map(r => r.city), true);
                }
                catch {
                    if (current())
                        setPlaceStatus('unavailable');
                }
                finally {
                    if (lookup === controller)
                        lookup = null;
                }
            })();
        }, error => { if (!current())
            return; setPlaceStatus(error.code === 1 ? 'denied' : error.code === 3 ? 'timedOut' : 'unavailable'); }, { maximumAge: 0, timeout: 10000, enableHighAccuracy: false });
    });
    function renderExplore(c) {
        const explore = get('local-explore');
        explore.replaceChildren();
        const heading = node('div', '', 'local-explore-heading');
        heading.append(node('h3', 'Explore more in ' + c.name), node('p', 'Direct access to the organiser, public authority or map. These links are not live DLKT feeds.', 'privacy-note'));
        explore.append(heading);
        const grid = node('div', '', 'local-explore-grid');
        for (const item of localDiscovery(c)) {
            if (interest !== 'all' && interest !== item.interest)
                continue;
            const a = node('a', '', 'local-explore-link');
            a.href = item.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.append(node('span', item.title + ' ↗', 'local-explore-title'), node('span', item.note, 'local-explore-note'));
            grid.append(a);
        }
        explore.append(grid);
    }
    function render() { if (!city || !snapshot)
        return; clearTimeout(expiryTimer); const now = Date.now(); const expiries = [...snapshot.cards.map(c => Date.parse(c.validTo)), ...(snapshot.places?.validTo ? [Date.parse(snapshot.places.validTo)] : []), ...(snapshot.coverage ?? []).flatMap(item => item.checkedAt ? [Date.parse(item.checkedAt) + 300000] : [])].filter(t => t > now); if (expiries.length)
        expiryTimer = setTimeout(render, Math.min(2147483647, Math.max(25, Math.min(...expiries) - now + 25))); const current = snapshot.cards.filter(c => Date.parse(c.validTo) > now && (interest === 'all' || cardInterest(c) === interest)); cards.replaceChildren(); renderExplore(city); get('local-city-context').textContent = estimatedCity ? `Near ${city.name}? Approximate location from your connection. Change it if needed; nothing is saved automatically.` : `Your local view for ${city.name}. Change the city whenever you need.`; for (const group of ['essential', 'discover']) {
        const selected = current.filter(c => (c.context?.section ?? 'essential') === group);
        if (selected.length) {
            if (snapshot.coverage)
                cards.append(node('h3', group === 'essential' ? 'What can affect your day' : localDiscoveryLabel(selected)));
            cards.append(...selected.map(c => localCardNode(c, city)));
        }
    } const context = current.filter(c => c.context?.section === 'context'); if (context.length) {
        cards.append(node('h3', 'Recent city announcements'), ...context.map(c => localCardNode(c, city)));
    } if (snapshot.places?.state === 'reference' || snapshot.places?.state === 'ready' && snapshot.places.validTo && Date.parse(snapshot.places.validTo) > now) {
        const places = snapshot.places.items.filter(p => interest === 'all' || interest === p.category);
        if (places.length) {
            cards.append(node('h3', 'Places to explore'), ...places.map(p => renderLocalPlace(p, city, snapshot?.places ?? null, now)));
        }
    } if (!cards.children.length)
        cards.append(node('p', 'No current connected cards for this category. Explore the local sources below.', 'privacy-note')); const notes = localCoverageReading(snapshot, now); if (notes.length) {
        const overview = node('section', '', 'local-overview');
        overview.setAttribute('aria-label', 'Local source results');
        overview.append(node('h3', 'What else was checked'));
        for (const note of notes) {
            const paragraph = node('p', note.text, 'card-context');
            if (note.sourceUrl && note.domain) {
                const source = node('a', `Open ${note.domain === 'administration' ? 'council' : note.domain} source`, 'source-link');
                source.href = note.sourceUrl;
                source.target = '_blank';
                source.rel = 'noopener noreferrer';
                paragraph.append(document.createTextNode(' '), source);
            }
            overview.append(paragraph);
        }
        cards.append(overview);
    } get('local-title').textContent = `For ${city.name}`; location.textContent = cityLabel(city) + ', ' + city.countryCode + ' · ' + translate('changeCity'); section.hidden = document.body.dataset.entryView !== 'local'; const w = snapshot.weatherState === 'unavailable' ? 'Weather could not be verified. ' : ''; const coverage = get('local-coverage'); coverage.replaceChildren(); for (const note of localCoverageNotes(snapshot))
        coverage.append(node('p', note, 'privacy-note')); for (const item of snapshot.coverage ?? []) {
        if (item.sourceUrl) {
            const a = node('a', `Open ${item.domain} source`, 'source-link');
            a.href = item.sourceUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            coverage.append(a);
        }
    } const t = snapshot.coverage ? `Local sources checked for ${city.name}. Coverage and missing domains are listed in Local sources & coverage.` : snapshot.transportState === 'not-covered' ? 'Local transport and events are not connected for this city.' : snapshot.transportState === 'unavailable' ? 'Tube status is unavailable, not an all-clear.' : 'London Tube only; not all local transport. Recheck before travelling.'; status.textContent = w + t + (snapshot.places?.state === 'unavailable' ? ' Mapped places could not be loaded. Explore them at the source below.' : '') + (snapshot.cards.some(c => Date.parse(c.validTo) <= now) ? ' Some checks have expired. Refresh local before relying on them.' : ''); follow.disabled = busy || !storageLoaded || storageFailed || snapshot.state === 'unavailable' || snapshot.cards.some(c => Date.parse(c.validTo) <= now); follow.textContent = memory?.cityId === city.id ? 'Update saved comparison' : 'Remember city & compare here'; forget.hidden = !memory; difference.replaceChildren(); if (memory?.cityId === city.id) {
        const changes = compareLocal(memory.snapshot, snapshot);
        difference.append(node('summary', changes.length ? `${changes.length} changes from your saved check` : 'Comparison with your saved check'));
        difference.append(node('p', `Saved ${format(memory.savedAt, city.timezone)}. Only matching forecast hours and identifiable local listings are compared. Missing entries do not prove an incident ended.`, 'privacy-note'));
        if (!changes.length)
            difference.append(node('p', snapshot.state === 'unavailable' ? 'Comparison unavailable.' : 'No changes in the comparable items. New time windows are not revisions; missing or expired source checks are not an all-clear.', 'privacy-note'));
        for (const change of changes)
            difference.append(node('p', change, 'privacy-note'));
        difference.hidden = false;
    }
    else
        difference.hidden = true; }
    async function select(c, restoring = false, estimated = false, neighborhood) { if (neighborhood !== undefined && !validNewsNeighborhood(neighborhood, c))
        neighborhood = undefined; if (!restoring && !estimated) {
        manualSelection = true;
        autoSuppressed = true;
        cancelCandidates();
        if (chooser.open)
            chooser.close();
    } estimatedCity = estimated; interest = 'all'; for (const button of interests.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button.dataset.localInterest === 'all')); clearTimeout(expiryTimer); city = c; document.dispatchEvent(new CustomEvent('dlkt:city-selected', { detail: { city: c, restored: restoring, estimated, ...(neighborhood ? { neighborhood } : {}) } })); snapshot = null; cards.replaceChildren(); difference.hidden = true; section.hidden = document.body.dataset.entryView !== 'local'; get('local-title').textContent = `For ${c.name}`; location.textContent = cityLabel(c) + ', ' + c.countryCode + ' · ' + translate('changeCity'); feedback(estimated ? 'Approximate city from your connection. Change it if needed; it has not been saved.' : 'This city is selected for this visit. Remember it only on your own browser.'); renderExplore(c); get('local-city-context').textContent = estimated ? `Near ${c.name}? Approximate location from your connection. Nothing is saved automatically.` : `Your local view for ${c.name}.`; await load(); }
    async function load() { if (!city)
        return; const requested = city, ticket = ++sequence; localLoad?.abort(); const controller = localLoad = new AbortController(); refresh.disabled = true; follow.disabled = true; status.textContent = 'Checking local sources…'; try {
        const value = await json('/api/local?city=' + encodeURIComponent(requested.id), { signal: controller.signal });
        if (ticket !== sequence)
            return;
        if (!currentLocalSnapshot(value, requested, Date.now()))
            throw Error('LOCAL_IDENTITY_INVALID');
        snapshot = value;
        document.dispatchEvent(new CustomEvent('dlkt:local-snapshot', { detail: { city: requested, snapshot: value } }));
        render();
    }
    catch {
        if (ticket !== sequence)
            return;
        snapshot = null;
        document.dispatchEvent(new CustomEvent('dlkt:local-snapshot', { detail: { city: requested, snapshot: null } }));
        clearTimeout(expiryTimer);
        cards.replaceChildren();
        difference.hidden = true;
        status.textContent = 'Local sources could not be verified. This does not mean there are no problems.';
        follow.disabled = true;
    }
    finally {
        if (ticket === sequence) {
            localLoad = null;
            refresh.disabled = false;
        }
    } }
    refresh.addEventListener('click', () => { void load(); });
    follow.addEventListener('click', () => { if (!snapshot || busy || !storageLoaded || storageFailed)
        return; if (memory && !window.confirm('Replace the saved city and comparison in this browser?'))
        return; busy = true; render(); void writeLocalMemory(snapshot, memory?.revision ?? null).then(v => { memory = v; estimatedCity = false; feedback('City and comparison saved only in this browser. Checked again when you open this page or refresh; no background alerts.'); }).catch(() => { feedback('Not saved. Browser storage may be blocked or another tab changed the saved city. Reload before trying again.'); }).finally(() => { busy = false; render(); }); });
    forget.addEventListener('click', () => { if (!memory || busy || !window.confirm('Forget the saved city and local comparison? Your other saved cards stay unchanged.'))
        return; busy = true; void writeLocalMemory(null, memory.revision).then(() => { memory = null; feedback('Saved city and local comparison removed.'); }).catch(() => feedback('Removal could not be confirmed. Reload and try again.')).finally(() => { busy = false; render(); forget.hidden = !memory; }); });
    chooser.addEventListener('keydown', event => { if (event.key === 'Escape') {
        event.preventDefault();
        chooser.close();
    } });
    chooser.addEventListener('close', () => { if (!chooser.open) {
        cancelCandidates();
        setPlaceStatus('hint');
    } });
    // Public reading is independent of storage; no automatic background source polling.
    document.addEventListener('dlkt:city-request', event => {
        if (!(event instanceof CustomEvent))
            return;
        if (validCity(event.detail))
            void select(event.detail);
        else if (object(event.detail) && validCity(event.detail.city) && validNewsNeighborhood(event.detail.neighborhood))
            void select(event.detail.city, false, false, event.detail.neighborhood);
    });
    // One check when an expired page is revisited; no recurring background polling.
    const resume = () => { if (document.visibilityState !== 'visible' || !city || refresh.disabled)
        return; if (snapshot && !currentLocalSnapshot(snapshot, city, Date.now()))
        void load();
    else if (snapshot)
        render(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', event => { if (event.persisted)
        resume(); });
    // Storage restores comparisons only. Its speed or an old saved city cannot choose this visit's location.
    void readLocalMemory().then(value => { memory = value; }, () => { storageFailed = true; feedback('Local storage is unavailable. City selection still works for this visit.'); }).finally(() => { storageLoaded = true; forget.hidden = !memory; if (city && snapshot)
        render(); });
    // Resolve reading geography even if a manual city or entry link preempts automatic city selection.
    void initializeCountryLanguage(fetch, 15000).then(hint => initializeCurrentCity({
        readHint: async () => hint,
        maySelect: () => document.body.dataset.entryView === 'start' && !city && !manualSelection && !autoSuppressed && searchSequence === 0 && !input.value.trim(),
        select: current => select(current, false, true),
    })).then(result => { if (result === 'unavailable' && !city)
        feedback('Your current city could not be identified. Choose a city to see its local edition. Saved comparisons have not changed.'); }).finally(() => { document.dispatchEvent(new CustomEvent('dlkt:location-settled')); });
}
if (typeof document !== 'undefined')
    setupLocal();
