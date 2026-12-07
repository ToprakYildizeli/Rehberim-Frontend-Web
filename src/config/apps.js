/** Öğrenci ve veli uygulamalarının adresleri.
 *
 *  `products.js` ile aynı desen ve aynı gerekçe: Vercel repo'daki `.env*`
 *  dosyalarını derlemeye dahil etmiyor ve panelinde `VITE_` önekli değişkeni
 *  kaydettirmiyor, o yüzden adresler kodda duruyor.
 *
 *  ⚠️ **Mağaza adresleri bilerek BOŞ** (7 Aralık 2026). İki uygulama da
 *  hiçbir mağazada yayında değil:
 *
 *  - **Apple:** inceleme 5 Ekim'den beri Guideline 2.1 bilgi talebiyle
 *    duruyor (yeni geliştirici hesabı sorgusu, ret değil). Yanıt verilmedi.
 *    Ayrıntı: `belgeler/magaza/apple-2-1-yanit.md`.
 *  - **Android:** release manifest'inde internet izni yok (giriş ekranı
 *    açılır, giriş asla çalışmaz), imza debug keystore'la atılıyor ve paket
 *    adı hâlâ `com.example`. Ayrıntı: `belgeler/magaza/magaza-yayin-hazirligi.md`.
 *
 *  Yayına girdikleri gün buraya adresi yazmak yetiyor; sayfa rozetleri
 *  kendiliğinden gösterir. Çalışmayan ya da "yakında" diye gri bir mağaza
 *  rozeti KOYMUYORUZ: Apple ve Google'ın rozet kullanım kuralları var, ve
 *  satış sayfasında ölü bir bağlantı ürünün tamamına dair şüphe doğuruyor.
 */
export const IOS_URL = '';
export const ANDROID_URL = '';

/** Tarayıcı sürümleri — bugün çalışan yol.
 *
 *  Mağaza beklemesi bir eksiklik gibi görünüyor ama satışta anlatılacak bir
 *  şey: öğrenci ve veli hiçbir şey kurmadan, telefonun tarayıcısından
 *  giriyor. Dağıtım yordamı: `Rehberim-Deployment/docs/web-ogrenci-veli.md`.
 */
export const OGRENCI_WEB = 'https://app.rehberim.xyz/ogrenci/';
export const VELI_WEB = 'https://app.rehberim.xyz/veli/';

export const MAGAZADA_VAR = Boolean(IOS_URL || ANDROID_URL);
