import { presentSourceReading } from './news-reading-fields.js';
import { localNewsPublisherTerms, newsFeed } from './local-news-policy.js';
import { localReading, localReadingPreview, localCardCategory, forecastPresentation } from './local-presentation.js';
import { localReadingParagraph } from './local-reading-paragraph.js';
import { localEventCalendar } from './local-event-calendar.js';
import { weatherMotionNode } from './glance-weather-motion.js';
import { contextPhotoNode } from './card-photo-browser.js';
import { localCardPhotoReference } from './local-photo-reference.js';
import { getLocale, translate, cityLabel } from './i18n-browser.js';
const localCardCopy = {
    "en": {
        utilityScope: "Based on checked CMTEB sector records. The notices do not confirm that your building is affected. Restoration times are estimates.",
        utilityLimit: "Coverage is incomplete. Counts are rows, not households or verified incidents. A past estimate proves neither restoration nor an ongoing interruption. The date is the retrieval date, not the publication date. Check your building in the operator’s list.",
        weather: "Weather",
        transport: "Transport",
        heating: "Heating and hot water",
        municipal: "City announcements",
        forecastEnds: "Forecast period ends",
        notEventEnd: "This is not the event end time.",
        forecastIssued: "Forecast issued",
        sourceUpdated: "Source updated",
        document: "Checked evidence document",
        calendar: "Add to calendar",
        ready: "Calendar file prepared. Open it in your calendar to add the event.",
        stale: "Event details need a fresh check. Refresh local information or open the official source.",
        failed: "The calendar file could not be prepared. Open the official source for the event details.",
        forecastBoundary: "City-centre forecast, not measurements or official local warnings. DLKT converts and combines the figures. Forecasts can change.",
        precipitation: "Precipitation over the next hour",
        wind: "Wind",
    },
    "ro": {
        utilityScope: "Sinteză a evidențelor CMTEB verificate pe sectoare. Anunțurile nu confirmă că imobilul tău este afectat. Orele de remediere sunt estimative.",
        utilityLimit: "Acoperirea este parțială. Se numără rânduri, nu gospodării sau incidente confirmate. O estimare depășită nu dovedește nici reluarea, nici întreruperea în continuare a serviciului. Data este cea a consultării, nu a publicării. Verifică imobilul în lista operatorului.",
        weather: "Vreme",
        transport: "Transport",
        heating: "Termoficare și apă caldă",
        municipal: "Anunțuri ale primăriei",
        forecastEnds: "Sfârșitul perioadei prognozate",
        notEventEnd: "Aceasta nu este ora încheierii evenimentului.",
        forecastIssued: "Prognoză emisă",
        sourceUpdated: "Actualizarea sursei",
        document: "Documentul verificat",
        calendar: "Adaugă în calendar",
        ready: "Fișierul este pregătit. Deschide-l în calendar ca să adaugi evenimentul.",
        stale: "Detaliile evenimentului trebuie reverificate. Actualizează informațiile locale sau consultă sursa oficială.",
        failed: "Fișierul de calendar nu a putut fi pregătit. Consultă sursa oficială.",
        forecastBoundary: "Prognoză pentru centrul orașului, fără măsurători sau avertizări locale oficiale. DLKT convertește și combină valorile. Prognoza se poate schimba.",
        precipitation: "Precipitații în următoarea oră",
        wind: "Vânt",
    },
    "fr": {
        utilityScope: "D’après les relevés vérifiés de CMTEB par secteur. Ces avis ne confirment pas que votre immeuble est touché. Les heures de rétablissement sont estimatives.",
        utilityLimit: "La couverture est partielle. Le nombre correspond aux lignes, pas aux foyers ni aux incidents vérifiés. Une estimation dépassée ne prouve ni la reprise ni la poursuite de la coupure. La date est celle de consultation, pas de publication. Vérifiez votre immeuble dans la liste de l’opérateur.",
        weather: "Météo",
        transport: "Transports",
        heating: "Chauffage et eau chaude",
        municipal: "Annonces municipales",
        forecastEnds: "Fin de la période de prévision",
        notEventEnd: "Ce n’est pas l’heure de fin de l’événement.",
        forecastIssued: "Émission de la prévision",
        sourceUpdated: "Mise à jour de la source",
        document: "Document vérifié",
        calendar: "Ajouter au calendrier",
        ready: "Le fichier est prêt. Ouvrez-le dans votre calendrier pour ajouter l’événement.",
        stale: "Les détails doivent être vérifiés à nouveau. Actualisez les informations locales ou consultez la source officielle.",
        failed: "Le fichier de calendrier n’a pas pu être préparé. Consultez la source officielle.",
        forecastBoundary: "Prévisions pour le centre-ville. Il ne s’agit ni de relevés ni d’alertes locales officielles. DLKT convertit et rassemble les chiffres. Les prévisions peuvent évoluer.",
        precipitation: "Précipitations dans l’heure à venir",
        wind: "Vent",
    },
    "es": {
        utilityScope: "Según los registros de CMTEB verificados por sector. Los avisos no confirman que tu edificio esté afectado. Las horas de restablecimiento son estimaciones.",
        utilityLimit: "La cobertura es parcial. Se cuentan filas, no hogares ni incidentes verificados. Una estimación vencida no demuestra que el servicio se haya restablecido ni que siga interrumpido. La fecha corresponde a la consulta, no a la publicación. Comprueba tu edificio en la lista del operador.",
        weather: "Tiempo",
        transport: "Transporte",
        heating: "Calefacción y agua caliente",
        municipal: "Avisos municipales",
        forecastEnds: "Fin del periodo previsto",
        notEventEnd: "Esta no es la hora de fin del evento.",
        forecastIssued: "Emisión del pronóstico",
        sourceUpdated: "Actualización de la fuente",
        document: "Documento verificado",
        calendar: "Añadir al calendario",
        ready: "El archivo está listo. Ábrelo en tu calendario para añadir el evento.",
        stale: "Hay que verificar de nuevo los datos. Actualiza la información local o abre la fuente oficial.",
        failed: "No se pudo preparar el archivo de calendario. Consulta la fuente oficial.",
        forecastBoundary: "Pronóstico para el centro urbano, sin mediciones ni alertas locales oficiales. DLKT convierte y combina las cifras. Las previsiones pueden cambiar.",
        precipitation: "Precipitación en la próxima hora",
        wind: "Viento",
    },
    "pt": {
        utilityScope: "Com base nos registos da CMTEB verificados por setor. Os avisos não confirmam que o teu edifício seja afetado. Os horários de reposição são estimativas.",
        utilityLimit: "A cobertura é parcial. Contam-se linhas, não habitações nem incidentes verificados. Uma estimativa ultrapassada não prova a reposição nem a continuação do corte. A data é a da consulta, não a da publicação. Verifica o edifício na lista do operador.",
        weather: "Meteorologia",
        transport: "Transportes",
        heating: "Aquecimento e água quente",
        municipal: "Avisos municipais",
        forecastEnds: "Fim do período de previsão",
        notEventEnd: "Esta não é a hora de fim do evento.",
        forecastIssued: "Emissão da previsão",
        sourceUpdated: "Atualização da fonte",
        document: "Documento verificado",
        calendar: "Adicionar ao calendário",
        ready: "O ficheiro está pronto. Abre-o no calendário para adicionar o evento.",
        stale: "Os dados do evento precisam de nova verificação. Atualiza a informação local ou consulta a fonte oficial.",
        failed: "Não foi possível preparar o ficheiro de calendário. Consulta a fonte oficial.",
        forecastBoundary: "Previsão para o centro da cidade, sem medições nem avisos locais oficiais. A DLKT converte e combina os valores. A previsão pode mudar.",
        precipitation: "Precipitação na próxima hora",
        wind: "Vento",
    },
    "de": {
        utilityScope: "Grundlage sind die geprüften CMTEB-Einträge der Sektoren. Die Meldungen bestätigen nicht, dass dein Gebäude betroffen ist. Wiederherstellungszeiten sind Schätzungen.",
        utilityLimit: "Die Abdeckung ist unvollständig. Gezählt werden Tabellenzeilen, keine Haushalte oder bestätigten Vorfälle. Eine abgelaufene Schätzung belegt weder die Wiederherstellung noch eine andauernde Unterbrechung. Das Datum bezeichnet den Abruf, nicht die Veröffentlichung. Prüfe dein Gebäude in der Betreiberliste.",
        weather: "Wetter",
        transport: "Verkehr",
        heating: "Heizung und Warmwasser",
        municipal: "Mitteilungen der Stadt",
        forecastEnds: "Ende des Vorhersagezeitraums",
        notEventEnd: "Dies ist nicht das Ende der Veranstaltung.",
        forecastIssued: "Vorhersage ausgegeben",
        sourceUpdated: "Quelle aktualisiert",
        document: "Geprüftes Quelldokument",
        calendar: "Zum Kalender hinzufügen",
        ready: "Die Datei ist bereit. Öffne sie im Kalender, um die Veranstaltung hinzuzufügen.",
        stale: "Die Veranstaltungsdaten müssen erneut geprüft werden. Aktualisiere die lokalen Informationen oder öffne die offizielle Quelle.",
        failed: "Die Kalenderdatei konnte nicht erstellt werden. Prüfe die offizielle Quelle.",
        forecastBoundary: "Vorhersage für die Stadtmitte, keine Messwerte oder amtlichen lokalen Warnungen. DLKT rechnet die Werte um und fasst sie zusammen. Vorhersagen können sich ändern.",
        precipitation: "Niederschlag in der nächsten Stunde",
        wind: "Wind",
    },
    "it": {
        utilityScope: "Dai registri CMTEB verificati per settore. Gli avvisi non confermano che il tuo edificio sia interessato. Gli orari di ripristino sono stime.",
        utilityLimit: "La copertura è parziale. Si contano le righe, non le abitazioni o i disservizi verificati. Una stima scaduta non prova né il ripristino né il protrarsi del guasto. La data è quella di consultazione, non di pubblicazione. Verifica il tuo edificio nell’elenco del gestore.",
        weather: "Meteo",
        transport: "Trasporti",
        heating: "Riscaldamento e acqua calda",
        municipal: "Avvisi comunali",
        forecastEnds: "Fine del periodo di previsione",
        notEventEnd: "Questa non è l’ora di fine dell’evento.",
        forecastIssued: "Emissione della previsione",
        sourceUpdated: "Aggiornamento della fonte",
        document: "Documento verificato",
        calendar: "Aggiungi al calendario",
        ready: "Il file è pronto. Aprilo nel calendario per aggiungere l’evento.",
        stale: "I dettagli richiedono una nuova verifica. Aggiorna le informazioni locali o consulta la fonte ufficiale.",
        failed: "Impossibile preparare il file del calendario. Consulta la fonte ufficiale.",
        forecastBoundary: "Previsioni per il centro città, senza misurazioni né allerte locali ufficiali. DLKT converte e combina i dati. Le previsioni possono cambiare.",
        precipitation: "Precipitazioni nella prossima ora",
        wind: "Vento",
    },
    "nl": {
        utilityScope: "Gebaseerd op gecontroleerde sectorgegevens van CMTEB. De meldingen bevestigen niet dat je gebouw is getroffen. Hersteltijden zijn schattingen.",
        utilityLimit: "De dekking is beperkt. De telling betreft rijen, geen huishoudens of bevestigde storingen. Een verstreken schatting bewijst geen herstel of aanhoudende storing. De datum geeft de raadpleging aan, niet de publicatie. Controleer je gebouw in de lijst van de beheerder.",
        weather: "Weer",
        transport: "Vervoer",
        heating: "Verwarming en warm water",
        municipal: "Berichten van de gemeente",
        forecastEnds: "Einde van de verwachtingsperiode",
        notEventEnd: "Dit is niet de eindtijd van het evenement.",
        forecastIssued: "Verwachting uitgegeven",
        sourceUpdated: "Bron bijgewerkt",
        document: "Gecontroleerd brondocument",
        calendar: "Toevoegen aan agenda",
        ready: "Het bestand is klaar. Open het in je agenda om het evenement toe te voegen.",
        stale: "De evenementgegevens moeten opnieuw worden gecontroleerd. Vernieuw de lokale informatie of open de officiële bron.",
        failed: "Het agendabestand kon niet worden gemaakt. Bekijk de officiële bron.",
        forecastBoundary: "Verwachting voor het stadscentrum, geen metingen of officiële lokale waarschuwingen. DLKT rekent de cijfers om en combineert ze. De verwachting kan veranderen.",
        precipitation: "Neerslag in het komende uur",
        wind: "Wind",
    },
    "pl": {
        utilityScope: "Na podstawie sprawdzonych wpisów CMTEB dla sektorów. Komunikaty nie potwierdzają, że Twój budynek jest objęty przerwą. Czas przywrócenia usługi jest szacunkowy.",
        utilityLimit: "Zakres jest niepełny. Liczone są wiersze, a nie gospodarstwa lub potwierdzone awarie. Miniony termin nie potwierdza przywrócenia ani dalszej przerwy. Data oznacza pobranie danych, nie publikację. Sprawdź budynek na liście operatora.",
        weather: "Pogoda",
        transport: "Transport",
        heating: "Ogrzewanie i ciepła woda",
        municipal: "Komunikaty miejskie",
        forecastEnds: "Koniec okresu prognozy",
        notEventEnd: "To nie jest godzina zakończenia wydarzenia.",
        forecastIssued: "Wydanie prognozy",
        sourceUpdated: "Aktualizacja źródła",
        document: "Sprawdzony dokument źródłowy",
        calendar: "Dodaj do kalendarza",
        ready: "Plik jest gotowy. Otwórz go w kalendarzu, aby dodać wydarzenie.",
        stale: "Szczegóły wymagają ponownego sprawdzenia. Odśwież informacje lokalne lub otwórz oficjalne źródło.",
        failed: "Nie udało się przygotować pliku kalendarza. Sprawdź oficjalne źródło.",
        forecastBoundary: "Prognoza dla centrum miasta, bez pomiarów i oficjalnych ostrzeżeń lokalnych. DLKT przelicza i łączy dane. Prognoza może się zmienić.",
        precipitation: "Opady w następnej godzinie",
        wind: "Wiatr",
    },
    "tr": {
        utilityScope: "CMTEB'nin doğrulanmış sektör kayıtlarına dayanır. Duyurular binanın etkilendiğini doğrulamaz. Hizmetin yeniden başlama saatleri tahminidir.",
        utilityLimit: "Kapsam eksiktir. Sayılanlar haneler veya doğrulanmış olaylar değil, tablo satırlarıdır. Geçmiş bir tahmin hizmetin döndüğünü ya da kesintinin sürdüğünü kanıtlamaz. Tarih erişim tarihidir, yayın tarihi değildir. Operatör listesinden binanı kontrol et.",
        weather: "Hava durumu",
        transport: "Ulaşım",
        heating: "Isıtma ve sıcak su",
        municipal: "Belediye duyuruları",
        forecastEnds: "Tahmin döneminin sonu",
        notEventEnd: "Bu, etkinliğin bitiş saati değildir.",
        forecastIssued: "Tahminin yayım zamanı",
        sourceUpdated: "Kaynağın güncellenme zamanı",
        document: "Doğrulanan kaynak belgesi",
        calendar: "Takvime ekle",
        ready: "Dosya hazır. Etkinliği eklemek için takviminde aç.",
        stale: "Etkinlik bilgileri yeniden doğrulanmalı. Yerel bilgileri yenile veya resmî kaynağı aç.",
        failed: "Takvim dosyası hazırlanamadı. Resmî kaynağa bak.",
        forecastBoundary: "Şehir merkezi için tahmindir, ölçüm veya resmî yerel uyarı değildir. DLKT değerleri dönüştürür ve birleştirir. Tahmin değişebilir.",
        precipitation: "Gelecek saatte yağış",
        wind: "Rüzgâr",
    },
    "ru": {
        utilityScope: "По проверенным записям CMTEB по секторам. Уведомления не подтверждают отключение в вашем здании. Сроки восстановления приблизительные.",
        utilityLimit: "Охват неполный. Считаются строки таблицы, а не домохозяйства или подтверждённые аварии. Прошедший срок не доказывает восстановления или продолжения перебоев. Указана дата получения, а не публикации. Проверьте здание в списке оператора.",
        weather: "Погода",
        transport: "Транспорт",
        heating: "Отопление и горячая вода",
        municipal: "Сообщения города",
        forecastEnds: "Конец периода прогноза",
        notEventEnd: "Это не время окончания мероприятия.",
        forecastIssued: "Выпуск прогноза",
        sourceUpdated: "Обновление источника",
        document: "Проверенный документ",
        calendar: "Добавить в календарь",
        ready: "Файл готов. Откройте его в календаре, чтобы добавить мероприятие.",
        stale: "Сведения требуют новой проверки. Обновите местную информацию или откройте официальный источник.",
        failed: "Не удалось подготовить файл календаря. Проверьте официальный источник.",
        forecastBoundary: "Прогноз для центра города, без измерений или официальных местных предупреждений. DLKT пересчитывает и объединяет показатели. Прогноз может меняться.",
        precipitation: "Осадки в ближайший час",
        wind: "Ветер",
    },
    "uk": {
        utilityScope: "За перевіреними записами CMTEB по секторах. Оголошення не підтверджують відключення у вашому будинку. Час відновлення орієнтовний.",
        utilityLimit: "Охоплення неповне. Підраховано рядки, а не домогосподарства чи підтверджені інциденти. Минулий строк не доводить ані відновлення, ані подальшої перерви. Це дата отримання, а не публікації. Перевірте будинок у переліку оператора.",
        weather: "Погода",
        transport: "Транспорт",
        heating: "Опалення і гаряча вода",
        municipal: "Міські оголошення",
        forecastEnds: "Кінець періоду прогнозу",
        notEventEnd: "Це не час завершення події.",
        forecastIssued: "Випуск прогнозу",
        sourceUpdated: "Оновлення джерела",
        document: "Перевірений документ",
        calendar: "Додати до календаря",
        ready: "Файл готовий. Відкрийте його в календарі, щоб додати подію.",
        stale: "Подробиці потребують нової перевірки. Оновіть місцеву інформацію або відкрийте офіційне джерело.",
        failed: "Не вдалося підготувати файл календаря. Перевірте офіційне джерело.",
        forecastBoundary: "Це прогноз для центру міста, а не вимірювання чи офіційні місцеві попередження. DLKT перераховує й об’єднує показники. Прогноз може змінитися.",
        precipitation: "Опади протягом наступної години",
        wind: "Вітер",
    },
    "ar": {
        utilityScope: "استنادا إلى سجلات قطاعات CMTEB التي تم التحقق منها. لا تؤكد الإشعارات تأثر المبنى الذي تقيم فيه. أوقات استعادة الخدمة تقديرية.",
        utilityLimit: "التغطية جزئية والعدد يخص صفوف الجدول لا الأسر أو الحوادث المؤكدة. تجاوز الوقت المقدر لا يثبت عودة الخدمة أو استمرار الانقطاع. التاريخ تاريخ الاطلاع لا النشر. تحقق من المبنى في قائمة المشغّل.",
        weather: "الطقس",
        transport: "النقل",
        heating: "التدفئة والمياه الساخنة",
        municipal: "إعلانات البلدية",
        forecastEnds: "نهاية فترة التنبؤ",
        notEventEnd: "هذا ليس وقت انتهاء الفعالية.",
        forecastIssued: "وقت إصدار التنبؤ",
        sourceUpdated: "تحديث المصدر",
        document: "المستند الذي تم التحقق منه",
        calendar: "أضف إلى التقويم",
        ready: "الملف جاهز. افتحه في تقويمك لإضافة الفعالية.",
        stale: "يجب التحقق مجددا من تفاصيل الفعالية. حدّث المعلومات المحلية أو افتح المصدر الرسمي.",
        failed: "تعذر إعداد ملف التقويم. راجع المصدر الرسمي.",
        forecastBoundary: "تنبؤ لوسط المدينة وليس قياسات فعلية أو تحذيرات محلية رسمية. تحوّل DLKT الأرقام وتجمعها وقد تتغير التنبؤات.",
        precipitation: "الهطول في الساعة القادمة",
        wind: "الرياح",
    },
    "he": {
        utilityScope: "מבוסס על הרשומות שנבדקו לפי אזורים ב־CMTEB. ההודעות אינן מאשרות שהבניין שלכם מושפע. זמני חידוש השירות משוערים.",
        utilityLimit: "הכיסוי חלקי. הספירה היא של שורות בטבלה ולא של משקי בית או תקלות מאומתות. אומדן שחלף אינו מוכיח שהשירות חודש או שההפסקה נמשכת. התאריך מציין את שליפת הנתונים ולא את פרסומם. בדקו את הבניין ברשימת המפעיל.",
        weather: "מזג אוויר",
        transport: "תחבורה",
        heating: "חימום ומים חמים",
        municipal: "הודעות העירייה",
        forecastEnds: "סוף תקופת התחזית",
        notEventEnd: "זו אינה שעת הסיום של האירוע.",
        forecastIssued: "פרסום התחזית",
        sourceUpdated: "עדכון המקור",
        document: "המסמך שנבדק",
        calendar: "הוספה ליומן",
        ready: "הקובץ מוכן. פתחו אותו ביומן כדי להוסיף את האירוע.",
        stale: "נדרשת בדיקה חוזרת של פרטי האירוע. רעננו את המידע המקומי או פתחו את המקור הרשמי.",
        failed: "לא ניתן היה להכין את קובץ היומן. בדקו במקור הרשמי.",
        forecastBoundary: "תחזית למרכז העיר, ללא מדידות בשטח או התרעות מקומיות רשמיות. DLKT ממירה ומשלבת את הנתונים. התחזית עשויה להשתנות.",
        precipitation: "משקעים בשעה הקרובה",
        wind: "רוח",
    },
    "fa": {
        utilityScope: "بر پایه سوابق بررسی‌شده بخش‌های CMTEB است. اطلاعیه‌ها تأیید نمی‌کنند که ساختمان شما درگیر است. زمان بازگشت خدمات تخمینی است.",
        utilityLimit: "پوشش کامل نیست. شمارش مربوط به ردیف‌هاست، نه خانوارها یا رخدادهای تأییدشده. گذشتن از زمان تخمینی نه بازگشت خدمات را ثابت می‌کند نه تداوم قطعی را. تاریخ مربوط به دریافت است نه انتشار. ساختمان را در فهرست اپراتور بررسی کنید.",
        weather: "هواشناسی",
        transport: "ترابری",
        heating: "گرمایش و آب گرم",
        municipal: "اطلاعیه‌های شهرداری",
        forecastEnds: "پایان دوره پیش‌بینی",
        notEventEnd: "این زمان پایان رویداد نیست.",
        forecastIssued: "زمان انتشار پیش‌بینی",
        sourceUpdated: "به‌روزرسانی منبع",
        document: "سند بررسی‌شده",
        calendar: "افزودن به تقویم",
        ready: "فایل آماده است. برای افزودن رویداد آن را در تقویم باز کنید.",
        stale: "جزئیات رویداد نیاز به بررسی دوباره دارد. اطلاعات محلی را تازه کنید یا منبع رسمی را باز کنید.",
        failed: "فایل تقویم آماده نشد. به منبع رسمی مراجعه کنید.",
        forecastBoundary: "پیش‌بینی مرکز شهر است، نه اندازه‌گیری میدانی یا هشدار رسمی محلی. DLKT اعداد را تبدیل و ترکیب می‌کند. پیش‌بینی ممکن است تغییر کند.",
        precipitation: "بارش در ساعت آینده",
        wind: "باد",
    },
    "ur": {
        utilityScope: "یہ CMTEB کے شعبہ وار جانچے گئے ریکارڈوں پر مبنی ہے۔ اعلانات آپ کی عمارت کے متاثر ہونے کی تصدیق نہیں کرتے۔ بحالی کے اوقات تخمینی ہیں۔",
        utilityLimit: "کوریج نامکمل ہے۔ تعداد جدول کی قطاروں کی ہے، گھرانوں یا تصدیق شدہ واقعات کی نہیں۔ تخمینی وقت گزرنے سے بحالی یا تعطل جاری رہنے کا ثبوت نہیں ملتا۔ تاریخ ریکارڈ حاصل کرنے کی ہے، اشاعت کی نہیں۔ آپریٹر کی فہرست میں عمارت دیکھیں۔",
        weather: "موسم",
        transport: "آمدورفت",
        heating: "حرارتی نظام اور گرم پانی",
        municipal: "بلدیاتی اعلانات",
        forecastEnds: "پیش گوئی کی مدت کا اختتام",
        notEventEnd: "یہ تقریب ختم ہونے کا وقت نہیں ہے۔",
        forecastIssued: "پیش گوئی جاری ہوئی",
        sourceUpdated: "ماخذ میں تازہ کاری",
        document: "جانچی گئی دستاویز",
        calendar: "کیلنڈر میں شامل کریں",
        ready: "فائل تیار ہے۔ تقریب شامل کرنے کے لیے اسے اپنے کیلنڈر میں کھولیں۔",
        stale: "تقریب کی تفصیلات پھر جانچیں۔ مقامی معلومات تازہ کریں یا سرکاری ماخذ کھولیں۔",
        failed: "کیلنڈر کی فائل تیار نہیں ہو سکی۔ سرکاری ماخذ دیکھیں۔",
        forecastBoundary: "یہ شہر کے مرکز کی پیش گوئی ہے، پیمائش یا سرکاری مقامی تنبیہ نہیں۔ DLKT اعداد کو تبدیل اور یکجا کرتا ہے۔ پیش گوئی بدل سکتی ہے۔",
        precipitation: "اگلے گھنٹے میں بارش یا برف باری",
        wind: "ہوا",
    },
    "hi": {
        utilityScope: "CMTEB के जाँचे गए सेक्टर रिकॉर्ड पर आधारित। सूचनाएँ आपके भवन के प्रभावित होने की पुष्टि नहीं करतीं। बहाली का समय अनुमानित है।",
        utilityLimit: "कवरेज अधूरा है। गिनती तालिका की पंक्तियों की है, परिवारों या पुष्ट घटनाओं की नहीं। अनुमानित समय बीतना बहाली या जारी व्यवधान का प्रमाण नहीं है। तारीख जानकारी लेने की है, प्रकाशन की नहीं। संचालक की सूची में अपना भवन जाँचें।",
        weather: "मौसम",
        transport: "परिवहन",
        heating: "हीटिंग और गर्म पानी",
        municipal: "नगरपालिका की घोषणाएँ",
        forecastEnds: "पूर्वानुमान अवधि समाप्त",
        notEventEnd: "यह आयोजन समाप्त होने का समय नहीं है।",
        forecastIssued: "पूर्वानुमान जारी",
        sourceUpdated: "स्रोत अपडेट",
        document: "सत्यापित दस्तावेज़",
        calendar: "कैलेंडर में जोड़ें",
        ready: "फ़ाइल तैयार है। आयोजन जोड़ने के लिए इसे अपने कैलेंडर में खोलें।",
        stale: "आयोजन के विवरण फिर से जाँचें। स्थानीय जानकारी रीफ़्रेश करें या आधिकारिक स्रोत खोलें।",
        failed: "कैलेंडर फ़ाइल तैयार नहीं हो सकी। आधिकारिक स्रोत देखें।",
        forecastBoundary: "यह शहर के केंद्र का पूर्वानुमान है, माप या आधिकारिक स्थानीय चेतावनी नहीं। DLKT आँकड़ों को बदलकर जोड़ता है। पूर्वानुमान बदल सकता है।",
        precipitation: "अगले घंटे की वर्षा या हिमपात",
        wind: "हवा",
    },
    "bn": {
        utilityScope: "CMTEB-এর যাচাই করা সেক্টরভিত্তিক নথির ভিত্তিতে। নোটিশ আপনার ভবন ক্ষতিগ্রস্ত কি না নিশ্চিত করে না। পরিষেবা ফেরার সময় আনুমানিক।",
        utilityLimit: "আওতা অসম্পূর্ণ। সংখ্যাটি সারণির সারির, পরিবারের বা নিশ্চিত ঘটনার নয়। আনুমানিক সময় পেরোলে পরিষেবা ফিরেছে বা বিঘ্ন চলছে কোনোটিই প্রমাণ হয় না। তারিখটি তথ্য সংগ্রহের, প্রকাশের নয়। অপারেটরের তালিকায় আপনার ভবন দেখুন।",
        weather: "আবহাওয়া",
        transport: "পরিবহন",
        heating: "ঘর গরম রাখার ব্যবস্থা ও গরম পানি",
        municipal: "পৌরসভার ঘোষণা",
        forecastEnds: "পূর্বাভাসের সময়সীমার শেষ",
        notEventEnd: "এটি অনুষ্ঠান শেষ হওয়ার সময় নয়।",
        forecastIssued: "পূর্বাভাস প্রকাশ",
        sourceUpdated: "উৎস হালনাগাদ",
        document: "যাচাই করা নথি",
        calendar: "ক্যালেন্ডারে যোগ করুন",
        ready: "ফাইল প্রস্তুত। অনুষ্ঠান যোগ করতে এটি ক্যালেন্ডারে খুলুন।",
        stale: "অনুষ্ঠানের তথ্য আবার যাচাই করতে হবে। স্থানীয় তথ্য রিফ্রেশ করুন বা আনুষ্ঠানিক উৎস খুলুন।",
        failed: "ক্যালেন্ডার ফাইল তৈরি করা যায়নি। আনুষ্ঠানিক উৎস দেখুন।",
        forecastBoundary: "এটি শহরের কেন্দ্রের পূর্বাভাস, মাপা তথ্য বা সরকারি স্থানীয় সতর্কতা নয়। DLKT পরিসংখ্যান রূপান্তর ও একত্র করে। পূর্বাভাস বদলাতে পারে।",
        precipitation: "আগামী ঘণ্টায় বৃষ্টিপাত বা তুষারপাত",
        wind: "বাতাস",
    },
    "zh-Hans": {
        utilityScope: "依据已核查的 CMTEB 分区记录。通知不能确认你的楼宇受到影响，恢复时间为估计值。",
        utilityLimit: "覆盖并不完整。数量指表格行数，不代表家庭数或已核实的事件数。预计时间已过，不能证明服务已恢复或中断仍在继续。日期是查阅日期，并非发布日期。请到运营商清单核对楼宇。",
        weather: "天气",
        transport: "交通",
        heating: "供暖与热水",
        municipal: "市政公告",
        forecastEnds: "预报时段结束",
        notEventEnd: "这不是活动结束时间。",
        forecastIssued: "预报发布时间",
        sourceUpdated: "来源更新时间",
        document: "已核查的原始文档",
        calendar: "添加到日历",
        ready: "日历文件已就绪。请在日历中打开文件以添加活动。",
        stale: "活动详情需要重新核查。请刷新本地信息或打开官方来源。",
        failed: "无法生成日历文件。请查看官方来源。",
        forecastBoundary: "这是市中心的预报，并非实测数据或当地官方预警。DLKT 对数值进行换算和汇总。预报可能变化。",
        precipitation: "未来一小时降水量",
        wind: "风速",
    },
    "zh-Hant": {
        utilityScope: "依據已查核的 CMTEB 分區紀錄。通知無法確認你的大樓受到影響，恢復時間是估計值。",
        utilityLimit: "涵蓋範圍不完整。數量指表格列數，不代表戶數或已證實的事件數。超過預計時間，不能證明服務已恢復或中斷仍在持續。日期是查閱日而非發布日。請至營運商清單核對大樓。",
        weather: "天氣",
        transport: "交通",
        heating: "供暖與熱水",
        municipal: "市政公告",
        forecastEnds: "預報時段結束",
        notEventEnd: "這不是活動結束時間。",
        forecastIssued: "預報發布時間",
        sourceUpdated: "來源更新時間",
        document: "已查核的原始文件",
        calendar: "加入行事曆",
        ready: "行事曆檔案已備妥。請在行事曆中開啟檔案以加入活動。",
        stale: "活動詳情需要重新查核。請重新整理本地資訊或開啟官方來源。",
        failed: "無法建立行事曆檔案。請查看官方來源。",
        forecastBoundary: "這是市中心的預報，不是實測資料或當地官方警報。DLKT 會換算並彙整數值。預報可能變動。",
        precipitation: "未來一小時降水量",
        wind: "風速",
    },
    "ja": {
        utilityScope: "確認済みの CMTEB 地区別記録に基づきます。お住まいの建物への影響を確定するものではありません。復旧時刻は見込みです。",
        utilityLimit: "網羅的ではありません。件数は表の行数で、世帯数や確認済みの事故件数ではありません。見込み時刻を過ぎても復旧や停止の継続は確定しません。日付は取得日で、発表日ではありません。事業者の一覧で建物を確認してください。",
        weather: "天気",
        transport: "交通",
        heating: "暖房・給湯",
        municipal: "自治体のお知らせ",
        forecastEnds: "予報期間の終了",
        notEventEnd: "イベントの終了時刻ではありません。",
        forecastIssued: "予報発表",
        sourceUpdated: "情報源の更新",
        document: "確認済みの資料",
        calendar: "カレンダーに追加",
        ready: "ファイルを用意しました。カレンダーで開いてイベントを追加してください。",
        stale: "イベント情報の再確認が必要です。地域情報を更新するか、公式の情報源を開いてください。",
        failed: "カレンダーファイルを作成できませんでした。公式の情報源を確認してください。",
        forecastBoundary: "市の中心部の予報です。観測値や公式の地域警報ではありません。DLKT が数値を換算・集計しています。予報は変わることがあります。",
        precipitation: "次の1時間の降水量",
        wind: "風速",
    },
    "ko": {
        utilityScope: "확인한 CMTEB 구역별 기록에 근거합니다. 공지로 개별 건물의 피해 여부는 확정할 수 없습니다. 복구 시각은 예상치입니다.",
        utilityLimit: "범위는 제한적입니다. 수치는 가구나 확인된 사고 수가 아닌 표의 행 수입니다. 예상 시각이 지났어도 복구되었는지 중단이 계속되는지 알 수 없습니다. 날짜는 게시일이 아닌 조회일입니다. 운영사 목록에서 건물을 확인하세요.",
        weather: "날씨",
        transport: "교통",
        heating: "난방과 온수",
        municipal: "시 공지사항",
        forecastEnds: "예보 기간 종료",
        notEventEnd: "행사 종료 시각이 아닙니다.",
        forecastIssued: "예보 발표",
        sourceUpdated: "출처 업데이트",
        document: "확인한 원문 자료",
        calendar: "캘린더에 추가",
        ready: "파일이 준비됐습니다. 캘린더에서 열어 행사를 추가하세요.",
        stale: "행사 정보를 다시 확인해야 합니다. 지역 정보를 새로 고치거나 공식 출처를 여세요.",
        failed: "캘린더 파일을 만들 수 없습니다. 공식 출처를 확인하세요.",
        forecastBoundary: "도심 예보이며 실측값이나 공식 지역 경보가 아닙니다. DLKT가 수치를 환산하고 종합합니다. 예보는 바뀔 수 있습니다.",
        precipitation: "다음 한 시간 강수량",
        wind: "풍속",
    },
    "id": {
        utilityScope: "Berdasarkan catatan sektor CMTEB yang diperiksa. Pemberitahuan tidak memastikan bangunan Anda terdampak. Waktu pemulihan merupakan perkiraan.",
        utilityLimit: "Cakupan tidak lengkap. Jumlahnya adalah baris tabel, bukan rumah tangga atau gangguan terverifikasi. Perkiraan yang terlewati tidak membuktikan pemulihan atau gangguan berlanjut. Tanggal menunjukkan pengambilan data, bukan penerbitan. Periksa bangunan Anda pada daftar operator.",
        weather: "Cuaca",
        transport: "Transportasi",
        heating: "Pemanas dan air panas",
        municipal: "Pengumuman pemerintah kota",
        forecastEnds: "Akhir periode prakiraan",
        notEventEnd: "Ini bukan waktu berakhirnya acara.",
        forecastIssued: "Prakiraan diterbitkan",
        sourceUpdated: "Sumber diperbarui",
        document: "Dokumen yang diperiksa",
        calendar: "Tambahkan ke kalender",
        ready: "Berkas siap. Buka di kalender untuk menambahkan acara.",
        stale: "Rincian acara perlu diperiksa lagi. Muat ulang informasi lokal atau buka sumber resmi.",
        failed: "Berkas kalender tidak dapat disiapkan. Lihat sumber resmi.",
        forecastBoundary: "Prakiraan untuk pusat kota, bukan pengukuran atau peringatan resmi setempat. DLKT mengonversi dan menggabungkan angka. Prakiraan dapat berubah.",
        precipitation: "Curah hujan atau salju dalam satu jam ke depan",
        wind: "Angin",
    },
    "ms": {
        utilityScope: "Berdasarkan rekod sektor CMTEB yang disemak. Notis tidak mengesahkan bangunan anda terjejas. Waktu pemulihan ialah anggaran.",
        utilityLimit: "Liputan tidak lengkap. Bilangan merujuk baris jadual, bukan isi rumah atau insiden yang disahkan. Anggaran yang berlalu tidak membuktikan pemulihan atau gangguan berterusan. Tarikh ialah tarikh capaian, bukan penerbitan. Semak bangunan dalam senarai pengendali.",
        weather: "Cuaca",
        transport: "Pengangkutan",
        heating: "Pemanasan dan air panas",
        municipal: "Pengumuman pihak bandar raya",
        forecastEnds: "Tamat tempoh ramalan",
        notEventEnd: "Ini bukan waktu tamat acara.",
        forecastIssued: "Ramalan dikeluarkan",
        sourceUpdated: "Sumber dikemas kini",
        document: "Dokumen yang disemak",
        calendar: "Tambah ke kalendar",
        ready: "Fail tersedia. Buka fail dalam kalendar untuk menambah acara.",
        stale: "Butiran acara perlu disemak semula. Muat semula maklumat setempat atau buka sumber rasmi.",
        failed: "Fail kalendar tidak dapat disediakan. Semak sumber rasmi.",
        forecastBoundary: "Ramalan pusat bandar, bukan ukuran atau amaran rasmi setempat. DLKT menukar dan menggabungkan angka. Ramalan boleh berubah.",
        precipitation: "Kerpasan dalam sejam akan datang",
        wind: "Angin",
    },
    "vi": {
        utilityScope: "Dựa trên hồ sơ từng khu vực của CMTEB đã được kiểm tra. Thông báo không xác nhận tòa nhà của bạn bị ảnh hưởng. Thời gian khôi phục là ước tính.",
        utilityLimit: "Phạm vi chưa đầy đủ. Số đếm là số dòng trong bảng, không phải số hộ hay sự cố đã xác minh. Quá giờ dự kiến không chứng minh dịch vụ đã phục hồi hay còn gián đoạn. Ngày ghi là ngày tra cứu, không phải ngày công bố. Kiểm tra tòa nhà trong danh sách của đơn vị vận hành.",
        weather: "Thời tiết",
        transport: "Giao thông",
        heating: "Sưởi và nước nóng",
        municipal: "Thông báo thành phố",
        forecastEnds: "Kết thúc kỳ dự báo",
        notEventEnd: "Đây không phải giờ kết thúc sự kiện.",
        forecastIssued: "Thời điểm phát hành dự báo",
        sourceUpdated: "Nguồn cập nhật",
        document: "Tài liệu đã kiểm tra",
        calendar: "Thêm vào lịch",
        ready: "Đã tạo tệp. Mở tệp trong lịch của bạn để thêm sự kiện.",
        stale: "Cần kiểm tra lại chi tiết sự kiện. Hãy làm mới thông tin địa phương hoặc mở nguồn chính thức.",
        failed: "Không thể tạo tệp lịch. Hãy xem nguồn chính thức.",
        forecastBoundary: "Đây là dự báo cho trung tâm thành phố, không phải số đo thực tế hay cảnh báo chính thức tại địa phương. DLKT chuyển đổi và tổng hợp số liệu. Dự báo có thể thay đổi.",
        precipitation: "Lượng giáng thủy trong giờ tới",
        wind: "Gió",
    },
    "th": {
        utilityScope: "อ้างอิงบันทึกรายเขตของ CMTEB ที่ตรวจสอบแล้ว ประกาศไม่ได้ยืนยันว่าอาคารของคุณได้รับผลกระทบ เวลาเปิดบริการอีกครั้งเป็นค่าประมาณ",
        utilityLimit: "ข้อมูลครอบคลุมไม่ครบ จำนวนคือแถวในตาราง ไม่ใช่จำนวนครัวเรือนหรือเหตุการณ์ที่ยืนยันแล้ว แม้เลยเวลาที่คาดก็ไม่ยืนยันว่ากลับมาให้บริการหรือยังหยุดอยู่ วันที่เป็นวันที่เรียกดู ไม่ใช่วันที่เผยแพร่ ตรวจสอบอาคารในรายชื่อของผู้ให้บริการ",
        weather: "อากาศ",
        transport: "การเดินทาง",
        heating: "ระบบทำความร้อนและน้ำร้อน",
        municipal: "ประกาศเทศบาล",
        forecastEnds: "สิ้นสุดช่วงพยากรณ์",
        notEventEnd: "นี่ไม่ใช่เวลาสิ้นสุดกิจกรรม",
        forecastIssued: "ออกพยากรณ์เมื่อ",
        sourceUpdated: "แหล่งข้อมูลอัปเดตเมื่อ",
        document: "เอกสารที่ตรวจสอบแล้ว",
        calendar: "เพิ่มลงในปฏิทิน",
        ready: "เตรียมไฟล์แล้ว เปิดไฟล์ในปฏิทินเพื่อเพิ่มกิจกรรม",
        stale: "ต้องตรวจสอบรายละเอียดกิจกรรมอีกครั้ง รีเฟรชข้อมูลในพื้นที่หรือเปิดแหล่งข้อมูลทางการ",
        failed: "ไม่สามารถเตรียมไฟล์ปฏิทินได้ โปรดตรวจสอบแหล่งข้อมูลทางการ",
        forecastBoundary: "เป็นพยากรณ์สำหรับใจกลางเมือง ไม่ใช่ค่าที่วัดได้หรือคำเตือนอย่างเป็นทางการในพื้นที่ DLKT แปลงและรวมตัวเลข การพยากรณ์อาจเปลี่ยนได้",
        precipitation: "ปริมาณหยาดน้ำฟ้าในชั่วโมงหน้า",
        wind: "ลม",
    },
    "sw": {
        utilityScope: "Taarifa zinatokana na rekodi za sekta za CMTEB zilizokaguliwa. Ilani hazithibitishi kuwa jengo lako limeathirika. Nyakati za kurejesha huduma ni makadirio.",
        utilityLimit: "Taarifa hazijumuishi maeneo yote. Idadi ni ya safu za jedwali, si kaya au matukio yaliyothibitishwa. Muda uliokadiriwa ukipita haithibitishi kurejea au kuendelea kukatika kwa huduma. Tarehe ni ya kupata taarifa, si ya kuchapisha. Kagua jengo kwenye orodha ya mwendeshaji.",
        weather: "Hali ya hewa",
        transport: "Usafiri",
        heating: "Mfumo wa kupasha joto na maji moto",
        municipal: "Matangazo ya jiji",
        forecastEnds: "Mwisho wa kipindi cha utabiri",
        notEventEnd: "Huu si wakati wa kumalizika kwa tukio.",
        forecastIssued: "Utabiri ulitolewa",
        sourceUpdated: "Chanzo kilisasishwa",
        document: "Hati iliyohakikiwa",
        calendar: "Ongeza kwenye kalenda",
        ready: "Faili iko tayari. Ifungue katika kalenda yako ili kuongeza tukio.",
        stale: "Maelezo ya tukio yanahitaji kukaguliwa tena. Onyesha upya taarifa za eneo au fungua chanzo rasmi.",
        failed: "Faili ya kalenda haikuweza kutayarishwa. Angalia chanzo rasmi.",
        forecastBoundary: "Utabiri wa katikati ya jiji, si vipimo halisi au maonyo rasmi ya eneo. DLKT hubadili vipimo na kuunganisha takwimu. Utabiri unaweza kubadilika.",
        precipitation: "Mvua au theluji katika saa inayofuata",
        wind: "Upepo",
    },
    "ta": {
        utilityScope: "சரிபார்க்கப்பட்ட CMTEB பகுதிப் பதிவுகளின் அடிப்படை. அறிவிப்புகள் உங்கள் கட்டிடம் பாதிக்கப்பட்டதை உறுதிசெய்வதில்லை. சேவை திரும்பும் நேரங்கள் மதிப்பீடுகள்.",
        utilityLimit: "தகவல் முழுமையானதல்ல. எண்ணிக்கை அட்டவணை வரிகளைக் குறிக்கும்; வீடுகளையோ உறுதிப்படுத்தப்பட்ட சம்பவங்களையோ அல்ல. மதிப்பிட்ட நேரம் கடந்தது சேவை திரும்பியதையோ தடை நீடிப்பதையோ நிரூபிக்காது. தேதி பதிவைப் பெற்ற நாள்; வெளியீட்டு நாள் அல்ல. இயக்குநரின் பட்டியலில் உங்கள் கட்டிடத்தைச் சரிபாருங்கள்.",
        weather: "வானிலை",
        transport: "போக்குவரத்து",
        heating: "வெப்பமூட்டல் மற்றும் சுடுநீர்",
        municipal: "நகராட்சி அறிவிப்புகள்",
        forecastEnds: "முன்னறிவிப்புக் காலத்தின் முடிவு",
        notEventEnd: "இது நிகழ்வு முடியும் நேரம் அல்ல.",
        forecastIssued: "முன்னறிவிப்பு வெளியான நேரம்",
        sourceUpdated: "மூலம் புதுப்பிக்கப்பட்ட நேரம்",
        document: "சரிபார்க்கப்பட்ட ஆவணம்",
        calendar: "நாள்காட்டியில் சேர்",
        ready: "கோப்பு தயார். நிகழ்வைச் சேர்க்க அதை நாள்காட்டியில் திறக்கவும்.",
        stale: "நிகழ்வின் விவரங்களை மீண்டும் சரிபார்க்க வேண்டும். உள்ளூர் தகவலைப் புதுப்பிக்கவும் அல்லது அதிகாரப்பூர்வ மூலத்தைத் திறக்கவும்.",
        failed: "நாள்காட்டிக் கோப்பைத் தயாரிக்க முடியவில்லை. அதிகாரப்பூர்வ மூலத்தைப் பாருங்கள்.",
        forecastBoundary: "இது நகர மையத்திற்கான முன்னறிவிப்பு; அளவீடோ அதிகாரப்பூர்வ உள்ளூர் எச்சரிக்கையோ அல்ல. DLKT எண்களை மாற்றி ஒருங்கிணைக்கிறது. முன்னறிவிப்பு மாறலாம்.",
        precipitation: "அடுத்த ஒரு மணி நேர மழை அல்லது பனிப்பொழிவு",
        wind: "காற்று",
    },
    "te": {
        utilityScope: "ధృవీకరించిన CMTEB సెక్టారు రికార్డుల ఆధారంగా. ఈ ప్రకటనలు మీ భవనం ప్రభావితమైందని నిర్ధారించవు. సేవల పునరుద్ధరణ సమయాలు అంచనాలు.",
        utilityLimit: "పరిధి అసంపూర్ణం. సంఖ్య పట్టిక వరుసలది; గృహాలది లేదా నిర్ధారిత ఘటనలది కాదు. అంచనా సమయం దాటినా సేవ అందుబాటులోకి వచ్చిందనీ, అంతరాయం కొనసాగుతోందనీ రుజువు కాదు. తేదీ సమాచారాన్ని పొందినది, ప్రచురించినది కాదు. నిర్వాహకుడి జాబితాలో మీ భవనాన్ని చూడండి.",
        weather: "వాతావరణం",
        transport: "రవాణా",
        heating: "తాపన, వేడి నీరు",
        municipal: "నగరపాలక ప్రకటనలు",
        forecastEnds: "అంచనా కాలం ముగింపు",
        notEventEnd: "ఇది కార్యక్రమం ముగిసే సమయం కాదు.",
        forecastIssued: "అంచనా విడుదల",
        sourceUpdated: "మూలం నవీకరణ",
        document: "ధృవీకరించిన పత్రం",
        calendar: "క్యాలెండర్‌కు జోడించు",
        ready: "ఫైల్ సిద్ధమైంది. కార్యక్రమాన్ని జోడించడానికి దాన్ని మీ క్యాలెండర్‌లో తెరవండి.",
        stale: "కార్యక్రమ వివరాలను మళ్లీ తనిఖీ చేయాలి. స్థానిక సమాచారాన్ని రిఫ్రెష్ చేయండి లేదా అధికారిక మూలాన్ని తెరవండి.",
        failed: "క్యాలెండర్ ఫైల్ తయారు కాలేదు. అధికారిక మూలాన్ని చూడండి.",
        forecastBoundary: "ఇది నగర కేంద్రానికి అంచనా మాత్రమే. ప్రత్యక్ష కొలతలు లేదా అధికారిక స్థానిక హెచ్చరికలు కావు. DLKT విలువలను మార్చి కలుపుతుంది. అంచనా మారవచ్చు.",
        precipitation: "రాబోయే గంటలో వర్షం లేదా మంచు కురిసే పరిమాణం",
        wind: "గాలి",
    },
    "fil": {
        utilityScope: "Batay sa sinuring rekord ng mga sektor ng CMTEB. Hindi kinukumpirma ng abiso na apektado ang iyong gusali. Tantiya ang oras ng pagbabalik ng serbisyo.",
        utilityLimit: "Hindi kumpleto ang saklaw. Mga hanay sa talaan ang bilang, hindi mga sambahayan o napatunayang insidente. Hindi patunay ng pagbabalik o tuloy na pagkaantala ang paglipas ng tinayang oras. Petsa ito ng pagkuha, hindi paglalathala. Hanapin ang gusali sa listahan ng operator.",
        weather: "Panahon",
        transport: "Transportasyon",
        heating: "Pagpapainit at mainit na tubig",
        municipal: "Mga anunsiyo ng lungsod",
        forecastEnds: "Pagtatapos ng saklaw ng taya",
        notEventEnd: "Hindi ito ang oras ng pagtatapos ng kaganapan.",
        forecastIssued: "Inilabas ang taya",
        sourceUpdated: "In-update ang sanggunian",
        document: "Beripikadong dokumento",
        calendar: "Idagdag sa kalendaryo",
        ready: "Handa na ang file. Buksan ito sa iyong kalendaryo para idagdag ang kaganapan.",
        stale: "Kailangang suriin muli ang mga detalye ng kaganapan. I-refresh ang lokal na impormasyon o buksan ang opisyal na sanggunian.",
        failed: "Hindi naihanda ang calendar file. Tingnan ang opisyal na sanggunian.",
        forecastBoundary: "Taya ito para sa sentro ng lungsod, hindi aktuwal na sukat o opisyal na lokal na babala. Kino-convert at pinagsasama ng DLKT ang mga bilang. Maaaring magbago ang taya.",
        precipitation: "Dami ng ulan o niyebe sa susunod na oras",
        wind: "Hangin",
    },
};
const node = (tag, text = '', className = '') => { const n = document.createElement(tag); n.textContent = text; n.className = className; return n; };
const format = (time, zone, locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { timeZone: zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(time));
function categoryLabel(kind, copy) {
    switch (kind) {
        case 'forecast': return copy.weather;
        case 'transport':
        case 'transport-notice': return copy.transport;
        case 'utility-notice': return copy.heating;
        case 'municipal-news': return copy.municipal;
        case 'event': return translate('localEventLabel');
        case 'local-news': return translate('localNewsLabel');
    }
}
function operationalBoundary(card, city, copy) {
    const weatherScope = 'City-centre forecast, not measured conditions or official local warnings. Figures are converted and combined by DLKT; forecasts can change.';
    if (card.kind === 'forecast' && card.boundary === weatherScope)
        return copy.forecastBoundary;
    if (card.kind === 'utility-notice' && city.id === '683506') {
        if (card.boundary === "A city overview derived from the checked CMTEB sector records. It does not establish that your building is affected. Restoration times in the operator list are estimates.")
            return copy.utilityScope;
        if (card.boundary === "Current operator listing, not complete service coverage or confirmation that your address is affected. Entry counts are table rows, not households or independently verified incidents. Restoration times are estimates; a past estimate still listed does not establish restoration or continued interruption. The source date is the retrieval day, not a publication date. Check the full operator list for your building.")
            return copy.utilityScope + ' ' + copy.utilityLimit;
    }
    return card.boundary;
}
// Only localize the exact stable hourly record produced by weatherCard.
// Unrecognized evidence stays verbatim, including dates, units and source wording.
function forecastFact(fact, locale, copy) {
    const parts = /^(\S+) \| (-?\d+(?:\.\d+)?) °C \| precipitation over next hour: (\d+(?:\.\d+)?) mm \| wind: (\d+(?:\.\d+)?) km\/h$/u.exec(fact);
    if (!parts)
        return fact;
    const [, at, temp, rain, wind] = parts;
    if (!at || !temp || !rain || !wind || !Number.isFinite(Date.parse(at)))
        return fact;
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 20, useGrouping: false });
    return [at, number.format(Number(temp)) + ' °C', copy.precipitation + ' · ' + number.format(Number(rain)) + ' mm', copy.wind + ' · ' + number.format(Number(wind)) + ' km/h'].join(' | ');
}
export function appendLocalNewsEvidence(details, news, city, locale) {
    const stamp = new Intl.DateTimeFormat(locale, {
        timeZone: city.timezone, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    });
    const display = (value) => stamp.format(new Date(value));
    const evidence = node('a', translate('localNewsFeed'), 'source-link');
    evidence.href = news.documentUrl;
    evidence.target = '_blank';
    evidence.rel = 'noopener noreferrer';
    details.append(node('summary', translate('sourceDetails')), node('p', translate('localNewsScope', { city: cityLabel(city) }), 'card-boundary'), node('p', translate('published') + ' · ' + display(news.publishedAt), 'card-boundary'), node('p', translate('sourceChecked') + ' · ' + display(news.checkedAt), 'card-boundary'), node('p', translate('localNewsCheckUntil', { time: display(news.validUntil) }), 'card-boundary'), node('p', translate('localNewsCredit', { publisher: news.publisher }), 'card-boundary'), evidence, node('p', 'SHA-256 · ' + news.documentHash, 'card-boundary'));
    const termsUrl = localNewsPublisherTerms(news.sourceId);
    if (termsUrl) {
        const terms = node('a', translate('localNewsTerms'), 'source-link');
        terms.href = termsUrl;
        terms.target = '_blank';
        terms.rel = 'noopener noreferrer';
        details.append(terms);
    }
}
/** Shared local-card presentation: homepage and city view retain identical provenance. */
export function localCardNode(card, c, now = Date.now(), options = {}) {
    const locale = getLocale(), copy = localCardCopy[locale], reading = localReading(card, c, now, locale), a = node('article', '', 'info-card local-card');
    a.dataset.localId = card.id;
    if (card.kind === 'forecast')
        a.dataset.weatherRevision = JSON.stringify([card.checkedAt, card.sourceUpdatedAt, card.weatherSymbols ?? null]);
    if (card.news) {
        a.dataset.newsSourceId = card.news.sourceId;
        a.dataset.newsTopic = card.news.topic;
        a.dataset.publishedAt = card.news.publishedAt;
    }
    // Utility previews and the outage-only original headline view have independent layouts.
    const compact = options.compact === true && card.kind !== 'local-news';
    const headlineOnly = options.originalHeadlineOnly === true && card.kind === 'local-news';
    if (compact) {
        a.classList.add('local-utility');
        a.dataset.localKind = card.kind;
    }
    const kindLabel = categoryLabel(card.kind, copy);
    const head = node('header');
    head.append(node('span', kindLabel, 'card-topic'), node('span', cityLabel(c), 'card-index'));
    const body = node('div', '', 'card-content'), title = node('h3', reading.title);
    const originalLanguage = card.kind === 'local-news' && card.news ? newsFeed(card.news.sourceId)?.language ?? '' : '';
    const markOriginal = (element, field) => {
        element.dataset.editorialOriginalField = field;
        element.lang = originalLanguage;
        element.dir = 'auto';
        element.setAttribute('translate', 'no');
    };
    if (card.kind === 'local-news' && card.news?.title === reading.title)
        markOriginal(title, 'title');
    body.append(title);
    const expanded = compact ? node('div', '', 'local-reading-content') : body;
    if (card.kind === 'forecast')
        body.append(weatherMotionNode(card, now));
    const temperatureRange = forecastPresentation(card, locale);
    const preview = compact ? (localReadingPreview(card, c, locale) ?? reading.paragraphs[0] ?? null) : null;
    if (preview)
        body.append(localReadingParagraph(preview, 'card-context local-summary', temperatureRange));
    for (const p of reading.paragraphs)
        if (!headlineOnly && (!compact || p !== preview)) {
            const paragraph = localReadingParagraph(p, 'card-context', temperatureRange);
            if (card.kind === 'local-news' && card.news?.summary === p)
                markOriginal(paragraph, 'summary');
            expanded.append(paragraph);
        }
    if (reading.period)
        body.append(node('p', reading.period, 'card-date'));
    if (reading.nextStep)
        body.append(node('p', reading.nextStep, 'card-context'));
    const byline = card.news?.byline?.replace(/^By /u, '');
    const credit = node('p', (byline ? byline + ' · ' : '') + card.publisher, 'card-boundary');
    body.append(credit);
    const source = node('a', translate('openSource'), 'source-link');
    source.href = card.sourceUrl;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    if (headlineOnly) {
        body.append(source);
        a.dataset.editorialCategory = localCardCategory(card);
        a.append(head, body);
        if (!options.sourceReadingPrepared)
            presentSourceReading(a, { kind: 'local', card }, locale, options.nativeReading);
        return a;
    }
    const details = node('details', '', compact ? 'evidence local-reading' : 'evidence');
    if (card.kind === 'local-news' && card.news) {
        appendLocalNewsEvidence(details, card.news, c, locale);
    }
    else {
        const scope = operationalBoundary(card, c, copy);
        details.append(node('summary', translate('sourceDetails')));
        if (compact)
            details.append(expanded);
        const until = format(card.validTo, c.timezone, locale);
        details.append(node('p', translate('checkedAt', { time: format(card.checkedAt, c.timezone, locale) }), 'card-boundary'), node('p', scope, 'card-boundary'), node('p', card.kind === 'forecast' ? copy.forecastEnds + ' · ' + until : translate('localNewsCheckUntil', { time: until }) + ' ' + copy.notEventEnd, 'card-boundary'));
        if (card.sourceUpdatedAt)
            details.append(node('p', (card.kind === 'forecast' ? copy.forecastIssued : copy.sourceUpdated) + ' · ' + format(card.sourceUpdatedAt, c.timezone, locale), 'card-date'));
        if (card.context) {
            details.append(node('p', card.context.when, 'card-boundary'), node('p', card.context.why, 'card-boundary'), node('p', card.context.action, 'card-boundary'));
            const evidence = node('a', copy.document, 'source-link');
            evidence.href = card.context.documentUrl;
            evidence.target = '_blank';
            evidence.rel = 'noopener noreferrer';
            details.append(evidence, node('p', 'SHA-256 · ' + card.context.documentHash, 'card-boundary'));
        }
        for (const fact of card.facts)
            details.append(node('p', card.kind === 'forecast' ? forecastFact(fact, locale, copy) : fact, 'card-boundary'));
    }
    if (!compact)
        body.append(source);
    if (localEventCalendar(card, c, now)) {
        const calendar = node('button', copy.calendar, 'text-button');
        calendar.type = 'button';
        calendar.dataset.calendarEvent = card.id;
        const feedback = node('p', '', 'card-boundary');
        feedback.hidden = true;
        feedback.setAttribute('role', 'status');
        calendar.addEventListener('click', () => {
            const file = localEventCalendar(card, c, Date.now());
            feedback.hidden = false;
            if (!file) {
                calendar.disabled = true;
                feedback.textContent = copy.stale;
                return;
            }
            let address = null;
            try {
                address = URL.createObjectURL(new Blob([file.content], { type: file.contentType }));
                const download = node('a');
                download.href = address;
                download.download = file.filename;
                download.hidden = true;
                document.body.append(download);
                try {
                    download.click();
                }
                finally {
                    download.remove();
                }
                feedback.textContent = copy.ready + ' ' + translate('localEventConfirm');
            }
            catch {
                feedback.textContent = copy.failed;
            }
            finally {
                if (address !== null) {
                    const resource = address;
                    setTimeout(() => URL.revokeObjectURL(resource), 1000);
                }
            }
        });
        body.append(calendar, feedback);
    }
    if (card.kind === 'forecast') {
        const license = node('a', 'MET Norway · CC BY 4.0');
        license.href = 'https://creativecommons.org/licenses/by/4.0/';
        license.target = '_blank';
        license.rel = 'noopener noreferrer';
        details.append(license);
    }
    const category = localCardCategory(card);
    a.dataset.editorialCategory = category;
    a.append(head);
    // Private readers can omit image requests; existing public cards retain their photos.
    const photo = options.photos === false ? null : contextPhotoNode({ title: reading.title, sourceUrl: card.sourceUrl, editorialCategory: category }, now, localCardPhotoReference(card, c.id, now));
    if (photo)
        a.append(photo);
    if (compact) {
        const actions = node('div', '', 'local-utility-actions');
        actions.append(source, details);
        a.append(body, actions);
    }
    else
        a.append(body, details);
    if (card.kind === 'local-news' && !options.sourceReadingPrepared)
        presentSourceReading(a, { kind: 'local', card }, locale, options.nativeReading);
    return a;
}
