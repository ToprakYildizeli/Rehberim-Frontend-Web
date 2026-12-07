import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ThemeToggle } from '../components/ui';
import { Logo } from '../components/ui/Logo';
import { registerCounselor } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { IOS_URL, ANDROID_URL, MAGAZADA_VAR, OGRENCI_WEB, VELI_WEB } from '../config/apps';
import styles from './Welcome.module.css';

/* Tanıtım sayfası. Uygulamanın içinde açıklama metni yok (kullanıcı kararı,
   3 Eyl 2026); ürünü anlatan her şey burada toplanıyor. Kayıt formu da bu
   sayfada: rehber ayrı bir sayfaya gitmeden hesabını açabilsin diye. `/kayit`
   rotası duruyor, ikisi de aynı ucu kullanıyor.

   ── YENİDEN KURGU (7 Aralık 2026) ───────────────────────────────────────
   Sayfa iki üründen tek ürüne indi ve satış sayfasına dönüştü.

   **LGS kaldırıldı.** Dershane ürünü 3 Aralık'ta durduruldu; backend kapalı.
   Kapalı bir ürünü tanıtmak ziyaretçinin dikkatini bölüyor ve "hangisi
   çalışıyor" sorusunu doğuruyordu. Ürün geri gelirse buraya yeniden eklenir;
   o güne kadar `config/products.js` dosyası da kullanılmıyor.

   **Şablon kalıplarından çıkıldı.** Önceki sayfa nabız atan rozet, ortalanmış
   dev başlık (ikinci satırda renkli tek kelime), altı simetrik özellik kartı,
   "3 adımda başlayın" ve beş kez tekrarlanan aynı düğmeyle her SaaS
   şablonuyla aynı sırayı izliyordu. Yerine ürünün kendisi kondu: kahramanda
   gerçek bir haftalık tahta duruyor, iddia yerine kanıt gösteriliyor
   (katalogdaki gerçek konu adları), ve dikkat tek bir yerde harcanıyor.

   **Üç taraf şeffaf anlatılıyor** (kullanıcı isteği): her rolün ne GÖRDÜĞÜ
   kadar ne YAPAMADIĞI da yazılı. Veli tarafında bu bir satış argümanı: veli
   hiçbir şeyi değiştiremiyor, programı ancak rehber onayladıktan sonra
   görüyor.

   ⚠️ **Mağaza rozetleri `config/apps.js`'e bağlı ve bugün görünmüyor** —
   iki uygulama da yayında değil. Gerekçe ve yayına girince yapılacak tek
   satırlık değişiklik o dosyada. Bugün tarayıcı adresleri veriliyor. */

/* ──────────────────────────────────────────────── Kahramandaki tahta ─── */

/** Üç durumlu tamamlama işareti — uygulamadaki `completion` alanının aynısı
 *  (`none` / `half` / `done`, migration 0034). Kırmızı kalem sayfanın tek
 *  vurgu rengi ve yalnız burada, bir de deneme netinde kullanılıyor. */
function Isaret({ durum }) {
  if (durum === 'done') {
    return (
      <svg className={styles.isaret} viewBox="0 0 16 16" aria-label="tamamlandı">
        <path d="M3 8.5l3.2 3.2L13 5" />
      </svg>
    );
  }
  if (durum === 'half') {
    return (
      <svg className={styles.isaret} viewBox="0 0 16 16" aria-label="yarım">
        <path d="M4 13L12 3" />
      </svg>
    );
  }
  return <span className={styles.isaretBos} aria-label="işaretlenmedi" />;
}

/* Tahtadaki bloklar. Ders renkleri uygulamadakiyle aynı aileden; konu adları
   gerçek katalogdan (maarif göçü 0054) seçildi. */
