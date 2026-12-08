import { getLocale } from './i18n-browser.js';
import { knowledgeReadingLanguage, knowledgeReading, knowledgeRightsForCard } from './knowledge.js';
const labels = {
    en: { discover: 'Useful discoveries', know: 'Did you know?', history: 'On this day', recipe: 'Recipe idea', care: 'Together for good', useful: 'One useful thing', elsewhere: 'Works elsewhere', context: 'The useful bit', source: 'Open source', careSource: 'See official initiative', careNotice: 'Independent information. No DLKT partnership or fundraising is implied.', checked: 'Checked', global: 'General knowledge', adapted: 'Original DLKT synthesis and translations', terms: 'Source terms' },
    ro: { discover: 'Descoperiri utile', know: 'Stiati ca?', history: 'S-a intamplat azi', recipe: 'Idee de reteta', care: 'Impreuna pentru bine', useful: 'Un lucru util', elsewhere: 'Functioneaza in alta parte', context: 'Ce merita retinut', source: 'Deschide sursa', careSource: 'Vezi initiativa oficiala', careNotice: 'Informare independenta. Nu este anuntat un parteneriat si DLKT nu colecteaza donatii.', checked: 'Verificat', global: 'Fapt general', adapted: 'Sinteza originala si traduceri DLKT', terms: 'Termenii sursei' },
    fr: { discover: 'Découvertes utiles', know: 'Le saviez-vous ?', history: 'Ce jour-là', recipe: 'Idée de recette', care: 'Agir ensemble', useful: 'Conseil pratique', elsewhere: 'Ailleurs dans le monde', context: 'À retenir', source: 'Consulter la source', careSource: 'Consulter le site de l’organisme', careNotice: 'Information indépendante. DLKT ne mène pas de collecte de fonds et ne revendique aucun partenariat avec cet organisme.', checked: 'Source vérifiée le', global: 'Culture générale', adapted: 'Synthèse et traductions de DLKT', terms: 'Conditions de la source' },
    it: { discover: 'Scoperte utili', know: 'Lo sapevi?', history: 'Accadde oggi', recipe: 'Idea ricetta', care: 'Insieme per il bene', useful: 'Una cosa utile', elsewhere: 'Funziona altrove', context: 'Da ricordare', source: 'Apri la fonte', careSource: 'Vedi iniziativa ufficiale', careNotice: 'Informazione indipendente. Nessuna partnership DLKT o raccolta fondi e implicata.', checked: 'Verificato', global: 'Conoscenza generale', adapted: 'Sintesi originale e traduzioni DLKT', terms: 'Condizioni della fonte' },
    "es": {
        discover: "Descubrimientos útiles",
        know: "¿Lo sabías?",
        history: "Tal día como hoy",
        recipe: "Idea de receta",
        care: "Colaborar por una causa",
        useful: "Un consejo práctico",
        elsewhere: "Así funciona en otros lugares",
        context: "Para recordar",
        source: "Abrir la fuente",
        careSource: "Ver la iniciativa oficial",
        careNotice: "Información independiente. DLKT no recauda fondos ni afirma colaborar con esta organización.",
        checked: "Verificado el",
        global: "Cultura general",
        adapted: "Síntesis y traducciones de DLKT",
        terms: "Condiciones de la fuente",
    },
    "de": {
        discover: "Wissenswertes",
        know: "Schon gewusst?",
        history: "Heute vor Jahren",
        recipe: "Rezeptidee",
        care: "Gemeinsam helfen",
        useful: "Ein praktischer Tipp",
        elsewhere: "So geht es anderswo",
        context: "Gut zu wissen",
        source: "Quelle öffnen",
        careSource: "Zur offiziellen Initiative",
        careNotice: "Unabhängige Information. DLKT sammelt keine Spenden und beansprucht keine Partnerschaft mit der Organisation.",
        checked: "Geprüft am",
        global: "Allgemeinwissen",
        adapted: "Zusammenfassung und Übersetzungen von DLKT",
        terms: "Nutzungsbedingungen der Quelle",
    },
    "pt": {
        discover: "Descobertas úteis",
        know: "Sabia que…?",
        history: "Neste dia",
        recipe: "Ideia de receita",
        care: "Juntos por uma causa",
        useful: "Uma dica prática",
        elsewhere: "Como se faz noutros lugares",
        context: "O que vale a pena lembrar",
        source: "Abrir a fonte",
        careSource: "Ver a iniciativa oficial",
        careNotice: "Informação independente. A DLKT não recolhe donativos nem afirma ter uma parceria com esta organização.",
        checked: "Verificado em",
        global: "Cultura geral",
        adapted: "Síntese e traduções da DLKT",
        terms: "Condições da fonte",
    },
    "nl": {
        discover: "Handig om te weten",
        know: "Wist je dat?",
        history: "Op deze dag",
        recipe: "Receptidee",
        care: "Samen helpen",
        useful: "Een praktische tip",
        elsewhere: "Zo gaat het elders",
        context: "Om te onthouden",
        source: "Bron openen",
        careSource: "Bekijk het officiële initiatief",
        careNotice: "Onafhankelijke informatie. DLKT zamelt geen geld in en maakt geen aanspraak op een partnerschap met deze organisatie.",
        checked: "Gecontroleerd op",
        global: "Algemene kennis",
        adapted: "Samenvatting en vertalingen door DLKT",
        terms: "Bronvoorwaarden",
    },
    "pl": {
        discover: "Przydatne odkrycia",
        know: "Czy wiesz, że…?",
        history: "Tego dnia",
        recipe: "Pomysł na przepis",
        care: "Razem dla innych",
        useful: "Praktyczna wskazówka",
        elsewhere: "Jak to działa gdzie indziej",
        context: "Warto zapamiętać",
        source: "Otwórz źródło",
        careSource: "Zobacz oficjalną inicjatywę",
        careNotice: "Niezależna informacja. DLKT nie zbiera funduszy ani nie deklaruje partnerstwa z tą organizacją.",
        checked: "Sprawdzono",
        global: "Wiedza ogólna",
        adapted: "Opracowanie i tłumaczenia DLKT",
        terms: "Warunki korzystania ze źródła",
    },
    "uk": {
        discover: "Корисні відкриття",
        know: "Чи знаєте ви?",
        history: "Цього дня",
        recipe: "Ідея для рецепта",
        care: "Допомагаємо разом",
        useful: "Практична порада",
        elsewhere: "Як це працює в інших країнах",
        context: "Варто запам’ятати",
        source: "Відкрити джерело",
        careSource: "Переглянути офіційну ініціативу",
        careNotice: "Незалежна інформація. DLKT не збирає коштів і не заявляє про партнерство з цією організацією.",
        checked: "Перевірено",
        global: "Загальні знання",
        adapted: "Виклад і переклади DLKT",
        terms: "Умови джерела",
    },
    "ru": {
        discover: "Полезные открытия",
        know: "Знаете ли вы?",
        history: "В этот день",
        recipe: "Идея для рецепта",
        care: "Помогаем вместе",
        useful: "Практический совет",
        elsewhere: "Как это устроено в других странах",
        context: "Стоит запомнить",
        source: "Открыть источник",
        careSource: "Посмотреть официальную инициативу",
        careNotice: "Независимая информация. DLKT не собирает средства и не заявляет о партнёрстве с этой организацией.",
        checked: "Проверено",
        global: "Общие знания",
        adapted: "Изложение и переводы DLKT",
        terms: "Условия источника",
    },
    "tr": {
        discover: "Faydalı keşifler",
        know: "Biliyor muydunuz?",
        history: "Tarihte bugün",
        recipe: "Yemek fikri",
        care: "Birlikte destek olalım",
        useful: "Pratik bir öneri",
        elsewhere: "Başka yerlerde nasıl işliyor?",
        context: "Akılda kalsın",
        source: "Kaynağı aç",
        careSource: "Resmî girişimi incele",
        careNotice: "Bağımsız bilgilendirmedir. DLKT bağış toplamaz ve bu kuruluşla ortaklık iddiasında bulunmaz.",
        checked: "Kontrol tarihi",
        global: "Genel kültür",
        adapted: "DLKT tarafından hazırlanan özet ve çeviriler",
        terms: "Kaynağın kullanım koşulları",
    },
    "ar": {
        discover: "اكتشافات مفيدة",
        know: "هل تعلم؟",
        history: "في مثل هذا اليوم",
        recipe: "فكرة لوصفة",
        care: "معاً للمساعدة",
        useful: "نصيحة عملية",
        elsewhere: "تجارب من أماكن أخرى",
        context: "ما يستحق التذكّر",
        source: "فتح المصدر",
        careSource: "الاطلاع على المبادرة الرسمية",
        careNotice: "معلومات مستقلة. لا تجمع DLKT التبرعات ولا تدّعي وجود شراكة مع هذه الجهة.",
        checked: "تاريخ التحقق",
        global: "معلومات عامة",
        adapted: "إعداد الملخص والترجمات من DLKT",
        terms: "شروط استخدام المصدر",
    },
    "he": {
        discover: "תגליות שימושיות",
        know: "הידעתם?",
        history: "היום בהיסטוריה",
        recipe: "רעיון למתכון",
        care: "עוזרים יחד",
        useful: "עצה מעשית",
        elsewhere: "כך זה עובד במקומות אחרים",
        context: "כדאי לזכור",
        source: "פתיחת המקור",
        careSource: "לאתר היוזמה הרשמית",
        careNotice: "מידע עצמאי. DLKT אינה מגייסת תרומות ואינה טוענת לשותפות עם הארגון.",
        checked: "תאריך הבדיקה",
        global: "ידע כללי",
        adapted: "סיכום ותרגומים מאת DLKT",
        terms: "תנאי השימוש של המקור",
    },
    "fa": {
        discover: "دانستنی‌های کاربردی",
        know: "آیا می‌دانستید؟",
        history: "در چنین روزی",
        recipe: "پیشنهاد آشپزی",
        care: "با هم برای کمک",
        useful: "یک نکتهٔ کاربردی",
        elsewhere: "تجربه‌ای از جایی دیگر",
        context: "به خاطر بسپارید",
        source: "باز کردن منبع",
        careSource: "مشاهدهٔ طرح رسمی",
        careNotice: "این اطلاعات مستقل است. DLKT کمک مالی جمع‌آوری نمی‌کند و مدعی همکاری با این نهاد نیست.",
        checked: "تاریخ بررسی",
        global: "دانستنی‌های عمومی",
        adapted: "خلاصه و ترجمه‌ها از DLKT",
        terms: "شرایط استفاده از منبع",
    },
    "ur": {
        discover: "مفید معلومات",
        know: "کیا آپ جانتے ہیں؟",
        history: "آج کے دن",
        recipe: "کھانے کی ایک ترکیب",
        care: "مل کر مدد کریں",
        useful: "ایک عملی مشورہ",
        elsewhere: "دوسری جگہوں کا تجربہ",
        context: "یاد رکھنے کی بات",
        source: "ماخذ کھولیں",
        careSource: "سرکاری اقدام دیکھیں",
        careNotice: "یہ آزادانہ معلومات ہیں۔ DLKT چندہ جمع نہیں کرتا اور اس ادارے کے ساتھ شراکت کا دعویٰ نہیں کرتا۔",
        checked: "جانچ کی تاریخ",
        global: "معلومات عامہ",
        adapted: "خلاصہ اور تراجم از DLKT",
        terms: "ماخذ کے استعمال کی شرائط",
    },
    "hi": {
        discover: "उपयोगी जानकारियाँ",
        know: "क्या आप जानते हैं?",
        history: "आज के दिन",
        recipe: "पकवान का सुझाव",
        care: "मिलकर करें मदद",
        useful: "एक काम की सलाह",
        elsewhere: "दूसरी जगहों के अनुभव",
        context: "याद रखने की बात",
        source: "स्रोत खोलें",
        careSource: "आधिकारिक पहल देखें",
        careNotice: "यह स्वतंत्र जानकारी है। DLKT न तो धन जुटाता है और न ही इस संस्था से साझेदारी का दावा करता है।",
        checked: "जाँच की तारीख",
        global: "सामान्य ज्ञान",
        adapted: "DLKT का सारांश और अनुवाद",
        terms: "स्रोत की उपयोग शर्तें",
    },
    "bn": {
        discover: "কাজের তথ্য",
        know: "আপনি কি জানেন?",
        history: "এই দিনে",
        recipe: "রান্নার ভাবনা",
        care: "একসঙ্গে সাহায্য করি",
        useful: "একটি কাজের পরামর্শ",
        elsewhere: "অন্য জায়গার অভিজ্ঞতা",
        context: "মনে রাখার বিষয়",
        source: "সূত্র খুলুন",
        careSource: "উদ্যোগটির নিজস্ব পাতা দেখুন",
        careNotice: "এটি স্বাধীন তথ্য। DLKT অনুদান সংগ্রহ করে না এবং এই সংস্থার সঙ্গে অংশীদারত্বের দাবিও করে না।",
        checked: "যাচাইয়ের তারিখ",
        global: "সাধারণ জ্ঞান",
        adapted: "সারসংক্ষেপ ও অনুবাদ DLKT-এর",
        terms: "সূত্র ব্যবহারের শর্ত",
    },
    "zh-Hans": {
        discover: "实用发现",
        know: "你知道吗？",
        history: "历史上的今天",
        recipe: "食谱灵感",
        care: "一起参与公益",
        useful: "实用小贴士",
        elsewhere: "看看别处怎么做",
        context: "值得记住",
        source: "查看来源",
        careSource: "查看官方项目",
        careNotice: "本信息独立发布。DLKT 不筹款，也未声称与该机构有合作关系。",
        checked: "核实日期",
        global: "常识",
        adapted: "DLKT 撰写摘要并翻译",
        terms: "来源使用条款",
    },
    "zh-Hant": {
        discover: "實用新知",
        know: "你知道嗎？",
        history: "歷史上的今天",
        recipe: "食譜靈感",
        care: "一起參與公益",
        useful: "實用小提醒",
        elsewhere: "看看其他地方怎麼做",
        context: "值得記住",
        source: "查看來源",
        careSource: "查看官方計畫",
        careNotice: "本資訊獨立發布。DLKT 不募款，也未聲稱與該機構有合作關係。",
        checked: "查核日期",
        global: "一般常識",
        adapted: "DLKT 撰寫摘要及翻譯",
        terms: "來源使用條款",
    },
    "ja": {
        discover: "役立つ発見",
        know: "知っていますか？",
        history: "今日は何の日",
        recipe: "レシピのヒント",
        care: "一緒にできる支援",
        useful: "暮らしのヒント",
        elsewhere: "ほかの地域の取り組み",
        context: "覚えておきたいこと",
        source: "出典を開く",
        careSource: "公式の取り組みを見る",
        careNotice: "独立した情報提供です。DLKTは募金を行っておらず、この団体との提携を表明するものでもありません。",
        checked: "確認日",
        global: "一般知識",
        adapted: "要約・翻訳はDLKTによるものです",
        terms: "出典の利用条件",
    },
    "ko": {
        discover: "유용한 발견",
        know: "알고 계셨나요?",
        history: "역사 속 오늘",
        recipe: "요리 아이디어",
        care: "함께하는 나눔",
        useful: "생활 속 팁",
        elsewhere: "다른 지역의 사례",
        context: "기억할 점",
        source: "출처 열기",
        careSource: "공식 활동 보기",
        careNotice: "독립적으로 제공하는 정보입니다. DLKT는 모금하지 않으며 이 단체와의 제휴를 주장하지 않습니다.",
        checked: "확인일",
        global: "일반 상식",
        adapted: "DLKT 요약 및 번역",
        terms: "출처 이용 조건",
    },
    "id": {
        discover: "Temuan bermanfaat",
        know: "Tahukah Anda?",
        history: "Pada hari ini",
        recipe: "Ide resep",
        care: "Bersama membantu",
        useful: "Satu kiat praktis",
        elsewhere: "Cara di tempat lain",
        context: "Yang perlu diingat",
        source: "Buka sumber",
        careSource: "Lihat program resmi",
        careNotice: "Informasi independen. DLKT tidak menggalang dana atau mengklaim kemitraan dengan organisasi ini.",
        checked: "Tanggal pemeriksaan",
        global: "Pengetahuan umum",
        adapted: "Ringkasan dan terjemahan oleh DLKT",
        terms: "Ketentuan sumber",
    },
    "ms": {
        discover: "Penemuan berguna",
        know: "Tahukah anda?",
        history: "Pada hari ini dalam sejarah",
        recipe: "Idea resipi",
        care: "Bersama membantu",
        useful: "Petua praktikal",
        elsewhere: "Amalan di tempat lain",
        context: "Perkara penting",
        source: "Buka sumber",
        careSource: "Lihat inisiatif rasmi",
        careNotice: "Maklumat bebas. DLKT tidak mengutip derma atau mendakwa mempunyai perkongsian dengan pertubuhan ini.",
        checked: "Tarikh semakan",
        global: "Pengetahuan am",
        adapted: "Ringkasan dan terjemahan oleh DLKT",
        terms: "Syarat penggunaan sumber",
    },
    "vi": {
        discover: "Khám phá hữu ích",
        know: "Bạn có biết?",
        history: "Ngày này năm xưa",
        recipe: "Gợi ý món ăn",
        care: "Cùng chung tay",
        useful: "Một mẹo hữu ích",
        elsewhere: "Cách làm ở nơi khác",
        context: "Điều cần nhớ",
        source: "Mở nguồn tin",
        careSource: "Xem chương trình chính thức",
        careNotice: "Đây là thông tin độc lập. DLKT không gây quỹ và không tuyên bố có quan hệ đối tác với tổ chức này.",
        checked: "Ngày kiểm tra",
        global: "Kiến thức phổ thông",
        adapted: "DLKT biên soạn và dịch",
        terms: "Điều khoản của nguồn",
    },
    "th": {
        discover: "เรื่องน่ารู้ที่ใช้ได้จริง",
        know: "รู้ไหมว่า",
        history: "วันนี้ในอดีต",
        recipe: "ไอเดียเมนูอาหาร",
        care: "ร่วมกันช่วยเหลือ",
        useful: "เคล็ดลับใกล้ตัว",
        elsewhere: "วิธีที่ใช้ในที่อื่น",
        context: "ข้อควรจำ",
        source: "เปิดแหล่งข้อมูล",
        careSource: "ดูโครงการอย่างเป็นทางการ",
        careNotice: "ข้อมูลนี้จัดทำขึ้นอย่างอิสระ DLKT ไม่ได้ระดมทุนหรือกล่าวอ้างว่าเป็นพันธมิตรกับองค์กรนี้",
        checked: "วันที่ตรวจสอบ",
        global: "ความรู้ทั่วไป",
        adapted: "สรุปและแปลโดย DLKT",
        terms: "ข้อกำหนดของแหล่งข้อมูล",
    },
    "sw": {
        discover: "Maarifa yenye manufaa",
        know: "Je, wajua?",
        history: "Siku kama hii",
        recipe: "Wazo la mapishi",
        care: "Tusaidiane",
        useful: "Dokezo la vitendo",
        elsewhere: "Mbinu kutoka maeneo mengine",
        context: "Jambo la kukumbuka",
        source: "Fungua chanzo",
        careSource: "Tazama mpango rasmi",
        careNotice: "Hizi ni taarifa huru. DLKT haichangishi fedha wala haidai kuwa na ushirikiano na shirika hili.",
        checked: "Tarehe ya uhakiki",
        global: "Maarifa ya jumla",
        adapted: "Muhtasari na tafsiri za DLKT",
        terms: "Masharti ya chanzo",
    },
    "ta": {
        discover: "பயனுள்ள தகவல்கள்",
        know: "உங்களுக்குத் தெரியுமா?",
        history: "வரலாற்றில் இன்று",
        recipe: "சமையல் யோசனை",
        care: "இணைந்து உதவுவோம்",
        useful: "ஒரு நடைமுறைக் குறிப்பு",
        elsewhere: "பிற இடங்களில் பின்பற்றும் வழிகள்",
        context: "நினைவில் கொள்ள",
        source: "மூலத்தைத் திற",
        careSource: "அதிகாரப்பூர்வ முயற்சியைக் காண்க",
        careNotice: "இது சுயாதீனமான தகவல். DLKT நிதி திரட்டுவதில்லை. இந்த அமைப்புடன் கூட்டாண்மை உள்ளதாகவும் கூறவில்லை.",
        checked: "சரிபார்த்த தேதி",
        global: "பொது அறிவு",
        adapted: "DLKT வழங்கும் சுருக்கமும் மொழிபெயர்ப்புகளும்",
        terms: "மூலத்தின் பயன்பாட்டு விதிகள்",
    },
    "te": {
        discover: "ఉపయోగకరమైన విషయాలు",
        know: "మీకు తెలుసా?",
        history: "చరిత్రలో ఈ రోజు",
        recipe: "వంటకం ఆలోచన",
        care: "కలిసి సాయం చేద్దాం",
        useful: "ఒక ఉపయోగకరమైన చిట్కా",
        elsewhere: "ఇతర ప్రాంతాల్లో అనుసరించే పద్ధతులు",
        context: "గుర్తుంచుకోవాల్సిన విషయం",
        source: "మూలాన్ని తెరవండి",
        careSource: "అధికారిక కార్యక్రమాన్ని చూడండి",
        careNotice: "ఇది స్వతంత్ర సమాచారం. DLKT విరాళాలు సేకరించదు. ఈ సంస్థతో భాగస్వామ్యం ఉందని కూడా చెప్పదు.",
        checked: "తనిఖీ చేసిన తేదీ",
        global: "సాధారణ జ్ఞానం",
        adapted: "DLKT రూపొందించిన సారాంశం, అనువాదాలు",
        terms: "మూలం వినియోగ నిబంధనలు",
    },
    "fil": {
        discover: "Mga kapaki-pakinabang na tuklas",
        know: "Alam mo ba?",
        history: "Sa araw na ito",
        recipe: "Ideya sa pagluluto",
        care: "Sama-samang tumulong",
        useful: "Isang praktikal na payo",
        elsewhere: "Paano ito ginagawa sa ibang lugar",
        context: "Dapat tandaan",
        source: "Buksan ang sanggunian",
        careSource: "Tingnan ang opisyal na programa",
        careNotice: "Malayang impormasyon ito. Hindi nangangalap ng pondo ang DLKT at hindi nito sinasabing katuwang nito ang organisasyong ito.",
        checked: "Petsa ng pagsusuri",
        global: "Pangkalahatang kaalaman",
        adapted: "Buod at mga salin ng DLKT",
        terms: "Mga tuntunin ng sanggunian",
    },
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
