/* Tanıtım turunun adımları — metinler burada, mekanizma `TourProvider`da.
 *
 * Tur, ekranların İÇİNE yardım metni koymamak için var (kullanıcı kararı,
 * 3 Eylül 2026: "nasıl çalışır" açıklama kutuları yok, tanıtım ayrı bir tura
 * bırakıldı). Bu yüzden bütün anlatım bu dosyada toplanıyor; sayfalarda yalnız
 * turun tutunacağı `data-tour` nitelikleri var, görünür tek bir kelime yok.
 *
 * Ekran başına bir adım (kullanıcı kararı, 2 Ocak 2027: ilk sürüm 27 adımdı,
 * "çok uzun"). Bir ekranın bütün işlemleri tek balonda anlatılıyor; ayrıntı
 * isteyen zaten ekranı kurcalayacak, turun işi yolu göstermek.
 *
 * Bir adımın alanları:
 *   ekran              — balonun üstündeki küçük etiket (hangi ekrandayız)
 *   baslik             — balonun başlığı
 *   satirlar           — paragraflar; her biri bir-iki cümle
 *   yol                — adım için gidilecek rota (`null` = bulunduğun yerde kal)
 *   hedef              — vurgulanacak elemanın seçicisi (`null` = balon ortada)
 *   tikla              — hedeften ÖNCE tıklanacak eleman (sekme açmak için);
 *                        `aria-selected="true"` ise tekrar tıklanmaz
 *   ogrenciGerekir     — adım bir öğrenci kaydı olmadan gösterilemez
 *   satirlarOgrencisiz — öğrencisi olmayan rehbere gösterilecek metin
 *
 * Hiç öğrencisi olmayan rehber (ilk kayıt) turun da ilk müşterisi: o yüzden
 * `ogrenciGerekir` adımları atılmıyor, yol ve hedeflerinden arındırılıp ortada
 * balon olarak gösteriliyor — metin yine öğretsin ama tur boş bir sayfayı
 * vurgulamasın.
 */

