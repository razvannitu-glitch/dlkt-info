import { categoryLabel, localeFromPreference, t } from './i18n-locale.js';
import { arcubPhotoSource } from './local-photo-reference.js';
import { localCardLabel } from './local-contracts.js';
const operational = {
    "en": {
        "forecast": "Forecast",
        "rain": "Precipitation",
        "wind": "Highest hourly wind speed (not gusts)",
        "heating": "Heating and hot water",
        "sectors": "Sectors",
        "cmteb": "Check your street and building in the CMTEB list. Restoration times are estimates.",
        "lines": "Affected lines",
        "changes": "Service changes",
        "good": "Good service when checked",
        "journey": "Check your line and stop with the operator before travelling.",
        "free": "Free admission",
        "reservation": "Advance reservation",
        "registration": "Advance registration required",
        "capacity": "Limited capacity",
        "from": "From",
        "admission": "Admission",
        "municipal": "Council announcement. The publication date does not establish legal status or implementation. Check the original decision.",
        "transport": "Transport",
        "council": "Council announcements",
        "utilities": "Utility interruptions",
        "emergency": "Official emergency warnings",
        "exchange": "Currency reference rates",
        "accommodation": "Accommodation prices and availability",
        "opportunities": "Local opportunities and deadlines",
        "disconnected": "Not connected",
        "tibCoverage": "TIB notices for today only. EMT buses and other services are outside this check.",
        "arcubCoverage": "ARCUB agenda only. Confirm dates, times and tickets with the organiser.",
        "eventCoverage": "Only verified events starting later today. Events already underway and ticket availability are outside this check.",
        "cmtebCoverage": "CMTEB covers heating and hot water by sector. Times are estimates. Other utilities and individual addresses are outside this check.",
        "until": "Until",
        "reportedTime": "Publication time can differ from the time of the event.",
        "partial": "Some source records could not be verified."
    },
    "ro": {
        "forecast": "Prognoza",
        "rain": "Precipitatii",
        "wind": "Viteza maxima orara a vantului (fara rafale)",
        "heating": "Termoficare si apa calda",
        "sectors": "Sectoare",
        "cmteb": "Verifica strada si imobilul in lista CMTEB. Orele de remediere sunt estimative.",
        "lines": "Linii afectate",
        "changes": "Modificari de serviciu",
        "good": "Circulatie normala la verificare",
        "journey": "Verifica linia si statia la operator inaintea calatoriei.",
        "free": "Intrare gratuita",
        "reservation": "Rezervare prealabila",
        "registration": "Inscriere prealabila obligatorie",
        "capacity": "Capacitate limitata",
        "from": "De la",
        "admission": "Acces",
        "municipal": "Anunt al primariei. Data publicarii nu confirma statutul juridic sau aplicarea masurii. Consulta decizia originala.",
        "transport": "Transport",
        "council": "Anunturi ale primariei",
        "utilities": "Intreruperi de utilitati",
        "emergency": "Avertizari oficiale de urgenta",
        "exchange": "Cursuri valutare de referinta",
        "accommodation": "Preturi si disponibilitate cazare",
        "opportunities": "Oportunitati si termene locale",
        "disconnected": "Fara sursa conectata",
        "tibCoverage": "Doar anunturile TIB pentru astazi. Verificarea nu acopera autobuzele EMT sau alte servicii.",
        "arcubCoverage": "Doar agenda ARCUB. Confirma datele, orele si biletele cu organizatorul.",
        "eventCoverage": "Sunt verificate doar evenimentele care incep mai tarziu astazi. Evenimentele deja incepute si disponibilitatea biletelor nu sunt verificate.",
        "cmtebCoverage": "CMTEB acopera termoficarea si apa calda pe sectoare. Orele sunt estimative. Verificarea nu acopera alte utilitati sau adrese individuale.",
        "until": "Pana la",
        "reportedTime": "Ora publicarii poate fi diferita de ora evenimentului.",
        "partial": "Unele inregistrari din sursa nu au putut fi verificate."
    },
    "fr": {
        "forecast": "Prévisions",
        "rain": "Précipitations",
        "wind": "Vitesse horaire maximale du vent (hors rafales)",
        "heating": "Chauffage et eau chaude",
        "sectors": "Secteurs",
        "cmteb": "Vérifiez votre rue et votre immeuble dans la liste de CMTEB. Les horaires de rétablissement sont estimatifs.",
        "lines": "Lignes concernées",
        "changes": "Service modifié",
        "good": "Service normal lors de la vérification",
        "journey": "Avant de partir, vérifiez votre ligne et votre arrêt auprès de l’opérateur.",
        "free": "Entrée gratuite",
        "reservation": "Réservation préalable",
        "registration": "Inscription préalable obligatoire",
        "capacity": "Places limitées",
        "from": "À partir de",
        "admission": "Conditions d’entrée",
        "municipal": "Annonce municipale. La date de publication ne confirme ni le statut juridique ni la mise en œuvre. Consultez la décision d’origine.",
        "transport": "Transports",
        "council": "Annonces municipales",
        "utilities": "Coupures de services",
        "emergency": "Alertes officielles d’urgence",
        "exchange": "Taux de change de référence",
        "accommodation": "Prix et disponibilités des hébergements",
        "opportunities": "Possibilités et échéances locales",
        "disconnected": "Source non connectée",
        "tibCoverage": "Avis TIB du jour uniquement. Les bus EMT et les autres services ne sont pas couverts.",
        "arcubCoverage": "Agenda ARCUB uniquement. Confirmez dates, horaires et billets auprès de l’organisateur.",
        "eventCoverage": "Seuls les événements vérifiés qui commencent plus tard aujourd’hui sont couverts. Les événements en cours et les places disponibles ne sont pas vérifiés.",
        "cmtebCoverage": "CMTEB couvre le chauffage et l’eau chaude par secteur. Les horaires sont estimés. Les autres services et votre adresse individuelle ne sont pas vérifiés.",
        "until": "Jusqu’à",
        "reportedTime": "L’heure de publication peut différer de celle de l’événement.",
        "partial": "Certaines entrées de la source n’ont pas pu être vérifiées."
    },
    "es": {
        "forecast": "Pronóstico",
        "rain": "Precipitación",
        "wind": "Velocidad horaria máxima del viento (sin rachas)",
        "heating": "Calefacción y agua caliente",
        "sectors": "Sectores",
        "cmteb": "Consulta tu calle y edificio en la lista de CMTEB. Los horarios de restablecimiento son estimaciones.",
        "lines": "Líneas afectadas",
        "changes": "Cambios en el servicio",
        "good": "Servicio normal al comprobarlo",
        "journey": "Antes de viajar, consulta tu línea y parada con el operador.",
        "free": "Entrada gratuita",
        "reservation": "Reserva previa",
        "registration": "Inscripción previa obligatoria",
        "capacity": "Aforo limitado",
        "from": "A partir de",
        "admission": "Condiciones de acceso",
        "municipal": "Comunicado municipal. La fecha de publicación no acredita su situación jurídica ni su aplicación. Consulta la decisión original.",
        "transport": "Transporte",
        "council": "Anuncios municipales",
        "utilities": "Cortes de suministros",
        "emergency": "Alertas oficiales de emergencia",
        "exchange": "Tipos de cambio de referencia",
        "accommodation": "Precios y disponibilidad de alojamiento",
        "opportunities": "Oportunidades y plazos locales",
        "disconnected": "Sin fuente conectada",
        "tibCoverage": "Solo avisos del TIB de hoy. La consulta no cubre los autobuses EMT ni otros servicios.",
        "arcubCoverage": "Solo la agenda de ARCUB. Confirma fechas, horarios y entradas con el organizador.",
        "eventCoverage": "Solo se comprueban los eventos que empiezan más tarde hoy. No se verifican los ya iniciados ni las entradas disponibles.",
        "cmtebCoverage": "CMTEB cubre la calefacción y el agua caliente por sectores. Los horarios son estimativos. La consulta no cubre otros suministros ni direcciones concretas.",
        "until": "Hasta",
        "reportedTime": "La hora de publicación puede diferir de la del suceso.",
        "partial": "No fue posible verificar algunos registros de la fuente."
    },
    "pt": {
        "forecast": "Previsão",
        "rain": "Precipitação",
        "wind": "Velocidade horária máxima do vento (sem rajadas)",
        "heating": "Aquecimento e água quente",
        "sectors": "Setores",
        "cmteb": "Verifique a sua rua e o seu edifício na lista da CMTEB. As horas de reposição são estimativas.",
        "lines": "Linhas afetadas",
        "changes": "Alterações ao serviço",
        "good": "Serviço normal no momento da consulta",
        "journey": "Antes de viajar, confirme a linha e a paragem com o operador.",
        "free": "Entrada gratuita",
        "reservation": "Reserva antecipada",
        "registration": "Inscrição prévia obrigatória",
        "capacity": "Lotação limitada",
        "from": "A partir de",
        "admission": "Condições de entrada",
        "municipal": "Comunicado municipal. A data de publicação não confirma o estatuto jurídico nem a execução. Consulte a decisão original.",
        "transport": "Transportes",
        "council": "Comunicados municipais",
        "utilities": "Interrupções de serviços essenciais",
        "emergency": "Alertas oficiais de emergência",
        "exchange": "Taxas de câmbio de referência",
        "accommodation": "Preços e disponibilidade de alojamento",
        "opportunities": "Oportunidades e prazos locais",
        "disconnected": "Sem fonte ligada",
        "tibCoverage": "Apenas avisos TIB de hoje. A consulta não abrange os autocarros EMT nem outros serviços.",
        "arcubCoverage": "Apenas a agenda ARCUB. Confirme datas, horas e bilhetes com a organização.",
        "eventCoverage": "Apenas eventos verificados que começam mais tarde hoje. Eventos já iniciados e a disponibilidade de bilhetes ficam fora da verificação.",
        "cmtebCoverage": "A CMTEB informa sobre aquecimento e água quente por setor. Os horários são estimativas. Não são verificadas outras redes nem moradas individuais.",
        "until": "Até",
        "reportedTime": "A hora de publicação pode diferir da hora do acontecimento.",
        "partial": "Não foi possível verificar alguns registos da fonte."
    },
    "de": {
        "forecast": "Vorhersage",
        "rain": "Niederschlag",
        "wind": "Höchste stündliche Windgeschwindigkeit (ohne Böen)",
        "heating": "Heizung und Warmwasser",
        "sectors": "Sektoren",
        "cmteb": "Prüfen Sie Ihre Straße und Ihr Gebäude in der CMTEB-Liste. Die Zeiten für die Wiederherstellung sind Schätzungen.",
        "lines": "Betroffene Linien",
        "changes": "Betriebsänderungen",
        "good": "Bei der Prüfung regulärer Betrieb",
        "journey": "Prüfen Sie vor der Fahrt Ihre Linie und Haltestelle beim Betreiber.",
        "free": "Eintritt frei",
        "reservation": "Vorabreservierung",
        "registration": "Vorherige Anmeldung erforderlich",
        "capacity": "Begrenzte Kapazität",
        "from": "Ab",
        "admission": "Einlassbedingungen",
        "municipal": "Mitteilung der Stadt. Das Veröffentlichungsdatum belegt weder Rechtsstatus noch Umsetzung. Prüfen Sie den Originalbeschluss.",
        "transport": "Verkehr",
        "council": "Mitteilungen der Stadt",
        "utilities": "Versorgungsunterbrechungen",
        "emergency": "Amtliche Notfallwarnungen",
        "exchange": "Referenzwechselkurse",
        "accommodation": "Preise und Verfügbarkeit von Unterkünften",
        "opportunities": "Lokale Angebote und Fristen",
        "disconnected": "Keine Quelle angebunden",
        "tibCoverage": "Nur heutige TIB-Meldungen. EMT-Busse und andere Dienste sind nicht erfasst.",
        "arcubCoverage": "Nur der ARCUB-Kalender. Termine, Uhrzeiten und Karten beim Veranstalter prüfen.",
        "eventCoverage": "Nur geprüfte Veranstaltungen, die heute noch beginnen. Bereits laufende Veranstaltungen und verfügbare Karten werden nicht geprüft.",
        "cmtebCoverage": "CMTEB erfasst Heizung und Warmwasser nach Sektor. Zeitangaben sind Schätzungen. Andere Versorgungsdienste und einzelne Adressen sind nicht erfasst.",
        "until": "Bis",
        "reportedTime": "Die Veröffentlichungszeit kann vom Zeitpunkt des Ereignisses abweichen.",
        "partial": "Einige Einträge der Quelle ließen sich nicht prüfen."
    },
    "it": {
        "forecast": "Previsioni",
        "rain": "Precipitazioni",
        "wind": "Velocità oraria massima del vento (raffiche escluse)",
        "heating": "Riscaldamento e acqua calda",
        "sectors": "Settori",
        "cmteb": "Controlla via ed edificio nell’elenco CMTEB. Gli orari di ripristino sono stimati.",
        "lines": "Linee interessate",
        "changes": "Variazioni del servizio",
        "good": "Servizio regolare alla verifica",
        "journey": "Prima di partire verifica linea e fermata con il gestore.",
        "free": "Ingresso gratuito",
        "reservation": "Prenotazione anticipata",
        "registration": "Iscrizione anticipata obbligatoria",
        "capacity": "Posti limitati",
        "from": "Dalle",
        "admission": "Condizioni di ingresso",
        "municipal": "Comunicazione comunale. La data di pubblicazione non attesta lo stato giuridico o l’attuazione. Consulta la decisione originale.",
        "transport": "Trasporti",
        "council": "Comunicati comunali",
        "utilities": "Interruzioni delle utenze",
        "emergency": "Allerte ufficiali di emergenza",
        "exchange": "Cambi di riferimento",
        "accommodation": "Prezzi e disponibilità degli alloggi",
        "opportunities": "Opportunità e scadenze locali",
        "disconnected": "Fonte non collegata",
        "tibCoverage": "Solo avvisi TIB di oggi. Gli autobus EMT e gli altri servizi sono esclusi dalla verifica.",
        "arcubCoverage": "Solo agenda ARCUB. Verifica date, orari e biglietti con l’organizzatore.",
        "eventCoverage": "Solo eventi verificati che iniziano più tardi oggi. Gli eventi già iniziati e la disponibilità dei biglietti non sono verificati.",
        "cmtebCoverage": "CMTEB copre riscaldamento e acqua calda per settore. Gli orari sono stime. Le altre utenze e i singoli indirizzi non sono verificati.",
        "until": "Fino a",
        "reportedTime": "L’ora di pubblicazione può differire da quella dell’evento.",
        "partial": "Alcune voci della fonte non sono state verificate."
    },
    "nl": {
        "forecast": "Verwachting",
        "rain": "Neerslag",
        "wind": "Hoogste windsnelheid per uur (zonder windstoten)",
        "heating": "Verwarming en warm water",
        "sectors": "Sectoren",
        "cmteb": "Controleer je straat en gebouw in de lijst van CMTEB. De hersteltijden zijn schattingen.",
        "lines": "Betrokken lijnen",
        "changes": "Wijzigingen in de dienstregeling",
        "good": "Normale dienst bij de controle",
        "journey": "Controleer voor vertrek je lijn en halte bij de vervoerder.",
        "free": "Gratis toegang",
        "reservation": "Vooraf reserveren",
        "registration": "Vooraf inschrijven verplicht",
        "capacity": "Beperkte capaciteit",
        "from": "Vanaf",
        "admission": "Toegangsvoorwaarden",
        "municipal": "Bericht van de gemeente. De publicatiedatum bevestigt de juridische status of uitvoering niet. Raadpleeg het oorspronkelijke besluit.",
        "transport": "Vervoer",
        "council": "Gemeenteberichten",
        "utilities": "Onderbrekingen van nutsvoorzieningen",
        "emergency": "Officiële noodwaarschuwingen",
        "exchange": "Referentiewisselkoersen",
        "accommodation": "Prijzen en beschikbaarheid van accommodatie",
        "opportunities": "Lokale kansen en termijnen",
        "disconnected": "Geen bron aangesloten",
        "tibCoverage": "Alleen TIB-meldingen voor vandaag. EMT-bussen en andere diensten vallen buiten de controle.",
        "arcubCoverage": "Alleen de ARCUB-agenda. Controleer datum, tijd en tickets bij de organisator.",
        "eventCoverage": "Alleen gecontroleerde evenementen die later vandaag beginnen. Lopende evenementen en beschikbare tickets zijn niet gecontroleerd.",
        "cmtebCoverage": "CMTEB meldt verwarming en warm water per sector. Tijden zijn schattingen. Andere voorzieningen en individuele adressen zijn niet gecontroleerd.",
        "until": "Tot",
        "reportedTime": "Het publicatietijdstip kan verschillen van het moment van de gebeurtenis.",
        "partial": "Sommige vermeldingen van de bron konden niet worden gecontroleerd."
    },
    "pl": {
        "forecast": "Prognoza",
        "rain": "Opady",
        "wind": "Maksymalna godzinowa prędkość wiatru (bez porywów)",
        "heating": "Ogrzewanie i ciepła woda",
        "sectors": "Sektory",
        "cmteb": "Sprawdź ulicę i budynek w wykazie CMTEB. Podane godziny przywrócenia usług są szacunkowe.",
        "lines": "Linie objęte zmianami",
        "changes": "Zmiany w kursowaniu",
        "good": "Ruch bez zakłóceń w chwili sprawdzania",
        "journey": "Przed podróżą sprawdź linię i przystanek u przewoźnika.",
        "free": "Wstęp bezpłatny",
        "reservation": "Wcześniejsza rezerwacja",
        "registration": "Wymagane wcześniejsze zapisy",
        "capacity": "Liczba miejsc ograniczona",
        "from": "Od",
        "admission": "Warunki wstępu",
        "municipal": "Komunikat władz miasta. Data publikacji nie potwierdza stanu prawnego ani wdrożenia. Sprawdź pierwotną decyzję.",
        "transport": "Transport",
        "council": "Komunikaty miejskie",
        "utilities": "Przerwy w dostawie mediów",
        "emergency": "Oficjalne ostrzeżenia alarmowe",
        "exchange": "Referencyjne kursy walut",
        "accommodation": "Ceny i dostępność noclegów",
        "opportunities": "Lokalne możliwości i terminy",
        "disconnected": "Brak podłączonego źródła",
        "tibCoverage": "Tylko dzisiejsze komunikaty TIB. Kontrola nie obejmuje autobusów EMT ani innych usług.",
        "arcubCoverage": "Tylko kalendarz ARCUB. Terminy, godziny i bilety potwierdź u organizatora.",
        "eventCoverage": "Tylko zweryfikowane wydarzenia rozpoczynające się później dzisiaj. Trwające wydarzenia i dostępność biletów nie są sprawdzane.",
        "cmtebCoverage": "CMTEB podaje dane o ogrzewaniu i ciepłej wodzie według sektorów. Godziny są orientacyjne. Kontrola nie obejmuje innych mediów ani poszczególnych adresów.",
        "until": "Do",
        "reportedTime": "Czas publikacji może różnić się od czasu zdarzenia.",
        "partial": "Nie udało się zweryfikować części wpisów źródłowych."
    },
    "tr": {
        "forecast": "Tahmin",
        "rain": "Yağış",
        "wind": "En yüksek saatlik rüzgâr hızı (hamleler hariç)",
        "heating": "Isıtma ve sıcak su",
        "sectors": "Sektörler",
        "cmteb": "Sokağınızı ve binanızı CMTEB listesinde kontrol edin. Hizmetin geri geleceği saatler tahminidir.",
        "lines": "Etkilenen hatlar",
        "changes": "Hizmet değişiklikleri",
        "good": "Kontrol sırasında normal sefer",
        "journey": "Yolculuktan önce hattınızı ve durağınızı işletmeciden kontrol edin.",
        "free": "Ücretsiz giriş",
        "reservation": "Ön rezervasyon",
        "registration": "Ön kayıt zorunlu",
        "capacity": "Sınırlı kapasite",
        "from": "Başlangıç saati",
        "admission": "Giriş koşulları",
        "municipal": "Belediye duyurusu. Yayın tarihi hukuki durumu veya uygulamayı doğrulamaz. Kararın aslını kontrol edin.",
        "transport": "Ulaşım",
        "council": "Belediye duyuruları",
        "utilities": "Altyapı hizmeti kesintileri",
        "emergency": "Resmî acil durum uyarıları",
        "exchange": "Referans döviz kurları",
        "accommodation": "Konaklama fiyatları ve müsaitlik",
        "opportunities": "Yerel fırsatlar ve son tarihler",
        "disconnected": "Bağlı kaynak yok",
        "tibCoverage": "Yalnızca bugünkü TIB duyuruları. EMT otobüsleri ve diğer hizmetler kontrol kapsamı dışındadır.",
        "arcubCoverage": "Yalnızca ARCUB takvimi. Tarih, saat ve biletleri düzenleyiciden doğrulayın.",
        "eventCoverage": "Yalnızca bugün daha sonra başlayacak doğrulanmış etkinlikler. Başlamış etkinlikler ve bilet durumu kontrol edilmez.",
        "cmtebCoverage": "CMTEB ısıtma ve sıcak suyu sektör bazında bildirir. Saatler tahminidir. Diğer hizmetler ve tekil adresler kontrol edilmez.",
        "until": "Bitiş",
        "reportedTime": "Yayın saati olayın gerçekleştiği saatten farklı olabilir.",
        "partial": "Kaynaktaki bazı kayıtlar doğrulanamadı."
    },
    "ru": {
        "forecast": "Прогноз",
        "rain": "Осадки",
        "wind": "Максимальная почасовая скорость ветра (без порывов)",
        "heating": "Отопление и горячая вода",
        "sectors": "Секторы",
        "cmteb": "Проверьте улицу и дом в списке CMTEB. Время восстановления указано ориентировочно.",
        "lines": "Затронутые линии",
        "changes": "Изменения в движении",
        "good": "На момент проверки движение штатное",
        "journey": "Перед поездкой уточните свою линию и остановку у перевозчика.",
        "free": "Вход свободный",
        "reservation": "Предварительное бронирование",
        "registration": "Обязательна предварительная регистрация",
        "capacity": "Количество мест ограничено",
        "from": "Начиная с",
        "admission": "Условия входа",
        "municipal": "Сообщение муниципалитета. Дата публикации не подтверждает правовой статус или исполнение. Сверьтесь с оригиналом решения.",
        "transport": "Транспорт",
        "council": "Сообщения муниципалитета",
        "utilities": "Перебои в коммунальных услугах",
        "emergency": "Официальные экстренные предупреждения",
        "exchange": "Справочные курсы валют",
        "accommodation": "Цены и наличие жилья для размещения",
        "opportunities": "Местные возможности и сроки",
        "disconnected": "Источник не подключён",
        "tibCoverage": "Только сегодняшние сообщения TIB. Автобусы EMT и другие службы не охвачены.",
        "arcubCoverage": "Только афиша ARCUB. Уточняйте даты, время и билеты у организатора.",
        "eventCoverage": "Только проверенные мероприятия, которые начнутся позже сегодня. Уже начавшиеся мероприятия и наличие билетов не проверяются.",
        "cmtebCoverage": "CMTEB сообщает об отоплении и горячей воде по секторам. Время ориентировочное. Другие услуги и отдельные адреса не проверяются.",
        "until": "До",
        "reportedTime": "Время публикации может отличаться от времени события.",
        "partial": "Некоторые записи источника проверить не удалось."
    },
    "uk": {
        "forecast": "Прогноз",
        "rain": "Опади",
        "wind": "Найвища погодинна швидкість вітру (без поривів)",
        "heating": "Опалення та гаряча вода",
        "sectors": "Сектори",
        "cmteb": "Перевірте вулицю й будинок у списку CMTEB. Час відновлення орієнтовний.",
        "lines": "Зачеплені лінії",
        "changes": "Зміни в русі",
        "good": "Рух без збоїв на момент перевірки",
        "journey": "Перед поїздкою уточніть маршрут і зупинку в перевізника.",
        "free": "Вхід вільний",
        "reservation": "Попереднє бронювання",
        "registration": "Обов’язкова попередня реєстрація",
        "capacity": "Кількість місць обмежена",
        "from": "Починаючи з",
        "admission": "Умови входу",
        "municipal": "Повідомлення міської влади. Дата публікації не підтверджує правового статусу чи виконання. Перевірте оригінал рішення.",
        "transport": "Транспорт",
        "council": "Повідомлення міської влади",
        "utilities": "Перебої в комунальних послугах",
        "emergency": "Офіційні екстрені попередження",
        "exchange": "Довідкові курси валют",
        "accommodation": "Ціни й наявність місць проживання",
        "opportunities": "Місцеві можливості та строки",
        "disconnected": "Джерело не під’єднано",
        "tibCoverage": "Тільки сьогоднішні повідомлення TIB. Автобуси EMT та інші послуги не охоплено.",
        "arcubCoverage": "Тільки афіша ARCUB. Уточніть дати, час і квитки в організатора.",
        "eventCoverage": "Лише перевірені події, які розпочнуться пізніше сьогодні. Події, що вже почалися, і наявність квитків не перевіряються.",
        "cmtebCoverage": "CMTEB повідомляє про опалення та гарячу воду за секторами. Час орієнтовний. Інші послуги й окремі адреси не перевіряються.",
        "until": "До",
        "reportedTime": "Час публікації може відрізнятися від часу події.",
        "partial": "Деякі записи джерела перевірити не вдалося."
    },
    "ar": {
        "forecast": "التوقعات",
        "rain": "الهطول",
        "wind": "أعلى سرعة رياح في التوقعات الساعية (دون الهبّات)",
        "heating": "التدفئة والمياه الساخنة",
        "sectors": "القطاعات",
        "cmteb": "تحقق من شارعك ومبناك في قائمة CMTEB. أوقات إعادة الخدمة تقديرية.",
        "lines": "الخطوط المتأثرة",
        "changes": "تغييرات الخدمة",
        "good": "الخدمة طبيعية وقت التحقق",
        "journey": "تحقق من الخط والمحطة لدى المشغّل قبل السفر.",
        "free": "دخول مجاني",
        "reservation": "حجز مسبق",
        "registration": "التسجيل المسبق إلزامي",
        "capacity": "الأماكن محدودة",
        "from": "ابتداء من",
        "admission": "شروط الدخول",
        "municipal": "إعلان بلدي. تاريخ النشر لا يثبت الوضع القانوني أو التنفيذ. راجع القرار الأصلي.",
        "transport": "النقل",
        "council": "إعلانات البلدية",
        "utilities": "انقطاع خدمات المرافق",
        "emergency": "تحذيرات الطوارئ الرسمية",
        "exchange": "أسعار الصرف المرجعية",
        "accommodation": "أسعار الإقامة وتوافرها",
        "opportunities": "الفرص والمواعيد النهائية المحلية",
        "disconnected": "لا يوجد مصدر متصل",
        "tibCoverage": "إشعارات TIB لليوم فقط. لا يشمل التحقق حافلات EMT أو الخدمات الأخرى.",
        "arcubCoverage": "جدول ARCUB فقط. تحقق من التواريخ والأوقات والتذاكر لدى المنظم.",
        "eventCoverage": "يقتصر التحقق على الفعاليات التي تبدأ لاحقا اليوم. لا يشمل الفعاليات الجارية أو توافر التذاكر.",
        "cmtebCoverage": "تغطي CMTEB التدفئة والمياه الساخنة حسب القطاع. الأوقات تقديرية. لا يشمل التحقق المرافق الأخرى أو العناوين الفردية.",
        "until": "حتى",
        "reportedTime": "قد يختلف وقت النشر عن وقت وقوع الحدث.",
        "partial": "تعذر التحقق من بعض سجلات المصدر."
    },
    "he": {
        "forecast": "תחזית",
        "rain": "משקעים",
        "wind": "מהירות הרוח השעתית המרבית (ללא משבים)",
        "heating": "חימום ומים חמים",
        "sectors": "רבעים",
        "cmteb": "בדקו את הרחוב והבניין ברשימת CMTEB. זמני חידוש השירות משוערים.",
        "lines": "קווים מושפעים",
        "changes": "שינויים בשירות",
        "good": "שירות תקין בעת הבדיקה",
        "journey": "לפני הנסיעה בדקו את הקו והתחנה אצל המפעיל.",
        "free": "כניסה חינם",
        "reservation": "הזמנה מראש",
        "registration": "חובה להירשם מראש",
        "capacity": "מספר המקומות מוגבל",
        "from": "החל משעה",
        "admission": "תנאי כניסה",
        "municipal": "הודעת העירייה. תאריך הפרסום אינו מעיד על מעמד משפטי או על ביצוע. עיינו בהחלטה המקורית.",
        "transport": "תחבורה",
        "council": "הודעות העירייה",
        "utilities": "שיבושים בתשתיות",
        "emergency": "התרעות חירום רשמיות",
        "exchange": "שערי חליפין לייחוס",
        "accommodation": "מחירי לינה וזמינות",
        "opportunities": "הזדמנויות ומועדים מקומיים",
        "disconnected": "אין מקור מחובר",
        "tibCoverage": "רק הודעות TIB להיום. הבדיקה אינה כוללת אוטובוסי EMT ושירותים אחרים.",
        "arcubCoverage": "לוח ARCUB בלבד. יש לאשר תאריכים, שעות וכרטיסים אצל המארגן.",
        "eventCoverage": "נבדקים רק אירועים שמתחילים בהמשך היום. אירועים שכבר החלו וזמינות כרטיסים אינם נבדקים.",
        "cmtebCoverage": "CMTEB מדווחת על חימום ומים חמים לפי רובע. הזמנים משוערים. הבדיקה אינה כוללת תשתיות אחרות או כתובות בודדות.",
        "until": "עד",
        "reportedTime": "שעת הפרסום עשויה להיות שונה משעת האירוע.",
        "partial": "לא ניתן היה לאמת חלק מרשומות המקור."
    },
    "fa": {
        "forecast": "پیش‌بینی",
        "rain": "بارش",
        "wind": "بیشترین سرعت ساعتی باد (بدون تندبادهای لحظه‌ای)",
        "heating": "گرمایش و آب گرم",
        "sectors": "بخش‌ها",
        "cmteb": "خیابان و ساختمان خود را در فهرست CMTEB بررسی کنید. زمان بازگشت خدمات تخمینی است.",
        "lines": "خطوط متأثر",
        "changes": "تغییرات خدمات",
        "good": "سرویس عادی هنگام بررسی",
        "journey": "پیش از سفر، خط و ایستگاه خود را از شرکت بهره‌بردار استعلام کنید.",
        "free": "ورود رایگان",
        "reservation": "رزرو قبلی",
        "registration": "ثبت‌نام قبلی الزامی است",
        "capacity": "ظرفیت محدود",
        "from": "از ساعت",
        "admission": "شرایط ورود",
        "municipal": "اطلاعیهٔ شهرداری. تاریخ انتشار تأییدکنندهٔ وضعیت حقوقی یا اجرای تصمیم نیست. متن اصلی تصمیم را ببینید.",
        "transport": "حمل‌ونقل",
        "council": "اطلاعیه‌های شهرداری",
        "utilities": "قطعی خدمات شهری",
        "emergency": "هشدارهای رسمی اضطراری",
        "exchange": "نرخ‌های مرجع ارز",
        "accommodation": "قیمت و ظرفیت اقامتگاه‌ها",
        "opportunities": "فرصت‌ها و مهلت‌های محلی",
        "disconnected": "منبع متصل نیست",
        "tibCoverage": "فقط اطلاعیه‌های امروز TIB. اتوبوس‌های EMT و خدمات دیگر در این بررسی نیستند.",
        "arcubCoverage": "فقط تقویم ARCUB. تاریخ، ساعت و بلیت را با برگزارکننده بررسی کنید.",
        "eventCoverage": "فقط رویدادهای تأییدشده‌ای که امروز از این پس آغاز می‌شوند. رویدادهای در حال اجرا و موجودی بلیت بررسی نمی‌شوند.",
        "cmtebCoverage": "CMTEB وضعیت گرمایش و آب گرم را به تفکیک بخش گزارش می‌کند. زمان‌ها تخمینی‌اند. خدمات دیگر و نشانی‌های جداگانه بررسی نمی‌شوند.",
        "until": "تا",
        "reportedTime": "زمان انتشار ممکن است با زمان رویداد متفاوت باشد.",
        "partial": "برخی از موارد منبع قابل تأیید نبودند."
    },
    "ur": {
        "forecast": "پیش گوئی",
        "rain": "بارش",
        "wind": "ہوا کی زیادہ سے زیادہ فی گھنٹہ رفتار (جھونکوں کے بغیر)",
        "heating": "حرارت اور گرم پانی",
        "sectors": "سیکٹر",
        "cmteb": "CMTEB کی فہرست میں اپنی گلی اور عمارت دیکھیں۔ بحالی کے اوقات تخمینی ہیں۔",
        "lines": "متاثرہ لائنیں",
        "changes": "سروس میں تبدیلیاں",
        "good": "جانچ کے وقت سروس معمول کے مطابق",
        "journey": "سفر سے پہلے آپریٹر سے اپنی لائن اور اسٹاپ کی تصدیق کریں۔",
        "free": "داخلہ مفت",
        "reservation": "پیشگی بکنگ",
        "registration": "پیشگی اندراج ضروری ہے",
        "capacity": "نشستیں محدود ہیں",
        "from": "شروع ہونے کا وقت",
        "admission": "داخلے کی شرائط",
        "municipal": "بلدیاتی اعلان۔ اشاعت کی تاریخ قانونی حیثیت یا عمل درآمد کی تصدیق نہیں کرتی۔ اصل فیصلہ دیکھیں۔",
        "transport": "نقل و حمل",
        "council": "بلدیاتی اعلانات",
        "utilities": "بنیادی سہولتوں میں تعطل",
        "emergency": "سرکاری ہنگامی انتباہات",
        "exchange": "حوالہ جاتی شرح مبادلہ",
        "accommodation": "رہائش کی قیمت اور دستیابی",
        "opportunities": "مقامی مواقع اور آخری تاریخیں",
        "disconnected": "ذریعہ منسلک نہیں",
        "tibCoverage": "صرف آج کے TIB نوٹس۔ EMT بسیں اور دیگر خدمات اس جانچ میں شامل نہیں۔",
        "arcubCoverage": "صرف ARCUB کا پروگرام۔ تاریخ، وقت اور ٹکٹ منتظم سے معلوم کریں۔",
        "eventCoverage": "صرف آج بعد میں شروع ہونے والی تصدیق شدہ تقریبات۔ جاری تقریبات اور ٹکٹوں کی دستیابی کی جانچ نہیں ہوتی۔",
        "cmtebCoverage": "CMTEB سیکٹر کے لحاظ سے حرارت اور گرم پانی کی اطلاع دیتا ہے۔ اوقات تخمینی ہیں۔ دیگر سہولتیں اور انفرادی پتے اس جانچ میں شامل نہیں۔",
        "until": "تک",
        "reportedTime": "اشاعت کا وقت واقعے کے وقت سے مختلف ہو سکتا ہے۔",
        "partial": "ماخذ کے بعض اندراجات کی تصدیق نہ ہو سکی۔"
    },
    "hi": {
        "forecast": "पूर्वानुमान",
        "rain": "वर्षण",
        "wind": "हवा की अधिकतम प्रति घंटा गति (झोंकों को छोड़कर)",
        "heating": "हीटिंग और गर्म पानी",
        "sectors": "सेक्टर",
        "cmteb": "CMTEB की सूची में अपनी सड़क और इमारत जाँचें। बहाली का समय अनुमानित है।",
        "lines": "प्रभावित लाइनें",
        "changes": "सेवा में बदलाव",
        "good": "जाँच के समय सेवा सामान्य",
        "journey": "यात्रा से पहले ऑपरेटर से अपनी लाइन और स्टॉप की पुष्टि करें।",
        "free": "प्रवेश निःशुल्क",
        "reservation": "अग्रिम आरक्षण",
        "registration": "पहले से पंजीकरण ज़रूरी",
        "capacity": "स्थान सीमित",
        "from": "इस समय से",
        "admission": "प्रवेश की शर्तें",
        "municipal": "नगरपालिका की सूचना। प्रकाशन की तारीख से कानूनी स्थिति या अमल की पुष्टि नहीं होती। मूल निर्णय देखें।",
        "transport": "परिवहन",
        "council": "नगरपालिका की सूचनाएँ",
        "utilities": "बुनियादी सेवाओं में बाधा",
        "emergency": "आधिकारिक आपात चेतावनियाँ",
        "exchange": "संदर्भ विनिमय दरें",
        "accommodation": "ठहरने के दाम और उपलब्धता",
        "opportunities": "स्थानीय अवसर और समयसीमाएँ",
        "disconnected": "कोई स्रोत जुड़ा नहीं है",
        "tibCoverage": "सिर्फ़ आज की TIB सूचनाएँ। EMT बसें और दूसरी सेवाएँ इस जाँच में शामिल नहीं हैं।",
        "arcubCoverage": "सिर्फ़ ARCUB का कार्यक्रम। तारीखें, समय और टिकट आयोजक से जाँचें।",
        "eventCoverage": "सिर्फ़ आज बाद में शुरू होने वाले सत्यापित कार्यक्रम। चल रहे कार्यक्रमों और टिकटों की उपलब्धता की जाँच नहीं होती।",
        "cmtebCoverage": "CMTEB सेक्टर के अनुसार हीटिंग और गर्म पानी की सूचना देता है। समय अनुमानित हैं। दूसरी सेवाओं और अलग-अलग पतों की जाँच नहीं होती।",
        "until": "समाप्ति",
        "reportedTime": "प्रकाशन का समय घटना के समय से अलग हो सकता है।",
        "partial": "स्रोत की कुछ प्रविष्टियों की पुष्टि नहीं हो सकी।"
    },
    "bn": {
        "forecast": "পূর্বাভাস",
        "rain": "বৃষ্টিপাত",
        "wind": "ঘণ্টাভিত্তিক বাতাসের সর্বোচ্চ গতি (দমকা হাওয়া বাদে)",
        "heating": "ঘর গরম রাখার ব্যবস্থা ও গরম জল",
        "sectors": "সেক্টর",
        "cmteb": "CMTEB-এর তালিকায় আপনার রাস্তা ও ভবন দেখুন। পরিষেবা ফেরার সময় আনুমানিক।",
        "lines": "প্রভাবিত লাইন",
        "changes": "পরিষেবায় পরিবর্তন",
        "good": "যাচাইয়ের সময় পরিষেবা স্বাভাবিক",
        "journey": "যাত্রার আগে পরিবহন সংস্থার কাছে লাইন ও স্টপ যাচাই করুন।",
        "free": "বিনামূল্যে প্রবেশ",
        "reservation": "আগাম বুকিং",
        "registration": "আগাম নিবন্ধন আবশ্যক",
        "capacity": "আসন সীমিত",
        "from": "শুরুর সময়",
        "admission": "প্রবেশের শর্ত",
        "municipal": "পৌরসভার ঘোষণা। প্রকাশের তারিখ থেকে আইনি অবস্থান বা বাস্তবায়ন নিশ্চিত হয় না। মূল সিদ্ধান্ত দেখুন।",
        "transport": "পরিবহন",
        "council": "পৌরসভার ঘোষণা",
        "utilities": "পরিষেবা ব্যাহত হওয়া",
        "emergency": "সরকারি জরুরি সতর্কতা",
        "exchange": "রেফারেন্স বিনিময় হার",
        "accommodation": "থাকার খরচ ও প্রাপ্যতা",
        "opportunities": "স্থানীয় সুযোগ ও সময়সীমা",
        "disconnected": "কোনো উৎস সংযুক্ত নেই",
        "tibCoverage": "শুধু আজকের TIB বিজ্ঞপ্তি। EMT বাস ও অন্যান্য পরিষেবা যাচাইয়ের আওতায় নেই।",
        "arcubCoverage": "শুধু ARCUB-এর সূচি। তারিখ, সময় ও টিকিট আয়োজকের কাছে যাচাই করুন।",
        "eventCoverage": "শুধু আজ পরে শুরু হবে এমন যাচাইকৃত অনুষ্ঠান। চলমান অনুষ্ঠান ও টিকিটের প্রাপ্যতা যাচাই করা হয় না।",
        "cmtebCoverage": "CMTEB সেক্টর অনুযায়ী গরম জল ও ঘর গরম রাখার পরিষেবার খবর দেয়। সময় আনুমানিক। অন্যান্য পরিষেবা ও পৃথক ঠিকানা যাচাই করা হয় না।",
        "until": "শেষ",
        "reportedTime": "প্রকাশের সময় ঘটনার সময় থেকে আলাদা হতে পারে।",
        "partial": "উৎসের কয়েকটি এন্ট্রি যাচাই করা যায়নি।"
    },
    "zh-Hans": {
        "forecast": "预报",
        "rain": "降水量",
        "wind": "逐小时预报中的最高风速（不含阵风）",
        "heating": "供暖和热水",
        "sectors": "行政区",
        "cmteb": "请在CMTEB清单中核对街道和楼栋。恢复时间为估计值。",
        "lines": "受影响线路",
        "changes": "服务调整",
        "good": "核查时运行正常",
        "journey": "出行前请向运营方核对线路和站点。",
        "free": "免费入场",
        "reservation": "提前预约",
        "registration": "须提前登记",
        "capacity": "名额有限",
        "from": "起始时间",
        "admission": "入场条件",
        "municipal": "市政公告。发布日期不能证明其法律效力或实施情况，请查阅决定原文。",
        "transport": "交通",
        "council": "市政公告",
        "utilities": "公用服务中断",
        "emergency": "官方应急警报",
        "exchange": "参考汇率",
        "accommodation": "住宿价格和空房情况",
        "opportunities": "本地机会和截止日期",
        "disconnected": "未接入来源",
        "tibCoverage": "仅核查TIB当日通告，不涵盖EMT公交或其他服务。",
        "arcubCoverage": "仅涵盖ARCUB日程。日期、时间和门票请向主办方确认。",
        "eventCoverage": "仅核查今天稍后开始的活动，不核查已经开始的活动或余票。",
        "cmtebCoverage": "CMTEB按行政区报告供暖和热水情况。时间为估计值，其他公用服务和具体地址不在核查范围内。",
        "until": "截止",
        "reportedTime": "发布时间可能与事件发生时间不同。",
        "partial": "部分来源记录未能核实。"
    },
    "zh-Hant": {
        "forecast": "預報",
        "rain": "降水量",
        "wind": "逐小時預報中的最高風速（不含陣風）",
        "heating": "供暖與熱水",
        "sectors": "行政區",
        "cmteb": "請在CMTEB清單中核對街道和樓宇。恢復時間為估計值。",
        "lines": "受影響路線",
        "changes": "服務調整",
        "good": "查核時運作正常",
        "journey": "出發前請向營運單位核對路線和站點。",
        "free": "免費入場",
        "reservation": "事先預約",
        "registration": "須事先登記",
        "capacity": "名額有限",
        "from": "起始時間",
        "admission": "入場條件",
        "municipal": "市政公告。發布日期無法證明其法律效力或執行情況，請查閱決定原文。",
        "transport": "交通",
        "council": "市政公告",
        "utilities": "公用服務中斷",
        "emergency": "官方緊急警報",
        "exchange": "參考匯率",
        "accommodation": "住宿價格與空房狀況",
        "opportunities": "本地機會與截止日期",
        "disconnected": "未連接來源",
        "tibCoverage": "僅查核TIB當日通告，不涵蓋EMT公車或其他服務。",
        "arcubCoverage": "僅涵蓋ARCUB行程。日期、時間和門票請向主辦單位確認。",
        "eventCoverage": "僅查核今天稍後開始的活動，已經開始的活動和剩餘票券不在查核範圍內。",
        "cmtebCoverage": "CMTEB依行政區提供暖氣與熱水資訊。時間為估計值，其他公用服務和個別地址不在查核範圍內。",
        "until": "截止",
        "reportedTime": "發布時間可能與事件發生時間不同。",
        "partial": "部分來源紀錄未能核實。"
    },
    "ja": {
        "forecast": "予報",
        "rain": "降水量",
        "wind": "毎時予報の最大風速（突風を除く）",
        "heating": "暖房と給湯",
        "sectors": "地区",
        "cmteb": "CMTEBの一覧で通りと建物を確認してください。復旧時刻は目安です。",
        "lines": "対象路線",
        "changes": "運行変更",
        "good": "確認時は平常運行",
        "journey": "出発前に運行会社で路線と停留所を確認してください。",
        "free": "入場無料",
        "reservation": "事前予約",
        "registration": "事前登録必須",
        "capacity": "定員あり",
        "from": "開始時刻",
        "admission": "入場条件",
        "municipal": "市の発表です。公表日だけでは法的効力や実施状況は確認できません。決定の原文をご確認ください。",
        "transport": "交通",
        "council": "自治体のお知らせ",
        "utilities": "ライフラインの停止",
        "emergency": "公的な緊急警報",
        "exchange": "参考為替レート",
        "accommodation": "宿泊料金と空室",
        "opportunities": "地域の機会と締め切り",
        "disconnected": "情報源未接続",
        "tibCoverage": "本日のTIBの告知のみ。EMTのバスや他の交通機関は対象外です。",
        "arcubCoverage": "ARCUBの日程のみ。日時とチケットは主催者にご確認ください。",
        "eventCoverage": "本日これから始まる確認済みの催しのみ。すでに始まった催しや空席は確認していません。",
        "cmtebCoverage": "CMTEBの暖房と給湯情報を地区別に掲載します。時刻は目安です。他のサービスや個別の住所は確認していません。",
        "until": "終了",
        "reportedTime": "公開時刻と出来事が起きた時刻は異なる場合があります。",
        "partial": "情報源の一部の記録は確認できませんでした。"
    },
    "ko": {
        "forecast": "예보",
        "rain": "강수량",
        "wind": "시간별 예보 중 최고 풍속(돌풍 제외)",
        "heating": "난방 및 온수",
        "sectors": "구역",
        "cmteb": "CMTEB 목록에서 도로와 건물을 확인하세요. 복구 시간은 추정치입니다.",
        "lines": "영향을 받는 노선",
        "changes": "운행 변경",
        "good": "확인 당시 정상 운행",
        "journey": "출발 전 운영사에서 노선과 정류장을 확인하세요.",
        "free": "무료 입장",
        "reservation": "사전 예약",
        "registration": "사전 등록 필수",
        "capacity": "정원 제한",
        "from": "시작 시각",
        "admission": "입장 조건",
        "municipal": "시 당국의 발표입니다. 발표일만으로 법적 지위나 시행 여부를 확인할 수 없습니다. 결정 원문을 확인하세요.",
        "transport": "교통",
        "council": "시 당국 공지",
        "utilities": "공공서비스 중단",
        "emergency": "공식 긴급 경보",
        "exchange": "기준 환율",
        "accommodation": "숙박 요금과 객실 현황",
        "opportunities": "지역 기회와 마감일",
        "disconnected": "연결된 출처 없음",
        "tibCoverage": "오늘의 TIB 공지만 확인합니다. EMT 버스와 다른 서비스는 대상이 아닙니다.",
        "arcubCoverage": "ARCUB 일정만 포함합니다. 날짜, 시간, 표는 주최 측에 확인하세요.",
        "eventCoverage": "오늘 이후 시간에 시작하는 확인된 행사만 포함합니다. 이미 시작한 행사와 남은 표는 확인하지 않습니다.",
        "cmtebCoverage": "CMTEB는 구역별 난방과 온수 현황을 제공합니다. 시간은 추정치입니다. 다른 서비스나 개별 주소는 확인하지 않습니다.",
        "until": "종료",
        "reportedTime": "게시 시각과 사건 발생 시각은 다를 수 있습니다.",
        "partial": "출처의 일부 기록은 확인하지 못했습니다."
    },
    "id": {
        "forecast": "Prakiraan",
        "rain": "Curah hujan",
        "wind": "Kecepatan angin per jam tertinggi (tanpa embusan sesaat)",
        "heating": "Pemanas dan air panas",
        "sectors": "Sektor",
        "cmteb": "Periksa jalan dan gedung Anda di daftar CMTEB. Waktu pemulihan merupakan perkiraan.",
        "lines": "Jalur terdampak",
        "changes": "Perubahan layanan",
        "good": "Layanan normal saat diperiksa",
        "journey": "Sebelum berangkat, periksa jalur dan halte Anda melalui operator.",
        "free": "Masuk gratis",
        "reservation": "Reservasi sebelumnya",
        "registration": "Wajib mendaftar sebelumnya",
        "capacity": "Kapasitas terbatas",
        "from": "Mulai pukul",
        "admission": "Syarat masuk",
        "municipal": "Pengumuman pemerintah kota. Tanggal terbit tidak memastikan status hukum atau pelaksanaannya. Periksa keputusan asli.",
        "transport": "Transportasi",
        "council": "Pengumuman pemerintah kota",
        "utilities": "Gangguan utilitas",
        "emergency": "Peringatan darurat resmi",
        "exchange": "Kurs acuan",
        "accommodation": "Harga dan ketersediaan penginapan",
        "opportunities": "Peluang dan tenggat setempat",
        "disconnected": "Tidak ada sumber terhubung",
        "tibCoverage": "Hanya pemberitahuan TIB untuk hari ini. Bus EMT dan layanan lain tidak diperiksa.",
        "arcubCoverage": "Hanya agenda ARCUB. Konfirmasikan tanggal, waktu, dan tiket kepada penyelenggara.",
        "eventCoverage": "Hanya acara terverifikasi yang akan dimulai hari ini. Acara yang sudah dimulai dan ketersediaan tiket tidak diperiksa.",
        "cmtebCoverage": "CMTEB melaporkan pemanas dan air panas per sektor. Waktu bersifat perkiraan. Utilitas lain dan alamat individu tidak diperiksa.",
        "until": "Hingga",
        "reportedTime": "Waktu terbit bisa berbeda dari waktu kejadian.",
        "partial": "Sebagian catatan sumber tidak dapat diverifikasi."
    },
    "ms": {
        "forecast": "Ramalan",
        "rain": "Kerpasan",
        "wind": "Kelajuan angin sejam tertinggi (tidak termasuk angin kencang seketika)",
        "heating": "Pemanasan dan air panas",
        "sectors": "Sektor",
        "cmteb": "Semak jalan dan bangunan anda dalam senarai CMTEB. Masa pemulihan ialah anggaran.",
        "lines": "Laluan terjejas",
        "changes": "Perubahan perkhidmatan",
        "good": "Perkhidmatan biasa ketika disemak",
        "journey": "Sebelum bertolak, semak laluan dan hentian dengan pengendali.",
        "free": "Masuk percuma",
        "reservation": "Tempahan awal",
        "registration": "Pendaftaran awal diperlukan",
        "capacity": "Tempat terhad",
        "from": "Mulai pukul",
        "admission": "Syarat kemasukan",
        "municipal": "Pengumuman majlis bandar. Tarikh terbitan tidak mengesahkan status undang-undang atau pelaksanaan. Semak keputusan asal.",
        "transport": "Pengangkutan",
        "council": "Pengumuman majlis bandar",
        "utilities": "Gangguan utiliti",
        "emergency": "Amaran kecemasan rasmi",
        "exchange": "Kadar pertukaran rujukan",
        "accommodation": "Harga dan ketersediaan penginapan",
        "opportunities": "Peluang dan tarikh akhir tempatan",
        "disconnected": "Tiada sumber disambungkan",
        "tibCoverage": "Notis TIB hari ini sahaja. Bas EMT dan perkhidmatan lain tidak disemak.",
        "arcubCoverage": "Agenda ARCUB sahaja. Sahkan tarikh, masa dan tiket dengan penganjur.",
        "eventCoverage": "Hanya acara disahkan yang belum bermula pada hari ini. Acara yang sedang berlangsung dan ketersediaan tiket tidak disemak.",
        "cmtebCoverage": "CMTEB melaporkan pemanasan dan air panas mengikut sektor. Masa ialah anggaran. Utiliti lain dan alamat individu tidak disemak.",
        "until": "Sehingga",
        "reportedTime": "Waktu terbit mungkin berbeza daripada waktu kejadian.",
        "partial": "Sebahagian rekod sumber tidak dapat disahkan."
    },
    "vi": {
        "forecast": "Dự báo",
        "rain": "Lượng mưa",
        "wind": "Tốc độ gió theo giờ cao nhất (không tính gió giật)",
        "heating": "Sưởi và nước nóng",
        "sectors": "Khu vực",
        "cmteb": "Tra tên đường và tòa nhà trong danh sách CMTEB. Thời gian khôi phục là ước tính.",
        "lines": "Tuyến bị ảnh hưởng",
        "changes": "Thay đổi dịch vụ",
        "good": "Hoạt động bình thường lúc kiểm tra",
        "journey": "Hãy xác nhận tuyến và điểm dừng với đơn vị vận hành trước khi đi.",
        "free": "Vào cửa miễn phí",
        "reservation": "Đặt chỗ trước",
        "registration": "Phải đăng ký trước",
        "capacity": "Số chỗ có hạn",
        "from": "Từ",
        "admission": "Điều kiện vào cửa",
        "municipal": "Thông báo của chính quyền thành phố. Ngày công bố không xác nhận hiệu lực pháp lý hoặc việc thực hiện. Hãy xem quyết định gốc.",
        "transport": "Giao thông",
        "council": "Thông báo của thành phố",
        "utilities": "Gián đoạn dịch vụ thiết yếu",
        "emergency": "Cảnh báo khẩn cấp chính thức",
        "exchange": "Tỷ giá tham chiếu",
        "accommodation": "Giá và tình trạng chỗ ở",
        "opportunities": "Cơ hội và thời hạn tại địa phương",
        "disconnected": "Chưa kết nối nguồn",
        "tibCoverage": "Chỉ kiểm tra thông báo TIB trong ngày. Không bao gồm xe buýt EMT hay dịch vụ khác.",
        "arcubCoverage": "Chỉ có lịch ARCUB. Hãy xác nhận ngày, giờ và vé với đơn vị tổ chức.",
        "eventCoverage": "Chỉ kiểm tra sự kiện đã xác minh sẽ bắt đầu muộn hơn trong ngày. Không kiểm tra sự kiện đã bắt đầu hay tình trạng vé.",
        "cmtebCoverage": "CMTEB cung cấp tình hình sưởi và nước nóng theo khu vực. Thời gian là ước tính. Không kiểm tra tiện ích khác hoặc từng địa chỉ.",
        "until": "Đến",
        "reportedTime": "Giờ đăng có thể khác giờ xảy ra sự việc.",
        "partial": "Một số mục trong nguồn chưa thể xác minh."
    },
    "th": {
        "forecast": "พยากรณ์",
        "rain": "ปริมาณฝน",
        "wind": "ความเร็วลมรายชั่วโมงสูงสุด (ไม่รวมลมกระโชก)",
        "heating": "ระบบทำความร้อนและน้ำร้อน",
        "sectors": "เขต",
        "cmteb": "ตรวจสอบถนนและอาคารในรายชื่อของ CMTEB เวลาเปิดบริการอีกครั้งเป็นเพียงค่าประมาณ",
        "lines": "เส้นทางที่ได้รับผลกระทบ",
        "changes": "การเปลี่ยนแปลงบริการ",
        "good": "ให้บริการปกติ ณ เวลาตรวจสอบ",
        "journey": "ตรวจสอบสายและจุดจอดกับผู้ให้บริการก่อนเดินทาง",
        "free": "เข้าฟรี",
        "reservation": "จองล่วงหน้า",
        "registration": "ต้องลงทะเบียนล่วงหน้า",
        "capacity": "จำนวนที่นั่งจำกัด",
        "from": "ตั้งแต่เวลา",
        "admission": "เงื่อนไขการเข้าชม",
        "municipal": "ประกาศเทศบาล วันที่เผยแพร่ไม่ได้ยืนยันสถานะทางกฎหมายหรือการนำไปปฏิบัติ โปรดดูคำตัดสินต้นฉบับ",
        "transport": "การเดินทาง",
        "council": "ประกาศเทศบาล",
        "utilities": "สาธารณูปโภคขัดข้อง",
        "emergency": "คำเตือนฉุกเฉินอย่างเป็นทางการ",
        "exchange": "อัตราแลกเปลี่ยนอ้างอิง",
        "accommodation": "ราคาและห้องพักว่าง",
        "opportunities": "โอกาสและกำหนดเวลาท้องถิ่น",
        "disconnected": "ไม่มีแหล่งข้อมูลเชื่อมต่อ",
        "tibCoverage": "เฉพาะประกาศ TIB ของวันนี้ ไม่ครอบคลุมรถโดยสาร EMT หรือบริการอื่น",
        "arcubCoverage": "เฉพาะปฏิทิน ARCUB โปรดยืนยันวัน เวลา และตั๋วกับผู้จัด",
        "eventCoverage": "ตรวจสอบเฉพาะกิจกรรมที่จะเริ่มภายหลังในวันนี้ ไม่ตรวจสอบกิจกรรมที่เริ่มแล้วหรือจำนวนตั๋วที่เหลือ",
        "cmtebCoverage": "CMTEB รายงานระบบทำความร้อนและน้ำร้อนแยกตามเขต เวลาที่แจ้งเป็นค่าประมาณ ไม่ตรวจสอบสาธารณูปโภคอื่นหรือที่อยู่รายแห่ง",
        "until": "สิ้นสุด",
        "reportedTime": "เวลาเผยแพร่อาจต่างจากเวลาที่เกิดเหตุ",
        "partial": "ไม่สามารถยืนยันข้อมูลบางรายการจากแหล่งนี้ได้"
    },
    "sw": {
        "forecast": "Utabiri",
        "rain": "Mvua",
        "wind": "Kasi kubwa zaidi ya upepo kwa saa (bila kuvuma kwa ghafla)",
        "heating": "Mfumo wa kupasha joto na maji moto",
        "sectors": "Sekta",
        "cmteb": "Angalia mtaa na jengo lako kwenye orodha ya CMTEB. Nyakati za kurejesha huduma ni makadirio.",
        "lines": "Njia zilizoathiriwa",
        "changes": "Mabadiliko ya huduma",
        "good": "Huduma ilikuwa ya kawaida ilipokaguliwa",
        "journey": "Kabla ya kusafiri, thibitisha njia na kituo chako na mwendeshaji.",
        "free": "Kiingilio bila malipo",
        "reservation": "Kuhifadhi nafasi mapema",
        "registration": "Usajili wa mapema unahitajika",
        "capacity": "Nafasi ni chache",
        "from": "Kuanzia",
        "admission": "Masharti ya kuingia",
        "municipal": "Tangazo la halmashauri. Tarehe ya kuchapishwa haithibitishi hali ya kisheria au utekelezaji. Soma uamuzi wa awali.",
        "transport": "Usafiri",
        "council": "Matangazo ya halmashauri",
        "utilities": "Kukatika kwa huduma za msingi",
        "emergency": "Maonyo rasmi ya dharura",
        "exchange": "Viwango rejea vya ubadilishaji fedha",
        "accommodation": "Bei na upatikanaji wa malazi",
        "opportunities": "Fursa na tarehe za mwisho za eneo",
        "disconnected": "Hakuna chanzo kilichounganishwa",
        "tibCoverage": "Taarifa za leo za TIB pekee. Mabasi ya EMT na huduma nyingine hazijakaguliwa.",
        "arcubCoverage": "Ratiba ya ARCUB pekee. Thibitisha tarehe, saa na tiketi na mwandalizi.",
        "eventCoverage": "Ni matukio yaliyothibitishwa yanayoanza baadaye leo pekee. Matukio yaliyoanza na upatikanaji wa tiketi havijakaguliwa.",
        "cmtebCoverage": "CMTEB huripoti hali ya joto la majengo na maji moto kwa sekta. Saa ni makadirio. Huduma nyingine na anwani binafsi hazijakaguliwa.",
        "until": "Hadi",
        "reportedTime": "Muda wa kuchapishwa unaweza kutofautiana na muda wa tukio.",
        "partial": "Baadhi ya rekodi za chanzo hazikuweza kuthibitishwa."
    },
    "ta": {
        "forecast": "முன்னறிவிப்பு",
        "rain": "மழையளவு",
        "wind": "அதிகபட்ச மணிநேரக் காற்று வேகம் (திடீர் காற்று தவிர)",
        "heating": "வெப்பமூட்டல் மற்றும் வெந்நீர்",
        "sectors": "பகுதிகள்",
        "cmteb": "CMTEB பட்டியலில் உங்கள் தெருவையும் கட்டடத்தையும் சரிபாருங்கள். சேவை மீளும் நேரம் மதிப்பீடு மட்டுமே.",
        "lines": "பாதிக்கப்பட்ட வழித்தடங்கள்",
        "changes": "சேவை மாற்றங்கள்",
        "good": "சரிபார்த்தபோது இயல்பான சேவை",
        "journey": "பயணத்திற்கு முன் வழித்தடத்தையும் நிறுத்தத்தையும் இயக்குநரிடம் சரிபாருங்கள்.",
        "free": "இலவச அனுமதி",
        "reservation": "முன்பதிவு",
        "registration": "முன்பதிவு செய்ய வேண்டும்",
        "capacity": "இடங்கள் குறைவு",
        "from": "தொடக்க நேரம்",
        "admission": "நுழைவு நிபந்தனைகள்",
        "municipal": "நகராட்சி அறிவிப்பு. வெளியீட்டுத் தேதி சட்டநிலையையோ நடைமுறையாக்கத்தையோ உறுதிப்படுத்தவில்லை. மூல முடிவைச் சரிபாருங்கள்.",
        "transport": "போக்குவரத்து",
        "council": "நகராட்சி அறிவிப்புகள்",
        "utilities": "அடிப்படைச் சேவைத் தடைகள்",
        "emergency": "அதிகாரப்பூர்வ அவசர எச்சரிக்கைகள்",
        "exchange": "குறிப்பு நாணய மாற்று விகிதங்கள்",
        "accommodation": "தங்குமிடக் கட்டணம் மற்றும் கிடைக்கும் இடங்கள்",
        "opportunities": "உள்ளூர் வாய்ப்புகள் மற்றும் காலக்கெடுக்கள்",
        "disconnected": "தகவல் மூலம் இணைக்கப்படவில்லை",
        "tibCoverage": "இன்றைய TIB அறிவிப்புகள் மட்டுமே. EMT பேருந்துகளும் பிற சேவைகளும் சரிபார்ப்பில் இல்லை.",
        "arcubCoverage": "ARCUB அட்டவணை மட்டுமே. தேதி, நேரம், நுழைவுச்சீட்டை ஏற்பாட்டாளரிடம் உறுதிசெய்யுங்கள்.",
        "eventCoverage": "இன்று இனிமேல் தொடங்கும் சரிபார்க்கப்பட்ட நிகழ்வுகள் மட்டுமே. ஏற்கெனவே தொடங்கிய நிகழ்வுகளும் சீட்டு இருப்பும் சரிபார்க்கப்படுவதில்லை.",
        "cmtebCoverage": "CMTEB பகுதிவாரியாக வெப்பமூட்டல், வெந்நீர் நிலையை வழங்குகிறது. நேரங்கள் மதிப்பீடுகள். பிற சேவைகளும் தனிப்பட்ட முகவரிகளும் சரிபார்க்கப்படுவதில்லை.",
        "until": "முடிவு",
        "reportedTime": "வெளியீட்டு நேரம் நிகழ்வு நடந்த நேரத்திலிருந்து மாறலாம்.",
        "partial": "மூலத்தின் சில பதிவுகளைச் சரிபார்க்க முடியவில்லை."
    },
    "te": {
        "forecast": "అంచనా",
        "rain": "వర్షపాతం",
        "wind": "గంటవారీ గరిష్ఠ గాలి వేగం (ఒక్కసారిగా వీచే గాలులు మినహా)",
        "heating": "తాపన, వేడి నీరు",
        "sectors": "సెక్టార్లు",
        "cmteb": "CMTEB జాబితాలో మీ వీధి, భవనం చూడండి. సేవల పునరుద్ధరణ సమయాలు అంచనాలు.",
        "lines": "ప్రభావిత మార్గాలు",
        "changes": "సేవలో మార్పులు",
        "good": "తనిఖీ సమయంలో సాధారణ సేవ",
        "journey": "ప్రయాణానికి ముందు మీ మార్గం, స్టాప్‌ను నిర్వాహకుల వద్ద నిర్ధారించుకోండి.",
        "free": "ప్రవేశం ఉచితం",
        "reservation": "ముందస్తు రిజర్వేషన్",
        "registration": "ముందస్తు నమోదు తప్పనిసరి",
        "capacity": "పరిమిత స్థానాలు",
        "from": "ప్రారంభ సమయం",
        "admission": "ప్రవేశ నిబంధనలు",
        "municipal": "పురపాలక ప్రకటన. ప్రచురణ తేదీ చట్టపరమైన స్థితిని లేదా అమలును నిర్ధారించదు. అసలు నిర్ణయాన్ని చూడండి.",
        "transport": "రవాణా",
        "council": "పురపాలక ప్రకటనలు",
        "utilities": "మౌలిక సేవల అంతరాయాలు",
        "emergency": "అధికారిక అత్యవసర హెచ్చరికలు",
        "exchange": "సూచన మారకపు రేట్లు",
        "accommodation": "వసతి ధరలు, లభ్యత",
        "opportunities": "స్థానిక అవకాశాలు, గడువులు",
        "disconnected": "మూలం అనుసంధానించలేదు",
        "tibCoverage": "ఈరోజు TIB నోటీసులు మాత్రమే. EMT బస్సులు లేదా ఇతర సేవలు తనిఖీలో లేవు.",
        "arcubCoverage": "ARCUB కార్యక్రమ పట్టిక మాత్రమే. తేదీలు, సమయాలు, టికెట్లను నిర్వాహకుల వద్ద నిర్ధారించుకోండి.",
        "eventCoverage": "ఈరోజు ఇకపై ప్రారంభమయ్యే ధ్రువీకరించిన కార్యక్రమాలు మాత్రమే. ఇప్పటికే మొదలైనవాటినీ టికెట్ల లభ్యతనూ తనిఖీ చేయరు.",
        "cmtebCoverage": "CMTEB సెక్టార్లవారీగా తాపన, వేడి నీటి సమాచారం ఇస్తుంది. సమయాలు అంచనాలు. ఇతర సేవలు, వ్యక్తిగత చిరునామాలు తనిఖీలో లేవు.",
        "until": "ముగింపు",
        "reportedTime": "ప్రచురణ సమయం ఘటన జరిగిన సమయం కంటే వేరుగా ఉండవచ్చు.",
        "partial": "మూలంలోని కొన్ని నమోదులను ధ్రువీకరించలేకపోయాం."
    },
    "fil": {
        "forecast": "Pagtataya",
        "rain": "Pag-ulan",
        "wind": "Pinakamataas na bilis ng hangin sa orasang taya (hindi kasama ang bugso)",
        "heating": "Pagpapainit at mainit na tubig",
        "sectors": "Mga sektor",
        "cmteb": "Tingnan ang iyong kalye at gusali sa listahan ng CMTEB. Tantiya ang mga oras ng pagbabalik ng serbisyo.",
        "lines": "Mga apektadong linya",
        "changes": "Mga pagbabago sa serbisyo",
        "good": "Maayos ang serbisyo nang suriin",
        "journey": "Alamin sa operator ang iyong linya at hintuan bago bumiyahe.",
        "free": "Libreng pagpasok",
        "reservation": "Paunang reserbasyon",
        "registration": "Kailangang magparehistro nang maaga",
        "capacity": "Limitado ang puwesto",
        "from": "Simula",
        "admission": "Mga kondisyon sa pagpasok",
        "municipal": "Pahayag ng pamahalaang lungsod. Hindi pinatutunayan ng petsa ng paglalathala ang legal na katayuan o pagpapatupad. Tingnan ang orihinal na pasya.",
        "transport": "Transportasyon",
        "council": "Mga pahayag ng pamahalaang lungsod",
        "utilities": "Pagkaputol ng mga serbisyong pampubliko",
        "emergency": "Opisyal na mga babala sa emerhensiya",
        "exchange": "Mga batayang palitan ng salapi",
        "accommodation": "Presyo at pagkakaroon ng matutuluyan",
        "opportunities": "Mga lokal na pagkakataon at takdang petsa",
        "disconnected": "Walang nakakonektang sanggunian",
        "tibCoverage": "Mga abiso ng TIB para sa araw na ito lamang. Hindi kasama sa pagsusuri ang mga bus ng EMT o iba pang serbisyo.",
        "arcubCoverage": "Agenda ng ARCUB lamang. Kumpirmahin ang petsa, oras at tiket sa tagapag-organisa.",
        "eventCoverage": "Mga beripikadong kaganapang magsisimula pa lamang ngayong araw ang saklaw. Hindi sinusuri ang nagsimula na o ang natitirang tiket.",
        "cmtebCoverage": "Iniuulat ng CMTEB ang pagpainit at mainit na tubig ayon sa sektor. Tantiya ang mga oras. Hindi kasama ang ibang serbisyo o indibidwal na adres.",
        "until": "Hanggang",
        "reportedTime": "Maaaring magkaiba ang oras ng paglalathala at oras ng pangyayari.",
        "partial": "Hindi napatunayan ang ilang tala ng sanggunian."
    }
};
const LOCAL_NEWS_CATEGORIES = {
    transport: 'travel', education: 'education', city: 'housing', utilities: 'housing', safety: 'public-affairs',
    culture: 'culture', events: 'culture', economy: 'business', environment: 'environment',
};
/** Presentation color follows the existing validated local kind/topic, never inferred article geography. */
export function localCardCategory(card) {
    if (card.news)
        return LOCAL_NEWS_CATEGORIES[card.news.topic];
    switch (card.kind) {
        case 'forecast': return 'weather';
        case 'transport':
        case 'transport-notice': return 'travel';
        case 'utility-notice': return 'housing';
        case 'event': return 'culture';
        default: return 'public-affairs';
    }
}
/** Unknown event dates remain publisher listings, never today recommendations. */
export function localDiscoveryLabel(cards) {
    const undated = cards.find(card => card.kind === 'event' && card.context?.startsAt === null);
    return undated ? localCardLabel(undated) : 'Discover today';
}
/** An exact, reviewed rendering vocabulary. Unrecognised prices keep every original qualifier. */
export function admissionText(original, locale = 'en') {
    const value = original.trim().replace(/\.$/u, '');
    if (locale !== 'en') {
        const words = operational[locale];
        const terms = {
            'entrada libre con reserva previa (aforo limitado)': [words.free, words.reservation, words.capacity],
            'gratuito con reserva de entrada': [words.free, words.reservation],
            'actividad gratuita, entrada libre': [words.free],
            'entrada libre hasta completar aforo': [words.free, words.capacity],
            'actividad gratuita, inscripción previa': [words.free, words.registration],
            'gratuito': [words.free],
        };
        return terms[value.toLocaleLowerCase('es')]?.join(' · ') ?? words.admission + ' · ' + original;
    }
    const reviewed = {
        'entrada libre con reserva previa (aforo limitado)': 'Free admission with advance reservation. Capacity is limited.',
        'gratuito con reserva de entrada': 'Free admission with a ticket reservation.',
        'actividad gratuita, entrada libre': 'Free activity with open admission.',
        'entrada libre hasta completar aforo': 'Free admission, subject to capacity.',
        'actividad gratuita, inscripción previa': 'Free activity; advance registration is required.',
        'gratuito': 'Free admission.',
    };
    return reviewed[value.toLocaleLowerCase('es')] ?? `Admission terms from the organiser: ${original}`;
}
const clock = (at, city) => new Intl.DateTimeFormat('en-GB', { timeZone: city.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
const day = (at, city) => new Intl.DateTimeFormat('en-CA', { timeZone: city.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
function eventTime(at, city, now, from) {
    const date = day(Date.parse(at), city) === day(now, city) ? 'Today' : new Intl.DateTimeFormat('en-GB', { timeZone: city.timezone, day: 'numeric', month: 'long' }).format(new Date(at));
    return `${date} ${from ? 'from' : 'at'} ${clock(at, city)} (${city.name} time)`;
}
/** Condense only the known generated summary; unexpected source wording remains intact. */
function compactEventReading(card, city, locale) {
    const context = card.context;
    if (!context?.datePrecision || !context.startsAt || context.documentUrl !== card.sourceUrl)
        return null;
    const start = Date.parse(context.startsAt);
    const end = context.datePrecision === 'day' ? Date.parse(context.endsAt ?? '') - 1 : start;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || start % 60000 !== 0)
        return null;
    if (context.datePrecision === 'day' && (context.endsAt === undefined || (end + 1) % 60000 !== 0 || clock(context.startsAt, city) !== '00:00' || clock(context.endsAt, city) !== '00:00'))
        return null;
    const first = day(start, city);
    const last = day(end, city);
    const when = context.datePrecision === 'day'
        ? first + (first === last ? '' : ' to ' + last) + ' · dates only; check opening hours'
        : first + ' · ' + clock(context.startsAt, city) + ' (' + city.timezone + ')';
    if (context.when !== when
        || card.text !== `${context.place}. Published schedule: ${when}. Check the organiser for current admission and availability.`
        || context.action !== 'Check the organiser for opening hours, admission and any schedule changes.')
        return null;
    const formatLocale = locale === 'en' ? 'en-GB' : locale;
    const date = new Intl.DateTimeFormat(formatLocale, { timeZone: city.timezone, day: 'numeric', month: 'short', year: 'numeric' });
    let period = t(locale, 'localEventWhen', { date: date.formatRange(start, end) });
    if (context.datePrecision === 'minute') {
        const time = new Intl.DateTimeFormat(formatLocale, { timeZone: city.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(start);
        period += ' · ' + t(locale, 'localEventAt', { time });
    }
    const nextStep = t(locale, context.datePrecision === 'day' ? 'localEventDateOnly' : 'localEventConfirm');
    return { title: card.title, paragraphs: [context.place], period, nextStep };
}
const agendaMonths = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
/** Parse only the day/month forms used by ARCUB. An omitted year stays absent in every locale. */
function agendaDateLabel(source, locale) {
    if (locale === 'ro')
        return source;
    const match = /^(?:(\d{1,2})(?:\s+(\p{L}+))?(?:\s+(\d{4}))?\s*[-–—]\s*)?(\d{1,2})\s+(\p{L}+)(?:\s+(\d{4}))?$/iu.exec(source);
    if (!match || !match[4] || !match[5])
        return source;
    const formatted = (dayText, monthText, yearText) => {
        const dayNumber = Number(dayText), month = agendaMonths.indexOf(monthText.toLocaleLowerCase('ro'));
        // A leap-year anchor allows Feb 29 when no year was published; the formatter omits the year.
        const year = yearText ? Number(yearText) : 2000;
        if (month < 0 || dayNumber < 1 || dayNumber > 31 || year < 1000)
            return null;
        const date = new Date(Date.UTC(year, month, dayNumber));
        if (date.getUTCMonth() !== month)
            return null;
        return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { calendar: 'gregory', timeZone: 'UTC', day: 'numeric', month: 'long', ...(yearText ? { year: 'numeric' } : {}) }).format(date);
    };
    const last = formatted(match[4], match[5], match[6]);
    if (!last)
        return source;
    if (!match[1])
        return last;
    const first = formatted(match[1], match[2] ?? match[5], match[3]);
    return first ? first + ' – ' + last : source;
}
/** Translate DLKT's agenda wrapper only after matching the publisher, evidence URL and generated text.
 * Published dates retain their stated precision. No event start is inferred. */
function agendaEventReading(card, city, locale) {
    const context = card.context;
    if (card.publisher !== 'ARCUB' || !arcubPhotoSource(card.sourceUrl, { id: card.id, cityId: city.id }) ||
        !context || context.startsAt !== null || context.documentUrl !== 'https://arcub.ro/agenda' ||
        context.action !== 'Confirm the date, time and tickets with ARCUB.')
        return null;
    const venue = context.place === 'Venue not specified in the agenda' ? null : context.place;
    const expected = 'Listed on the ARCUB agenda: ' + context.when + '. ' + (venue ? 'Venue: ' + venue + '. ' : '') + 'Check the organiser for exact times and ticket availability.';
    if (card.text !== expected)
        return null;
    const date = agendaDateLabel(context.when, locale);
    return { title: card.title, paragraphs: venue ? [venue] : [], period: t(locale, 'localEventWhen', { date }), nextStep: t(locale, 'localEventDateOnly') };
}
const forecastMeasures = (text) => /^Hourly forecast temperatures (-?\d+(?:\.\d+)?)–(-?\d+(?:\.\d+)?) °C\. Total precipitation (\d+(?:\.\d+)?) mm over the six hourly periods\. Highest hourly wind-speed forecast (\d+(?:\.\d+)?) km\/h \(not gusts\)\.$/u.exec(text);
/** Localized display only; the checked forecast record is never rewritten. */
export function forecastPresentation(card, locale = 'en') {
    if (card.kind !== 'forecast')
        return null;
    const match = /^Hourly forecast temperatures (-?\d+(?:\.\d+)?)–(-?\d+(?:\.\d+)?) °C\./u.exec(card.text);
    if (!match)
        return null;
    const low = Number(match[1]), high = Number(match[2]);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low > high)
        return null;
    const formatter = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 });
    const temperature = (value) => formatter.formatToParts(value === 0 ? 0 : value)
        .map(part => part.type === 'minusSign' ? '−' : part.value).join('') + '\u00a0°C';
    const minimum = temperature(low), maximum = temperature(high);
    return { minimum, maximum, text: minimum === maximum ? minimum : minimum + ' … ' + maximum };
}
export function forecastRange(card, locale = 'en') { return forecastPresentation(card, locale)?.text ?? null; }
/** Exact generated vocabulary only; source evidence remains unchanged. */
function presentedForecast(card, locale) {
    const measure = forecastMeasures(card.text), range = forecastPresentation(card, locale);
    if (!measure || !range)
        return null;
    const rain = Number(measure[3]), wind = Number(measure[4]);
    if (!Number.isFinite(rain) || !Number.isFinite(wind))
        return null;
    const formatter = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 });
    return { range, precipitation: formatter.format(rain), wind: formatter.format(wind) };
}
function forecastReadingSummary(card, locale) {
    const measure = presentedForecast(card, locale);
    if (!measure)
        return null;
    const language = localeFromPreference(locale) ?? 'en';
    if (language !== 'en' && language !== 'ro') {
        const words = operational[language], hours = new Intl.NumberFormat(language, { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(6);
        return [words.forecast + ' · ' + measure.range.text, words.rain + ' · ' + measure.precipitation + '\u00a0mm / ' + hours,
            words.wind + ' · ' + measure.wind + '\u00a0km/h'].join(' / ');
    }
    return locale === 'ro'
        ? 'Temperaturi prognozate: ' + measure.range.text + '. Precipitatii estimate: ' + measure.precipitation + '\u00a0mm in sase ore. Viteza maxima orara a vantului: ' + measure.wind + '\u00a0km/h (fara rafale).'
        : 'Hourly forecast temperatures ' + measure.range.text + '. Total precipitation ' + measure.precipitation + '\u00a0mm over the six hourly periods. Highest hourly wind-speed forecast ' + measure.wind + '\u00a0km/h (not gusts).';
}
/** Condense only known generated measurements or identified operator sectors.
 * Unknown wording stays complete in the primary reading; the original record is never changed. */
export function localReadingPreview(card, city, locale = 'en') {
    const ro = locale === 'ro';
    const language = localeFromPreference(locale) ?? 'en', words = operational[language];
    if (card.kind === 'forecast') {
        const measure = presentedForecast(card, locale);
        if (!measure)
            return null;
        if (language !== 'en' && !ro) {
            const hours = new Intl.NumberFormat(language, { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(6);
            return words.forecast + ' · ' + measure.range.text + ' · ' + words.rain + ' ' + measure.precipitation + '\u00a0mm / ' + hours;
        }
        return ro ? 'Prognoza: ' + measure.range.text + ' · precipitatii ' + measure.precipitation + '\u00a0mm / 6 h.'
            : 'Forecast: ' + measure.range.text + ' · precipitation ' + measure.precipitation + '\u00a0mm / 6 h.';
    }
    if (card.kind === 'utility-notice' && city.id === '683506') {
        const sectors = card.id === 'bucharest:cmteb:overview' ? /sectors ([1-6](?:, [1-6])*)$/u.exec(card.context?.place ?? '')?.[1]
            : /^bucharest:cmteb:sector-([1-6])$/u.exec(card.id)?.[1];
        if (sectors) {
            if (language !== 'en' && !ro)
                return ['CMTEB', words.sectors, localizedSectors(sectors, language)].join(' · ');
            return ro ? 'CMTEB: anunturi pentru sectoarele ' + sectors + '.' : 'CMTEB: notices for sectors ' + sectors + '.';
        }
    }
    return null;
}
function localizedSectors(sectors, language) {
    const numbers = new Intl.NumberFormat(language);
    return new Intl.ListFormat(language, { type: 'conjunction', style: 'short' }).format(sectors.split(', ').map(value => numbers.format(Number(value))));
}
function tubeReading(card, language) {
    if (card.id !== 'tfl:2643743:tube-status' || card.publisher !== 'Transport for London' ||
        card.sourceUrl !== 'https://tfl.gov.uk/tube-dlr-overground/status/')
        return null;
    const words = operational[language], number = new Intl.NumberFormat(language);
    const disruptions = /^London Tube: service changes on (\d+) of (\d+) checked lines$/u.exec(card.title);
    const normal = /^TfL reports good service on (\d+) checked Tube lines$/u.exec(card.title);
    const suffix = '. Open source details for the operator’s complete notices.';
    if (disruptions && card.text.endsWith(suffix) && Number(disruptions[2]) === card.facts.length) {
        const ratio = number.format(Number(disruptions[1])) + ' / ' + number.format(card.facts.length);
        return { title: ['TfL', words.changes, ratio].join(' · '), paragraphs: [card.text.slice(0, -suffix.length)], period: null, nextStep: words.journey };
    }
    if (normal && Number(normal[1]) === card.facts.length && card.text === `All ${normal[1]} line entries in this source check report Good Service. This is the operator’s report, not a guarantee for a later journey.`) {
        return { title: ['TfL', words.good].join(' · '), paragraphs: [number.format(card.facts.length) + ' / ' + number.format(card.facts.length) + ' · ' + words.good], period: null, nextStep: words.journey };
    }
    return null;
}
const tibNoticeScope = {
    "en": "A TIB interurban bus notice explicitly naming Palma. This is not complete EMT, road, train or airport coverage. Missing notices do not establish normal service.",
    "ro": "Aviz TIB despre autobuzele interurbane care deservesc Palma. Nu sunt acoperite integral serviciile EMT, drumurile, trenurile sau aeroportul. Absenta avizelor nu confirma circulatia normala.",
    "fr": "Avis de TIB concernant une ligne de bus interurbaine qui dessert Palma. La couverture des services EMT, des routes, des trains et de l’aéroport est partielle. L’absence d’avis ne garantit pas un service normal.",
    "it": "Avviso TIB su un autobus extraurbano che serve Palma. La copertura di EMT, strade, treni e aeroporto non è completa. L’assenza di avvisi non garantisce un servizio regolare.",
    "es": "Aviso de TIB sobre un autobús interurbano que da servicio a Palma. La cobertura de EMT, carreteras, trenes y aeropuerto no es completa. La ausencia de avisos no garantiza que el servicio sea normal.",
    "pt": "Aviso da TIB sobre um autocarro interurbano que serve Palma. A cobertura da EMT, das estradas, dos comboios e do aeroporto não é completa. A ausência de avisos não garante o funcionamento normal.",
    "de": "TIB-Hinweis zu einer Überlandbusverbindung von oder nach Palma. EMT, Straßen, Bahn und Flughafen sind nicht vollständig erfasst. Fehlende Meldungen belegen keinen Normalbetrieb.",
    "nl": "TIB-melding over een streekbus van of naar Palma. EMT, wegen, treinen en de luchthaven vallen niet volledig onder deze controle. Geen meldingen betekent geen garantie op een normale dienstregeling.",
    "pl": "Komunikat TIB o autobusie międzymiastowym kursującym do lub z Palmy. Zakres nie obejmuje w pełni usług EMT, dróg, kolei ani lotniska. Brak komunikatów nie potwierdza normalnego kursowania.",
    "tr": "Palma’ya gelen veya Palma’dan giden bir şehirlerarası otobüse ilişkin TIB duyurusu. EMT, yollar, trenler ve havalimanı tam olarak kapsanmaz. Duyuru olmaması seferlerin normal olduğunu göstermez.",
    "ru": "Сообщение TIB о междугороднем автобусном маршруте в Пальму или из неё. Охват сети EMT, дорог, поездов и аэропорта неполный. Отсутствие сообщений не подтверждает, что движение идёт в обычном режиме.",
    "uk": "Повідомлення TIB про міжміський автобусний маршрут до Пальми або з неї. Охоплення мережі EMT, доріг, поїздів та аеропорту неповне. Відсутність повідомлень не підтверджує руху за звичайним розкладом.",
    "ar": "إشعار من TIB بشأن حافلة بين المدن تخدم بالما. لا تشمل المتابعة جميع خدمات EMT أو الطرق أو القطارات أو المطار. غياب الإشعارات لا يؤكد أن الخدمة تسير كالمعتاد.",
    "he": "הודעת TIB על קו אוטובוס בין־עירוני לפלמה או ממנה. הכיסוי של שירותי EMT, הכבישים, הרכבות ונמל התעופה אינו מלא. היעדר הודעות אינו מעיד שהשירות פועל כסדרו.",
    "fa": "اطلاعیهٔ TIB دربارهٔ اتوبوس بین‌شهری به مقصد یا از مبدأ پالما. این بررسی تمام خدمات EMT، جاده‌ها، قطارها یا فرودگاه را پوشش نمی‌دهد. نبود اطلاعیه به معنای عادی بودن خدمات نیست.",
    "ur": "پالما آنے یا وہاں سے جانے والی بین شہری بس کے بارے میں TIB کا نوٹس۔ اس جائزے میں EMT، سڑکوں، ریل اور ہوائی اڈے کی مکمل صورت حال شامل نہیں۔ نوٹس نہ ہونے سے معمول کی سروس کی تصدیق نہیں ہوتی۔",
    "hi": "पाल्मा आने या वहाँ से जाने वाली अंतरशहरी बस के बारे में TIB की सूचना। इसमें EMT, सड़कों, ट्रेनों और हवाई अड्डे की पूरी जानकारी शामिल नहीं है। सूचना न होने से सामान्य सेवा की पुष्टि नहीं होती।",
    "bn": "পালমায় আসা বা সেখান থেকে ছেড়ে যাওয়া আন্তঃনগর বাস সম্পর্কে TIB-এর বিজ্ঞপ্তি। এতে EMT, সড়ক, ট্রেন ও বিমানবন্দরের সম্পূর্ণ তথ্য নেই। বিজ্ঞপ্তি না থাকলেই যে পরিষেবা স্বাভাবিক, তা নিশ্চিত নয়।",
    "zh-Hans": "这是 TIB 关于往返帕尔马的城际巴士的通知。核查未全面涵盖 EMT 公交、道路、铁路或机场。没有通知不能证明服务正常。",
    "zh-Hant": "這是 TIB 關於往返帕爾馬的城際巴士公告。查核未完整涵蓋 EMT 公車、道路、鐵路或機場。沒有公告不能證明服務正常。",
    "ja": "パルマを発着する都市間バスについてのTIBの告知です。EMTバス、道路、鉄道、空港の情報をすべて網羅してはいません。告知がなくても通常運行とは限りません。",
    "ko": "팔마를 오가는 시외버스에 관한 TIB 공지입니다. EMT 버스, 도로, 철도 및 공항 정보가 모두 포함된 것은 아닙니다. 공지가 없어도 정상 운행이 확인된 것은 아닙니다.",
    "id": "Pemberitahuan TIB tentang bus antarkota yang melayani Palma. Cakupan layanan EMT, jalan, kereta, dan bandara tidak lengkap. Tidak adanya pemberitahuan tidak menjamin layanan berjalan normal.",
    "ms": "Notis TIB tentang bas antara bandar yang berkhidmat ke atau dari Palma. Liputan perkhidmatan EMT, jalan raya, kereta api dan lapangan terbang tidak menyeluruh. Ketiadaan notis tidak menjamin perkhidmatan berjalan seperti biasa.",
    "vi": "Thông báo của TIB về xe buýt liên tỉnh đến hoặc đi từ Palma. Phạm vi kiểm tra không bao quát toàn bộ dịch vụ EMT, đường bộ, tàu hỏa hoặc sân bay. Không có thông báo chưa đủ để kết luận dịch vụ hoạt động bình thường.",
    "th": "ประกาศของ TIB เกี่ยวกับรถโดยสารระหว่างเมืองที่เดินทางไปหรือออกจากปัลมา การตรวจสอบไม่ครอบคลุมบริการของ EMT ถนน รถไฟ และสนามบินทั้งหมด การไม่มีประกาศไม่ได้ยืนยันว่าบริการเป็นปกติ",
    "sw": "Taarifa ya TIB kuhusu basi la kati ya miji linalofika au kuondoka Palma. Huduma za EMT, barabara, treni na uwanja wa ndege hazijaangaliwa kikamilifu. Kukosekana kwa taarifa hakuthibitishi kuwa huduma zinaendelea kama kawaida.",
    "ta": "பால்மாவுக்கு வரும் அல்லது அங்கிருந்து செல்லும் நகரங்களுக்கு இடையேயான பேருந்து குறித்த TIB அறிவிப்பு. EMT சேவைகள், சாலைகள், ரயில்கள் மற்றும் விமான நிலையம் முழுமையாகச் சரிபார்க்கப்படவில்லை. அறிவிப்புகள் இல்லாததால் சேவை வழக்கம்போல் இயங்குகிறது என்று உறுதியாகக் கூற முடியாது.",
    "te": "పాల్మాకు వచ్చే లేదా అక్కడి నుంచి వెళ్లే అంతరనగర బస్సు గురించి TIB ప్రకటన. ఈ తనిఖీ EMT సేవలు, రహదారులు, రైళ్లు, విమానాశ్రయం గురించి పూర్తి సమాచారం ఇవ్వదు. ప్రకటనలు లేకపోవడం సాధారణ సేవలకు నిర్ధారణ కాదు.",
    "fil": "Abiso ng TIB tungkol sa bus na bumibiyahe sa pagitan ng mga lungsod papunta o mula sa Palma. Hindi kumpleto ang saklaw para sa EMT, kalsada, tren at paliparan. Hindi garantiya ng normal na serbisyo ang kawalan ng abiso."
};
const tibNoticeReason = {
    "en": "The operator identifies a change to a service entering or leaving your selected city today.",
    "ro": "Operatorul anunta pentru astazi o modificare pe o cursa care intra in Palma sau iese din oras.",
    "fr": "L’opérateur signale aujourd’hui un changement sur une ligne à destination ou au départ de Palma.",
    "it": "L’operatore segnala per oggi una modifica a un collegamento in arrivo a Palma o in partenza dalla città.",
    "es": "El operador anuncia para hoy un cambio en un servicio con llegada o salida de Palma.",
    "pt": "O operador anuncia para hoje uma alteração num serviço com destino a Palma ou com partida da cidade.",
    "de": "Der Betreiber meldet für heute eine Änderung bei einer Verbindung von oder nach Palma.",
    "nl": "De vervoerder meldt voor vandaag een wijziging op een verbinding van of naar Palma.",
    "pl": "Przewoźnik informuje o zmianie dotyczącej dzisiejszego połączenia do lub z Palmy.",
    "tr": "İşletmeci, bugün Palma’ya gelen veya Palma’dan kalkan bir seferde değişiklik olduğunu bildiriyor.",
    "ru": "Перевозчик сообщает об изменении на сегодня на маршруте в Пальму или из неё.",
    "uk": "Перевізник повідомляє про зміну на сьогодні на маршруті до Пальми або з неї.",
    "ar": "أعلن المشغّل عن تغيير اليوم في خدمة متجهة إلى بالما أو منطلقة منها.",
    "he": "המפעיל מדווח על שינוי היום בקו שמגיע לפלמה או יוצא ממנה.",
    "fa": "بهره‌بردار برای امروز تغییری در یکی از سرویس‌های ورودی یا خروجی پالما اعلام کرده است.",
    "ur": "آپریٹر نے آج پالما آنے یا وہاں سے روانہ ہونے والی ایک سروس میں تبدیلی کی اطلاع دی ہے۔",
    "hi": "संचालक ने आज पाल्मा आने या वहाँ से जाने वाली एक सेवा में बदलाव की सूचना दी है।",
    "bn": "পরিবহন সংস্থা জানিয়েছে, আজ পালমায় আসা বা সেখান থেকে ছেড়ে যাওয়া একটি পরিষেবায় পরিবর্তন হয়েছে।",
    "zh-Hans": "运营方通报，今天有一条驶入或驶离帕尔马的线路出现变更。",
    "zh-Hant": "營運單位公告，今天有一條駛入或駛離帕爾馬的路線有所變更。",
    "ja": "運行事業者は本日、パルマに到着する便またはパルマを出発する便に変更があると発表しています。",
    "ko": "운영사는 오늘 팔마에 도착하거나 팔마에서 출발하는 노선에 변경이 있다고 알렸습니다.",
    "id": "Operator mengumumkan perubahan hari ini pada layanan menuju atau meninggalkan Palma.",
    "ms": "Pengendali memaklumkan perubahan hari ini pada perkhidmatan yang menuju ke atau berlepas dari Palma.",
    "vi": "Đơn vị vận hành thông báo hôm nay có thay đổi trên một tuyến đến hoặc đi từ Palma.",
    "th": "ผู้ให้บริการแจ้งว่าวันนี้มีการเปลี่ยนแปลงบริการในเส้นทางที่เดินทางเข้าหรือออกจากปัลมา",
    "sw": "Mwendeshaji ametangaza mabadiliko ya leo kwa huduma inayoingia au kutoka Palma.",
    "ta": "இன்று பால்மாவுக்கு வரும் அல்லது அங்கிருந்து புறப்படும் ஒரு சேவையில் மாற்றம் உள்ளதாக இயக்குநிறுவனம் அறிவித்துள்ளது.",
    "te": "ఈరోజు పాల్మాకు వచ్చే లేదా అక్కడి నుంచి బయలుదేరే ఒక సర్వీసులో మార్పు ఉందని నిర్వాహక సంస్థ తెలిపింది.",
    "fil": "Iniulat ng operator na may pagbabago ngayong araw sa isang biyaheng papunta o mula sa Palma."
};
export function transportNoticeReason(reason, locale) {
    return reason === tibNoticeReason.en ? tibNoticeReason[locale] : reason;
}
/** Retain unrecognized source qualifiers verbatim. */
export function transportNoticeBoundary(card, locale) {
    return card.kind === 'transport-notice' && card.boundary === tibNoticeScope.en ? tibNoticeScope[locale] : card.boundary;
}
/** Presentation never changes the source record, its timing, saved signature or evidence. */
export function localReading(card, city, now, locale = 'en') {
    const language = localeFromPreference(locale) ?? 'en', words = operational[language];
    if (language !== 'en' && language !== 'ro' && card.kind === 'forecast') {
        const interval = new Intl.DateTimeFormat(language, { timeZone: city.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
        return { title: words.forecast + ' · ' + (city.id === '683506' ? t(language, 'bucharestName') : city.name), paragraphs: [forecastReadingSummary(card, language) ?? card.text],
            period: interval.formatRange(Date.parse(card.validFrom), Date.parse(card.validTo)), nextStep: null };
    }
    if (language !== 'en' && language !== 'ro' && card.kind === 'utility-notice' && city.id === '683506') {
        const sectors = card.id === 'bucharest:cmteb:overview' ? /sectors ([1-6](?:, [1-6])*)$/u.exec(card.context?.place ?? '')?.[1] : /^bucharest:cmteb:sector-([1-6])$/u.exec(card.id)?.[1];
        if (sectors)
            return { title: words.heating + ' · ' + t(language, 'bucharestName'), paragraphs: [['CMTEB', words.sectors, localizedSectors(sectors, language)].join(' · ')], period: null, nextStep: words.cmteb };
    }
    if (locale === 'ro' && card.kind === 'forecast') {
        const cityName = city.id === '683506' ? 'Bucuresti' : city.name;
        const summary = forecastReadingSummary(card, locale) ?? card.text;
        const date = new Intl.DateTimeFormat('ro-RO', { timeZone: city.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        return { title: 'Vremea in ' + cityName, paragraphs: [summary], period: date.format(new Date(card.validFrom)) + ' – ' + date.format(new Date(card.validTo)) + ' (ora locala)', nextStep: null };
    }
    if (locale === 'ro' && card.kind === 'utility-notice' && city.id === '683506') {
        const overview = card.id === 'bucharest:cmteb:overview', sectors = overview ? /sectors ([1-6](?:, [1-6])*)$/u.exec(card.context?.place ?? '')?.[1] : undefined;
        const sector = overview ? sectors : card.id.startsWith('bucharest:cmteb:sector-') ? card.id.slice(-1) : undefined;
        if (sector)
            return { title: (overview ? 'Situatia incalzirii si apei calde in ' : 'Termoficare si apa calda in ') + (city.id === '683506' ? 'Bucuresti' : city.name),
                paragraphs: [`Lista oficiala CMTEB include interventii sau intreruperi ale incalzirii ori apei calde pentru sectorul sau sectoarele ${sector}. Consulta documentul operatorului pentru strazile afectate si orele estimate.`],
                period: null, nextStep: 'Verifica strada si imobilul in lista oficiala CMTEB.' };
    }
    if (card.kind === 'local-news' && card.news) {
        const date = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { timeZone: city.timezone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
        return { title: card.title, paragraphs: card.news.summary ? [card.news.summary] : [], period: t(language, 'published') + ' ' + date.format(Date.parse(card.news.publishedAt)), nextStep: null };
    }
    if (card.kind === 'event' && card.context?.datePrecision) {
        return compactEventReading(card, city, language) ?? { title: card.title, paragraphs: [card.text], period: card.context.when, nextStep: card.context.action };
    }
    if (card.kind === 'event' && card.context?.startsAt === null) {
        const listing = agendaEventReading(card, city, language);
        if (listing)
            return listing;
    }
    if (card.kind === 'event' && card.context?.startsAt) {
        const prefix = 'Listed admission terms: ', terms = card.facts.find(f => f.startsWith(prefix))?.slice(prefix.length);
        if (terms && language !== 'en') {
            const at = Date.parse(card.context.startsAt), from = /· a partir de las /iu.test(card.context.when);
            const date = day(at, city) === day(now, city) ? t(language, 'navToday') : new Intl.DateTimeFormat(language, { timeZone: city.timezone, day: 'numeric', month: 'long' }).format(at);
            const time = new Intl.DateTimeFormat(language, { timeZone: city.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' }).format(at);
            return { title: card.title, paragraphs: [[date, from ? words.from + ' ' + time : time, card.context.place].join(' · '), admissionText(terms, language)], period: null, nextStep: t(language, 'localEventConfirm') };
        }
        if (terms)
            return { title: card.title, paragraphs: [`${eventTime(card.context.startsAt, city, now, /· a partir de las /iu.test(card.context.when))} at ${card.context.place}.`, admissionText(terms)], period: null, nextStep: 'Check available places with the organiser before you go.' };
    }
    if (card.kind === 'transport-notice' && card.facts[2]) {
        if (language !== 'en') {
            const lines = card.facts[1]?.match(/^Affected lines: (.+)$/u)?.[1];
            const text = lines && card.text === `TIB reports a change affecting ${lines} and access to Palma. Check the operator notice for affected stops and directions.`
                ? ['Palma', words.changes, words.lines, lines].join(' · ') : card.text;
            const end = /^(\d{4}-\d\d-\d\d) · operator end time (\d{1,2}):(\d\d) \(Europe\/Madrid\)$/u.exec(card.context?.when ?? '');
            const endAt = end ? new Date(end[1] + 'T' + end[2].padStart(2, '0') + ':' + end[3] + ':00Z') : null;
            // The operator already supplied local wall time. UTC here preserves those fields without applying a second offset.
            const period = endAt && Number.isFinite(endAt.getTime()) ? words.until + ' · ' + new Intl.DateTimeFormat(language, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(endAt) + ' (Europe/Madrid)' : card.context?.when ?? null;
            return { title: card.title, paragraphs: [text, t(language, 'sourceDetails') + ' · ' + card.facts[2]], period, nextStep: words.journey };
        }
        return { title: card.title, paragraphs: [card.text, `Operator notice (original wording): ${card.facts[2]}`], period: card.context?.when ?? null, nextStep: card.context?.action ?? null };
    }
    if (card.kind === 'municipal-news' && card.context) {
        if (language !== 'en') {
            const date = new Intl.DateTimeFormat(language, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(Date.parse(card.context.sourceDate + 'T12:00:00Z'));
            return { title: card.title, paragraphs: [words.municipal], period: [t(language, 'published'), date, card.publisher].join(' · '), nextStep: null };
        }
        const published = new Intl.DateTimeFormat('en-GB', { timeZone: city.timezone, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${card.context.sourceDate}T12:00:00Z`));
        return { title: card.title, paragraphs: [`Published ${published} by ${card.publisher}. The checked card contains the publisher's headline and date; the complete announcement is available at the official source.`, card.boundary], period: null, nextStep: card.context.action };
    }
    if (card.kind === 'transport' && language !== 'en') {
        const reading = tubeReading(card, language);
        if (reading)
            return reading;
    }
    if (card.kind === 'forecast') {
        const interval = new Intl.DateTimeFormat('en-GB', { timeZone: city.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        return { title: `Weather in ${city.name}`, paragraphs: [forecastReadingSummary(card, locale) ?? card.text], period: `${interval.format(new Date(card.validFrom))} to ${interval.format(new Date(card.validTo))} (${city.name} time)`, nextStep: null };
    }
    return { title: card.title, paragraphs: [card.text], period: card.context?.when ?? null, nextStep: card.context?.action ?? null };
}
const domainName = { weather: 'Weather', transport: 'Transport', administration: 'Council announcements', events: 'Events', utilities: 'utility interruptions', 'emergency-alerts': 'official emergency warnings', exchange: 'currency reference rates', accommodation: 'accommodation prices and availability', opportunities: 'local opportunities and deadlines' };
function coverageDomain(domain, locale) {
    if (locale === 'en')
        return domainName[domain];
    if (domain === 'weather')
        return categoryLabel(locale, 'weather');
    if (domain === 'events')
        return t(locale, 'localEventLabel');
    return operational[locale][domain === 'administration' ? 'council' : domain === 'emergency-alerts' ? 'emergency' : domain];
}
/** Explain missing records without treating an empty or expired check as an all-clear. */
export function localCoverageReading(snapshot, now, locale = 'en') {
    const words = operational[locale];
    const copy = (english, translation) => locale === 'en' ? english : translation;
    const stale = () => t(locale, 'homeLocalCheckExpired') + ' ' + t(locale, 'refreshHint');
    const current = snapshot.cards.filter(card => Date.parse(card.validTo) > now);
    const kinds = { transport: 'transport-notice', events: 'event', administration: 'municipal-news', utilities: 'utility-notice' };
    const result = [];
    if (snapshot.newsSources) {
        if (!snapshot.newsSources.length)
            result.push({ domain: null, text: copy('Local reporting sources are not connected for ' + snapshot.city.name + '. Other available local information remains labelled by its source.', [snapshot.city.name, t(locale, 'localNewsLabel'), words.disconnected].join(' · ')), sourceUrl: null });
        for (const source of snapshot.newsSources) {
            const expired = source.checkedAt !== null && Date.parse(source.checkedAt) + 300000 <= now;
            const text = source.state === 'unavailable' ? copy(source.publisher + ' could not be checked.', source.publisher + ' · ' + t(locale, 'homeLocalCheckUnavailable')) :
                expired ? copy('The ' + source.publisher + ' check has expired. Refresh for current local reporting.', source.publisher + ' · ' + stale()) :
                    copy(source.count + ' local reports from ' + source.publisher + '. Publication time is shown on each card; it is not the time the event happened.', [source.publisher, t(locale, 'localNewsLabel'), new Intl.NumberFormat(locale).format(source.count), words.reportedTime].join(' · '));
            result.push({ domain: null, text, sourceUrl: source.feedUrl });
        }
    }
    for (const item of snapshot.coverage ?? []) {
        if (item.domain !== 'transport' && item.domain !== 'events' && item.domain !== 'administration' && item.domain !== 'utilities')
            continue;
        if (item.state === 'not-covered')
            continue;
        const kind = kinds[item.domain], hasCurrent = current.some(card => card.kind === kind), expired = snapshot.cards.some(card => card.kind === kind && Date.parse(card.validTo) <= now);
        if (item.domain === 'utilities') {
            const knownScope = item.note === 'CMTEB public heating and hot-water status, summarised by sector. Estimates are not confirmed restoration times. Your address is not known; water, electricity and other utilities are not covered.';
            const note = item.state === 'unavailable' ? copy('Heating and hot-water status could not be checked. Missing information is not an all-clear.', words.heating + ' · ' + t(locale, 'homeLocalUnverifiedCoverage')) :
                (expired && !hasCurrent || item.checkedAt !== null && Date.parse(item.checkedAt) + 300000 <= now) ? copy('The heating and hot-water check has expired. Refresh or check CMTEB before relying on it.', 'CMTEB · ' + stale()) :
                    knownScope ? copy(item.note, words.cmtebCoverage) : item.note;
            result.push({ domain: item.domain, text: note, sourceUrl: item.sourceUrl });
            continue;
        }
        const arcub = item.domain === 'events' && snapshot.city.id === '683506' && item.sourceUrl === 'https://arcub.ro/agenda';
        let text = null;
        const label = coverageDomain(item.domain, locale);
        if (item.state === 'unavailable')
            text = copy(`${domainName[item.domain]} could not be verified. Missing information does not mean nothing is happening.`, label + ' · ' + t(locale, 'homeLocalUnverifiedCoverage'));
        else if ((expired && !hasCurrent) || (item.checkedAt !== null && Date.parse(item.checkedAt) + 300000 <= now))
            text = copy(`The last ${domainName[item.domain].toLowerCase()} check has expired. Refresh local or check the official source before relying on it.`, label + ' · ' + stale());
        else if (!hasCurrent) {
            const empty = label + ' · ' + t(locale, 'homeLocalEmptyAll');
            text = item.domain === 'transport' ? copy('No verified TIB notice with a current same-day schedule is shown. EMT buses and other transport are not covered; check your operator before travelling.', empty + ' ' + words.tibCoverage) :
                item.domain === 'events' ? (arcub ? copy('No current ARCUB agenda entry is shown. Check the organiser for dates, exact times and tickets.', empty + ' ' + words.arcubCoverage) : copy('No verified event with a start time still ahead today is shown. Events already started and ticket availability are not checked.', empty + ' ' + words.eventCoverage)) :
                    copy('No recent council announcement was verified for this view.', empty);
        }
        if (item.state === 'partial') {
            const partial = arcub ? copy('Coverage is limited to the ARCUB agenda; this is not a complete Bucharest events calendar. Confirm dates, times and tickets with the organiser.', t(locale, 'partialCoverage') + (text?.includes(words.arcubCoverage) ? '' : ' · ' + words.arcubCoverage)) :
                copy('Some source records could not be verified; the cards contain only the accepted records.', t(locale, 'partialCoverage') + ' · ' + words.partial);
            text = (text ? text + ' ' : '') + partial;
        }
        if (text)
            result.push({ domain: item.domain, text, sourceUrl: item.sourceUrl });
    }
    const missing = (snapshot.coverage ?? []).filter(item => item.state === 'not-covered').map(item => coverageDomain(item.domain, locale));
    if (missing.length)
        result.push({ domain: null, text: copy('Not connected for this city: ' + missing.join(', ') + '.', words.disconnected + ' · ' + new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(missing)), sourceUrl: null });
    return result;
}
