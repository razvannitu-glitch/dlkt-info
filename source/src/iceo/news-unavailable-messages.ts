import type {Locale} from '../i18n/locale.js';

/** Disclosure copy is independent of the language in which the plan travelled. */
const MESSAGES:Readonly<Record<Locale,readonly [string,string]>>={
 en:['Unavailable in this reading','Earlier source references. Current verification is unavailable.'],
 ro:['Indisponibile in aceasta lectura','Referinte anterioare ale surselor. Verificarea actuala nu este disponibila.'],
 fr:['Indisponibles dans cette lecture','Références antérieures des sources. La vérification actuelle est indisponible.'],
 es:['No disponibles en esta lectura','Referencias anteriores de las fuentes. La verificación actual no está disponible.'],
 pt:['Indisponíveis nesta leitura','Referências anteriores das fontes. A verificação atual não está disponível.'],
 de:['In dieser Lektüre nicht verfügbar','Frühere Quellenangaben. Eine aktuelle Überprüfung ist nicht verfügbar.'],
 it:['Non disponibili in questa lettura','Riferimenti precedenti delle fonti. La verifica attuale non è disponibile.'],
 nl:['Niet beschikbaar in deze lezing','Eerdere bronverwijzingen. Actuele verificatie is niet beschikbaar.'],
 pl:['Niedostępne w tym zestawie','Wcześniejsze odniesienia do źródeł. Bieżąca weryfikacja jest niedostępna.'],
 tr:['Bu okumada kullanılamıyor','Önceki kaynak referansları. Güncel doğrulama mevcut değil.'],
 ru:['Недоступны в этой подборке','Предыдущие сведения об источниках. Текущая проверка недоступна.'],
 uk:['Недоступні в цій добірці','Попередні відомості про джерела. Поточна перевірка недоступна.'],
 ar:['غير متاحة في هذه القراءة','مراجع سابقة للمصادر. التحقق الحالي غير متاح.'],
 he:['לא זמינים בקריאה זו','הפניות קודמות למקורות. אימות עדכני אינו זמין.'],
 fa:['در این مجموعه در دسترس نیست','ارجاع‌های پیشین به منابع. تأیید فعلی در دسترس نیست.'],
 ur:['اس مطالعے میں دستیاب نہیں','ذرائع کے سابقہ حوالے۔ موجودہ تصدیق دستیاب نہیں ہے۔'],
 hi:['इस पाठ में उपलब्ध नहीं','स्रोतों के पिछले संदर्भ। वर्तमान सत्यापन उपलब्ध नहीं है।'],
 bn:['এই পাঠে উপলব্ধ নয়','উৎসের আগের তথ্যসূত্র। বর্তমান যাচাই উপলব্ধ নয়।'],
 'zh-Hans':['本次阅读中不可用','此前的来源记录。当前验证不可用。'],
 'zh-Hant':['本次閱讀中無法使用','先前的來源紀錄。目前無法驗證。'],
 ja:['今回の閲覧では利用できません','過去の情報源の記録です。現在の確認情報は利用できません。'],
 ko:['이번 읽기에서 사용할 수 없음','이전 출처 기록입니다. 현재 확인 정보는 사용할 수 없습니다.'],
 id:['Tidak tersedia dalam bacaan ini','Referensi sumber sebelumnya. Verifikasi terkini tidak tersedia.'],
 ms:['Tidak tersedia dalam bacaan ini','Rujukan sumber terdahulu. Pengesahan semasa tidak tersedia.'],
 vi:['Không khả dụng trong lượt đọc này','Thông tin nguồn trước đây. Hiện không có xác minh mới.'],
 th:['ไม่พร้อมใช้งานในการอ่านครั้งนี้','ข้อมูลอ้างอิงของแหล่งข่าวก่อนหน้านี้ ยังไม่มีการยืนยันข้อมูลปัจจุบัน'],
 sw:['Hazipatikani katika usomaji huu','Marejeo ya awali ya vyanzo. Uthibitishaji wa sasa haupatikani.'],
 ta:['இந்த வாசிப்பில் கிடைக்கவில்லை','முந்தைய மூலக் குறிப்புகள். தற்போதைய சரிபார்ப்பு கிடைக்கவில்லை.'],
 te:['ఈ పఠనంలో అందుబాటులో లేదు','మూలాల మునుపటి సూచనలు. ప్రస్తుత ధృవీకరణ అందుబాటులో లేదు.'],
 fil:['Hindi available sa pagbabasang ito','Mga naunang sanggunian. Hindi available ang kasalukuyang beripikasyon.'],
};

export function newsUnavailableMessages(locale:Locale):readonly [string,string] {return MESSAGES[locale];}
