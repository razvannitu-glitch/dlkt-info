import type {Locale} from '../i18n/catalog.js';

type DeviceCopy = readonly [enable: string, disable: string, active: string, denied: string, install: string, unsupported: string, retry: string, notification: string];

export const devicePushCopy: Readonly<Record<Locale, DeviceCopy>> = {
  en: ['Notify me on this device','Turn off on this device','Notifications are on for this device.','Allow notifications in your device settings.','In Safari, tap Share, then Add to Home Screen. Open DLKT from its icon.','Phone notifications are unavailable here.','Try again','You have a reminder. Open your Wallet.'],
  ro: ['Anunta-ma pe acest dispozitiv','Opreste pe acest dispozitiv','Notificarile sunt active pe acest dispozitiv.','Permite notificarile din setarile dispozitivului.','Safari → Partajeaza → Adauga la ecranul principal. Apoi deschide DLKT din pictograma.','Notificarile pe dispozitiv sunt indisponibile aici.','Incearca din nou','Ai ceva de urmarit. Deschide Info Wallet.'],
  fr: ['Me notifier sur cet appareil','Désactiver sur cet appareil','Les notifications sont activées sur cet appareil.','Autorisez les notifications dans les réglages de votre appareil.','Dans Safari, touchez Partager puis Sur l’écran d’accueil. Ouvrez DLKT depuis son icône.','Les notifications sur cet appareil sont indisponibles ici.','Réessayer','Vous avez un rappel. Ouvrez votre Wallet.'],
  es: ['Avisarme en este dispositivo','Desactivar en este dispositivo','Las notificaciones están activadas en este dispositivo.','Permite las notificaciones en los ajustes del dispositivo.','En Safari, toca Compartir y luego Añadir a la pantalla de inicio. Abre DLKT desde su icono.','Aquí no se pueden recibir notificaciones en el dispositivo.','Reintentar','Tienes un recordatorio. Abre tu Wallet.'],
  pt: ['Notificar neste dispositivo','Desativar neste dispositivo','As notificações estão ativas neste dispositivo.','Permita notificações nas definições do dispositivo.','No Safari, toque em Partilhar e depois em Adicionar ao ecrã principal. Abra a DLKT pelo ícone.','As notificações no dispositivo estão indisponíveis aqui.','Tentar novamente','Tem um lembrete. Abra a sua Wallet.'],
  de: ['Auf diesem Gerät benachrichtigen','Auf diesem Gerät ausschalten','Benachrichtigungen sind auf diesem Gerät aktiv.','Erlaube Mitteilungen in den Geräteeinstellungen.','Tippe in Safari auf Teilen und dann auf Zum Home-Bildschirm. Öffne DLKT über das Symbol.','Gerätebenachrichtigungen sind hier nicht verfügbar.','Erneut versuchen','Du hast eine Erinnerung. Öffne dein Wallet.'],
  it: ['Avvisami su questo dispositivo','Disattiva su questo dispositivo','Le notifiche sono attive su questo dispositivo.','Consenti le notifiche nelle impostazioni del dispositivo.','In Safari tocca Condividi, poi Aggiungi alla schermata Home. Apri DLKT dalla sua icona.','Le notifiche sul dispositivo non sono disponibili qui.','Riprova','Hai un promemoria. Apri il tuo Wallet.'],
  nl: ['Meldingen op dit apparaat aanzetten','Uitzetten op dit apparaat','Meldingen staan aan op dit apparaat.','Sta meldingen toe in de apparaatinstellingen.','Tik in Safari op Delen en daarna op Zet op beginscherm. Open DLKT via het icoon.','Apparaatmeldingen zijn hier niet beschikbaar.','Opnieuw proberen','Je hebt een herinnering. Open je Wallet.'],
  pl: ['Powiadamiaj na tym urządzeniu','Wyłącz na tym urządzeniu','Powiadomienia są włączone na tym urządzeniu.','Zezwól na powiadomienia w ustawieniach urządzenia.','W Safari wybierz Udostępnij, a następnie Do ekranu początkowego. Otwórz DLKT za pomocą ikony.','Powiadomienia na urządzeniu są tutaj niedostępne.','Spróbuj ponownie','Masz przypomnienie. Otwórz Wallet.'],
  tr: ['Bu cihazda bana bildir','Bu cihazda kapat','Bu cihazda bildirimler açık.','Cihaz ayarlarında bildirimlere izin ver.','Safari’de Paylaş ve ardından Ana Ekrana Ekle’ye dokun. DLKT’yi simgesinden aç.','Burada cihaz bildirimleri kullanılamıyor.','Tekrar dene','Bir hatırlatman var. Wallet’ı aç.'],
  ru: ['Уведомлять на этом устройстве','Отключить на этом устройстве','Уведомления на этом устройстве включены.','Разрешите уведомления в настройках устройства.','В Safari нажмите «Поделиться», затем «На экран Домой». Откройте DLKT с помощью значка.','Здесь уведомления на устройстве недоступны.','Повторить','У вас есть напоминание. Откройте Wallet.'],
  uk: ['Сповіщати на цьому пристрої','Вимкнути на цьому пристрої','Сповіщення на цьому пристрої ввімкнено.','Дозвольте сповіщення в налаштуваннях пристрою.','У Safari натисніть «Поширити», а потім «На початковий екран». Відкрийте DLKT за допомогою іконки.','Сповіщення на пристрої тут недоступні.','Спробувати ще раз','У вас є нагадування. Відкрийте Wallet.'],
  ar: ['أبلغني على هذا الجهاز','إيقاف الإشعارات على هذا الجهاز','الإشعارات مفعلة على هذا الجهاز.','اسمح بالإشعارات في إعدادات الجهاز.','في Safari اضغط على مشاركة ثم إضافة إلى الشاشة الرئيسية. افتح DLKT من الأيقونة.','إشعارات الجهاز غير متاحة هنا.','أعد المحاولة','لديك تذكير. افتح Wallet.'],
  he: ['קבלת התראות במכשיר הזה','כיבוי התראות במכשיר הזה','ההתראות מופעלות במכשיר הזה.','יש לאפשר התראות בהגדרות המכשיר.','ב‑Safari יש ללחוץ על שיתוף ואז על הוספה למסך הבית. יש לפתוח את DLKT מהסמל.','התראות למכשיר אינן זמינות כאן.','ניסיון נוסף','יש לך תזכורת. אפשר לפתוח את Wallet.'],
  fa: ['اعلان در این دستگاه','خاموش کردن در این دستگاه','اعلان‌ها در این دستگاه روشن است.','در تنظیمات دستگاه به اعلان‌ها اجازه دهید.','در Safari روی اشتراک‌گذاری و سپس افزودن به صفحه اصلی بزنید. DLKT را از نمادش باز کنید.','اعلان‌های دستگاه در اینجا در دسترس نیست.','تلاش دوباره','یک یادآوری دارید. Wallet را باز کنید.'],
  ur: ['اس آلے پر اطلاع دیں','اس آلے پر بند کریں','اس آلے پر اطلاعات فعال ہیں۔','آلے کی ترتیبات میں اطلاعات کی اجازت دیں۔','Safari میں شیئر پر ٹیپ کریں، پھر ہوم اسکرین پر شامل کریں۔ DLKT کو اس کے آئیکن سے کھولیں۔','یہاں آلے کی اطلاعات دستیاب نہیں ہیں۔','دوبارہ کوشش کریں','آپ کے لیے ایک یاددہانی ہے۔ Wallet کھولیں۔'],
  hi: ['इस डिवाइस पर सूचना दें','इस डिवाइस पर बंद करें','इस डिवाइस पर सूचनाएं चालू हैं।','डिवाइस की सेटिंग में सूचनाओं की अनुमति दें।','Safari में शेयर पर टैप करें और फिर होम स्क्रीन पर जोड़ें। DLKT को उसके आइकन से खोलें।','यहां डिवाइस पर सूचनाएं उपलब्ध नहीं हैं।','फिर कोशिश करें','आपके लिए एक रिमाइंडर है। Wallet खोलें।'],
  bn: ['এই ডিভাইসে বিজ্ঞপ্তি দিন','এই ডিভাইসে বন্ধ করুন','এই ডিভাইসে বিজ্ঞপ্তি চালু আছে।','ডিভাইসের সেটিংসে বিজ্ঞপ্তির অনুমতি দিন।','Safari-তে শেয়ার, তারপর হোম স্ক্রিনে যোগ করুন চাপুন। DLKT আইকন থেকে খুলুন।','এখানে ডিভাইসের বিজ্ঞপ্তি পাওয়া যায় না।','আবার চেষ্টা করুন','আপনার জন্য একটি রিমাইন্ডার আছে। Wallet খুলুন।'],
  'zh-Hans': ['在此设备上提醒我','在此设备上关闭','此设备已开启通知。','请在设备设置中允许通知。','在 Safari 中轻点“共享”，然后选择“添加到主屏幕”。从图标打开 DLKT。','这里不支持设备通知。','重试','你有一条提醒。请打开 Wallet。'],
  'zh-Hant': ['在此裝置上提醒我','在此裝置上關閉','此裝置已開啟通知。','請在裝置設定中允許通知。','在 Safari 中點選「分享」，再選「加入主畫面」。從圖像開啟 DLKT。','此處不支援裝置通知。','重試','你有一則提醒。請開啟 Wallet。'],
  ja: ['この端末で通知を受け取る','この端末の通知を停止','この端末の通知はオンです。','端末の設定で通知を許可してください。','Safariで「共有」から「ホーム画面に追加」を選び、アイコンからDLKTを開いてください。','ここでは端末通知を利用できません。','もう一度試す','リマインダーがあります。Walletを開いてください。'],
  ko: ['이 기기에서 알림 받기','이 기기에서 끄기','이 기기의 알림이 켜져 있습니다.','기기 설정에서 알림을 허용하세요.','Safari에서 공유, 홈 화면에 추가를 차례로 누른 뒤 아이콘에서 DLKT를 여세요.','여기에서는 기기 알림을 사용할 수 없습니다.','다시 시도','확인할 알림이 있습니다. Wallet을 여세요.'],
  id: ['Beri tahu saya di perangkat ini','Matikan di perangkat ini','Notifikasi aktif di perangkat ini.','Izinkan notifikasi di pengaturan perangkat.','Di Safari, ketuk Bagikan, lalu Tambah ke Layar Utama. Buka DLKT dari ikonnya.','Notifikasi perangkat tidak tersedia di sini.','Coba lagi','Ada pengingat untuk Anda. Buka Wallet.'],
  ms: ['Maklumkan pada peranti ini','Matikan pada peranti ini','Pemberitahuan aktif pada peranti ini.','Benarkan pemberitahuan dalam tetapan peranti.','Dalam Safari, ketik Kongsi, kemudian Tambah ke Skrin Utama. Buka DLKT melalui ikonnya.','Pemberitahuan peranti tidak tersedia di sini.','Cuba lagi','Anda mempunyai peringatan. Buka Wallet.'],
  vi: ['Thông báo trên thiết bị này','Tắt trên thiết bị này','Thông báo đang bật trên thiết bị này.','Hãy cho phép thông báo trong phần cài đặt thiết bị.','Trong Safari, chạm Chia sẻ, rồi chọn Thêm vào màn hình chính. Mở DLKT từ biểu tượng.','Không thể nhận thông báo thiết bị tại đây.','Thử lại','Bạn có lời nhắc. Hãy mở Wallet.'],
  th: ['แจ้งเตือนบนอุปกรณ์นี้','ปิดบนอุปกรณ์นี้','เปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว','อนุญาตการแจ้งเตือนในการตั้งค่าอุปกรณ์','ใน Safari ให้แตะแชร์ แล้วเลือกเพิ่มไปยังหน้าจอโฮม จากนั้นเปิด DLKT จากไอคอน','ไม่รองรับการแจ้งเตือนบนอุปกรณ์ที่นี่','ลองอีกครั้ง','คุณมีรายการเตือน เปิด Wallet'],
  sw: ['Niarifu kwenye kifaa hiki','Zima kwenye kifaa hiki','Arifa zimewashwa kwenye kifaa hiki.','Ruhusu arifa katika mipangilio ya kifaa.','Kwenye Safari, gusa Shiriki kisha Ongeza kwenye Skrini ya Mwanzo. Fungua DLKT kutoka kwenye ikoni yake.','Arifa za kifaa hazipatikani hapa.','Jaribu tena','Una kikumbusho. Fungua Wallet.'],
  ta: ['இந்தச் சாதனத்தில் எனக்கு அறிவிக்கவும்','இந்தச் சாதனத்தில் நிறுத்தவும்','இந்தச் சாதனத்தில் அறிவிப்புகள் இயக்கப்பட்டுள்ளன.','சாதன அமைப்புகளில் அறிவிப்புகளை அனுமதிக்கவும்.','Safari-இல் பகிர் என்பதைத் தட்டி, முகப்புத் திரையில் சேர் என்பதைத் தேர்ந்தெடுக்கவும். DLKT-ஐ அதன் ஐகானிலிருந்து திறக்கவும்.','சாதன அறிவிப்புகள் இங்கு கிடைக்காது.','மீண்டும் முயலவும்','உங்களுக்கு ஒரு நினைவூட்டல் உள்ளது. Wallet-ஐத் திறக்கவும்.'],
  te: ['ఈ పరికరంలో నాకు తెలియజేయి','ఈ పరికరంలో ఆపివేయి','ఈ పరికరంలో నోటిఫికేషన్లు ఆన్‌లో ఉన్నాయి.','పరికర సెట్టింగ్‌లలో నోటిఫికేషన్లను అనుమతించండి.','Safariలో షేర్ నొక్కి, హోమ్ స్క్రీన్‌కు జోడించు ఎంచుకోండి. DLKT చిహ్నం ద్వారా తెరవండి.','ఇక్కడ పరికర నోటిఫికేషన్లు అందుబాటులో లేవు.','మళ్లీ ప్రయత్నించండి','మీకు ఒక రిమైండర్ ఉంది. Wallet తెరవండి.'],
  fil: ['Abisuhan ako sa device na ito','I-off sa device na ito','Naka-on ang mga notification sa device na ito.','Payagan ang mga notification sa settings ng device.','Sa Safari, i-tap ang Ibahagi, tapos Idagdag sa Home Screen. Buksan ang DLKT mula sa icon nito.','Hindi available dito ang mga notification sa device.','Subukan muli','May paalala ka. Buksan ang Wallet.'],
};