const TAHTA = [
  {
    gun: 'Pzt', tarih: '8',
    bloklar: [
      { ders: 'Matematik', konu: 'Bölme ve Bölünebilme', sure: 90, renk: 'mat', durum: 'done' },
      { ders: 'Fizik', konu: 'Dalgalar', sure: 60, renk: 'fen', durum: 'done' },
    ],
  },
  {
    gun: 'Sal', tarih: '9',
    bloklar: [
      { ders: 'Türkçe', konu: 'Paragrafta anlam', sure: 60, renk: 'soz', durum: 'done' },
      { ders: 'Biyoloji', konu: 'Destek ve Hareket Sistemi', sure: 45, renk: 'fen', durum: 'half' },
    ],
  },
  {
    gun: 'Çar', tarih: '10',
    bloklar: [
      { ders: 'Geometri', konu: 'Dik Üçgende Trigonometrik Oranlar', sure: 90, renk: 'mat', durum: 'done' },
    ],
  },
  {
    gun: 'Per', tarih: '11',
    bloklar: [
      { ders: 'Kimya', konu: 'Atom ve Periyodik Sistem', sure: 60, renk: 'fen', durum: 'none' },
      { ders: 'Matematik', konu: 'Soru çözümü', sure: 45, renk: 'mat', durum: 'none' },
    ],
  },
  {
    gun: 'Cum', tarih: '12',
    bloklar: [
      { ders: 'Deneme', konu: 'TYT · genel', sure: 135, renk: 'deneme', durum: 'none' },
    ],
  },
];