/** @param {number|null} ogrenciId turun gezeceği örnek öğrenci */
export function turAdimlari(ogrenciId) {
  const detay = ogrenciId == null ? null : `/ogrenciler/${ogrenciId}`;
  const ogrenciVar = detay != null;

  const adimlar = [
    {
      ekran: 'Tanıtım turu',
      baslik: 'Rehberim’e hoş geldin',
      satirlar: [
        'Kısa bir tur: yedi ekranı sırayla gezip her birinin ne işe yaradığını gösterir.',
        'Soldaki menü uygulamanın tamamı — Panel, Öğrenciler, Karne, Takvim, Ders Programı, Onaylar ve Ayarlar. İleri ve Geri ile ilerle; turu istediğin an kapatıp sağ üstteki avatardan yeniden başlatabilirsin.',
      ],
      yol: '/panel',
      hedef: '[data-tour="menu"]',
    },

    {
      ekran: 'Panel',
      baslik: 'Günün özeti',
      satirlar: [
        'Panel açılış ekranın. Üstteki dört sayı: öğrenci sayın, bu hafta programı olmayan öğrenciler (sıfır değilse kırmızıya döner) ve bütün denemelerin 1. ile 2. aşama ortalama netleri.',
        'Altında yan yana iki kutu: bugünkü görüşmelerin ve iki öğrenciyi net, program uyumu ve haftalık çalışma saati olarak karşılaştıran blok. En altta tek bir öğrencinin net seyri ve ders kırılımı var.',
        'Bu dört bloğu Ayarlar → Tercihler’den tek tek gizleyebilirsin.',
      ],
      yol: '/panel',
      hedef: '[data-tour="panel-ozet"]',
    },

    {
      ekran: 'Öğrenciler',
      baslik: ogrenciVar ? 'Öğrenci listen' : 'Önce davet kodun',
      satirlar: ogrenciVar
        ? [
          'Öğrencilerin burada: solda arama ile sınıf ve alan süzgeçleri, sağda kartlar. Karta ya da soldaki ada tıklamak o öğrencinin detay sayfasını açar.',
          'Avatarın rengi alanı söyler: mavi sayısal, sarı eşit ağırlık, turuncu sözel, gri henüz alan seçmemiş.',
          'Sayfanın üstündeki davet kodu listeye öğrenci eklemenin tek yolu — öğrenci kendi uygulamasından kayıt olup bu kodu girer.',
        ]
        : [
          'Listen henüz boş. Öğrenciler kendi mobil uygulamalarından kayıt olup buradaki davet kodunu girerek sana bağlanır; listene başka türlü öğrenci eklenmez. Kopyala düğmesi kodu panoya alır.',
          'Öğrencin olunca bu sayfa arama, sınıf/alan süzgeçleri ve kartlarla dolar; bir karta tıklamak o öğrencinin detay sayfasını açar.',
        ],
      yol: '/ogrenciler',
      hedef: ogrenciVar
        ? '[data-tour="rehber-kartlar"]'
        : '[data-tour="davet-kodu"]',
    },

    {
      ekran: 'Öğrenci detayı',
      baslik: 'Bir öğrencinin içi',
      satirlar: [
        'Bir öğrenciye tıkladığında açılan sayfa beş sekme taşır: Başarımlar, Denemeler, Ders Programı, Kitaplar ve Konu Takibi. Sayfa ilki olan Başarımlar’da açılıyor.',
        'Üstteki kutular kazanılan başarım sayısını, en iyi TYT ve AYT netini ve konu tamamlama yüzdesini verir; altında kazanılanlar ve bekleyenler ayrı listelenir.',
        'Başarım eşikleri sana ait, ortak bir katalog yok — Ayarlar → Tercihler’den düzenlersin. Kazanım saklanmaz, her bakışta yeniden hesaplanır.',
      ],
      satirlarOgrencisiz: [
        'Öğrenci eklendiğinde kartına tıkladığın sayfa beş sekme taşır: Başarımlar, Denemeler (net girilmez, doğru − yanlış/4 ile hesaplanır), Ders Programı (haftalar ve onay), Kitaplar (öğrencinin kendi uygulamasından kurduğu kitaplar) ve Konu Takibi (her konuya 1–5 arası seviye; seviye girilmemiş konu 3 sayılır).',
        'Başarım eşikleri sana ait, ortak bir katalog yok — Ayarlar → Tercihler’den düzenlersin.',
      ],
      yol: detay,
      tikla: '[data-tour="sekme-basarimlar"]',
      hedef: '[data-tour="ogrenci-icerik"]',
      ogrenciGerekir: true,
    },

    {
      ekran: 'Karne',
      baslik: 'Tek sayfada nerede duruyor',
      satirlar: [
        'Karne, öğrencinin denemelerini, programını, konu takibini ve hedeflerini birlikte okuyup tek sayfaya indirir: üstte analiz ile dönem istatistikleri yan yana, altlarında ders ders satırlar — net ve değişimi, konu seviyesi, son ayın çalışma süresi ve bunlardan çıkan durum. Yalnız öğrencinin alanına düşen dersler listelenir; sayısal öğrencinin edebiyat neti karneye girmez.',
        'Analiz her karnede aynı sırayla yazılır: girizgâh, en güçlü yönler, istikrarlı kalanlar, gelişim alanları, öneriler. Karne bir öncekini de hatırlar — geçen analizden bu yana hangi sorunun çözüldüğü, hangisinin sürdüğü ayrıca durur.',
        'En altta bulgular var: aciliyete göre sıralı, bölümün tamamı kapalı geliyor, başlığa tıklayınca açılıyor. Asıl işi gören kural iki kaynağı birden okuyanlar — bir derste hem çalışma hem net düştüyse, ya da çalışma arttığı hâlde net düştüyse bunu ayrıca söyler. Ekran arama kutusuyla açılır; altında bugün görüşmen olanlar ve son baktığın karneler durur, Yazdır ile karne kâğıda çıkar.',
      ],
      satirlarOgrencisiz: [
        'Karne, bir öğrencinin denemelerini, programını, konu takibini ve hedeflerini tek sayfada toplar: ders ders net, konu seviyesi, son ayın çalışma süresi ve bunlardan çıkan durum, altında da aciliyete göre sıralı bulgular.',
        'Öğrencin olduğunda ekran arama kutusuyla açılır; ayrıca bugün görüşmen olan öğrenciler ve son baktığın karneler orada listelenir.',
      ],
      yol: '/analiz',
      hedef: '[data-tour="karne"]',
      ogrenciGerekir: true,
    },

    {
      ekran: 'Ders Programı',
      baslik: 'Blok kur, tahtaya koy',
      satirlar: [
        'Sağdaki panel blok fabrikası: ders, çalışma türü, konu ve süre seçip bloğu kurarsın, sonra tahtada istediğin günün üstüne sürükleyip bırakırsın. Aynı panelden bir kitabı doğrudan sürüklersen blok kitabın dersi ve formatıyla dolu gelir.',
        'Tahtadaki blok tıklanarak düzenlenir, sürüklenerek başka güne taşınır. Üst şerit tahtanın kime ait olduğunu belirler: Genel Program şablon içindir, Öğrenciye Özel seçtiğin öğrencinin haftasıdır.',
        'Hazır olunca Ata düğmesi taslağı gerçek programa çevirip öğrenciye gönderir — Şablon, Geçen Hafta, Yazdır ve Temizle de aynı şerittedir.',
      ],
      yol: '/ders-programi',
      hedef: '[data-tour="plan-kutuphane"]',
    },

    {
      ekran: 'Takvim',
      baslik: 'Toplantı ve deneme günleri',
      satirlar: [
        'Ay ızgarasından bir güne tıkla, sağdaki formdan saat, kategori (Toplantı, Görüşme, Deneme, Diğer), öğrenci ve not gir, Kaydet’e bas. Başlığın yanındaki oklarla ay değiştirirsin.',
        'Birden çok güne tıklayarak çoklu seçim yapabilirsin; düğme “n güne ekle” olur ve aynı etkinlik hepsine yazılır. Bugüne düşen görüşmeler Panel’de de listelenir.',
      ],
      yol: '/takvim',
      hedef: '[data-tour="takvim-ay"]',
    },

    {
      ekran: 'Onaylar',
      baslik: 'Bekleyen görevler',
      satirlar: [
        'Öğrenciler görevlerini tamamladığını işaretler, onay sende. “Onay durumu” süzgeci Bekleyen ve Güncel diye ayırır; bekleyen görevi olan öğrencinin kartı halkalı görünür.',
        'Bir öğrenciye tıkladığında haftası yedi gün olarak açılır. “Bu haftayı onayla” yalnız açık haftayı, “Bekleyen hepsini onayla” o öğrencinin bütün bekleyenlerini onaylar. Listenin sağ üstündeki “Tümünü onayla” ise bütün öğrencileri tek seferde halleder.',
        'Onay bir mühürdür: onayladığın haftanın görevlerine öğrenci artık dokunamaz, sen dokunabilirsin.',
      ],
      yol: '/onaylar',
      hedef: '[data-tour="rehber-kartlar"]',
    },

    {
      ekran: 'Ayarlar',
      baslik: 'Beş bölüm',
      satirlar: [
        'Profil (ad, kurum, şifre, davet kodu), Rehberlik (öğrencilerin ve veli davetleri), Tercihler (çalışma düzenin), Görünüm (tema ve renk paleti) ve Hesap (oturum, veri indirme, KVKK metinleri, hesap silme).',
        'En çok uğrayacağın yer Tercihler: program varsayılanları, Panel’de hangi blokların görüneceği, başarım eşiklerin ve çalışma türü / yayınevi / deneme türü katalogların orada. Kaydet düğmesi yok, dokunduğun ayar anında yazılır.',
      ],
      yol: '/ayarlar',
      hedef: '[data-tour="ayarlar-menu"]',
    },

    {
      ekran: 'Tanıtım turu',
      baslik: 'Tur bitti',
      satirlar: [
        'Hepsi bu. Tur bir daha kendiliğinden açılmayacak.',
        'Tekrar izlemek istersen sağ üstteki avatardan ya da Ayarlar → Tercihler’den başlatabilirsin.',
      ],
      hedef: null,
    },
  ];

  /* Öğrencisi olmayan rehberde detay adımı hedefsiz kalır ve kendi metnine
     düşer: anlatım dursun, vurgu boş bir sayfaya inmesin. */
  return adimlar.map((a, i) => {
    const { satirlarOgrencisiz, ...adim } = a;
    if (!a.ogrenciGerekir || ogrenciVar) return { ...adim, no: i };
    return {
      ...adim,
      no: i,
      yol: null,
      hedef: null,
      tikla: null,
      satirlar: satirlarOgrencisiz ?? adim.satirlar,
    };
  });
}