export function notificationLocale(tag: string): Locale {
  try {
    const locale = new Intl.Locale(tag);
    if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
    if (locale.language === 'tl') return 'fil';
    if (Object.hasOwn(devicePushCopy, locale.language)) return locale.language as Locale;
  } catch { /* Fall back to the default language on devices with an invalid locale. */ }
  return 'en';
}

type PilotCopy = readonly [window: string, ended: string, pending: string, off: string];
export const devicePilotCopy: Readonly<Record<Locale, PilotCopy>> = {
  en:['Private test, up to 5 minutes.','The private test has ended.','Off on this device. Server removal is awaiting confirmation.','Notifications are off on this device.'],
  ro:['Test privat de cel mult 5 minute.','Testul privat s-a incheiat.','Oprit pe acest dispozitiv. Stergerea de pe server asteapta confirmarea.','Notificarile sunt oprite pe acest dispozitiv.'],
  fr:['Test privé de 5 minutes maximum.','Le test privé est terminé.','Désactivé sur cet appareil. La suppression sur le serveur reste à confirmer.','Les notifications sont désactivées sur cet appareil.'],
  es:['Prueba privada de hasta 5 minutos.','La prueba privada ha terminado.','Desactivado en este dispositivo. Falta confirmar la eliminación en el servidor.','Los avisos están desactivados en este dispositivo.'],
  pt:['Teste privado de até 5 minutos.','O teste privado terminou.','Desativado neste dispositivo. Falta confirmar a remoção no servidor.','As notificações estão desativadas neste dispositivo.'],
  de:['Privater Test für höchstens 5 Minuten.','Der private Test ist beendet.','Auf diesem Gerät ausgeschaltet. Die Bestätigung der Löschung auf dem Server steht noch aus.','Benachrichtigungen sind auf diesem Gerät ausgeschaltet.'],
  it:['Test privato di massimo 5 minuti.','Il test privato è terminato.','Disattivato su questo dispositivo. La rimozione dal server è da confermare.','Le notifiche sono disattivate su questo dispositivo.'],
  nl:['Privétest van maximaal 5 minuten.','De privétest is afgelopen.','Uit op dit apparaat. Verwijdering op de server is nog niet bevestigd.','Meldingen staan uit op dit apparaat.'],
  pl:['Prywatny test trwa do 5 minut.','Prywatny test się zakończył.','Wyłączono na tym urządzeniu. Oczekiwanie na potwierdzenie usunięcia z serwera.','Powiadomienia na tym urządzeniu są wyłączone.'],
  tr:['En fazla 5 dakikalık özel test.','Özel test sona erdi.','Bu cihazda kapatıldı. Sunucudan silme onayı bekleniyor.','Bu cihazda bildirimler kapalı.'],
  ru:['Закрытый тест длится до 5 минут.','Закрытый тест завершён.','На этом устройстве отключено. Ожидается подтверждение удаления с сервера.','Уведомления на этом устройстве отключены.'],
  uk:['Приватний тест триває до 5 хвилин.','Приватний тест завершено.','На цьому пристрої вимкнено. Очікується підтвердження видалення із сервера.','Сповіщення на цьому пристрої вимкнено.'],
  ar:['اختبار خاص لمدة تصل إلى 5 دقائق.','انتهى الاختبار الخاص.','تم الإيقاف على هذا الجهاز. حذف التسجيل من الخادم بانتظار التأكيد.','التنبيهات متوقفة على هذا الجهاز.'],
  he:['בדיקה פרטית של עד 5 דקות.','הבדיקה הפרטית הסתיימה.','ההתראות כבויות במכשיר הזה. ממתינים לאישור המחיקה מהשרת.','ההתראות כבויות במכשיר הזה.'],
  fa:['آزمایش خصوصی حداکثر ۵ دقیقه‌ای.','آزمایش خصوصی پایان یافته است.','در این دستگاه خاموش است. حذف از سرور در انتظار تأیید است.','اعلان‌ها در این دستگاه غیرفعال هستند.'],
  ur:['نجی ٹیسٹ زیادہ سے زیادہ 5 منٹ کا ہے۔','نجی ٹیسٹ ختم ہو گیا ہے۔','اس آلے پر بند ہے۔ سرور سے حذف ہونے کی تصدیق باقی ہے۔','اس ڈیوائس پر اطلاعات بند ہیں۔'],
  hi:['निजी परीक्षण अधिकतम 5 मिनट का है।','निजी परीक्षण समाप्त हो गया है।','इस डिवाइस पर बंद है। सर्वर से हटाने की पुष्टि बाकी है।','इस डिवाइस पर सूचनाएँ बंद हैं।'],
  bn:['ব্যক্তিগত পরীক্ষার মেয়াদ সর্বোচ্চ ৫ মিনিট।','ব্যক্তিগত পরীক্ষা শেষ হয়েছে।','এই ডিভাইসে বন্ধ। সার্ভার থেকে সরানোর নিশ্চয়তা এখনও পাওয়া যায়নি।','এই ডিভাইসে বিজ্ঞপ্তি বন্ধ আছে।'],
  'zh-Hans':['私密测试最多持续5分钟。','私密测试已结束。','此设备已关闭通知，仍在等待服务器确认移除。','此设备的通知已关闭。'],
  'zh-Hant':['私人測試最長為5分鐘。','私人測試已結束。','此裝置已關閉通知，仍在等待伺服器確認移除。','此裝置的通知已關閉。'],
  ja:['非公開テストは最大5分間です。','非公開テストが終了しました。','この端末ではオフです。サーバーからの削除は確認待ちです。','この端末の通知はオフです。'],
  ko:['비공개 테스트는 최대 5분간 진행됩니다.','비공개 테스트가 종료되었습니다.','이 기기에서는 꺼졌습니다. 서버에서 삭제되었는지 확인을 기다리는 중입니다.','이 기기의 알림이 꺼져 있습니다.'],
  id:['Uji pribadi berlangsung hingga 5 menit.','Uji pribadi telah berakhir.','Nonaktif di perangkat ini. Penghapusan dari server menunggu konfirmasi.','Notifikasi di perangkat ini nonaktif.'],
  ms:['Ujian peribadi sehingga 5 minit.','Ujian peribadi telah tamat.','Dimatikan pada peranti ini. Penghapusan daripada pelayan menunggu pengesahan.','Pemberitahuan pada peranti ini dimatikan.'],
  vi:['Thử nghiệm riêng tư tối đa 5 phút.','Thử nghiệm riêng tư đã kết thúc.','Đã tắt trên thiết bị này. Đang chờ xác nhận xóa trên máy chủ.','Thông báo đang tắt trên thiết bị này.'],
  th:['การทดสอบส่วนตัวใช้เวลาไม่เกิน 5 นาที','การทดสอบส่วนตัวสิ้นสุดแล้ว','ปิดบนอุปกรณ์นี้แล้ว กำลังรอการยืนยันการลบจากเซิร์ฟเวอร์','การแจ้งเตือนบนอุปกรณ์นี้ปิดอยู่'],
  sw:['Jaribio la binafsi la hadi dakika 5.','Jaribio la binafsi limeisha.','Arifa zimezimwa kwenye kifaa hiki. Tunangoja uthibitisho wa kuondolewa kwenye seva.','Arifa zimezimwa kwenye kifaa hiki.'],
  ta:['தனிப்பட்ட சோதனை அதிகபட்சம் 5 நிமிடங்கள்.','தனிப்பட்ட சோதனை முடிந்தது.','இந்தச் சாதனத்தில் நிறுத்தப்பட்டது. சேவையகத்திலிருந்து நீக்கப்பட்டதற்கான உறுதிப்படுத்தல் நிலுவையில் உள்ளது.','இந்தச் சாதனத்தில் அறிவிப்புகள் அணைக்கப்பட்டுள்ளன.'],
  te:['ప్రైవేట్ పరీక్ష గరిష్ఠంగా 5 నిమిషాలు ఉంటుంది.','ప్రైవేట్ పరీక్ష ముగిసింది.','ఈ పరికరంలో ఆపివేయబడింది. సర్వర్ నుంచి తొలగించినట్లు నిర్ధారణ రావాల్సి ఉంది.','ఈ పరికరంలో నోటిఫికేషన్‌లు ఆఫ్‌లో ఉన్నాయి.'],
  fil:['Pribadong pagsubok na hanggang 5 minuto.','Tapos na ang pribadong pagsubok.','Naka-off sa device na ito. Hinihintay ang kumpirmasyon ng pagtanggal sa server.','Naka-off ang mga notification sa device na ito.'],
};
