import type {Locale} from './locale.js';

export interface EditorialTranslationMessages {
 readonly translate:string;
 readonly loading:string;
 readonly unavailable:string;
 readonly pending:string;
 readonly showOriginal:string;
 readonly alreadyOriginal:string;
 readonly reviewed:string;
 readonly machine:string;
 readonly details:string;
}
type Copy=readonly [string,string,string,string,string,string,string,string,string];
/** UI copy is separate from editorial text. No dynamically translated fallback or source-language filter. */
const copy:Readonly<Record<Locale,Copy>>=Object.freeze({
 en:['Translate with Google Translate','Translating…','Translation is unavailable. The original remains available.','Translation is in progress. Try again shortly.','Show original','The original is already in the selected language.','Reviewed wording','Automatic translation','About this translation'],
 ro:['Tradu cu Google Translate','Se traduce…','Traducerea nu este disponibilă. Originalul rămâne disponibil.','Traducerea este în curs. Încearcă din nou în curând.','Arată originalul','Originalul este deja în limba selectată.','Formulare verificată','Traducere automată','Despre această traducere'],
 fr:['Traduire avec Google Translate','Traduction en cours…','La traduction est indisponible. Le texte original reste accessible.','La traduction est en cours. Réessayez dans un instant.','Afficher l’original','Le texte original est déjà dans la langue sélectionnée.','Formulation vérifiée','Traduction automatique','À propos de cette traduction'],
 es:['Traducir con Google Translate','Traduciendo…','La traducción no está disponible. El original sigue disponible.','La traducción está en curso. Inténtalo de nuevo en unos instantes.','Mostrar original','El original ya está en el idioma seleccionado.','Redacción revisada','Traducción automática','Acerca de esta traducción'],
 pt:['Traduzir com Google Translate','A traduzir…','A tradução não está disponível. O original continua disponível.','A tradução está em curso. Tente novamente dentro de instantes.','Mostrar original','O original já está no idioma selecionado.','Texto revisto','Tradução automática','Sobre esta tradução'],
 de:['Mit Google Translate übersetzen','Wird übersetzt…','Die Übersetzung ist nicht verfügbar. Das Original bleibt verfügbar.','Die Übersetzung läuft. Bitte versuchen Sie es gleich erneut.','Original anzeigen','Das Original ist bereits in der ausgewählten Sprache.','Geprüfte Formulierung','Automatische Übersetzung','Über diese Übersetzung'],
 it:['Traduci con Google Translate','Traduzione in corso…','La traduzione non è disponibile. Il testo originale resta disponibile.','La traduzione è in corso. Riprova tra poco.','Mostra originale','Il testo originale è già nella lingua selezionata.','Testo verificato','Traduzione automatica','Informazioni su questa traduzione'],
 nl:['Vertalen met Google Translate','Bezig met vertalen…','De vertaling is niet beschikbaar. Het origineel blijft beschikbaar.','De vertaling wordt gemaakt. Probeer het zo opnieuw.','Origineel tonen','Het origineel is al in de gekozen taal.','Gecontroleerde tekst','Automatische vertaling','Over deze vertaling'],
 pl:['Przetłumacz z Google Translate','Trwa tłumaczenie…','Tłumaczenie jest niedostępne. Oryginał pozostaje dostępny.','Tłumaczenie jest w toku. Spróbuj ponownie za chwilę.','Pokaż oryginał','Oryginał jest już w wybranym języku.','Sprawdzone brzmienie','Tłumaczenie automatyczne','O tym tłumaczeniu'],
 tr:['Google Translate ile çevir','Çevriliyor…','Çeviri kullanılamıyor. Özgün metne erişebilirsiniz.','Çeviri sürüyor. Kısa bir süre sonra yeniden deneyin.','Özgün metni göster','Özgün metin zaten seçilen dilde.','İncelenmiş ifade','Otomatik çeviri','Bu çeviri hakkında'],
 ru:['Перевести с Google Translate','Выполняется перевод…','Перевод недоступен. Оригинал по-прежнему доступен.','Перевод выполняется. Повторите попытку чуть позже.','Показать оригинал','Оригинал уже написан на выбранном языке.','Проверенная формулировка','Автоматический перевод','Об этом переводе'],
 uk:['Перекласти за допомогою Google Translate','Триває переклад…','Переклад недоступний. Оригінал залишається доступним.','Переклад триває. Спробуйте ще раз трохи згодом.','Показати оригінал','Оригінал уже написано вибраною мовою.','Перевірене формулювання','Автоматичний переклад','Про цей переклад'],
 ar:['ترجمة باستخدام Google Translate','جارٍ الترجمة…','الترجمة غير متاحة. يبقى النص الأصلي متاحًا.','الترجمة قيد التنفيذ. حاول مجددًا بعد قليل.','عرض النص الأصلي','النص الأصلي مكتوب بالفعل باللغة المختارة.','صياغة تمت مراجعتها','ترجمة آلية','حول هذه الترجمة'],
 he:['תרגום באמצעות Google Translate','מתבצע תרגום…','התרגום אינו זמין. הטקסט המקורי עדיין זמין.','התרגום מתבצע. אפשר לנסות שוב בעוד זמן קצר.','הצגת המקור','המקור כבר כתוב בשפה שנבחרה.','נוסח שנבדק','תרגום אוטומטי','על התרגום הזה'],
 fa:['ترجمه با Google Translate','در حال ترجمه…','ترجمه در دسترس نیست. متن اصلی همچنان در دسترس است.','ترجمه در حال انجام است. کمی بعد دوباره تلاش کنید.','نمایش متن اصلی','متن اصلی از قبل به زبان انتخاب‌شده است.','متن بازبینی‌شده','ترجمه ماشینی','درباره این ترجمه'],
 ur:['Google Translate سے ترجمہ کریں','ترجمہ ہو رہا ہے…','ترجمہ دستیاب نہیں۔ اصل متن دستیاب ہے۔','ترجمہ جاری ہے۔ کچھ دیر بعد دوبارہ کوشش کریں۔','اصل متن دکھائیں','اصل متن پہلے ہی منتخب زبان میں ہے۔','نظرثانی شدہ عبارت','خودکار ترجمہ','اس ترجمے کے بارے میں'],
 hi:['Google Translate से अनुवाद करें','अनुवाद हो रहा है…','अनुवाद उपलब्ध नहीं है। मूल पाठ उपलब्ध है।','अनुवाद जारी है। थोड़ी देर बाद फिर कोशिश करें।','मूल पाठ दिखाएँ','मूल पाठ पहले से चुनी हुई भाषा में है।','समीक्षित शब्दांकन','स्वचालित अनुवाद','इस अनुवाद के बारे में'],
 bn:['Google Translate দিয়ে অনুবাদ করুন','অনুবাদ হচ্ছে…','অনুবাদ পাওয়া যাচ্ছে না। মূল লেখা উপলব্ধ আছে।','অনুবাদ চলছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।','মূল লেখা দেখান','মূল লেখা আগে থেকেই নির্বাচিত ভাষায় রয়েছে।','পর্যালোচিত ভাষ্য','স্বয়ংক্রিয় অনুবাদ','এই অনুবাদ সম্পর্কে'],
 'zh-Hans':['使用 Google Translate 翻译','正在翻译…','翻译暂不可用。仍可阅读原文。','正在进行翻译。请稍后重试。','显示原文','原文已是所选语言。','已审核的措辞','自动翻译','关于此翻译'],
 'zh-Hant':['使用 Google Translate 翻譯','正在翻譯…','翻譯暫時無法使用。仍可閱讀原文。','正在進行翻譯。請稍後重試。','顯示原文','原文已是所選語言。','已審核的措辭','自動翻譯','關於此翻譯'],
 ja:['Google Translate で翻訳','翻訳中…','翻訳を利用できません。原文は引き続き表示できます。','翻訳処理中です。しばらくしてから再試行してください。','原文を表示','原文はすでに選択した言語で書かれています。','確認済みの表現','自動翻訳','この翻訳について'],
 ko:['Google Translate로 번역','번역 중…','번역을 사용할 수 없습니다. 원문은 계속 볼 수 있습니다.','번역이 진행 중입니다. 잠시 후 다시 시도하세요.','원문 보기','원문이 이미 선택한 언어로 되어 있습니다.','검토된 문구','자동 번역','이 번역에 관하여'],
 id:['Terjemahkan dengan Google Translate','Sedang menerjemahkan…','Terjemahan tidak tersedia. Teks asli tetap tersedia.','Terjemahan sedang diproses. Coba lagi sebentar lagi.','Tampilkan teks asli','Teks asli sudah dalam bahasa yang dipilih.','Redaksi yang telah ditinjau','Terjemahan otomatis','Tentang terjemahan ini'],
 ms:['Terjemah dengan Google Translate','Sedang menterjemah…','Terjemahan tidak tersedia. Teks asal masih tersedia.','Terjemahan sedang diproses. Cuba lagi sebentar nanti.','Paparkan teks asal','Teks asal sudah dalam bahasa yang dipilih.','Teks yang telah disemak','Terjemahan automatik','Tentang terjemahan ini'],
 vi:['Dịch bằng Google Translate','Đang dịch…','Bản dịch không khả dụng. Bạn vẫn có thể đọc bản gốc.','Bản dịch đang được xử lý. Vui lòng thử lại sau ít phút.','Hiển thị bản gốc','Bản gốc đã được viết bằng ngôn ngữ đã chọn.','Cách diễn đạt đã được kiểm tra','Bản dịch tự động','Về bản dịch này'],
 th:['แปลด้วย Google Translate','กำลังแปล…','ไม่สามารถแปลได้ แต่ยังอ่านต้นฉบับได้','กำลังดำเนินการแปล โปรดลองอีกครั้งในอีกสักครู่','แสดงต้นฉบับ','ต้นฉบับเป็นภาษาที่เลือกอยู่แล้ว','ข้อความที่ผ่านการตรวจทาน','คำแปลอัตโนมัติ','เกี่ยวกับคำแปลนี้'],
 sw:['Tafsiri kwa Google Translate','Inatafsiri…','Tafsiri haipatikani. Maandishi asilia bado yanapatikana.','Tafsiri inaendelea. Jaribu tena baada ya muda mfupi.','Onyesha maandishi asilia','Maandishi asilia tayari yako katika lugha iliyochaguliwa.','Maneno yaliyopitiwa','Tafsiri ya kiotomatiki','Kuhusu tafsiri hii'],
 ta:['Google Translate மூலம் மொழிபெயர்','மொழிபெயர்க்கப்படுகிறது…','மொழிபெயர்ப்பு கிடைக்கவில்லை. மூல உரையை இன்னும் படிக்கலாம்.','மொழிபெயர்ப்பு நடைபெறுகிறது. சிறிது நேரம் கழித்து மீண்டும் முயலவும்.','மூல உரையைக் காட்டு','மூல உரை ஏற்கனவே தேர்ந்தெடுத்த மொழியில் உள்ளது.','மதிப்பாய்வு செய்யப்பட்ட சொற்றொடர்','தானியங்கு மொழிபெயர்ப்பு','இந்த மொழிபெயர்ப்பு பற்றி'],
 te:['Google Translateతో అనువదించండి','అనువదిస్తోంది…','అనువాదం అందుబాటులో లేదు. అసలు పాఠ్యం అందుబాటులో ఉంది.','అనువాదం జరుగుతోంది. కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.','అసలు పాఠ్యాన్ని చూపించు','అసలు పాఠ్యం ఇప్పటికే ఎంచుకున్న భాషలో ఉంది.','సమీక్షించిన పదజాలం','స్వయంచాలక అనువాదం','ఈ అనువాదం గురించి'],
 fil:['Isalin gamit ang Google Translate','Isinasalin…','Hindi available ang salin. Mababasa pa rin ang orihinal.','Kasalukuyang isinasalin. Subukan muli pagkaraan ng ilang sandali.','Ipakita ang orihinal','Nasa napiling wika na ang orihinal.','Sinuring pananalita','Awtomatikong salin','Tungkol sa saling ito'],
});
export function editorialTranslationMessages(locale:Locale):EditorialTranslationMessages {
 if(!Object.hasOwn(copy,locale))throw Error('I18N_LOCALE_INVALID');
 const [translate,loading,unavailable,pending,showOriginal,alreadyOriginal,reviewed,machine,details]=copy[locale];
 return Object.freeze({translate,loading,unavailable,pending,showOriginal,alreadyOriginal,reviewed,machine,details});
}
