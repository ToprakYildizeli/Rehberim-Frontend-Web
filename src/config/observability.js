/** Tarayıcı tarafı hata izleme (Sentry).
 *
 *  **Neden gerekiyordu.** Backend'de Sentry var ve kişisel veri üç katmanla
 *  ayıklanıyor (`Django/observability.py`); tarayıcıda hiçbir şey yoktu.
 *  `ErrorBoundary` kullanıcıya bir şey gösteriyor ama bize hiçbir şey
 *  söylemiyordu — yani rehberin yaşadığı hatayı ancak rehber söylerse
 *  öğreniyorduk. Ücretli kullanıcı söylemiyor, aboneliği bırakıyor.
 *
 *  **DSN neden kodda.** `api/client.js` ve `config/products.js` ile aynı
 *  gerekçe: Vercel repo'daki `.env*` dosyalarını derlemeye dahil etmiyor ve
 *  panelinde `VITE_` önekli değişkeni kaydettirmiyor. Sentry DSN'i zaten
 *  **gizli bir değer değil** — tasarımı gereği istemciye gömülür ve yalnız
 *  olay göndermeye yetki verir.
 *
 *  **Boşken Sentry hiç devreye girmez** (backend'deki `SENTRY_DSN` kuralının
 *  aynısı). Yani bu dosya olduğu gibi derlenebilir; izleme, DSN yazıldığı gün
 *  başlar.
 *
 *  Kurulum: Sentry'de **ayrı bir tarayıcı projesi** açın (backend'in
 *  `rehberim-backend` projesi ayrı kalmalı — iki tarafın olayları karışırsa
 *  uyarı eşikleri anlamsızlaşıyor), DSN'i aşağıya yazın.
 */
const SENTRY_DSN = 'https://5f263a5696030b3456520aa1497951b4@o4512038803668992.ingest.de.sentry.io/4512539240169552';

/** Olayların hangi ortamdan geldiğini ayırır.
 *
 *  Yerel geliştirmede ÜRETİM panosuna olay göndermek, gerçek bir arızayı
 *  kendi hatalarımızın arasında kaybettirir. Bu yüzden localhost'ta izleme
 *  kapalı; hatayı zaten konsolda görüyoruz.
 */
const YEREL_ADRESLER = ['localhost', '127.0.0.1', '[::1]'];

export const izlemeOrtami = () =>
  (typeof location !== 'undefined' && YEREL_ADRESLER.includes(location.hostname))
    ? 'yerel'
    : 'uretim';

/** Olaydan kişisel veriyi çıkarır.
 *
 *  Backend'deki `scrub_event` ile aynı disiplin ve aynı gerekçe: bu uygulama
 *  **reşit olmayan öğrencilerin** verisini işliyor, dolayısıyla varsayılan
 *  ayıklama Sentry'ninkinden daha kısıtlı olmak zorunda.
 *
 *  Çıkarılanlar:
 *  - İstek/yanıt gövdeleri — giriş gövdesinde AÇIK ŞİFRE, kayıt gövdesinde
 *    ad-soyad-e-posta var.
 *  - `user` nesnesi — kimliği `id` ile taşımak yeterli, e-posta gerekmiyor.
 *  - Breadcrumb'lardaki form ve XHR verileri.
 *  - URL'lerdeki sorgu dizesi — veli bağlanma akışında öğrenci id'si,
 *    sıfırlama akışında jeton geçiyor.
 */
export function ayikla(olay) {
  if (!olay) return olay;

  if (olay.request) {
    delete olay.request.data;
    delete olay.request.cookies;
    if (olay.request.headers) {
      delete olay.request.headers.Authorization;
      delete olay.request.headers.authorization;
      delete olay.request.headers.Cookie;
    }
    if (typeof olay.request.url === 'string') {
      olay.request.url = olay.request.url.split('?')[0];
    }
  }

  // Kimliği `id` ile taşı, gerisini bırak.
  if (olay.user) {
    olay.user = olay.user.id ? { id: olay.user.id } : undefined;
  }

  if (Array.isArray(olay.breadcrumbs?.values)) {
    for (const iz of olay.breadcrumbs.values) {
      if (!iz?.data) continue;
      // Ağ izlerinde gövde, form izlerinde girilen metin duruyor.
      delete iz.data.body;
      delete iz.data.response_body_size;
      delete iz.data.arguments;
      if (typeof iz.data.url === 'string') {
        iz.data.url = iz.data.url.split('?')[0];
      }
    }
  }

  return olay;
}

let kuruldu = false;

/** Sentry'yi kurar. DSN boşsa hiçbir şey yapmaz.
 *
 *  `main.jsx`te, render'dan ÖNCE çağrılıyor: kurulumdan önce atılan bir hata
 *  yakalanamaz.
 */
export async function izlemeyiBaslat() {
  if (kuruldu || !SENTRY_DSN || izlemeOrtami() === 'yerel') return;
  kuruldu = true;

  // Dinamik import: DSN boşken (bugünkü hâl) Sentry paketi ana parçaya
  // girmesin. Bundle zaten tek parça ve 500 kB üstü.
  const Sentry = await import('@sentry/react');

  Sentry.init({
    dsn: SENTRY_DSN,
    environment: izlemeOrtami(),
    // Varsayılan olarak IP ve çerez gönderilmesin.
    sendDefaultPii: false,
    // Performans izleme kapalı: bu üründe soru performans değil hata.
    tracesSampleRate: 0,
    // Oturum tekrarı KAPALI — ekranı kaydetmek, öğrenci verisini olduğu gibi
    // Sentry'ye taşımak demek.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: ayikla,
    beforeBreadcrumb: (iz) => {
      // Konsol izleri geliştirici notları taşıyabiliyor; ağ ve gezinme yeter.
      if (iz.category === 'console') return null;
      return iz;
    },
  });
}

/** Yakalanmış bir hatayı bildirir (ErrorBoundary'den çağrılıyor). */
export async function hatayiBildir(hata, ek) {
  if (!SENTRY_DSN || izlemeOrtami() === 'yerel') return;
  const Sentry = await import('@sentry/react');
  Sentry.captureException(hata, { extra: ek });
}
