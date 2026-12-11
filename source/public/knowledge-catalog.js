import { validateKnowledgeCatalog } from './knowledge.js';
// Original DLKT explanations based on linked primary sources. Text-only; no third-party imagery or endorsements.
const reviewed = [
    {
        "id": "venus-rotation",
        "readingEditions": {
            "fr": {
                "topic": "Espace",
                "title": "Sur Vénus, une année s’achève avant un tour complet sur elle-même.",
                "explanation": "Vénus met environ 243 jours terrestres à tourner sur elle-même et 225 à faire le tour du Soleil. Les 243 jours correspondent à sa rotation mesurée par rapport aux étoiles.",
                "connection": "La durée d’une rotation et le temps qui sépare deux levers de soleil se mesurent différemment."
            },
            "ar": {
                "topic": "الفضاء",
                "title": "تنتهي السنة على الزهرة قبل أن يكمل الكوكب دورة حول محوره.",
                "explanation": "يستغرق دورانه بالنسبة إلى النجوم نحو 243 يوما أرضيا، فيما يستغرق دورانه حول الشمس نحو 225 يوما أرضيا.",
                "connection": "يقيس اليوم النجمي مدة الدوران، ويقاس اليوم الشمسي بالمدة بين شروقين متتاليين."
            },
            "bn": {
                "topic": "মহাকাশ",
                "title": "শুক্র নিজের অক্ষে এক পাক ঘোরার আগেই সেখানে এক বছর শেষ হয়।",
                "explanation": "তারার সাপেক্ষে একবার ঘুরতে পৃথিবীর প্রায় ২৪৩ দিন লাগে। সূর্যকে একবার প্রদক্ষিণ করতে লাগে প্রায় ২২৫ দিন।",
                "connection": "নাক্ষত্রিক দিন ঘূর্ণনের সময় মাপে। সৌর দিন হল পরপর দুটি সূর্যোদয়ের ব্যবধান।"
            },
            "de": {
                "topic": "Weltraum",
                "title": "Auf der Venus ist ein Jahr kürzer als eine volle Drehung um die eigene Achse.",
                "explanation": "Für eine Drehung relativ zu den Sternen braucht die Venus etwa 243 Erdtage, für einen Umlauf um die Sonne rund 225.",
                "connection": "Der Sterntag misst die Drehung. Der Sonnentag erfasst die Zeit von einem Sonnenaufgang zum nächsten."
            },
            "es": {
                "topic": "Espacio",
                "title": "En Venus, el año termina antes de que el planeta complete una vuelta sobre sí mismo.",
                "explanation": "Venus tarda unos 243 días terrestres en girar respecto a las estrellas y unos 225 en dar la vuelta al Sol.",
                "connection": "El día sideral mide la rotación. El día solar se cuenta de un amanecer al siguiente."
            },
            "fa": {
                "topic": "فضا",
                "title": "سال در زهره پیش از یک دور چرخش سیاره به دور محورش تمام می‌شود.",
                "explanation": "چرخش زهره نسبت به ستارگان حدود ۲۴۳ روز زمینی و گردش آن به دور خورشید حدود ۲۲۵ روز زمینی طول می‌کشد.",
                "connection": "روز نجومی مدت چرخش را می‌سنجد. روز خورشیدی فاصلهٔ میان دو طلوع پیاپی است."
            },
            "fil": {
                "topic": "Kalawakan",
                "title": "Sa Venus, natatapos ang isang taon bago makumpleto ng planeta ang isang ikot sa sariling aksis.",
                "explanation": "Kung mga bituin ang batayan, humigit-kumulang 243 araw sa Daigdig ang isang ikot. Mga 225 araw naman ang paglibot nito sa Araw.",
                "connection": "Ang araw na sideral ay sukat ng pag-ikot. Ang araw na solar ay mula sa isang pagsikat ng araw hanggang sa susunod."
            },
            "he": {
                "topic": "חלל",
                "title": "שנה בנוגה מסתיימת לפני שכוכב הלכת משלים סיבוב סביב צירו.",
                "explanation": "סיבוב ביחס לכוכבים נמשך כ־243 יממות ארץ. הקפה של השמש נמשכת כ־225 יממות ארץ.",
                "connection": "יממה כוכבית מודדת את הסיבוב. יממה שמשית נמדדת בין שתי זריחות רצופות."
            },
            "hi": {
                "topic": "अंतरिक्ष",
                "title": "शुक्र पर साल उसके अपनी धुरी पर एक चक्कर पूरा करने से पहले बीत जाता है।",
                "explanation": "तारों के सापेक्ष एक चक्कर में लगभग 243 पृथ्वी दिवस लगते हैं। सूर्य की परिक्रमा में करीब 225 पृथ्वी दिवस लगते हैं।",
                "connection": "नाक्षत्र दिवस घूर्णन की अवधि है। सौर दिवस दो लगातार सूर्योदय के बीच का समय है।"
            },
            "id": {
                "topic": "Antariksa",
                "title": "Di Venus, satu tahun berlalu sebelum planet itu selesai berputar sekali pada porosnya.",
                "explanation": "Satu putaran relatif terhadap bintang memakan sekitar 243 hari Bumi. Satu kali mengelilingi Matahari memakan sekitar 225 hari Bumi.",
                "connection": "Hari sideris mengukur rotasi. Hari matahari dihitung dari terbitnya Matahari hingga terbit berikutnya."
            },
            "ja": {
                "topic": "宇宙",
                "title": "金星では、自転が一周する前に一年が過ぎる。",
                "explanation": "恒星を基準にした金星の自転周期は地球の約243日。太陽の周りを一周するには約225日かかる。",
                "connection": "恒星日は自転を基準とし、太陽日は日の出から次の日の出までを基準とする。"
            },
            "ko": {
                "topic": "우주",
                "title": "금성에서는 자전 한 바퀴가 끝나기 전에 한 해가 지나간다.",
                "explanation": "금성이 별을 기준으로 한 바퀴 자전하는 데는 지구 시간으로 약 243일, 태양을 한 바퀴 도는 데는 약 225일이 걸린다.",
                "connection": "항성일은 자전을 기준으로 하고, 태양일은 해가 뜬 뒤 다음에 다시 뜰 때까지를 기준으로 한다."
            },
            "ms": {
                "topic": "Angkasa",
                "title": "Di Zuhrah, setahun berlalu sebelum planet itu sempat berputar sekali pada paksinya.",
                "explanation": "Satu putaran berbanding bintang mengambil kira-kira 243 hari Bumi. Satu edaran mengelilingi Matahari pula mengambil kira-kira 225 hari Bumi.",
                "connection": "Hari sidera mengukur putaran. Hari suria diukur dari satu matahari terbit hingga yang berikutnya."
            },
            "nl": {
                "topic": "Ruimtevaart",
                "title": "Op Venus is een jaar voorbij voordat de planeet één keer om haar as is gedraaid.",
                "explanation": "Een draaiing ten opzichte van de sterren duurt ongeveer 243 aardse dagen. Een baan om de zon duurt er ongeveer 225.",
                "connection": "Een sterrendag meet de aswenteling. Een zonnedag loopt van zonsopkomst tot zonsopkomst."
            },
            "pl": {
                "topic": "Kosmos",
                "title": "Na Wenus rok mija szybciej niż jeden obrót planety wokół osi.",
                "explanation": "Obrót względem gwiazd trwa około 243 ziemskich dni, a obieg wokół Słońca około 225.",
                "connection": "Doba gwiazdowa opisuje obrót planety. Doba słoneczna to czas między kolejnymi wschodami Słońca."
            },
            "pt": {
                "topic": "Espaço",
                "title": "Em Vénus, o ano termina antes de o planeta completar uma rotação.",
                "explanation": "Uma volta em relação às estrelas demora cerca de 243 dias terrestres. Uma órbita em torno do Sol leva cerca de 225.",
                "connection": "A rotação define o dia sideral. O intervalo entre dois nasceres do Sol mede o dia solar."
            },
            "ru": {
                "topic": "Космос",
                "title": "На Венере год заканчивается раньше, чем планета совершает оборот вокруг оси.",
                "explanation": "Оборот относительно звёзд занимает около 243 земных суток, а путь вокруг Солнца — около 225.",
                "connection": "Звёздные сутки измеряют вращение планеты. Солнечные сутки отсчитывают от одного восхода до следующего."
            },
            "sw": {
                "topic": "Anga",
                "title": "Mwaka kwenye Zuhura huishia kabla sayari hiyo haijakamilisha mzunguko mmoja kwenye mhimili wake.",
                "explanation": "Zuhura huchukua takriban siku 243 za Dunia kukamilisha mzunguko mmoja kwenye mhimili wake ukipimwa kwa kutumia nyota. Kulizunguka Jua huchukua takriban siku 225 za Dunia.",
                "connection": "Siku ya nyota hupima mzunguko wa mhimili. Siku ya jua hupimwa kutoka macheo hadi macheo yanayofuata."
            },
            "ta": {
                "topic": "விண்வெளி",
                "title": "வெள்ளி தன் அச்சில் ஒரு சுற்று முடிப்பதற்குள் அங்கு ஓராண்டு முடிந்துவிடும்.",
                "explanation": "நட்சத்திரங்களுடன் ஒப்பிட்டால் வெள்ளி தன்னைத்தானே சுற்ற சுமார் 243 பூமி நாட்கள் ஆகும். சூரியனைச் சுற்ற சுமார் 225 பூமி நாட்கள் ஆகும்.",
                "connection": "விண்மீன் நாள் சுழற்சியின் காலத்தை அளக்கிறது. ஒரு சூரிய உதயத்துக்கும் அடுத்த உதயத்துக்கும் இடைப்பட்ட நேரம் சூரிய நாள்."
            },
            "te": {
                "topic": "అంతరిక్షం",
                "title": "శుక్రుడు తన అక్షంపై ఒకసారి తిరిగేలోపే అక్కడ ఏడాది పూర్తవుతుంది.",
                "explanation": "నక్షత్రాలతో పోలిస్తే ఒకసారి తిరగడానికి శుక్రుడికి సుమారు 243 భూమి రోజులు పడుతుంది. సూర్యుడి చుట్టూ తిరగడానికి సుమారు 225 భూమి రోజులు పడుతుంది.",
                "connection": "నాక్షత్ర దినం భ్రమణ కాలాన్ని కొలుస్తుంది. ఒక సూర్యోదయం నుంచి తదుపరి సూర్యోదయం వరకు సౌర దినం."
            },
            "th": {
                "topic": "อวกาศ",
                "title": "บนดาวศุกร์ หนึ่งปีสิ้นสุดลงก่อนที่ดาวจะหมุนรอบตัวเองครบหนึ่งรอบ",
                "explanation": "เมื่อเทียบกับดาวฤกษ์ ดาวศุกร์หมุนรอบตัวเองหนึ่งรอบในราว 243 วันโลก แต่โคจรรอบดวงอาทิตย์ในราว 225 วันโลก",
                "connection": "วันดาราคติวัดการหมุนรอบตัวเอง ส่วนวันสุริยคติวัดจากดวงอาทิตย์ขึ้นครั้งหนึ่งถึงครั้งถัดไป"
            },
            "tr": {
                "topic": "Uzay",
                "title": "Venüs'te bir yıl, gezegen kendi eksenindeki bir turunu tamamlamadan biter.",
                "explanation": "Venüs yıldızlara göre bir dönüşünü yaklaşık 243 Dünya gününde, Güneş çevresindeki bir turunu ise yaklaşık 225 Dünya gününde tamamlar.",
                "connection": "Yıldız günü dönme süresini, güneş günü ise iki gün doğumu arasındaki süreyi ölçer."
            },
            "uk": {
                "topic": "Космос",
                "title": "На Венері рік закінчується раніше, ніж планета обернеться навколо своєї осі.",
                "explanation": "Один оберт відносно зір триває близько 243 земних діб, а оберт навколо Сонця — близько 225.",
                "connection": "Зоряна доба вимірює обертання планети. Сонячна доба — проміжок між двома сходами Сонця."
            },
            "ur": {
                "topic": "خلا",
                "title": "زہرہ پر ایک سال اس سے پہلے مکمل ہو جاتا ہے کہ سیارہ اپنے محور پر ایک چکر پورا کرے۔",
                "explanation": "ستاروں کے لحاظ سے زہرہ کی ایک محوری گردش تقریباً 243 زمینی دن اور سورج کے گرد ایک چکر تقریباً 225 زمینی دن لیتا ہے۔",
                "connection": "نجمی دن محوری گردش کا دورانیہ ہے۔ شمسی دن دو مسلسل طلوع آفتاب کے درمیان کا وقفہ ہے۔"
            },
            "vi": {
                "topic": "Vũ trụ",
                "title": "Trên Sao Kim, một năm kết thúc trước khi hành tinh tự quay được một vòng.",
                "explanation": "So với các ngôi sao, Sao Kim tự quay một vòng trong khoảng 243 ngày Trái Đất. Nó đi hết một vòng quanh Mặt Trời trong khoảng 225 ngày Trái Đất.",
                "connection": "Ngày sao đo thời gian tự quay. Ngày Mặt Trời có thể tính từ lần Mặt Trời mọc này đến lần kế tiếp."
            },
            "zh-Hans": {
                "topic": "太空",
                "title": "金星的一年比它自转一周还短。",
                "explanation": "相对于恒星，金星自转一周约需243个地球日。它绕太阳一周约需225个地球日。",
                "connection": "恒星日衡量行星的自转，太阳日则以相邻两次日出之间的时间来衡量。"
            },
            "zh-Hant": {
                "topic": "太空",
                "title": "金星的一年比它自轉一圈還短。",
                "explanation": "以恆星為基準，金星自轉一圈約需243個地球日。它繞太陽公轉一圈則約需225個地球日。",
                "connection": "恆星日衡量行星的自轉，太陽日則可用連續兩次日出之間的時間來衡量。"
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Space",
            "ro": "Spatiu",
            "it": "Spazio"
        },
        "source": {
            "publisher": "NASA",
            "url": "https://science.nasa.gov/venus/venus-facts/"
        },
        "copy": {
            "en": {
                "title": "Venus completes a year before one full spin.",
                "explanation": "One rotation takes about 243 Earth days; one orbit takes about 225. That is a sidereal day, measured against the stars.",
                "connection": "A rotation and a sunrise-to-sunrise day are different measurements."
            },
            "ro": {
                "title": "Pe Venus, anul trece inaintea unei rotatii complete.",
                "explanation": "O rotatie dureaza aproximativ 243 de zile terestre, iar o orbita circa 225. Aceasta este ziua siderala, masurata fata de stele.",
                "connection": "Rotatia si intervalul dintre doua rasarituri masoara lucruri diferite."
            },
            "it": {
                "title": "Su Venere, un anno precede una rotazione completa.",
                "explanation": "Una rotazione dura circa 243 giorni terrestri; un'orbita circa 225. È il giorno siderale, misurato rispetto alle stelle.",
                "connection": "Una rotazione e l'intervallo tra due albe sono misure diverse."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "web-public-domain",
        "readingEditions": {
            "fr": {
                "topic": "Technologies",
                "title": "En 1993, le CERN a ouvert son logiciel du Web à tous.",
                "explanation": "Le 30 avril, le CERN a placé dans le domaine public son client Web de base, son serveur et leur code commun. Chacun pouvait dès lors les utiliser et les modifier.",
                "connection": "Cette décision portait sur ces logiciels. Les contenus publiés sur le Web conservent leurs propres conditions d’utilisation."
            },
            "ar": {
                "topic": "التقنية",
                "title": "أتاحت سيرن برمجيات الويب للجميع عام 1993.",
                "explanation": "في 30 أبريل وضعت سيرن برنامج العميل الأساسي للويب والخادم والشيفرة المشتركة في الملك العام، فأمكن للجميع استخدامها وتعديلها.",
                "connection": "تظل للمواد المنشورة على الويب شروط استخدامها الخاصة."
            },
            "bn": {
                "topic": "প্রযুক্তি",
                "title": "১৯৯৩ সালে সার্ন তাদের ওয়েব সফটওয়্যার সবার জন্য উন্মুক্ত করে।",
                "explanation": "৩০ এপ্রিল সার্ন তাদের প্রাথমিক ওয়েব ক্লায়েন্ট, সার্ভার ও উভয়ের সাধারণ কোড পাবলিক ডোমেইনে দেয়। যে কেউ সেগুলি ব্যবহার ও পরিবর্তন করতে পারত।",
                "connection": "ওয়েবে প্রকাশিত লেখাসহ অন্যান্য বিষয়বস্তুর নিজস্ব ব্যবহারের শর্ত রয়েছে।"
            },
            "de": {
                "topic": "Technik",
                "title": "1993 gab das CERN seine Websoftware für alle frei.",
                "explanation": "Am 30. April stellte das CERN seinen grundlegenden Webclient, den Server und den gemeinsamen Code in die Public Domain. Alle durften sie verwenden und verändern.",
                "connection": "Für Inhalte im Web gelten weiterhin deren jeweilige Nutzungsbedingungen."
            },
            "es": {
                "topic": "Tecnología",
                "title": "El CERN puso su software de la Web al alcance de todos en 1993.",
                "explanation": "El 30 de abril dejó en el dominio público su cliente web básico, el servidor y el código compartido. Cualquiera podía usarlos y modificarlos.",
                "connection": "Los contenidos publicados en la Web conservan sus propias condiciones de uso."
            },
            "fa": {
                "topic": "فناوری",
                "title": "سرن در سال ۱۹۹۳ نرم‌افزار وب خود را در دسترس همگان گذاشت.",
                "explanation": "سرن در ۳۰ آوریل برنامهٔ پایهٔ کارخواه وب، سرور و کد مشترک آن‌ها را در مالکیت عمومی قرار داد. همه می‌توانستند از آن‌ها استفاده کنند و تغییرشان دهند.",
                "connection": "مطالب منتشرشده در وب شرایط استفادهٔ خود را دارند."
            },
            "fil": {
                "topic": "Teknolohiya",
                "title": "Noong 1993, binuksan ng CERN sa lahat ang software nito para sa Web.",
                "explanation": "Noong Abril 30, inilagay ng CERN sa pampublikong dominyo ang batayang web client, server at kodigong pareho nilang ginagamit. Sinuman ay maaaring gumamit at magbago ng mga ito.",
                "connection": "May sariling kondisyon ng paggamit ang bawat nilalamang inilalathala sa Web."
            },
            "he": {
                "topic": "טכנולוגיה",
                "title": "בשנת 1993 פתחה CERN את תוכנת הרשת שלה לשימוש הכלל.",
                "explanation": "ב־30 באפריל העבירה CERN לנחלת הכלל את תוכנת הלקוח הבסיסית, את השרת ואת הקוד המשותף שלהם. כל אדם היה רשאי להשתמש בהם ולשנותם.",
                "connection": "לתכנים המתפרסמים ברשת יש תנאי שימוש משלהם."
            },
            "hi": {
                "topic": "प्रौद्योगिकी",
                "title": "1993 में सर्न ने अपना वेब सॉफ़्टवेयर सबके लिए खोल दिया।",
                "explanation": "30 अप्रैल को सर्न ने बुनियादी वेब क्लाइंट, सर्वर और उनके साझा कोड को सार्वजनिक डोमेन में रखा। कोई भी उनका उपयोग और उनमें बदलाव कर सकता था।",
                "connection": "वेब पर प्रकाशित सामग्री की अपनी उपयोग शर्तें होती हैं।"
            },
            "id": {
                "topic": "Teknologi",
                "title": "Pada 1993, CERN membuka perangkat lunak Web untuk semua orang.",
                "explanation": "Pada 30 April, CERN menempatkan klien web dasar, peladen, dan kode bersama ke dalam domain publik. Siapa pun dapat memakai dan mengubahnya.",
                "connection": "Konten yang diterbitkan di Web tetap memiliki ketentuan penggunaan masing-masing."
            },
            "ja": {
                "topic": "技術",
                "title": "CERNは1993年、ウェブのソフトウェアを誰でも使えるようにした。",
                "explanation": "4月30日、CERNは基本的なウェブクライアント、サーバー、共通コードをパブリックドメインに置いた。誰でも利用や改変ができるようになった。",
                "connection": "ウェブで公開される個々のコンテンツには、それぞれの利用条件がある。"
            },
            "ko": {
                "topic": "기술",
                "title": "1993년 CERN은 웹 소프트웨어를 누구나 쓸 수 있도록 공개했다.",
                "explanation": "4월 30일 CERN은 기본 웹 클라이언트와 서버, 공통 코드를 퍼블릭 도메인으로 공개했다. 누구나 사용하고 수정할 수 있게 됐다.",
                "connection": "웹에 올라오는 개별 콘텐츠에는 각자의 이용 조건이 적용된다."
            },
            "ms": {
                "topic": "Teknologi",
                "title": "Pada 1993, CERN membuka perisian Web kepada semua.",
                "explanation": "Pada 30 April, CERN meletakkan klien web asas, pelayan dan kod yang dikongsi dalam domain awam. Sesiapa sahaja boleh menggunakan dan mengubahnya.",
                "connection": "Kandungan yang diterbitkan di Web masih tertakluk pada syarat penggunaan masing-masing."
            },
            "nl": {
                "topic": "Technologie",
                "title": "CERN maakte zijn websoftware in 1993 voor iedereen beschikbaar.",
                "explanation": "Op 30 april bracht CERN de basiswebclient, de server en de gedeelde code in het publieke domein. Iedereen mocht ze gebruiken en aanpassen.",
                "connection": "Voor de inhoud van websites blijven de eigen gebruiksvoorwaarden gelden."
            },
            "pl": {
                "topic": "Technologia",
                "title": "W 1993 roku CERN udostępnił wszystkim swoje oprogramowanie WWW.",
                "explanation": "30 kwietnia CERN przekazał do domeny publicznej podstawowego klienta WWW, serwer i ich wspólny kod. Każdy mógł ich używać i je modyfikować.",
                "connection": "Treści publikowane w sieci zachowują własne warunki użytkowania."
            },
            "pt": {
                "topic": "Tecnologia",
                "title": "Em 1993, o CERN disponibilizou a todos o seu software da Web.",
                "explanation": "Em 30 de abril, colocou em domínio público o cliente web básico, o servidor e o código comum. Qualquer pessoa podia usá-los e modificá-los.",
                "connection": "Os conteúdos publicados na Web mantêm as suas próprias condições de utilização."
            },
            "ru": {
                "topic": "Технологии",
                "title": "В 1993 году ЦЕРН открыл всем доступ к своему программному обеспечению для Всемирной паутины.",
                "explanation": "30 апреля ЦЕРН передал в общественное достояние базовый веб-клиент, сервер и их общий код. Любой желающий мог использовать и изменять эти программы.",
                "connection": "У опубликованных в интернете материалов остаются собственные условия использования."
            },
            "sw": {
                "topic": "Teknolojia",
                "title": "Mwaka 1993, CERN ilifungua programu zake za Wavuti zitumiwe na kila mtu.",
                "explanation": "Tarehe 30 Aprili, CERN iliweka programu ya msingi ya kufikia Wavuti, seva na msimbo uliotumiwa na zote mbili katika milki ya umma. Mtu yeyote angeweza kuzitumia na kuzibadili.",
                "connection": "Maudhui yanayochapishwa kwenye Wavuti yana masharti yake ya matumizi."
            },
            "ta": {
                "topic": "தொழில்நுட்பம்",
                "title": "1993 இல் செர்ன் தனது வலை மென்பொருளை அனைவருக்கும் திறந்துவிட்டது.",
                "explanation": "ஏப்ரல் 30 அன்று அடிப்படை வலைக் கிளையன்ட், சேவையகம், அவற்றின் பொதுக் குறியீடு ஆகியவற்றைச் செர்ன் பொதுவுடைமையாக்கியது. எவரும் அவற்றைப் பயன்படுத்தவும் மாற்றவும் முடிந்தது.",
                "connection": "வலையில் வெளியிடப்படும் உள்ளடக்கங்களுக்கு அவற்றுக்கே உரிய பயன்பாட்டு விதிகள் உள்ளன."
            },
            "te": {
                "topic": "సాంకేతికత",
                "title": "1993లో సెర్న్ తన వెబ్ సాఫ్ట్‌వేర్‌ను అందరికీ అందుబాటులో ఉంచింది.",
                "explanation": "ఏప్రిల్ 30న సెర్న్ ప్రాథమిక వెబ్ క్లయింట్, సర్వర్, వాటి ఉమ్మడి కోడ్‌ను పబ్లిక్ డొమైన్‌లో పెట్టింది. ఎవరైనా వాటిని వాడుకోవచ్చు, మార్చుకోవచ్చు.",
                "connection": "వెబ్‌లో ప్రచురించే విషయాలకు వాటి సొంత వినియోగ నిబంధనలు ఉంటాయి."
            },
            "th": {
                "topic": "เทคโนโลยี",
                "title": "เซิร์นเปิดซอฟต์แวร์เว็บให้ทุกคนใช้ได้ในปี 1993",
                "explanation": "เมื่อวันที่ 30 เมษายน เซิร์นนำโปรแกรมลูกข่ายเว็บพื้นฐาน เซิร์ฟเวอร์ และโค้ดที่ใช้ร่วมกันเข้าสู่สาธารณสมบัติ ทุกคนจึงใช้และแก้ไขได้",
                "connection": "เนื้อหาที่เผยแพร่บนเว็บแต่ละชิ้นยังมีเงื่อนไขการใช้งานของตัวเอง"
            },
            "tr": {
                "topic": "Teknoloji",
                "title": "CERN, Web yazılımını 1993'te herkesin kullanımına açtı.",
                "explanation": "CERN 30 Nisan'da temel Web istemcisini, sunucusunu ve ortak kodunu kamu malı olarak yayımladı. Herkes bunları kullanabilir ve değiştirebilirdi.",
                "connection": "Web'de yayımlanan içeriklerin kendi kullanım koşulları vardır."
            },
            "uk": {
                "topic": "Технології",
                "title": "У 1993 році ЦЕРН відкрив усім доступ до свого програмного забезпечення для Всесвітньої павутини.",
                "explanation": "30 квітня ЦЕРН передав у суспільне надбання базовий вебклієнт, сервер та їхній спільний код. Будь-хто міг ними користуватися й змінювати їх.",
                "connection": "Матеріали, опубліковані в мережі, мають власні умови використання."
            },
            "ur": {
                "topic": "ٹیکنالوجی",
                "title": "سرن نے 1993 میں اپنا ویب سافٹ ویئر سب کے لیے کھول دیا۔",
                "explanation": "30 اپریل کو سرن نے بنیادی ویب کلائنٹ، سرور اور ان کا مشترکہ کوڈ ملکیت عامہ میں دے دیا۔ ہر شخص انہیں استعمال اور تبدیل کر سکتا تھا۔",
                "connection": "ویب پر شائع ہونے والے مواد پر اس کی اپنی شرائط لاگو ہوتی ہیں۔"
            },
            "vi": {
                "topic": "Công nghệ",
                "title": "Năm 1993, CERN mở phần mềm Web cho mọi người.",
                "explanation": "Ngày 30 tháng 4, CERN đưa phần mềm máy khách Web cơ bản, máy chủ và mã dùng chung vào phạm vi công cộng. Ai cũng có thể dùng và sửa đổi chúng.",
                "connection": "Nội dung đăng trên Web vẫn có điều kiện sử dụng riêng."
            },
            "zh-Hans": {
                "topic": "科技",
                "title": "1993年，欧洲核子研究中心向所有人开放了万维网软件。",
                "explanation": "4月30日，该中心将基础网页客户端、服务器和共用代码置于公有领域，任何人都可以使用和修改。",
                "connection": "网上发布的内容仍各有自己的使用条件。"
            },
            "zh-Hant": {
                "topic": "科技",
                "title": "1993年，歐洲核子研究中心向大眾開放了全球資訊網的軟體。",
                "explanation": "4月30日，該中心將基本的網頁用戶端、伺服器及共用程式碼釋出至公共領域，任何人都能使用和修改。",
                "connection": "網站上刊載的內容仍各有自己的使用條件。"
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Technology",
            "ro": "Tehnologie",
            "it": "Tecnologia"
        },
        "source": {
            "publisher": "CERN",
            "url": "https://home.cern/science/computing/the-birth-of-the-web/licensing-web/"
        },
        "copy": {
            "en": {
                "title": "CERN opened its Web software to everyone in 1993.",
                "explanation": "On 30 April, CERN put its basic Web client, server and common code into the public domain, allowing anyone to use and modify them.",
                "connection": "The release concerned software, not ownership of everything on the Web."
            },
            "ro": {
                "title": "CERN a deschis software-ul Web tuturor in 1993.",
                "explanation": "Pe 30 aprilie, CERN a trecut clientul Web de baza, serverul si codul comun in domeniul public, permitand utilizarea si modificarea lor.",
                "connection": "Decizia privea software-ul, nu toate materialele publicate pe Web."
            },
            "it": {
                "title": "Nel 1993 CERN aprì a tutti il software del Web.",
                "explanation": "Il 30 aprile CERN rese di pubblico dominio il client Web di base, il server e il codice comune, permettendone uso e modifica.",
                "connection": "La decisione riguardava il software, non ogni contenuto del Web."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "banana-berry",
        "readingEditions": {
            "fr": {
                "topic": "Botanique",
                "title": "En botanique, la banane est une baie.",
                "explanation": "Les botanistes de Kew classent la banane parmi les baies. Cette catégorie décrit la manière dont le fruit se forme à partir de la fleur.",
                "connection": "En cuisine, on classe souvent les fruits selon leur goût ou leur usage. En botanique, on observe leur développement."
            },
            "ar": {
                "topic": "علم النبات",
                "title": "الموز من الثمار العنبية في التصنيف النباتي.",
                "explanation": "يصنف علماء النبات في حدائق كيو الموز بحسب الطريقة التي تتكون بها الثمرة من الزهرة.",
                "connection": "في المطبخ نصنف الفاكهة غالبا بحسب طعمها أو طريقة استعمالها."
            },
            "bn": {
                "topic": "উদ্ভিদবিদ্যা",
                "title": "উদ্ভিদবিদ্যার হিসাবে কলা এক ধরনের বেরি।",
                "explanation": "কিউয়ের উদ্ভিদবিদেরা ফুল থেকে ফল কীভাবে গড়ে ওঠে তা দেখে কলাকে এই শ্রেণিতে রাখেন।",
                "connection": "রান্নাঘরে ফলকে প্রায়ই স্বাদ বা ব্যবহার অনুযায়ী ভাগ করা হয়।"
            },
            "de": {
                "topic": "Botanik",
                "title": "Botanisch gesehen ist die Banane eine Beere.",
                "explanation": "Die Fachleute in Kew ordnen sie danach ein, wie sich die Frucht aus der Blüte entwickelt.",
                "connection": "In der Küche richten wir uns bei der Einteilung oft nach Geschmack und Verwendung."
            },
            "es": {
                "topic": "Botánica",
                "title": "Para la botánica, el plátano es una baya.",
                "explanation": "Los botánicos de Kew lo clasifican por la forma en que el fruto se desarrolla a partir de la flor.",
                "connection": "En la cocina solemos agrupar las frutas por su sabor o por cómo las usamos."
            },
            "fa": {
                "topic": "گیاه‌شناسی",
                "title": "موز از نظر گیاه‌شناسی نوعی سته است.",
                "explanation": "گیاه‌شناسان کیو موز را بر پایهٔ چگونگی رشد میوه از گل در گروه سته‌ها جای می‌دهند.",
                "connection": "در آشپزی معمولاً میوه‌ها را بر اساس مزه یا کاربردشان دسته‌بندی می‌کنیم."
            },
            "fil": {
                "topic": "Botanika",
                "title": "Sa botanika, isang uri ng berry ang saging.",
                "explanation": "Ibinabatay ng mga botanista sa Kew ang pag-uuri sa paraan ng pagbuo ng bunga mula sa bulaklak.",
                "connection": "Sa kusina, madalas nating ipangkat ang mga prutas ayon sa lasa o gamit."
            },
            "he": {
                "topic": "בוטניקה",
                "title": "מבחינה בוטנית הבננה היא ענבה.",
                "explanation": "הבוטנאים בגני קיו מסווגים אותה לפי האופן שבו הפרי מתפתח מן הפרח.",
                "connection": "במטבח אנחנו מחלקים פירות לעיתים קרובות לפי הטעם או השימוש."
            },
            "hi": {
                "topic": "वनस्पति विज्ञान",
                "title": "वनस्पति विज्ञान में केला एक बेरी है।",
                "explanation": "क्यू के वनस्पति विज्ञानी केले का वर्गीकरण इस आधार पर करते हैं कि फूल से फल कैसे विकसित होता है।",
                "connection": "रसोई में हम फलों को अक्सर उनके स्वाद या इस्तेमाल के हिसाब से बाँटते हैं।"
            },
            "id": {
                "topic": "Botani",
                "title": "Secara botani, pisang termasuk buah buni.",
                "explanation": "Ahli botani di Kew menggolongkan pisang berdasarkan cara buah berkembang dari bunga.",
                "connection": "Di dapur, buah sering dikelompokkan menurut rasa atau kegunaannya."
            },
            "ja": {
                "topic": "植物学",
                "title": "植物学ではバナナはベリーの仲間に当たる。",
                "explanation": "キュー王立植物園では、花から果実がどのように育つかを基準に、バナナを液果に分類している。",
                "connection": "料理では、果物を味や使い方で分けることが多い。"
            },
            "ko": {
                "topic": "식물학",
                "title": "식물학에서 바나나는 장과에 속한다.",
                "explanation": "영국 큐 식물원의 식물학자들은 꽃에서 열매가 어떻게 발달하는지를 기준으로 바나나를 장과로 분류한다.",
                "connection": "주방에서는 흔히 맛이나 쓰임새를 기준으로 과일을 나눈다."
            },
            "ms": {
                "topic": "Botani",
                "title": "Dalam botani, pisang tergolong sebagai buah beri.",
                "explanation": "Ahli botani di Kew mengelaskannya berdasarkan cara buah berkembang daripada bunga.",
                "connection": "Di dapur, buah-buahan biasanya dikelompokkan mengikut rasa atau kegunaan."
            },
            "nl": {
                "topic": "Plantkunde",
                "title": "Volgens de plantkunde is een banaan een bes.",
                "explanation": "De botanici van Kew kijken voor die indeling naar de manier waarop de vrucht uit de bloem ontstaat.",
                "connection": "In de keuken delen we vruchten vaak in op smaak of gebruik."
            },
            "pl": {
                "topic": "Botanika",
                "title": "Z punktu widzenia botaniki banan jest jagodą.",
                "explanation": "Botanicy z Kew zaliczają go do jagód ze względu na sposób, w jaki owoc rozwija się z kwiatu.",
                "connection": "W kuchni owoce dzielimy często według smaku lub zastosowania."
            },
            "pt": {
                "topic": "Botânica",
                "title": "Para a botânica, a banana é uma baga.",
                "explanation": "Os botânicos de Kew classificam a banana pela maneira como o fruto se desenvolve a partir da flor.",
                "connection": "Na cozinha, o sabor e o uso costumam orientar as categorias."
            },
            "ru": {
                "topic": "Ботаника",
                "title": "С точки зрения ботаники банан — ягода.",
                "explanation": "Ботаники из Кью относят его к ягодам по тому, как плод развивается из цветка.",
                "connection": "В кулинарии плоды часто группируют по вкусу и способу использования."
            },
            "sw": {
                "topic": "Botania",
                "title": "Kibotania, ndizi ni aina ya beri.",
                "explanation": "Wataalamu wa mimea wa Kew huiainisha kwa kuangalia jinsi tunda linavyokua kutoka kwenye ua.",
                "connection": "Jikoni, mara nyingi tunapanga matunda kulingana na ladha au matumizi yake."
            },
            "ta": {
                "topic": "தாவரவியல்",
                "title": "தாவரவியல்படி வாழைப்பழம் பெர்ரி வகையைச் சேர்ந்தது.",
                "explanation": "கியூ தாவரவியலாளர்கள் மலரிலிருந்து கனி எவ்வாறு உருவாகிறது என்பதை வைத்து வாழைப்பழத்தை வகைப்படுத்துகிறார்கள்.",
                "connection": "சமையலில் பழங்களைப் பெரும்பாலும் சுவை அல்லது பயன்பாட்டின் அடிப்படையில் பிரிக்கிறோம்."
            },
            "te": {
                "topic": "వృక్షశాస్త్రం",
                "title": "వృక్షశాస్త్రం ప్రకారం అరటిపండు బెర్రీ రకానికి చెందుతుంది.",
                "explanation": "క్యూ వృక్షశాస్త్రవేత్తలు పువ్వు నుంచి పండు ఏర్పడే తీరును బట్టి అరటిని ఈ వర్గంలో చేర్చారు.",
                "connection": "వంటగదిలో పండ్లను సాధారణంగా రుచి లేదా వాడకాన్ని బట్టి వర్గీకరిస్తాం."
            },
            "th": {
                "topic": "พฤกษศาสตร์",
                "title": "ในทางพฤกษศาสตร์ กล้วยจัดเป็นผลแบบเบอร์รี",
                "explanation": "นักพฤกษศาสตร์ที่สวนคิวจัดกลุ่มกล้วยโดยดูว่าผลพัฒนามาจากดอกอย่างไร",
                "connection": "ในครัว เรามักแบ่งผลไม้ตามรสชาติหรือวิธีนำไปใช้"
            },
            "tr": {
                "topic": "Botanik",
                "title": "Botanik açıdan muz, üzümsü bir meyvedir.",
                "explanation": "Kew botanikçileri muzu, meyvenin çiçekten nasıl geliştiğine bakarak bu gruba alır.",
                "connection": "Mutfakta meyveleri çoğu zaman tatlarına ve kullanım biçimlerine göre ayırırız."
            },
            "uk": {
                "topic": "Ботаніка",
                "title": "З погляду ботаніки банан — ягода.",
                "explanation": "Ботаніки з К'ю зараховують його до ягід за тим, як плід розвивається з квітки.",
                "connection": "У кулінарії плоди часто групують за смаком чи способом використання."
            },
            "ur": {
                "topic": "نباتیات",
                "title": "نباتیات کی رو سے کیلا بیری کی ایک قسم ہے۔",
                "explanation": "کیو کے ماہرین اس بات کو دیکھ کر درجہ بندی کرتے ہیں کہ پھول سے پھل کیسے بنتا ہے۔",
                "connection": "باورچی خانے میں پھلوں کو عموماً ذائقے یا استعمال کے لحاظ سے تقسیم کیا جاتا ہے۔"
            },
            "vi": {
                "topic": "Thực vật học",
                "title": "Theo thực vật học, chuối thuộc loại quả mọng.",
                "explanation": "Các nhà thực vật học ở Kew xếp loại chuối dựa vào cách quả phát triển từ hoa.",
                "connection": "Trong bếp, ta thường phân nhóm trái cây theo hương vị hoặc cách sử dụng."
            },
            "zh-Hans": {
                "topic": "植物学",
                "title": "从植物学角度看，香蕉是浆果。",
                "explanation": "英国邱园的植物学家把香蕉归为浆果，依据是果实从花发育而成的方式。",
                "connection": "在厨房里，人们常按口味或用途给水果分类。"
            },
            "zh-Hant": {
                "topic": "植物學",
                "title": "從植物學的角度來看，香蕉是漿果。",
                "explanation": "英國邱園的植物學家將香蕉歸為漿果，依據的是果實從花發育而成的方式。",
                "connection": "在廚房裡，我們常依口味或用途替水果分類。"
            }
        },
        "category": "10000000",
        "topic": {
            "en": "Food",
            "ro": "Alimentatie",
            "it": "Alimentazione"
        },
        "source": {
            "publisher": "Royal Botanic Gardens, Kew",
            "url": "https://www.kew.org/plants/cavendish-banana"
        },
        "copy": {
            "en": {
                "title": "A banana is a berry, botanically speaking.",
                "explanation": "Kew classifies banana fruits as berries. The botanical category describes how a fruit develops from a flower, not its size or how we eat it.",
                "connection": "Everyday food names and botanical categories do different jobs."
            },
            "ro": {
                "title": "Botanic vorbind, banana este o baca.",
                "explanation": "Kew clasifica fructul bananierului drept baca. Categoria botanica descrie dezvoltarea din floare, nu dimensiunea fructului sau felul in care il mancam.",
                "connection": "Denumirile culinare si categoriile botanice au scopuri diferite."
            },
            "it": {
                "title": "Dal punto di vista botanico, la banana è una bacca.",
                "explanation": "Kew classifica il frutto del banano come bacca. La categoria descrive lo sviluppo dal fiore, non le dimensioni o il modo di consumarlo.",
                "connection": "I nomi culinari e le categorie botaniche hanno scopi diversi."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "ocean-oxygen",
        "readingEditions": {
            "fr": {
                "topic": "Océans",
                "title": "L’océan produit environ la moitié de l’oxygène de la planète.",
                "explanation": "Cette production vient surtout du plancton qui pratique la photosynthèse. Les organismes marins consomment à peu près autant d’oxygène. Celui de l’atmosphère s’est accumulé sur de très longues périodes.",
                "connection": "Pour comprendre le bilan de l’oxygène, il faut tenir compte de sa production et de sa consommation."
            },
            "ar": {
                "topic": "المحيطات",
                "title": "ينتج المحيط نحو نصف الأكسجين الذي يتولد على الأرض.",
                "explanation": "يأتي معظم هذا الإنتاج من العوالق التي تقوم بالتمثيل الضوئي. وتستهلك الكائنات البحرية كمية مقاربة. أما أكسجين الغلاف الجوي فتراكم على مدى أزمنة طويلة جدا.",
                "connection": "يتطلب حساب الأكسجين المتبقي مراعاة الإنتاج والاستهلاك معا."
            },
            "bn": {
                "topic": "মহাসাগর",
                "title": "পৃথিবীতে উৎপন্ন অক্সিজেনের প্রায় অর্ধেক আসে মহাসাগর থেকে।",
                "explanation": "এর সিংহভাগ তৈরি করে সালোকসংশ্লেষকারী প্ল্যাঙ্কটন। সামুদ্রিক জীব প্রায় সমপরিমাণ অক্সিজেন ব্যবহার করে। বায়ুমণ্ডলের অক্সিজেন জমেছে সুদীর্ঘ সময় ধরে।",
                "connection": "অক্সিজেনের ভারসাম্য বুঝতে উৎপাদন ও ব্যবহার দুইয়ের হিসাবই দরকার।"
            },
            "de": {
                "topic": "Ozeane",
                "title": "Der Ozean erzeugt ungefähr die Hälfte des Sauerstoffs der Erde.",
                "explanation": "Der größte Anteil stammt von Plankton, das Fotosynthese betreibt. Meeresorganismen verbrauchen etwa ebenso viel. Der Sauerstoff der Atmosphäre hat sich über sehr lange Zeiträume angesammelt.",
                "connection": "Für die Sauerstoffbilanz zählen sowohl die Produktion als auch der Verbrauch."
            },
            "es": {
                "topic": "Océanos",
                "title": "El océano produce cerca de la mitad del oxígeno de la Tierra.",
                "explanation": "La mayor parte proviene del plancton que realiza la fotosíntesis. La vida marina consume una cantidad parecida. El oxígeno atmosférico se ha acumulado durante periodos inmensos.",
                "connection": "Para calcular cuánto oxígeno queda hay que considerar tanto la producción como el consumo."
            },
            "fa": {
                "topic": "اقیانوس‌ها",
                "title": "اقیانوس حدود نیمی از اکسیژن تولیدشده روی زمین را می‌سازد.",
                "explanation": "بیشتر این اکسیژن را پلانکتون‌ها با فتوسنتز تولید می‌کنند. جانداران دریایی تقریباً همین مقدار را مصرف می‌کنند. اکسیژن جو طی دوره‌های بسیار طولانی انباشته شده است.",
                "connection": "برای محاسبهٔ اکسیژن باقی‌مانده باید هم تولید و هم مصرف را در نظر گرفت."
            },
            "fil": {
                "topic": "Karagatan",
                "title": "Sa karagatan nagmumula ang halos kalahati ng oxygen na nalilikha sa Daigdig.",
                "explanation": "Karamihan dito ay gawa ng plankton sa pamamagitan ng potosintesis. Halos ganoon din karami ang nagagamit ng mga organismo sa dagat. Ang oxygen sa atmospera ay naipon sa napakahabang panahon.",
                "connection": "Para matantiya ang natitirang oxygen, kailangang isaalang-alang ang produksyon at pagkonsumo."
            },
            "he": {
                "topic": "אוקיינוסים",
                "title": "האוקיינוס מייצר כמחצית מהחמצן שנוצר בכדור הארץ.",
                "explanation": "רוב הכמות הזאת נוצרת בפוטוסינתזה של פלנקטון. יצורים ימיים צורכים כמות דומה. החמצן שבאטמוספרה הצטבר במשך פרקי זמן עצומים.",
                "connection": "כדי להבין את מאזן החמצן צריך להביא בחשבון גם ייצור וגם צריכה."
            },
            "hi": {
                "topic": "महासागर",
                "title": "पृथ्वी पर बनने वाली ऑक्सीजन का लगभग आधा हिस्सा महासागर पैदा करता है।",
                "explanation": "इसमें सबसे बड़ा योगदान प्रकाश संश्लेषण करने वाले प्लवकों का है। समुद्री जीव लगभग इतनी ही ऑक्सीजन खर्च करते हैं। वायुमंडल की ऑक्सीजन बहुत लंबे समय में जमा हुई है।",
                "connection": "ऑक्सीजन का संतुलन समझने के लिए उत्पादन और खपत दोनों देखना ज़रूरी है।"
            },
            "id": {
                "topic": "Samudra",
                "title": "Laut menghasilkan sekitar separuh oksigen yang diproduksi di Bumi.",
                "explanation": "Sebagian besar produksi itu berasal dari plankton yang berfotosintesis. Makhluk laut memakai oksigen dalam jumlah yang kurang lebih sama. Oksigen di atmosfer terakumulasi dalam waktu yang sangat panjang.",
                "connection": "Neraca oksigen memperhitungkan produksi sekaligus konsumsinya."
            },
            "ja": {
                "topic": "海洋",
                "title": "地球でつくられる酸素のおよそ半分は海から生まれる。",
                "explanation": "海での生産の大半を担うのは光合成をするプランクトン。海洋生物はそれとほぼ同量の酸素を消費する。大気中の酸素は非常に長い時間をかけて蓄積してきた。",
                "connection": "酸素の収支を見るには、生産量と消費量の両方を考える。"
            },
            "ko": {
                "topic": "바다",
                "title": "지구에서 만들어지는 산소의 대략 절반은 바다에서 나온다.",
                "explanation": "바다에서 산소를 가장 많이 만드는 것은 광합성을 하는 플랑크톤이다. 해양 생물은 이와 비슷한 양을 소비한다. 대기 중 산소는 아주 오랜 시간에 걸쳐 쌓였다.",
                "connection": "산소 수지를 따질 때는 생산량과 소비량을 함께 봐야 한다."
            },
            "ms": {
                "topic": "Lautan",
                "title": "Lautan menghasilkan kira-kira separuh oksigen yang dihasilkan di Bumi.",
                "explanation": "Kebanyakannya datang daripada plankton yang menjalankan fotosintesis. Hidupan laut menggunakan jumlah yang hampir sama. Oksigen di atmosfera terkumpul dalam tempoh yang amat panjang.",
                "connection": "Imbangan oksigen mengambil kira penghasilan dan penggunaannya."
            },
            "nl": {
                "topic": "Oceanen",
                "title": "De oceaan produceert ongeveer de helft van de zuurstof op aarde.",
                "explanation": "Het grootste deel komt van plankton dat aan fotosynthese doet. Het zeeleven verbruikt ongeveer evenveel. De zuurstof in de atmosfeer heeft zich over zeer lange tijd opgehoopt.",
                "connection": "Voor de zuurstofbalans tellen zowel productie als verbruik mee."
            },
            "pl": {
                "topic": "Oceany",
                "title": "Ocean wytwarza mniej więcej połowę tlenu na Ziemi.",
                "explanation": "Większość tej ilości powstaje dzięki fotosyntezie planktonu. Organizmy morskie zużywają zbliżoną ilość tlenu. Tlen w atmosferze gromadził się przez bardzo długi czas.",
                "connection": "Bilans tlenu uwzględnia zarówno jego wytwarzanie, jak i zużycie."
            },
            "pt": {
                "topic": "Oceanos",
                "title": "O oceano produz cerca de metade do oxigénio da Terra.",
                "explanation": "A maior parte desta produção vem do plâncton que faz fotossíntese. A vida marinha consome uma quantidade semelhante. O oxigénio da atmosfera acumulou-se durante períodos imensos.",
                "connection": "O saldo depende tanto da produção como do consumo de oxigénio."
            },
            "ru": {
                "topic": "Океаны",
                "title": "Океан вырабатывает примерно половину кислорода на Земле.",
                "explanation": "Основную часть даёт планктон, способный к фотосинтезу. Морские организмы потребляют примерно столько же. Кислород атмосферы накапливался на протяжении огромных промежутков времени.",
                "connection": "Чтобы оценить кислородный баланс, учитывают и выработку, и потребление."
            },
            "sw": {
                "topic": "Bahari",
                "title": "Bahari huzalisha takriban nusu ya oksijeni inayozalishwa duniani.",
                "explanation": "Sehemu kubwa hutokana na planktoni zinazofanya usanisinuru. Viumbe vya baharini hutumia karibu kiasi hicho hicho. Oksijeni ya angani imejikusanya kwa muda mrefu mno.",
                "connection": "Ili kuelewa kiasi cha oksijeni kinachobaki, zingatia uzalishaji na matumizi."
            },
            "ta": {
                "topic": "பெருங்கடல்கள்",
                "title": "பூமியில் உற்பத்தியாகும் ஆக்சிஜனில் சுமார் பாதி பெருங்கடல்களில் உருவாகிறது.",
                "explanation": "இதில் பெரும்பகுதியை ஒளிச்சேர்க்கை செய்யும் மிதவை உயிரினங்கள் உருவாக்குகின்றன. கடல்வாழ் உயிரினங்கள் கிட்டத்தட்ட அதே அளவு ஆக்சிஜனைப் பயன்படுத்துகின்றன. வளிமண்டல ஆக்சிஜன் மிக நீண்ட காலத்தில் சேர்ந்தது.",
                "connection": "ஆக்சிஜன் சமநிலையைப் புரிந்துகொள்ள உற்பத்தி, நுகர்வு இரண்டையும் கணக்கிட வேண்டும்."
            },
            "te": {
                "topic": "మహాసముద్రాలు",
                "title": "భూమిపై ఉత్పత్తయ్యే ఆక్సిజన్‌లో సుమారు సగం సముద్రాల నుంచి వస్తుంది.",
                "explanation": "ఇందులో అధిక భాగాన్ని కిరణజన్య సంయోగక్రియ చేసే ప్లాంక్టన్ ఉత్పత్తి చేస్తుంది. సముద్ర జీవులు దాదాపు అంతే ఆక్సిజన్‌ను వాడుకుంటాయి. వాతావరణంలోని ఆక్సిజన్ అత్యంత సుదీర్ఘ కాలంలో పోగైంది.",
                "connection": "ఆక్సిజన్ సమతుల్యతను అర్థం చేసుకోవాలంటే ఉత్పత్తినీ వినియోగాన్నీ పరిగణించాలి."
            },
            "th": {
                "topic": "มหาสมุทร",
                "title": "มหาสมุทรผลิตออกซิเจนราวครึ่งหนึ่งของที่ผลิตได้บนโลก",
                "explanation": "ส่วนใหญ่เกิดจากแพลงก์ตอนที่สังเคราะห์ด้วยแสง สิ่งมีชีวิตในทะเลใช้ออกซิเจนในปริมาณใกล้เคียงกัน ส่วนออกซิเจนในบรรยากาศสะสมมาเป็นเวลายาวนานมาก",
                "connection": "การดูสมดุลออกซิเจนต้องนับทั้งปริมาณที่ผลิตและที่ถูกใช้ไป"
            },
            "tr": {
                "topic": "Okyanuslar",
                "title": "Dünya'da üretilen oksijenin yaklaşık yarısı okyanustan gelir.",
                "explanation": "Bu üretimin büyük bölümünü fotosentez yapan plankton sağlar. Deniz canlıları yaklaşık aynı miktarda oksijen tüketir. Atmosferdeki oksijen ise çok uzun sürelerde birikmiştir.",
                "connection": "Oksijen dengesini anlamak için üretimle birlikte tüketimi de hesaba katmak gerekir."
            },
            "uk": {
                "topic": "Океани",
                "title": "Океан виробляє приблизно половину кисню на Землі.",
                "explanation": "Більшу частину дає планктон, здатний до фотосинтезу. Морські організми споживають приблизно стільки ж. Кисень в атмосфері накопичувався впродовж дуже тривалого часу.",
                "connection": "Для кисневого балансу важливі і виробництво, і споживання."
            },
            "ur": {
                "topic": "سمندر",
                "title": "زمین پر بننے والی آکسیجن کا تقریباً نصف سمندر پیدا کرتا ہے۔",
                "explanation": "اس کا بیشتر حصہ ضیائی تالیف کرنے والے پلانکٹن سے آتا ہے۔ سمندری جاندار تقریباً اتنی ہی آکسیجن استعمال کر لیتے ہیں۔ فضا کی آکسیجن بہت طویل عرصے میں جمع ہوئی ہے۔",
                "connection": "آکسیجن کا توازن جاننے کے لیے پیداوار اور کھپت دونوں کو دیکھنا پڑتا ہے۔"
            },
            "vi": {
                "topic": "Đại dương",
                "title": "Đại dương tạo ra khoảng một nửa lượng oxy được sản xuất trên Trái Đất.",
                "explanation": "Phần lớn lượng này đến từ sinh vật phù du có khả năng quang hợp. Sinh vật biển tiêu thụ một lượng gần tương đương. Oxy trong khí quyển đã tích lũy qua những khoảng thời gian rất dài.",
                "connection": "Muốn biết lượng oxy còn lại, cần tính cả lượng tạo ra lẫn lượng tiêu thụ."
            },
            "zh-Hans": {
                "topic": "海洋",
                "title": "地球上产生的氧气约有一半来自海洋。",
                "explanation": "海洋制氧主要靠能进行光合作用的浮游生物。海洋生物消耗的氧气量与此大致相当。大气中的氧气经历了极其漫长的积累。",
                "connection": "了解氧气的收支，需要同时考虑产生量和消耗量。"
            },
            "zh-Hant": {
                "topic": "海洋",
                "title": "地球上產生的氧氣，約有一半來自海洋。",
                "explanation": "海洋製氧主要仰賴能進行光合作用的浮游生物。海洋生物消耗的氧氣量與此大致相當。大氣中的氧氣歷經了極漫長的累積。",
                "connection": "要了解氧氣的收支，得同時考慮產生量與消耗量。"
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Oceans",
            "ro": "Oceane",
            "it": "Oceani"
        },
        "source": {
            "publisher": "NOAA",
            "url": "https://oceanservice.noaa.gov/facts/ocean-oxygen.html/"
        },
        "copy": {
            "en": {
                "title": "The ocean produces roughly half of Earth's oxygen.",
                "explanation": "Most of this production comes from photosynthesising plankton. Marine life consumes roughly the same amount, while atmospheric oxygen has accumulated over immense timescales.",
                "connection": "Oxygen production and the oxygen remaining available are not the same."
            },
            "ro": {
                "title": "Oceanul produce aproximativ jumatate din oxigenul Terrei.",
                "explanation": "Cea mai mare parte provine din planctonul fotosintetic. Viata marina consuma aproximativ aceeasi cantitate, iar oxigenul atmosferic s-a acumulat pe perioade imense.",
                "connection": "Productia de oxigen si cantitatea ramasa disponibila nu sunt identice."
            },
            "it": {
                "title": "L'oceano produce circa metà dell'ossigeno terrestre.",
                "explanation": "Gran parte deriva dal plancton fotosintetico. La vita marina ne consuma una quantità simile, mentre l'ossigeno atmosferico si è accumulato in tempi lunghissimi.",
                "connection": "La produzione di ossigeno e la quantità disponibile non coincidono."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "snowflake-six",
        "readingEditions": {
            "fr": {
                "topic": "Météo",
                "title": "La symétrie des flocons de neige naît dans la glace.",
                "explanation": "Dans un cristal de glace, les molécules d’eau s’organisent selon une structure hexagonale. Pendant sa croissance, les variations de température et d’humidité façonnent les détails du flocon.",
                "connection": "La forme d’un flocon porte la trace de la structure de la glace et des conditions rencontrées en chemin."
            },
            "ar": {
                "topic": "الطقس",
                "title": "يبدأ التناظر السداسي لندفة الثلج داخل الجليد.",
                "explanation": "تنتظم جزيئات الماء في بنية بلورية سداسية. ومع نمو البلورة ترسم تغيرات الحرارة والرطوبة تفاصيل الندفة.",
                "connection": "يعكس شكل الندفة بنية الجليد والظروف التي مرت بها."
            },
            "bn": {
                "topic": "আবহাওয়া",
                "title": "তুষারকণার ছয় দিকের প্রতিসাম্য শুরু হয় বরফের ভেতরে।",
                "explanation": "জলের অণুগুলি ষড়ভুজাকার স্ফটিক কাঠামো তৈরি করে। স্ফটিক বড় হওয়ার সময় তাপমাত্রা ও আর্দ্রতার পরিবর্তন তার সূক্ষ্ম নকশা গড়ে তোলে।",
                "connection": "কণাটির গড়নে বরফের কাঠামো ও পথের আবহাওয়া দুইয়েরই ছাপ থাকে।"
            },
            "de": {
                "topic": "Wetter",
                "title": "Die sechszählige Symmetrie einer Schneeflocke beginnt im Eis.",
                "explanation": "Wassermoleküle ordnen sich im Kristall hexagonal an. Während er wächst, prägen Temperatur und Luftfeuchte seine feinen Verzweigungen.",
                "connection": "Die Flocke trägt Spuren der Eisstruktur und der Bedingungen auf ihrem Weg."
            },
            "es": {
                "topic": "Meteorología",
                "title": "La simetría de seis lados de un copo de nieve nace en el hielo.",
                "explanation": "Las moléculas de agua se ordenan en una estructura hexagonal. La temperatura y la humedad modelan los detalles a medida que el cristal crece.",
                "connection": "La forma del copo refleja tanto la estructura del hielo como las condiciones de su recorrido."
            },
            "fa": {
                "topic": "هواشناسی",
                "title": "تقارن شش‌گانهٔ دانهٔ برف از درون یخ آغاز می‌شود.",
                "explanation": "مولکول‌های آب در ساختاری بلوری و شش‌ضلعی کنار هم قرار می‌گیرند. تغییرات دما و رطوبت هنگام رشد بلور، جزئیات آن را شکل می‌دهد.",
                "connection": "شکل دانهٔ برف هم ساختار یخ را نشان می‌دهد و هم شرایطی را که از سر گذرانده است."
            },
            "fil": {
                "topic": "Panahon",
                "title": "Sa loob ng yelo nagsisimula ang anim na simetrikong bahagi ng isang kristal ng niyebe.",
                "explanation": "Nakaayos ang mga molekula ng tubig sa estrukturang may anim na gilid. Habang lumalaki ang kristal, hinuhubog ng pagbabago sa temperatura at halumigmig ang maliliit na detalye nito.",
                "connection": "Makikita sa hugis ng kristal ang estruktura ng yelo at ang kapaligirang dinaanan nito."
            },
            "he": {
                "topic": "מזג אוויר",
                "title": "הסימטריה המשושה של פתית שלג מתחילה בתוך הקרח.",
                "explanation": "מולקולות המים מסתדרות במבנה גבישי משושה. כשהגביש גדל, שינויים בטמפרטורה ובלחות מעצבים את פרטיו.",
                "connection": "צורת הפתית משקפת הן את מבנה הקרח והן את התנאים שפגש בדרכו."
            },
            "hi": {
                "topic": "मौसम",
                "title": "हिमकण की छह दिशाओं वाली सममिति की शुरुआत बर्फ़ के भीतर होती है।",
                "explanation": "पानी के अणु षट्कोणीय क्रिस्टल संरचना बनाते हैं। क्रिस्टल बढ़ते समय तापमान और नमी में बदलाव उसके बारीक आकार को गढ़ते हैं।",
                "connection": "हिमकण के आकार में बर्फ़ की बनावट और रास्ते के हालात दोनों की छाप होती है।"
            },
            "id": {
                "topic": "Cuaca",
                "title": "Simetri enam sisi kepingan salju bermula di dalam es.",
                "explanation": "Molekul air tersusun dalam struktur kristal heksagonal. Saat kristal tumbuh, perubahan suhu dan kelembapan membentuk rincian polanya.",
                "connection": "Bentuk kepingan merekam struktur es dan kondisi yang dilaluinya."
            },
            "ja": {
                "topic": "気象",
                "title": "雪の結晶の六回対称性は氷の内部から生まれる。",
                "explanation": "水分子は六角形を基本とする結晶構造に並ぶ。結晶が成長する間の温度や湿度の変化が、細かな模様を形づくる。",
                "connection": "結晶の形には、氷の構造と成長途中の環境が表れる。"
            },
            "ko": {
                "topic": "날씨",
                "title": "눈송이의 여섯 갈래 대칭은 얼음 속에서 시작된다.",
                "explanation": "물 분자는 육각형 결정 구조를 이룬다. 결정이 자라는 동안 온도와 습도의 변화가 섬세한 무늬를 빚는다.",
                "connection": "눈송이 모양에는 얼음의 구조와 자라면서 겪은 환경이 함께 드러난다."
            },
            "ms": {
                "topic": "Cuaca",
                "title": "Simetri enam sisi emping salji bermula di dalam ais.",
                "explanation": "Molekul air tersusun dalam struktur hablur heksagon. Semasa hablur membesar, perubahan suhu dan kelembapan membentuk corak halusnya.",
                "connection": "Bentuk emping mencerminkan struktur ais dan keadaan yang dilaluinya."
            },
            "nl": {
                "topic": "Weer",
                "title": "De zesvoudige symmetrie van een sneeuwvlok begint in het ijs.",
                "explanation": "Watermoleculen vormen een zeshoekige kristalstructuur. Temperatuur en luchtvochtigheid bepalen de details terwijl het kristal groeit.",
                "connection": "Aan een vlok zie je de structuur van het ijs en de invloed van de omstandigheden onderweg."
            },
            "pl": {
                "topic": "Pogoda",
                "title": "Sześciokrotna symetria płatka śniegu bierze początek w lodzie.",
                "explanation": "Cząsteczki wody układają się w strukturę sześciokątną. Zmiany temperatury i wilgotności kształtują szczegóły rosnącego kryształu.",
                "connection": "Kształt płatka odzwierciedla budowę lodu i warunki napotkane po drodze."
            },
            "pt": {
                "topic": "Meteorologia",
                "title": "A simetria hexagonal de um floco de neve começa no gelo.",
                "explanation": "As moléculas de água formam uma estrutura hexagonal. À medida que o cristal cresce, a temperatura e a humidade moldam os pormenores.",
                "connection": "A forma do floco reflete a estrutura do gelo e as condições por que passou."
            },
            "ru": {
                "topic": "Погода",
                "title": "Шестилучевая симметрия снежинки зарождается внутри льда.",
                "explanation": "Молекулы воды образуют шестиугольную кристаллическую структуру. Пока кристалл растёт, изменения температуры и влажности формируют его детали.",
                "connection": "Узор отражает строение льда и условия на пути снежинки."
            },
            "sw": {
                "topic": "Hali ya hewa",
                "title": "Ulinganifu wa pande sita wa chembe ya theluji huanza ndani ya barafu.",
                "explanation": "Molekuli za maji hupangwa katika muundo wa fuwele wenye pembe sita. Fuwele inapokua, mabadiliko ya joto na unyevu huunda michoro yake midogo.",
                "connection": "Umbo la chembe huonyesha muundo wa barafu na hali ilizokutana nazo njiani."
            },
            "ta": {
                "topic": "வானிலை",
                "title": "பனித்துகளின் ஆறுமடங்குச் சமச்சீர் பனிப் படிகத்திற்குள் தொடங்குகிறது.",
                "explanation": "நீர் மூலக்கூறுகள் அறுகோணப் படிக அமைப்பில் வரிசையாகின்றன. படிகம் வளரும்போது வெப்பநிலை மற்றும் ஈரப்பத மாற்றங்கள் அதன் நுண்ணிய வடிவங்களை உருவாக்குகின்றன.",
                "connection": "பனித்துகளின் வடிவம் பனியின் அமைப்பையும் வழியில் சந்தித்த சூழலையும் காட்டுகிறது."
            },
            "te": {
                "topic": "వాతావరణం",
                "title": "మంచు తునకలోని ఆరు దిశల సమమితి మంచు స్ఫటికంలో మొదలవుతుంది.",
                "explanation": "నీటి అణువులు షడ్భుజాకార స్ఫటిక నిర్మాణంలో అమరుతాయి. స్ఫటికం పెరిగేటప్పుడు ఉష్ణోగ్రత, తేమలో మార్పులు దాని సూక్ష్మ ఆకృతిని తీర్చిదిద్దుతాయి.",
                "connection": "మంచు తునక ఆకృతిలో మంచు నిర్మాణంతో పాటు దారిలో ఎదురైన పరిస్థితుల ప్రభావమూ కనిపిస్తుంది."
            },
            "th": {
                "topic": "สภาพอากาศ",
                "title": "สมมาตรหกแฉกของเกล็ดหิมะเริ่มต้นภายในผลึกน้ำแข็ง",
                "explanation": "โมเลกุลน้ำเรียงตัวเป็นโครงสร้างผลึกหกเหลี่ยม ขณะผลึกโตขึ้น การเปลี่ยนแปลงของอุณหภูมิและความชื้นทำให้เกิดรายละเอียดของลวดลาย",
                "connection": "รูปทรงของเกล็ดหิมะสะท้อนทั้งโครงสร้างน้ำแข็งและสภาพแวดล้อมที่พบระหว่างทาง"
            },
            "tr": {
                "topic": "Hava durumu",
                "title": "Kar tanesinin altılı simetrisi buzun içinde başlar.",
                "explanation": "Su molekülleri altıgen bir kristal yapı oluşturur. Kristal büyürken sıcaklık ve nemdeki değişimler ince ayrıntıları biçimlendirir.",
                "connection": "Tanede hem buzun yapısının hem de yol boyunca karşılaştığı koşulların izleri vardır."
            },
            "uk": {
                "topic": "Погода",
                "title": "Шестипроменева симетрія сніжинки бере початок у льоді.",
                "explanation": "Молекули води утворюють шестикутну кристалічну структуру. Під час росту кристала зміни температури й вологості формують його дрібні деталі.",
                "connection": "Візерунок відображає структуру льоду та умови на шляху сніжинки."
            },
            "ur": {
                "topic": "موسم",
                "title": "برف کے گالے کی چھ رخی ساخت خود برف کے اندر بنتی ہے۔",
                "explanation": "پانی کے سالمے چھ کونوں والی قلمی ساخت میں ترتیب پاتے ہیں۔ قلم کی نشوونما کے دوران درجہ حرارت اور نمی میں تبدیلی اس کی باریکیاں بناتی ہے۔",
                "connection": "گالے کی شکل میں برف کی اندرونی ساخت اور راستے کے حالات دونوں کا اثر ہوتا ہے۔"
            },
            "vi": {
                "topic": "Thời tiết",
                "title": "Tính đối xứng sáu hướng của bông tuyết bắt nguồn từ bên trong tinh thể băng.",
                "explanation": "Các phân tử nước xếp thành cấu trúc tinh thể lục giác. Khi tinh thể lớn dần, nhiệt độ và độ ẩm thay đổi tạo nên các chi tiết của bông tuyết.",
                "connection": "Hình dạng bông tuyết phản ánh cấu trúc băng và môi trường nó đã đi qua."
            },
            "zh-Hans": {
                "topic": "天气",
                "title": "雪花的六重对称源自冰晶内部。",
                "explanation": "水分子排列成六角形晶体结构。冰晶生长过程中，温度和湿度的变化塑造出细致的花纹。",
                "connection": "雪花的形状既反映冰的结构，也记录了它沿途遇到的环境。"
            },
            "zh-Hant": {
                "topic": "天氣",
                "title": "雪花的六重對稱源自冰晶內部。",
                "explanation": "水分子排列成六角形的晶體結構。冰晶生長時，溫度與濕度的變化塑造出細緻的紋路。",
                "connection": "雪花的形狀既反映冰的結構，也記錄它一路遇到的環境。"
            }
        },
        "category": "17000000",
        "topic": {
            "en": "Weather",
            "ro": "Vreme",
            "it": "Meteo"
        },
        "source": {
            "publisher": "Met Office",
            "url": "https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/snow/snowflake"
        },
        "copy": {
            "en": {
                "title": "A snowflake's sixfold pattern starts inside the ice.",
                "explanation": "Water molecules arrange into a hexagonal crystal structure. Changes in temperature and humidity shape the intricate details as the crystal grows.",
                "connection": "The pattern reflects the material's structure and its changing surroundings."
            },
            "ro": {
                "title": "Forma in sase directii a fulgului incepe in gheata.",
                "explanation": "Moleculele de apa formeaza o structura cristalina hexagonala. Schimbarile de temperatura si umiditate modeleaza detaliile in timpul cresterii cristalului.",
                "connection": "Forma reflecta structura materialului si mediul prin care trece."
            },
            "it": {
                "title": "La simmetria del fiocco nasce dentro il ghiaccio.",
                "explanation": "Le molecole d'acqua formano una struttura cristallina esagonale. Temperatura e umidità modellano i dettagli durante la crescita del cristallo.",
                "connection": "La forma riflette la struttura del materiale e l'ambiente circostante."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "qr-recovery",
        "readingEditions": {
            "fr": {
                "topic": "Vie numérique",
                "title": "Un code QR peut rester lisible malgré des dégâts.",
                "explanation": "Les codes QR contiennent des données de correction d’erreurs. Quatre niveaux permettent de choisir un compromis entre redondance, capacité et taille du symbole. Un code abîmé peut tout de même devenir illisible.",
                "connection": "Avant d’imprimer un code QR en série, testez-le dans ses conditions réelles d’utilisation."
            },
            "ar": {
                "topic": "الحياة الرقمية",
                "title": "قد يبقى رمز الاستجابة السريعة مقروءا بعد تلف جزء منه.",
                "explanation": "يضم الرمز بيانات لتصحيح الأخطاء. وتتيح أربعة مستويات الموازنة بين مقدار البيانات الزائدة والسعة وحجم الرمز. وقد يمنع التلف الشديد قراءته.",
                "connection": "اختبر الرمز المطبوع في ظروف استخدامه الفعلية."
            },
            "bn": {
                "topic": "ডিজিটাল জীবন",
                "title": "ক্ষতিগ্রস্ত কিউআর কোডও কখনও কখনও স্ক্যান করা যায়।",
                "explanation": "কোডে ভুল সংশোধনের জন্য বাড়তি তথ্য থাকে। চারটি স্তরে এই বাড়তি তথ্য, ধারণক্ষমতা ও চিহ্নের আকারের মধ্যে ভারসাম্য বেছে নেওয়া যায়। বেশি ক্ষতি হলে কোডটি অপাঠ্য হতে পারে।",
                "connection": "ছাপানো কোড যে পরিবেশে ব্যবহার হবে সেখানেই পরীক্ষা করুন।"
            },
            "de": {
                "topic": "Digitaler Alltag",
                "title": "Ein beschädigter QR-Code kann lesbar bleiben.",
                "explanation": "QR-Codes enthalten Daten zur Fehlerkorrektur. Vier Stufen ermöglichen einen Ausgleich zwischen Redundanz, Datenkapazität und Symbolgröße. Bei zu starken Schäden scheitert das Scannen.",
                "connection": "Testen Sie den gedruckten Code unter den Bedingungen seines späteren Einsatzes."
            },
            "es": {
                "topic": "Vida digital",
                "title": "Un código QR puede seguir leyéndose aunque esté dañado.",
                "explanation": "Incluye datos de corrección de errores. Sus cuatro niveles equilibran redundancia, capacidad y tamaño del símbolo. Un daño excesivo puede impedir la lectura.",
                "connection": "Prueba el código impreso en las condiciones en las que se va a usar."
            },
            "fa": {
                "topic": "زندگی دیجیتال",
                "title": "یک کد QR آسیب‌دیده گاهی همچنان خواندنی است.",
                "explanation": "این کد داده‌هایی برای تصحیح خطا دارد. چهار سطح آن میان افزونگی، ظرفیت داده و اندازهٔ نماد توازن برقرار می‌کنند. آسیب شدید می‌تواند مانع خواندن شود.",
                "connection": "کد چاپی را در همان شرایطی آزمایش کنید که قرار است به کار رود."
            },
            "fil": {
                "topic": "Buhay digital",
                "title": "Maaari pa ring mabasa ang QR code kahit may bahaging nasira.",
                "explanation": "May dagdag itong datos para itama ang mga error. Sa apat na antas, may pagpipilian sa dami ng reserbang datos, kapasidad at laki ng simbolo. Kapag malaki ang pinsala, maaaring hindi na ito mabasa.",
                "connection": "Subukan ang nakaimprentang code sa mismong kondisyong paggagamitan nito."
            },
            "he": {
                "topic": "חיים דיגיטליים",
                "title": "לפעמים אפשר לסרוק קוד QR גם אחרי שניזוק.",
                "explanation": "בקוד משולבים נתונים לתיקון שגיאות. ארבע רמות מאפשרות לאזן בין יתירות, קיבולת וגודל הסמל. נזק גדול עלול למנוע סריקה.",
                "connection": "כדאי לבדוק את הקוד המודפס בתנאים שבהם ישתמשו בו."
            },
            "hi": {
                "topic": "डिजिटल जीवन",
                "title": "क्षतिग्रस्त क्यूआर कोड भी कभी-कभी स्कैन हो सकता है।",
                "explanation": "कोड में त्रुटि सुधार के लिए अतिरिक्त डेटा होता है। इसके चार स्तर अतिरिक्त डेटा, क्षमता और चिह्न के आकार के बीच संतुलन चुनने देते हैं। अधिक नुकसान से स्कैन विफल हो सकता है।",
                "connection": "छपे हुए कोड को उन्हीं परिस्थितियों में जाँचें जहाँ उसका इस्तेमाल होगा।"
            },
            "id": {
                "topic": "Kehidupan digital",
                "title": "Kode QR yang rusak sebagian masih mungkin terbaca.",
                "explanation": "Kode QR memuat data koreksi kesalahan. Empat tingkatnya memberi pilihan antara banyaknya data tambahan, kapasitas, dan ukuran simbol. Kerusakan berat dapat membuat pemindaian gagal.",
                "connection": "Uji kode yang sudah dicetak dalam kondisi penggunaan sebenarnya."
            },
            "ja": {
                "topic": "デジタル生活",
                "title": "QRコードは一部が傷んでも読み取れる場合がある。",
                "explanation": "コードには誤り訂正用のデータが含まれる。四つのレベルで冗長性、容量、記号の大きさの兼ね合いを選べる。損傷が大きければ読み取りに失敗する。",
                "connection": "印刷したコードは実際に使う環境で試しておこう。"
            },
            "ko": {
                "topic": "디지털 생활",
                "title": "일부가 손상된 QR 코드도 읽힐 수 있다.",
                "explanation": "QR 코드에는 오류 정정 데이터가 들어 있다. 네 단계 가운데 하나를 골라 여분 데이터, 용량, 기호 크기 사이의 균형을 맞춘다. 손상이 심하면 읽히지 않을 수 있다.",
                "connection": "인쇄한 코드를 실제로 사용할 환경에서 시험해 보자."
            },
            "ms": {
                "topic": "Kehidupan digital",
                "title": "Kod QR yang rosak sebahagiannya masih mungkin dapat dibaca.",
                "explanation": "Kod ini mengandungi data pembetulan ralat. Empat tahapnya membolehkan pilihan antara data tambahan, kapasiti dan saiz simbol. Kerosakan teruk boleh menggagalkan imbasan.",
                "connection": "Uji kod yang dicetak dalam keadaan penggunaan sebenar."
            },
            "nl": {
                "topic": "Digitaal leven",
                "title": "Een beschadigde QR-code kan leesbaar blijven.",
                "explanation": "Een QR-code bevat gegevens voor foutcorrectie. Vier niveaus bieden een afweging tussen redundantie, opslagcapaciteit en symboolgrootte. Bij te veel schade lukt scannen niet meer.",
                "connection": "Test de afgedrukte code onder de omstandigheden waarin mensen hem gaan gebruiken."
            },
            "pl": {
                "topic": "Świat cyfrowy",
                "title": "Uszkodzony kod QR może pozostać czytelny.",
                "explanation": "Kod zawiera dane do korekcji błędów. Cztery poziomy pozwalają dobrać nadmiarowość, pojemność i rozmiar symbolu. Przy dużych uszkodzeniach odczyt może się nie udać.",
                "connection": "Przetestuj wydrukowany kod w rzeczywistych warunkach użycia."
            },
            "pt": {
                "topic": "Vida digital",
                "title": "Um código QR danificado ainda pode ser legível.",
                "explanation": "O código contém dados de correção de erros. Os quatro níveis equilibram redundância, capacidade e tamanho do símbolo. Danos maiores podem impedir a leitura.",
                "connection": "Teste o código impresso nas condições reais de utilização."
            },
            "ru": {
                "topic": "Цифровая жизнь",
                "title": "Повреждённый QR-код иногда всё ещё читается.",
                "explanation": "В QR-код встроены данные для исправления ошибок. Четыре уровня позволяют подобрать баланс между избыточностью, ёмкостью и размером символа. Сильное повреждение может помешать считыванию.",
                "connection": "Проверяйте напечатанный код в тех условиях, где им будут пользоваться."
            },
            "sw": {
                "topic": "Maisha ya kidijitali",
                "title": "Msimbo wa QR ulioharibika kwa sehemu bado unaweza kusomeka.",
                "explanation": "Msimbo una data ya kusahihisha makosa. Viwango vinne hutoa nafasi ya kusawazisha data ya ziada, kiasi cha data kinachoweza kuhifadhiwa na ukubwa wa alama. Uharibifu mkubwa unaweza kuzuia usomaji.",
                "connection": "Jaribu msimbo uliochapishwa katika mazingira ambamo utatumiwa."
            },
            "ta": {
                "topic": "டிஜிட்டல் வாழ்க்கை",
                "title": "ஒரு பகுதி சேதமடைந்தாலும் QR குறியீடு சில வேளைகளில் படிக்கக்கூடியதாக இருக்கும்.",
                "explanation": "பிழைகளைத் திருத்துவதற்கான தரவு அதில் உள்ளது. கூடுதல் தரவு, கொள்ளளவு, குறியீட்டின் அளவு ஆகியவற்றைச் சமப்படுத்த நான்கு நிலைகள் உள்ளன. சேதம் அதிகமானால் படிக்க முடியாமல் போகலாம்.",
                "connection": "அச்சிட்ட குறியீட்டை நடைமுறையில் பயன்படுத்தும் சூழலில் சோதியுங்கள்."
            },
            "te": {
                "topic": "డిజిటల్ జీవితం",
                "title": "కొంత దెబ్బతిన్న క్యూఆర్ కోడ్ కూడా కొన్నిసార్లు చదవగలుగుతాం.",
                "explanation": "తప్పులను సరిచేయడానికి అవసరమైన అదనపు డేటా కోడ్‌లో ఉంటుంది. అదనపు డేటా, సామర్థ్యం, గుర్తు పరిమాణం మధ్య సమతుల్యత కోసం నాలుగు స్థాయిలు ఉన్నాయి. నష్టం ఎక్కువైతే స్కాన్ చేయడం కుదరకపోవచ్చు.",
                "connection": "ముద్రించిన కోడ్‌ను వాస్తవంగా వాడే పరిస్థితుల్లో పరీక్షించండి."
            },
            "th": {
                "topic": "ชีวิตดิจิทัล",
                "title": "คิวอาร์โค้ดที่เสียหายบางส่วนอาจยังสแกนได้",
                "explanation": "โค้ดมีข้อมูลสำหรับแก้ไขข้อผิดพลาด การแก้ไขสี่ระดับให้เลือกรักษาสมดุลระหว่างข้อมูลส่วนเกิน ความจุ และขนาดสัญลักษณ์ หากเสียหายมากก็อาจอ่านไม่ได้",
                "connection": "ทดสอบโค้ดที่พิมพ์แล้วในสภาพแวดล้อมที่คนจะใช้งานจริง"
            },
            "tr": {
                "topic": "Dijital yaşam",
                "title": "Hasarlı bir QR kodu hâlâ okunabilir.",
                "explanation": "Kod, hata düzeltme verileri içerir. Dört düzey, ek veri miktarı, kapasite ve simge boyutu arasında seçim sağlar. Fazla hasar okumayı engelleyebilir.",
                "connection": "Basılı kodu kullanılacağı gerçek koşullarda deneyin."
            },
            "uk": {
                "topic": "Цифрове життя",
                "title": "Пошкоджений QR-код іноді залишається читабельним.",
                "explanation": "Код містить дані для виправлення помилок. Чотири рівні дають змогу збалансувати надлишковість, місткість і розмір символу. Значне пошкодження може унеможливити зчитування.",
                "connection": "Перевіряйте надрукований код у реальних умовах використання."
            },
            "ur": {
                "topic": "ڈیجیٹل زندگی",
                "title": "خراب ہونے کے بعد بھی بعض کیو آر کوڈ پڑھے جا سکتے ہیں۔",
                "explanation": "کوڈ میں غلطی درست کرنے کے لیے اضافی ڈیٹا ہوتا ہے۔ چار درجے اضافی ڈیٹا، گنجائش اور نشان کے حجم میں توازن قائم کرنے دیتے ہیں۔ زیادہ نقصان ہو تو اسکین ناکام ہو سکتا ہے۔",
                "connection": "چھپے ہوئے کوڈ کو استعمال کے اصل حالات میں آزمائیں۔"
            },
            "vi": {
                "topic": "Đời sống số",
                "title": "Mã QR bị hỏng một phần đôi khi vẫn quét được.",
                "explanation": "Mã chứa dữ liệu sửa lỗi. Bốn mức sửa lỗi cho phép cân đối giữa dữ liệu dự phòng, dung lượng và kích thước mã. Hư hỏng nặng có thể khiến mã không đọc được.",
                "connection": "Hãy thử mã đã in trong đúng điều kiện sử dụng thực tế."
            },
            "zh-Hans": {
                "topic": "数字生活",
                "title": "部分受损的二维码仍有可能扫出来。",
                "explanation": "二维码含有纠错数据。四个纠错等级可在冗余量、数据容量和符号大小之间取舍。损坏严重时仍可能无法识读。",
                "connection": "把码印出来，在实际使用环境中测试。"
            },
            "zh-Hant": {
                "topic": "數位生活",
                "title": "局部受損的QR碼仍有機會掃得出來。",
                "explanation": "QR碼含有錯誤更正資料。四種等級可在備援資料量、容量與符號大小之間取捨。損壞過多時，仍可能無法讀取。",
                "connection": "先印出條碼，在實際使用環境中測試。"
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Digital life",
            "ro": "Viata digitala",
            "it": "Vita digitale"
        },
        "source": {
            "publisher": "DENSO WAVE",
            "url": "https://www.qrcode.com/en/about/error_correction.html"
        },
        "copy": {
            "en": {
                "title": "A QR code can recover some damaged data.",
                "explanation": "QR codes add error-correction information. Four levels trade extra redundancy for data capacity and symbol size; damaged codes are not guaranteed to scan.",
                "connection": "Design a printed code for its real conditions, then test it."
            },
            "ro": {
                "title": "Un cod QR poate recupera o parte din datele deteriorate.",
                "explanation": "Codurile QR includ informatii pentru corectarea erorilor. Cele patru niveluri echilibreaza redundanta, capacitatea si dimensiunea; scanarea unui cod deteriorat nu este garantata.",
                "connection": "Proiecteaza codul pentru conditiile reale de folosire si testeaza-l."
            },
            "it": {
                "title": "Un codice QR può recuperare parte dei dati danneggiati.",
                "explanation": "I QR includono informazioni per correggere gli errori. Quattro livelli bilanciano ridondanza, capacità e dimensioni; la lettura di un codice danneggiato non è garantita.",
                "connection": "Progetta il codice per l'uso reale e poi provalo."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "liberty-patina",
        "readingEditions": {
            "fr": {
                "topic": "Architecture",
                "title": "La statue de la Liberté était brune à l’origine.",
                "explanation": "Son enveloppe est en cuivre. Au fil du temps, une patine verte s’est formée à sa surface. Cette couche contribue aussi à protéger le cuivre qu’elle recouvre.",
                "connection": "La couleur que l’on associe aujourd’hui à la statue est une trace de son exposition aux éléments."
            },
            "ar": {
                "topic": "العمارة",
                "title": "كان تمثال الحرية بني اللون في الأصل.",
                "explanation": "تكونت على كسوته النحاسية طبقة خضراء بفعل العوامل الجوية. وتساعد هذه الطبقة أيضا على حماية النحاس تحتها.",
                "connection": "يعود اللون الذي يميز التمثال اليوم إلى تعرضه للهواء والطقس مع الزمن."
            },
            "bn": {
                "topic": "স্থাপত্য",
                "title": "স্ট্যাচু অব লিবার্টির রং প্রথমে বাদামি ছিল।",
                "explanation": "আবহাওয়ার প্রভাবে এর তামার আবরণে একটি সবুজ স্তর তৈরি হয়েছে। এই স্তর নিচের তামাকেও রক্ষা করতে সাহায্য করে।",
                "connection": "আজ যে রঙে মূর্তিটি চেনা যায়, তা খোলা আকাশের নিচে দীর্ঘদিন থাকার ফল।"
            },
            "de": {
                "topic": "Architektur",
                "title": "Die Freiheitsstatue war ursprünglich braun.",
                "explanation": "Auf ihrer Kupferhülle bildete sich durch die Witterung eine grüne Patina. Diese Schicht schützt auch das darunterliegende Metall.",
                "connection": "Die heute charakteristische Farbe entstand durch die Einwirkung der Elemente."
            },
            "es": {
                "topic": "Arquitectura",
                "title": "La Estatua de la Libertad era marrón en sus inicios.",
                "explanation": "La intemperie formó una pátina verde sobre su revestimiento de cobre. Esa capa también ayuda a proteger el metal que hay debajo.",
                "connection": "El color que hoy identifica la estatua es fruto de su exposición a los elementos."
            },
            "fa": {
                "topic": "معماری",
                "title": "مجسمهٔ آزادی در آغاز قهوه‌ای بود.",
                "explanation": "به‌مرور بر اثر شرایط جوی لایه‌ای سبز روی پوشش مسی آن شکل گرفت. این لایه به محافظت از مس زیر آن نیز کمک می‌کند.",
                "connection": "رنگ آشنای امروز مجسمه حاصل ماندن آن در فضای باز است."
            },
            "fil": {
                "topic": "Arkitektura",
                "title": "Kulay kayumanggi ang Statue of Liberty noong una.",
                "explanation": "Dahil sa pagkakalantad sa panahon, nagkaroon ng berdeng patina ang tansong panlabas nito. Nakakatulong din ang patinang ito na protektahan ang tansong nasa ilalim.",
                "connection": "Ang kulay na kilala natin ngayon ay nabuo habang nakatayo sa labas ang rebulto."
            },
            "he": {
                "topic": "אדריכלות",
                "title": "פסל החירות היה חום במקור.",
                "explanation": "עם החשיפה למזג האוויר נוצרה שכבה ירוקה על מעטפת הנחושת. השכבה מסייעת גם להגן על המתכת שמתחתיה.",
                "connection": "הגוון המוכר של הפסל נוצר בהדרגה תחת כיפת השמיים."
            },
            "hi": {
                "topic": "वास्तुकला",
                "title": "स्टैच्यू ऑफ़ लिबर्टी का रंग मूल रूप से भूरा था।",
                "explanation": "मौसम के असर से ताँबे की बाहरी सतह पर हरी परत बन गई। यह परत नीचे के ताँबे की रक्षा भी करती है।",
                "connection": "आज जिस रंग से हम प्रतिमा को पहचानते हैं, वह खुले में रहने से बना है।"
            },
            "id": {
                "topic": "Arsitektur",
                "title": "Patung Liberty mulanya berwarna cokelat.",
                "explanation": "Paparan cuaca membentuk patina hijau pada lapisan luar tembaga. Lapisan itu juga membantu melindungi tembaga di bawahnya.",
                "connection": "Warna yang kini menjadi ciri patung terbentuk perlahan di udara terbuka."
            },
            "ja": {
                "topic": "建築",
                "title": "自由の女神像は、もともと茶色だった。",
                "explanation": "銅製の外装が風雨にさらされ、表面に緑色の緑青が生じた。この層は下の銅を守る働きもする。",
                "connection": "いま像を特徴づけている色は、屋外で長い時間をかけて生まれた。"
            },
            "ko": {
                "topic": "건축",
                "title": "자유의 여신상은 원래 갈색이었다.",
                "explanation": "구리 외장이 비바람에 노출되면서 표면에 녹색 녹청이 생겼다. 이 층은 아래쪽 구리를 보호하는 데도 도움이 된다.",
                "connection": "오늘날 동상을 상징하는 색은 오랜 옥외 노출의 흔적이다."
            },
            "ms": {
                "topic": "Seni bina",
                "title": "Patung Liberty pada asalnya berwarna perang.",
                "explanation": "Cuaca membentuk lapisan patina hijau pada permukaan tembaganya. Lapisan ini juga membantu melindungi tembaga di bawahnya.",
                "connection": "Warna yang kini menjadi identiti patung itu terbentuk melalui pendedahan kepada cuaca."
            },
            "nl": {
                "topic": "Architectuur",
                "title": "Het Vrijheidsbeeld was oorspronkelijk bruin.",
                "explanation": "Door weer en wind kreeg de koperen buitenkant een groen patina. Die laag helpt het onderliggende koper te beschermen.",
                "connection": "De kleur waaraan we het beeld nu herkennen, is in de buitenlucht ontstaan."
            },
            "pl": {
                "topic": "Architektura",
                "title": "Statua Wolności początkowo była brązowa.",
                "explanation": "Pod wpływem warunków atmosferycznych na jej miedzianej powłoce powstała zielona patyna. Warstwa ta pomaga chronić metal pod spodem.",
                "connection": "Dzisiejszy charakterystyczny kolor posągu jest śladem działania pogody."
            },
            "pt": {
                "topic": "Arquitetura",
                "title": "A Estátua da Liberdade era originalmente castanha.",
                "explanation": "A exposição ao tempo criou uma pátina verde sobre o revestimento de cobre. Esta camada também ajuda a proteger o metal por baixo.",
                "connection": "A cor que hoje distingue a estátua resulta da sua exposição aos elementos."
            },
            "ru": {
                "topic": "Архитектура",
                "title": "Изначально Статуя Свободы была коричневой.",
                "explanation": "Под действием погоды на медной обшивке образовалась зелёная патина. Этот слой также помогает защищать медь под ним.",
                "connection": "Знакомый цвет статуи появился со временем под открытым небом."
            },
            "sw": {
                "topic": "Usanifu majengo",
                "title": "Sanamu ya Uhuru ilikuwa na rangi ya kahawia mwanzoni.",
                "explanation": "Hali ya hewa ilifanya tabaka la kijani litokee kwenye sehemu yake ya nje ya shaba. Tabaka hilo pia husaidia kuilinda shaba iliyo chini yake.",
                "connection": "Rangi inayotambulisha sanamu leo imejitokeza kwa kukaa nje kwa muda."
            },
            "ta": {
                "topic": "கட்டடக்கலை",
                "title": "சுதந்திர தேவி சிலை தொடக்கத்தில் பழுப்பு நிறத்தில் இருந்தது.",
                "explanation": "வானிலையின் தாக்கத்தால் அதன் செப்புப் பரப்பில் பச்சைப் படலம் உருவானது. அந்தப் படலம் அடியிலுள்ள செம்பைப் பாதுகாக்கவும் உதவுகிறது.",
                "connection": "சிலையின் இன்றைய அடையாள நிறம் திறந்தவெளியில் காலப்போக்கில் உருவானது."
            },
            "te": {
                "topic": "వాస్తుశిల్పం",
                "title": "స్టాచ్యూ ఆఫ్ లిబర్టీ మొదట గోధుమ రంగులో ఉండేది.",
                "explanation": "వాతావరణ ప్రభావంతో దాని రాగి ఉపరితలంపై ఆకుపచ్చ పొర ఏర్పడింది. ఈ పొర కింద ఉన్న రాగిని కాపాడటంలోనూ సహాయపడుతుంది.",
                "connection": "ఇప్పుడు విగ్రహాన్ని గుర్తుపట్టే రంగు ఆరుబయట కాలక్రమంలో ఏర్పడింది."
            },
            "th": {
                "topic": "สถาปัตยกรรม",
                "title": "เดิมทีเทพีเสรีภาพมีสีน้ำตาล",
                "explanation": "สภาพอากาศทำให้ผิวทองแดงเกิดชั้นคราบสีเขียวขึ้นตามเวลา ชั้นนี้ยังช่วยปกป้องทองแดงที่อยู่ด้านล่าง",
                "connection": "สีที่เราจดจำได้ในวันนี้เกิดขึ้นจากการที่รูปปั้นตั้งอยู่กลางแจ้ง"
            },
            "tr": {
                "topic": "Mimari",
                "title": "Özgürlük Heykeli başlangıçta kahverengiydi.",
                "explanation": "Hava koşulları bakır kaplamanın üzerinde yeşil bir patina oluşturdu. Bu tabaka alttaki bakırın korunmasına da yardımcı olur.",
                "connection": "Heykeli bugün tanıtan renk, açık havada zamanla oluştu."
            },
            "uk": {
                "topic": "Архітектура",
                "title": "Спочатку Статуя Свободи була коричневою.",
                "explanation": "Під дією погоди на мідній обшивці утворилася зелена патина. Цей шар також допомагає захистити мідь під ним.",
                "connection": "Колір, за яким сьогодні впізнають статую, виник просто неба."
            },
            "ur": {
                "topic": "فن تعمیر",
                "title": "مجسمۂ آزادی شروع میں بھورے رنگ کا تھا۔",
                "explanation": "موسم کے اثر سے تانبے کی بیرونی سطح پر سبز تہ بن گئی۔ یہ تہ نیچے موجود تانبے کی حفاظت میں بھی مدد دیتی ہے۔",
                "connection": "مجسمے کا آج کا مانوس رنگ طویل عرصہ کھلی فضا میں رہنے سے بنا ہے۔"
            },
            "vi": {
                "topic": "Kiến trúc",
                "title": "Tượng Nữ thần Tự do ban đầu có màu nâu.",
                "explanation": "Thời tiết khiến bề mặt đồng dần hình thành một lớp gỉ xanh. Lớp này cũng giúp bảo vệ phần đồng bên dưới.",
                "connection": "Màu sắc quen thuộc ngày nay của bức tượng là dấu vết của thời gian ngoài trời."
            },
            "zh-Hans": {
                "topic": "建筑",
                "title": "自由女神像最初是棕色的。",
                "explanation": "铜制外壳长期暴露在风雨中，表面逐渐形成绿色铜锈。这层铜锈也有助于保护下方的铜。",
                "connection": "如今人们熟悉的颜色，是这座雕像在露天环境中逐渐形成的。"
            },
            "zh-Hant": {
                "topic": "建築",
                "title": "自由女神像原本是棕色的。",
                "explanation": "銅製外殼長期暴露在風雨中，表面逐漸形成綠色銅鏽。這層銅鏽也有助於保護底下的銅。",
                "connection": "人們如今熟悉的色澤，是這座雕像在戶外逐漸形成的。"
            }
        },
        "category": "01000000",
        "topic": {
            "en": "Architecture",
            "ro": "Arhitectura",
            "it": "Architettura"
        },
        "source": {
            "publisher": "U.S. National Park Service",
            "url": "https://www.nps.gov/stli/faqs.htm"
        },
        "copy": {
            "en": {
                "title": "The Statue of Liberty was not always green.",
                "explanation": "Its copper exterior was originally brown. Exposure produced the familiar green patina, a coating that also helps protect the copper beneath.",
                "connection": "A material's weathered surface can become part of its identity."
            },
            "ro": {
                "title": "Statuia Libertatii nu a fost mereu verde.",
                "explanation": "Exteriorul de cupru era initial maro. Expunerea la mediu a produs patina verde, strat care ajuta si la protejarea cuprului de dedesubt.",
                "connection": "Imbatranirea unui material poate deveni parte din identitatea sa vizuala."
            },
            "it": {
                "title": "La Statua della Libertà non è sempre stata verde.",
                "explanation": "Il rivestimento di rame era originariamente marrone. L'esposizione ha prodotto la patina verde, che aiuta anche a proteggere il rame sottostante.",
                "connection": "L'invecchiamento di un materiale può diventare parte della sua identità."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "inflation-basket",
        "readingEditions": {
            "fr": {
                "topic": "Économie",
                "title": "Pourquoi certains achats pèsent-ils plus que d’autres dans le calcul de l’inflation ?",
                "explanation": "Un indice des prix combine de nombreux biens et services. Les catégories auxquelles les ménages consacrent le plus d’argent pèsent davantage dans le calcul. Votre panier personnel peut différer du panier moyen.",
                "connection": "Pour comprendre l’évolution générale des prix, il faut regarder au-delà du prix d’un seul produit."
            },
            "ar": {
                "topic": "الاقتصاد",
                "title": "يعتمد وزن المشتريات في حساب التضخم على إنفاق الأسر.",
                "explanation": "يجمع مؤشر الأسعار سلعا وخدمات عديدة. وكلما زاد إنفاق الأسر على فئة زاد وزنها في المؤشر. وقد تختلف سلتك عن السلة المتوسطة.",
                "connection": "ارتفاع سعر واحد يعكس جزءا فقط من تغير الأسعار إجمالا."
            },
            "bn": {
                "topic": "অর্থনীতি",
                "title": "মূল্যস্ফীতির হিসাবে কেনাকাটার ওজন নির্ভর করে পরিবারের ব্যয়ের ওপর।",
                "explanation": "মূল্যসূচক বহু পণ্য ও সেবাকে একত্র করে। যে খাতে বেশি খরচ হয় তার ওজনও বেশি। আপনার কেনাকাটার ঝুড়ি গড় ঝুড়ির চেয়ে আলাদা হতে পারে।",
                "connection": "একটি পণ্যের দাম বাড়া সামগ্রিক পরিবর্তনের একটি অংশ মাত্র।"
            },
            "de": {
                "topic": "Wirtschaft",
                "title": "Für die Inflationsmessung zählt, wie viel Haushalte für welche Käufe ausgeben.",
                "explanation": "Ein Preisindex bündelt zahlreiche Waren und Dienstleistungen. Ausgabenstarke Kategorien erhalten mehr Gewicht. Der eigene Warenkorb kann vom Durchschnitt abweichen.",
                "connection": "Ein einzelner Preisanstieg zeigt nur einen Ausschnitt der gesamten Entwicklung."
            },
            "es": {
                "topic": "Economía",
                "title": "El peso de cada compra en la inflación depende del gasto de los hogares.",
                "explanation": "Un índice de precios combina muchos bienes y servicios. Las categorías que concentran más gasto pesan más. Tu cesta puede diferir de la media.",
                "connection": "La subida de un solo precio cuenta solo una parte de la historia."
            },
            "fa": {
                "topic": "اقتصاد",
                "title": "وزن خریدها در محاسبهٔ تورم به مخارج خانوارها بستگی دارد.",
                "explanation": "شاخص قیمت کالاها و خدمات بسیاری را در بر می‌گیرد. گروه‌هایی که سهم بیشتری از مخارج دارند وزن بیشتری می‌گیرند. سبد خرید شما ممکن است با میانگین فرق کند.",
                "connection": "افزایش قیمت یک کالا تنها بخشی از تغییر عمومی قیمت‌ها را نشان می‌دهد."
            },
            "fil": {
                "topic": "Ekonomiya",
                "title": "Ang bigat ng bawat uri ng bilihin sa pagsukat ng implasyon ay nakabatay sa gastos ng mga sambahayan.",
                "explanation": "Maraming produkto at serbisyo ang pinagsasama sa isang indeks ng presyo. Mas mabigat ang mga kategoryang mas malaki ang gastos. Maaaring iba ang sarili mong basket sa karaniwan.",
                "connection": "Bahagi lamang ng pangkalahatang pagbabago ang pagtaas ng presyo ng isang produkto."
            },
            "he": {
                "topic": "כלכלה",
                "title": "משקל הקניות בחישוב האינפלציה נקבע לפי הוצאות משקי הבית.",
                "explanation": "מדד מחירים משקלל מוצרים ושירותים רבים. קטגוריות שההוצאה עליהן גדולה יותר מקבלות משקל רב יותר. סל הקניות האישי עשוי להיות שונה מהממוצע.",
                "connection": "עלייה במחיר בודד מציגה רק חלק מן השינוי הכולל."
            },
            "hi": {
                "topic": "अर्थव्यवस्था",
                "title": "महँगाई की गणना में खरीद का भार परिवारों के खर्च पर निर्भर करता है।",
                "explanation": "मूल्य सूचकांक कई वस्तुओं और सेवाओं को मिलाता है। जिन श्रेणियों पर अधिक खर्च होता है उनका भार अधिक होता है। आपकी खरीदारी औसत से अलग हो सकती है।",
                "connection": "एक चीज़ की बढ़ती कीमत पूरे बदलाव का सिर्फ़ एक हिस्सा दिखाती है।"
            },
            "id": {
                "topic": "Ekonomi",
                "title": "Bobot pembelian dalam perhitungan inflasi mengikuti pola belanja rumah tangga.",
                "explanation": "Indeks harga mencakup banyak barang dan jasa. Kategori yang menyerap lebih banyak pengeluaran mendapat bobot lebih besar. Belanja Anda bisa berbeda dari rata-rata.",
                "connection": "Kenaikan satu harga hanya menunjukkan sebagian dari perubahan keseluruhan."
            },
            "ja": {
                "topic": "経済",
                "title": "物価指数では、家計が多く支出する品目ほど重く扱われる。",
                "explanation": "指数には多くの商品やサービスが含まれる。支出の大きい分野ほど比重が高く、個人の買い物の内訳は平均と異なることもある。",
                "connection": "一つの値上がりが示すのは、物価全体の動きの一部だ。"
            },
            "ko": {
                "topic": "경제",
                "title": "물가를 계산할 때는 가계가 많이 지출하는 항목의 비중이 더 크다.",
                "explanation": "물가지수에는 여러 상품과 서비스가 들어간다. 지출이 큰 부문은 더 높은 가중치를 받는다. 개인의 장바구니는 평균과 다를 수 있다.",
                "connection": "한 품목의 가격 상승은 전체 물가 흐름의 일부만 보여 준다."
            },
            "ms": {
                "topic": "Ekonomi",
                "title": "Wajaran pembelian dalam pengiraan inflasi bergantung pada perbelanjaan isi rumah.",
                "explanation": "Indeks harga menggabungkan pelbagai barangan dan perkhidmatan. Kategori dengan perbelanjaan lebih besar mendapat wajaran lebih tinggi. Bakul belian anda mungkin berbeza daripada purata.",
                "connection": "Kenaikan satu harga sahaja menggambarkan sebahagian daripada perubahan keseluruhan."
            },
            "nl": {
                "topic": "Economie",
                "title": "De uitgaven van huishoudens bepalen hoe zwaar een aankoop meetelt bij inflatie.",
                "explanation": "Een prijsindex combineert veel goederen en diensten. Categorieën waaraan mensen meer uitgeven wegen zwaarder. Je eigen winkelmandje kan afwijken van het gemiddelde.",
                "connection": "Eén prijsstijging vertelt slechts een deel van het verhaal."
            },
            "pl": {
                "topic": "Ekonomia",
                "title": "Waga zakupów przy obliczaniu inflacji zależy od wydatków gospodarstw domowych.",
                "explanation": "Wskaźnik cen obejmuje wiele towarów i usług. Większą wagę mają kategorie pochłaniające więcej pieniędzy. Twój koszyk może odbiegać od średniego.",
                "connection": "Wzrost jednej ceny pokazuje tylko część zmian."
            },
            "pt": {
                "topic": "Economia",
                "title": "O peso das compras na inflação acompanha o gasto das famílias.",
                "explanation": "Um índice de preços reúne muitos bens e serviços. As categorias com maior despesa têm mais peso. O seu cabaz pode diferir do cabaz médio.",
                "connection": "A subida de um único preço mostra apenas parte da evolução geral."
            },
            "ru": {
                "topic": "Экономика",
                "title": "Вес покупок при расчёте инфляции зависит от расходов домохозяйств.",
                "explanation": "Индекс цен объединяет множество товаров и услуг. Категории, на которые семьи тратят больше, получают больший вес. Ваша корзина может отличаться от средней.",
                "connection": "Рост одной цены отражает лишь часть общей картины."
            },
            "sw": {
                "topic": "Uchumi",
                "title": "Uzito wa manunuzi katika kipimo cha mfumuko wa bei hutegemea matumizi ya kaya.",
                "explanation": "Fahirisi ya bei huunganisha bidhaa na huduma nyingi. Makundi ambayo kaya huyatumia pesa nyingi zaidi hupata uzito mkubwa zaidi. Kikapu chako kinaweza kutofautiana na wastani.",
                "connection": "Kupanda kwa bei moja huonyesha sehemu tu ya mabadiliko ya jumla."
            },
            "ta": {
                "topic": "பொருளாதாரம்",
                "title": "பணவீக்கக் கணக்கீட்டில் ஒவ்வொரு கொள்முதலின் எடையும் குடும்பச் செலவைப் பொறுத்தது.",
                "explanation": "விலைக் குறியீடு பல பொருட்களையும் சேவைகளையும் சேர்க்கிறது. குடும்பங்கள் அதிகம் செலவிடும் பிரிவுகளுக்கு அதிக எடை உண்டு. உங்கள் கொள்முதல் கூடை சராசரியிலிருந்து மாறலாம்.",
                "connection": "ஒரு பொருளின் விலை உயர்வு மொத்த மாற்றத்தின் ஒரு பகுதியை மட்டுமே காட்டுகிறது."
            },
            "te": {
                "topic": "ఆర్థిక వ్యవస్థ",
                "title": "ద్రవ్యోల్బణం లెక్కల్లో కొనుగోళ్ల బరువు కుటుంబాల ఖర్చుపై ఆధారపడుతుంది.",
                "explanation": "ధరల సూచీ అనేక వస్తువులు, సేవలను కలుపుతుంది. ఎక్కువ డబ్బు ఖర్చు చేసే విభాగాలకు అధిక బరువు ఉంటుంది. మీ కొనుగోళ్ల బుట్ట సగటుకు భిన్నంగా ఉండవచ్చు.",
                "connection": "ఒక వస్తువు ధర పెరుగుదల మొత్తం మార్పులో కొంత భాగాన్నే చూపుతుంది."
            },
            "th": {
                "topic": "เศรษฐกิจ",
                "title": "น้ำหนักของสินค้าในการคำนวณเงินเฟ้อขึ้นอยู่กับรายจ่ายของครัวเรือน",
                "explanation": "ดัชนีราคารวมสินค้าและบริการหลายประเภท หมวดที่ครัวเรือนใช้จ่ายมากจะมีน้ำหนักมากกว่า ตะกร้าสินค้าของคุณอาจต่างจากค่าเฉลี่ย",
                "connection": "ราคาสินค้าชนิดเดียวที่เพิ่มขึ้นสะท้อนการเปลี่ยนแปลงโดยรวมเพียงส่วนหนึ่ง"
            },
            "tr": {
                "topic": "Ekonomi",
                "title": "Enflasyon hesabında her alışverişin ağırlığını hanelerin harcamaları belirler.",
                "explanation": "Fiyat endeksi birçok mal ve hizmeti kapsar. Daha çok para ayrılan kategorilerin ağırlığı daha yüksektir. Sizin sepetiniz ortalamadan farklı olabilir.",
                "connection": "Tek bir fiyat artışı genel değişimin yalnızca bir bölümünü gösterir."
            },
            "uk": {
                "topic": "Економіка",
                "title": "Вага покупок у розрахунку інфляції залежить від витрат домогосподарств.",
                "explanation": "Індекс цін охоплює багато товарів і послуг. Категорії, на які родини витрачають більше, мають більшу вагу. Ваш кошик може відрізнятися від середнього.",
                "connection": "Зростання однієї ціни показує лише частину загальних змін."
            },
            "ur": {
                "topic": "معیشت",
                "title": "مہنگائی کے حساب میں خریداری کا وزن گھرانوں کے خرچ سے طے ہوتا ہے۔",
                "explanation": "قیمتوں کے اشاریے میں بہت سی اشیا اور خدمات شامل ہوتی ہیں۔ جن مدات پر زیادہ خرچ ہوتا ہے ان کا وزن بھی زیادہ ہوتا ہے۔ آپ کی خریداری اوسط سے مختلف ہو سکتی ہے۔",
                "connection": "کسی ایک چیز کی قیمت بڑھنا مجموعی صورت حال کا صرف ایک حصہ ہے۔"
            },
            "vi": {
                "topic": "Kinh tế",
                "title": "Trọng số của từng khoản mua sắm khi tính lạm phát phụ thuộc vào mức chi của hộ gia đình.",
                "explanation": "Chỉ số giá tổng hợp nhiều hàng hóa và dịch vụ. Nhóm được chi nhiều tiền hơn có trọng số lớn hơn. Giỏ hàng của bạn có thể khác mức trung bình.",
                "connection": "Một mặt hàng tăng giá chỉ phản ánh một phần biến động chung."
            },
            "zh-Hans": {
                "topic": "经济",
                "title": "计算通胀时，各类消费的权重取决于家庭花了多少钱。",
                "explanation": "价格指数汇总许多商品和服务。家庭支出越多的类别，所占权重越大。你的消费组合可能与平均水平不同。",
                "connection": "一种商品涨价，只反映了整体价格变化的一部分。"
            },
            "zh-Hant": {
                "topic": "經濟",
                "title": "計算通膨時，各類消費的權重取決於家庭花了多少錢。",
                "explanation": "物價指數彙整許多商品與服務。家庭支出越多的類別，權重越高。你的消費組合可能和平均情況不同。",
                "connection": "一項商品漲價，只反映整體物價變動的一部分。"
            }
        },
        "category": "04000000",
        "topic": {
            "en": "Economics",
            "ro": "Economie",
            "it": "Economia"
        },
        "source": {
            "publisher": "European Central Bank",
            "url": "https://www.ecb.europa.eu/ecb-and-you/explainers/tell-me-more/html/what_is_inflation.en.html"
        },
        "copy": {
            "en": {
                "title": "Inflation weights purchases by how much households spend.",
                "explanation": "A price index combines many goods and services. Bigger spending categories carry more weight, so a household's personal shopping mix can differ from the average.",
                "connection": "One rising price is only part of the overall picture."
            },
            "ro": {
                "title": "Inflatia tine cont de ponderea cheltuielilor gospodariilor.",
                "explanation": "Indicele combina preturile multor bunuri si servicii. Categoriile cu cheltuieli mai mari cantaresc mai mult, iar cosul unei familii poate diferi de medie.",
                "connection": "Scumpirea unui singur produs arata doar o parte din situatie."
            },
            "it": {
                "title": "L'inflazione pesa gli acquisti in base alla spesa.",
                "explanation": "Un indice combina molti beni e servizi. Le categorie con maggiore spesa pesano di più; il paniere di una famiglia può differire dalla media.",
                "connection": "L'aumento di un solo prezzo è soltanto parte del quadro."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "olympic-rings",
        "readingEditions": {
            "fr": {
                "topic": "Sport",
                "title": "À quoi correspondent les couleurs des anneaux olympiques ?",
                "explanation": "Les cinq anneaux symbolisent l’union des cinq continents et la rencontre des athlètes du monde entier. Le Comité international olympique ne donne à aucune couleur le sens d’un continent précis.",
                "connection": "Une explication souvent répétée peut différer de la signification officielle d’un symbole."
            },
            "ar": {
                "topic": "رياضة",
                "title": "إلام ترمز ألوان الحلقات الأولمبية؟",
                "explanation": "ترمز الحلقات الخمس إلى اتحاد القارات الخمس والتقاء الرياضيين من شتى أنحاء العالم. ولا تربط اللجنة الأولمبية الدولية كل لون بقارة بعينها.",
                "connection": "قد يختلف التفسير الشائع للرمز عن معناه الرسمي."
            },
            "bn": {
                "topic": "খেলাধুলা",
                "title": "অলিম্পিকের পাঁচটি বলয়ের রঙ কী বোঝায়?",
                "explanation": "পাঁচটি বলয় পাঁচ মহাদেশের ঐক্য আর সারা বিশ্বের ক্রীড়াবিদদের মিলনের প্রতীক। আন্তর্জাতিক অলিম্পিক কমিটি কোনো রঙকে নির্দিষ্ট মহাদেশের সঙ্গে মেলায় না।",
                "connection": "কোনো প্রতীকের প্রচলিত ব্যাখ্যা তার আনুষ্ঠানিক অর্থ থেকে ভিন্ন হতে পারে।"
            },
            "de": {
                "topic": "Sport",
                "title": "Steht jede Farbe der olympischen Ringe für einen Kontinent?",
                "explanation": "Die fünf Ringe stehen für die Verbundenheit der fünf Kontinente und das Zusammentreffen von Sportlern aus aller Welt. Das IOC ordnet den einzelnen Farben keine Kontinente zu.",
                "connection": "Eine verbreitete Erklärung kann von der offiziellen Bedeutung eines Symbols abweichen."
            },
            "es": {
                "topic": "Deporte",
                "title": "¿Qué representan los colores de los anillos olímpicos?",
                "explanation": "Los cinco anillos simbolizan la unión de cinco continentes y el encuentro de atletas de todo el mundo. El COI no asigna un continente a cada color.",
                "connection": "La explicación más difundida de un símbolo puede diferir de su significado oficial."
            },
            "fa": {
                "topic": "ورزش",
                "title": "رنگ‌های حلقه‌های المپیک چه معنایی دارند؟",
                "explanation": "پنج حلقه نماد اتحاد پنج قاره و گردهمایی ورزشکاران سراسر جهان‌اند. کمیته بین‌المللی المپیک هر رنگ را به قاره‌ای مشخص نسبت نمی‌دهد.",
                "connection": "تعبیر رایج یک نماد ممکن است با معنای رسمی آن تفاوت داشته باشد."
            },
            "fil": {
                "topic": "Isports",
                "title": "Ano ang kahulugan ng mga kulay ng singsing ng Olimpiko?",
                "explanation": "Sagisag ang limang singsing ng pagkakaisa ng limang kontinente at pagtitipon ng mga atleta mula sa buong mundo. Walang itinatakdang kontinente ang IOC para sa bawat kulay.",
                "connection": "Maaaring iba ang sikat na paliwanag sa opisyal na kahulugan ng isang sagisag."
            },
            "he": {
                "topic": "ספורט",
                "title": "מה מסמלים צבעי הטבעות האולימפיות?",
                "explanation": "חמש הטבעות מסמלות את אחדותן של חמש יבשות ואת המפגש בין ספורטאים מרחבי העולם. הוועד האולימפי הבין־לאומי אינו מייחס לכל צבע יבשת מסוימת.",
                "connection": "הסבר נפוץ לסמל עשוי להיות שונה ממשמעותו הרשמית."
            },
            "hi": {
                "topic": "खेल",
                "title": "ओलंपिक छल्लों के रंगों का क्या अर्थ है?",
                "explanation": "पाँच छल्ले पाँच महाद्वीपों की एकता और दुनिया भर के खिलाड़ियों के मिलन का प्रतीक हैं। अंतरराष्ट्रीय ओलंपिक समिति किसी रंग को किसी खास महाद्वीप से नहीं जोड़ती।",
                "connection": "किसी प्रतीक की प्रचलित व्याख्या उसके आधिकारिक अर्थ से अलग हो सकती है।"
            },
            "id": {
                "topic": "Olahraga",
                "title": "Apa arti warna cincin Olimpiade?",
                "explanation": "Lima cincin melambangkan persatuan lima benua dan pertemuan atlet dari seluruh dunia. Komite Olimpiade Internasional tidak memasangkan setiap warna dengan benua tertentu.",
                "connection": "Penjelasan yang populer bisa berbeda dari makna resmi suatu lambang."
            },
            "ja": {
                "topic": "スポーツ",
                "title": "オリンピックの五輪の色は何を表す？",
                "explanation": "五つの輪は五大陸の結びつきと、世界のアスリートが集うことを象徴します。国際オリンピック委員会は、それぞれの色を特定の大陸に結びつけていません。",
                "connection": "広く知られた説明が、シンボルの公式な意味と異なることがあります。"
            },
            "ko": {
                "topic": "스포츠",
                "title": "올림픽 오륜기의 다섯 색은 무엇을 뜻할까?",
                "explanation": "다섯 고리는 다섯 대륙의 화합과 전 세계 선수들의 만남을 상징한다. 국제올림픽위원회는 고리의 색마다 특정 대륙을 지정하지 않는다.",
                "connection": "널리 알려진 해석이 상징의 공식 의미와 다를 수 있다."
            },
            "ms": {
                "topic": "Sukan",
                "title": "Apakah maksud warna gelang Olimpik?",
                "explanation": "Lima gelang itu melambangkan perpaduan lima benua dan pertemuan atlet dari seluruh dunia. Jawatankuasa Olimpik Antarabangsa tidak memadankan setiap warna dengan benua tertentu.",
                "connection": "Tafsiran yang popular boleh berbeza daripada maksud rasmi sesuatu lambang."
            },
            "nl": {
                "topic": "Sport",
                "title": "Waar staan de kleuren van de olympische ringen voor?",
                "explanation": "De vijf ringen verbeelden de verbondenheid van vijf continenten en de ontmoeting tussen sporters uit de hele wereld. Het IOC koppelt de afzonderlijke kleuren niet aan specifieke continenten.",
                "connection": "Een populaire uitleg kan afwijken van de officiële betekenis van een symbool."
            },
            "pl": {
                "topic": "Sport",
                "title": "Co oznaczają kolory kół olimpijskich?",
                "explanation": "Pięć kół symbolizuje jedność pięciu kontynentów i spotkanie sportowców z całego świata. MKOl nie przypisuje poszczególnych kolorów konkretnym kontynentom.",
                "connection": "Popularne wyjaśnienie może odbiegać od oficjalnego znaczenia symbolu."
            },
            "pt": {
                "topic": "Desporto",
                "title": "O que representam as cores dos anéis olímpicos?",
                "explanation": "Os cinco anéis simbolizam a união de cinco continentes e o encontro de atletas de todo o mundo. O COI não associa cada cor a um continente específico.",
                "connection": "Uma explicação popular pode diferir do significado oficial de um símbolo."
            },
            "ru": {
                "topic": "Спорт",
                "title": "Что означают цвета олимпийских колец?",
                "explanation": "Пять колец символизируют единство пяти континентов и встречу спортсменов со всего мира. МОК не закрепляет за каждым цветом отдельный континент.",
                "connection": "Популярное толкование символа может отличаться от официального."
            },
            "sw": {
                "topic": "Michezo",
                "title": "Rangi za pete za Olimpiki zina maana gani?",
                "explanation": "Pete tano zinaashiria umoja wa mabara matano na mkutano wa wanamichezo kutoka kote ulimwenguni. Kamati ya Olimpiki ya Kimataifa haihusishi kila rangi na bara fulani.",
                "connection": "Maelezo yaliyoenea yanaweza kutofautiana na maana rasmi ya ishara."
            },
            "ta": {
                "topic": "விளையாட்டு",
                "title": "ஒலிம்பிக் வளையங்களின் நிறங்கள் எதைக் குறிக்கின்றன?",
                "explanation": "ஐந்து வளையங்கள் ஐந்து கண்டங்களின் ஒற்றுமையையும் உலகெங்குமுள்ள வீரர்கள் ஒன்றுகூடுவதையும் குறிக்கின்றன. சர்வதேச ஒலிம்பிக் குழு ஒவ்வொரு நிறத்துக்கும் ஒரு குறிப்பிட்ட கண்டத்தை ஒதுக்கவில்லை.",
                "connection": "பரவலாகச் சொல்லப்படும் விளக்கம் ஒரு சின்னத்தின் அதிகாரப்பூர்வப் பொருளிலிருந்து மாறுபடலாம்."
            },
            "te": {
                "topic": "క్రీడలు",
                "title": "ఒలింపిక్ వలయాల రంగులు దేనికి చిహ్నం?",
                "explanation": "ఐదు వలయాలు ఐదు ఖండాల ఐక్యతను, ప్రపంచవ్యాప్తంగా ఉన్న క్రీడాకారుల కలయికను సూచిస్తాయి. అంతర్జాతీయ ఒలింపిక్ కమిటీ ఒక్కో రంగును ఒక్కో ఖండానికి కేటాయించలేదు.",
                "connection": "వాడుకలో ఉన్న వివరణకు, చిహ్నం అధికారిక అర్థానికి తేడా ఉండవచ్చు."
            },
            "th": {
                "topic": "กีฬา",
                "title": "สีของห่วงโอลิมปิกหมายถึงอะไร",
                "explanation": "ห่วงทั้งห้าสื่อถึงความเป็นหนึ่งเดียวของห้าทวีปและการมาพบกันของนักกีฬาจากทั่วโลก คณะกรรมการโอลิมปิกสากลไม่ได้กำหนดให้แต่ละสีแทนทวีปใดโดยเฉพาะ",
                "connection": "คำอธิบายที่ได้ยินบ่อยอาจต่างจากความหมายอย่างเป็นทางการของสัญลักษณ์"
            },
            "tr": {
                "topic": "Spor",
                "title": "Olimpiyat halkalarının renkleri neyi simgeliyor?",
                "explanation": "Beş halka, beş kıtanın birliğini ve dünyanın dört yanından sporcuların buluşmasını simgeler. Uluslararası Olimpiyat Komitesi her renge ayrı bir kıta atfetmez.",
                "connection": "Yaygın bir yorum, bir simgenin resmî anlamından farklı olabilir."
            },
            "uk": {
                "topic": "Спорт",
                "title": "Що означають кольори олімпійських кілець?",
                "explanation": "П’ять кілець символізують єдність п’яти континентів і зустріч спортсменів з усього світу. МОК не закріплює за кожним кольором окремий континент.",
                "connection": "Поширене тлумачення символу може відрізнятися від офіційного."
            },
            "ur": {
                "topic": "کھیل",
                "title": "اولمپک حلقوں کے رنگ کیا ظاہر کرتے ہیں؟",
                "explanation": "پانچ حلقے پانچ براعظموں کے اتحاد اور دنیا بھر کے کھلاڑیوں کے اجتماع کی علامت ہیں۔ بین الاقوامی اولمپک کمیٹی کسی رنگ کو کسی خاص براعظم سے منسوب نہیں کرتی۔",
                "connection": "کسی علامت کی مشہور تشریح اس کے سرکاری مفہوم سے مختلف ہو سکتی ہے۔"
            },
            "vi": {
                "topic": "Thể thao",
                "title": "Màu của các vòng tròn Olympic có ý nghĩa gì?",
                "explanation": "Năm vòng tròn tượng trưng cho sự đoàn kết của năm châu và cuộc gặp gỡ của các vận động viên trên toàn thế giới. Ủy ban Olympic Quốc tế không gắn từng màu với một châu lục cụ thể.",
                "connection": "Cách giải thích phổ biến có thể khác với ý nghĩa chính thức của biểu tượng."
            },
            "zh-Hans": {
                "topic": "体育",
                "title": "奥运五环的颜色各代表一个大洲吗？",
                "explanation": "五环象征五大洲的团结，以及世界各地运动员相聚。国际奥委会没有把每种颜色指定给某个大洲。",
                "connection": "人们熟悉的说法可能与符号的官方含义不同。"
            },
            "zh-Hant": {
                "topic": "體育",
                "title": "奧運五環的顏色各代表一個洲嗎？",
                "explanation": "五環象徵五大洲的團結，以及世界各地運動員的相聚。國際奧會並未把每種顏色指定給某個洲。",
                "connection": "廣為流傳的解釋可能和符號的官方含義不同。"
            }
        },
        "category": "15000000",
        "topic": {
            "en": "Sport",
            "ro": "Sport",
            "it": "Sport"
        },
        "source": {
            "publisher": "International Olympic Committee",
            "url": "https://www.olympics.com/ioc/faq/olympic-symbol-and-identity/what-is-the-meaning-of-the-olympic-rings"
        },
        "copy": {
            "en": {
                "title": "An Olympic ring's colour does not name a continent.",
                "explanation": "The five rings represent the union of five continents and a worldwide meeting of athletes. The IOC rejects assigning a particular continent to each colour.",
                "connection": "A familiar explanation can spread without being the official meaning."
            },
            "ro": {
                "title": "Culoarea unui inel olimpic nu desemneaza un continent.",
                "explanation": "Cele cinci inele reprezinta unirea a cinci continente si intalnirea sportivilor lumii. CIO respinge asocierea fiecarui continent cu o anumita culoare.",
                "connection": "O explicatie populara nu este automat si semnificatia oficiala."
            },
            "it": {
                "title": "Il colore di un anello olimpico non indica un continente.",
                "explanation": "I cinque anelli rappresentano l'unione di cinque continenti e l'incontro degli atleti del mondo. Il CIO respinge l'abbinamento di ogni colore a un continente.",
                "connection": "Una spiegazione popolare non coincide necessariamente con il significato ufficiale."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "coral-partnership",
        "readingEditions": {
            "fr": {
                "topic": "Nature",
                "title": "Les coraux sont des animaux, même quand ils ressemblent à des plantes.",
                "explanation": "Beaucoup de coraux vivent en association avec des algues microscopiques. Sous l’effet du stress, ils peuvent les expulser et blanchir. Un corail blanchi peut être encore vivant.",
                "connection": "Le blanchissement est un signe de stress du récif. Il faut le distinguer de la mort du corail."
            },
            "ar": {
                "topic": "الطبيعة",
                "title": "المرجان حيوان وإن بدا كالنبات.",
                "explanation": "يعيش كثير من المرجان مع طحالب مجهرية. وقد يدفعه الإجهاد إلى طردها فيتحول لونه إلى الأبيض. ويمكن أن يظل المرجان المبيَضّ حيًا.",
                "connection": "الابيضاض علامة على الإجهاد، وهو يختلف عن موت المرجان."
            },
            "bn": {
                "topic": "প্রকৃতি",
                "title": "দেখতে গাছের মতো হলেও প্রবাল আসলে প্রাণী।",
                "explanation": "অনেক প্রবাল আণুবীক্ষণিক শৈবালের সঙ্গে বাস করে। চাপের মুখে প্রবাল শৈবাল বের করে দিয়ে সাদা হয়ে যেতে পারে। সাদা হয়ে যাওয়া প্রবালও বেঁচে থাকতে পারে।",
                "connection": "প্রবাল সাদা হওয়া চাপের লক্ষণ। এটি আর প্রবালের মৃত্যু এক বিষয় নয়।"
            },
            "de": {
                "topic": "Natur",
                "title": "Korallen sind Tiere, auch wenn sie wie Pflanzen aussehen.",
                "explanation": "Viele leben mit mikroskopisch kleinen Algen zusammen. Unter Stress können sie die Algen abstoßen und weiß werden. Eine gebleichte Koralle kann noch leben.",
                "connection": "Korallenbleiche ist ein Zeichen für Stress und vom Absterben der Korallen zu unterscheiden."
            },
            "es": {
                "topic": "Naturaleza",
                "title": "Los corales son animales, aunque parezcan plantas.",
                "explanation": "Muchos conviven con algas microscópicas. El estrés puede hacer que las expulsen y se vuelvan blancos. Un coral blanqueado puede seguir vivo.",
                "connection": "El blanqueamiento indica estrés y se distingue de la muerte del coral."
            },
            "fa": {
                "topic": "طبیعت",
                "title": "مرجان‌ها جانورند، حتی اگر شبیه گیاه باشند.",
                "explanation": "بسیاری از مرجان‌ها با جلبک‌های میکروسکوپی همزیستی دارند. تنش ممکن است باعث شود جلبک‌ها را بیرون برانند و سفید شوند. مرجان سفیدشده ممکن است هنوز زنده باشد.",
                "connection": "سفیدشدگی نشانه تنش است و با مرگ مرجان فرق دارد."
            },
            "fil": {
                "topic": "Kalikasan",
                "title": "Hayop ang mga korales kahit mukhang halaman.",
                "explanation": "Maraming korales ang may kasamang mikroskopikong alga. Kapag naiistres ang korales, maaari nitong ilabas ang mga alga at pumuti. Maaaring buhay pa ang namuting korales.",
                "connection": "Ang pamumuti ay palatandaan ng stress at iba sa pagkamatay ng korales."
            },
            "he": {
                "topic": "טבע",
                "title": "אלמוגים הם בעלי חיים, גם כשהם נראים כמו צמחים.",
                "explanation": "אלמוגים רבים חיים בשיתוף עם אצות מיקרוסקופיות. בתנאי עקה הם עלולים לפלוט את האצות ולהלבין. אלמוג שהלבין עשוי עדיין להיות חי.",
                "connection": "הלבנה מעידה על עקה ויש להבחין בינה לבין מות האלמוג."
            },
            "hi": {
                "topic": "प्रकृति",
                "title": "मूँगे पौधों जैसे दिख सकते हैं, लेकिन वे जंतु हैं।",
                "explanation": "कई मूँगे सूक्ष्म शैवाल के साथ रहते हैं। तनाव में वे इन शैवाल को बाहर निकाल सकते हैं और सफेद पड़ सकते हैं। सफेद पड़ा मूँगा जीवित हो सकता है।",
                "connection": "मूँगे का सफेद पड़ना तनाव का संकेत है। इसे उसकी मृत्यु से अलग समझना चाहिए।"
            },
            "id": {
                "topic": "Alam",
                "title": "Karang adalah hewan meski tampak seperti tumbuhan.",
                "explanation": "Banyak karang hidup bersama alga mikroskopis. Saat mengalami stres, karang dapat mengeluarkan alga itu dan memutih. Karang yang memutih bisa saja masih hidup.",
                "connection": "Pemutihan menandakan stres dan perlu dibedakan dari kematian karang."
            },
            "ja": {
                "topic": "自然",
                "title": "植物のように見えても、サンゴは動物です。",
                "explanation": "多くのサンゴは微小な藻類と共生しています。ストレスを受けると藻類を放出して白くなることがあります。白化したサンゴがまだ生きている場合もあります。",
                "connection": "白化はストレスの兆候で、サンゴの死とは区別されます。"
            },
            "ko": {
                "topic": "자연",
                "title": "식물처럼 보여도 산호는 동물이다.",
                "explanation": "많은 산호가 미세 조류와 공생한다. 스트레스를 받으면 조류를 내보내고 하얗게 변할 수 있다. 백화한 산호도 살아 있을 수 있다.",
                "connection": "백화는 스트레스의 징후로, 산호의 죽음과 구분해야 한다."
            },
            "ms": {
                "topic": "Alam semula jadi",
                "title": "Karang ialah haiwan walaupun kelihatan seperti tumbuhan.",
                "explanation": "Banyak karang hidup bersama alga mikroskopik. Apabila tertekan, karang boleh menyingkirkan alga itu lalu menjadi putih. Karang yang mengalami pelunturan mungkin masih hidup.",
                "connection": "Pelunturan ialah tanda tekanan dan perlu dibezakan daripada kematian karang."
            },
            "nl": {
                "topic": "Natuur",
                "title": "Koralen zijn dieren, ook als ze op planten lijken.",
                "explanation": "Veel koralen leven samen met microscopisch kleine algen. Door stress kunnen ze die algen uitstoten en wit worden. Een verbleekt koraal kan nog leven.",
                "connection": "Verbleking wijst op stress en is te onderscheiden van het afsterven van koraal."
            },
            "pl": {
                "topic": "Przyroda",
                "title": "Koralowce są zwierzętami, choć mogą przypominać rośliny.",
                "explanation": "Wiele z nich żyje w symbiozie z mikroskopijnymi glonami. Pod wpływem stresu mogą pozbyć się glonów i zbieleć. Wybielony koralowiec może nadal żyć.",
                "connection": "Bielenie świadczy o stresie i należy je odróżnić od obumarcia koralowca."
            },
            "pt": {
                "topic": "Natureza",
                "title": "Os corais são animais, mesmo quando parecem plantas.",
                "explanation": "Muitos vivem associados a algas microscópicas. Sob stress, podem expulsá-las e ficar brancos. Um coral que sofreu branqueamento pode continuar vivo.",
                "connection": "O branqueamento indica stress e distingue-se da morte do coral."
            },
            "ru": {
                "topic": "Природа",
                "title": "Кораллы — животные, даже если они похожи на растения.",
                "explanation": "Многие кораллы живут в симбиозе с микроскопическими водорослями. При стрессе они могут утратить эти водоросли и побелеть. Обесцвеченный коралл может оставаться живым.",
                "connection": "Обесцвечивание указывает на стресс. Его следует отличать от гибели коралла."
            },
            "sw": {
                "topic": "Asili",
                "title": "Matumbawe ni wanyama ingawa yanaweza kufanana na mimea.",
                "explanation": "Mengi huishi pamoja na mwani unaoonekana kwa darubini. Yakiwa chini ya msongo, yanaweza kutoa mwani huo na kuwa meupe. Tumbawe lililopauka linaweza kuwa bado hai.",
                "connection": "Kupauka ni ishara ya msongo na ni tofauti na kufa kwa matumbawe."
            },
            "ta": {
                "topic": "இயற்கை",
                "title": "தாவரங்களைப் போலத் தோன்றினாலும் பவளங்கள் விலங்குகளே.",
                "explanation": "பல பவளங்கள் நுண்ணிய பாசிகளுடன் இணைந்து வாழ்கின்றன. சூழல் அழுத்தத்தால் அவை பாசிகளை வெளியேற்றி வெண்மையாகலாம். வெண்மையான பவளம் இன்னும் உயிருடன் இருக்கலாம்.",
                "connection": "வெண்மையாதல் அழுத்தத்தின் அறிகுறி. அதை பவளத்தின் இறப்பிலிருந்து வேறுபடுத்த வேண்டும்."
            },
            "te": {
                "topic": "ప్రకృతి",
                "title": "మొక్కల్లా కనిపించినా పగడాలు జంతువులే.",
                "explanation": "చాలా పగడాలు సూక్ష్మ శైవలాలతో సహజీవనం చేస్తాయి. ఒత్తిడికి గురైనప్పుడు శైవలాలను బయటకు పంపి తెల్లబడవచ్చు. తెల్లబడిన పగడం ఇంకా సజీవంగా ఉండవచ్చు.",
                "connection": "తెల్లబడటం ఒత్తిడికి సంకేతం. పగడం చనిపోవడం వేరు."
            },
            "th": {
                "topic": "ธรรมชาติ",
                "title": "ปะการังเป็นสัตว์ แม้จะดูคล้ายพืช",
                "explanation": "ปะการังหลายชนิดอาศัยอยู่ร่วมกับสาหร่ายขนาดเล็กมาก เมื่อเครียด ปะการังอาจขับสาหร่ายออกและเปลี่ยนเป็นสีขาว ปะการังที่ฟอกขาวอาจยังมีชีวิตอยู่",
                "connection": "การฟอกขาวบ่งบอกถึงภาวะเครียด ซึ่งต่างจากการตายของปะการัง"
            },
            "tr": {
                "topic": "Doğa",
                "title": "Mercanlar bitkiye benzeseler de hayvandır.",
                "explanation": "Birçok mercan mikroskobik alglerle birlikte yaşar. Stres altındayken bu algleri dışarı atıp beyazlaşabilir. Beyazlaşan mercan hâlâ canlı olabilir.",
                "connection": "Beyazlaşma stres belirtisidir ve mercanın ölümünden farklıdır."
            },
            "uk": {
                "topic": "Природа",
                "title": "Корали — тварини, хоча можуть нагадувати рослини.",
                "explanation": "Багато коралів живуть у симбіозі з мікроскопічними водоростями. Через стрес вони можуть позбутися водоростей і побіліти. Знебарвлений корал може залишатися живим.",
                "connection": "Знебарвлення свідчить про стрес. Його слід відрізняти від загибелі корала."
            },
            "ur": {
                "topic": "فطرت",
                "title": "مرجان پودوں جیسے دکھائی دیں تب بھی وہ جانور ہیں۔",
                "explanation": "بہت سے مرجان خردبینی کائی کے ساتھ رہتے ہیں۔ دباؤ کے باعث وہ کائی کو خارج کر کے سفید پڑ سکتے ہیں۔ سفید پڑ جانے والا مرجان اب بھی زندہ ہو سکتا ہے۔",
                "connection": "مرجان کا سفید پڑنا دباؤ کی علامت ہے اور اس کی موت سے الگ کیفیت ہے۔"
            },
            "vi": {
                "topic": "Thiên nhiên",
                "title": "San hô là động vật dù trông giống thực vật.",
                "explanation": "Nhiều loài san hô sống cộng sinh với tảo hiển vi. Khi chịu áp lực môi trường, san hô có thể đẩy tảo ra ngoài rồi chuyển màu trắng. San hô bị tẩy trắng vẫn có thể còn sống.",
                "connection": "Tẩy trắng là dấu hiệu san hô chịu áp lực, cần phân biệt với việc san hô đã chết."
            },
            "zh-Hans": {
                "topic": "自然",
                "title": "珊瑚看似植物，其实是动物。",
                "explanation": "许多珊瑚与微小的藻类共生。受到环境压力时，珊瑚可能排出这些藻类而变白。白化的珊瑚可能仍然活着。",
                "connection": "白化是珊瑚承受压力的表现，要与珊瑚死亡区分开来。"
            },
            "zh-Hant": {
                "topic": "自然",
                "title": "珊瑚看似植物，其實是動物。",
                "explanation": "許多珊瑚與微小的藻類共生。受到環境壓力時，珊瑚可能排出這些藻類而變白。白化的珊瑚可能仍然活著。",
                "connection": "白化是珊瑚承受壓力的表現，應與珊瑚死亡區分開來。"
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Nature",
            "ro": "Natura",
            "it": "Natura"
        },
        "source": {
            "publisher": "NOAA",
            "url": "https://oceanservice.noaa.gov/facts/coral.html"
        },
        "copy": {
            "en": {
                "title": "Corals are animals, even when they look like plants.",
                "explanation": "Many live with microscopic algae. Stress can make corals expel those algae and turn white. A bleached coral is stressed, but not necessarily dead.",
                "connection": "Bleaching and death describe different stages of reef damage."
            },
            "ro": {
                "title": "Coralii sunt animale, chiar daca seamana cu plantele.",
                "explanation": "Multi traiesc impreuna cu alge microscopice. Stresul poate provoca eliminarea algelor si albirea coralului. Un coral albit nu este neaparat mort.",
                "connection": "Albirea si moartea descriu stadii diferite ale afectarii recifului."
            },
            "it": {
                "title": "I coralli sono animali, anche quando sembrano piante.",
                "explanation": "Molti vivono con alghe microscopiche. Lo stress può far espellere le alghe e sbiancare il corallo. Un corallo sbiancato non è necessariamente morto.",
                "connection": "Sbiancamento e morte descrivono fasi diverse del danno alla barriera."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "braille-code",
        "readingEditions": {
            "fr": {
                "topic": "Accessibilité",
                "title": "Le braille permet de lire différentes langues au toucher.",
                "explanation": "Des combinaisons de points en relief représentent des lettres, des chiffres et d’autres signes. La cellule classique compte six positions, réparties en deux colonnes de trois.",
                "connection": "Le choix de la langue et celui du système de lecture sont deux décisions distinctes."
            },
            "ar": {
                "topic": "إتاحة القراءة",
                "title": "تتيح طريقة برايل قراءة لغات مختلفة باللمس.",
                "explanation": "تمثل مجموعات النقاط البارزة حروفًا وأرقامًا وعلامات أخرى. وتتألف خلية برايل التقليدية من ستة مواضع في عمودين، في كل منهما ثلاثة مواضع.",
                "connection": "يمكن اختيار اللغة وطريقة القراءة الميسّرة كلًّا على حدة."
            },
            "bn": {
                "topic": "অভিগম্যতা",
                "title": "ব্রেইলে স্পর্শ করে বিভিন্ন ভাষা পড়া যায়।",
                "explanation": "উঁচু বিন্দুর বিন্যাস দিয়ে অক্ষর, সংখ্যা ও অন্যান্য চিহ্ন বোঝানো হয়। প্রচলিত ব্রেইল ঘরে দুটি স্তম্ভে তিনটি করে মোট ছয়টি স্থান থাকে।",
                "connection": "ভাষা আর পড়ার সহজগম্য পদ্ধতি আলাদাভাবে বেছে নেওয়া যায়।"
            },
            "de": {
                "topic": "Barrierefreiheit",
                "title": "Mit Brailleschrift lassen sich verschiedene Sprachen ertasten.",
                "explanation": "Erhabene Punktmuster stehen für Buchstaben, Zahlen und andere Zeichen. Die klassische Braillezelle hat sechs Positionen in zwei Spalten mit je drei Punkten.",
                "connection": "Sprache und barrierefreie Leseform lassen sich unabhängig voneinander wählen."
            },
            "es": {
                "topic": "Accesibilidad",
                "title": "El braille permite leer distintas lenguas con el tacto.",
                "explanation": "Los puntos en relieve representan letras, números y otros signos. La celda clásica tiene seis posiciones, dispuestas en dos columnas de tres.",
                "connection": "La lengua y el formato de lectura accesible se eligen por separado."
            },
            "fa": {
                "topic": "دسترس‌پذیری",
                "title": "با بریل می‌توان زبان‌های گوناگون را از راه لمس خواند.",
                "explanation": "ترکیب نقطه‌های برجسته حروف، ارقام و نشانه‌های دیگر را نشان می‌دهد. خانه کلاسیک بریل شش جایگاه در دو ستون سه‌تایی دارد.",
                "connection": "انتخاب زبان و انتخاب شیوه دسترس‌پذیر خواندن دو انتخاب جداگانه‌اند."
            },
            "fil": {
                "topic": "Aksesibilidad",
                "title": "Sa braille, mababasa sa pamamagitan ng paghipo ang iba’t ibang wika.",
                "explanation": "Ang mga ayos ng nakaumbok na tuldok ay kumakatawan sa mga titik, numero at iba pang tanda. May anim na puwesto sa karaniwang selda, tigatlo sa dalawang hanay na patayo.",
                "connection": "Magkahiwalay na pagpili ang wika at ang paraan ng pagbasa na angkop sa mambabasa."
            },
            "he": {
                "topic": "נגישות",
                "title": "כתב ברייל מאפשר לקרוא שפות שונות במישוש.",
                "explanation": "צירופים של נקודות בולטות מייצגים אותיות, ספרות וסימנים נוספים. בתא הקלאסי יש שישה מקומות המסודרים בשני טורים של שלושה.",
                "connection": "בחירת השפה ובחירת צורת הקריאה הנגישה הן שתי בחירות נפרדות."
            },
            "hi": {
                "topic": "सुगम्यता",
                "title": "ब्रेल से कई भाषाएँ छूकर पढ़ी जा सकती हैं।",
                "explanation": "उभरे हुए बिंदुओं के विन्यास अक्षर, अंक और दूसरे चिह्न दर्शाते हैं। पारंपरिक ब्रेल कोशिका में तीन-तीन स्थानों वाले दो स्तंभ होते हैं, यानी कुल छह स्थान।",
                "connection": "भाषा और पढ़ने का सुलभ माध्यम अलग-अलग चुने जा सकते हैं।"
            },
            "id": {
                "topic": "Aksesibilitas",
                "title": "Braille memungkinkan berbagai bahasa dibaca dengan sentuhan.",
                "explanation": "Pola titik timbul mewakili huruf, angka, dan tanda lain. Sel braille klasik memiliki enam posisi dalam dua kolom, masing-masing tiga posisi.",
                "connection": "Bahasa dan format baca yang aksesibel dapat dipilih secara terpisah."
            },
            "ja": {
                "topic": "アクセシビリティ",
                "title": "点字を使えば、さまざまな言語を指で読めます。",
                "explanation": "盛り上がった点の組み合わせで文字や数字、記号を表します。基本の六点点字は、縦三つ、横二列の六つの位置で一マスを構成します。",
                "connection": "どの言語で読むかと、どの読み方を使うかは別々に選べます。"
            },
            "ko": {
                "topic": "접근성",
                "title": "점자로 여러 언어를 손끝으로 읽을 수 있다.",
                "explanation": "볼록한 점의 조합이 글자와 숫자, 그 밖의 기호를 나타낸다. 기본 점자 한 칸에는 세로로 세 자리씩 두 줄, 총 여섯 자리가 있다.",
                "connection": "사용할 언어와 읽기에 적합한 형식은 각각 선택할 수 있다."
            },
            "ms": {
                "topic": "Kebolehcapaian",
                "title": "Braille membolehkan pelbagai bahasa dibaca melalui sentuhan.",
                "explanation": "Pola titik timbul mewakili huruf, angka dan tanda lain. Sel Braille klasik mempunyai enam kedudukan dalam dua lajur, masing-masing tiga kedudukan.",
                "connection": "Bahasa dan format bacaan yang mudah diakses boleh dipilih secara berasingan."
            },
            "nl": {
                "topic": "Toegankelijkheid",
                "title": "Met braille kun je verschillende talen op de tast lezen.",
                "explanation": "Patronen van voelbare puntjes geven letters, cijfers en andere tekens weer. De klassieke braillecel telt zes posities in twee kolommen van drie.",
                "connection": "De taal en de toegankelijke leesvorm kun je los van elkaar kiezen."
            },
            "pl": {
                "topic": "Dostępność",
                "title": "Brajl pozwala czytać różne języki dotykiem.",
                "explanation": "Układy wypukłych punktów oznaczają litery, cyfry i inne znaki. Klasyczny sześciopunkt ma dwie kolumny po trzy pozycje.",
                "connection": "Język i dostępną formę czytania można wybierać niezależnie."
            },
            "pt": {
                "topic": "Acessibilidade",
                "title": "O braille permite ler várias línguas pelo tato.",
                "explanation": "Combinações de pontos em relevo representam letras, números e outros sinais. A célula clássica tem seis posições, dispostas em duas colunas de três.",
                "connection": "A escolha da língua e a do formato de leitura acessível são independentes."
            },
            "ru": {
                "topic": "Доступность",
                "title": "Шрифт Брайля позволяет читать на ощупь на разных языках.",
                "explanation": "Сочетания выпуклых точек передают буквы, цифры и другие знаки. В классической ячейке шесть позиций в двух столбцах по три.",
                "connection": "Язык текста и доступный способ чтения можно выбирать независимо."
            },
            "sw": {
                "topic": "Ufikivu",
                "title": "Braille huwezesha kusoma lugha mbalimbali kwa kugusa.",
                "explanation": "Mifumo ya nukta zilizoinuka huwakilisha herufi, tarakimu na ishara nyingine. Kisanduku cha kawaida kina nafasi sita katika safu mbili wima za nafasi tatu kila moja.",
                "connection": "Lugha na njia ya kusoma inayofikika vinaweza kuchaguliwa kimoja kimoja."
            },
            "ta": {
                "topic": "அணுகல்தன்மை",
                "title": "பிரெயில் முறையில் பல மொழிகளைத் தொட்டு வாசிக்கலாம்.",
                "explanation": "உயர்ந்த புள்ளிகளின் அமைப்புகள் எழுத்துகள், எண்கள் மற்றும் பிற குறிகளைக் குறிக்கின்றன. வழக்கமான பிரெயில் கட்டத்தில் தலா மூன்று இடங்கள் கொண்ட இரண்டு நெடுவரிசைகள், மொத்தம் ஆறு இடங்கள் உள்ளன.",
                "connection": "மொழியையும் அணுகக்கூடிய வாசிப்பு முறையையும் தனித்தனியாகத் தேர்வு செய்யலாம்."
            },
            "te": {
                "topic": "అందుబాటు",
                "title": "బ్రెయిలీతో పలు భాషలను స్పర్శ ద్వారా చదవవచ్చు.",
                "explanation": "పైకి ఉబ్బిన చుక్కల అమరిక అక్షరాలు, అంకెలు, ఇతర గుర్తులను సూచిస్తుంది. సాధారణ బ్రెయిలీ గడిలో నిలువు వరుసకు మూడు చొప్పున రెండు వరుసల్లో ఆరు స్థానాలు ఉంటాయి.",
                "connection": "భాషను, చదవడానికి అనువైన పద్ధతిని విడివిడిగా ఎంచుకోవచ్చు."
            },
            "th": {
                "topic": "การเข้าถึง",
                "title": "อักษรเบรลล์ช่วยให้อ่านหลายภาษาได้ด้วยการสัมผัส",
                "explanation": "กลุ่มจุดนูนแทนตัวอักษร ตัวเลข และเครื่องหมายอื่น ๆ ช่องเบรลล์แบบดั้งเดิมมีหกตำแหน่ง เรียงเป็นสองคอลัมน์ คอลัมน์ละสามตำแหน่ง",
                "connection": "ภาษาและรูปแบบการอ่านที่เข้าถึงได้เป็นสิ่งที่เลือกแยกกันได้"
            },
            "tr": {
                "topic": "Erişilebilirlik",
                "title": "Braille ile farklı diller dokunarak okunabilir.",
                "explanation": "Kabartma nokta düzenleri harfleri, rakamları ve diğer işaretleri temsil eder. Klasik hücrede üçer konumlu iki sütun, toplam altı konum vardır.",
                "connection": "Dil seçimi ile erişilebilir okuma biçimi ayrı tercihlerdir."
            },
            "uk": {
                "topic": "Доступність",
                "title": "Шрифт Брайля дає змогу читати дотиком різними мовами.",
                "explanation": "Комбінації опуклих крапок позначають літери, цифри й інші знаки. Класична комірка має шість позицій у двох стовпчиках по три.",
                "connection": "Мову й доступний спосіб читання можна обирати окремо."
            },
            "ur": {
                "topic": "رسائی",
                "title": "بریل سے مختلف زبانیں چھو کر پڑھی جا سکتی ہیں۔",
                "explanation": "ابھرے ہوئے نقطوں کی ترتیب حروف، ہندسوں اور دیگر علامات کو ظاہر کرتی ہے۔ روایتی بریل خانے میں چھ جگہیں ہوتی ہیں، تین تین کی دو قطاریں عمودی سمت میں۔",
                "connection": "زبان اور پڑھنے کا قابل رسائی طریقہ الگ الگ منتخب کیے جا سکتے ہیں۔"
            },
            "vi": {
                "topic": "Khả năng tiếp cận",
                "title": "Chữ Braille giúp người đọc nhận biết nhiều ngôn ngữ bằng cách sờ.",
                "explanation": "Các tổ hợp chấm nổi biểu thị chữ cái, chữ số và những ký hiệu khác. Một ô Braille cổ điển có sáu vị trí, chia thành hai cột, mỗi cột ba vị trí.",
                "connection": "Có thể chọn ngôn ngữ và hình thức đọc phù hợp một cách độc lập."
            },
            "zh-Hans": {
                "topic": "无障碍阅读",
                "title": "盲文让人用手指阅读不同的语言。",
                "explanation": "凸点的组合表示字母、数字和其他符号。标准六点盲文的每一方有两列，每列三个点位。",
                "connection": "阅读哪种语言，与采用哪种无障碍阅读形式，可以分别选择。"
            },
            "zh-Hant": {
                "topic": "無障礙閱讀",
                "title": "點字讓人透過觸摸閱讀不同語言。",
                "explanation": "凸點的組合代表字母、數字及其他符號。傳統的六點點字每方有兩列，每列三個點位。",
                "connection": "要讀哪種語言，以及採用哪種無障礙閱讀形式，可以分別選擇。"
            }
        },
        "category": "05000000",
        "topic": {
            "en": "Accessibility",
            "ro": "Accesibilitate",
            "it": "Accessibilità"
        },
        "source": {
            "publisher": "American Foundation for the Blind",
            "url": "https://www.afb.org/blindness-and-low-vision/braille/what-braille"
        },
        "copy": {
            "en": {
                "title": "Braille is a reading code, not a separate language.",
                "explanation": "Patterns of raised dots represent written language. The familiar six-dot cell has two columns of three positions, with combinations for letters, numbers and other signs.",
                "connection": "Language and accessible reading format are separate choices."
            },
            "ro": {
                "title": "Braille este un sistem de scriere, nu o limba separata.",
                "explanation": "Combinatiile de puncte reliefate reprezinta limbajul scris. Celula obisnuita cu sase puncte are doua coloane de cate trei pozitii, pentru litere, numere si semne.",
                "connection": "Limba si formatul accesibil de lectura sunt alegeri diferite."
            },
            "it": {
                "title": "Il Braille è un codice di scrittura, non una lingua.",
                "explanation": "I punti in rilievo rappresentano il linguaggio scritto. La comune cella a sei punti ha due colonne di tre posizioni, per lettere, numeri e segni.",
                "connection": "La lingua e il formato di lettura accessibile sono scelte diverse."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "torino-museo-egizio-1824",
        "readingEditions": {
            "fr": {
                "topic": "Histoire",
                "title": "Le musée égyptien de Turin remonte à 1824.",
                "explanation": "Fondé en 1824, le Museo Egizio se présente comme le plus ancien musée au monde entièrement consacré à la civilisation de l’Égypte ancienne.",
                "connection": "Cette institution turinoise relie le patrimoine culturel de la ville à l’Égypte ancienne.",
                "geographyLabel": "Turin, Italie"
            },
            "ar": {
                "topic": "تاريخ",
                "title": "تأسس المتحف المصري في تورينو عام 1824.",
                "explanation": "يصف المتحف نفسه بأنه أقدم متحف في العالم مكرّس بالكامل لثقافة مصر القديمة.",
                "connection": "تربط هذه المؤسسة تراث تورينو الثقافي بمصر القديمة.",
                "geographyLabel": "تورينو، إيطاليا"
            },
            "bn": {
                "topic": "ইতিহাস",
                "title": "তুরিনের মিশরীয় জাদুঘর প্রতিষ্ঠিত হয় ১৮২৪ সালে।",
                "explanation": "মুসেও এজিৎসিও নিজেদের প্রাচীন মিশরের সংস্কৃতিকে সম্পূর্ণভাবে উৎসর্গ করা বিশ্বের প্রাচীনতম জাদুঘর হিসেবে পরিচয় দেয়।",
                "connection": "এই প্রতিষ্ঠান তুরিনের সাংস্কৃতিক ঐতিহ্যের সঙ্গে প্রাচীন মিশরের যোগসূত্র গড়েছে।",
                "geographyLabel": "তুরিন, ইতালি"
            },
            "de": {
                "topic": "Geschichte",
                "title": "Turins Ägyptisches Museum wurde 1824 gegründet.",
                "explanation": "Das Museo Egizio bezeichnet sich als das weltweit älteste Museum, das ganz der Kultur des alten Ägypten gewidmet ist.",
                "connection": "Das Museum verbindet das kulturelle Erbe Turins mit dem alten Ägypten.",
                "geographyLabel": "Turin, Italien"
            },
            "es": {
                "topic": "Historia",
                "title": "El Museo Egipcio de Turín se fundó en 1824.",
                "explanation": "El Museo Egizio se presenta como el museo más antiguo del mundo dedicado por completo a la cultura del antiguo Egipto.",
                "connection": "Esta institución conecta el patrimonio cultural de Turín con el antiguo Egipto.",
                "geographyLabel": "Turín, Italia"
            },
            "fa": {
                "topic": "تاریخ",
                "title": "موزه مصرشناسی تورین در سال ۱۸۲۴ تأسیس شد.",
                "explanation": "این موزه خود را قدیمی‌ترین موزه جهان می‌داند که سراسر به فرهنگ مصر باستان اختصاص دارد.",
                "connection": "این نهاد میراث فرهنگی تورین را به مصر باستان پیوند می‌دهد.",
                "geographyLabel": "تورین، ایتالیا"
            },
            "fil": {
                "topic": "Kasaysayan",
                "title": "Itinatag noong 1824 ang museo ng Ehipto sa Turin.",
                "explanation": "Ayon sa Museo Egizio, ito ang pinakamatandang museo sa mundo na ganap na nakalaan sa kultura ng sinaunang Ehipto.",
                "connection": "Iniuugnay ng museo ang pamanang kultura ng Turin sa sinaunang Ehipto.",
                "geographyLabel": "Turin, Italya"
            },
            "he": {
                "topic": "היסטוריה",
                "title": "המוזיאון המצרי בטורינו נוסד בשנת 1824.",
                "explanation": "המוזיאון מציג את עצמו כמוזיאון העתיק בעולם המוקדש כולו לתרבות מצרים העתיקה.",
                "connection": "המוסד מחבר בין המורשת התרבותית של טורינו לבין מצרים העתיקה.",
                "geographyLabel": "טורינו, איטליה"
            },
            "hi": {
                "topic": "इतिहास",
                "title": "ट्यूरिन का मिस्र संग्रहालय 1824 में स्थापित हुआ था।",
                "explanation": "म्यूज़ियो एजित्सियो अपने परिचय में खुद को दुनिया का सबसे पुराना संग्रहालय बताता है जो पूरी तरह प्राचीन मिस्र की संस्कृति को समर्पित है।",
                "connection": "यह संस्था ट्यूरिन की सांस्कृतिक विरासत को प्राचीन मिस्र से जोड़ती है।",
                "geographyLabel": "ट्यूरिन, इटली"
            },
            "id": {
                "topic": "Sejarah",
                "title": "Museum Mesir di Turin didirikan pada 1824.",
                "explanation": "Museo Egizio menyebut dirinya museum tertua di dunia yang sepenuhnya dikhususkan untuk kebudayaan Mesir kuno.",
                "connection": "Museum ini menghubungkan warisan budaya Turin dengan Mesir kuno.",
                "geographyLabel": "Turin, Italia"
            },
            "ja": {
                "topic": "歴史",
                "title": "トリノのエジプト博物館は1824年に設立されました。",
                "explanation": "同館は、古代エジプト文化のみを専門とする世界最古の博物館だと紹介しています。",
                "connection": "この博物館はトリノの文化遺産と古代エジプトを結びつけています。",
                "geographyLabel": "イタリア・トリノ"
            },
            "ko": {
                "topic": "역사",
                "title": "토리노 이집트 박물관은 1824년에 설립됐다.",
                "explanation": "박물관은 고대 이집트 문화만을 전문적으로 다루는 박물관 가운데 세계에서 가장 오래된 곳이라고 소개한다.",
                "connection": "이 박물관은 토리노의 문화유산을 고대 이집트와 잇는다.",
                "geographyLabel": "이탈리아 토리노"
            },
            "ms": {
                "topic": "Sejarah",
                "title": "Muzium Mesir di Turin ditubuhkan pada tahun 1824.",
                "explanation": "Museo Egizio memperkenalkan dirinya sebagai muzium tertua di dunia yang dikhususkan sepenuhnya untuk kebudayaan Mesir purba.",
                "connection": "Muzium ini menghubungkan warisan budaya Turin dengan Mesir purba.",
                "geographyLabel": "Turin, Itali"
            },
            "nl": {
                "topic": "Geschiedenis",
                "title": "Het Egyptisch Museum in Turijn werd in 1824 opgericht.",
                "explanation": "Het Museo Egizio noemt zich het oudste museum ter wereld dat volledig gewijd is aan de cultuur van het oude Egypte.",
                "connection": "Het museum verbindt het culturele erfgoed van Turijn met het oude Egypte.",
                "geographyLabel": "Turijn, Italië"
            },
            "pl": {
                "topic": "Historia",
                "title": "Muzeum Egipskie w Turynie powstało w 1824 roku.",
                "explanation": "Museo Egizio przedstawia się jako najstarsze na świecie muzeum w całości poświęcone kulturze starożytnego Egiptu.",
                "connection": "Ta instytucja łączy dziedzictwo kulturowe Turynu ze starożytnym Egiptem.",
                "geographyLabel": "Turyn, Włochy"
            },
            "pt": {
                "topic": "História",
                "title": "O Museu Egípcio de Turim foi fundado em 1824.",
                "explanation": "O Museo Egizio descreve-se como o museu mais antigo do mundo inteiramente dedicado à cultura do antigo Egito.",
                "connection": "A instituição liga o património cultural de Turim ao antigo Egito.",
                "geographyLabel": "Turim, Itália"
            },
            "ru": {
                "topic": "История",
                "title": "Египетский музей в Турине основан в 1824 году.",
                "explanation": "Museo Egizio называет себя старейшим в мире музеем, целиком посвящённым культуре Древнего Египта.",
                "connection": "Музей связывает культурное наследие Турина с Древним Египтом.",
                "geographyLabel": "Турин, Италия"
            },
            "sw": {
                "topic": "Historia",
                "title": "Makumbusho ya Misri mjini Turin yalianzishwa mwaka 1824.",
                "explanation": "Museo Egizio hujitambulisha kuwa makumbusho kongwe zaidi duniani yanayolenga utamaduni wa Misri ya kale pekee.",
                "connection": "Taasisi hii inaunganisha urithi wa kitamaduni wa Turin na Misri ya kale.",
                "geographyLabel": "Turin, Italia"
            },
            "ta": {
                "topic": "வரலாறு",
                "title": "டுரின் நகரின் எகிப்திய அருங்காட்சியகம் 1824 இல் நிறுவப்பட்டது.",
                "explanation": "பண்டைய எகிப்தின் பண்பாட்டுக்கே முற்றிலும் அர்ப்பணிக்கப்பட்ட உலகின் மிகப் பழமையான அருங்காட்சியகம் தானே என முசேயோ எஜிட்சியோ அறிமுகப்படுத்திக்கொள்கிறது.",
                "connection": "இந்த அருங்காட்சியகம் டுரினின் பண்பாட்டு மரபைப் பண்டைய எகிப்துடன் இணைக்கிறது.",
                "geographyLabel": "டுரின், இத்தாலி"
            },
            "te": {
                "topic": "చరిత్ర",
                "title": "టురిన్‌లోని ఈజిప్టు మ్యూజియం 1824లో స్థాపించబడింది.",
                "explanation": "పూర్తిగా ప్రాచీన ఈజిప్టు సంస్కృతికే అంకితమైన మ్యూజియాల్లో ప్రపంచంలోనే అత్యంత పురాతనమైనది తమదని మ్యూజియో ఎజిజియో పేర్కొంటుంది.",
                "connection": "ఈ మ్యూజియం టురిన్ సాంస్కృతిక వారసత్వాన్ని ప్రాచీన ఈజిప్టుతో కలుపుతుంది.",
                "geographyLabel": "టురిన్, ఇటలీ"
            },
            "th": {
                "topic": "ประวัติศาสตร์",
                "title": "พิพิธภัณฑ์อียิปต์แห่งตูรินก่อตั้งเมื่อ ค.ศ. 1824",
                "explanation": "พิพิธภัณฑ์ระบุว่าที่นี่เป็นพิพิธภัณฑ์เก่าแก่ที่สุดในโลกที่อุทิศให้กับวัฒนธรรมอียิปต์โบราณโดยเฉพาะ",
                "connection": "พิพิธภัณฑ์แห่งนี้เชื่อมมรดกทางวัฒนธรรมของเมืองตูรินกับอียิปต์โบราณ",
                "geographyLabel": "ตูริน อิตาลี"
            },
            "tr": {
                "topic": "Tarih",
                "title": "Torino Mısır Müzesi 1824’te kuruldu.",
                "explanation": "Museo Egizio kendisini bütünüyle Eski Mısır kültürüne adanmış dünyanın en eski müzesi olarak tanıtıyor.",
                "connection": "Müze, Torino’nun kültürel mirasıyla Eski Mısır arasında bağ kuruyor.",
                "geographyLabel": "Torino, İtalya"
            },
            "uk": {
                "topic": "Історія",
                "title": "Єгипетський музей у Турині засновано 1824 року.",
                "explanation": "Museo Egizio називає себе найстарішим у світі музеєм, повністю присвяченим культурі Стародавнього Єгипту.",
                "connection": "Музей поєднує культурну спадщину Турина зі Стародавнім Єгиптом.",
                "geographyLabel": "Турин, Італія"
            },
            "ur": {
                "topic": "تاریخ",
                "title": "ٹیورن کا مصری عجائب گھر 1824 میں قائم ہوا۔",
                "explanation": "میوزیو ایجیتسیو اپنے تعارف میں خود کو دنیا کا قدیم ترین عجائب گھر بتاتا ہے جو مکمل طور پر قدیم مصر کی ثقافت کے لیے وقف ہے۔",
                "connection": "یہ ادارہ ٹیورن کے ثقافتی ورثے کو قدیم مصر سے جوڑتا ہے۔",
                "geographyLabel": "ٹیورن، اٹلی"
            },
            "vi": {
                "topic": "Lịch sử",
                "title": "Bảo tàng Ai Cập ở Turin được thành lập năm 1824.",
                "explanation": "Museo Egizio tự giới thiệu là bảo tàng lâu đời nhất thế giới dành trọn cho văn hóa Ai Cập cổ đại.",
                "connection": "Bảo tàng kết nối di sản văn hóa của Turin với Ai Cập cổ đại.",
                "geographyLabel": "Turin, Ý"
            },
            "zh-Hans": {
                "topic": "历史",
                "title": "都灵埃及博物馆始建于1824年。",
                "explanation": "据该馆介绍，它是全球历史最悠久、完全以古埃及文化为主题的博物馆。",
                "connection": "这座博物馆将都灵的文化遗产与古埃及联系起来。",
                "geographyLabel": "意大利都灵"
            },
            "zh-Hant": {
                "topic": "歷史",
                "title": "杜林埃及博物館創立於1824年。",
                "explanation": "據館方介紹，它是全球歷史最悠久、完全以古埃及文化為主題的博物館。",
                "connection": "這座博物館將杜林的文化遺產與古埃及連結起來。",
                "geographyLabel": "義大利杜林"
            }
        },
        "category": "01000000",
        "topic": {
            "en": "History",
            "ro": "Istorie",
            "it": "Storia"
        },
        "geography": {
            "countryCode": "IT",
            "cityIds": [
                "3165524"
            ],
            "label": {
                "en": "Turin · Italy",
                "ro": "Torino · Italia",
                "it": "Torino · Italia"
            }
        },
        "source": {
            "publisher": "Museo Egizio",
            "url": "https://www.museoegizio.it/en/discover/story"
        },
        "copy": {
            "en": {
                "title": "Turin's Egyptian museum dates to 1824.",
                "explanation": "Founded in 1824, Museo Egizio describes itself as the world's oldest museum devoted entirely to ancient Egyptian culture.",
                "connection": "A Turin institution connects the city's cultural heritage with ancient Egypt."
            },
            "ro": {
                "title": "Muzeul egiptean din Torino dateaza din 1824.",
                "explanation": "Fondat in 1824, Museo Egizio se prezinta drept cel mai vechi muzeu din lume dedicat integral culturii Egiptului antic.",
                "connection": "O institutie din Torino leaga patrimoniul cultural al orasului de Egiptul antic."
            },
            "it": {
                "title": "Il museo egizio di Torino risale al 1824.",
                "explanation": "Fondato nel 1824, il Museo Egizio si presenta come il più antico museo al mondo dedicato interamente alla cultura dell'antico Egitto.",
                "connection": "Un'istituzione torinese collega il patrimonio culturale della città all'antico Egitto."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:36:16.000Z",
        "reviewBy": "2027-05-21T22:36:16.000Z"
    },
    {
        "id": "bucharest-athenaeum-circular-foundations",
        "readingEditions": {
            "fr": {
                "topic": "Histoire",
                "title": "Pourquoi l’Athénée roumain de Bucarest est-il rond ?",
                "explanation": "L’Athénée roumain a été construit sur des fondations destinées à un manège équestre. Sa forme circulaire vient de ce premier projet.",
                "connection": "Les plans d’un lieu d’équitation ont ainsi donné sa forme à une salle de concert de Bucarest.",
                "geographyLabel": "Bucarest, Roumanie"
            },
            "ar": {
                "topic": "تاريخ",
                "title": "لماذا يتخذ الأثينيوم الروماني في بوخارست شكلًا دائريًا؟",
                "explanation": "بُني الأثينيوم على أساسات أُعدّت لمدرسة فروسية، ومن ذلك المشروع السابق استمد شكله الدائري.",
                "connection": "هكذا أسهم تصميم مكان لركوب الخيل في تشكيل قاعة موسيقية في بوخارست.",
                "geographyLabel": "بوخارست، رومانيا"
            },
            "bn": {
                "topic": "ইতিহাস",
                "title": "বুখারেস্টের রোমানিয়ান অ্যাথেনিয়ামের আকার গোল কেন?",
                "explanation": "অ্যাথেনিয়াম তৈরি হয়েছিল ঘোড়ায় চড়ার একটি স্কুলের জন্য প্রস্তুত করা ভিতের ওপর। আগের সেই নকশা থেকেই ভবনটি গোল আকার পেয়েছে।",
                "connection": "ঘোড়ায় চড়ার জায়গার নকশাই এভাবে বুখারেস্টের একটি সংগীত মিলনায়তনকে আকার দিয়েছে।",
                "geographyLabel": "বুখারেস্ট, রোমানিয়া"
            },
            "de": {
                "topic": "Geschichte",
                "title": "Warum ist das Rumänische Athenäum in Bukarest rund?",
                "explanation": "Das Athenäum wurde auf Fundamenten errichtet, die für eine Reitschule angelegt worden waren. Der kreisförmige Grundriss geht auf dieses frühere Projekt zurück.",
                "connection": "Die Pläne für eine Reitbahn prägten so die Form eines Bukarester Konzertsaals.",
                "geographyLabel": "Bukarest, Rumänien"
            },
            "es": {
                "topic": "Historia",
                "title": "¿Por qué es redondo el Ateneo Rumano de Bucarest?",
                "explanation": "El Ateneo se construyó sobre los cimientos preparados para una escuela de equitación. Su forma circular procede de aquel proyecto.",
                "connection": "Los planos de un recinto ecuestre dieron forma a una sala de conciertos de Bucarest.",
                "geographyLabel": "Bucarest, Rumanía"
            },
            "fa": {
                "topic": "تاریخ",
                "title": "چرا ساختمان آتنئوم رومانی در بخارست گرد است؟",
                "explanation": "آتنئوم روی پی‌هایی ساخته شد که برای یک مدرسه سوارکاری آماده شده بودند. شکل دایره‌ای بنا از همان طرح پیشین به جا مانده است.",
                "connection": "نقشه یک فضای سوارکاری به تالار کنسرتی در بخارست شکل داد.",
                "geographyLabel": "بخارست، رومانی"
            },
            "fil": {
                "topic": "Kasaysayan",
                "title": "Bakit bilog ang Romanian Athenaeum sa Bucharest?",
                "explanation": "Itinayo ang Athenaeum sa pundasyong inihanda para sa isang paaralan ng pagsakay sa kabayo. Nagmula ang bilog na hugis nito sa naunang disenyo.",
                "connection": "Ang plano ng pasilidad para sa pagsakay sa kabayo ang humubog sa isang bulwagang pangmusika sa Bucharest.",
                "geographyLabel": "Bucharest, Romania"
            },
            "he": {
                "topic": "היסטוריה",
                "title": "מדוע האתנאום הרומני בבוקרשט עגול?",
                "explanation": "האתנאום נבנה על יסודות שהוכנו לבית ספר לרכיבה על סוסים. צורתו המעגלית מקורה באותו מיזם מוקדם.",
                "connection": "תוכניות למתחם רכיבה עיצבו כך אולם קונצרטים בבוקרשט.",
                "geographyLabel": "בוקרשט, רומניה"
            },
            "hi": {
                "topic": "इतिहास",
                "title": "बुखारेस्ट का रोमानियाई एथेनियम गोल क्यों है?",
                "explanation": "एथेनियम उस नींव पर बनाया गया था जो घुड़सवारी के एक स्कूल के लिए तैयार की गई थी। इसका गोल आकार उसी पुराने नक्शे से आया है।",
                "connection": "इस तरह घुड़सवारी की जगह की योजना ने बुखारेस्ट के एक संगीत सभागार को आकार दिया।",
                "geographyLabel": "बुखारेस्ट, रोमानिया"
            },
            "id": {
                "topic": "Sejarah",
                "title": "Mengapa Ateneum Rumania di Bukares berbentuk bundar?",
                "explanation": "Ateneum dibangun di atas fondasi yang semula disiapkan untuk sekolah berkuda. Bentuk bundarnya berasal dari rancangan terdahulu itu.",
                "connection": "Rencana tempat berkuda ikut membentuk sebuah gedung konser di Bukares.",
                "geographyLabel": "Bukares, Rumania"
            },
            "ja": {
                "topic": "歴史",
                "title": "ブカレストのルーマニア・アテネ音楽堂はなぜ円形なのか？",
                "explanation": "音楽堂は、乗馬学校のために整備された基礎の上に建てられました。円形の建物は当初の計画を受け継いだものです。",
                "connection": "乗馬施設の設計が、ブカレストのコンサートホールの形を決めました。",
                "geographyLabel": "ルーマニア・ブカレスト"
            },
            "ko": {
                "topic": "역사",
                "title": "부쿠레슈티의 루마니아 아테네움은 왜 둥글까?",
                "explanation": "아테네움은 승마 학교를 위해 마련한 기초 위에 세워졌다. 건물의 원형 구조는 그 초기 설계에서 비롯됐다.",
                "connection": "승마 시설의 설계가 부쿠레슈티의 한 음악당에 그 흔적을 남겼다.",
                "geographyLabel": "루마니아 부쿠레슈티"
            },
            "ms": {
                "topic": "Sejarah",
                "title": "Mengapakah Athenaeum Romania di Bucharest berbentuk bulat?",
                "explanation": "Athenaeum dibina di atas asas yang disediakan untuk sebuah sekolah menunggang kuda. Bentuk bulatnya berasal daripada rancangan terdahulu itu.",
                "connection": "Pelan sebuah tempat menunggang kuda turut membentuk dewan konsert di Bucharest.",
                "geographyLabel": "Bucharest, Romania"
            },
            "nl": {
                "topic": "Geschiedenis",
                "title": "Waarom is het Roemeens Atheneum in Boekarest rond?",
                "explanation": "Het Atheneum is gebouwd op fundamenten die voor een manege waren gelegd. De ronde vorm stamt uit dat eerdere ontwerp.",
                "connection": "De plannen voor een rijschool gaven zo vorm aan een concertzaal in Boekarest.",
                "geographyLabel": "Boekarest, Roemenië"
            },
            "pl": {
                "topic": "Historia",
                "title": "Dlaczego Ateneum Rumuńskie w Bukareszcie jest okrągłe?",
                "explanation": "Ateneum zbudowano na fundamentach przygotowanych pod szkołę jazdy konnej. Jego kolisty kształt pochodzi z tamtego projektu.",
                "connection": "Plany ujeżdżalni wpłynęły w ten sposób na kształt bukareszteńskiej sali koncertowej.",
                "geographyLabel": "Bukareszt, Rumunia"
            },
            "pt": {
                "topic": "História",
                "title": "Porque é redondo o Ateneu Romeno de Bucareste?",
                "explanation": "O Ateneu foi construído sobre os alicerces preparados para uma escola de equitação. A sua forma circular vem desse projeto anterior.",
                "connection": "O projeto de um picadeiro ajudou a dar forma a uma sala de concertos de Bucareste.",
                "geographyLabel": "Bucareste, Roménia"
            },
            "ru": {
                "topic": "История",
                "title": "Почему Румынский атенеум в Бухаресте круглый?",
                "explanation": "Атенеум построили на фундаменте, заложенном для школы верховой езды. Круглая форма здания унаследована от этого проекта.",
                "connection": "Планы конного манежа определили облик концертного зала в Бухаресте.",
                "geographyLabel": "Бухарест, Румыния"
            },
            "sw": {
                "topic": "Historia",
                "title": "Kwa nini jumba la Athenaeum ya Romania mjini Bucharest ni la mviringo?",
                "explanation": "Jumba hilo lilijengwa juu ya misingi iliyoandaliwa kwa ajili ya shule ya upandaji farasi. Umbo lake la mviringo lilitokana na mradi huo wa awali.",
                "connection": "Mpango wa eneo la kupandia farasi ulisaidia kuamua umbo la ukumbi wa muziki mjini Bucharest.",
                "geographyLabel": "Bucharest, Romania"
            },
            "ta": {
                "topic": "வரலாறு",
                "title": "புக்கரெஸ்டில் உள்ள ருமேனிய அதீனியம் ஏன் வட்ட வடிவில் உள்ளது?",
                "explanation": "குதிரையேற்றப் பள்ளிக்காக அமைக்கப்பட்ட அடித்தளத்தின் மீது அதீனியம் கட்டப்பட்டது. அதன் வட்ட வடிவம் அந்த முந்தைய திட்டத்திலிருந்து வந்தது.",
                "connection": "குதிரையேற்றக் கூடத்தின் வரைபடம் புக்கரெஸ்டில் ஓர் இசை அரங்கின் வடிவத்தைத் தீர்மானித்தது.",
                "geographyLabel": "புக்கரெஸ்ட், ருமேனியா"
            },
            "te": {
                "topic": "చరిత్ర",
                "title": "బుకారెస్ట్‌లోని రొమేనియన్ ఎథీనియం ఎందుకు గుండ్రంగా ఉంది?",
                "explanation": "గుర్రపు స్వారీ పాఠశాల కోసం సిద్ధం చేసిన పునాదులపై ఎథీనియం నిర్మించారు. దాని వృత్తాకారం ఆ పాత ప్రణాళిక నుంచి వచ్చింది.",
                "connection": "గుర్రపు స్వారీ కేంద్రం కోసం వేసిన ప్రణాళిక బుకారెస్ట్‌లోని ఒక సంగీత మందిరానికి రూపమిచ్చింది.",
                "geographyLabel": "బుకారెస్ట్, రొమేనియా"
            },
            "th": {
                "topic": "ประวัติศาสตร์",
                "title": "เหตุใดอาคารโรมาเนียนอะธีเนียมในบูคาเรสต์จึงเป็นทรงกลม",
                "explanation": "อาคารสร้างบนฐานรากที่เตรียมไว้สำหรับโรงเรียนสอนขี่ม้า รูปทรงกลมจึงสืบทอดจากโครงการเดิม",
                "connection": "แบบของสถานที่ฝึกขี่ม้ามีส่วนกำหนดรูปทรงของหอแสดงดนตรีแห่งหนึ่งในบูคาเรสต์",
                "geographyLabel": "บูคาเรสต์ โรมาเนีย"
            },
            "tr": {
                "topic": "Tarih",
                "title": "Bükreş’teki Rumen Ateneumu neden yuvarlak?",
                "explanation": "Ateneum, bir binicilik okulu için hazırlanmış temeller üzerine inşa edildi. Dairesel biçimi bu eski projeden geliyor.",
                "connection": "Bir binicilik tesisi için çizilen planlar Bükreş’teki bir konser salonuna biçim verdi.",
                "geographyLabel": "Bükreş, Romanya"
            },
            "uk": {
                "topic": "Історія",
                "title": "Чому Румунський атенеум у Бухаресті круглий?",
                "explanation": "Атенеум звели на фундаменті, закладеному для школи верхової їзди. Кругла форма будівлі походить від того проєкту.",
                "connection": "Плани кінного манежу визначили форму концертної зали в Бухаресті.",
                "geographyLabel": "Бухарест, Румунія"
            },
            "ur": {
                "topic": "تاریخ",
                "title": "بخارسٹ کا رومانی ایتھینیم گول کیوں ہے؟",
                "explanation": "ایتھینیم ان بنیادوں پر بنایا گیا جو گھڑسواری کے ایک اسکول کے لیے تیار کی گئی تھیں۔ اس کی گول شکل اسی پرانے منصوبے سے آئی۔",
                "connection": "یوں گھڑسواری کی جگہ کے نقشے نے بخارسٹ کے ایک کنسرٹ ہال کو شکل دی۔",
                "geographyLabel": "بخارسٹ، رومانیہ"
            },
            "vi": {
                "topic": "Lịch sử",
                "title": "Vì sao nhà hát Athenaeum Romania ở Bucharest có hình tròn?",
                "explanation": "Nhà hát được xây trên phần móng đã chuẩn bị cho một trường dạy cưỡi ngựa. Hình tròn của công trình bắt nguồn từ thiết kế trước đó.",
                "connection": "Bản vẽ cho một cơ sở cưỡi ngựa đã góp phần định hình một phòng hòa nhạc ở Bucharest.",
                "geographyLabel": "Bucharest, Romania"
            },
            "zh-Hans": {
                "topic": "历史",
                "title": "布加勒斯特的罗马尼亚雅典娜音乐厅为什么是圆的？",
                "explanation": "音乐厅建在原为一所马术学校铺设的地基上。它的圆形轮廓沿用了早先的设计。",
                "connection": "当年的马术场规划就这样影响了布加勒斯特一座音乐厅的造型。",
                "geographyLabel": "罗马尼亚布加勒斯特"
            },
            "zh-Hant": {
                "topic": "歷史",
                "title": "布加勒斯特的羅馬尼亞雅典娜音樂廳為什麼是圓的？",
                "explanation": "音樂廳建在原本為一所馬術學校鋪設的地基上。它的圓形輪廓沿用了早年的設計。",
                "connection": "當年的馬術場規劃，就這樣影響了布加勒斯特一座音樂廳的造型。",
                "geographyLabel": "羅馬尼亞布加勒斯特"
            }
        },
        "category": "01000000",
        "topic": {
            "en": "History",
            "ro": "Istorie",
            "it": "Storia"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [
                "683506"
            ],
            "label": {
                "en": "Bucharest · Romania",
                "ro": "Bucuresti · Romania",
                "it": "Bucarest · Romania"
            }
        },
        "source": {
            "publisher": "Filarmonica George Enescu",
            "url": "https://www.filarmonicaenescu.ro/ro/istoric-ateneul-roman"
        },
        "copy": {
            "en": {
                "title": "Why Bucharest's Athenaeum is round.",
                "explanation": "The Romanian Athenaeum was built over foundations prepared for a riding school. Its circular shape comes from that earlier project.",
                "connection": "Plans for horse riding helped shape a space for music in Bucharest."
            },
            "ro": {
                "title": "De ce este Ateneul din Bucuresti rotund.",
                "explanation": "Ateneul Roman a fost construit peste fundatiile pregatite pentru o scoala de echitatie. De aici provine forma sa circulara.",
                "connection": "Un proiect pentru echitatie a influentat arhitectura unei sali de concerte din Bucuresti."
            },
            "it": {
                "title": "Perché l'Ateneo di Bucarest è rotondo.",
                "explanation": "L'Ateneo Romeno fu costruito sulle fondamenta predisposte per una scuola di equitazione. La sua forma circolare deriva da quel progetto precedente.",
                "connection": "Un progetto per l'equitazione ha contribuito a dare forma a uno spazio per la musica a Bucarest."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:36:16.000Z",
        "reviewBy": "2027-05-21T22:36:16.000Z"
    },
    {
        "id": "computer-industry-1992-nov-23",
        "readingEditions": {
            "fr": {
                "topic": "Histoire de l’informatique",
                "title": "Le 23 novembre 1992, la presse décrivait une industrie informatique en crise.",
                "explanation": "Business Week faisait état de fortes pressions sur les constructeurs, de pertes attendues chez IBM et de suppressions d’emplois dans le secteur. Le Computer History Museum revient sur cet épisode dans sa chronologie du 23 novembre.",
                "connection": "Pour relire une prévision ancienne, comparez-la à ce qui s’est passé ensuite."
            },
            "ar": {
                "topic": "تاريخ الحوسبة",
                "title": "في 23 نوفمبر 1992 وصفت الصحافة صناعة الحواسيب بأنها تمر بأزمة.",
                "explanation": "ذكرت مجلة بيزنس ويك أن المصنّعين يواجهون ضغوطًا شديدة، وأشارت إلى خسائر متوقعة لدى IBM وتسريح موظفين في القطاع. ويوثّق متحف تاريخ الحاسوب ذلك في سجله ليوم 23 نوفمبر.",
                "connection": "عند قراءة تنبؤ قديم، قارنه بما حدث لاحقًا."
            },
            "bn": {
                "topic": "কম্পিউটারের ইতিহাস",
                "title": "১৯৯২ সালের ২৩ নভেম্বর সংবাদমাধ্যম কম্পিউটার শিল্পকে সংকটাপন্ন বলেছিল।",
                "explanation": "বিজনেস উইক নির্মাতাদের ওপর তীব্র চাপ, আইবিএমের সম্ভাব্য লোকসান আর পুরো খাতে কর্মী ছাঁটাইয়ের কথা জানায়। কম্পিউটার হিস্ট্রি মিউজিয়ামের ২৩ নভেম্বরের ঘটনাপঞ্জিতে বিষয়টি আছে।",
                "connection": "পুরোনো কোনো পূর্বাভাসের সঙ্গে পরে কী ঘটেছিল তা মিলিয়ে দেখুন।"
            },
            "de": {
                "topic": "Computergeschichte",
                "title": "Am 23. November 1992 galt die Computerbranche als krisengeschüttelt.",
                "explanation": "Business Week berichtete über den starken Druck auf Computerhersteller, erwartete Verluste bei IBM und Entlassungen in der Branche. Das Computer History Museum dokumentiert den Vorgang in seiner Chronik zum 23. November.",
                "connection": "Vergleichen Sie frühere Prognosen mit dem tatsächlichen weiteren Verlauf."
            },
            "es": {
                "topic": "Historia de la informática",
                "title": "El 23 de noviembre de 1992, la prensa describía una industria informática en crisis.",
                "explanation": "Business Week relató las presiones que afrontaban los fabricantes, las pérdidas previstas en IBM y los despidos en el sector. El Computer History Museum recoge el episodio en su cronología del 23 de noviembre.",
                "connection": "Al leer un pronóstico antiguo, compáralo con lo que ocurrió después."
            },
            "fa": {
                "topic": "تاریخ رایانه",
                "title": "در ۲۳ نوامبر ۱۹۹۲ مطبوعات از بحران در صنعت رایانه می‌نوشتند.",
                "explanation": "بیزنس‌ویک از فشار شدید بر سازندگان، زیان پیش‌بینی‌شده آی‌بی‌ام و تعدیل نیرو در صنعت نوشت. موزه تاریخ رایانه این رویداد را در گاه‌شمار ۲۳ نوامبر ثبت کرده است.",
                "connection": "پیش‌بینی گذشته را با آنچه بعداً رخ داد مقایسه کنید."
            },
            "fil": {
                "topic": "Kasaysayan ng kompyuter",
                "title": "Noong 23 Nobyembre 1992, iniulat na nasa krisis ang industriya ng kompyuter.",
                "explanation": "Iniulat ng Business Week ang matinding presyon sa mga tagagawa, inaasahang pagkalugi ng IBM at mga tanggalan sa industriya. Nakatala ito sa kronolohiya ng Computer History Museum para sa 23 Nobyembre.",
                "connection": "Ihambing ang dating pagtataya sa aktuwal na nangyari pagkatapos."
            },
            "he": {
                "topic": "היסטוריה של המחשוב",
                "title": "ב־23 בנובמבר 1992 תוארה תעשיית המחשבים כענף במשבר.",
                "explanation": "ביזנס ויק דיווח על לחץ כבד על היצרנים, על הפסדים צפויים ב־IBM ועל פיטורים בענף. המוזיאון לתולדות המחשב מתעד זאת בכרונולוגיה שלו ל־23 בנובמבר.",
                "connection": "כשקוראים תחזית מהעבר, כדאי להשוות אותה למה שקרה אחר כך."
            },
            "hi": {
                "topic": "कंप्यूटर का इतिहास",
                "title": "23 नवंबर 1992 को प्रेस ने कंप्यूटर उद्योग को संकट में बताया था।",
                "explanation": "बिज़नेस वीक ने निर्माताओं पर भारी दबाव, आईबीएम में संभावित घाटे और उद्योग भर में छँटनी का ज़िक्र किया। कंप्यूटर हिस्ट्री म्यूज़ियम की 23 नवंबर की समयरेखा में यह प्रसंग दर्ज है।",
                "connection": "किसी पुरानी भविष्यवाणी की तुलना बाद में हुई घटनाओं से करें।"
            },
            "id": {
                "topic": "Sejarah komputer",
                "title": "Pada 23 November 1992, pers menggambarkan industri komputer sedang dilanda krisis.",
                "explanation": "Business Week melaporkan tekanan berat pada produsen, perkiraan kerugian IBM, serta PHK di industri itu. Computer History Museum mencatat peristiwa ini dalam kronologi 23 November.",
                "connection": "Bandingkan ramalan masa lalu dengan kejadian sesudahnya."
            },
            "ja": {
                "topic": "コンピューターの歴史",
                "title": "1992年11月23日、コンピューター業界の危機が報じられました。",
                "explanation": "ビジネスウィーク誌は、メーカーが厳しい状況に置かれ、IBMでは赤字が見込まれ、業界で人員削減が進んでいると報じました。コンピューター歴史博物館は11月23日の年表にこの出来事を記録しています。",
                "connection": "過去の予測は、その後の実際の展開と照らし合わせてみましょう。"
            },
            "ko": {
                "topic": "컴퓨터의 역사",
                "title": "1992년 11월 23일, 언론은 컴퓨터 산업이 위기에 처했다고 보도했다.",
                "explanation": "비즈니스위크는 제조사들이 받는 압박과 IBM의 적자 전망, 업계의 감원을 전했다. 컴퓨터 역사 박물관은 11월 23일 연표에 이 일화를 기록했다.",
                "connection": "과거의 전망은 이후 실제로 벌어진 일과 비교해 보자."
            },
            "ms": {
                "topic": "Sejarah komputer",
                "title": "Pada 23 November 1992, media melaporkan industri komputer sedang dilanda krisis.",
                "explanation": "Business Week melaporkan tekanan hebat terhadap pengeluar, kerugian yang dijangka di IBM dan pemberhentian pekerja dalam industri. Computer History Museum mencatat episod ini dalam kronologi 23 November.",
                "connection": "Bandingkan ramalan lama dengan apa yang benar-benar berlaku kemudian."
            },
            "nl": {
                "topic": "Computergeschiedenis",
                "title": "Op 23 november 1992 beschreef de pers een computerindustrie in crisis.",
                "explanation": "Business Week berichtte over zware druk op computerfabrikanten, verwachte verliezen bij IBM en ontslagen in de sector. Het Computer History Museum beschrijft dit in zijn tijdlijn voor 23 november.",
                "connection": "Vergelijk een oude voorspelling met wat er daarna werkelijk gebeurde."
            },
            "pl": {
                "topic": "Historia informatyki",
                "title": "23 listopada 1992 roku prasa pisała o kryzysie branży komputerowej.",
                "explanation": "Business Week opisywał silną presję na producentów, prognozowane straty IBM i zwolnienia w branży. Computer History Museum odnotowuje to w swojej kronice pod datą 23 listopada.",
                "connection": "Dawną prognozę warto porównać z późniejszym przebiegiem wydarzeń."
            },
            "pt": {
                "topic": "História da informática",
                "title": "Em 23 de novembro de 1992, a imprensa descrevia uma indústria informática em crise.",
                "explanation": "A Business Week relatou a forte pressão sobre os fabricantes, as perdas previstas na IBM e os despedimentos no setor. O Computer History Museum regista o episódio na cronologia de 23 de novembro.",
                "connection": "Compare uma previsão antiga com o que aconteceu depois."
            },
            "ru": {
                "topic": "История вычислительной техники",
                "title": "23 ноября 1992 года пресса писала о кризисе компьютерной отрасли.",
                "explanation": "Business Week сообщал о серьёзных трудностях производителей, ожидаемых убытках IBM и увольнениях в отрасли. Музей компьютерной истории описывает этот эпизод в своей хронике за 23 ноября.",
                "connection": "Сравните прогноз, сделанный в прошлом, с тем, что произошло впоследствии."
            },
            "sw": {
                "topic": "Historia ya kompyuta",
                "title": "Tarehe 23 Novemba 1992, vyombo vya habari vilieleza kuwa sekta ya kompyuta ilikuwa matatani.",
                "explanation": "Business Week iliripoti shinikizo kubwa kwa watengenezaji, hasara iliyotarajiwa kwa IBM na upunguzaji wa wafanyakazi katika sekta hiyo. Makumbusho ya Historia ya Kompyuta yameandika kisa hicho katika kumbukumbu za tarehe 23 Novemba.",
                "connection": "Linganisha utabiri wa zamani na matokeo yaliyofuata."
            },
            "ta": {
                "topic": "கணினி வரலாறு",
                "title": "1992 நவம்பர் 23 அன்று கணினித் துறை நெருக்கடியில் இருப்பதாகச் செய்தி வெளியானது.",
                "explanation": "உற்பத்தியாளர்களுக்குக் கடும் அழுத்தம், ஐபிஎம் நிறுவனத்துக்கு எதிர்பார்க்கப்பட்ட இழப்பு, துறையில் ஆட்குறைப்பு ஆகியவை குறித்து பிசினஸ் வீக் எழுதியது. கணினி வரலாற்று அருங்காட்சியகத்தின் நவம்பர் 23 நிகழ்வுப் பதிவில் இந்தச் செய்தி இடம்பெற்றுள்ளது.",
                "connection": "பழைய கணிப்பை அதற்குப் பின் உண்மையில் நடந்தவற்றுடன் ஒப்பிடுங்கள்."
            },
            "te": {
                "topic": "కంప్యూటర్ల చరిత్ర",
                "title": "1992 నవంబర్ 23న కంప్యూటర్ పరిశ్రమ సంక్షోభంలో ఉందని పత్రికలు పేర్కొన్నాయి.",
                "explanation": "తయారీదారులపై తీవ్ర ఒత్తిడి, ఐబీఎంకు రావచ్చని అంచనా వేసిన నష్టాలు, పరిశ్రమలో ఉద్యోగాల కోత గురించి బిజినెస్ వీక్ రాసింది. కంప్యూటర్ హిస్టరీ మ్యూజియం నవంబర్ 23 నాటి కాలక్రమంలో ఈ ఘట్టాన్ని నమోదు చేసింది.",
                "connection": "పాత అంచనాను ఆ తర్వాత వాస్తవంగా జరిగిన పరిణామాలతో పోల్చండి."
            },
            "th": {
                "topic": "ประวัติศาสตร์คอมพิวเตอร์",
                "title": "วันที่ 23 พฤศจิกายน 1992 สื่อรายงานว่าอุตสาหกรรมคอมพิวเตอร์กำลังเผชิญวิกฤต",
                "explanation": "นิตยสาร Business Week รายงานแรงกดดันหนักต่อผู้ผลิต การคาดว่า IBM จะขาดทุน และการปลดพนักงานในอุตสาหกรรม พิพิธภัณฑ์ประวัติศาสตร์คอมพิวเตอร์บันทึกเรื่องนี้ไว้ในลำดับเหตุการณ์ของวันที่ 23 พฤศจิกายน",
                "connection": "เมื่ออ่านคำพยากรณ์ในอดีต ลองเทียบกับสิ่งที่เกิดขึ้นจริงในเวลาต่อมา"
            },
            "tr": {
                "topic": "Bilişim tarihi",
                "title": "23 Kasım 1992’de basın bilgisayar sektörünü krizde görüyordu.",
                "explanation": "Business Week, üreticiler üzerindeki ağır baskıyı, IBM’in beklenen zararlarını ve sektördeki işten çıkarmaları aktardı. Computer History Museum bu gelişmeye 23 Kasım kronolojisinde yer veriyor.",
                "connection": "Geçmişteki bir tahmini değerlendirirken sonraki gelişmelerle karşılaştırın."
            },
            "uk": {
                "topic": "Історія обчислювальної техніки",
                "title": "23 листопада 1992 року преса писала про кризу комп’ютерної галузі.",
                "explanation": "Business Week описував серйозні труднощі виробників, очікувані збитки IBM та звільнення у галузі. Музей комп’ютерної історії згадує цей епізод у хроніці за 23 листопада.",
                "connection": "Порівнюйте давній прогноз із тим, що сталося згодом."
            },
            "ur": {
                "topic": "کمپیوٹر کی تاریخ",
                "title": "۲۳ نومبر ۱۹۹۲ کو پریس نے کمپیوٹر کی صنعت کو بحران کا شکار قرار دیا۔",
                "explanation": "بزنس ویک نے سازندوں پر شدید دباؤ، آئی بی ایم کے متوقع نقصانات اور صنعت میں ملازمتوں میں کٹوتی کی خبر دی۔ کمپیوٹر ہسٹری میوزیم نے اپنی ۲۳ نومبر کی تاریخی فہرست میں یہ واقعہ درج کیا ہے۔",
                "connection": "کسی پرانی پیش گوئی کا موازنہ بعد کے حقیقی نتائج سے کریں۔"
            },
            "vi": {
                "topic": "Lịch sử máy tính",
                "title": "Ngày 23 tháng 11 năm 1992, báo chí mô tả ngành máy tính đang khủng hoảng.",
                "explanation": "Business Week đưa tin về sức ép lớn lên các nhà sản xuất, khoản lỗ dự kiến tại IBM và việc cắt giảm nhân sự trong ngành. Bảo tàng Lịch sử Máy tính ghi lại câu chuyện trong niên biểu ngày 23 tháng 11.",
                "connection": "Hãy đối chiếu một dự báo cũ với những gì thực sự xảy ra sau đó."
            },
            "zh-Hans": {
                "topic": "计算机史",
                "title": "1992年11月23日，媒体称计算机行业正陷入危机。",
                "explanation": "《商业周刊》报道了制造商面临的巨大压力，包括IBM预计会出现亏损，以及行业内的裁员。计算机历史博物馆在11月23日的历史记录中收录了这一事件。",
                "connection": "阅读当年的预测时，可以对照后来实际发生的事。"
            },
            "zh-Hant": {
                "topic": "電腦史",
                "title": "1992年11月23日，媒體形容電腦產業正面臨危機。",
                "explanation": "《商業週刊》報導了製造商面對的沉重壓力，包括預期IBM將出現虧損，以及業界裁員。電腦歷史博物館在11月23日的歷史紀錄中收錄了這段往事。",
                "connection": "閱讀當年的預測時，可以對照後來實際發生的事。"
            }
        },
        "category": "13000000",
        "format": "on-this-day",
        "calendarDay": "11-23",
        "topic": {
            "en": "Technology history",
            "ro": "Istoria tehnologiei",
            "it": "Storia della tecnologia"
        },
        "source": {
            "publisher": "Computer History Museum",
            "url": "https://www.computerhistory.org/tdih/november/23/"
        },
        "copy": {
            "en": {
                "title": "23 November 1992: the computer industry was considered in crisis.",
                "explanation": "Business Week described severe pressure on computer makers, including expected losses at IBM and layoffs across the sector. The Computer History Museum documents the episode in its November 23 timeline.",
                "connection": "A historic forecast is not a verified future. Compare predictions with later outcomes."
            },
            "ro": {
                "title": "23 noiembrie 1992: industria calculatoarelor era considerata in criza.",
                "explanation": "Business Week descria dificultatile industriei, pierderile estimate la IBM si concedierile din sector. Computer History Museum documenteaza episodul in cronologia zilei de 23 noiembrie.",
                "connection": "O prognoza istorica nu este un viitor cert. Merita comparata cu evolutia ulterioara."
            },
            "it": {
                "title": "23 novembre 1992: il settore dei computer era ritenuto in crisi.",
                "explanation": "Business Week descriveva le difficolta dei produttori, perdite previste per IBM e licenziamenti nel settore. Il Computer History Museum documenta questo episodio nella cronologia del 23 novembre.",
                "connection": "Una previsione storica non equivale a un futuro accertato."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T09:00:00.000Z",
        "reviewBy": "2027-05-20T09:00:00.000Z"
    },
    {
        "id": "apple-cinnamon-oats",
        "readingEditions": {
            "fr": {
                "topic": "Cuisine du quotidien",
                "title": "Porridge chaud à la pomme et à la cannelle",
                "explanation": "Faites cuire des flocons d’avoine et des morceaux de pomme dans de l’eau ou du lait. Ajoutez de la cannelle et ajustez le sucre à votre goût. La cuisson dépend du type de flocons. La recette de Food Hero précise les quantités et les étapes testées.",
                "connection": "Pour conserver ce qui reste du petit-déjeuner, placez-le au réfrigérateur dans les deux heures."
            },
            "ar": {
                "topic": "الطهي اليومي",
                "title": "شوفان دافئ بالتفاح والقرفة",
                "explanation": "اطبخ الشوفان مع قطع التفاح في الماء أو الحليب. أضف القرفة واضبط الحلاوة حسب الذوق. تختلف مدة الطهي باختلاف نوع الشوفان. تذكر وصفة Food Hero الأصلية المقادير والخطوات المجرّبة.",
                "connection": "فكرة بسيطة للفطور. ضع البقايا في الثلاجة خلال ساعتين."
            },
            "bn": {
                "topic": "রোজকার রান্না",
                "title": "আপেল আর দারুচিনির গরম ওটস",
                "explanation": "ওটস ও টুকরো করা আপেল পানি বা দুধে রান্না করুন। শেষে দারুচিনি দিন, মিষ্টি রাখুন নিজের পছন্দমতো। রান্নার সময় ওটসের ধরনের ওপর নির্ভর করে। পরীক্ষিত পরিমাণ ও ধাপের জন্য Food Hero-র মূল রেসিপি দেখুন।",
                "connection": "সকালের সহজ খাবার। বেঁচে গেলে দুই ঘণ্টার মধ্যে ফ্রিজে রাখুন।"
            },
            "de": {
                "topic": "Alltagsküche",
                "title": "Warmer Haferbrei mit Apfel und Zimt",
                "explanation": "Haferflocken mit Apfelstücken in Wasser oder Milch kochen. Mit Zimt abschmecken und nach Belieben süßen. Die Kochzeit hängt von den Flocken ab. Erprobte Mengen und Schritte stehen im Originalrezept von Food Hero.",
                "connection": "Ein einfaches Frühstück. Reste innerhalb von zwei Stunden in den Kühlschrank stellen."
            },
            "es": {
                "topic": "Cocina diaria",
                "title": "Avena caliente con manzana y canela",
                "explanation": "Cuece la avena con manzana troceada en agua o leche. Añade canela y ajusta el dulzor a tu gusto. El tiempo depende del tipo de avena. La receta original de Food Hero indica las cantidades y los pasos probados.",
                "connection": "Una idea sencilla para desayunar. Refrigera las sobras antes de que pasen dos horas."
            },
            "fa": {
                "topic": "آشپزی روزمره",
                "title": "حریره گرم جو دوسر با سیب و دارچین",
                "explanation": "جو دوسر را با سیب خردشده و آب یا شیر بپزید. دارچین اضافه کنید و شیرینی را به دلخواه تنظیم کنید. زمان پخت به نوع جو بستگی دارد. مقدارها و مراحل آزموده را در دستور اصلی Food Hero ببینید.",
                "connection": "ایده‌ای ساده برای صبحانه. باقی‌مانده را ظرف دو ساعت در یخچال بگذارید."
            },
            "fil": {
                "topic": "Pang-araw-araw na pagluluto",
                "title": "Mainit na oatmeal na may mansanas at kanela",
                "explanation": "Lutuin ang oats at hiniwang mansanas sa tubig o gatas. Idagdag ang kanela at timplahan ang tamis. Depende sa uri ng oats ang tagal ng pagluluto. Nasa orihinal na resipe ng Food Hero ang sinubok na mga sukat at hakbang.",
                "connection": "Simpleng ideya para sa almusal. Ilagay ang tira sa refrigerator sa loob ng dalawang oras."
            },
            "he": {
                "topic": "בישול ביתי",
                "title": "דייסת שיבולת שועל חמה עם תפוח וקינמון",
                "explanation": "מבשלים שיבולת שועל עם קוביות תפוח במים או בחלב. מוסיפים קינמון וממתיקים לפי הטעם. זמן הבישול תלוי בסוג שיבולת השועל. במתכון המקורי של Food Hero מופיעים כמויות ושלבי הכנה שנבדקו.",
                "connection": "רעיון פשוט לארוחת בוקר. יש להכניס את השאריות למקרר בתוך שעתיים."
            },
            "hi": {
                "topic": "रोज़मर्रा की रसोई",
                "title": "सेब और दालचीनी का गरम ओट्स दलिया",
                "explanation": "ओट्स और कटे हुए सेब को पानी या दूध में पकाएँ। आखिर में दालचीनी डालें और मिठास अपने स्वाद के अनुसार रखें। पकने का समय ओट्स के प्रकार पर निर्भर है। जाँची हुई मात्राएँ और विधि Food Hero की मूल रेसिपी में देखें।",
                "connection": "नाश्ते का आसान विकल्प। बचा हुआ दलिया दो घंटे के भीतर फ्रिज में रख दें।"
            },
            "id": {
                "topic": "Masakan sehari-hari",
                "title": "Bubur oat hangat dengan apel dan kayu manis",
                "explanation": "Masak oat dan potongan apel dengan air atau susu. Tambahkan kayu manis dan sesuaikan manisnya. Lama memasak bergantung pada jenis oat. Lihat resep asli Food Hero untuk takaran dan langkah yang telah diuji.",
                "connection": "Ide sarapan sederhana. Masukkan sisanya ke lemari es dalam dua jam."
            },
            "ja": {
                "topic": "毎日の料理",
                "title": "リンゴとシナモンの温かいオートミール",
                "explanation": "オーツ麦と刻んだリンゴを水か牛乳で煮ます。仕上げにシナモンを加え、甘さを調整します。調理時間はオーツ麦の種類で異なります。分量と手順は、試作済みのFood Heroの元レシピで確認できます。",
                "connection": "手軽な朝食です。残りは2時間以内に冷蔵庫へ。"
            },
            "ko": {
                "topic": "일상 요리",
                "title": "사과와 계피를 넣은 따뜻한 오트밀",
                "explanation": "귀리와 잘게 썬 사과를 물이나 우유에 넣고 끓인다. 마지막에 계피를 넣고 단맛을 조절한다. 익는 시간은 귀리 종류에 따라 다르다. 검증된 분량과 조리법은 Food Hero의 원래 레시피에서 확인할 수 있다.",
                "connection": "간단한 아침 식사다. 남은 음식은 두 시간 이내에 냉장 보관한다."
            },
            "ms": {
                "topic": "Masakan harian",
                "title": "Bubur oat panas dengan epal dan kayu manis",
                "explanation": "Masak oat dan epal yang dipotong dengan air atau susu. Tambah kayu manis dan sesuaikan kemanisan. Masa memasak bergantung pada jenis oat. Rujuk resipi asal Food Hero untuk sukatan dan langkah yang telah diuji.",
                "connection": "Idea sarapan ringkas. Simpan baki makanan di dalam peti sejuk dalam tempoh dua jam."
            },
            "nl": {
                "topic": "Dagelijks koken",
                "title": "Warme havermout met appel en kaneel",
                "explanation": "Kook havermout met stukjes appel in water of melk. Voeg kaneel toe en maak de pap zo zoet als je wilt. De kooktijd hangt af van de soort havermout. Het originele recept van Food Hero geeft geteste hoeveelheden en stappen.",
                "connection": "Een eenvoudig ontbijt. Zet restjes binnen twee uur in de koelkast."
            },
            "pl": {
                "topic": "Kuchnia na co dzień",
                "title": "Ciepła owsianka z jabłkiem i cynamonem",
                "explanation": "Ugotuj płatki owsiane z pokrojonym jabłkiem w wodzie lub mleku. Dodaj cynamon i dosłodź do smaku. Czas gotowania zależy od płatków. Sprawdzone proporcje i instrukcje znajdziesz w oryginalnym przepisie Food Hero.",
                "connection": "Prosty pomysł na śniadanie. Resztę włóż do lodówki w ciągu dwóch godzin."
            },
            "pt": {
                "topic": "Cozinha do dia a dia",
                "title": "Papas de aveia quentes com maçã e canela",
                "explanation": "Coza a aveia com maçã picada em água ou leite. Junte canela e ajuste o doce a gosto. O tempo varia com o tipo de aveia. A receita original do Food Hero indica as quantidades e os passos testados.",
                "connection": "Uma ideia simples para o pequeno-almoço. Refrigere as sobras no prazo de duas horas."
            },
            "ru": {
                "topic": "Повседневная кухня",
                "title": "Горячая овсяная каша с яблоком и корицей",
                "explanation": "Сварите овсянку с кусочками яблока на воде или молоке. Добавьте корицу и подсластите по вкусу. Время зависит от вида овсянки. Проверенные пропорции и шаги есть в оригинальном рецепте Food Hero.",
                "connection": "Простой вариант завтрака. Уберите остатки в холодильник в течение двух часов."
            },
            "sw": {
                "topic": "Mapishi ya kila siku",
                "title": "Uji wa shayiri moto wenye tufaha na mdalasini",
                "explanation": "Pika shayiri ya oti na vipande vya tufaha kwa maji au maziwa. Ongeza mdalasini na urekebishe utamu. Muda hutegemea aina ya oti. Angalia mapishi asili ya Food Hero kwa vipimo na hatua zilizojaribiwa.",
                "connection": "Wazo rahisi la kifungua kinywa. Weka mabaki kwenye jokofu ndani ya saa mbili."
            },
            "ta": {
                "topic": "அன்றாட சமையல்",
                "title": "ஆப்பிள், இலவங்கப்பட்டை சேர்த்த சூடான ஓட்ஸ் கஞ்சி",
                "explanation": "நறுக்கிய ஆப்பிளையும் ஓட்ஸையும் தண்ணீர் அல்லது பாலில் வேகவிடுங்கள். இறுதியில் இலவங்கப்பட்டை சேர்த்து இனிப்பை விருப்பத்துக்கு ஏற்ப சரிசெய்யுங்கள். வேகும் நேரம் ஓட்ஸ் வகையைப் பொறுத்தது. சோதிக்கப்பட்ட அளவுகளும் படிகளும் Food Hero அசல் செய்முறையில் உள்ளன.",
                "connection": "எளிய காலை உணவு. மீதியை இரண்டு மணி நேரத்துக்குள் குளிர்சாதனப் பெட்டியில் வையுங்கள்."
            },
            "te": {
                "topic": "రోజువారీ వంట",
                "title": "ఆపిల్, దాల్చినచెక్కతో వేడి ఓట్స్ జావ",
                "explanation": "ఓట్స్, తరిగిన ఆపిల్‌ను నీటిలో లేదా పాలలో ఉడికించండి. చివరగా దాల్చినచెక్క వేసి తీపిని రుచికి అనుగుణంగా సరిచేయండి. ఉడికే సమయం ఓట్స్ రకంపై ఆధారపడుతుంది. పరీక్షించిన కొలతలు, విధానం కోసం Food Hero అసలు వంటకం చూడండి.",
                "connection": "సులభమైన అల్పాహారం. మిగిలినదాన్ని రెండు గంటల్లో ఫ్రిజ్‌లో పెట్టండి."
            },
            "th": {
                "topic": "อาหารประจำวัน",
                "title": "โจ๊กข้าวโอ๊ตอุ่น ๆ ใส่แอปเปิลและอบเชย",
                "explanation": "ต้มข้าวโอ๊ตกับแอปเปิลหั่นชิ้นในน้ำหรือนม เติมอบเชยแล้วปรับความหวานตามชอบ เวลาต้มขึ้นอยู่กับชนิดข้าวโอ๊ต ดูปริมาณและขั้นตอนที่ทดลองแล้วในสูตรต้นฉบับของ Food Hero",
                "connection": "เป็นอาหารเช้าง่าย ๆ ควรนำส่วนที่เหลือเข้าตู้เย็นภายในสองชั่วโมง"
            },
            "tr": {
                "topic": "Günlük mutfak",
                "title": "Elmalı ve tarçınlı sıcak yulaf lapası",
                "explanation": "Yulafı doğranmış elmayla suda veya sütte pişirin. Tarçın ekleyip tatlılığını damak zevkinize göre ayarlayın. Süre yulafın türüne bağlıdır. Denenmiş ölçü ve adımlar için Food Hero’nun asıl tarifine bakın.",
                "connection": "Kolay bir kahvaltı fikri. Kalanını iki saat içinde buzdolabına kaldırın."
            },
            "uk": {
                "topic": "Щоденна кухня",
                "title": "Тепла вівсянка з яблуком і корицею",
                "explanation": "Зваріть вівсянку зі шматочками яблука на воді чи молоці. Додайте корицю та підсолодіть до смаку. Час залежить від виду вівсянки. Перевірені пропорції й кроки є в оригінальному рецепті Food Hero.",
                "connection": "Проста ідея для сніданку. Поставте залишки в холодильник протягом двох годин."
            },
            "ur": {
                "topic": "روزمرہ کھانے",
                "title": "سیب اور دارچینی کے ساتھ گرم جئی کا دلیہ",
                "explanation": "جئی اور کٹے ہوئے سیب کو پانی یا دودھ میں پکائیں۔ آخر میں دارچینی ڈالیں اور مٹھاس حسب ذائقہ رکھیں۔ پکنے کا وقت جئی کی قسم پر منحصر ہے۔ آزمودہ مقداریں اور طریقہ Food Hero کی اصل ترکیب میں دیکھیں۔",
                "connection": "ناشتے کا آسان خیال۔ بچا ہوا دلیہ دو گھنٹے کے اندر فریج میں رکھ دیں۔"
            },
            "vi": {
                "topic": "Nấu ăn hằng ngày",
                "title": "Cháo yến mạch nóng với táo và quế",
                "explanation": "Nấu yến mạch và táo cắt nhỏ với nước hoặc sữa. Thêm quế rồi chỉnh độ ngọt theo ý thích. Thời gian nấu tùy loại yến mạch. Xem công thức gốc của Food Hero để biết định lượng và các bước đã được thử nghiệm.",
                "connection": "Một món sáng đơn giản. Cho phần còn lại vào tủ lạnh trong vòng hai giờ."
            },
            "zh-Hans": {
                "topic": "家常料理",
                "title": "热苹果肉桂燕麦粥",
                "explanation": "将燕麦与苹果块放入水或牛奶中煮熟，再加肉桂，按喜好调整甜度。烹煮时间依燕麦种类而异。经测试的用量和步骤可查阅 Food Hero 的原食谱。",
                "connection": "一道简单的早餐。剩余的粥请在两小时内放入冰箱冷藏。"
            },
            "zh-Hant": {
                "topic": "家常料理",
                "title": "暖呼呼的蘋果肉桂燕麥粥",
                "explanation": "把燕麥和蘋果丁放入水或牛奶中煮熟，再加肉桂，依喜好調整甜度。烹煮時間依燕麥種類而異。經測試的用量和步驟可查閱 Food Hero 的原食譜。",
                "connection": "一道簡單的早餐。剩下的粥請在兩小時內放入冰箱冷藏。"
            }
        },
        "category": "10000000",
        "format": "recipe",
        "topic": {
            "en": "Everyday cooking",
            "ro": "Gastronomie practica",
            "it": "Cucina quotidiana"
        },
        "source": {
            "publisher": "Food Hero / Oregon State University",
            "url": "https://foodhero.org/recipes/apple-spice-oatmeal"
        },
        "copy": {
            "en": {
                "title": "Warm apple and cinnamon oats.",
                "explanation": "Cook oats with chopped apple and water or milk; finish with cinnamon and adjust the sweetness. Cooking time depends on the type of oats. See the original Food Hero recipe for tested quantities and instructions.",
                "connection": "A simple breakfast idea. Refrigerate leftovers within two hours."
            },
            "ro": {
                "title": "Ovaz cald cu mar si scortisoara.",
                "explanation": "Fierbe ovazul cu mar taiat si apa sau lapte, apoi adauga scortisoara. Timpul depinde de tipul de ovaz. Reteta originala Food Hero include cantitatile si instructiunile verificate.",
                "connection": "O idee practica pentru micul dejun. Pune resturile la frigider in cel mult doua ore."
            },
            "it": {
                "title": "Porridge caldo con mela e cannella.",
                "explanation": "Cuoci avena, mela a pezzi e acqua o latte; completa con cannella. I tempi dipendono dal tipo di avena. La ricetta originale Food Hero contiene dosi e istruzioni.",
                "connection": "Una colazione semplice. Conserva gli avanzi in frigorifero entro due ore."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T09:00:00.000Z",
        "reviewBy": "2027-05-20T09:00:00.000Z"
    },
    {
        "id": "care-breast-cancer-global",
        "readingEditions": {
            "fr": {
                "topic": "Information sur le cancer du sein",
                "title": "Cancer du sein : où trouver des informations fiables ?",
                "explanation": "L’Organisation mondiale de la Santé explique l’importance d’un diagnostic en temps utile et de l’accès au traitement et aux soins. Sa page officielle présente la maladie et les services de santé concernés.",
                "connection": "Pour savoir quel dépistage ou quels soins correspondent à votre situation, adressez-vous à un service de santé qualifié près de chez vous."
            },
            "ar": {
                "topic": "التوعية بسرطان الثدي",
                "title": "أين تجد معلومات موثوقة عن سرطان الثدي؟",
                "explanation": "تشرح منظمة الصحة العالمية أهمية التشخيص في الوقت المناسب وإتاحة العلاج والرعاية. وتعرض صفحتها الرسمية معلومات عن المرض والخدمات الصحية المتاحة.",
                "connection": "هذه المعلومات ليست توصية شخصية بإجراء فحص تحرٍّ. استشر جهة صحية مؤهلة في منطقتك لمعرفة شروط الفحص وخيارات الرعاية."
            },
            "bn": {
                "topic": "স্তন ক্যানসার সম্পর্কে সচেতনতা",
                "title": "স্তন ক্যানসার সম্পর্কে নির্ভরযোগ্য তথ্য কোথায় পাবেন?",
                "explanation": "বিশ্ব স্বাস্থ্য সংস্থা সময়মতো রোগনির্ণয় এবং চিকিৎসা ও পরিচর্যা পাওয়ার গুরুত্ব ব্যাখ্যা করে। সংস্থার সরকারি পাতায় রোগটি ও উপলব্ধ স্বাস্থ্যসেবা সম্পর্কে জানুন।",
                "connection": "এটি ব্যক্তিগতভাবে স্ক্রিনিং করানোর সুপারিশ নয়। যোগ্যতার শর্ত ও পরিচর্যা সম্পর্কে স্থানীয় যোগ্য স্বাস্থ্যকর্মীর পরামর্শ নিন।"
            },
            "de": {
                "topic": "Aufklärung über Brustkrebs",
                "title": "Brustkrebs: Wo gibt es verlässliche Informationen?",
                "explanation": "Die WHO erklärt, warum eine rechtzeitige Diagnose und der Zugang zu Behandlung und Betreuung wichtig sind. Ihre offizielle Seite informiert über die Erkrankung und verfügbare Gesundheitsangebote.",
                "connection": "Diese Informationen enthalten keine persönliche Empfehlung zur Früherkennung. Qualifizierte Fachstellen vor Ort beraten zu den Voraussetzungen und zur Versorgung."
            },
            "es": {
                "topic": "Información sobre el cáncer de mama",
                "title": "Cáncer de mama: dónde encontrar información fiable",
                "explanation": "La OMS explica la importancia del diagnóstico oportuno y del acceso al tratamiento y a los cuidados. Su página oficial ofrece información sobre la enfermedad y los servicios de salud disponibles.",
                "connection": "Esta información no es una recomendación personal de cribado. Consulta a profesionales locales para conocer los criterios de acceso y la atención adecuada."
            },
            "fa": {
                "topic": "آگاهی درباره سرطان پستان",
                "title": "درباره سرطان پستان کجا می‌توان اطلاعات معتبر یافت؟",
                "explanation": "سازمان جهانی بهداشت اهمیت تشخیص به‌موقع و دسترسی به درمان و مراقبت را توضیح می‌دهد. در صفحه رسمی آن درباره بیماری و خدمات سلامت در دسترس بخوانید.",
                "connection": "این اطلاعات توصیه شخصی برای غربالگری نیست. درباره شرایط غربالگری و مراقبت با متخصصان واجد صلاحیت محلی مشورت کنید."
            },
            "fil": {
                "topic": "Kaalaman tungkol sa kanser sa suso",
                "title": "Saan makakahanap ng mapagkakatiwalaang impormasyon tungkol sa kanser sa suso?",
                "explanation": "Ipinaliliwanag ng WHO ang kahalagahan ng napapanahong diyagnosis at pagkakaroon ng paggamot at pangangalaga. Nasa opisyal nitong pahina ang impormasyon tungkol sa sakit at mga serbisyong pangkalusugan.",
                "connection": "Hindi ito personal na rekomendasyon para sa screening. Sumangguni sa mga kuwalipikadong lokal na propesyonal sa kalusugan tungkol sa pagiging kuwalipikado at angkop na pangangalaga."
            },
            "he": {
                "topic": "מודעות לסרטן השד",
                "title": "היכן אפשר למצוא מידע אמין על סרטן השד?",
                "explanation": "ארגון הבריאות העולמי מסביר את חשיבות האבחון בזמן והגישה לטיפול רפואי ולשירותי תמיכה. בעמוד הרשמי שלו מופיע מידע על המחלה ועל שירותי הבריאות הזמינים.",
                "connection": "המידע אינו המלצה אישית לבדיקת סקר. לבירור הזכאות והטיפול המתאים יש לפנות לאנשי מקצוע מוסמכים בשירותי הבריאות המקומיים."
            },
            "hi": {
                "topic": "स्तन कैंसर के प्रति जागरूकता",
                "title": "स्तन कैंसर के बारे में भरोसेमंद जानकारी कहाँ मिलेगी?",
                "explanation": "विश्व स्वास्थ्य संगठन समय पर निदान और उपचार व देखभाल तक पहुँच का महत्व समझाता है। बीमारी और उपलब्ध स्वास्थ्य सेवाओं की जानकारी उसके आधिकारिक पृष्ठ पर पढ़ें।",
                "connection": "यह स्क्रीनिंग की व्यक्तिगत सिफारिश नहीं है। पात्रता और देखभाल के लिए स्थानीय योग्य स्वास्थ्यकर्मियों से परामर्श लें।"
            },
            "id": {
                "topic": "Kesadaran kanker payudara",
                "title": "Di mana mencari informasi tepercaya tentang kanker payudara?",
                "explanation": "WHO menjelaskan pentingnya diagnosis tepat waktu dan akses terhadap pengobatan serta perawatan. Laman resminya memuat informasi tentang penyakit ini dan layanan kesehatan yang tersedia.",
                "connection": "Informasi ini bukan anjuran skrining pribadi. Konsultasikan kelayakan skrining dan perawatan dengan tenaga kesehatan setempat yang berkualifikasi."
            },
            "ja": {
                "topic": "乳がんについて",
                "title": "乳がんの信頼できる情報はどこで読める？",
                "explanation": "世界保健機関は、適切な時期の診断と、治療やケアを受けられることの大切さを説明しています。病気や利用できる医療サービスについては公式ページで確認できます。",
                "connection": "ここでの情報は個人向けの検診の推奨ではありません。検診の対象やケアについては、地域の医療機関の専門家にご相談ください。"
            },
            "ko": {
                "topic": "유방암 바로 알기",
                "title": "유방암에 관한 믿을 만한 정보는 어디서 찾을까?",
                "explanation": "세계보건기구는 제때 진단을 받고 치료와 돌봄을 이용할 수 있는 것이 왜 중요한지 설명한다. 공식 페이지에서 질환과 관련 보건 서비스 정보를 확인할 수 있다.",
                "connection": "이 정보는 개인에게 검진을 권고하는 내용이 아니다. 검진 대상 여부와 진료는 지역 의료기관의 자격을 갖춘 전문가에게 문의하자."
            },
            "ms": {
                "topic": "Kesedaran kanser payudara",
                "title": "Di manakah maklumat yang boleh dipercayai tentang kanser payudara?",
                "explanation": "WHO menerangkan pentingnya diagnosis tepat pada masanya serta akses kepada rawatan dan penjagaan. Laman rasminya menyediakan maklumat tentang penyakit ini dan perkhidmatan kesihatan yang tersedia.",
                "connection": "Maklumat ini bukan saranan saringan peribadi. Rujuk petugas kesihatan tempatan yang berkelayakan tentang kelayakan saringan dan penjagaan."
            },
            "nl": {
                "topic": "Voorlichting over borstkanker",
                "title": "Waar vind je betrouwbare informatie over borstkanker?",
                "explanation": "De WHO legt uit waarom tijdige diagnose en toegang tot behandeling en zorg belangrijk zijn. De officiële website beschrijft de aandoening en de beschikbare gezondheidsdiensten.",
                "connection": "Dit is geen persoonlijk screeningsadvies. Vraag gekwalificeerde zorgverleners in je omgeving of je voor screening in aanmerking komt en welke zorg passend is."
            },
            "pl": {
                "topic": "Wiedza o raku piersi",
                "title": "Gdzie szukać wiarygodnych informacji o raku piersi?",
                "explanation": "WHO wyjaśnia znaczenie rozpoznania choroby we właściwym czasie oraz dostępu do leczenia i opieki. Jej oficjalna strona opisuje chorobę i dostępne świadczenia zdrowotne.",
                "connection": "To nie jest indywidualne zalecenie badań przesiewowych. O kryteria kwalifikacji i opiekę zapytaj wykwalifikowanych pracowników miejscowej placówki medycznej."
            },
            "pt": {
                "topic": "Informação sobre o cancro da mama",
                "title": "Cancro da mama: onde encontrar informação fiável",
                "explanation": "A OMS explica a importância do diagnóstico atempado e do acesso ao tratamento e aos cuidados. A página oficial informa sobre a doença e os serviços de saúde disponíveis.",
                "connection": "Esta informação não é uma recomendação pessoal de rastreio. Consulte profissionais de saúde locais sobre os critérios de acesso e os cuidados adequados."
            },
            "ru": {
                "topic": "Информация о раке молочной железы",
                "title": "Где найти надёжную информацию о раке молочной железы?",
                "explanation": "ВОЗ объясняет, почему важны своевременная диагностика и доступ к лечению и помощи. На её официальном сайте есть сведения о заболевании и доступных медицинских услугах.",
                "connection": "Это не индивидуальная рекомендация по скринингу. Уточните критерии участия и варианты помощи у квалифицированных специалистов по месту жительства."
            },
            "sw": {
                "topic": "Uelewa wa saratani ya matiti",
                "title": "Taarifa za kuaminika kuhusu saratani ya matiti zinapatikana wapi?",
                "explanation": "Shirika la Afya Duniani linaeleza umuhimu wa utambuzi kwa wakati na upatikanaji wa matibabu na huduma za uangalizi. Ukurasa wake rasmi una taarifa kuhusu ugonjwa na huduma za afya zinazopatikana.",
                "connection": "Hili si pendekezo binafsi la uchunguzi wa awali. Wasiliana na wataalamu wa afya waliohitimu katika eneo lako kuhusu vigezo vya uchunguzi na huduma."
            },
            "ta": {
                "topic": "மார்பகப் புற்றுநோய் விழிப்புணர்வு",
                "title": "மார்பகப் புற்றுநோய் குறித்த நம்பகமான தகவல்கள் எங்கே கிடைக்கும்?",
                "explanation": "உரிய நேரத்தில் நோயைக் கண்டறிவதும் சிகிச்சை மற்றும் பராமரிப்பு கிடைப்பதும் ஏன் முக்கியம் என உலக சுகாதார நிறுவனம் விளக்குகிறது. அதன் அதிகாரப்பூர்வப் பக்கத்தில் நோய் மற்றும் கிடைக்கும் சுகாதாரச் சேவைகள் குறித்துத் தெரிந்துகொள்ளலாம்.",
                "connection": "இது தனிப்பட்ட பரிசோதனைப் பரிந்துரை அல்ல. முன்கண்டறிதல் பரிசோதனைக்கான தகுதி மற்றும் பராமரிப்பு குறித்து உள்ளூரில் தகுதியுள்ள மருத்துவப் பணியாளர்களிடம் ஆலோசிக்கவும்."
            },
            "te": {
                "topic": "రొమ్ము క్యాన్సర్‌పై అవగాహన",
                "title": "రొమ్ము క్యాన్సర్ గురించి నమ్మదగిన సమాచారం ఎక్కడ దొరుకుతుంది?",
                "explanation": "సకాలంలో వ్యాధి నిర్ధారణ, చికిత్స మరియు సంరక్షణ అందుబాటులో ఉండటం ఎందుకు ముఖ్యమో ప్రపంచ ఆరోగ్య సంస్థ వివరిస్తుంది. వ్యాధి గురించి, అందుబాటులో ఉన్న ఆరోగ్య సేవల గురించి సంస్థ అధికారిక పేజీలో తెలుసుకోవచ్చు.",
                "connection": "ఇది వ్యక్తిగత స్క్రీనింగ్ సిఫార్సు కాదు. స్క్రీనింగ్‌కు అర్హత, సంరక్షణ గురించి స్థానిక అర్హత కలిగిన వైద్య నిపుణులను సంప్రదించండి."
            },
            "th": {
                "topic": "ความรู้เรื่องมะเร็งเต้านม",
                "title": "จะหาข้อมูลที่เชื่อถือได้เกี่ยวกับมะเร็งเต้านมได้ที่ไหน",
                "explanation": "องค์การอนามัยโลกอธิบายความสำคัญของการวินิจฉัยอย่างทันท่วงทีและการเข้าถึงการรักษาและการดูแล อ่านข้อมูลโรคและบริการสุขภาพที่มีได้จากหน้าเว็บทางการ",
                "connection": "ข้อมูลนี้ไม่ใช่คำแนะนำให้บุคคลใดเข้ารับการคัดกรอง โปรดสอบถามบุคลากรทางการแพทย์ที่มีคุณสมบัติเหมาะสมในพื้นที่เกี่ยวกับเกณฑ์การคัดกรองและการดูแล"
            },
            "tr": {
                "topic": "Meme kanseri farkındalığı",
                "title": "Meme kanseri hakkında güvenilir bilgi nerede bulunur?",
                "explanation": "Dünya Sağlık Örgütü zamanında tanının, tedaviye ve bakıma erişimin önemini açıklıyor. Resmî sayfasında hastalık ve sunulan sağlık hizmetleri hakkında bilgi bulunabilir.",
                "connection": "Bu bilgiler kişisel tarama önerisi değildir. Uygunluk koşulları ve bakım için yerel sağlık kuruluşlarındaki yetkin uzmanlara danışın."
            },
            "uk": {
                "topic": "Інформація про рак молочної залози",
                "title": "Де знайти надійну інформацію про рак молочної залози?",
                "explanation": "ВООЗ пояснює, чому важливі своєчасна діагностика й доступ до лікування та догляду. На її офіційній сторінці є відомості про захворювання і доступні медичні послуги.",
                "connection": "Це не індивідуальна рекомендація щодо скринінгу. Уточніть умови участі та варіанти допомоги у кваліфікованих медичних фахівців за місцем проживання."
            },
            "ur": {
                "topic": "چھاتی کے سرطان سے آگاہی",
                "title": "چھاتی کے سرطان کے بارے میں معتبر معلومات کہاں ملیں؟",
                "explanation": "عالمی ادارۂ صحت بروقت تشخیص اور علاج و نگہداشت تک رسائی کی اہمیت واضح کرتا ہے۔ اس کے سرکاری صفحے سے بیماری اور دستیاب طبی خدمات کی معلومات لیں۔",
                "connection": "یہ کسی فرد کے لیے اسکریننگ کی سفارش نہیں ہے۔ اہلیت اور نگہداشت کے لیے مقامی مستند طبی ماہرین سے رجوع کریں۔"
            },
            "vi": {
                "topic": "Nhận thức về ung thư vú",
                "title": "Tìm thông tin đáng tin cậy về ung thư vú ở đâu?",
                "explanation": "Tổ chức Y tế Thế giới giải thích tầm quan trọng của chẩn đoán kịp thời và khả năng tiếp cận điều trị, chăm sóc. Trang chính thức của tổ chức cung cấp thông tin về bệnh và các dịch vụ y tế hiện có.",
                "connection": "Đây không phải khuyến nghị tầm soát cho cá nhân. Hãy hỏi nhân viên y tế có chuyên môn tại địa phương về điều kiện tầm soát và chăm sóc."
            },
            "zh-Hans": {
                "topic": "乳腺癌知识",
                "title": "在哪里可以找到可靠的乳腺癌信息？",
                "explanation": "世界卫生组织介绍了及时诊断以及获得治疗和照护的重要性。可在其官方页面了解这种疾病和相关卫生服务。",
                "connection": "本信息不构成个人筛查建议。请向当地具备资质的医疗机构咨询筛查条件和照护安排。"
            },
            "zh-Hant": {
                "topic": "乳癌知識",
                "title": "哪裡可以找到可靠的乳癌資訊？",
                "explanation": "世界衛生組織說明及時診斷以及取得治療與照護的重要性。可在其官方頁面了解這種疾病和相關健康服務。",
                "connection": "這些資訊並非個人的篩檢建議。請向當地合格的醫療機構詢問篩檢資格與照護安排。"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Breast cancer awareness",
            "ro": "Constientizare si preventie",
            "it": "Prevenzione e consapevolezza"
        },
        "source": {
            "publisher": "World Health Organization",
            "url": "https://www.who.int/news-room/fact-sheets/detail/breast-cancer"
        },
        "copy": {
            "en": {
                "title": "Breast cancer: informed attention matters.",
                "explanation": "The World Health Organization explains why timely diagnosis, access to treatment and care matter. Learn about the condition and available health services from the official source.",
                "connection": "Information here is not a personal screening recommendation. Consult qualified local services for eligibility and care."
            },
            "ro": {
                "title": "Cancerul de san: informatia corecta conteaza.",
                "explanation": "Organizatia Mondiala a Sanatatii explica importanta diagnosticului la timp, a accesului la tratament si a ingrijirii. Citeste sursa oficiala si verifica serviciile locale.",
                "connection": "Nu este o recomandare individuala de screening. Pentru eligibilitate si ingrijire, consulta serviciile medicale autorizate."
            },
            "it": {
                "title": "Tumore al seno: informarsi conta.",
                "explanation": "L'Organizzazione mondiale della sanita spiega l'importanza della diagnosi tempestiva, dell'accesso ai trattamenti e delle cure. Consulta la fonte ufficiale.",
                "connection": "Non e una raccomandazione personale di screening. Chiedi indicazioni ai servizi sanitari qualificati."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-breast-screening-romania",
        "readingEditions": {
            "fr": {
                "topic": "Dépistage en Roumanie",
                "title": "En Roumanie, le programme DARIA informe sur le dépistage du cancer du sein.",
                "explanation": "La fondation Renașterea participe à ce programme d’information. Les coordonnées et les précisions publiées par l’organisateur permettent de savoir où une aide peut être disponible.",
                "connection": "Les lieux, rendez-vous et critères d’accès peuvent changer. Contactez l’organisateur avant de vous déplacer.",
                "geographyLabel": "Roumanie"
            },
            "ar": {
                "topic": "فحوص الكشف المبكر في رومانيا",
                "title": "أين تجدين معلومات عن الكشف المبكر عن سرطان الثدي في رومانيا؟",
                "explanation": "تشارك مؤسسة Fundatia Renasterea في برنامج DARIA للتوعية بالفحص. راجعي المعلومات الرسمية للبرنامج وتواصلي مع القائمين عليه لمعرفة أين قد تتوفر المساعدة.",
                "connection": "قد تتغير المواقع والمواعيد وشروط الأهلية. تحققي منها مع الجهة المنظمة قبل السفر.",
                "geographyLabel": "رومانيا"
            },
            "bn": {
                "topic": "রোমানিয়ায় স্ক্রিনিংয়ের সুযোগ",
                "title": "রোমানিয়ায় স্তন ক্যানসার স্ক্রিনিংয়ের খবর কোথায় পাবেন?",
                "explanation": "Fundatia Renasterea স্ক্রিনিং সম্পর্কে তথ্য দেওয়ার DARIA কর্মসূচিতে অংশ নেয়। কোথায় সহায়তা মিলতে পারে, তা জানতে কর্মসূচির আনুষ্ঠানিক তথ্য ও যোগাযোগের ঠিকানা দেখুন।",
                "connection": "স্থান, অ্যাপয়েন্টমেন্ট ও যোগ্যতার শর্ত বদলাতে পারে। যাওয়ার আগে আয়োজকের কাছে নিশ্চিত করুন।",
                "geographyLabel": "রোমানিয়া"
            },
            "de": {
                "topic": "Zugang zur Früherkennung in Rumänien",
                "title": "Brustkrebsfrüherkennung in Rumänien: Wo gibt es Auskunft?",
                "explanation": "Fundatia Renasterea beteiligt sich am Informationsprogramm DARIA zur Früherkennung. Die offiziellen Programminformationen und Anlaufstellen geben Auskunft darüber, wo Unterstützung möglich ist.",
                "connection": "Standorte, Termine und Teilnahmebedingungen können sich ändern. Frage vor der Anreise direkt beim Veranstalter nach.",
                "geographyLabel": "Rumänien"
            },
            "es": {
                "topic": "Acceso al cribado en Rumanía",
                "title": "Dónde informarse sobre la detección del cáncer de mama en Rumanía",
                "explanation": "Fundatia Renasterea participa en DARIA, un programa informativo sobre el cribado. Consulta los datos y contactos oficiales del programa para saber dónde podrías recibir ayuda.",
                "connection": "Los centros, las citas y los requisitos pueden cambiar. Confírmalos con la organización antes de desplazarte.",
                "geographyLabel": "Rumanía"
            },
            "fa": {
                "topic": "دسترسی به غربالگری در رومانی",
                "title": "کجا درباره غربالگری سرطان پستان در رومانی اطلاعات بگیریم؟",
                "explanation": "بنیاد Fundatia Renasterea در برنامه اطلاع‌رسانی غربالگری DARIA مشارکت دارد. برای یافتن محل‌های احتمالی دریافت کمک، اطلاعات و راه‌های تماس رسمی برنامه را بررسی کنید.",
                "connection": "مکان‌ها، نوبت‌ها و شرایط پذیرش ممکن است تغییر کنند. پیش از رفتن با برگزارکننده هماهنگ کنید.",
                "geographyLabel": "رومانی"
            },
            "fil": {
                "topic": "Pagpapasuri sa Romania",
                "title": "Saan magtatanong tungkol sa screening para sa kanser sa suso sa Romania?",
                "explanation": "Kalahok ang Fundatia Renasterea sa DARIA, isang programang nagbibigay ng impormasyon tungkol sa screening. Tingnan ang opisyal na detalye at mga contact ng programa upang malaman kung saan maaaring may tulong.",
                "connection": "Maaaring magbago ang mga lugar, iskedyul at kundisyon ng paglahok. Kumpirmahin sa tagapag-ayos bago bumiyahe.",
                "geographyLabel": "Romania"
            },
            "he": {
                "topic": "גישה לבדיקות סקר ברומניה",
                "title": "היכן אפשר לברר על בדיקות סקר לסרטן השד ברומניה?",
                "explanation": "קרן Fundatia Renasterea משתתפת בתוכנית ההסברה DARIA בנושא בדיקות סקר. במידע הרשמי ובערוצי הקשר של התוכנית אפשר לברר היכן עשוי להיות סיוע.",
                "connection": "המיקומים, התורים ותנאי הזכאות עשויים להשתנות. כדאי לוודא אותם עם המארגנים לפני הנסיעה.",
                "geographyLabel": "רומניה"
            },
            "hi": {
                "topic": "रोमानिया में स्क्रीनिंग की सुविधा",
                "title": "रोमानिया में स्तन कैंसर की स्क्रीनिंग की जानकारी कहाँ मिलेगी?",
                "explanation": "Fundatia Renasterea स्क्रीनिंग की जानकारी देने वाले DARIA कार्यक्रम में भाग लेती है। कहाँ सहायता मिल सकती है, यह जानने के लिए कार्यक्रम की आधिकारिक जानकारी और संपर्क देखें।",
                "connection": "स्थान, अपॉइंटमेंट और पात्रता की शर्तें बदल सकती हैं। जाने से पहले आयोजक से पुष्टि करें।",
                "geographyLabel": "रोमानिया"
            },
            "id": {
                "topic": "Akses skrining di Rumania",
                "title": "Di mana mencari informasi skrining kanker payudara di Rumania?",
                "explanation": "Fundatia Renasterea ikut dalam program informasi skrining DARIA. Lihat keterangan resmi dan kontak penyelenggara untuk mengetahui di mana bantuan mungkin tersedia.",
                "connection": "Lokasi, jadwal dan syarat peserta dapat berubah. Hubungi penyelenggara sebelum berangkat.",
                "geographyLabel": "Rumania"
            },
            "ja": {
                "topic": "ルーマニアの検診情報",
                "title": "ルーマニアの乳がん検診について相談するには",
                "explanation": "Fundatia Renasterea は検診の情報提供事業 DARIA に参加しています。支援を受けられる可能性のある場所は、公式の事業案内や窓口で確認できます。",
                "connection": "場所や予約、対象者の条件は変わることがあります。出かける前に主催者に確認してください。",
                "geographyLabel": "ルーマニア"
            },
            "ko": {
                "topic": "루마니아 검진 안내",
                "title": "루마니아의 유방암 검진 정보는 어디서 찾을까?",
                "explanation": "Fundatia Renasterea는 검진 안내 프로그램 DARIA에 참여합니다. 어느 곳에서 도움을 받을 수 있는지 프로그램 공식 안내와 문의처에서 확인하세요.",
                "connection": "장소, 예약 일정, 대상자 조건은 달라질 수 있습니다. 방문 전에 주최 기관에 확인하세요.",
                "geographyLabel": "루마니아"
            },
            "ms": {
                "topic": "Akses saringan di Romania",
                "title": "Di mana boleh mendapatkan maklumat saringan kanser payudara di Romania?",
                "explanation": "Fundatia Renasterea menyertai program maklumat saringan DARIA. Rujuk maklumat dan saluran hubungan rasmi program untuk mengetahui di mana bantuan mungkin tersedia.",
                "connection": "Lokasi, janji temu dan syarat kelayakan boleh berubah. Sahkan dengan penganjur sebelum bertolak.",
                "geographyLabel": "Romania"
            },
            "nl": {
                "topic": "Toegang tot screening in Roemenië",
                "title": "Waar vind je informatie over borstkankerscreening in Roemenië?",
                "explanation": "Fundatia Renasterea neemt deel aan DARIA, een voorlichtingsprogramma over screening. Raadpleeg de officiële programma-informatie en contactpunten om te zien waar mogelijk hulp beschikbaar is.",
                "connection": "Locaties, afspraken en deelnamevoorwaarden kunnen veranderen. Vraag de organisator om bevestiging voordat je vertrekt.",
                "geographyLabel": "Roemenië"
            },
            "pl": {
                "topic": "Badania przesiewowe w Rumunii",
                "title": "Gdzie pytać o badania przesiewowe raka piersi w Rumunii?",
                "explanation": "Fundatia Renasterea uczestniczy w programie informacyjnym DARIA. Sprawdź oficjalne informacje i dane kontaktowe programu, by dowiedzieć się, gdzie można uzyskać pomoc.",
                "connection": "Placówki, terminy i kryteria udziału mogą się zmieniać. Przed wyjazdem potwierdź je u organizatora.",
                "geographyLabel": "Rumunia"
            },
            "pt": {
                "topic": "Acesso ao rastreio na Roménia",
                "title": "Onde saber mais sobre o rastreio do cancro da mama na Roménia",
                "explanation": "A Fundatia Renasterea participa no DARIA, um programa de informação sobre rastreio. Consulta os dados e contactos oficiais do programa para saber onde poderá haver apoio.",
                "connection": "Os locais, as marcações e os critérios podem mudar. Confirma tudo com a organização antes de te deslocares.",
                "geographyLabel": "Roménia"
            },
            "ru": {
                "topic": "Доступ к скринингу в Румынии",
                "title": "Где узнать о скрининге рака молочной железы в Румынии",
                "explanation": "Фонд Fundatia Renasterea участвует в информационной программе DARIA. Официальные материалы и контакты программы помогут выяснить, где может быть доступна помощь.",
                "connection": "Адреса, время приёма и условия участия меняются. Перед поездкой уточните их у организатора.",
                "geographyLabel": "Румыния"
            },
            "sw": {
                "topic": "Huduma za uchunguzi nchini Romania",
                "title": "Unaweza kuulizia wapi uchunguzi wa saratani ya matiti nchini Romania?",
                "explanation": "Fundatia Renasterea inashiriki katika mpango wa taarifa za uchunguzi wa DARIA. Tumia maelezo na mawasiliano rasmi ya mpango ili kujua ni wapi msaada unaweza kupatikana.",
                "connection": "Maeneo, miadi na masharti ya kustahili yanaweza kubadilika. Thibitisha na waandaaji kabla ya kusafiri.",
                "geographyLabel": "Romania"
            },
            "ta": {
                "topic": "ருமேனியாவில் முன்கண்டறிதல் பரிசோதனை",
                "title": "ருமேனியாவில் மார்பகப் புற்றுநோய் பரிசோதனை பற்றிய தகவல் எங்கே கிடைக்கும்?",
                "explanation": "முன்கண்டறிதல் பரிசோதனை பற்றிய DARIA தகவல் திட்டத்தில் Fundatia Renasterea பங்கேற்கிறது. எங்கு உதவி கிடைக்கலாம் என்பதைத் திட்டத்தின் அதிகாரப்பூர்வ விவரங்கள் மற்றும் தொடர்புகள் மூலம் அறியலாம்.",
                "connection": "இடங்கள், முன்பதிவுகள், தகுதி விதிகள் மாறலாம். புறப்படும் முன் ஏற்பாட்டாளரிடம் உறுதிப்படுத்துங்கள்.",
                "geographyLabel": "ருமேனியா"
            },
            "te": {
                "topic": "రొమేనియాలో స్క్రీనింగ్ సదుపాయాలు",
                "title": "రొమేనియాలో రొమ్ము క్యాన్సర్ స్క్రీనింగ్ సమాచారం ఎక్కడ దొరుకుతుంది?",
                "explanation": "స్క్రీనింగ్ గురించి అవగాహన కల్పించే DARIA కార్యక్రమంలో Fundatia Renasterea పాల్గొంటుంది. ఎక్కడ సహాయం లభించవచ్చో తెలుసుకోవడానికి కార్యక్రమ అధికారిక వివరాలు, సంప్రదింపు మార్గాలు చూడండి.",
                "connection": "ప్రదేశాలు, అపాయింట్‌మెంట్లు, అర్హతలు మారవచ్చు. బయలుదేరే ముందు నిర్వాహకులను సంప్రదించి నిర్ధారించుకోండి.",
                "geographyLabel": "రొమేనియా"
            },
            "th": {
                "topic": "การเข้าถึงการตรวจคัดกรองในโรมาเนีย",
                "title": "หาข้อมูลการตรวจคัดกรองมะเร็งเต้านมในโรมาเนียได้ที่ไหน",
                "explanation": "Fundatia Renasterea เข้าร่วมโครงการให้ข้อมูลการตรวจคัดกรอง DARIA ดูรายละเอียดและช่องทางติดต่ออย่างเป็นทางการของโครงการเพื่อสอบถามว่าที่ไหนอาจมีความช่วยเหลือ",
                "connection": "สถานที่ นัดหมาย และเกณฑ์ผู้มีสิทธิ์อาจเปลี่ยนแปลง โปรดตรวจสอบกับผู้จัดก่อนเดินทาง",
                "geographyLabel": "โรมาเนีย"
            },
            "tr": {
                "topic": "Romanya'da taramaya erişim",
                "title": "Romanya'da meme kanseri taraması hakkında nereden bilgi alınır?",
                "explanation": "Fundatia Renasterea, DARIA tarama bilgilendirme programına katılıyor. Nerede destek bulunabileceğini öğrenmek için programın resmî bilgilerine ve iletişim kanallarına başvur.",
                "connection": "Yerler, randevular ve katılım koşulları değişebilir. Yola çıkmadan önce düzenleyici kuruluşa danış.",
                "geographyLabel": "Romanya"
            },
            "uk": {
                "topic": "Доступ до скринінгу в Румунії",
                "title": "Де дізнатися про скринінг раку молочної залози в Румунії",
                "explanation": "Фонд Fundatia Renasterea бере участь в інформаційній програмі DARIA. Офіційні матеріали й контакти програми допоможуть з’ясувати, де можна отримати підтримку.",
                "connection": "Адреси, час прийому та умови участі можуть змінюватися. Перед поїздкою уточніть їх в організаторів.",
                "geographyLabel": "Румунія"
            },
            "ur": {
                "topic": "رومانیہ میں اسکریننگ تک رسائی",
                "title": "رومانیہ میں چھاتی کے سرطان کی اسکریننگ کی معلومات کہاں ملیں؟",
                "explanation": "ادارہ Fundatia Renasterea اسکریننگ سے آگاہی کے پروگرام DARIA میں شریک ہے۔ ممکنہ مدد کی جگہ معلوم کرنے کے لیے پروگرام کی سرکاری تفصیل اور رابطے دیکھیں۔",
                "connection": "مراکز، اوقات اور اہلیت کی شرائط بدل سکتی ہیں۔ سفر سے پہلے منتظمین سے تصدیق کریں۔",
                "geographyLabel": "رومانیہ"
            },
            "vi": {
                "topic": "Tiếp cận dịch vụ sàng lọc tại Romania",
                "title": "Tìm thông tin về sàng lọc ung thư vú tại Romania ở đâu?",
                "explanation": "Fundatia Renasterea tham gia chương trình thông tin sàng lọc DARIA. Xem thông tin và đầu mối liên hệ chính thức của chương trình để biết nơi có thể hỗ trợ.",
                "connection": "Địa điểm, lịch hẹn và điều kiện tham gia có thể thay đổi. Hãy xác nhận với ban tổ chức trước khi đi.",
                "geographyLabel": "Romania"
            },
            "zh-Hans": {
                "topic": "罗马尼亚的筛查服务",
                "title": "在罗马尼亚，去哪里了解乳腺癌筛查？",
                "explanation": "Fundatia Renasterea 参与 DARIA 筛查宣传项目。请查阅项目的官方介绍和联系方式，了解哪些地方可能提供帮助。",
                "connection": "地点、预约安排和资格要求都可能变化。出发前请向主办方确认。",
                "geographyLabel": "罗马尼亚"
            },
            "zh-Hant": {
                "topic": "羅馬尼亞的篩檢服務",
                "title": "在羅馬尼亞，哪裡可以查詢乳癌篩檢資訊？",
                "explanation": "Fundatia Renasterea 參與 DARIA 篩檢宣導計畫。請查閱計畫的官方說明及聯絡方式，了解哪些地方可能提供協助。",
                "connection": "地點、預約安排及資格條件都可能變動。出發前請先向主辦單位確認。",
                "geographyLabel": "羅馬尼亞"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Screening access in Romania",
            "ro": "Acces la screening in Romania",
            "it": "Screening in Romania"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [],
            "label": {
                "en": "Romania",
                "ro": "Romania",
                "it": "Romania"
            }
        },
        "source": {
            "publisher": "Fundatia Renasterea",
            "url": "https://fundatiarenasterea.ro/a-fost-lansat-programul-national-de-screening-pentru-cancerul-de-san-daria-depistarea-activa-responsabilitate-informatie-si-acces/"
        },
        "copy": {
            "en": {
                "title": "Closer access to breast cancer screening in Romania.",
                "explanation": "Fundatia Renasterea participates in the DARIA screening information programme. Consult the organiser's official programme details and contacts to understand where assistance may be available.",
                "connection": "Locations, appointments and eligibility can change. Use the organiser's official contacts to confirm before travelling."
            },
            "ro": {
                "title": "Screeningul pentru cancerul de san, mai aproape de comunitati.",
                "explanation": "Fundatia Renasterea participa la programul de informare si screening DARIA. Consulta informatiile oficiale ale organizatorului despre proiect si datele de contact.",
                "connection": "Locurile, programarile si eligibilitatea trebuie confirmate direct cu organizatorii. DLKT nu efectueaza programari."
            },
            "it": {
                "title": "Screening del tumore al seno piu accessibile in Romania.",
                "explanation": "Fundatia Renasterea partecipa al programma DARIA dedicato all'informazione e all'accesso allo screening. Consulta la fonte ufficiale.",
                "connection": "Sedi, disponibilita ed eleggibilita vanno confermate direttamente con gli organizzatori."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-palliative-romania",
        "readingEditions": {
            "fr": {
                "topic": "Soins palliatifs et bénévolat",
                "title": "En Roumanie, des bénévoles peuvent soutenir les personnes gravement malades.",
                "explanation": "HOSPICE Casa Speranței présente des possibilités de bénévolat et d’autres façons de s’engager auprès des patients. Son site officiel indique les possibilités proposées actuellement.",
                "connection": "Les démarches de soutien et les dons éventuels se font directement auprès de l’organisme.",
                "geographyLabel": "Roumanie"
            },
            "ar": {
                "topic": "الرعاية التلطيفية والتطوع",
                "title": "كيف تدعم المصابين بأمراض خطيرة؟",
                "explanation": "توضح HOSPICE Casa Sperantei فرص التطوع وغيرها من سبل مساعدة المرضى المصابين بأمراض خطيرة. استفسر من المؤسسة عن الخيارات المتاحة حاليا.",
                "connection": "يقدم الدعم أو التبرع مباشرة عبر المؤسسة دون وساطة DLKT.",
                "geographyLabel": "رومانيا"
            },
            "bn": {
                "topic": "উপশমমূলক সেবা ও স্বেচ্ছাসেবা",
                "title": "গুরুতর অসুস্থ রোগীদের পাশে দাঁড়ানোর উপায়",
                "explanation": "HOSPICE Casa Sperantei গুরুতর অসুস্থ রোগীদের সহায়তায় স্বেচ্ছাসেবা ও অংশ নেওয়ার অন্য উপায় জানায়। বর্তমান সুযোগগুলো সংস্থার কাছে জেনে নিন।",
                "connection": "সহায়তা বা অনুদান সরাসরি সংস্থার মাধ্যমে দিতে হয়, DLKT-এর মাধ্যমে নয়।",
                "geographyLabel": "রোমানিয়া"
            },
            "de": {
                "topic": "Palliativversorgung und Ehrenamt",
                "title": "Schwerkranke Menschen unterstützen",
                "explanation": "HOSPICE Casa Sperantei informiert über ehrenamtliche Einsätze und andere Möglichkeiten, schwerkranke Menschen zu unterstützen. Die aktuellen Angebote findest du bei der Organisation.",
                "connection": "Hilfe und Spenden laufen direkt über die Organisation, ohne Vermittlung durch DLKT.",
                "geographyLabel": "Rumänien"
            },
            "es": {
                "topic": "Cuidados paliativos y voluntariado",
                "title": "Cómo apoyar a personas con enfermedades graves",
                "explanation": "HOSPICE Casa Sperantei ofrece información sobre voluntariado y otras formas de ayudar a pacientes con enfermedades graves. Consulta las opciones vigentes de la organización.",
                "connection": "Cualquier ayuda o donación se gestiona directamente con la organización, sin intermediación de DLKT.",
                "geographyLabel": "Rumanía"
            },
            "fa": {
                "topic": "مراقبت تسکینی و داوطلبی",
                "title": "چگونه به بیماران مبتلا به بیماری‌های جدی کمک کنیم؟",
                "explanation": "مؤسسه HOSPICE Casa Sperantei فرصت‌های داوطلبی و راه‌های دیگر پشتیبانی از بیماران مبتلا به بیماری‌های جدی را معرفی می‌کند. گزینه‌های فعلی را از خود مؤسسه بپرسید.",
                "connection": "کمک‌ها و اهداها مستقیماً از طریق مؤسسه انجام می‌شوند و DLKT واسطه نیست.",
                "geographyLabel": "رومانی"
            },
            "fil": {
                "topic": "Pangangalagang paliatibo at pagboboluntaryo",
                "title": "Paano tumulong sa mga taong may malubhang sakit",
                "explanation": "Ipinaliliwanag ng HOSPICE Casa Sperantei ang mga pagkakataong magboluntaryo at iba pang paraan para suportahan ang mga pasyenteng may malubhang sakit. Alamin sa organisasyon ang mga kasalukuyang opsiyon.",
                "connection": "Direktang idinaraan sa organisasyon ang anumang tulong o donasyon, nang walang pamamagitan ng DLKT.",
                "geographyLabel": "Romania"
            },
            "he": {
                "topic": "טיפול פליאטיבי והתנדבות",
                "title": "איך אפשר לתמוך באנשים שחולים במחלה קשה?",
                "explanation": "הארגון HOSPICE Casa Sperantei מציג הזדמנויות להתנדב ודרכים נוספות לתמוך בחולים במחלות קשות. אפשר לברר איתו אילו אפשרויות פתוחות כעת.",
                "connection": "סיוע ותרומות מועברים ישירות דרך הארגון, ללא תיווך של DLKT.",
                "geographyLabel": "רומניה"
            },
            "hi": {
                "topic": "प्रशामक देखभाल और स्वयंसेवा",
                "title": "गंभीर बीमारी से जूझ रहे लोगों की मदद कैसे करें",
                "explanation": "HOSPICE Casa Sperantei गंभीर रूप से बीमार मरीज़ों की मदद के लिए स्वयंसेवा और भागीदारी के अन्य तरीके बताती है। मौजूदा अवसर संस्था से जानें।",
                "connection": "सहायता या दान सीधे संस्था के माध्यम से होता है, DLKT के माध्यम से नहीं।",
                "geographyLabel": "रोमानिया"
            },
            "id": {
                "topic": "Perawatan paliatif dan kerelawanan",
                "title": "Cara mendukung orang yang sakit berat",
                "explanation": "HOSPICE Casa Sperantei menjelaskan kesempatan menjadi relawan dan cara lain untuk mendukung pasien dengan penyakit berat. Tanyakan pilihan yang tersedia saat ini kepada organisasi tersebut.",
                "connection": "Bantuan atau donasi disalurkan langsung melalui organisasi, tanpa perantara DLKT.",
                "geographyLabel": "Rumania"
            },
            "ja": {
                "topic": "緩和ケアとボランティア",
                "title": "重い病気の人を支えるには",
                "explanation": "HOSPICE Casa Sperantei は、重い病気の患者を支えるボランティア活動などを紹介しています。現在参加できる活動は団体に確認してください。",
                "connection": "支援や寄付は DLKT を介さず、団体に直接申し込みます。",
                "geographyLabel": "ルーマニア"
            },
            "ko": {
                "topic": "완화의료와 자원봉사",
                "title": "중증 환자를 돕는 방법",
                "explanation": "HOSPICE Casa Sperantei는 중증 환자를 위한 자원봉사와 그 밖의 참여 방법을 안내합니다. 현재 가능한 활동은 기관에 문의하세요.",
                "connection": "지원이나 기부는 DLKT를 거치지 않고 해당 기관을 통해 직접 진행합니다.",
                "geographyLabel": "루마니아"
            },
            "ms": {
                "topic": "Penjagaan paliatif dan kesukarelawanan",
                "title": "Cara menyokong pesakit yang menghidap penyakit serius",
                "explanation": "HOSPICE Casa Sperantei menerangkan peluang menjadi sukarelawan dan cara lain untuk menyokong pesakit yang menghidap penyakit serius. Semak pilihan semasa dengan pertubuhan itu.",
                "connection": "Sebarang bantuan atau sumbangan dibuat terus melalui pertubuhan tersebut, tanpa perantaraan DLKT.",
                "geographyLabel": "Romania"
            },
            "nl": {
                "topic": "Palliatieve zorg en vrijwilligerswerk",
                "title": "Help mensen met een ernstige ziekte",
                "explanation": "HOSPICE Casa Sperantei geeft informatie over vrijwilligerswerk en andere manieren om ernstig zieke patiënten te steunen. Bekijk het actuele aanbod van de organisatie.",
                "connection": "Hulp en donaties verlopen rechtstreeks via de organisatie, zonder tussenkomst van DLKT.",
                "geographyLabel": "Roemenië"
            },
            "pl": {
                "topic": "Opieka paliatywna i wolontariat",
                "title": "Jak wesprzeć osoby ciężko chore",
                "explanation": "HOSPICE Casa Sperantei informuje o wolontariacie i innych formach pomocy ciężko chorym pacjentom. Sprawdź aktualne możliwości u organizacji.",
                "connection": "Pomoc i darowizny trafiają bezpośrednio do organizacji, bez pośrednictwa DLKT.",
                "geographyLabel": "Rumunia"
            },
            "pt": {
                "topic": "Cuidados paliativos e voluntariado",
                "title": "Como apoiar pessoas com doenças graves",
                "explanation": "A HOSPICE Casa Sperantei apresenta oportunidades de voluntariado e outras formas de apoiar doentes graves. Consulta as opções atuais junto da organização.",
                "connection": "Qualquer apoio ou donativo é tratado diretamente com a organização, sem intermediação da DLKT.",
                "geographyLabel": "Roménia"
            },
            "ru": {
                "topic": "Паллиативная помощь и волонтёрство",
                "title": "Как поддержать тяжелобольных людей",
                "explanation": "HOSPICE Casa Sperantei рассказывает о волонтёрстве и других способах поддержки тяжелобольных пациентов. Узнайте у организации, какие варианты доступны сейчас.",
                "connection": "Помощь и пожертвования оформляются напрямую через организацию, без посредничества DLKT.",
                "geographyLabel": "Румыния"
            },
            "sw": {
                "topic": "Huduma shufaa na kujitolea",
                "title": "Jinsi ya kuwasaidia watu wenye magonjwa mazito",
                "explanation": "HOSPICE Casa Sperantei inaeleza fursa za kujitolea na njia nyingine za kuwasaidia wagonjwa wenye magonjwa mazito. Uliza shirika hilo kuhusu fursa za sasa.",
                "connection": "Msaada au mchango wowote hutolewa moja kwa moja kupitia shirika hilo bila kupitia DLKT.",
                "geographyLabel": "Romania"
            },
            "ta": {
                "topic": "நோய்த்தணிப்பு பராமரிப்பும் தன்னார்வமும்",
                "title": "கடுமையான நோயால் பாதிக்கப்பட்டவர்களுக்கு உதவுவது எப்படி?",
                "explanation": "கடுமையான நோயுள்ளவர்களுக்கு உதவும் தன்னார்வப் பணிகள் மற்றும் பிற வாய்ப்புகளை HOSPICE Casa Sperantei விளக்குகிறது. தற்போதைய வாய்ப்புகளை அமைப்பிடம் கேளுங்கள்.",
                "connection": "ஆதரவும் நன்கொடையும் நேரடியாக அந்த அமைப்பின் வழியே வழங்கப்படும். DLKT இடைத்தரகர் அல்ல.",
                "geographyLabel": "ருமேனியா"
            },
            "te": {
                "topic": "ఉపశమన సంరక్షణ, స్వచ్ఛంద సేవ",
                "title": "తీవ్రమైన వ్యాధులతో బాధపడేవారికి ఎలా తోడ్పడాలి?",
                "explanation": "తీవ్రమైన వ్యాధులున్న రోగులకు స్వచ్ఛంద సేవ ద్వారా, ఇతర మార్గాల్లో తోడ్పడే అవకాశాలను HOSPICE Casa Sperantei వివరిస్తుంది. ప్రస్తుతం ఉన్న అవకాశాలను సంస్థ వద్ద తెలుసుకోండి.",
                "connection": "సహాయం లేదా విరాళం నేరుగా ఆ సంస్థ ద్వారానే అందించాలి. DLKT మధ్యవర్తి కాదు.",
                "geographyLabel": "రొమేనియా"
            },
            "th": {
                "topic": "การดูแลแบบประคับประคองและงานอาสา",
                "title": "ช่วยเหลือผู้ป่วยโรครุนแรงได้อย่างไร",
                "explanation": "HOSPICE Casa Sperantei ให้ข้อมูลเกี่ยวกับงานอาสาและวิธีอื่นในการช่วยเหลือผู้ป่วยโรครุนแรง สอบถามโอกาสที่เปิดอยู่กับองค์กรโดยตรง",
                "connection": "ความช่วยเหลือหรือเงินบริจาคส่งผ่านองค์กรโดยตรง ไม่ผ่าน DLKT",
                "geographyLabel": "โรมาเนีย"
            },
            "tr": {
                "topic": "Palyatif bakım ve gönüllülük",
                "title": "Ağır hastalığı olan kişilere nasıl destek olabilirsin?",
                "explanation": "HOSPICE Casa Sperantei, ağır hastalara gönüllülük ve başka yollarla destek olma seçeneklerini anlatıyor. Güncel seçenekleri kuruluştan öğren.",
                "connection": "Destek ve bağışlar DLKT aracılığı olmadan doğrudan kuruluş üzerinden yapılır.",
                "geographyLabel": "Romanya"
            },
            "uk": {
                "topic": "Паліативна допомога й волонтерство",
                "title": "Як підтримати людей із тяжкими хворобами",
                "explanation": "HOSPICE Casa Sperantei розповідає про волонтерство та інші способи підтримати тяжкохворих пацієнтів. Дізнайтеся в організації, які можливості є зараз.",
                "connection": "Допомогу та пожертви передають безпосередньо через організацію, без посередництва DLKT.",
                "geographyLabel": "Румунія"
            },
            "ur": {
                "topic": "تسکینی نگہداشت اور رضاکارانہ خدمت",
                "title": "سنگین بیماریوں کے مریضوں کا سہارا بنیں",
                "explanation": "HOSPICE Casa Sperantei سنگین بیماریوں کے مریضوں کے لیے رضاکارانہ خدمت اور مدد کے دیگر طریقے بتاتا ہے۔ دستیاب مواقع اسی ادارے سے معلوم کریں۔",
                "connection": "ہر طرح کی مدد اور عطیہ براہ راست ادارے کے ذریعے دیا جاتا ہے، DLKT کے ذریعے نہیں۔",
                "geographyLabel": "رومانیہ"
            },
            "vi": {
                "topic": "Chăm sóc giảm nhẹ và tình nguyện",
                "title": "Cách hỗ trợ người mắc bệnh nặng",
                "explanation": "HOSPICE Casa Sperantei giới thiệu cơ hội tình nguyện và các cách khác để hỗ trợ người bệnh nặng. Liên hệ trực tiếp với tổ chức để biết các lựa chọn hiện có.",
                "connection": "Mọi hỗ trợ hoặc đóng góp được thực hiện trực tiếp qua tổ chức, không qua DLKT.",
                "geographyLabel": "Romania"
            },
            "zh-Hans": {
                "topic": "姑息治疗与志愿服务",
                "title": "如何支持身患重病的人",
                "explanation": "HOSPICE Casa Sperantei 介绍了志愿服务和其他帮助重病患者的方式。请向该机构查询目前可以参与的项目。",
                "connection": "所有支持与捐赠均直接通过该机构办理，无需经由 DLKT。",
                "geographyLabel": "罗马尼亚"
            },
            "zh-Hant": {
                "topic": "安寧緩和照護與志工服務",
                "title": "如何支持重病患者",
                "explanation": "HOSPICE Casa Sperantei 介紹了志工服務及其他協助重病患者的方式。請向該機構查詢目前可參與的項目。",
                "connection": "所有協助與捐款都直接透過該機構辦理，無須經由 DLKT。",
                "geographyLabel": "羅馬尼亞"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Palliative care and volunteering",
            "ro": "Ingrijire paliativa si voluntariat",
            "it": "Cure palliative e volontariato"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [],
            "label": {
                "en": "Romania",
                "ro": "Romania",
                "it": "Romania"
            }
        },
        "source": {
            "publisher": "HOSPICE Casa Sperantei",
            "url": "https://hospice.ro/implica-te"
        },
        "copy": {
            "en": {
                "title": "Help make compassionate care accessible.",
                "explanation": "HOSPICE Casa Sperantei explains opportunities to support patients with serious illnesses through volunteering and other forms of involvement. Check the official organisation's current options.",
                "connection": "Any support or donation takes place directly through the organisation, not through DLKT."
            },
            "ro": {
                "title": "Ajuta ingrijirea celor cu boli grave.",
                "explanation": "HOSPICE Casa Sperantei prezinta modalitati de implicare pentru sustinerea pacientilor cu boli grave, inclusiv voluntariatul. Consulta direct initiativele actuale ale fundatiei.",
                "connection": "Orice sustinere sau donatie are loc direct la organizatie, nu prin DLKT."
            },
            "it": {
                "title": "Aiuta ad assicurare cure con dignita.",
                "explanation": "HOSPICE Casa Sperantei presenta opportunita per aiutare pazienti con malattie gravi, incluso il volontariato. Consulta l'organizzazione ufficiale.",
                "connection": "Qualsiasi sostegno o donazione avviene direttamente presso l'organizzazione, non tramite DLKT."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-blood-donation-global",
        "readingEditions": {
            "fr": {
                "topic": "Don de sang bénévole",
                "title": "Comment se renseigner sur le don de sang ?",
                "explanation": "Pour la Journée mondiale du donneur de sang 2026, l’Organisation mondiale de la Santé explique l’importance du don volontaire. Un service de transfusion reconnu près de chez vous pourra vous informer sur les conditions à remplir.",
                "connection": "Vérifiez votre admissibilité et les possibilités de rendez-vous directement auprès du service local."
            },
            "ar": {
                "topic": "التبرع الطوعي بالدم",
                "title": "تعرف على التبرع بالدم",
                "explanation": "توضح حملة منظمة الصحة العالمية لليوم العالمي للمتبرعين بالدم لعام 2026 أهمية التبرع الطوعي. اسأل خدمات الدم المحلية المعترف بها عن شروط الأهلية.",
                "connection": "لا تؤكد هذه البطاقة أهليتك أو وجود موعد. تحقق من الشروط لدى خدمة الدم المحلية."
            },
            "bn": {
                "topic": "স্বেচ্ছায় রক্তদান",
                "title": "রক্তদান সম্পর্কে জানুন",
                "explanation": "বিশ্ব স্বাস্থ্য সংস্থার ২০২৬ সালের বিশ্ব রক্তদাতা দিবসের প্রচারাভিযান স্বেচ্ছায় রক্তদানের গুরুত্ব তুলে ধরে। যোগ্যতার শর্ত জানতে স্বীকৃত স্থানীয় রক্তদানের কেন্দ্রে যোগাযোগ করুন।",
                "connection": "এই কার্ড যোগ্যতা বা অ্যাপয়েন্টমেন্টের নিশ্চয়তা দেয় না। স্থানীয় রক্তদান কেন্দ্র থেকে শর্ত জেনে নিন।"
            },
            "de": {
                "topic": "Freiwillige Blutspende",
                "title": "Informiere dich über die Blutspende",
                "explanation": "Die WHO erläutert in ihrer Kampagne zum Weltblutspendetag 2026, warum freiwillige Blutspenden wichtig sind. Anerkannte Blutspendedienste vor Ort informieren über die Voraussetzungen.",
                "connection": "Diese Karte bestätigt weder deine Spendetauglichkeit noch einen Termin. Kläre die Voraussetzungen mit deinem Blutspendedienst."
            },
            "es": {
                "topic": "Donación voluntaria de sangre",
                "title": "Infórmate sobre la donación de sangre",
                "explanation": "La campaña de la OMS por el Día Mundial del Donante de Sangre de 2026 explica la importancia de la donación voluntaria. Los servicios locales reconocidos pueden informarte sobre los requisitos.",
                "connection": "Esta ficha no confirma que puedas donar ni que tengas cita. Consulta los requisitos con tu servicio de donación."
            },
            "fa": {
                "topic": "اهدای داوطلبانه خون",
                "title": "درباره اهدای خون بیشتر بدانید",
                "explanation": "کارزار سازمان جهانی بهداشت برای روز جهانی اهداکنندگان خون سال ۲۰۲۶ اهمیت اهدای داوطلبانه را توضیح می‌دهد. شرایط اهدا را از مراکز معتبر محلی بپرسید.",
                "connection": "این کارت به معنای تأیید صلاحیت یا رزرو نوبت نیست. شرایط را با مرکز خون محل تأیید کنید."
            },
            "fil": {
                "topic": "Kusang pagbibigay ng dugo",
                "title": "Alamin ang tungkol sa pagbibigay ng dugo",
                "explanation": "Ipinaliliwanag ng kampanya ng WHO para sa World Blood Donor Day 2026 ang halaga ng kusang pagbibigay ng dugo. Magtanong sa kinikilalang lokal na serbisyo ng dugo tungkol sa mga kundisyon.",
                "connection": "Hindi kumpirmasyon ng pagiging kuwalipikado o ng appointment ang card na ito. Tiyakin ang mga kailangan sa lokal na serbisyo ng dugo."
            },
            "he": {
                "topic": "תרומת דם בהתנדבות",
                "title": "כדאי להכיר את האפשרות לתרום דם",
                "explanation": "קמפיין ארגון הבריאות העולמי ליום תורם הדם העולמי 2026 מסביר את חשיבות התרומה מרצון. אפשר לברר את תנאי ההתאמה בשירותי דם מקומיים מוכרים.",
                "connection": "הכרטיס אינו מאשר התאמה או תור. יש לוודא את הדרישות עם שירות הדם המקומי."
            },
            "hi": {
                "topic": "स्वैच्छिक रक्तदान",
                "title": "रक्तदान के बारे में जानें",
                "explanation": "विश्व स्वास्थ्य संगठन का विश्व रक्तदाता दिवस 2026 अभियान स्वैच्छिक रक्तदान का महत्व बताता है। पात्रता जानने के लिए मान्यता प्राप्त स्थानीय रक्त सेवा से संपर्क करें।",
                "connection": "यह कार्ड पात्रता या अपॉइंटमेंट की पुष्टि नहीं करता। शर्तें अपनी स्थानीय रक्त सेवा से जाँचें।"
            },
            "id": {
                "topic": "Donor darah sukarela",
                "title": "Kenali donor darah",
                "explanation": "Kampanye WHO untuk Hari Donor Darah Sedunia 2026 menjelaskan pentingnya donor darah sukarela. Hubungi layanan darah setempat yang diakui untuk mengetahui syarat donor.",
                "connection": "Kartu ini tidak menyatakan Anda memenuhi syarat atau sudah memiliki jadwal. Pastikan persyaratan pada layanan darah setempat."
            },
            "ja": {
                "topic": "自発的な献血",
                "title": "献血について知ろう",
                "explanation": "世界保健機関は2026年の世界献血者デーのキャンペーンで自発的な献血の大切さを伝えています。献血できる条件は、地域の公認の献血窓口に相談してください。",
                "connection": "このカードで献血の可否や予約は確定しません。条件を地域の献血窓口で確認してください。"
            },
            "ko": {
                "topic": "자발적 헌혈",
                "title": "헌혈에 대해 알아보기",
                "explanation": "세계보건기구의 2026년 세계 헌혈자의 날 캠페인은 자발적 헌혈의 중요성을 설명합니다. 헌혈 자격은 지역의 공인 혈액기관에 문의하세요.",
                "connection": "이 카드로 헌혈 자격이나 예약이 확정되지는 않습니다. 필요한 조건을 지역 혈액기관에 확인하세요."
            },
            "ms": {
                "topic": "Pendermaan darah secara sukarela",
                "title": "Kenali pendermaan darah",
                "explanation": "Kempen WHO bagi Hari Penderma Darah Sedunia 2026 menerangkan kepentingan pendermaan darah secara sukarela. Semak kelayakan dengan perkhidmatan darah tempatan yang diiktiraf.",
                "connection": "Kad ini tidak mengesahkan kelayakan atau janji temu. Sahkan syarat dengan perkhidmatan darah tempatan."
            },
            "nl": {
                "topic": "Vrijwillige bloeddonatie",
                "title": "Lees meer over bloed geven",
                "explanation": "De WHO-campagne voor Wereldbloeddonordag 2026 legt uit waarom vrijwillige bloeddonatie belangrijk is. Erkende lokale bloedbanken geven informatie over de voorwaarden.",
                "connection": "Deze kaart bevestigt geen geschiktheid of afspraak. Controleer de voorwaarden bij je bloedbank."
            },
            "pl": {
                "topic": "Honorowe krwiodawstwo",
                "title": "Dowiedz się więcej o oddawaniu krwi",
                "explanation": "Kampania WHO na Światowy Dzień Krwiodawcy 2026 wyjaśnia znaczenie dobrowolnego oddawania krwi. O kryteria zapytaj w uznanym lokalnym centrum krwiodawstwa.",
                "connection": "Ta karta nie potwierdza kwalifikacji ani terminu wizyty. Sprawdź wymagania w swoim centrum."
            },
            "pt": {
                "topic": "Dádiva voluntária de sangue",
                "title": "Informa-te sobre a dádiva de sangue",
                "explanation": "A campanha da OMS para o Dia Mundial do Dador de Sangue de 2026 explica a importância da dádiva voluntária. Consulta serviços locais reconhecidos para saber quem pode dar sangue.",
                "connection": "Esta ficha não confirma a tua elegibilidade nem uma marcação. Confirma os requisitos com o serviço de sangue local."
            },
            "ru": {
                "topic": "Добровольное донорство крови",
                "title": "Узнайте больше о донорстве крови",
                "explanation": "Кампания ВОЗ ко Всемирному дню донора крови 2026 года объясняет значение добровольного донорства. Об условиях допуска расскажут признанные местные службы крови.",
                "connection": "Эта карточка не подтверждает допуск к сдаче крови или запись. Уточните требования в местной службе крови."
            },
            "sw": {
                "topic": "Uchangiaji damu kwa hiari",
                "title": "Jifunze kuhusu kuchangia damu",
                "explanation": "Kampeni ya Shirika la Afya Duniani ya Siku ya Wachangia Damu Duniani 2026 inaeleza umuhimu wa kuchangia damu kwa hiari. Uliza huduma za damu zinazotambuliwa katika eneo lako kuhusu masharti.",
                "connection": "Kadi hii haithibitishi kuwa unastahili au kwamba una miadi. Hakikisha masharti kwa kuwasiliana na huduma ya damu ya eneo lako."
            },
            "ta": {
                "topic": "தன்னார்வ ரத்த தானம்",
                "title": "ரத்த தானம் பற்றி அறிந்துகொள்ளுங்கள்",
                "explanation": "2026 உலக ரத்த தானம் செய்வோர் தினத்துக்கான உலக சுகாதார நிறுவனத்தின் பிரசாரம் தன்னார்வ ரத்த தானத்தின் முக்கியத்துவத்தை விளக்குகிறது. தகுதி பற்றி அங்கீகரிக்கப்பட்ட உள்ளூர் ரத்த சேவையிடம் கேளுங்கள்.",
                "connection": "இந்த அட்டை தகுதியையோ முன்பதிவையோ உறுதிப்படுத்தாது. நிபந்தனைகளை உள்ளூர் ரத்த சேவையிடம் சரிபாருங்கள்."
            },
            "te": {
                "topic": "స్వచ్ఛంద రక్తదానం",
                "title": "రక్తదానం గురించి తెలుసుకోండి",
                "explanation": "2026 ప్రపంచ రక్తదాతల దినోత్సవం కోసం ప్రపంచ ఆరోగ్య సంస్థ చేపట్టిన ప్రచారం స్వచ్ఛంద రక్తదానం ప్రాముఖ్యతను వివరిస్తుంది. అర్హత గురించి గుర్తింపు పొందిన స్థానిక రక్త సేవలను అడగండి.",
                "connection": "ఈ కార్డు అర్హతను లేదా అపాయింట్‌మెంట్‌ను నిర్ధారించదు. స్థానిక రక్త సేవ వద్ద నిబంధనలు తెలుసుకోండి."
            },
            "th": {
                "topic": "การบริจาคโลหิตโดยสมัครใจ",
                "title": "ทำความรู้จักกับการบริจาคโลหิต",
                "explanation": "การรณรงค์วันผู้บริจาคโลหิตโลกปี 2026 ขององค์การอนามัยโลกอธิบายความสำคัญของการบริจาคโดยสมัครใจ สอบถามเกณฑ์ผู้บริจาคได้ที่หน่วยบริการโลหิตในพื้นที่ที่ได้รับการรับรอง",
                "connection": "การ์ดนี้ไม่ยืนยันคุณสมบัติหรือนัดหมาย โปรดตรวจสอบข้อกำหนดกับหน่วยบริการโลหิตในพื้นที่"
            },
            "tr": {
                "topic": "Gönüllü kan bağışı",
                "title": "Kan bağışı hakkında bilgi edin",
                "explanation": "Dünya Sağlık Örgütünün 2026 Dünya Kan Bağışçıları Günü kampanyası gönüllü bağışın önemini anlatıyor. Uygunluk koşullarını öğrenmek için tanınmış yerel kan merkezlerine danış.",
                "connection": "Bu kart uygunluğunu veya randevunu doğrulamaz. Koşulları yerel kan merkeziyle teyit et."
            },
            "uk": {
                "topic": "Добровільне донорство крові",
                "title": "Дізнайтеся більше про донорство крові",
                "explanation": "Кампанія ВООЗ до Всесвітнього дня донора крові 2026 року пояснює значення добровільного донорства. Про умови допуску запитайте у визнаній місцевій службі крові.",
                "connection": "Ця картка не підтверджує допуску чи запису. Уточніть вимоги в місцевій службі крові."
            },
            "ur": {
                "topic": "رضاکارانہ خون کا عطیہ",
                "title": "خون عطیہ کرنے کے بارے میں جانیں",
                "explanation": "عالمی ادارۂ صحت کی 2026 کے عالمی یوم عطیہ کنندگان خون کی مہم رضاکارانہ عطیے کی اہمیت بتاتی ہے۔ اہلیت جاننے کے لیے مستند مقامی بلڈ سروس سے رابطہ کریں۔",
                "connection": "یہ کارڈ اہلیت یا کسی طے شدہ وقت کی تصدیق نہیں کرتا۔ شرائط مقامی بلڈ سروس سے معلوم کریں۔"
            },
            "vi": {
                "topic": "Hiến máu tình nguyện",
                "title": "Tìm hiểu về hiến máu",
                "explanation": "Chiến dịch Ngày Quốc tế Người hiến máu 2026 của WHO giải thích tầm quan trọng của hiến máu tình nguyện. Hỏi cơ sở hiến máu được công nhận tại địa phương về điều kiện tham gia.",
                "connection": "Thẻ này không xác nhận bạn đủ điều kiện hoặc đã có lịch hẹn. Hãy kiểm tra yêu cầu với cơ sở hiến máu địa phương."
            },
            "zh-Hans": {
                "topic": "自愿献血",
                "title": "了解自愿献血",
                "explanation": "世界卫生组织在 2026 年世界献血者日活动中介绍了自愿献血的重要性。想了解献血条件，请咨询当地获认可的采供血机构。",
                "connection": "本卡片不代表你符合献血条件或已预约。请向当地血液服务机构确认要求。"
            },
            "zh-Hant": {
                "topic": "自願捐血",
                "title": "認識自願捐血",
                "explanation": "世界衛生組織在 2026 年世界捐血者日活動中說明自願捐血的重要性。想了解捐血資格，可洽詢當地獲認可的捐血機構。",
                "connection": "這張卡片無法確認你符合捐血資格或已完成預約。請向當地捐血機構確認條件。"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Voluntary blood donation",
            "ro": "Donare voluntara de sange",
            "it": "Donazione volontaria di sangue"
        },
        "source": {
            "publisher": "World Health Organization",
            "url": "https://www.who.int/campaigns/world-blood-donor-day/2026"
        },
        "copy": {
            "en": {
                "title": "One simple way to help: learn about blood donation.",
                "explanation": "The World Health Organization's 2026 World Blood Donor Day campaign explains the importance of voluntary blood donation. Look up recognised local services if you want to learn about eligibility.",
                "connection": "Do not assume eligibility or an active appointment from this card. Confirm requirements with your local blood service."
            },
            "ro": {
                "title": "Un gest cu impact: intereseaza-te despre donarea de sange.",
                "explanation": "Campania OMS pentru Ziua Mondiala a Donatorului de Sange 2026 explica de ce conteaza donarea voluntara. Verifica serviciile autorizate din zona ta.",
                "connection": "Eligibilitatea si disponibilitatea se confirma la centrul local de transfuzie. Acesta este un mesaj de informare, nu o programare."
            },
            "it": {
                "title": "Un gesto utile: informati sulla donazione del sangue.",
                "explanation": "La campagna OMS 2026 spiega l'importanza della donazione volontaria. Rivolgiti ai servizi riconosciuti nella tua zona.",
                "connection": "Requisiti e disponibilita vanno confermati presso i servizi locali. Non e una prenotazione."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "dlkt-useful-offline-map",
        "readingEditions": {
            "fr": {
                "topic": "Navigation hors connexion",
                "title": "Téléchargez votre carte avant de perdre le réseau.",
                "explanation": "Google Maps permet de télécharger certaines zones. La disponibilité varie. Hors connexion, les itinéraires à pied, à vélo et en transports en commun, ainsi que le trafic en temps réel, sont indisponibles.",
                "connection": "Tant que vous êtes en ligne, téléchargez une zone qui couvre tout le trajet."
            },
            "ar": {
                "topic": "الملاحة دون إنترنت",
                "title": "احفظ الخريطة قبل انقطاع الاتصال",
                "explanation": "تتيح خرائط Google تنزيل بعض المناطق حسب توفرها. دون إنترنت لا تتوفر اتجاهات المشي والدراجات والنقل العام ولا معلومات المرور المباشرة.",
                "connection": "نزّل منطقة تشمل مسارك كاملا وأنت متصل بالإنترنت."
            },
            "bn": {
                "topic": "অফলাইনে পথনির্দেশ",
                "title": "সিগন্যাল হারানোর আগেই মানচিত্র রাখুন",
                "explanation": "Google Maps-এ সুবিধাটি থাকলে এলাকার মানচিত্র ডাউনলোড করা যায়। ইন্টারনেট ছাড়া হাঁটা, সাইকেল বা গণপরিবহনের পথনির্দেশ এবং সরাসরি যানজটের তথ্য পাওয়া যায় না।",
                "connection": "ইন্টারনেট থাকতেই পুরো পথটি ধরে এমন এলাকার মানচিত্র ডাউনলোড করুন।"
            },
            "de": {
                "topic": "Offline-Navigation",
                "title": "Speichere die Karte, solange du Empfang hast",
                "explanation": "In Google Maps kannst du je nach Verfügbarkeit Gebiete herunterladen. Ohne Internet fehlen Routen zu Fuß, mit dem Rad und mit öffentlichen Verkehrsmitteln sowie aktuelle Verkehrsdaten.",
                "connection": "Lade bei bestehender Verbindung ein Gebiet herunter, das die gesamte Strecke abdeckt."
            },
            "es": {
                "topic": "Navegación sin conexión",
                "title": "Guarda el mapa antes de perder la señal",
                "explanation": "Google Maps permite descargar zonas según la disponibilidad. Sin conexión no hay rutas a pie, en bicicleta ni en transporte público, ni datos de tráfico en directo.",
                "connection": "Con conexión, descarga una zona que cubra todo el trayecto."
            },
            "fa": {
                "topic": "مسیریابی آفلاین",
                "title": "پیش از قطع سیگنال نقشه را ذخیره کنید",
                "explanation": "در Google Maps می‌توان نقشه مناطق پشتیبانی‌شده را دانلود کرد. بدون اینترنت مسیر پیاده، دوچرخه و حمل‌ونقل عمومی و نیز اطلاعات لحظه‌ای ترافیک در دسترس نیست.",
                "connection": "تا زمانی که متصل هستید، محدوده‌ای را دانلود کنید که کل مسیر را پوشش دهد."
            },
            "fil": {
                "topic": "Paggamit ng mapa nang offline",
                "title": "I-save ang mapa bago mawalan ng signal",
                "explanation": "Sa Google Maps, puwedeng i-download ang mga lugar na suportado. Kapag walang internet, walang direksiyon para sa paglalakad, pagbibisikleta o pampublikong sasakyan, at walang live na impormasyon sa trapiko.",
                "connection": "Habang konektado, i-download ang lugar na sakop ang buong ruta."
            },
            "he": {
                "topic": "ניווט ללא חיבור",
                "title": "כדאי לשמור את המפה לפני שמאבדים קליטה",
                "explanation": "במפות Google אפשר להוריד אזורים לפי זמינות. ללא אינטרנט אין מסלולי הליכה, רכיבה באופניים ותחבורה ציבורית או עדכוני תנועה בזמן אמת.",
                "connection": "בזמן החיבור כדאי להוריד אזור שמכסה את כל המסלול."
            },
            "hi": {
                "topic": "ऑफ़लाइन रास्ता ढूँढना",
                "title": "सिग्नल जाने से पहले नक्शा सहेजें",
                "explanation": "Google Maps में सुविधा उपलब्ध होने पर क्षेत्र का नक्शा डाउनलोड कर सकते हैं। इंटरनेट के बिना पैदल, साइकिल और सार्वजनिक परिवहन के रास्ते तथा यातायात की ताज़ा जानकारी उपलब्ध नहीं होती।",
                "connection": "इंटरनेट उपलब्ध रहते अपने पूरे रास्ते का नक्शा डाउनलोड करें।"
            },
            "id": {
                "topic": "Navigasi luring",
                "title": "Unduh peta sebelum kehilangan sinyal",
                "explanation": "Google Maps memungkinkan Anda mengunduh peta wilayah yang tersedia. Tanpa internet, petunjuk arah berjalan kaki, bersepeda dan naik angkutan umum serta informasi lalu lintas langsung tidak tersedia.",
                "connection": "Saat masih terhubung, unduh wilayah yang mencakup seluruh rute."
            },
            "ja": {
                "topic": "オフラインのナビ",
                "title": "電波が届くうちに地図を保存",
                "explanation": "Google マップでは対応地域の地図をダウンロードできます。オフラインでは徒歩、自転車、公共交通機関の経路案内とリアルタイムの交通情報は使えません。",
                "connection": "接続できるうちに、行程全体を含む範囲をダウンロードしましょう。"
            },
            "ko": {
                "topic": "오프라인 길찾기",
                "title": "신호가 끊기기 전에 지도를 저장하세요",
                "explanation": "Google 지도에서는 지원 지역의 지도를 내려받을 수 있습니다. 인터넷 연결 없이는 도보, 자전거, 대중교통 경로와 실시간 교통 정보를 볼 수 없습니다.",
                "connection": "인터넷에 연결되어 있을 때 전체 경로가 포함된 지역을 내려받으세요."
            },
            "ms": {
                "topic": "Navigasi luar talian",
                "title": "Simpan peta sebelum hilang isyarat",
                "explanation": "Google Maps membolehkan anda memuat turun kawasan yang tersedia. Tanpa internet, arah untuk berjalan kaki, berbasikal dan pengangkutan awam serta maklumat trafik langsung tidak tersedia.",
                "connection": "Muat turun kawasan yang meliputi seluruh laluan semasa masih dalam talian."
            },
            "nl": {
                "topic": "Offline navigeren",
                "title": "Sla de kaart op voordat je het bereik verliest",
                "explanation": "Met Google Maps kun je gebieden downloaden als ze beschikbaar zijn. Zonder internet ontbreken routes te voet, met de fiets en met het openbaar vervoer, en actuele verkeersinformatie.",
                "connection": "Download met internetverbinding een gebied dat je hele route omvat."
            },
            "pl": {
                "topic": "Nawigacja offline",
                "title": "Pobierz mapę, zanim stracisz zasięg",
                "explanation": "Mapy Google pozwalają pobrać wybrane obszary, jeśli są dostępne. Bez internetu nie działają trasy piesze, rowerowe i komunikacji publicznej ani informacje o ruchu na żywo.",
                "connection": "Mając połączenie, pobierz obszar obejmujący całą trasę."
            },
            "pt": {
                "topic": "Navegação sem ligação",
                "title": "Guarda o mapa antes de perderes o sinal",
                "explanation": "O Google Maps permite descarregar áreas, consoante a disponibilidade. Sem internet não há percursos a pé, de bicicleta ou de transportes públicos, nem trânsito em tempo real.",
                "connection": "Com ligação à internet, descarrega a área de todo o percurso."
            },
            "ru": {
                "topic": "Навигация без интернета",
                "title": "Скачайте карту, пока есть связь",
                "explanation": "Google Карты позволяют скачивать карты доступных районов. Без интернета недоступны пешие и велосипедные маршруты, маршруты общественного транспорта и данные о пробках в реальном времени.",
                "connection": "Пока есть связь, скачайте карту, охватывающую весь маршрут."
            },
            "sw": {
                "topic": "Ramani bila intaneti",
                "title": "Hifadhi ramani kabla ya kupoteza mtandao",
                "explanation": "Google Maps hukuruhusu kupakua ramani za maeneo yanayotumika. Bila intaneti hakuna maelekezo ya kutembea, kuendesha baiskeli au kutumia usafiri wa umma, wala taarifa za moja kwa moja za hali ya barabarani.",
                "connection": "Ukiwa mtandaoni, pakua eneo linalojumuisha njia yako yote."
            },
            "ta": {
                "topic": "இணையமில்லா வழிகாட்டல்",
                "title": "சிக்னல் போகும் முன் வரைபடத்தைச் சேமியுங்கள்",
                "explanation": "வசதி உள்ள பகுதிகளின் வரைபடங்களை Google Maps மூலம் பதிவிறக்கலாம். இணையமின்றி நடை, மிதிவண்டி, பொதுப் போக்குவரத்து வழித்தடங்களும் நேரடி போக்குவரத்து விவரங்களும் கிடைக்காது.",
                "connection": "இணைய இணைப்பு இருக்கும்போதே முழுப் பயணப் பாதையையும் உள்ளடக்கிய பகுதியைப் பதிவிறக்குங்கள்."
            },
            "te": {
                "topic": "ఆఫ్‌లైన్ దారుల సూచన",
                "title": "సిగ్నల్ పోకముందే మ్యాప్‌ను దాచుకోండి",
                "explanation": "Google Mapsలో సదుపాయం ఉన్న ప్రాంతాల మ్యాప్‌లు డౌన్‌లోడ్ చేయవచ్చు. ఇంటర్నెట్ లేకుండా నడక, సైకిల్, ప్రజా రవాణా మార్గాల సూచనలు, ప్రత్యక్ష ట్రాఫిక్ వివరాలు అందుబాటులో ఉండవు.",
                "connection": "ఇంటర్నెట్ ఉన్నప్పుడే ప్రయాణ మార్గమంతా ఉండే ప్రాంతాన్ని డౌన్‌లోడ్ చేయండి."
            },
            "th": {
                "topic": "การนำทางออฟไลน์",
                "title": "เก็บแผนที่ไว้ก่อนสัญญาณหาย",
                "explanation": "Google Maps ให้ดาวน์โหลดแผนที่ของพื้นที่ที่รองรับ เมื่อไม่มีอินเทอร์เน็ตจะใช้เส้นทางเดินเท้า จักรยาน ขนส่งสาธารณะ และข้อมูลจราจรแบบเรียลไทม์ไม่ได้",
                "connection": "ขณะยังเชื่อมต่อ ให้ดาวน์โหลดพื้นที่ที่ครอบคลุมตลอดเส้นทาง"
            },
            "tr": {
                "topic": "Çevrimdışı yol tarifi",
                "title": "Sinyal kaybolmadan haritayı indir",
                "explanation": "Google Haritalar desteklenen bölgeleri indirmeni sağlar. İnternet yokken yürüyüş, bisiklet ve toplu taşıma tarifleri ile canlı trafik bilgisi kullanılamaz.",
                "connection": "Bağlantın varken rotanın tamamını kapsayan bölgeyi indir."
            },
            "uk": {
                "topic": "Навігація без інтернету",
                "title": "Завантажте карту, поки є зв’язок",
                "explanation": "Карти Google дозволяють завантажувати доступні ділянки. Без інтернету немає піших, велосипедних і транспортних маршрутів та інформації про затори в реальному часі.",
                "connection": "Маючи зв’язок, завантажте ділянку, яка охоплює весь маршрут."
            },
            "ur": {
                "topic": "آف لائن راستہ تلاش کرنا",
                "title": "سگنل ختم ہونے سے پہلے نقشہ محفوظ کریں",
                "explanation": "Google Maps میں دستیاب علاقوں کے نقشے ڈاؤن لوڈ کیے جا سکتے ہیں۔ انٹرنیٹ کے بغیر پیدل، سائیکل اور پبلک ٹرانسپورٹ کے راستے اور ٹریفک کی براہ راست معلومات نہیں ملتیں۔",
                "connection": "انٹرنیٹ موجود ہو تو پورے راستے کا علاقہ ڈاؤن لوڈ کریں۔"
            },
            "vi": {
                "topic": "Chỉ đường ngoại tuyến",
                "title": "Lưu bản đồ trước khi mất sóng",
                "explanation": "Google Maps cho phép tải bản đồ các khu vực được hỗ trợ. Khi không có internet, bạn không xem được chỉ đường đi bộ, xe đạp, phương tiện công cộng hay giao thông theo thời gian thực.",
                "connection": "Khi còn mạng, tải khu vực bao phủ toàn bộ lộ trình."
            },
            "zh-Hans": {
                "topic": "离线导航",
                "title": "趁有网络，先下载地图",
                "explanation": "在支持的地区，Google 地图允许下载区域地图。离线时无法获取步行、骑行、公共交通路线或实时路况。",
                "connection": "联网时，下载覆盖整个行程的区域。"
            },
            "zh-Hant": {
                "topic": "離線導航",
                "title": "趁有網路時先下載地圖",
                "explanation": "Google 地圖可下載支援地區的地圖。離線時無法取得步行、自行車、大眾運輸路線及即時路況。",
                "connection": "連線時，下載涵蓋整段行程的區域。"
            }
        },
        "format": "useful",
        "category": "10000000",
        "topic": {
            "en": "Offline navigation",
            "ro": "Navigatie offline",
            "it": "Navigazione offline"
        },
        "source": {
            "publisher": "Google Maps Help",
            "url": "https://support.google.com/maps/answer/6291838/"
        },
        "copy": {
            "ro": {
                "title": "Salveaza harta inainte sa ramai fara semnal",
                "explanation": "Google Maps permite descarcarea unor zone pentru utilizare offline. Disponibilitatea variaza; fara internet nu ai indicatii pentru mers pe jos, bicicleta sau transport public si nici trafic in timp real.",
                "connection": "Descarca zona intregului traseu cat esti conectat."
            },
            "en": {
                "title": "Save the map before losing your signal",
                "explanation": "Google Maps lets you download areas for offline use. Availability varies; without internet, walking, cycling and public transport directions are unavailable, along with live traffic.",
                "connection": "Download the area covering your entire route while connected."
            },
            "it": {
                "title": "Salva la mappa prima di perdere il segnale",
                "explanation": "Google Maps permette di scaricare aree da usare offline. La disponibilità varia; senza internet mancano le indicazioni a piedi, in bici e con mezzi pubblici, oltre al traffico in tempo reale.",
                "connection": "Scarica l'area dell'intero percorso mentre sei connesso."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-useful-email-second-step",
        "readingEditions": {
            "fr": {
                "topic": "Sécurité des comptes",
                "title": "Activez la validation en deux étapes pour votre messagerie.",
                "explanation": "La validation en deux étapes rend l’accès à votre compte plus difficile même si quelqu’un vole votre mot de passe. Vérifiez vos paramètres de sécurité et conservez les codes de secours en lieu sûr si votre service en fournit.",
                "connection": "Commencez par l’adresse qui vous sert à récupérer l’accès à vos autres comptes."
            },
            "ar": {
                "topic": "أمان الحساب",
                "title": "أضف خطوة ثانية لتسجيل الدخول إلى بريدك",
                "explanation": "يصعّب التحقق بخطوتين الاختراق حتى عند سرقة كلمة المرور. راجع إعدادات الأمان واحفظ الرموز الاحتياطية في مكان آمن إذا قدمتها الخدمة.",
                "connection": "ابدأ بالبريد الذي تستخدمه لاسترداد حساباتك الأخرى."
            },
            "bn": {
                "topic": "অ্যাকাউন্টের নিরাপত্তা",
                "title": "ইমেইলে ঢোকার সময় দ্বিতীয় ধাপ যোগ করুন",
                "explanation": "দুই ধাপের যাচাই পাসওয়ার্ড চুরি হলেও অনুপ্রবেশ কঠিন করে। নিরাপত্তা সেটিংস দেখুন। সেবাটি ব্যাকআপ কোড দিলে সেগুলো নিরাপদে রাখুন।",
                "connection": "অন্য অ্যাকাউন্ট পুনরুদ্ধারে যে ইমেইল ব্যবহার করেন, সেটি দিয়ে শুরু করুন।"
            },
            "de": {
                "topic": "Kontosicherheit",
                "title": "Schütze dein E-Mail-Konto mit einem zweiten Anmeldeschritt",
                "explanation": "Die Bestätigung in zwei Schritten erschwert den Zugriff selbst bei gestohlenem Passwort. Prüfe die Sicherheitseinstellungen und verwahre Ersatzcodes sicher, falls dein Anbieter welche ausgibt.",
                "connection": "Beginne mit dem E-Mail-Konto, über das du andere Konten wiederherstellst."
            },
            "es": {
                "topic": "Seguridad de las cuentas",
                "title": "Añade un segundo paso al inicio de sesión de tu correo",
                "explanation": "La verificación en dos pasos dificulta el acceso ajeno incluso si alguien roba tu contraseña. Revisa la configuración de seguridad y guarda en un lugar seguro los códigos de respaldo si el servicio los ofrece.",
                "connection": "Empieza por el correo con el que recuperas tus otras cuentas."
            },
            "fa": {
                "topic": "امنیت حساب",
                "title": "ورود به ایمیل را دومرحله‌ای کنید",
                "explanation": "تأیید دومرحله‌ای حتی با سرقت گذرواژه، نفوذ را دشوارتر می‌کند. تنظیمات امنیتی را بررسی کنید و اگر سرویس کد پشتیبان می‌دهد، آن را در جای امن نگه دارید.",
                "connection": "از ایمیلی شروع کنید که برای بازیابی دیگر حساب‌ها به کار می‌برید."
            },
            "fil": {
                "topic": "Seguridad ng account",
                "title": "Magdagdag ng ikalawang hakbang sa pag-sign in sa email",
                "explanation": "Mas mahirap pasukin ang account na may dalawang hakbang sa pag-verify kahit manakaw ang password. Suriin ang mga setting at itago sa ligtas na lugar ang mga backup code kung ibinibigay ng serbisyo.",
                "connection": "Magsimula sa email na ginagamit sa pagbawi ng iba mong account."
            },
            "he": {
                "topic": "אבטחת חשבונות",
                "title": "הוסיפו שלב שני לכניסה לדוא״ל",
                "explanation": "אימות דו־שלבי מקשה על פריצה גם כשהסיסמה נגנבת. בדקו את הגדרות האבטחה ושמרו קודי גיבוי במקום בטוח, אם השירות מספק אותם.",
                "connection": "התחילו בכתובת הדוא״ל המשמשת לשחזור החשבונות האחרים שלכם."
            },
            "hi": {
                "topic": "खाते की सुरक्षा",
                "title": "ईमेल में साइन इन करने का दूसरा चरण जोड़ें",
                "explanation": "दो चरणों वाली पुष्टि पासवर्ड चोरी होने पर भी घुसपैठ कठिन बनाती है। सुरक्षा सेटिंग देखें और सेवा से बैकअप कोड मिलें तो उन्हें सुरक्षित रखें।",
                "connection": "उस ईमेल से शुरू करें जिससे आप अपने दूसरे खाते वापस पाते हैं।"
            },
            "id": {
                "topic": "Keamanan akun",
                "title": "Tambahkan langkah kedua saat masuk ke email",
                "explanation": "Verifikasi dua langkah mempersulit penyusupan meski kata sandi dicuri. Periksa pengaturan keamanan dan simpan kode cadangan dengan aman bila layanan menyediakannya.",
                "connection": "Mulailah dengan email yang digunakan untuk memulihkan akun lain."
            },
            "ja": {
                "topic": "アカウントの安全対策",
                "title": "メールのログインにもう一段階の確認を",
                "explanation": "2 段階認証を使うと、パスワードが盗まれても侵入されにくくなります。セキュリティ設定を確認し、バックアップコードがある場合は安全に保管してください。",
                "connection": "まずは、ほかのアカウントの復旧に使うメールから始めましょう。"
            },
            "ko": {
                "topic": "계정 보안",
                "title": "이메일 로그인에 두 번째 인증 단계를 추가하세요",
                "explanation": "2단계 인증은 비밀번호를 도난당해도 침입을 어렵게 합니다. 보안 설정을 확인하고 서비스에서 백업 코드를 제공하면 안전하게 보관하세요.",
                "connection": "다른 계정을 복구할 때 쓰는 이메일부터 설정하세요."
            },
            "ms": {
                "topic": "Keselamatan akaun",
                "title": "Tambah langkah kedua semasa log masuk ke e-mel",
                "explanation": "Pengesahan dua langkah menyukarkan pencerobohan walaupun kata laluan dicuri. Semak tetapan keselamatan dan simpan kod sandaran dengan selamat jika dibekalkan.",
                "connection": "Mulakan dengan e-mel yang digunakan untuk memulihkan akaun lain."
            },
            "nl": {
                "topic": "Accountbeveiliging",
                "title": "Voeg een tweede stap toe aan het inloggen op je e-mail",
                "explanation": "Tweestapsverificatie bemoeilijkt inbraak, zelfs als je wachtwoord is gestolen. Controleer de beveiligingsinstellingen en bewaar eventuele back-upcodes veilig.",
                "connection": "Begin met de mailbox waarmee je je andere accounts herstelt."
            },
            "pl": {
                "topic": "Bezpieczeństwo konta",
                "title": "Dodaj drugi etap logowania do poczty",
                "explanation": "Weryfikacja dwuetapowa utrudnia włamanie nawet po kradzieży hasła. Sprawdź ustawienia zabezpieczeń i bezpiecznie przechowuj kody zapasowe, jeśli usługa je udostępnia.",
                "connection": "Zacznij od poczty służącej do odzyskiwania innych kont."
            },
            "pt": {
                "topic": "Segurança das contas",
                "title": "Acrescenta um segundo passo ao acesso ao teu email",
                "explanation": "A verificação em dois passos dificulta a intrusão mesmo que a palavra-passe seja roubada. Revê as definições de segurança e guarda os códigos de reserva em segurança se o serviço os fornecer.",
                "connection": "Começa pelo email que usas para recuperar as outras contas."
            },
            "ru": {
                "topic": "Безопасность аккаунта",
                "title": "Добавьте второй этап входа в почту",
                "explanation": "Двухэтапная проверка затрудняет взлом даже при краже пароля. Проверьте настройки безопасности и надёжно сохраните резервные коды, если сервис их выдаёт.",
                "connection": "Начните с почты, через которую восстанавливаете другие аккаунты."
            },
            "sw": {
                "topic": "Usalama wa akaunti",
                "title": "Ongeza hatua ya pili ya kuingia kwenye barua pepe",
                "explanation": "Uthibitishaji wa hatua mbili hufanya uvamizi kuwa mgumu zaidi hata nenosiri likiibiwa. Kagua mipangilio ya usalama na hifadhi misimbo ya akiba kwa usalama ikiwa huduma inaitoa.",
                "connection": "Anza na barua pepe unayotumia kurejesha akaunti nyingine."
            },
            "ta": {
                "topic": "கணக்குப் பாதுகாப்பு",
                "title": "மின்னஞ்சல் உள்நுழைவுக்கு இரண்டாவது படியைச் சேருங்கள்",
                "explanation": "கடவுச்சொல் திருடப்பட்டாலும் இருபடிச் சரிபார்ப்பு அத்துமீறி நுழைவதைக் கடினமாக்கும். பாதுகாப்பு அமைப்புகளைப் பாருங்கள். சேவை வழங்கும் மாற்றுக் குறியீடுகளைப் பாதுகாப்பாக வையுங்கள்.",
                "connection": "மற்ற கணக்குகளை மீட்கப் பயன்படுத்தும் மின்னஞ்சலில் தொடங்குங்கள்."
            },
            "te": {
                "topic": "ఖాతా భద్రత",
                "title": "మీ ఈమెయిల్ లాగిన్‌కు రెండో దశను జోడించండి",
                "explanation": "పాస్‌వర్డ్ దొంగిలించినా రెండు దశల ధృవీకరణ చొరబాటును కష్టతరం చేస్తుంది. భద్రతా సెట్టింగ్‌లు చూడండి. సేవ బ్యాకప్ కోడ్‌లు ఇస్తే వాటిని భద్రంగా ఉంచండి.",
                "connection": "ఇతర ఖాతాలను తిరిగి పొందేందుకు వాడే ఈమెయిల్‌తో మొదలు పెట్టండి."
            },
            "th": {
                "topic": "ความปลอดภัยของบัญชี",
                "title": "เพิ่มขั้นตอนที่สองในการเข้าใช้อีเมล",
                "explanation": "การยืนยันสองขั้นตอนทำให้บุกรุกบัญชีได้ยากขึ้นแม้รหัสผ่านถูกขโมย ตรวจดูการตั้งค่าความปลอดภัยและเก็บรหัสสำรองไว้ให้ปลอดภัยหากบริการมีให้",
                "connection": "เริ่มจากอีเมลที่ใช้กู้บัญชีอื่นของคุณ"
            },
            "tr": {
                "topic": "Hesap güvenliği",
                "title": "E-posta hesabına girişte ikinci bir adım ekle",
                "explanation": "İki adımlı doğrulama, parolan çalınsa bile izinsiz girişi zorlaştırır. Güvenlik ayarlarını kontrol et ve hizmetin sunduğu yedek kodları güvenli bir yerde sakla.",
                "connection": "Önce diğer hesaplarını kurtarmak için kullandığın e-postayı koru."
            },
            "uk": {
                "topic": "Безпека облікового запису",
                "title": "Додайте другий етап входу в електронну пошту",
                "explanation": "Двоетапна перевірка ускладнює злам, навіть якщо пароль украдено. Перевірте налаштування безпеки й надійно збережіть резервні коди, якщо сервіс їх надає.",
                "connection": "Почніть із пошти, через яку відновлюєте інші облікові записи."
            },
            "ur": {
                "topic": "اکاؤنٹ کی حفاظت",
                "title": "ای میل میں داخلے کے لیے دوسرا مرحلہ شامل کریں",
                "explanation": "دو مرحلوں کی تصدیق پاس ورڈ چوری ہونے پر بھی اکاؤنٹ میں گھسنا مشکل بناتی ہے۔ حفاظتی ترتیبات دیکھیں اور اگر سروس بیک اپ کوڈ دے تو انہیں محفوظ رکھیں۔",
                "connection": "اس ای میل سے شروع کریں جس سے دوسرے اکاؤنٹ بحال ہوتے ہیں۔"
            },
            "vi": {
                "topic": "Bảo mật tài khoản",
                "title": "Thêm bước thứ hai khi đăng nhập email",
                "explanation": "Xác minh hai bước khiến kẻ khác khó xâm nhập ngay cả khi mật khẩu bị đánh cắp. Kiểm tra cài đặt bảo mật và cất giữ an toàn mã dự phòng nếu dịch vụ cung cấp.",
                "connection": "Bắt đầu với email dùng để khôi phục các tài khoản khác."
            },
            "zh-Hans": {
                "topic": "账号安全",
                "title": "给邮箱登录加一道验证",
                "explanation": "即使密码被盗，两步验证也能增加他人入侵的难度。查看安全设置；如果服务提供备用验证码，请妥善保存。",
                "connection": "先保护用于找回其他账号的邮箱。"
            },
            "zh-Hant": {
                "topic": "帳戶安全",
                "title": "為電子郵件登入加上第二步驗證",
                "explanation": "即使密碼遭竊，兩步驟驗證也能增加他人入侵的難度。請檢查安全設定；若服務提供備用驗證碼，請妥善保存。",
                "connection": "先從用來還原其他帳戶的電子信箱開始。"
            }
        },
        "format": "useful",
        "category": "13000000",
        "topic": {
            "en": "Account security",
            "ro": "Securitatea conturilor",
            "it": "Sicurezza degli account"
        },
        "source": {
            "publisher": "UK National Cyber Security Centre",
            "url": "https://www.ncsc.gov.uk/guidance/setting-2-step-verification-2sv"
        },
        "copy": {
            "ro": {
                "title": "Adauga un al doilea pas la intrarea in email",
                "explanation": "Verificarea in doi pasi ingreuneaza accesul unui intrus chiar daca parola este furata. Cauta optiunea in setarile de securitate si pastreaza in siguranta codurile de rezerva, daca serviciul le ofera.",
                "connection": "Incepe cu emailul folosit pentru recuperarea celorlalte conturi."
            },
            "en": {
                "title": "Add a second step to your email login",
                "explanation": "Two-step verification makes intrusion harder even if a password is stolen. Check your security settings and store backup codes safely when your service provides them.",
                "connection": "Start with the email used to recover your other accounts."
            },
            "it": {
                "title": "Aggiungi un secondo passaggio all'accesso alla posta",
                "explanation": "La verifica in due passaggi rende più difficile entrare anche con una password rubata. Controlla le impostazioni di sicurezza e conserva al sicuro gli eventuali codici di recupero.",
                "connection": "Inizia dall'email usata per recuperare gli altri account."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-useful-repair-before-replace",
        "readingEditions": {
            "fr": {
                "topic": "Réparation et réemploi",
                "title": "Avant de remplacer un objet, renseignez-vous sur sa réparation.",
                "explanation": "Dans un Repair Café, les visiteurs réparent leurs objets avec l’aide de bénévoles expérimentés. Vérifiez les dates près de chez vous et les objets acceptés. Certaines pannes ne pourront pas être réparées.",
                "connection": "Choisissez un objet en panne et cherchez un atelier à proximité."
            },
            "ar": {
                "topic": "الإصلاح وإعادة الاستخدام",
                "title": "قبل أن تستبدل شيئا، ابحث عن إمكانية إصلاحه",
                "explanation": "في Repair Café يصلح الزوار مقتنياتهم مع متطوعين ذوي خبرة. تحقق من الفعاليات القريبة والأغراض المقبولة. بعض الأعطال لا يمكن إصلاحها.",
                "connection": "اختر غرضا معطلا واستكشف الخيارات المحلية."
            },
            "bn": {
                "topic": "মেরামত ও পুনর্ব্যবহার",
                "title": "বদলানোর আগে মেরামতের সুযোগ দেখুন",
                "explanation": "Repair Café-তে মানুষ অভিজ্ঞ স্বেচ্ছাসেবকদের সঙ্গে নিজের নষ্ট জিনিস মেরামত করেন। কাছাকাছি আয়োজন এবং সেখানে কী কী জিনিস নেওয়া হয় জেনে নিন। সব ত্রুটি সারানো যায় না।",
                "connection": "একটি নষ্ট জিনিস বেছে নিয়ে স্থানীয় সুযোগ দেখুন।"
            },
            "de": {
                "topic": "Reparatur und Wiederverwendung",
                "title": "Prüfe vor dem Neukauf, ob eine Reparatur möglich ist",
                "explanation": "Im Repair Café reparieren Besucher ihre Gegenstände mit erfahrenen Freiwilligen. Erkundige dich nach Terminen in der Nähe und danach, welche Gegenstände angenommen werden. Nicht jeder Defekt lässt sich beheben.",
                "connection": "Wähle einen defekten Gegenstand aus und prüfe die Angebote vor Ort."
            },
            "es": {
                "topic": "Reparación y reutilización",
                "title": "Antes de sustituir algo, busca cómo repararlo",
                "explanation": "En los Repair Café, los visitantes reparan sus objetos junto a voluntarios con experiencia. Consulta los encuentros cercanos y los objetos que admiten. Algunas averías no tienen arreglo.",
                "connection": "Elige un objeto averiado y comprueba qué opciones hay cerca."
            },
            "fa": {
                "topic": "تعمیر و استفاده دوباره",
                "title": "پیش از تعویض، امکان تعمیر را بررسی کنید",
                "explanation": "در Repair Café بازدیدکنندگان وسایل خود را همراه داوطلبان باتجربه تعمیر می‌کنند. رویداد نزدیک و نوع وسایل پذیرفته‌شده را بررسی کنید. هر خرابی قابل تعمیر نیست.",
                "connection": "یک وسیله خراب را انتخاب کنید و امکانات محلی را بسنجید."
            },
            "fil": {
                "topic": "Pagkukumpuni at muling paggamit",
                "title": "Bago palitan ang gamit, tingnan kung maaari itong kumpunihin",
                "explanation": "Sa Repair Café, inaayos ng mga bisita ang sarili nilang gamit kasama ang mga bihasang boluntaryo. Tingnan ang malapit na pagtitipon at mga tinatanggap na gamit. May mga sirang hindi na kayang ayusin.",
                "connection": "Pumili ng isang sirang gamit at alamin ang mga opsiyon sa inyong lugar."
            },
            "he": {
                "topic": "תיקון ושימוש חוזר",
                "title": "לפני שמחליפים חפץ, בדקו אם אפשר לתקן אותו",
                "explanation": "ב־Repair Café המבקרים מתקנים חפצים עם מתנדבים מנוסים. בדקו אם מתקיים מפגש קרוב ואילו חפצים מקבלים. יש תקלות שאי אפשר לתקן.",
                "connection": "בחרו חפץ מקולקל ובדקו מה האפשרויות באזור."
            },
            "hi": {
                "topic": "मरम्मत और दोबारा इस्तेमाल",
                "title": "बदलने से पहले मरम्मत का विकल्प देखें",
                "explanation": "Repair Café में लोग अनुभवी स्वयंसेवकों के साथ अपनी खराब चीज़ें ठीक करते हैं। पास का आयोजन और वहाँ स्वीकार की जाने वाली चीज़ें जाँचें। हर खराबी ठीक नहीं हो सकती।",
                "connection": "एक खराब चीज़ चुनें और स्थानीय विकल्प देखें।"
            },
            "id": {
                "topic": "Perbaikan dan penggunaan kembali",
                "title": "Sebelum mengganti barang, cari kemungkinan memperbaikinya",
                "explanation": "Di Repair Café, pengunjung memperbaiki barang mereka bersama relawan terampil. Cari acara terdekat dan periksa jenis barang yang diterima. Tidak semua kerusakan dapat diperbaiki.",
                "connection": "Pilih satu barang rusak dan lihat pilihan setempat."
            },
            "ja": {
                "topic": "修理と再利用",
                "title": "買い替える前に修理を検討しよう",
                "explanation": "Repair Café では、持ち主が経験豊富なボランティアと一緒に壊れた物を修理します。近くの開催日と対象品目を確認してください。直せない故障もあります。",
                "connection": "壊れた物を一つ選び、地域で利用できる場を調べてみましょう。"
            },
            "ko": {
                "topic": "수리와 재사용",
                "title": "바꾸기 전에 고칠 방법을 찾아보세요",
                "explanation": "Repair Café에서는 방문자가 숙련된 자원봉사자와 함께 고장 난 물건을 수리합니다. 가까운 행사와 접수 품목을 확인하세요. 모든 고장을 고칠 수 있는 것은 아닙니다.",
                "connection": "고장 난 물건 하나를 골라 지역의 수리 기회를 찾아보세요."
            },
            "ms": {
                "topic": "Pembaikan dan guna semula",
                "title": "Sebelum menggantikan barang, semak pilihan pembaikan",
                "explanation": "Di Repair Café, pengunjung membaiki barang bersama sukarelawan mahir. Semak acara berdekatan dan jenis barang yang diterima. Bukan semua kerosakan boleh dibaiki.",
                "connection": "Pilih satu barang yang rosak dan semak pilihan setempat."
            },
            "nl": {
                "topic": "Reparatie en hergebruik",
                "title": "Kijk eerst of je een kapot voorwerp kunt repareren",
                "explanation": "In een Repair Café repareren bezoekers hun spullen samen met ervaren vrijwilligers. Zoek een bijeenkomst in de buurt en vraag welke spullen je mag meenemen. Niet elk defect is te verhelpen.",
                "connection": "Kies een kapot voorwerp en bekijk de mogelijkheden in de buurt."
            },
            "pl": {
                "topic": "Naprawa i ponowne użycie",
                "title": "Zanim coś wymienisz, sprawdź możliwość naprawy",
                "explanation": "W Repair Café goście naprawiają rzeczy z doświadczonymi wolontariuszami. Sprawdź najbliższe spotkanie i przyjmowane przedmioty. Nie każdą usterkę da się usunąć.",
                "connection": "Wybierz jedną zepsutą rzecz i sprawdź lokalne możliwości."
            },
            "pt": {
                "topic": "Reparação e reutilização",
                "title": "Antes de substituir um objeto, procura quem o repare",
                "explanation": "Nos Repair Café, os visitantes trabalham com voluntários experientes para reparar objetos. Consulta os encontros perto de ti e os objetos aceites. Nem todas as avarias têm solução.",
                "connection": "Escolhe um objeto avariado e consulta as opções locais."
            },
            "ru": {
                "topic": "Ремонт и повторное использование",
                "title": "Прежде чем заменить вещь, узнайте, можно ли её починить",
                "explanation": "В Repair Café посетители чинят вещи вместе с опытными волонтёрами. Узнайте, где проходит ближайшая встреча и какие вещи принимают. Не всякую поломку можно устранить.",
                "connection": "Выберите одну сломанную вещь и посмотрите, куда можно обратиться поблизости."
            },
            "sw": {
                "topic": "Ukarabati na matumizi tena",
                "title": "Kabla ya kubadilisha kitu, angalia kama kinaweza kutengenezwa",
                "explanation": "Katika Repair Café, wageni hutengeneza vitu vyao pamoja na watu wenye ujuzi wanaojitolea. Angalia tukio la karibu na aina za vitu vinavyokubaliwa. Si kila hitilafu inaweza kurekebishwa.",
                "connection": "Chagua kitu kimoja kilichoharibika na uangalie fursa za karibu."
            },
            "ta": {
                "topic": "பழுதுபார்ப்பும் மறுபயன்பாடும்",
                "title": "மாற்றுவதற்கு முன் பழுதுபார்க்க முடியுமா பாருங்கள்",
                "explanation": "Repair Café-இல் அனுபவமுள்ள தன்னார்வலர்களுடன் சேர்ந்து மக்கள் தங்கள் பொருட்களைப் பழுதுபார்க்கிறார்கள். அருகிலுள்ள நிகழ்வையும் ஏற்கப்படும் பொருட்களையும் விசாரியுங்கள். எல்லாப் பழுதுகளையும் சரிசெய்ய முடியாது.",
                "connection": "பழுதான ஒரு பொருளைத் தேர்ந்தெடுத்து உள்ளூர் வாய்ப்புகளைப் பாருங்கள்."
            },
            "te": {
                "topic": "మరమ్మతు, పునర్వినియోగం",
                "title": "మార్చే ముందు మరమ్మతు సాధ్యమో చూడండి",
                "explanation": "Repair Caféలో ప్రజలు అనుభవజ్ఞులైన వాలంటీర్లతో కలిసి తమ వస్తువులను బాగు చేసుకుంటారు. దగ్గర్లోని కార్యక్రమం, స్వీకరించే వస్తువులు తెలుసుకోండి. అన్ని లోపాలనూ సరిచేయలేరు.",
                "connection": "పాడైన ఒక వస్తువును ఎంచుకుని స్థానిక అవకాశాలు చూడండి."
            },
            "th": {
                "topic": "การซ่อมและนำกลับมาใช้",
                "title": "ก่อนเปลี่ยนของ ลองหาทางซ่อม",
                "explanation": "ที่ Repair Café เจ้าของซ่อมของร่วมกับอาสาสมัครที่มีทักษะ ตรวจสอบกิจกรรมใกล้บ้านและประเภทของที่รับ บางอาการเสียอาจซ่อมไม่ได้",
                "connection": "เลือกของเสียหนึ่งชิ้นแล้วดูทางเลือกในพื้นที่"
            },
            "tr": {
                "topic": "Onarım ve yeniden kullanım",
                "title": "Yenisini almadan önce onarım seçeneğini araştır",
                "explanation": "Repair Café'de ziyaretçiler bozulan eşyalarını deneyimli gönüllülerle onarır. Yakındaki etkinlikleri ve kabul edilen eşyaları kontrol et. Her arıza giderilemeyebilir.",
                "connection": "Bozuk bir eşyanı seç ve yakınındaki seçeneklere bak."
            },
            "uk": {
                "topic": "Ремонт і повторне використання",
                "title": "Перш ніж замінити річ, перевірте, чи її можна полагодити",
                "explanation": "У Repair Café відвідувачі ремонтують речі разом із досвідченими волонтерами. Перевірте найближчі зустрічі та перелік речей, які там приймають. Деякі несправності усунути не вдається.",
                "connection": "Виберіть одну зламану річ і дізнайтеся про місцеві можливості."
            },
            "ur": {
                "topic": "مرمت اور دوبارہ استعمال",
                "title": "بدلنے سے پہلے مرمت کا امکان دیکھیں",
                "explanation": "Repair Café میں لوگ تجربہ کار رضاکاروں کے ساتھ اپنی خراب چیزیں ٹھیک کرتے ہیں۔ قریبی تقریب اور قبول کی جانے والی چیزیں معلوم کریں۔ ہر خرابی دور نہیں ہو سکتی۔",
                "connection": "ایک خراب چیز منتخب کریں اور مقامی سہولتیں دیکھیں۔"
            },
            "vi": {
                "topic": "Sửa chữa và tái sử dụng",
                "title": "Trước khi thay đồ mới, hãy tìm cách sửa",
                "explanation": "Tại Repair Café, người tham gia cùng tình nguyện viên có tay nghề sửa đồ của mình. Xem sự kiện gần nhất và loại đồ được nhận. Không phải hỏng hóc nào cũng sửa được.",
                "connection": "Chọn một món đồ hỏng và tìm hiểu các lựa chọn tại địa phương."
            },
            "zh-Hans": {
                "topic": "维修与再利用",
                "title": "更换物品前，先看看能否修好",
                "explanation": "在 Repair Café，人们和有经验的志愿者一起维修自己的物品。查看附近的活动和接收的物品类型；有些故障无法修复。",
                "connection": "选一件损坏的物品，看看附近有什么维修机会。"
            },
            "zh-Hant": {
                "topic": "維修與再利用",
                "title": "換新之前，先看看能不能修",
                "explanation": "在 Repair Café，民眾與有經驗的志工一起修理自己的物品。請查詢附近的活動及受理的物品類型；有些故障無法修復。",
                "connection": "選一件損壞的物品，看看附近有哪些維修機會。"
            }
        },
        "format": "useful",
        "category": "06000000",
        "topic": {
            "en": "Repair and reuse",
            "ro": "Reparare si reutilizare",
            "it": "Riparazione e riuso"
        },
        "source": {
            "publisher": "Repair Cafe International Foundation",
            "url": "https://www.repaircafe.org/en/about/"
        },
        "copy": {
            "ro": {
                "title": "Inainte sa inlocuiesti un obiect, cauta o reparatie",
                "explanation": "La Repair Cafe, vizitatorii incearca sa repare obiecte impreuna cu voluntari priceputi. Verifica existenta unui eveniment apropiat si ce obiecte accepta; nu orice defect poate fi rezolvat.",
                "connection": "Alege un obiect defect si verifica optiunile locale."
            },
            "en": {
                "title": "Before replacing something, look for a repair",
                "explanation": "At Repair Cafe, visitors work on broken belongings with skilled volunteers. Check for a nearby event and which objects it accepts; not every fault can be fixed.",
                "connection": "Choose one broken item and check local options."
            },
            "it": {
                "title": "Prima di sostituire un oggetto, cerca una riparazione",
                "explanation": "Nei Repair Cafe, i visitatori riparano oggetti insieme a volontari esperti. Verifica gli incontri vicini e gli oggetti accettati; non tutti i guasti possono essere risolti.",
                "connection": "Scegli un oggetto rotto e verifica le possibilità locali."
            }
        },
        "publishAt": "2026-11-26T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-elsewhere-helsinki-shared-workshop",
        "readingEditions": {
            "fr": {
                "topic": "Ateliers municipaux",
                "title": "À Helsinki, la bibliothèque Oodi abrite aussi un atelier.",
                "explanation": "On peut y utiliser sur place des machines à coudre et d’autres équipements de création. L’utilisation des machines est gratuite, les fournitures sont payantes et les modalités de réservation varient.",
                "connection": "Votre bibliothèque propose peut-être aussi un espace pour des projets pratiques.",
                "geographyLabel": "Helsinki, Finlande"
            },
            "ar": {
                "topic": "ورش مشتركة",
                "title": "في هلسنكي توفر المكتبة ورشة أيضا",
                "explanation": "تتيح مكتبة Oodi ماكينات خياطة وأدوات إبداعية أخرى للاستخدام في المكان. استخدام المعدات مجاني والمواد بتكلفة إضافية وتختلف شروط الحجز.",
                "connection": "اسأل إن كانت مكتبتك توفر مساحة للمشاريع العملية.",
                "geographyLabel": "هلسنكي، فنلندا"
            },
            "bn": {
                "topic": "সবার জন্য কর্মশালা",
                "title": "হেলসিঙ্কির গ্রন্থাগারে কর্মশালাও আছে",
                "explanation": "Oodi গ্রন্থাগারে সেলাই মেশিনসহ সৃজনশীল কাজের সরঞ্জাম সেখানেই ব্যবহার করা যায়। সরঞ্জাম ব্যবহারে খরচ নেই, উপকরণের দাম আলাদা এবং বুকিংয়ের নিয়ম ভিন্ন।",
                "connection": "আপনার গ্রন্থাগারে হাতে-কলমে কাজের জায়গা আছে কি না জেনে নিন।",
                "geographyLabel": "হেলসিঙ্কি, ফিনল্যান্ড"
            },
            "de": {
                "topic": "Gemeinschaftswerkstätten",
                "title": "In Helsinki hat die Bibliothek auch eine Werkstatt",
                "explanation": "In der Bibliothek Oodi stehen Nähmaschinen und andere Geräte für kreative Arbeiten vor Ort bereit. Die Nutzung ist kostenlos, Material kostet extra. Die Reservierungsregeln unterscheiden sich je nach Gerät.",
                "connection": "Frage deine Bibliothek, ob sie Raum für praktische Projekte bietet.",
                "geographyLabel": "Helsinki, Finnland"
            },
            "es": {
                "topic": "Talleres compartidos",
                "title": "En Helsinki, la biblioteca también tiene taller",
                "explanation": "La biblioteca Oodi ofrece máquinas de coser y otros equipos creativos para usar allí. El uso es gratuito, los materiales se pagan aparte y la reserva depende del equipo.",
                "connection": "Averigua si tu biblioteca ofrece espacio para proyectos prácticos.",
                "geographyLabel": "Helsinki, Finlandia"
            },
            "fa": {
                "topic": "کارگاه‌های اشتراکی",
                "title": "کتابخانه هلسینکی کارگاه هم دارد",
                "explanation": "کتابخانه Oodi چرخ خیاطی و ابزارهای خلاق دیگری برای استفاده در محل دارد. استفاده از تجهیزات رایگان است، مواد هزینه جداگانه دارند و شرایط رزرو متفاوت است.",
                "connection": "بپرسید آیا کتابخانه‌تان فضایی برای پروژه‌های عملی دارد.",
                "geographyLabel": "هلسینکی، فنلاند"
            },
            "fil": {
                "topic": "Mga pagawaang bukas sa komunidad",
                "title": "Sa Helsinki, may pagawaan din ang aklatan",
                "explanation": "May mga makinang panahi at iba pang kagamitan sa paglikha na magagamit sa aklatang Oodi. Libre ang paggamit ng kagamitan, may hiwalay na bayad ang materyales, at iba-iba ang patakaran sa pagpapareserba.",
                "connection": "Itanong kung may espasyo ang inyong aklatan para sa mga proyektong ginagamitan ng kamay.",
                "geographyLabel": "Helsinki, Finland"
            },
            "he": {
                "topic": "סדנאות משותפות",
                "title": "בספרייה בהלסינקי יש גם סדנה",
                "explanation": "ספריית Oodi מציעה מכונות תפירה וציוד יצירה נוסף לשימוש במקום. השימוש בציוד חינם, החומרים בתשלום ותנאי ההזמנה משתנים.",
                "connection": "בדקו אם הספרייה המקומית מציעה מקום לפרויקטים מעשיים.",
                "geographyLabel": "הלסינקי, פינלנד"
            },
            "hi": {
                "topic": "साझा कार्यशालाएँ",
                "title": "हेलसिंकी के पुस्तकालय में कार्यशाला भी है",
                "explanation": "Oodi पुस्तकालय में सिलाई मशीनें और रचनात्मक काम के दूसरे उपकरण वहीं इस्तेमाल किए जा सकते हैं। उपकरण मुफ़्त हैं, सामग्री का शुल्क अलग है और बुकिंग की शर्तें अलग-अलग हैं।",
                "connection": "पूछें कि क्या आपके पुस्तकालय में हाथ से काम करने की जगह है।",
                "geographyLabel": "हेलसिंकी, फ़िनलैंड"
            },
            "id": {
                "topic": "Bengkel bersama",
                "title": "Perpustakaan di Helsinki juga menyediakan bengkel",
                "explanation": "Perpustakaan Oodi menyediakan mesin jahit dan peralatan kreatif lain untuk dipakai di tempat. Pemakaian alat gratis, bahan dikenai biaya dan ketentuan reservasi berbeda-beda.",
                "connection": "Tanyakan apakah perpustakaan Anda menyediakan ruang untuk berkarya.",
                "geographyLabel": "Helsinki, Finlandia"
            },
            "ja": {
                "topic": "まちの共有工房",
                "title": "ヘルシンキの図書館には工房もある",
                "explanation": "Oodi 図書館ではミシンなどの制作機器を館内で使えます。機器の利用は無料で、材料は別料金。予約の要否は機器によって異なります。",
                "connection": "地元の図書館に、ものづくりをできる場所があるか尋ねてみましょう。",
                "geographyLabel": "フィンランド・ヘルシンキ"
            },
            "ko": {
                "topic": "도시의 공유 작업실",
                "title": "헬싱키 도서관에는 작업실도 있습니다",
                "explanation": "Oodi 도서관에는 현장에서 쓸 수 있는 재봉틀 등 창작 장비가 있습니다. 장비는 무료이고 재료비는 별도이며 예약 조건은 장비마다 다릅니다.",
                "connection": "지역 도서관에도 직접 무언가 만들어 볼 공간이 있는지 알아보세요.",
                "geographyLabel": "핀란드 헬싱키"
            },
            "ms": {
                "topic": "Bengkel bersama",
                "title": "Perpustakaan di Helsinki juga mempunyai bengkel",
                "explanation": "Perpustakaan Oodi menyediakan mesin jahit dan peralatan kreatif lain untuk digunakan di situ. Penggunaan peralatan percuma, bahan dikenakan bayaran dan syarat tempahan berbeza.",
                "connection": "Tanya sama ada perpustakaan anda menyediakan ruang untuk projek amali.",
                "geographyLabel": "Helsinki, Finland"
            },
            "nl": {
                "topic": "Gedeelde werkplaatsen",
                "title": "In Helsinki heeft de bibliotheek ook een werkplaats",
                "explanation": "Bibliotheek Oodi biedt naaimachines en andere creatieve apparatuur voor gebruik ter plaatse. De apparaten zijn gratis te gebruiken, materiaal kost extra en reserveringsregels verschillen.",
                "connection": "Vraag of je bibliotheek ruimte heeft voor praktische projecten.",
                "geographyLabel": "Helsinki, Finland"
            },
            "pl": {
                "topic": "Wspólne warsztaty",
                "title": "Biblioteka w Helsinkach ma też warsztat",
                "explanation": "Biblioteka Oodi udostępnia na miejscu maszyny do szycia i inne urządzenia do prac twórczych. Korzystanie ze sprzętu jest bezpłatne, materiały są płatne, a zasady rezerwacji różne.",
                "connection": "Zapytaj, czy twoja biblioteka ma miejsce na prace praktyczne.",
                "geographyLabel": "Helsinki, Finlandia"
            },
            "pt": {
                "topic": "Oficinas partilhadas",
                "title": "Em Helsínquia, a biblioteca também tem uma oficina",
                "explanation": "A biblioteca Oodi disponibiliza máquinas de costura e outros equipamentos criativos para uso no local. A utilização é gratuita, os materiais são pagos e as regras de reserva variam.",
                "connection": "Verifica se a tua biblioteca tem espaço para projetos práticos.",
                "geographyLabel": "Helsínquia, Finlândia"
            },
            "ru": {
                "topic": "Общие мастерские",
                "title": "В библиотеке Хельсинки есть и мастерская",
                "explanation": "В библиотеке Oodi можно на месте пользоваться швейными машинами и другой техникой для творчества. Оборудование бесплатно, материалы оплачиваются отдельно, правила бронирования различаются.",
                "connection": "Узнайте, есть ли в вашей библиотеке место для практических проектов.",
                "geographyLabel": "Хельсинки, Финляндия"
            },
            "sw": {
                "topic": "Warsha za pamoja",
                "title": "Maktaba ya Helsinki ina warsha pia",
                "explanation": "Maktaba ya Oodi ina cherehani na vifaa vingine vya ubunifu vya kutumia hapo. Kutumia vifaa ni bure, malighafi hulipiwa na masharti ya kuweka nafasi hutofautiana.",
                "connection": "Uliza kama maktaba yako ina nafasi ya miradi ya vitendo.",
                "geographyLabel": "Helsinki, Ufini"
            },
            "ta": {
                "topic": "பொதுப் பட்டறைகள்",
                "title": "ஹெல்சிங்கி நூலகத்தில் பட்டறையும் உண்டு",
                "explanation": "Oodi நூலகத்தில் தையல் இயந்திரங்களையும் பிற படைப்புக் கருவிகளையும் அங்கேயே பயன்படுத்தலாம். கருவிகளைப் பயன்படுத்துவது இலவசம். மூலப்பொருட்களுக்குத் தனிக் கட்டணம் உண்டு. முன்பதிவு விதிகள் மாறுபடும்.",
                "connection": "உங்கள் நூலகத்தில் செய்முறைத் திட்டங்களுக்கு இடம் இருக்கிறதா என்று கேளுங்கள்.",
                "geographyLabel": "ஹெல்சிங்கி, பின்லாந்து"
            },
            "te": {
                "topic": "ఉమ్మడి వర్క్‌షాప్‌లు",
                "title": "హెల్సింకి గ్రంథాలయంలో వర్క్‌షాప్ కూడా ఉంది",
                "explanation": "Oodi గ్రంథాలయంలో కుట్టు యంత్రాలు, సృజనాత్మక పనులకు ఇతర పరికరాలు అక్కడే ఉపయోగించవచ్చు. పరికరాల వినియోగం ఉచితం, సామగ్రికి అదనపు ఖర్చు ఉంటుంది. బుకింగ్ విధానం మారవచ్చు.",
                "connection": "మీ స్థానిక గ్రంథాలయంలో చేతిపనుల ప్రాజెక్టులకు స్థలం ఉందో అడగండి.",
                "geographyLabel": "హెల్సింకి, ఫిన్లాండ్"
            },
            "th": {
                "topic": "โรงฝึกงานใช้ร่วมกัน",
                "title": "ห้องสมุดในเฮลซิงกิมีโรงฝึกงานด้วย",
                "explanation": "ห้องสมุด Oodi มีจักรเย็บผ้าและอุปกรณ์สร้างสรรค์อื่นให้ใช้ในสถานที่ ใช้อุปกรณ์ฟรี วัสดุมีค่าใช้จ่ายเพิ่ม และเงื่อนไขการจองแตกต่างกัน",
                "connection": "ลองถามว่าห้องสมุดของคุณมีพื้นที่สำหรับงานลงมือทำหรือไม่",
                "geographyLabel": "เฮลซิงกิ ฟินแลนด์"
            },
            "tr": {
                "topic": "Ortak atölyeler",
                "title": "Helsinki'de kütüphanenin bir de atölyesi var",
                "explanation": "Oodi Kütüphanesinde dikiş makineleri ve yaratıcı çalışmalar için başka araçlar yerinde kullanılabilir. Cihazların kullanımı ücretsizdir. Malzemeler ücretlidir ve rezervasyon koşulları değişir.",
                "connection": "Kütüphanende uygulamalı projeler için yer olup olmadığını sor.",
                "geographyLabel": "Helsinki, Finlandiya"
            },
            "uk": {
                "topic": "Спільні майстерні",
                "title": "У бібліотеці Гельсінкі є і майстерня",
                "explanation": "У бібліотеці Oodi на місці можна користуватися швейними машинами та іншим обладнанням для творчості. Обладнання безплатне, матеріали платні, а правила бронювання різняться.",
                "connection": "Запитайте, чи є у вашій бібліотеці місце для практичних проєктів.",
                "geographyLabel": "Гельсінкі, Фінляндія"
            },
            "ur": {
                "topic": "مشترکہ ورکشاپ",
                "title": "ہیلسنکی کی لائبریری میں ورکشاپ بھی ہے",
                "explanation": "Oodi لائبریری میں سلائی مشینیں اور تخلیقی کام کا دیگر سامان وہیں استعمال کیا جا سکتا ہے۔ آلات کا استعمال مفت ہے، مواد کی قیمت الگ ہے اور بکنگ کے اصول مختلف ہیں۔",
                "connection": "معلوم کریں کہ آپ کی لائبریری عملی منصوبوں کے لیے جگہ دیتی ہے یا نہیں۔",
                "geographyLabel": "ہیلسنکی، فن لینڈ"
            },
            "vi": {
                "topic": "Xưởng dùng chung",
                "title": "Ở Helsinki, thư viện cũng có xưởng thực hành",
                "explanation": "Thư viện Oodi có máy may và thiết bị sáng tạo khác để dùng tại chỗ. Sử dụng thiết bị miễn phí, vật liệu tính phí riêng và yêu cầu đặt chỗ có thể khác nhau.",
                "connection": "Hỏi xem thư viện của bạn có không gian cho các dự án thực hành hay không.",
                "geographyLabel": "Helsinki, Phần Lan"
            },
            "zh-Hans": {
                "topic": "城市共享工坊",
                "title": "在赫尔辛基，图书馆里也有工坊",
                "explanation": "Oodi 图书馆提供缝纫机等创作设备，供读者在馆内使用。设备免费，材料另收费，预约要求因设备而异。",
                "connection": "问问你所在的图书馆是否提供动手做项目的空间。",
                "geographyLabel": "芬兰赫尔辛基"
            },
            "zh-Hant": {
                "topic": "城市共享工作坊",
                "title": "赫爾辛基的圖書館也有工作坊",
                "explanation": "Oodi 圖書館提供縫紉機等創作設備，供讀者在館內使用。設備免費，材料另計，預約規定因設備而異。",
                "connection": "問問當地圖書館有沒有提供動手做作品的空間。",
                "geographyLabel": "芬蘭赫爾辛基"
            }
        },
        "format": "elsewhere",
        "distribution": "cross-border",
        "geography": {
            "countryCode": "FI",
            "cityIds": [],
            "label": {
                "en": "Helsinki, Finland",
                "ro": "Helsinki, Finlanda",
                "it": "Helsinki, Finlandia"
            }
        },
        "category": "05000000",
        "topic": {
            "en": "Shared city workshops",
            "ro": "Ateliere urbane comune",
            "it": "Laboratori urbani condivisi"
        },
        "source": {
            "publisher": "Oodi Helsinki Central Library",
            "url": "https://oodihelsinki.fi/en/services/urban-workshop/"
        },
        "copy": {
            "ro": {
                "title": "La Helsinki, biblioteca iti ofera si un atelier",
                "explanation": "Biblioteca Oodi pune la dispozitie masini de cusut si alte echipamente creative pentru lucru pe loc. Utilizarea echipamentelor este gratuita, materialele se platesc, iar conditiile de rezervare difera.",
                "connection": "Verifica daca biblioteca ta ofera spatii pentru proiecte practice."
            },
            "en": {
                "title": "In Helsinki, the library also offers a workshop",
                "explanation": "Oodi library provides sewing machines and other creative equipment for use on site. Equipment use is free, materials cost extra, and booking requirements vary.",
                "connection": "Check whether your library offers space for practical projects."
            },
            "it": {
                "title": "A Helsinki, la biblioteca offre anche un laboratorio",
                "explanation": "La biblioteca Oodi mette a disposizione macchine da cucire e attrezzature creative da usare sul posto. L'uso è gratuito, i materiali si pagano e le condizioni di prenotazione variano.",
                "connection": "Verifica se la tua biblioteca offre spazi per progetti pratici."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 2,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-elsewhere-paris-schoolyard-oasis",
        "readingEditions": {
            "fr": {
                "topic": "Espaces de quartier",
                "title": "À Paris, les cours d’école Oasis s’ouvrent au quartier.",
                "explanation": "Les cours rénovées dans le cadre du programme Oasis intègrent davantage de végétation, d’ombre et une meilleure gestion des eaux de pluie. Certaines accueillent les habitants en dehors des heures de classe, selon les modalités locales.",
                "connection": "Une piste à discuter pour les espaces qui existent déjà dans votre quartier.",
                "geographyLabel": "Paris, France"
            },
            "ar": {
                "topic": "مساحات الحي",
                "title": "باريس تحوّل ساحات المدارس إلى واحات للأحياء",
                "explanation": "يضيف برنامج Oasis نباتات وظلا ويحسن إدارة مياه الأمطار في الساحات المدرسية التي يجددها. بعض الساحات تستقبل السكان خارج أوقات الدراسة حسب الترتيبات المحلية.",
                "connection": "فكرة للنقاش حول المساحات الموجودة أصلا في حيّك.",
                "geographyLabel": "باريس، فرنسا"
            },
            "bn": {
                "topic": "পাড়ার জায়গা",
                "title": "প্যারিসে স্কুলের উঠোন হয়ে উঠছে পাড়ার সবুজ প্রাঙ্গণ",
                "explanation": "Oasis কর্মসূচিতে সংস্কার করা উঠোনে গাছপালা ও ছায়া বাড়ে, বৃষ্টির পানির ব্যবস্থাপনা উন্নত হয়। স্থানীয় নিয়ম অনুযায়ী কিছু উঠোন স্কুলের সময়ের বাইরে বাসিন্দাদের জন্য খোলে।",
                "connection": "পাড়ায় আগে থেকেই থাকা জায়গাগুলো নিয়ে আলোচনার একটি ভাবনা।",
                "geographyLabel": "প্যারিস, ফ্রান্স"
            },
            "de": {
                "topic": "Freiräume im Viertel",
                "title": "Paris verwandelt Schulhöfe in Oasen für das Viertel",
                "explanation": "Das Programm Oasis bringt Grün, Schatten und eine bessere Regenwasserbewirtschaftung auf umgestaltete Schulhöfe. Einige stehen Anwohnern außerhalb der Schulzeiten nach örtlichen Regeln offen.",
                "connection": "Eine Anregung für Gespräche über vorhandene Flächen in deinem Viertel.",
                "geographyLabel": "Paris, Frankreich"
            },
            "es": {
                "topic": "Espacios del barrio",
                "title": "París convierte patios escolares en oasis de barrio",
                "explanation": "El programa Oasis incorpora vegetación, sombra y una mejor gestión del agua de lluvia en los patios que renueva. Algunos reciben a vecinos fuera del horario escolar según las normas locales.",
                "connection": "Una idea para debatir al pensar en los espacios que ya tiene tu barrio.",
                "geographyLabel": "París, Francia"
            },
            "fa": {
                "topic": "فضاهای محله",
                "title": "پاریس حیاط مدرسه‌ها را به فضاهای سبز محله تبدیل می‌کند",
                "explanation": "برنامه Oasis در حیاط‌های بازسازی‌شده پوشش گیاهی و سایه را افزایش می‌دهد و مدیریت آب باران را بهتر می‌کند. برخی حیاط‌ها طبق ترتیبات محلی پس از ساعات مدرسه به روی ساکنان باز می‌شوند.",
                "connection": "ایده‌ای برای گفت‌وگو درباره فضاهای موجود در محله شما.",
                "geographyLabel": "پاریس، فرانسه"
            },
            "fil": {
                "topic": "Mga espasyo sa komunidad",
                "title": "Ginagawang luntiang lugar ng Paris ang mga bakuran ng paaralan",
                "explanation": "Sa mga bakurang inaayos ng programang Oasis, dinaragdagan ang halaman at lilim at pinabubuti ang pamamahala ng tubig-ulan. Ang ilan ay bukas sa mga residente sa labas ng oras ng klase ayon sa lokal na patakaran.",
                "connection": "Isang ideyang mapag-uusapan tungkol sa mga espasyong mayroon na sa inyong lugar.",
                "geographyLabel": "Paris, France"
            },
            "he": {
                "topic": "מרחבים שכונתיים",
                "title": "פריז הופכת חצרות בתי ספר לנאות מדבר שכונתיות",
                "explanation": "תוכנית Oasis מוסיפה צמחייה וצל ומשפרת את ניהול מי הגשם בחצרות המשופצות. חלקן פתוחות לתושבים מחוץ לשעות הלימודים בהתאם להסדרים המקומיים.",
                "connection": "רעיון לדיון על מקומות שכבר קיימים בשכונה.",
                "geographyLabel": "פריז, צרפת"
            },
            "hi": {
                "topic": "मोहल्ले की जगहें",
                "title": "पेरिस में स्कूल के आँगन मोहल्ले की हरी-भरी जगहों में बदल रहे हैं",
                "explanation": "Oasis कार्यक्रम से सँवारे गए आँगनों में हरियाली और छाया बढ़ती है और वर्षाजल का प्रबंधन सुधरता है। स्थानीय व्यवस्था के अनुसार कुछ आँगन स्कूल के बाद निवासियों के लिए खुलते हैं।",
                "connection": "अपने मोहल्ले में पहले से मौजूद जगहों पर चर्चा का एक विचार।",
                "geographyLabel": "पेरिस, फ़्रांस"
            },
            "id": {
                "topic": "Ruang lingkungan warga",
                "title": "Paris mengubah halaman sekolah menjadi ruang hijau bagi warga",
                "explanation": "Program Oasis menambah tanaman dan naungan serta memperbaiki pengelolaan air hujan di halaman sekolah yang direnovasi. Sebagian menerima warga di luar jam sekolah sesuai aturan setempat.",
                "connection": "Gagasan untuk membahas pemanfaatan ruang yang sudah ada di lingkungan Anda.",
                "geographyLabel": "Paris, Prancis"
            },
            "ja": {
                "topic": "地域の空間",
                "title": "パリの校庭が地域のオアシスに",
                "explanation": "Oasis 事業で改修された校庭では緑と日陰が増え、雨水の管理も改善されています。地域の取り決めに応じて、授業時間外に住民に開放する校庭もあります。",
                "connection": "身近にある空間の使い方を話し合うヒントになります。",
                "geographyLabel": "フランス・パリ"
            },
            "ko": {
                "topic": "동네 공간",
                "title": "파리의 학교 운동장이 동네의 오아시스로",
                "explanation": "Oasis 사업으로 새로 단장한 학교 운동장에는 녹지와 그늘이 늘고 빗물 관리가 개선됩니다. 일부는 지역 방침에 따라 수업 시간 외에 주민에게 개방됩니다.",
                "connection": "이미 동네에 있는 공간을 어떻게 쓸지 이야기해 볼 만한 사례입니다.",
                "geographyLabel": "프랑스 파리"
            },
            "ms": {
                "topic": "Ruang kejiranan",
                "title": "Paris menukar laman sekolah menjadi kawasan hijau kejiranan",
                "explanation": "Program Oasis menambah tumbuhan dan teduhan serta menambah baik pengurusan air hujan di laman sekolah yang diubah suai. Sesetengahnya dibuka kepada penduduk di luar waktu sekolah mengikut peraturan setempat.",
                "connection": "Satu idea untuk membincangkan penggunaan ruang sedia ada di kejiranan anda.",
                "geographyLabel": "Paris, Perancis"
            },
            "nl": {
                "topic": "Ruimte in de wijk",
                "title": "Parijs maakt van schoolpleinen groene plekken voor de buurt",
                "explanation": "Schoolpleinen die het programma Oasis vernieuwt, krijgen groen, schaduw en betere opvang van regenwater. Sommige zijn volgens lokale afspraken buiten schooltijd toegankelijk voor buurtbewoners.",
                "connection": "Een idee om te bespreken voor plekken die je wijk al heeft.",
                "geographyLabel": "Parijs, Frankrijk"
            },
            "pl": {
                "topic": "Przestrzeń w dzielnicy",
                "title": "Paryż zmienia szkolne podwórka w osiedlowe oazy",
                "explanation": "Program Oasis zazielenia szkolne podwórka, dodaje cień i usprawnia gospodarowanie deszczówką. Niektóre z nich przyjmują mieszkańców po lekcjach na lokalnych zasadach.",
                "connection": "Pomysł do rozmowy o przestrzeniach, które już są w twojej dzielnicy.",
                "geographyLabel": "Paryż, Francja"
            },
            "pt": {
                "topic": "Espaços de bairro",
                "title": "Paris transforma recreios escolares em oásis de bairro",
                "explanation": "Os recreios renovados pelo programa Oasis ganham vegetação, sombra e melhor gestão da água da chuva. Alguns recebem moradores fora do horário escolar, segundo as regras locais.",
                "connection": "Uma ideia para discutir o aproveitamento dos espaços existentes no bairro.",
                "geographyLabel": "Paris, França"
            },
            "ru": {
                "topic": "Районные пространства",
                "title": "Париж превращает школьные дворы в районные оазисы",
                "explanation": "Во дворах, обновлённых по программе Oasis, больше зелени и тени и лучше отводится дождевая вода. Некоторые открыты жителям после уроков по местным правилам.",
                "connection": "Идея для обсуждения того, как использовать уже существующие пространства района.",
                "geographyLabel": "Париж, Франция"
            },
            "sw": {
                "topic": "Maeneo ya mtaa",
                "title": "Paris inageuza viwanja vya shule kuwa maeneo ya kijani ya mitaa",
                "explanation": "Mpango wa Oasis huongeza mimea na kivuli na kuboresha usimamizi wa maji ya mvua katika viwanja vinavyokarabatiwa. Baadhi huwakaribisha wakazi nje ya saa za shule kulingana na mipango ya eneo husika.",
                "connection": "Wazo la kujadili kuhusu maeneo yaliyopo tayari katika mtaa wako.",
                "geographyLabel": "Paris, Ufaransa"
            },
            "ta": {
                "topic": "சுற்றுப்புறப் பொது இடங்கள்",
                "title": "பாரிஸில் பள்ளி முற்றங்கள் பசுமையான அக்கம்பக்க இடங்களாகின்றன",
                "explanation": "Oasis திட்டத்தின் கீழ் புதுப்பிக்கப்பட்ட முற்றங்களில் செடிகளும் நிழலும் அதிகரிக்கின்றன; மழைநீர் மேலாண்மை மேம்படுகிறது. உள்ளூர் ஏற்பாடுகளின்படி சில முற்றங்கள் பள்ளி நேரத்துக்கு வெளியே குடியிருப்பாளர்களுக்குத் திறக்கப்படுகின்றன.",
                "connection": "உங்கள் பகுதியில் ஏற்கெனவே உள்ள இடங்களைப் பற்றிப் பேச ஒரு யோசனை.",
                "geographyLabel": "பாரிஸ், பிரான்ஸ்"
            },
            "te": {
                "topic": "పరిసరాల్లోని స్థలాలు",
                "title": "పారిస్‌లో బడి ప్రాంగణాలు పచ్చని సామూహిక స్థలాలవుతున్నాయి",
                "explanation": "Oasis కార్యక్రమం పునరుద్ధరించే బడి ప్రాంగణాల్లో పచ్చదనం, నీడ పెరుగుతాయి. వర్షపు నీటి నిర్వహణ మెరుగవుతుంది. స్థానిక ఏర్పాట్ల ప్రకారం కొన్ని ప్రాంగణాలు బడి వేళల తర్వాత నివాసులకు తెరుస్తారు.",
                "connection": "మీ పరిసరాల్లో ఇప్పటికే ఉన్న స్థలాల గురించి చర్చించడానికి ఒక ఆలోచన.",
                "geographyLabel": "పారిస్, ఫ్రాన్స్"
            },
            "th": {
                "topic": "พื้นที่ในย่าน",
                "title": "ปารีสเปลี่ยนลานโรงเรียนเป็นพื้นที่ร่มรื่นของชุมชน",
                "explanation": "โครงการ Oasis เพิ่มต้นไม้และร่มเงา พร้อมปรับปรุงการจัดการน้ำฝนในลานโรงเรียนที่ปรับปรุงใหม่ ลานบางแห่งเปิดให้คนในชุมชนใช้นอกเวลาเรียนตามข้อตกลงในพื้นที่",
                "connection": "แนวคิดสำหรับพูดคุยเรื่องพื้นที่ที่มีอยู่แล้วในย่านของคุณ",
                "geographyLabel": "ปารีส ฝรั่งเศส"
            },
            "tr": {
                "topic": "Mahalle alanları",
                "title": "Paris okul bahçelerini mahalle vahalarına dönüştürüyor",
                "explanation": "Oasis programı yenilediği okul bahçelerine bitki ve gölge kazandırıyor, yağmur suyu yönetimini iyileştiriyor. Bazı bahçeler yerel kurallara göre ders saatleri dışında sakinlere açılıyor.",
                "connection": "Mahallende zaten var olan alanlar için tartışılabilecek bir fikir.",
                "geographyLabel": "Paris, Fransa"
            },
            "uk": {
                "topic": "Простори району",
                "title": "Париж перетворює шкільні подвір’я на оази для району",
                "explanation": "Програма Oasis додає зелені й затінку на шкільних подвір’ях та поліпшує управління дощовою водою. Деякі подвір’я приймають мешканців після уроків згідно з місцевими правилами.",
                "connection": "Ідея для обговорення просторів, які вже є у вашому районі.",
                "geographyLabel": "Париж, Франція"
            },
            "ur": {
                "topic": "محلے کی جگہیں",
                "title": "پیرس اسکولوں کے صحنوں کو محلے کے سبز گوشوں میں بدل رہا ہے",
                "explanation": "Oasis پروگرام تجدید شدہ صحنوں میں سبزہ اور سایہ بڑھاتا اور بارش کے پانی کا انتظام بہتر کرتا ہے۔ مقامی انتظام کے تحت کچھ صحن اسکول کے اوقات کے بعد رہائشیوں کے لیے کھلتے ہیں۔",
                "connection": "اپنے محلے میں پہلے سے موجود جگہوں پر گفتگو کے لیے ایک خیال۔",
                "geographyLabel": "پیرس، فرانس"
            },
            "vi": {
                "topic": "Không gian khu dân cư",
                "title": "Paris biến sân trường thành ốc đảo cho khu dân cư",
                "explanation": "Chương trình Oasis bổ sung cây xanh, bóng mát và cải thiện quản lý nước mưa ở những sân trường được cải tạo. Một số sân mở cửa cho cư dân ngoài giờ học theo quy định địa phương.",
                "connection": "Một ý tưởng để thảo luận về những không gian sẵn có trong khu bạn sống.",
                "geographyLabel": "Paris, Pháp"
            },
            "zh-Hans": {
                "topic": "社区空间",
                "title": "巴黎把校园庭院变成社区绿洲",
                "explanation": "Oasis 项目为改造后的校园庭院增添绿植与树荫，并改善雨水管理。部分庭院按当地安排在课余时间向居民开放。",
                "connection": "可以借此讨论如何利用社区已有的空间。",
                "geographyLabel": "法国巴黎"
            },
            "zh-Hant": {
                "topic": "社區空間",
                "title": "巴黎把校園庭院變成社區綠洲",
                "explanation": "Oasis 計畫為翻新的校園庭院增添植栽與遮蔭，並改善雨水管理。部分庭院依當地安排，在課餘時間開放居民使用。",
                "connection": "這可作為討論如何運用社區現有空間的起點。",
                "geographyLabel": "法國巴黎"
            }
        },
        "format": "elsewhere",
        "distribution": "cross-border",
        "geography": {
            "countryCode": "FR",
            "cityIds": [],
            "label": {
                "en": "Paris, France",
                "ro": "Paris, Franta",
                "it": "Parigi, Francia"
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Neighbourhood spaces",
            "ro": "Spatii de cartier",
            "it": "Spazi di quartiere"
        },
        "source": {
            "publisher": "Ville de Paris",
            "url": "https://www.paris.fr/pages/les-cours-oasis-7389"
        },
        "copy": {
            "ro": {
                "title": "Paris transforma curtile scolilor in oaze de cartier",
                "explanation": "Curti scolare renovate prin programul Oasis includ vegetatie, umbra si o gestionare mai buna a apei de ploaie. Unele primesc si locuitori in afara orelor scolare, conform regulilor locale.",
                "connection": "O idee de discutat pentru spatiile deja existente in cartier."
            },
            "en": {
                "title": "Paris turns schoolyards into neighbourhood oases",
                "explanation": "Schoolyards renovated through the Oasis programme include vegetation, shade and improved rainwater management. Some also welcome residents outside school hours, subject to local arrangements.",
                "connection": "An idea to discuss for spaces your neighbourhood already has."
            },
            "it": {
                "title": "Parigi trasforma i cortili scolastici in oasi di quartiere",
                "explanation": "I cortili rinnovati dal programma Oasis includono vegetazione, ombra e una migliore gestione della pioggia. Alcuni accolgono anche gli abitanti fuori dall'orario scolastico, secondo le regole locali.",
                "connection": "Un'idea da discutere per gli spazi già presenti nel quartiere."
            }
        },
        "publishAt": "2026-11-26T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 2,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-care-contribute-to-research",
        "readingEditions": {
            "fr": {
                "topic": "Sciences participatives",
                "title": "Vous pouvez participer à la recherche sans être spécialiste.",
                "explanation": "Sur Zooniverse, des bénévoles classent des images, des archives et d’autres données issues de recherches réelles. Aucune expérience spécialisée n’est nécessaire. Chaque projet fournit ses propres consignes.",
                "connection": "Choisissez un projet qui vous intéresse et essayez une première tâche."
            },
            "ar": {
                "topic": "التطوع للبحث العلمي",
                "title": "يمكنك المساهمة في البحث دون أن تكون باحثا",
                "explanation": "في Zooniverse يصنّف المتطوعون صورا وسجلات وبيانات بحثية حقيقية أخرى. لا يلزم امتلاك خبرة متخصصة ولكل مشروع تعليماته.",
                "connection": "اختر مشروعا يهمك وجرب إحدى مهامه."
            },
            "bn": {
                "topic": "গবেষণায় স্বেচ্ছাসেবা",
                "title": "গবেষক না হয়েও গবেষণায় অবদান রাখা যায়",
                "explanation": "Zooniverse-এ স্বেচ্ছাসেবকেরা ছবি, নথি ও অন্যান্য বাস্তব গবেষণার তথ্য শ্রেণিবদ্ধ করেন। বিশেষজ্ঞ অভিজ্ঞতা লাগে না। প্রতিটি প্রকল্পের নিজস্ব নির্দেশনা আছে।",
                "connection": "আগ্রহের একটি প্রকল্প বেছে নিয়ে একটি কাজ করে দেখুন।"
            },
            "de": {
                "topic": "Ehrenamt in der Forschung",
                "title": "Auch ohne Fachausbildung kannst du Forschung unterstützen",
                "explanation": "Auf Zooniverse ordnen Freiwillige Bilder, Dokumente und andere echte Forschungsdaten ein. Fachkenntnisse sind nicht nötig. Jedes Projekt stellt eigene Anleitungen bereit.",
                "connection": "Wähle ein Projekt, das dich interessiert, und probiere eine Aufgabe aus."
            },
            "es": {
                "topic": "Voluntariado científico",
                "title": "Puedes contribuir a la investigación sin ser especialista",
                "explanation": "En Zooniverse, los voluntarios clasifican imágenes, documentos y otros datos de investigaciones reales. No se requiere experiencia especializada y cada proyecto facilita sus instrucciones.",
                "connection": "Elige un proyecto que te interese y prueba una tarea."
            },
            "fa": {
                "topic": "داوطلبی در پژوهش",
                "title": "برای کمک به پژوهش لازم نیست پژوهشگر باشید",
                "explanation": "در Zooniverse داوطلبان تصاویر، اسناد و دیگر داده‌های واقعی پژوهش را دسته‌بندی می‌کنند. نیازی به تجربه تخصصی نیست و هر پروژه راهنمای خودش را دارد.",
                "connection": "پروژه‌ای جالب انتخاب کنید و یکی از کارهای آن را امتحان کنید."
            },
            "fil": {
                "topic": "Pagboboluntaryo sa pananaliksik",
                "title": "Puwedeng mag-ambag sa pananaliksik kahit hindi mananaliksik",
                "explanation": "Sa Zooniverse, inuuri ng mga boluntaryo ang mga larawan, dokumento at iba pang tunay na datos ng pananaliksik. Hindi kailangan ng espesyal na karanasan at may sariling tagubilin ang bawat proyekto.",
                "connection": "Pumili ng proyektong interesado ka at subukan ang isang gawain."
            },
            "he": {
                "topic": "התנדבות במחקר",
                "title": "אפשר לתרום למחקר גם בלי להיות חוקרים",
                "explanation": "ב־Zooniverse מתנדבים ממיינים תמונות, מסמכים ונתוני מחקר אמיתיים אחרים. אין צורך בניסיון מקצועי ולכל מיזם הוראות משלו.",
                "connection": "בחרו מיזם שמעניין אתכם ונסו משימה אחת."
            },
            "hi": {
                "topic": "शोध में स्वयंसेवा",
                "title": "शोधकर्ता हुए बिना भी शोध में योगदान दें",
                "explanation": "Zooniverse पर स्वयंसेवक तस्वीरों, अभिलेखों और दूसरे वास्तविक शोध डेटा का वर्गीकरण करते हैं। विशेषज्ञ अनुभव ज़रूरी नहीं है। हर परियोजना के अपने निर्देश हैं।",
                "connection": "रुचि की परियोजना चुनें और उसका एक काम आज़माएँ।"
            },
            "id": {
                "topic": "Relawan penelitian",
                "title": "Anda bisa membantu penelitian tanpa menjadi peneliti",
                "explanation": "Di Zooniverse, relawan mengelompokkan gambar, arsip dan data penelitian nyata lainnya. Pengalaman khusus tidak diperlukan. Setiap proyek memiliki petunjuk sendiri.",
                "connection": "Pilih proyek yang menarik dan coba satu tugas."
            },
            "ja": {
                "topic": "研究ボランティア",
                "title": "研究者でなくても研究に協力できる",
                "explanation": "Zooniverse ではボランティアが画像や記録など実際の研究データを分類します。専門経験は不要で、各プロジェクトに個別の手引きがあります。",
                "connection": "興味のあるプロジェクトを選び、作業を一つ試してみましょう。"
            },
            "ko": {
                "topic": "연구 자원봉사",
                "title": "연구자가 아니어도 연구에 기여할 수 있습니다",
                "explanation": "Zooniverse에서는 자원봉사자가 이미지, 기록 등 실제 연구 자료를 분류합니다. 전문 경험은 필요 없으며 프로젝트마다 지침이 있습니다.",
                "connection": "관심 있는 프로젝트를 골라 과제 하나를 해 보세요."
            },
            "ms": {
                "topic": "Sukarelawan penyelidikan",
                "title": "Anda boleh menyumbang tanpa menjadi penyelidik",
                "explanation": "Di Zooniverse, sukarelawan mengelaskan imej, rekod dan data penyelidikan sebenar yang lain. Pengalaman khusus tidak diperlukan. Setiap projek menyediakan arahan sendiri.",
                "connection": "Pilih projek yang menarik minat anda dan cuba satu tugasan."
            },
            "nl": {
                "topic": "Vrijwilligers in de wetenschap",
                "title": "Ook zonder onderzoekservaring kun je de wetenschap helpen",
                "explanation": "Op Zooniverse ordenen vrijwilligers beelden, documenten en andere echte onderzoeksgegevens. Vakkennis is niet vereist en elk project geeft eigen instructies.",
                "connection": "Kies een project dat je aanspreekt en probeer een taak."
            },
            "pl": {
                "topic": "Wolontariat naukowy",
                "title": "Możesz pomóc w badaniach bez specjalistycznej wiedzy",
                "explanation": "W Zooniverse wolontariusze klasyfikują obrazy, dokumenty i inne rzeczywiste dane badawcze. Doświadczenie specjalistyczne nie jest wymagane. Każdy projekt ma własne instrukcje.",
                "connection": "Wybierz interesujący projekt i wypróbuj jedno zadanie."
            },
            "pt": {
                "topic": "Voluntariado científico",
                "title": "Podes contribuir para a investigação sem ser especialista",
                "explanation": "Na Zooniverse, voluntários classificam imagens, documentos e outros dados de investigação reais. Não é necessária experiência especializada e cada projeto tem instruções próprias.",
                "connection": "Escolhe um projeto que te interesse e experimenta uma tarefa."
            },
            "ru": {
                "topic": "Волонтёрство в науке",
                "title": "Помогать исследованиям можно и без научного опыта",
                "explanation": "На Zooniverse волонтёры классифицируют изображения, документы и другие реальные исследовательские данные. Специальный опыт не нужен. У каждого проекта свои инструкции.",
                "connection": "Выберите интересный проект и попробуйте выполнить одно задание."
            },
            "sw": {
                "topic": "Kujitolea katika utafiti",
                "title": "Unaweza kusaidia utafiti bila kuwa mtafiti",
                "explanation": "Kwenye Zooniverse, watu wanaojitolea huainisha picha, nyaraka na data nyingine halisi za utafiti. Uzoefu wa kitaalamu hauhitajiki na kila mradi una maelekezo yake.",
                "connection": "Chagua mradi unaokuvutia na ujaribu kazi moja."
            },
            "ta": {
                "topic": "ஆராய்ச்சியில் தன்னார்வப் பணி",
                "title": "ஆராய்ச்சியாளராக இல்லாமலும் ஆராய்ச்சிக்கு உதவலாம்",
                "explanation": "Zooniverse-இல் தன்னார்வலர்கள் படங்கள், பதிவுகள் மற்றும் பிற உண்மையான ஆய்வுத் தரவுகளை வகைப்படுத்துகிறார்கள். சிறப்புப் பயிற்சி தேவையில்லை. ஒவ்வொரு திட்டத்துக்கும் தனி வழிமுறைகள் உள்ளன.",
                "connection": "பிடித்த திட்டத்தைத் தேர்வு செய்து ஒரு பணியை முயன்று பாருங்கள்."
            },
            "te": {
                "topic": "పరిశోధనలో స్వచ్ఛంద సేవ",
                "title": "పరిశోధకులు కాకుండానే పరిశోధనకు తోడ్పడవచ్చు",
                "explanation": "Zooniverseలో వాలంటీర్లు చిత్రాలు, రికార్డులు, ఇతర నిజమైన పరిశోధన డేటాను వర్గీకరిస్తారు. నిపుణుల అనుభవం అవసరం లేదు. ప్రతి ప్రాజెక్టుకు సొంత సూచనలు ఉంటాయి.",
                "connection": "ఆసక్తికరమైన ప్రాజెక్టును ఎంచుకుని ఒక పని ప్రయత్నించండి."
            },
            "th": {
                "topic": "อาสาสมัครงานวิจัย",
                "title": "ไม่ใช่นักวิจัยก็ช่วยงานวิจัยได้",
                "explanation": "บน Zooniverse อาสาสมัครช่วยจัดประเภทภาพ เอกสาร และข้อมูลวิจัยจริงอื่น ๆ ไม่ต้องมีประสบการณ์เฉพาะทาง แต่ละโครงการมีคำแนะนำของตนเอง",
                "connection": "เลือกโครงการที่สนใจแล้วลองทำหนึ่งงาน"
            },
            "tr": {
                "topic": "Araştırmada gönüllülük",
                "title": "Araştırmacı olmadan da bilime katkı sunabilirsin",
                "explanation": "Zooniverse'te gönüllüler görüntüleri, belgeleri ve diğer gerçek araştırma verilerini sınıflandırır. Uzmanlık gerekmez. Her projenin kendi yönergeleri vardır.",
                "connection": "İlgini çeken bir proje seç ve bir görev dene."
            },
            "uk": {
                "topic": "Волонтерство в науці",
                "title": "Долучитися до дослідження можна й без фахового досвіду",
                "explanation": "У Zooniverse волонтери класифікують зображення, документи та інші реальні дослідницькі дані. Фаховий досвід не обов’язковий. Кожен проєкт має власні інструкції.",
                "connection": "Виберіть цікавий проєкт і спробуйте виконати одне завдання."
            },
            "ur": {
                "topic": "تحقیق میں رضاکارانہ شرکت",
                "title": "محقق بنے بغیر بھی تحقیق میں حصہ لیا جا سکتا ہے",
                "explanation": "Zooniverse پر رضاکار تصاویر، دستاویزات اور دیگر حقیقی تحقیقی ڈیٹا کی درجہ بندی کرتے ہیں۔ خصوصی تجربہ ضروری نہیں اور ہر منصوبے کی اپنی ہدایات ہیں۔",
                "connection": "اپنی دلچسپی کا منصوبہ چنیں اور ایک کام آزما کر دیکھیں۔"
            },
            "vi": {
                "topic": "Tình nguyện trong nghiên cứu",
                "title": "Bạn có thể góp sức mà không cần là nhà nghiên cứu",
                "explanation": "Trên Zooniverse, tình nguyện viên phân loại hình ảnh, hồ sơ và các dữ liệu nghiên cứu thực tế khác. Không cần kinh nghiệm chuyên môn và mỗi dự án có hướng dẫn riêng.",
                "connection": "Chọn một dự án bạn quan tâm và thử làm một nhiệm vụ."
            },
            "zh-Hans": {
                "topic": "科研志愿服务",
                "title": "不是研究人员，也可以参与科研",
                "explanation": "在 Zooniverse，志愿者为图像、档案和其他真实科研数据分类。无需专业经验，每个项目都有自己的操作说明。",
                "connection": "选一个感兴趣的项目，试做一项任务。"
            },
            "zh-Hant": {
                "topic": "研究志工",
                "title": "沒有研究背景也能參與研究",
                "explanation": "在 Zooniverse，志工為影像、檔案及其他真實研究資料分類。無須專業經驗，每項計畫都有自己的操作說明。",
                "connection": "選一項有興趣的計畫，試做一項任務。"
            }
        },
        "format": "care",
        "category": "13000000",
        "topic": {
            "en": "Volunteer research",
            "ro": "Voluntariat pentru cercetare",
            "it": "Volontariato per la ricerca"
        },
        "source": {
            "publisher": "Zooniverse",
            "url": "https://www.zooniverse.org/about"
        },
        "copy": {
            "ro": {
                "title": "Poti contribui la cercetare fara sa fii cercetator",
                "explanation": "Pe Zooniverse, voluntarii clasifica imagini, documente si alte date reale pentru proiecte de cercetare. Nu este necesara experienta de specialitate, dar fiecare proiect are propriile instructiuni.",
                "connection": "Alege un proiect care te intereseaza si incearca o sarcina."
            },
            "en": {
                "title": "You can contribute to research without being a researcher",
                "explanation": "On Zooniverse, volunteers classify images, records and other real research data. Specialist experience is not required, but each project has its own instructions.",
                "connection": "Choose a project that interests you and try a task."
            },
            "it": {
                "title": "Puoi contribuire alla ricerca senza essere un ricercatore",
                "explanation": "Su Zooniverse, i volontari classificano immagini, documenti e altri dati reali per la ricerca. Non serve esperienza specialistica, ma ogni progetto ha istruzioni proprie.",
                "connection": "Scegli un progetto che ti interessa e prova un'attività."
            }
        },
        "publishAt": "2026-11-27T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "kind": "knowledge",
        "id": "dlkt-elsewhere-nsw-fuelcheck",
        "revision": 1,
        "category": "04000000",
        "format": "elsewhere",
        "distribution": "cross-border",
        "topic": {
            "en": "Fuel price comparison",
            "ro": "Compararea prețurilor carburanților",
            "it": "Confronto prezzi carburanti"
        },
        "source": {
            "publisher": "NSW Government",
            "url": "https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices"
        },
        "geography": {
            "countryCode": "AU",
            "cityIds": [],
            "label": {
                "en": "New South Wales, Australia",
                "ro": "New South Wales, Australia",
                "it": "Nuovo Galles del Sud, Australia"
            }
        },
        "copy": {
            "en": {
                "title": "In New South Wales, drivers can compare fuel prices before choosing a station.",
                "explanation": "The NSW Government's free FuelCheck service displays current fuel prices at different stations, helping drivers compare options before refuelling.",
                "connection": "Look for a reliable local comparison service, compare the same fuel type, and consider distance. Use your phone only when you are not driving."
            },
            "ro": {
                "title": "În New South Wales, șoferii pot compara prețurile carburanților înainte să aleagă o benzinărie.",
                "explanation": "Serviciul gratuit FuelCheck, oferit de autoritățile din NSW, afișează prețurile actuale la diferite benzinării, pentru a facilita compararea opțiunilor înainte de alimentare.",
                "connection": "Verifică dacă există un comparator local de încredere, compară același tip de carburant și ia în calcul distanța. Nu folosi telefonul la volan."
            },
            "it": {
                "title": "Nel Nuovo Galles del Sud, gli automobilisti possono confrontare i prezzi dei carburanti prima di scegliere una stazione.",
                "explanation": "Il servizio gratuito FuelCheck del governo del Nuovo Galles del Sud mostra i prezzi correnti dei carburanti presso diverse stazioni, aiutando a confrontare le opzioni prima del rifornimento.",
                "connection": "Cerca un servizio locale affidabile, confronta lo stesso tipo di carburante e considera la distanza. Non usare il telefono mentre guidi."
            }
        },
        "reviewedAt": "2026-11-26T20:33:43.000Z",
        "reviewBy": "2026-12-26T20:33:43.000Z"
    },
    {
        "id": "grace-hopper-born-december-9",
        "kind": "knowledge",
        "revision": 1,
        "category": "13000000",
        "format": "on-this-day",
        "calendarDay": "12-09",
        "topic": {
            "en": "Technology history",
            "ro": "Istoria tehnologiei",
            "it": "Storia della tecnologia"
        },
        "source": {
            "publisher": "Mary Cochran, Arlington National Cemetery / DVIDS",
            "url": "https://www.dvidshub.net/video/442304/rear-admiral-grace-hopper-honored-anc"
        },
        "copy": {
            "en": {
                "title": "Grace Hopper was born on 9 December 1906",
                "explanation": "In 1944, Hopper helped program the Harvard Mark I computer.",
                "connection": "Decades later, the Cray XE6 supercomputer at Berkeley Lab was named for her."
            },
            "ro": {
                "title": "Grace Hopper s-a nascut pe 9 decembrie 1906",
                "explanation": "In 1944, Hopper a contribuit la programarea calculatorului Harvard Mark I.",
                "connection": "Cateva decenii mai tarziu, supercalculatorul Cray XE6 de la Berkeley Lab a primit numele ei."
            },
            "it": {
                "title": "Grace Hopper nacque il 9 dicembre 1906",
                "explanation": "Nel 1944 Hopper contribuì a programmare il computer Harvard Mark I.",
                "connection": "Decenni dopo, il supercomputer Cray XE6 del Berkeley Lab ricevette il suo nome."
            }
        },
        "readingEditions": {
            "fr": {
                "topic": "Histoire de l’informatique",
                "title": "Grace Hopper est née le 9 décembre 1906",
                "explanation": "En 1944, Hopper a contribué à programmer le calculateur Harvard Mark I.",
                "connection": "Des décennies plus tard, le supercalculateur Cray XE6 du Berkeley Lab a reçu son nom."
            },
            "es": {
                "topic": "Historia de la informática",
                "title": "Grace Hopper nació el 9 de diciembre de 1906",
                "explanation": "En 1944, Hopper participó en la programación del ordenador Harvard Mark I.",
                "connection": "Décadas después, el superordenador Cray XE6 de Berkeley Lab recibió su nombre."
            },
            "pt": {
                "topic": "História da informática",
                "title": "Grace Hopper nasceu a 9 de dezembro de 1906",
                "explanation": "Em 1944, Hopper ajudou a programar o computador Harvard Mark I.",
                "connection": "Décadas mais tarde, o supercomputador Cray XE6 do Berkeley Lab recebeu o seu nome."
            },
            "de": {
                "topic": "Computergeschichte",
                "title": "Grace Hopper wurde am 9. Dezember 1906 geboren",
                "explanation": "1944 arbeitete Hopper an der Programmierung des Rechners Harvard Mark I mit.",
                "connection": "Jahrzehnte später wurde der Supercomputer Cray XE6 am Berkeley Lab nach ihr benannt."
            },
            "nl": {
                "topic": "Computergeschiedenis",
                "title": "Grace Hopper werd geboren op 9 december 1906",
                "explanation": "In 1944 hielp Hopper bij het programmeren van de Harvard Mark I.",
                "connection": "Tientallen jaren later werd de Cray XE6-supercomputer van Berkeley Lab naar haar vernoemd."
            },
            "pl": {
                "topic": "Historia informatyki",
                "title": "Grace Hopper urodziła się 9 grudnia 1906 roku",
                "explanation": "W 1944 roku Hopper uczestniczyła w programowaniu komputera Harvard Mark I.",
                "connection": "Po kilkudziesięciu latach jej nazwiskiem nazwano superkomputer Cray XE6 w Berkeley Lab."
            },
            "tr": {
                "topic": "Bilişim tarihi",
                "title": "Grace Hopper 9 Aralık 1906’da doğdu",
                "explanation": "Hopper, 1944'te Harvard Mark I bilgisayarının programlanmasına katkıda bulundu.",
                "connection": "On yıllar sonra Berkeley Lab'daki Cray XE6 süper bilgisayarına onun adı verildi."
            },
            "ru": {
                "topic": "История вычислительной техники",
                "title": "Грейс Хоппер родилась 9 декабря 1906 года",
                "explanation": "В 1944 году Хоппер участвовала в программировании компьютера Harvard Mark I.",
                "connection": "Спустя десятилетия в её честь назвали суперкомпьютер Cray XE6 в лаборатории Беркли."
            },
            "uk": {
                "topic": "Історія обчислювальної техніки",
                "title": "Грейс Гоппер народилася 9 грудня 1906 року",
                "explanation": "У 1944 році Гоппер брала участь у програмуванні комп'ютера Harvard Mark I.",
                "connection": "Через кілька десятиліть на її честь назвали суперкомп'ютер Cray XE6 у лабораторії Берклі."
            },
            "ar": {
                "topic": "تاريخ الحوسبة",
                "title": "وُلدت غريس هوبر في 9 ديسمبر 1906",
                "explanation": "في عام 1944، ساهمت هوبر في برمجة حاسوب Harvard Mark I.",
                "connection": "وبعد عقود، حمل الحاسوب الفائق Cray XE6 في مختبر بيركلي اسمها."
            },
            "he": {
                "topic": "היסטוריה של המחשוב",
                "title": "גרייס הופר נולדה ב־9 בדצמבר 1906",
                "explanation": "בשנת 1944 השתתפה הופר בתכנות המחשב Harvard Mark I.",
                "connection": "כעבור עשרות שנים נקרא מחשב העל Cray XE6 במעבדת ברקלי על שמה."
            },
            "fa": {
                "topic": "تاریخ رایانه",
                "title": "گریس هاپر در ۹ دسامبر ۱۹۰۶ به دنیا آمد",
                "explanation": "هاپر در سال ۱۹۴۴ در برنامه‌نویسی رایانهٔ Harvard Mark I مشارکت داشت.",
                "connection": "چند دهه بعد، ابررایانهٔ Cray XE6 در آزمایشگاه برکلی به افتخار او نام‌گذاری شد."
            },
            "ur": {
                "topic": "کمپیوٹر کی تاریخ",
                "title": "گریس ہوپر 9 دسمبر 1906 کو پیدا ہوئیں",
                "explanation": "1944 میں ہوپر نے Harvard Mark I کمپیوٹر کی پروگرامنگ میں حصہ لیا۔",
                "connection": "کئی دہائیوں بعد برکلے لیب کے Cray XE6 سپر کمپیوٹر کو ان کا نام دیا گیا۔"
            },
            "hi": {
                "topic": "कंप्यूटर का इतिहास",
                "title": "ग्रेस हॉपर का जन्म 9 दिसंबर 1906 को हुआ था",
                "explanation": "1944 में हॉपर ने Harvard Mark I कंप्यूटर की प्रोग्रामिंग में योगदान दिया।",
                "connection": "कई दशकों बाद बर्कले लैब के Cray XE6 सुपरकंप्यूटर का नाम उनके सम्मान में रखा गया।"
            },
            "bn": {
                "topic": "কম্পিউটারের ইতিহাস",
                "title": "১৯০৬ সালের ৯ ডিসেম্বর গ্রেস হপারের জন্ম",
                "explanation": "১৯৪৪ সালে হপার Harvard Mark I কম্পিউটারের প্রোগ্রামিংয়ে অবদান রাখেন।",
                "connection": "কয়েক দশক পরে বার্কলে ল্যাবের Cray XE6 সুপারকম্পিউটারের নাম তাঁর সম্মানে রাখা হয়।"
            },
            "zh-Hans": {
                "topic": "计算机史",
                "title": "格蕾丝·霍珀出生于1906年12月9日",
                "explanation": "1944年，霍珀参与了 Harvard Mark I 计算机的编程工作。",
                "connection": "几十年后，伯克利实验室的一台 Cray XE6 超级计算机以她的名字命名。"
            },
            "zh-Hant": {
                "topic": "電腦史",
                "title": "葛麗絲·霍普生於1906年12月9日",
                "explanation": "1944年，霍普參與了 Harvard Mark I 電腦的程式設計工作。",
                "connection": "數十年後，柏克萊實驗室的一台 Cray XE6 超級電腦以她的名字命名。"
            },
            "ja": {
                "topic": "コンピューターの歴史",
                "title": "1906年12月9日、グレース・ホッパーが誕生",
                "explanation": "1944年、ホッパーは Harvard Mark I のプログラミングに携わりました。",
                "connection": "数十年後、バークレー研究所のスーパーコンピューター Cray XE6 には彼女の名が付けられました。"
            },
            "ko": {
                "topic": "컴퓨터의 역사",
                "title": "1906년 12월 9일, 그레이스 호퍼가 태어났다",
                "explanation": "1944년 호퍼는 Harvard Mark I 컴퓨터의 프로그래밍에 참여했습니다.",
                "connection": "수십 년 뒤 버클리 연구소의 Cray XE6 슈퍼컴퓨터에 호퍼의 이름이 붙었습니다."
            },
            "id": {
                "topic": "Sejarah komputer",
                "title": "Grace Hopper lahir pada 9 Desember 1906",
                "explanation": "Pada 1944, Hopper ikut memprogram komputer Harvard Mark I.",
                "connection": "Beberapa dasawarsa kemudian, superkomputer Cray XE6 di Berkeley Lab diberi nama untuk menghormatinya."
            },
            "ms": {
                "topic": "Sejarah komputer",
                "title": "Grace Hopper lahir pada 9 Disember 1906",
                "explanation": "Pada tahun 1944, Hopper membantu memprogramkan komputer Harvard Mark I.",
                "connection": "Beberapa dekad kemudian, superkomputer Cray XE6 di Berkeley Lab dinamakan sempena beliau."
            },
            "fil": {
                "topic": "Kasaysayan ng kompyuter",
                "title": "Ipinanganak si Grace Hopper noong Disyembre 9, 1906",
                "explanation": "Noong 1944, tumulong si Hopper sa pagprograma ng computer na Harvard Mark I.",
                "connection": "Makalipas ang ilang dekada, ipinangalan sa kaniya ang supercomputer na Cray XE6 sa Berkeley Lab."
            },
            "sw": {
                "topic": "Historia ya kompyuta",
                "title": "Grace Hopper alizaliwa tarehe 9 Desemba 1906",
                "explanation": "Mwaka 1944, Hopper alishiriki katika kuandika programu za kompyuta ya Harvard Mark I.",
                "connection": "Miongo kadhaa baadaye, kompyuta kuu ya Cray XE6 katika maabara ya Berkeley ilipewa jina lake."
            },
            "ta": {
                "topic": "கணினி வரலாறு",
                "title": "கிரேஸ் ஹாப்பர் 1906 டிசம்பர் 9 அன்று பிறந்தார்",
                "explanation": "1944 ஆம் ஆண்டில் Harvard Mark I கணினிக்கு நிரல் எழுதுவதில் ஹாப்பர் பங்காற்றினார்.",
                "connection": "பல பத்தாண்டுகளுக்குப் பின் பெர்க்லி ஆய்வகத்தின் Cray XE6 மீத்திறன் கணினிக்கு அவரது பெயர் சூட்டப்பட்டது."
            },
            "te": {
                "topic": "కంప్యూటర్ల చరిత్ర",
                "title": "గ్రేస్ హాపర్ 1906 డిసెంబర్ 9న జన్మించారు",
                "explanation": "1944లో Harvard Mark I కంప్యూటర్‌కు ప్రోగ్రామ్‌లు రాయడంలో హాపర్ పాల్గొన్నారు.",
                "connection": "కొన్ని దశాబ్దాల తర్వాత బర్కిలీ ల్యాబ్‌లోని Cray XE6 సూపర్‌కంప్యూటర్‌కు ఆమె పేరు పెట్టారు."
            },
            "th": {
                "topic": "ประวัติศาสตร์คอมพิวเตอร์",
                "title": "เกรซ ฮอปเปอร์ เกิดเมื่อวันที่ 9 ธันวาคม ค.ศ. 1906",
                "explanation": "ในปี 1944 ฮอปเปอร์มีส่วนร่วมในการเขียนโปรแกรมให้คอมพิวเตอร์ Harvard Mark I",
                "connection": "หลายทศวรรษต่อมา ซูเปอร์คอมพิวเตอร์ Cray XE6 ของห้องปฏิบัติการเบิร์กลีย์ได้รับการตั้งชื่อตามเธอ"
            },
            "vi": {
                "topic": "Lịch sử máy tính",
                "title": "Grace Hopper sinh ngày 9 tháng 12 năm 1906",
                "explanation": "Năm 1944, Hopper tham gia lập trình máy tính Harvard Mark I.",
                "connection": "Nhiều thập kỷ sau, siêu máy tính Cray XE6 ở Phòng thí nghiệm Berkeley được đặt theo tên bà."
            }
        },
        "reviewedAt": "2026-12-08T21:50:00.000Z",
        "reviewBy": "2027-06-06T21:50:00.000Z"
    }
];
export const KNOWLEDGE_CARDS = Object.freeze(validateKnowledgeCatalog(reviewed));