function Tahta() {
  return (
    <div className={styles.tahta} role="img"
         aria-label="Haftalık program tahtası: beş gün, her günde ders blokları ve tamamlanma işaretleri">
      <div className={styles.tahtaUst}>
        <span className={styles.tahtaHafta}>8–14 Aralık</span>
        <span className={styles.tahtaUyum}>Uyum %71</span>
      </div>
      <div className={styles.tahtaIzgara}>
        {TAHTA.map((g, gi) => (
          <div key={g.gun} className={styles.tahtaGun}>
            <div className={styles.tahtaGunBas}>
              <span className={styles.tahtaGunAd}>{g.gun}</span>
              <span className={styles.tahtaGunNo}>{g.tarih}</span>
            </div>
            {g.bloklar.map((b, i) => (
              <div
                key={b.konu}
                className={`${styles.blok} ${styles[`blok_${b.renk}`]}`}
                style={{ '--gecikme': `${(gi * 2 + i) * 45}ms` }}
              >
                <div className={styles.blokUst}>
                  <span className={styles.blokDers}>{b.ders}</span>
                  <Isaret durum={b.durum} />
                </div>
                <span className={styles.blokKonu}>{b.konu}</span>
                <span className={styles.blokSure}>{b.sure} dk</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────── Kayıt formu ─── */

const EMPTY = {
  first_name: '', last_name: '', username: '', email: '', password: '', password2: '',
};

/**
 * Rehber hesabı açma formu. `/kayit` sayfasının aynı işi yapan gömülü hâli.
 */
function SignupForm() {
  const navigate = useNavigate();
  const { saveSession } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [globalError, setGlobalError] = useState('');
  const [loading, setLoading] = useState(false);

  const change = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((p) => ({ ...p, [name]: undefined }));
    setGlobalError('');
  };

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setGlobalError('');
    if (form.password !== form.password2) {
      setErrors({ password2: ['Şifreler eşleşmiyor.'] });
      return;
    }
    setLoading(true);
    try {
      const { data } = await registerCounselor({
        username: form.username,
        email: form.email,
        password: form.password,
        first_name: form.first_name,
        last_name: form.last_name,
        // Sürüm gönderilmiyor; sunucu yürürlükteki sürümü yazıyor.
        consents: ['aydinlatma', 'acik_riza'],
      });

      /* Kayıt TOKEN DÖNDÜRMÜYOR: hesap açılıyor ama e-postaya giden kod
         girilene kadar kullanılamıyor (auth-contract §5.1b). Doğrulama adımı
         `/kayit` sayfasında duruyor ve oradaki stillere bağlı, bu yüzden
         adımı kopyalamak yerine oraya yönlendiriyoruz. `saveSession`
         koşulsuz çağrılırsa token'sız gövdeden localStorage'a `"undefined"`
         yazılıyor ve uygulama bir sonraki açılışta beyaz sayfaya dönüyor. */
      if (data.email_verification_required) {
        navigate('/kayit', {
          replace: true,
          state: { verify: { username: data.username, email: data.email } },
        });
        return;
      }

      saveSession(data.access, data.refresh, data.user);
      navigate('/panel');
    } catch (err) {
      if (err.response?.status === 400) setErrors(err.response.data);
      else setGlobalError('Kayıt başarısız. Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }

  const err = (name) => (errors[name] ? <span className={styles.fieldError}>{errors[name][0]}</span> : null);

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.formSatir}>
        <label className={styles.field}>
          Ad
          <input className={styles.input} name="first_name" value={form.first_name}
                 onChange={change} autoComplete="given-name" required />
          {err('first_name')}
        </label>
        <label className={styles.field}>
          Soyad
          <input className={styles.input} name="last_name" value={form.last_name}
                 onChange={change} autoComplete="family-name" required />
          {err('last_name')}
        </label>
      </div>

      <div className={styles.formSatir}>
        <label className={styles.field}>
          Kullanıcı adı
          <input className={styles.input} name="username" value={form.username}
                 onChange={change} autoComplete="username" required />
          {err('username')}
        </label>
        <label className={styles.field}>
          E-posta
          <input className={styles.input} type="email" name="email" value={form.email}
                 onChange={change} autoComplete="email" required />
          {err('email')}
        </label>
      </div>

      <div className={styles.formSatir}>
        <label className={styles.field}>
          Şifre
          <input className={styles.input} type="password" name="password" value={form.password}
                 onChange={change} autoComplete="new-password" required />
          {err('password')}
        </label>
        <label className={styles.field}>
          Şifre (tekrar)
          <input className={styles.input} type="password" name="password2" value={form.password2}
                 onChange={change} autoComplete="new-password" required />
          {err('password2')}
        </label>
      </div>

      {globalError && <p className={styles.formError}>{globalError}</p>}

      <button className={styles.btnAna} type="submit" disabled={loading}>
        {loading ? 'Hesap oluşturuluyor…' : 'Hesabı oluştur'}
      </button>

      <p className={styles.formAlt}>
        Hesabınız var mı? <Link to="/giris" className={styles.link}>Giriş yapın</Link>
      </p>
    </form>
  );
}

/* ─────────────────────────────────────────────────────────── İçerik ─── */

/* Katalogdan gerçek konu adları (maarif göçü 0054). İddia yerine kanıt:
   ziyaretçi kendi dersinin adını listede görünce başka söze gerek kalmıyor. */
const MAARIF_ORNEK = [
  { ders: 'Matematik', konular: ['Bölme ve Bölünebilme', 'Asal Çarpanlara Ayırma', 'Algoritma ve Bilişim'] },
  { ders: 'Geometri', konular: ['Dik Üçgende Trigonometrik Oranlar', 'Özel Dörtgenler', 'Benzer Üçgenler'] },
  { ders: 'Fizik', konular: ['Dalgalar', 'Basınç ve Kaldırma Kuvveti', 'Hareket ve Kuvvet'] },
  { ders: 'Kimya', konular: ['Atom ve Periyodik Sistem', 'Kimyasal Bağlar', 'Bileşiklerin Adlandırılması'] },
  { ders: 'Biyoloji', konular: ['Destek ve Hareket Sistemi', 'Bağışıklık Sistemi', 'Boşaltım Sistemi'] },
];

const ROLLER = [
  {
    ad: 'Rehber',
    nerede: 'Tarayıcıdan',
    is: 'Yazar',
    yapar: [
      'Haftalık programı sürükle-bırak kurar, şablon kaydeder, rutine bağlar',
      'Deneme sonucunu, konu ilerlemesini, kitaplığı ve görüşme takvimini yönetir',
      'Haftayı onaylar — onaylanan hafta kapanır ve veliye açılır',
    ],
    yapamaz: 'Öğrencinin şifresini göremez.',
  },
  {
    ad: 'Öğrenci',
    nerede: 'Telefondan',
    is: 'İşaretler',
    yapar: [
      'Bugünün görevlerini açar, yaptıkça işaretler: yapıldı, yarım, yapılmadı',
      'Kendi görevini ekler, deneme sonucunu girer, konu seviyesini günceller',
      'Netini ve haftalık uyumunu kendi görür',
    ],
    yapamaz: 'Rehberin verdiği görevin süresini değiştiremez, o görevi silemez; hafta onaylandıktan sonra o haftaya hiç yazamaz.',
  },
  {
    ad: 'Veli',
    nerede: 'Telefondan',
    is: 'İzler',
    yapar: [
      'Deneme sonuçlarını ders ders görür',
      'Onaylanmış haftaları, uyum yüzdesini ve haftalık çalışma saatini görür',
      'Konu takip listesini ve görüşme takvimini görür',
    ],
    yapamaz: 'Hiçbir şeyi değiştiremez. Onaylanmamış haftayı göremez; kitaplık ve kişisel hedefler veliye kapalıdır.',
  },
];

const SSS = [
  {
    q: 'Öğrencim bana nasıl bağlanıyor?',
    a: `Hesabınız açılınca size özel, değişmeyen bir davet kodu üretiliyor.
        Öğrenci kendi hesabını açıp bu kodu giriyor ve listenize düşüyor.
        Şifresini siz görmüyorsunuz.`,
  },
  {
    q: 'Veliyi kim davet ediyor?',
    a: `Siz. Gönderdiğiniz kod tek kullanımlık ve yalnız o öğrenci için
        geçerli. Veli bağlandıktan sonra da yalnızca izler.`,
  },
  {
    q: 'Uygulama mağazalarda mı?',
    a: `Henüz değil; iki uygulamanın da yayın süreci sürüyor. Öğrenci ve veli
        bugün telefonun tarayıcısından giriyor — kurulum gerekmiyor. Mağazaya
        girdiklerinde buraya bağlantılarını koyacağız.`,
  },
  {
    q: 'Ücreti ne?',
    a: `Şu an ücretsiz. Ödeme altyapısı kurulmadı; fiyatlandırma
        hazır olduğunda mevcut hesaplara önceden haber vereceğiz.`,
  },
  {
    q: 'Hesabımı silersem öğrencilerime ne oluyor?',
    a: `Öğrenciler silinmez; yalnızca sizinle bağlantıları kesilir, programları
        ve deneme geçmişi kendilerinde kalır. Silmeden önce neyin kalıcı olarak
        gideceğini sayısıyla gösteriyoruz.`,
  },
];

/* ──────────────────────────────────────────────────────────── Sayfa ─── */

export default function Welcome() {
  const [acikSoru, setAcikSoru] = useState(null);

  function kayitAc() {
    document.getElementById('kayit')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className={styles.sayfa}>

      <nav className={styles.nav}>
        <div className={styles.navIc}>
          <Logo height={30} className={styles.marka} />
          <div className={styles.navBaglar}>
            <a href="#maarif" className={styles.navBag}>Maarif</a>
            <a href="#taraflar" className={styles.navBag}>Kimler kullanıyor</a>
            <a href="#sss" className={styles.navBag}>Sorular</a>
          </div>
          <div className={styles.navSag}>
            <ThemeToggle />
            <Link to="/giris" className={styles.navGiris}>Giriş yap</Link>
            <button type="button" onClick={kayitAc} className={styles.btnAna}>
              Hesap aç
            </button>
          </div>
        </div>
      </nav>

      {/* ── Kahraman ──
           Başlık solda, tahta sağda. Tahta sahte bir tarayıcı penceresi
           içinde DEĞİL: ürünün kendisi gösteriliyor, çerçevesi değil. */}
      <header className={styles.kahraman}>
        <div className={styles.kahramanIc}>
          <div className={styles.kahramanMetin}>
            <h1 className={styles.baslik}>
              Programı yaz.<br />
              Öğrenci işaretlesin.<br />
              Veli görsün.
            </h1>
            <p className={styles.girisMetni}>
              Öğrenci koçluğunun Excel'e, deftere ve WhatsApp'a dağılan tarafı
              tek ekranda: haftalık program, deneme netleri, konu takibi.
              Rehber tarayıcıdan yönetir; öğrenci ve veli kendi tarafını
              telefonundan görür.
            </p>
            <div className={styles.kahramanEylem}>
              <button type="button" onClick={kayitAc} className={styles.btnAna}>
                Hesap aç
              </button>
              <span className={styles.kahramanNot}>
                Şu an ücretsiz — ödeme altyapısı henüz kurulmadı.
              </span>
            </div>
          </div>
          <div className={styles.kahramanTahta}>
            <Tahta />
          </div>
        </div>
      </header>

      {/* ── Maarif — ürünün ayırt edici yeri ── */}
      <section className={styles.maarif} id="maarif">
        <div className={styles.bolumIc}>
          <div className={styles.maarifGrid}>
            <div className={styles.maarifMetin}>
              <h2 className={styles.bolumBaslik}>
                2028'de sınava girecek öğrencinin konuları zaten içinde
              </h2>
              <p className={styles.bolumMetin}>
                Maarif Modeli'ne uygun beceri temelli sorular 2028'den itibaren
                YKS'de uygulanacak. Bugünün 11. sınıfı o sınava girecek ilk
                kohort — ve o müfredatın konu listesi henüz çoğu kaynakta yok.
              </p>
              <p className={styles.bolumMetin}>
                Rehberim'in konu kataloğu bakanlığın yayımladığı öğretim
                programından çıkarıldı ve test kitabı diline çevrildi:
                9, 10 ve 11. sınıf için <strong>117 konu</strong>. Blok
                açarken seçtiğiniz ad, kazanım cümlesi değil çalışılan konu.
              </p>
              <p className={styles.bolumMetinKucuk}>
                12. sınıf ve mezunlar eski müfredatta kalıyor. Hangi listenin
                geleceğini öğrencinin sınıfı belirliyor; siz seçmiyorsunuz.
              </p>
            </div>
            <div className={styles.konuKart}>
              {MAARIF_ORNEK.map((d) => (
                <div key={d.ders} className={styles.konuSatir}>
                  <span className={styles.konuDers}>{d.ders}</span>
                  <ul className={styles.konuListe}>
                    {d.konular.map((k) => <li key={k}>{k}</li>)}
                  </ul>
                </div>
              ))}
              <p className={styles.konuAlt}>Katalogdan örnekler</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Üç taraf ──
           Kullanıcı isteği (7 Ara 2026): her rolün ne gördüğü kadar ne
           YAPAMADIĞI da yazsın. Veli tarafında bu doğrudan bir satış
           argümanı — rehber, velinin neye erişemeyeceğini bilerek davet
           ediyor. */}
      <section className={styles.taraflar} id="taraflar">
        <div className={styles.bolumIc}>
          <h2 className={styles.bolumBaslik}>Üç taraf, tek veri</h2>
          <p className={styles.bolumMetin}>
            Herkes aynı haftaya bakar ama yetkileri ayrıdır. Kimin neyi
            değiştiremediği, neyi görebildiği kadar önemli.
          </p>

          <div className={styles.rolAkis}>
            {ROLLER.map((r) => (
              <article key={r.ad} className={styles.rol}>
                <header className={styles.rolBas}>
                  <h3 className={styles.rolAd}>{r.ad}</h3>
                  <span className={styles.rolIs}>{r.is}</span>
                  <span className={styles.rolNerede}>{r.nerede}</span>
                </header>
                <ul className={styles.rolListe}>
                  {r.yapar.map((y) => <li key={y}>{y}</li>)}
                </ul>
                <p className={styles.rolYapamaz}>{r.yapamaz}</p>
              </article>
            ))}
          </div>

          <div className={styles.uygulama}>
            <div className={styles.uygulamaMetin}>
              <h3 className={styles.altBaslik}>Öğrenci ve veli tarafı</h3>
              <p className={styles.bolumMetin}>
                Kurulum gerekmiyor: ikisi de telefonun tarayıcısından giriyor.
                {MAGAZADA_VAR
                  ? ' Uygulamaları mağazalardan da indirebilirler.'
                  : ' Mağaza sürümlerinin yayın süreci sürüyor.'}
              </p>
              <div className={styles.uygulamaBaglar}>
                <a href={OGRENCI_WEB} className={styles.btnIkincil}
                   target="_blank" rel="noopener noreferrer">
                  Öğrenci girişi
                </a>
                <a href={VELI_WEB} className={styles.btnIkincil}
                   target="_blank" rel="noopener noreferrer">
                  Veli girişi
                </a>
                {IOS_URL && (
                  <a href={IOS_URL} className={styles.btnIkincil}
                     target="_blank" rel="noopener noreferrer">App Store</a>
                )}
                {ANDROID_URL && (
                  <a href={ANDROID_URL} className={styles.btnIkincil}
                     target="_blank" rel="noopener noreferrer">Google Play</a>
                )}
              </div>
            </div>
            <div className={styles.ekranlar}>
              <figure className={styles.ekran}>
                <img src="/app-ogrenci.webp" width="515" height="1120" loading="lazy"
                     alt="Öğrenci uygulamasında günün görevleri ve tamamlama işaretleri" />
                <figcaption>Öğrenci — günün görevleri</figcaption>
              </figure>
              <figure className={styles.ekran}>
                <img src="/app-veli.webp" width="515" height="1120" loading="lazy"
                     alt="Veli uygulamasında haftanın özeti: uyum yüzdesi, çalışma süresi ve son deneme neti" />
                <figcaption>Veli — haftanın özeti</figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* ── Kayıt ── */}
      <section className={styles.kayit} id="kayit">
        <div className={styles.bolumIc}>
          <div className={styles.kayitGrid}>
            <div>
              <h2 className={styles.bolumBaslik}>Rehber hesabı açın</h2>
              <p className={styles.bolumMetin}>
                Hesap yalnızca rehber içindir. Öğrenci ve veli kendi hesabını
                açar, sizin davet kodunuzla bağlanır. Davet kodunuz hesapla
                birlikte üretilir ve değişmez.
              </p>
              <p className={styles.bolumMetinKucuk}>
                Hesabınızı istediğiniz zaman silebilirsiniz. Verinin ne kadar
                tutulduğu <Link to="/gizlilik" className={styles.link}>Kişisel
                Verilerin Korunması</Link> sayfasında yazıyor.
              </p>
            </div>
            <div className={styles.kayitKart}>
              <SignupForm />
            </div>
          </div>
        </div>
      </section>

      {/* ── Sorular ── */}
      <section className={styles.sss} id="sss">
        <div className={styles.bolumIc}>
          <h2 className={styles.bolumBaslik}>Sorular</h2>
          <div className={styles.sssListe}>
            {SSS.map((s, i) => (
              <div key={s.q} className={styles.soru}>
                <button
                  type="button"
                  className={styles.soruBas}
                  onClick={() => setAcikSoru(acikSoru === i ? null : i)}
                  aria-expanded={acikSoru === i}
                >
                  {s.q}
                  <span className={styles.soruIsaret} aria-hidden="true">
                    {acikSoru === i ? '–' : '+'}
                  </span>
                </button>
                {acikSoru === i && <p className={styles.soruCevap}>{s.a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className={styles.altlik} id="iletisim">
        <div className={styles.bolumIc}>
          <div className={styles.altlikGrid}>
            <Logo height={26} />
            <div className={styles.altlikBaglar}>
              <a href="mailto:destek@rehberim.xyz" className={styles.link}>destek@rehberim.xyz</a>
              <Link to="/gizlilik" className={styles.link}>Kişisel Verilerin Korunması</Link>
              <Link to="/hesap-silme" className={styles.link}>Hesap silme</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
