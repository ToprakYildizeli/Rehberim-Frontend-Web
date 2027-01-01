/* Tanıtım turunun adımları — metinler burada, mekanizma `TourProvider`da.
 *
 * Tur, ekranların İÇİNE yardım metni koymamak için var (kullanıcı kararı,
 * 3 Eylül 2026: "nasıl çalışır" açıklama kutuları yok, tanıtım ayrı bir tura
 * bırakıldı). Bu yüzden bütün anlatım bu dosyada toplanıyor; sayfalarda yalnız
 * turun tutunacağı `data-tour` nitelikleri var, görünür tek bir kelime yok.
 *
 * Bir adımın alanları:
 *   ekran          — balonun üstündeki küçük etiket (hangi ekrandayız)
 *   baslik         — balonun başlığı
 *   satirlar       — paragraflar; her biri bir cümle-iki cümle
 *   yol            — adım için gidilecek rota (`null` = bulunduğun yerde kal)
 *   hedef          — vurgulanacak elemanın seçicisi (`null` = balon ortada)
 *   tikla          — hedeften ÖNCE tıklanacak eleman (sekme açmak için);
 *                    `aria-selected="true"` ise tekrar tıklanmaz
 *   ogrenciGerekir — adım bir öğrenci kaydı olmadan gösterilemez
 *
 * `ogrenciGerekir` olan adımlar, rehberin hiç öğrencisi yokken ekranı
 * olmadığı için yol ve hedeflerinden arındırılıp ortada balon olarak
 * gösterilir: metin yine öğretsin ama tur boş bir sayfayı vurgulamasın.
 */

/** @param {number|null} ogrenciId turun gezeceği örnek öğrenci */
export function turAdimlari(ogrenciId) {
  const detay = ogrenciId == null ? null : `/ogrenciler/${ogrenciId}`;

  const adimlar = [
    {
      ekran: 'Tanıtım turu',
      baslik: 'Rehberim’e hoş geldin',
      satirlar: [
        'Bu tur uygulamanın bütün ekranlarını sırayla gezdirir: her sayfanın ne işe yaradığını, oradaki işlemleri ve hangi işlemin hangi düğmeyle yapıldığını gösterir.',
        'İleri ve Geri ile ilerle. Turu istediğin an kapatabilirsin; sağ üstteki avatardan tekrar başlatılır.',
      ],
      yol: '/panel',
      hedef: null,
    },
    {
      ekran: 'Her ekranda',
      baslik: 'Soldaki menü',
      satirlar: [
        'Uygulama altı bölümden oluşuyor: Panel, Öğrenciler, Takvim, Ders Programı, Onaylar ve Ayarlar.',
        'Menünün altındaki Daralt düğmesi listeyi ikonlara indirir; tahtaya daha çok yer gerektiğinde işe yarar.',
      ],
      yol: '/panel',
      hedef: '[data-tour="menu"]',
    },
    {
      ekran: 'Her ekranda',
      baslik: 'Profil menüsü',
      satirlar: [
        'Sağ üstteki avatar açık/koyu tema geçişini, tanıtım turunu ve Çıkış Yap’ı taşıyor.',
        'Turu sonradan tekrar izlemek istersen yeri burası.',
      ],
      yol: '/panel',
      hedef: '[data-tour="profil"]',
    },

    /* ---------------- Panel ---------------- */
    {
      ekran: 'Panel',
      baslik: 'Özet kutuları',
      satirlar: [
        'Panel günün özetidir. İlk şeritte dört sayı var: kaç öğrencin olduğu, bu hafta programı olmayan öğrenci sayısı ve bütün öğrencilerin bütün denemelerinden 1. ve 2. aşama ortalama netleri.',
        '“Bu hafta programsız” kutusu sıfır değilse kırmızıya döner — o hafta kimseye program yazmayı unutmadığını buradan anlarsın. Net kutularının altındaki küçük satır ortalamanın kaç denemeden çıktığını söyler.',
      ],
      yol: '/panel',
      hedef: '[data-tour="panel-ozet"]',
    },
    {
      ekran: 'Panel',
      baslik: 'Bugünkü görüşmeler',
      satirlar: [
        'Takvime girdiğin etkinliklerden bugüne düşenler burada listelenir; başlığın yanındaki sayı kaç tane olduğunu gösterir.',
        'Bir satıra tıklamak o öğrencinin detay sayfasını açar. Etkinlik kişiselse (öğrenci bağlı değilse) seni Takvim’e götürür.',
      ],
      yol: '/panel',
      hedef: '[data-tour="panel-gorusmeler"]',
    },
    {
      ekran: 'Panel',
      baslik: 'Öğrenci net grafiği',
      satirlar: [
        'Grafik tek bir öğrencinin net seyrini gösterir. Açılır kutudan öğrenciyi seçersin — addan sonraki parantez içindeki sayı o öğrencinin deneme sayısıdır. Yanındaki 1. Aşama / 2. Aşama hapları aşamayı değiştirir.',
        'Yatay eksen tarihtir, deneme sırası değil: iki deneme arasında bir ay varsa grafikte de bir aylık boşluk görürsün. Bir noktanın üstünde beklediğinde denemenin adı, tarihi ve neti çıkar.',
        'Grafiğin sağındaki tablo aynı öğrencinin o aşamadaki ders kırılımıdır: Son sütunu son denemesini, Ort. sütunu bütün denemelerinin ortalamasını verir.',
      ],
      yol: '/panel',
      hedef: '[data-tour="panel-net"]',
    },
    {
      ekran: 'Panel',
      baslik: 'İki öğrenciyi karşılaştır',
      satirlar: [
        'İki açılır kutudan birer öğrenci seç; dört ölçüt alt alta çıkar: 1. aşama neti, 2. aşama neti, program uyumu ve haftalık çalışma saati.',
        'Net çubuklarında iki katman var — açık olan ortalama, onun içindeki koyu olan son deneme. Program uyumu çubuğu %80’in üstünde yeşil, %60’ın üstünde sarı, altında kırmızıdır.',
      ],
      yol: '/panel',
      hedef: '[data-tour="panel-karsilastir"]',
    },

    /* ---------------- Öğrenciler ---------------- */
    {
      ekran: 'Öğrenciler',
      baslik: 'Davet kodun',
      satirlar: [
        'Öğrenciler kendi mobil uygulamalarından kayıt olup bu kodu girerek sana bağlanır; listene başka türlü öğrenci eklenmez.',
        'Kopyala düğmesi kodu panoya alır. Kod hesabınla birlikte bir kez üretilir ve değişmez.',
      ],
      yol: '/ogrenciler',
      hedef: '[data-tour="davet-kodu"]',
    },
    {
      ekran: 'Öğrenciler',
      baslik: 'Soldaki rehber',
      satirlar: [
        'Arama kutusu ada, sınıfa ve alana bakar. Altındaki Sınıf ve Alan süzgeçleri listeyi daraltır; her süzgecin ilk seçeneği olan “Tümü” süzgeci kapatır.',
        'Aşağısı soyada göre alfabetik, harf başlıklarıyla gruplu bir addefteri. Bir ada tıklamak o öğrencinin detay sayfasını açar.',
      ],
      yol: '/ogrenciler',
      hedef: '[data-tour="rehber-yan"]',
    },
    {
      ekran: 'Öğrenciler',
      baslik: 'Öğrenci kartları',
      satirlar: [
        'Sağdaki kutular süzgeçten geçen öğrencilerdir ve sıraları soldaki listeyle aynıdır. Kartın tamamı tıklanabilir, detay sayfasına gider.',
        'Avatarın rengi öğrencinin alanını söyler: mavi sayısal, sarı eşit ağırlık, turuncu sözel, gri ise henüz alan seçmemiş (9 ve 10. sınıf).',
      ],
      yol: '/ogrenciler',
      hedef: '[data-tour="rehber-kartlar"]',
    },

    /* ---------------- Öğrenci detayı ---------------- */
    {
      ekran: 'Öğrenci detayı',
      baslik: 'Beş sekme',
      satirlar: [
        'Bir öğrenciyle ilgili her şey bu sayfada toplanıyor. Üstteki kart kimliği (ad, sınıf, alan), altındaki şerit ise beş sekmeyi taşıyor: Kitaplar, Denemeler, Ders Programı, Konu Takibi ve Başarımlar.',
        'Sol üstteki geri bağlantısı öğrenci listesine döner.',
      ],
      yol: detay,
      hedef: '[data-tour="ogrenci-sekmeler"]',
      ogrenciGerekir: true,
    },
    {
      ekran: 'Öğrenci detayı · Kitaplar',
      baslik: 'Kitaplık',
      satirlar: [
        'Öğrencinin kendi uygulamasından kurduğu kitaplar burada görünür; kitabın künyesi kurulduktan sonra değişmez.',
        'Üstteki haplar TYT / AYT / Genel ve Konu / Soru / Deneme diye süzer, açılır kutu ise duruma, ada ya da konu sayısına göre sıralar.',
        'Bir kitap satırına tıkladığında içindeki konular ve hangilerinin bittiği açılır — rozeti de oradan besleniyor.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-kitaplar"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },
    {
      ekran: 'Öğrenci detayı · Denemeler',
      baslik: 'Deneme sonuçları',
      satirlar: [
        'Öğrencinin girdiği denemeler yeniden eskiye listelenir. Arama kutusu deneme adına bakar, haplar türe göre süzer.',
        'Net girilmez, hesaplanır: doğru − yanlış/4. Bir denemenin netleri ya sınav bölümü bazında (tek “TYT Fen” neti) ya da ders bazında tutulur; hangisi girildiyse o gösterilir.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-denemeler"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },
    {
      ekran: 'Öğrenci detayı · Ders Programı',
      baslik: 'Haftalar ve onay',
      satirlar: [
        'Açılır kutudan öğrencinin haftalarından birini seçersin; etiketler hangisinin Güncel, hangisinin Onaylı olduğunu söyler.',
        'Bir görev satırına tıklamak durumunu sırayla değiştirir: Yapılmadı → Yarısı tamamlandı → Tamamlandı. Yarım işaretlenen görev uyum yüzdesine ve çalışma saatine yarım girer.',
        'Haftanın onayı da burada verilebilir. Onay bir mühürdür: onaylandıktan sonra öğrenci o haftanın görevlerine dokunamaz, sen dokunabilirsin.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-program"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },
    {
      ekran: 'Öğrenci detayı · Konu Takibi',
      baslik: 'Konuya seviye vermek',
      satirlar: [
        'Önce bir ders seçersin, sonra o dersin konularına 1’den 5’e seviye verirsin: Çok zayıf, Zayıf, Orta, İyi, Çok iyi. Renk seviyeyi söyler, kırmızıdan yeşile.',
        'Ders kartlarında dersin ortalaması, kaç konunun bittiği (seviye 5) ve kaç konunun zayıf kaldığı yazar. Arama kutusu konu adına bakar.',
        'Seviye yükselişi tek yönlüdür: bir konuyu kitabın listesinden çıkarmak verdiğin seviyeyi düşürmez.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-konular"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },
    {
      ekran: 'Öğrenci detayı · Başarımlar',
      baslik: 'Kazanılanlar ve bekleyenler',
      satirlar: [
        'Üstteki dört kutu öğrencinin kazandığı başarım sayısını, en iyi TYT ve AYT netini ve konu tamamlama yüzdesini verir; altında kazanılan ve bekleyen başarımlar ayrı ayrı listelenir.',
        'Başarım eşikleri sana aittir, ortak bir katalog yok. Ekleme ve düzenleme Ayarlar → Tercihler’de; kazanım saklanmaz, her bakışta yeniden hesaplanır.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-basarimlar"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },

    /* ---------------- Onaylar ---------------- */
    {
      ekran: 'Onaylar',
      baslik: 'Kime gitmem lazım',
      satirlar: [
        'Bu ekran öğrencilerin tamamladığını söylediği görevleri onaylaman için var. Düzen Öğrenciler ekranıyla aynı: solda arama, süzgeçler ve adlar; sağda kartlar.',
        '“Onay durumu” süzgeci Bekleyen ve Güncel diye ayırır. Bekleyen görevi olan öğrencinin kartı halkalı, olmayanınki sönük görünür.',
        'Bir öğrenciye tıklayınca o öğrencinin haftası açılır.',
      ],
      yol: '/onaylar',
      hedef: '[data-tour="rehber-yan"]',
    },
    {
      ekran: 'Onaylar',
      baslik: 'Haftalık görünüm',
      satirlar: [
        'Bir öğrenci seçtiğinde haftanın yedi günü yan yana açılır; ok düğmeleriyle önceki ve sonraki haftaya geçersin, “Öğrenciler” düğmesi listeye döner.',
        'Sağ üstte iki onay düğmesi var: “Bu haftayı onayla” yalnız açık haftanın bekleyenlerini, “Bekleyen hepsini onayla” ise öğrencinin bütün bekleyen görevlerini onaylar — ikincisi önce bir uyarı penceresi açar.',
        'Haftanın altında hafta hafta çalışma süresi ve uyum yüzdesi tablosu durur; bir satıra tıklamak görünümü o haftaya taşır.',
      ],
      yol: '/onaylar',
      hedef: null,
    },

    /* ---------------- Ders Programı ---------------- */
    {
      ekran: 'Ders Programı',
      baslik: 'Üst şerit',
      satirlar: [
        'Planlayıcı iki kipte çalışır. Genel Program kimseye bağlı olmayan bir tahtadır, şablon hazırlamak için; Öğrenciye Özel ise bir öğrencinin haftasıdır.',
        'Öğrenciye özelde yanına iki kutu daha gelir: öğrenci seçimi ve program seçimi. Program kutusundaki “Yeni Plan” boş bir taslaktır — onaylı haftalar seçilemez, çünkü mühürlenmişlerdir.',
        'Açık bir programı tamamen kaldırmak için kırmızı “Programı sil” düğmesi var.',
      ],
      yol: '/ders-programi',
      hedef: '[data-tour="plan-serit"]',
    },
    {
      ekran: 'Ders Programı',
      baslik: 'Sağdaki blok paneli',
      satirlar: [
        'Yeni bir görev burada kurulur: ders, yöntem, konu ve süre seçilir, sonra blok tahtadaki güne sürüklenir.',
        'Aynı paneldeki kitap listesinden bir kitabı da doğrudan tahtaya sürükleyebilirsin; blok kitabın dersi ve formatıyla dolu gelir.',
        'Ders, konu, çalışma türü ve yayınevi listeleri serbest metin değil, senin kataloğundan gelir — kataloğu Ayarlar → Tercihler’den düzenlersin.',
      ],
      yol: '/ders-programi',
      hedef: '[data-tour="plan-kutuphane"]',
    },
    {
      ekran: 'Ders Programı',
      baslik: 'Tahta',
      satirlar: [
        'Sütunlar programın günleridir; kaç gün olacağını üst şeritteki başlangıç ve gün sayısı belirler (1–7 gün).',
        'İki görünüm var: Gün sütunlu düzende her günün görevleri alt alta yığılır, Ders satırlı düzende her ders kendi satırını alır. Bloklar sürüklenerek taşınır, tıklanarak düzenlenir.',
        'Ders satırlı görünümde “Satırları düzenle” ile satır ekleyip çıkarabilirsin; blok taşıyan bir satır gizlenemez.',
      ],
      yol: '/ders-programi',
      hedef: '[data-tour="plan-tahta"]',
    },
    {
      ekran: 'Ders Programı',
      baslik: 'Eylem düğmeleri',
      satirlar: [
        'Şablon düğmesi kayıtlı tahtaları açar: genel programda tahtayı şablon olarak kaydeder, öğrenciye özelde o öğrencinin kendi kurduğu rutini tahtaya aktarır.',
        'Geçen Hafta öğrencinin önceki haftasını yükler, Yazdır / PDF tarayıcının baskı penceresini açar (orada “PDF olarak kaydet” seçilebilir), Temizle tahtayı boşaltır.',
        'Ata düğmesi işin sonudur: taslak ancak burada gerçek bir programa dönüşür ve öğrenciye gider. Açılan pencerede öğrenci, başlangıç günü ve gün sayısı sorulur.',
      ],
      yol: '/ders-programi',
      hedef: '[data-tour="plan-eylemler"]',
    },

    /* ---------------- Takvim ---------------- */
    {
      ekran: 'Takvim',
      baslik: 'Ay ızgarası',
      satirlar: [
        'Takvim toplantı, görüşme ve deneme günlerini tutar. Başlığın yanındaki oklarla ay değiştirirsin; bugünün hücresi işaretlidir.',
        'Birden çok güne tıklayarak çoklu seçim yapabilirsin — aynı etkinliği bir kerede birkaç güne eklemek için. Seçimi tek güne indirmek için sağdaki “n gün seçili ×” rozetine bas.',
        'Bir hücreye en fazla iki etkinlik kutusu sığar; kalanlar “+n daha” diye yazılır, hepsini görmek için günü seç.',
      ],
      yol: '/takvim',
      hedef: '[data-tour="takvim-ay"]',
    },
    {
      ekran: 'Takvim',
      baslik: 'Gün ajandası ve yeni etkinlik',
      satirlar: [
        'Üstte seçili günün etkinlikleri listelenir; her satırın sağındaki çöp kutusu o etkinliği siler.',
        'Altındaki form yeni etkinlik ekler: saat, kategori (Toplantı, Görüşme, Deneme, Diğer), öğrenci — ya da “Kişisel (öğrencisiz)” — ve isteğe bağlı bir not. Kaydet ile eklenir.',
        'Birden çok gün seçiliyken düğme “n güne ekle” olur ve aynı etkinlik hepsine birden yazılır. Buraya girdiğin bugüne ait görüşmeler Panel’deki listede de görünür.',
      ],
      yol: '/takvim',
      hedef: '[data-tour="takvim-form"]',
    },

    /* ---------------- Ayarlar ---------------- */
    {
      ekran: 'Ayarlar',
      baslik: 'Beş bölüm',
      satirlar: [
        'Ayarlar beş bölüme ayrılmış: Profil (ad, soyad, kurum, şifre, davet kodu), Rehberlik (öğrencilerin ve veli davetleri), Tercihler (çalışma düzenin), Görünüm (tema ve renk paleti) ve Hesap (oturum, takvim verisini içe/dışa aktarma, KVKK metinleri, veri indirme, hesap silme).',
        'Sağ üstteki Bildir düğmesi her bölümde durur; takıldığın yerden doğrudan geri bildirim yazabilirsin.',
      ],
      yol: '/ayarlar',
      hedef: '[data-tour="ayarlar-menu"]',
    },
    {
      ekran: 'Ayarlar · Tercihler',
      baslik: 'Çalışma düzenin',
      satirlar: [
        'Program varsayılanları yeni planın kaç günle, hangi tahta düzeniyle ve kaç dakikalık bloklarla açılacağını belirler; “Atamada öğrenciye e-posta” program atanınca öğrenciye haber gider mi demektir.',
        'Panel bölümleri anahtarları Panel’in dört bloğunu tek tek gizler. Altında başarım eşiklerin ve çalışma türü, yayınevi, deneme türü katalogların var.',
        'Kaydet düğmesi yok: dokunduğun ayar anında yazılır, sunucu reddederse eski hâline döner ve hata yazar.',
      ],
      yol: '/ayarlar',
      tikla: '[data-tour="ayarlar-sekme-tercihler"]',
      hedef: '[data-tour="ayarlar-icerik"]',
    },
    {
      ekran: 'Tanıtım turu',
      baslik: 'Tur bitti',
      satirlar: [
        'Dokuz ekranın hepsini gezdik. Bu tur bir daha kendiliğinden açılmayacak.',
        'Tekrar izlemek istersen sağ üstteki avatardan ya da Ayarlar → Tercihler’den başlatabilirsin.',
      ],
      hedef: null,
    },
  ];

  /* Öğrencisi olmayan rehberde detay adımları hedefsiz kalır: metin dursun,
     vurgu boş bir sayfaya düşmesin. */
  return adimlar.map((a, i) => ({
    ...a,
    no: i,
    ...(a.ogrenciGerekir && detay == null
      ? { yol: null, hedef: null, tikla: null }
      : null),
  }));
}
