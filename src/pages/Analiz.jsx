/* Karne — öğrencinin denemeleri, programı, konuları ve hedeflerinden çıkan
 * ders ders rapor. Sayfanın kendisi hesap yapmaz: bütün sayılar, dereceler ve
 * bulgu cümleleri `GET /api/analysis/` yanıtından geliyor (api-reference
 * §5.11). Eşikler ve ağırlıklar sunucuda tek yerde dursun diye böyle.
 *
 * İki durumu var (kullanıcı kararı, 2 Ocak 2027):
 *
 * - **Açılış.** Öğrenci seçili değilken karne değil bir başlangıç ekranı
 *   çıkıyor: arama, bugünün görüşmeleri, son bakılan karneler. Rehber sayfaya
 *   "şu öğrenciye bakayım" diye geliyor; listenin ilk öğrencisinin karnesini
 *   açmak o niyetin cevabı değildi, üstelik yanlış öğrenciyle karşılaşmak
 *   rehberi her seferinde seçiciye gönderiyordu.
 * - **Karne.** Seçim adreste (`/analiz?ogrenci=7`), yani görüşme öncesi
 *   bağlantı paylaşılabiliyor ve tarayıcı geri tuşu çalışıyor.
 *
 * Seçim bir açılır liste değil **arama**: rehberin otuz öğrencisi varken
 * listeden ad aramak yazmaktan yavaş.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, AlertCircle, CheckCircle2, Info, Printer, CircleDashed,
  Search, CalendarClock, History, X, ChevronDown, Sparkles,
} from 'lucide-react';
import {
  Card, Avatar, Button, EmptyState, Spinner, LoadError, ProgressBar,
} from '../components/ui';
import { listStudents } from '../api/students';
import { listAppointments } from '../api/appointments';
import { getStudentAnalysis, ALAN_ETIKET } from '../api/analysis';
import s from './Analiz.module.css';

const cx = (...parts) => parts.filter(Boolean).join(' ');

const FIELD_LABEL = { say: 'Sayısal', ea: 'Eşit Ağırlık', soz: 'Sözel' };
const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
};
/** Sayıyı Türkçe yazar: 16.4 → "16,4". Backend cümleleri zaten virgüllü. */
const nf = (v, hane = 1) => (v == null ? '—' : v.toFixed(hane).replace(/[.,]0$/, '').replace('.', ','));
const fmtHours = (min) => {
  if (!min) return '0 sa';
  if (min < 60) return `${min} dk`;
  return `${nf(min / 60)} sa`;
};
const bugun = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Aramayı Türkçe'ye göre katlar: "ÇAĞRI" ve "cagri" aynı şeyi bulmalı.
 *  `toLocaleLowerCase('tr')` I/İ ayrımını doğru yapıyor; şapkalı harfleri de
 *  ASCII karşılığına indiriyoruz ki klavyeden hızlı yazan rehber bulsun. */
const trFold = (metin) =>
  (metin ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h]);

/* ---------- Son bakılanlar (yalnız bu tarayıcıda) ---------- */

const SON_ANAHTAR = 'rehberim.karne.son';
const SON_SINIR = 6;

function sonBakilanlar() {
  try {
    const ham = JSON.parse(localStorage.getItem(SON_ANAHTAR) ?? '[]');
    return Array.isArray(ham) ? ham.filter((x) => x && x.id) : [];
  } catch {
    return [];   // bozuk kayıt listeyi çökertmesin
  }
}

function sonBakilanaEkle(ogrenci) {
  try {
    const liste = [
      { id: ogrenci.id, name: ogrenci.name },
      ...sonBakilanlar().filter((x) => x.id !== ogrenci.id),
    ].slice(0, SON_SINIR);
    localStorage.setItem(SON_ANAHTAR, JSON.stringify(liste));
  } catch {
    /* Depolama kapalıysa (gizli sekme, kota) liste boş kalır; karne çalışır. */
  }
}

/* ---------- Sayfa ---------- */

export default function Analiz() {
  const [params, setParams] = useSearchParams();
  const [students, setStudents] = useState(null);
  const [listFailed, setListFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    listStudents()
      .then((d) => alive && setStudents(d))
      .catch(() => alive && setListFailed(true));
    return () => { alive = false; };
  }, []);

  const secili = params.get('ogrenci');
  const aktif = useMemo(
    () => students?.find((x) => String(x.id) === String(secili)) ?? null,
    [students, secili],
  );

  const sec = useCallback(
    (ogrenci) => setParams(ogrenci ? { ogrenci: String(ogrenci.id) } : {}),
    [setParams],
  );

  if (listFailed) return <LoadError title="Öğrenci listesi yüklenemedi" />;
  if (!students) return <Card><div className={s.center}><Spinner /></div></Card>;
  if (!students.length) {
    return (
      <Card>
        <EmptyState
          icon={<CircleDashed size={22} />}
          title="Öğrenci yok"
          text="Karne için önce listenize bir öğrenci bağlanmalı."
        />
      </Card>
    );
  }

  if (!aktif) return <Baslangic students={students} onSec={sec} />;

  return (
    <div className={s.page}>
      <div className={s.bar} data-print="hide">
        <OgrenciArama
          students={students}
          onSec={sec}
          placeholder={aktif.name}
          className={s.barArama}
        />
        <Button variant="soft" onClick={() => setParams({})} title="Başlangıca dön">
          <X size={15} /> Kapat
        </Button>
        <Button variant="soft" onClick={() => window.print()}>
          <Printer size={15} /> Yazdır
        </Button>
      </div>

      <Karne student={aktif} key={aktif.id} />
    </div>
  );
}

/* ---------- Açılış ---------- */

function Baslangic({ students, onSec }) {
  const [randevular, setRandevular] = useState(null);
  const son = useMemo(sonBakilanlar, []);

  useEffect(() => {
    let alive = true;
    listAppointments()
      .then((d) => alive && setRandevular(d))
      .catch(() => alive && setRandevular([]));   // takvim düşerse arama çalışsın
    return () => { alive = false; };
  }, []);

  const gun = bugun();
  const bugunkuler = (randevular ?? [])
    .filter((r) => r.date === gun && r.studentId)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  const ogrenciBul = (id) => students.find((x) => x.id === id) ?? null;

  return (
    <div className={s.acilis}>
      <Card className={s.aramaKart}>
        <OgrenciArama
          students={students}
          onSec={onSec}
          autoFocus
          buyuk
          placeholder="Öğrenci ara"
          className={s.buyukArama}
        />
      </Card>

      <div className={s.ikili}>
        <Card>
          <h3 className={s.baslik}><CalendarClock size={15} /> Bugün görüşmen olanlar</h3>
          {randevular === null ? (
            <div className={s.center}><Spinner /></div>
          ) : bugunkuler.length === 0 ? (
            <p className={s.bos}>Bugün için takvimde görüşme yok.</p>
          ) : (
            <ul className={s.satirList}>
              {bugunkuler.map((r) => {
                const ogr = ogrenciBul(r.studentId);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={s.satir}
                      onClick={() => ogr && onSec(ogr)}
                      disabled={!ogr}
                    >
                      <Avatar name={r.student?.name ?? ''} color={ogr?.color} size="sm" />
                      <span className={s.satirAd}>{r.student?.name ?? 'Öğrenci'}</span>
                      <span className={s.satirYan}>
                        {r.time && <span className={s.saat}>{r.time}</span>}
                        {r.category}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className={s.baslik}><History size={15} /> Son bakılanlar</h3>
          {son.length === 0 ? (
            <p className={s.bos}>Henüz karne açmadın.</p>
          ) : (
            <ul className={s.satirList}>
              {son.map((k) => {
                const ogr = ogrenciBul(k.id);
                return (
                  <li key={k.id}>
                    <button
                      type="button"
                      className={s.satir}
                      onClick={() => ogr && onSec(ogr)}
                      disabled={!ogr}
                    >
                      <Avatar name={k.name} color={ogr?.color} size="sm" />
                      <span className={s.satirAd}>{k.name}</span>
                      {/* Listeden çıkmış öğrencinin karnesi açılamaz. */}
                      <span className={s.satirYan}>{ogr ? ogr.grade : 'listede yok'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ---------- Arama ---------- */

function OgrenciArama({ students, onSec, placeholder, className, autoFocus, buyuk }) {
  const [sorgu, setSorgu] = useState('');
  const [acik, setAcik] = useState(false);
  const [imlec, setImlec] = useState(0);
  const sarmal = useRef(null);

  const sonuclar = useMemo(() => {
    const q = trFold(sorgu).trim();
    const liste = q
      ? students.filter((o) => trFold(o.name).includes(q))
      : students;
    return liste.slice(0, 8);
  }, [students, sorgu]);

  useEffect(() => { setImlec(0); }, [sorgu]);

  /* Dışarı tıklayınca kapan: odak kaybına bakmak yetmiyor, listedeki düğmeye
     tıklamak da odağı taşıyor ve seçim gerçekleşmeden liste kapanıyordu. */
  useEffect(() => {
    if (!acik) return undefined;
    const kapat = (e) => {
      if (sarmal.current && !sarmal.current.contains(e.target)) setAcik(false);
    };
    document.addEventListener('mousedown', kapat);
    return () => document.removeEventListener('mousedown', kapat);
  }, [acik]);

  const secVe = (ogrenci) => {
    setSorgu('');
    setAcik(false);
    onSec(ogrenci);
  };

  const tus = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAcik(true);
      setImlec((i) => Math.min(i + 1, sonuclar.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setImlec((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && sonuclar[imlec]) {
      e.preventDefault();
      secVe(sonuclar[imlec]);
    } else if (e.key === 'Escape') {
      setAcik(false);
    }
  };

  return (
    <div className={cx(s.arama, className)} ref={sarmal}>
      <div className={cx(s.aramaKutu, buyuk && s.aramaKutuBuyuk)}>
        <Search size={buyuk ? 18 : 15} className={s.aramaIkon} aria-hidden="true" />
        <input
          type="text"
          className={s.aramaGirdi}
          value={sorgu}
          placeholder={placeholder}
          aria-label="Öğrenci ara"
          autoComplete="off"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- açılışın tek işi bu
          autoFocus={autoFocus}
          onChange={(e) => { setSorgu(e.target.value); setAcik(true); }}
          onFocus={() => setAcik(true)}
          onKeyDown={tus}
        />
      </div>

      {acik && (
        <ul className={s.sonucList}>
          {sonuclar.length === 0 ? (
            <li className={s.sonucBos}>Eşleşen öğrenci yok.</li>
          ) : (
            sonuclar.map((o, i) => (
              <li key={o.id}>
                <button
                  type="button"
                  className={cx(s.sonuc, i === imlec && s.sonucSecili)}
                  onMouseEnter={() => setImlec(i)}
                  onClick={() => secVe(o)}
                >
                  <Avatar name={o.name} color={o.color} size="sm" />
                  <span className={s.sonucAd}>{o.name}</span>
                  <span className={s.sonucYan}>
                    {o.grade}
                    {o.study_field && ` · ${FIELD_LABEL[o.study_field] ?? o.study_field}`}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/* ---------- Karne ---------- */

const BULGU_IKON = { kritik: AlertTriangle, dikkat: AlertCircle, iyi: CheckCircle2, bilgi: Info };

/* Derece → renk. Eşikler backend'de; burada yalnız adın karşılığı var. */
const DERECE_CLASS = {
  'güçlü': 'dereceCokIyi',
  iyi: 'dereceIyi',
  orta: 'dereceOrta',
  'gelişim aşamasında': 'dereceZayif',
  'öncelikli alan': 'dereceCokZayif',
};

/* ---------- Yükleme ilerlemesi ---------- */

/** Sunucu ilerleme bildirmiyor: tek istek gidiyor, yanıta kadar arada haber
 *  gelmiyor. Çubuk bu yüzden işin ne kadarının bittiğini **ölçmüyor**, geçen
 *  süreyi gösteriyor — hızlı başlayıp yavaşlayan bir eğriyle %96'ya yaklaşıyor,
 *  %100'e yalnız yanıt gelince çıkıyor. Sabit hızla dolan bir çubuk bitiş saati
 *  vaat eder; tutmayınca da dolu dolu durup donmuş görünür. Yavaşlayan çubuk
 *  yalnız "sürüyor" der, ki bildiğimiz tek şey o.
 *
 *  Aşama yazıları sunucunun gerçek sırası (kayıtlar → karşılaştırma → model →
 *  rapor), ama hangisinde olduğumuz süreden tahmin ediliyor. */
const ASAMALAR = [
  [0, 'Çalışma ve deneme kayıtları okunuyor'],
  [30, 'Netler, program ve konu takibi karşılaştırılıyor'],
  [60, 'Analiz ediliyor'],
  [85, 'Rapor hazırlanıyor'],
];

//: Eğrinin zaman sabiti. Yorumu önbellekte olan karne ~0,2 sn'de, model
//: çağıran karne 3-5 sn'de geliyor; 2 sn'lik sabit aşamaları o aralığa yayıyor
//: (%30 → 0,8 sn · %60 → 2,0 sn · %85 → 4,3 sn).
const SABIT = 2.0;
const TAVAN = 96;

function Ilerleme({ tamam, onBitti }) {
  const [yuzde, setYuzde] = useState(0);
  const [gorunur, setGorunur] = useState(false);
  const son = useRef(0);
  son.current = yuzde;

  // Önbellekten gelen karne için çubuğu hiç çizme: 160 ms'lik bir yanıp sönme
  // bekleme hissini azaltmaz, artırır.
  useEffect(() => {
    const t = setTimeout(() => setGorunur(true), 160);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (tamam) return undefined;
    const basla = Date.now();
    const t = setInterval(() => {
      const gecen = (Date.now() - basla) / 1000;
      setYuzde(Math.round(TAVAN * (1 - Math.exp(-gecen / SABIT))));
    }, 80);
    return () => clearInterval(t);
  }, [tamam]);

  useEffect(() => {
    if (!tamam) return undefined;
    // Çubuk daha yeni belirmişse doluşunu beklemenin anlamı yok.
    if (son.current < 25) { onBitti(); return undefined; }
    setYuzde(100);
    const t = setTimeout(onBitti, 280);
    return () => clearTimeout(t);
  }, [tamam, onBitti]);

  if (!gorunur) return <div className={s.ilerlemeYer} />;

  const [, asama] = ASAMALAR.filter(([esik]) => yuzde >= esik).at(-1);
  return (
    <div className={s.ilerleme}>
      <ProgressBar value={yuzde} className={s.ilerlemeRay} />
      <div className={s.ilerlemeAlt}>
        <span>{yuzde === 100 ? 'Hazır' : asama}</span>
        <span className={s.ilerlemeYuzde}>%{yuzde}</span>
      </div>
    </div>
  );
}

function Karne({ student }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [doldu, setDoldu] = useState(false);   // çubuk %100'ü gösterdi mi

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    setDoldu(false);
    getStudentAnalysis(student.id)
      .then((d) => {
        if (!alive) return;
        setData(d);
        sonBakilanaEkle(student);   // yalnız gerçekten açılan karne listeye girer
      })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [student, version]);

  const bitir = useCallback(() => setDoldu(true), []);

  if (failed) {
    return <LoadError title="Karne yüklenemedi" onRetry={() => setVersion((v) => v + 1)} />;
  }
  if (!data || !doldu) {
    return (
      <Card>
        <div className={s.yukleme}>
          <Ilerleme tamam={!!data} onBitti={bitir} />
        </div>
      </Card>
    );
  }

  const { summary: o, subjects, findings, dataGaps, comment, sinceLast } = data;
  const alanIci = subjects.filter((r) => r.inField);

  return (
    <div className={s.karne} data-print="area" data-tour="karne">
      <Card className={s.head}>
        <Avatar name={student.name} color={student.color} size="lg" />
        <div className={s.kimlik}>
          <h2 className={s.ad}>{student.name}</h2>
          <span className={s.meta}>
            {student.grade}
            {student.study_field && ` · ${FIELD_LABEL[student.study_field] ?? student.study_field}`}
            {data.period.from && ` · ${fmtDate(data.period.from)} – ${fmtDate(data.period.to)}`}
          </span>
        </div>
        {/* Puan gösterilmiyor (kullanıcı kararı, 2 Ocak 2027): 0-100'lük bir
            sayı karnede bir sınav notu gibi okunuyordu, oysa içinde kanaat da
            var. Sözcük aynı bilgiyi hak ettiği belirsizlikle söylüyor. */}
        {o.grade && (
          <div className={cx(s.genelDerece, s[DERECE_CLASS[o.grade]])}>
            {o.grade}
          </div>
        )}
      </Card>

      <div className={cx(s.ustSira, !comment && s.ustSiraTek)}>
        {comment && <Yorum yorum={comment} gecen={sinceLast} />}

        <Card className={s.statKart}>
          <div className={s.statRow}>
            <Stat label="Deneme" value={o.examCount}
              hint={o.lastExamDate ? `son: ${fmtDate(o.lastExamDate)}` : 'girilmemiş'} />
            <Stat label="Dört haftalık uyum"
              value={o.compliance4w != null ? `%${o.compliance4w}` : '—'}
              hint={`${o.weekCount} bitmiş hafta`}
              warn={o.compliance4w != null && o.compliance4w < 70} />
            <Stat label="Son ay çalışma" value={fmtHours(o.studyMinutes4w)}
              hint={`önceki ay ${fmtHours(o.studyMinutesPrev)}`} />
            <Stat label="Konu seviyesi"
              value={o.topicLevelAvg != null ? nf(o.topicLevelAvg, 2) : '—'}
              hint={`${o.topicCount} konunun ${o.weakTopics}'i gelişim aşamasında`} />
            {o.pendingApproval > 0 && (
              <Stat label="Onay bekleyen görev" value={o.pendingApproval} warn />
            )}
          </div>
        </Card>
      </div>

      <Card>
        {subjects.length === 0 ? (
          <EmptyState
            icon={<CircleDashed size={22} />}
            title="Ders satırı yok"
            text="Deneme, çalışma ya da konu seviyesi girildikçe dersler burada sıralanır."
          />
        ) : (
          <DersTablosu rows={alanIci} />
        )}
      </Card>

      <BulgularBolumu findings={findings} dataGaps={dataGaps} />
    </div>
  );
}

/** Karne tablosu — yalnız öğrencinin alanına düşen dersler.
 *
 *  Alan dışı dersler (sayısal öğrencide Edebiyat gibi) eskiden "Alan dışı —
 *  bulgu üretilmez" başlığı altında listeleniyordu; kullanıcı kararı
 *  (2 Ocak 2027): ekranda hiç durmasınlar. Karnede rehberin konuşacağı ders
 *  var, öğrencinin çözmediği ders değil. Satırlar uçtan gelmeye devam ediyor
 *  (`in_field: false`), yalnız çizilmiyor. */
function DersTablosu({ rows }) {
  return (
    <div className={s.tabloSar}>
      <table className={s.tablo}>
        <thead>
          <tr>
            <th className={s.thAd}>Ders</th>
            <th className={s.thNet}>Net</th>
            <th>Değişim</th>
            <th>Konu sev.</th>
            <th>Son ay</th>
            <th className={s.thDerece}>Durum</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => <DersSatiri key={r.subject} r={r} />)}
        </tbody>
      </table>
    </div>
  );
}

function DersSatiri({ r }) {
  const delta = r.netDelta;
  return (
    <tr>
      <td className={s.tdAd}>
        {r.label}
        {r.isSection && <span className={s.bolumRozet}>bölüm</span>}
      </td>
      {/* Net ve oranı tek hücrede: oran ayrı sütunken tablo yedi sayı
          genişliğinde oluyordu ve "%33" ile "2,00/6" aynı şeyi iki kez
          söylüyordu. Çubuk oranı bakmadan okutuyor. */}
      <td className={s.tdNet}>
        {r.netLast == null ? <span className={s.yok}>—</span> : (
          <>
            <span className={s.netSayi}>
              {nf(r.netLast, 2)}<span className={s.soru}> / {r.questionCount}</span>
            </span>
            <span className={s.netBar} aria-hidden="true">
              <span
                className={s.netDolu}
                style={{ width: `${Math.round(Math.max(0, Math.min(1, r.netRatio ?? 0)) * 100)}%` }}
              />
            </span>
          </>
        )}
      </td>
      <td>
        {delta == null || delta === 0 ? <span className={s.yok}>—</span> : (
          <span className={cx(s.delta, delta > 0 ? s.deltaArti : s.deltaEksi)}>
            {delta > 0 ? '▲' : '▼'} {nf(Math.abs(delta), 2)}
          </span>
        )}
      </td>
      <td>{r.topicAvg == null ? <span className={s.yok}>—</span> : nf(r.topicAvg, 2)}</td>
      <td>{r.studyMinutes ? fmtHours(r.studyMinutes) : <span className={s.yok}>—</span>}</td>
      <td className={s.tdDerece}>
        {r.grade
          ? <span className={cx(s.derece, s[DERECE_CLASS[r.grade]])}>{r.grade}</span>
          : <span className={s.yok}>—</span>}
      </td>
    </tr>
  );
}

/** Model yorumu — sabit bölümler, sabit sıra.
 *
 *  Bölüm başlıkları ve renkleri **burada**, metin modelde: model her karnede
 *  aynı yapıyı döndürüyor (api-reference §5.11), arayüz de onu aynı biçimde
 *  çiziyor. Serbest paragrafta her öğrencide başka bir düzen çıkıyordu.
 */
const YORUM_BOLUMLERI = [
  { alan: 'guclu', baslik: 'En güçlü yönler', sinif: 'bolumGuclu' },
  { alan: 'stabil', baslik: 'İstikrarlı kalanlar', sinif: 'bolumStabil' },
  { alan: 'gelisim', baslik: 'Gelişim alanları', sinif: 'bolumGelisim' },
  { alan: 'oneriler', baslik: 'Öneriler', sinif: 'bolumOneri' },
];

/** "Son analizden bu yana" — bu listeyi model DEĞİL biz yazıyoruz.
 *
 *  Çözülen ve süren sorunlar kural motorunun sakladığı anlık görüntüden
 *  geliyor (api-reference §5.11, `since_last`). Modelden bunları saymasını
 *  değil, ne anlama geldiklerini yorumlamasını istiyoruz — olgu uydurulabilir
 *  bir yerde durmasın. Karşılaştıracak geçmiş yoksa uç `null` gönderiyor ve
 *  bölüm hiç çizilmiyor. */
function GecenAnaliz({ gecen }) {
  const gruplar = [
    { anahtar: 'resolved', baslik: 'Çözülen', sinif: 'gecenCozulen' },
    { anahtar: 'ongoing', baslik: 'Süren', sinif: 'gecenSuren' },
  ].filter((g) => gecen[g.anahtar].length > 0);
  if (!gruplar.length) return null;

  return (
    <section className={cx(s.bolum, s.bolumGecen)}>
      <h4 className={s.bolumBaslik}>
        Son analizden bu yana
        <span className={s.gecenTarih}>{fmtDate(gecen.at.slice(0, 10))}</span>
      </h4>
      {gruplar.map(({ anahtar, baslik, sinif }) => (
        <div key={anahtar} className={s.gecenGrup}>
          <span className={cx(s.gecenEtiket, s[sinif])}>{baslik}</span>
          <ul className={s.bolumList}>
            {gecen[anahtar].map((b) => <li key={b.key}>{b.title}</li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Yorum({ yorum, gecen }) {
  return (
    <Card className={s.yorum}>
      <div className={s.yorumUst}>
        <Sparkles size={15} aria-hidden="true" />
        <span>Analiz</span>
      </div>

      {yorum.giris && <p className={s.girizgah}>{yorum.giris}</p>}

      {gecen && <GecenAnaliz gecen={gecen} />}

      {YORUM_BOLUMLERI.map(({ alan, baslik, sinif }) => {
        const maddeler = yorum[alan];
        if (!maddeler?.length) return null;   // boş başlık çizilmez
        return (
          <section key={alan} className={cx(s.bolum, s[sinif])}>
            <h4 className={s.bolumBaslik}>{baslik}</h4>
            <ul className={s.bolumList}>
              {maddeler.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}

/** Bulgular — **bölümün tamamı kapalı** açılıyor (kullanıcı kararı,
 *  2 Ocak 2027). Analiz zaten aynı veriyi cümleye dökmüş durumda; bulgular
 *  ham hâli görmek isteyen için duruyor, sayfayı baştan doldurmaları değil. */
function BulgularBolumu({ findings, dataGaps }) {
  const [acik, setAcik] = useState(false);
  const sayi = findings.length + dataGaps.length;
  if (sayi === 0) return null;

  return (
    <Card className={s.bulgularKart}>
      <button
        type="button"
        className={s.bolumAc}
        aria-expanded={acik}
        onClick={() => setAcik((v) => !v)}
      >
        <span className={s.baslik}>Bulgular</span>
        <span className={s.bolumSayi}>{sayi}</span>
        <ChevronDown className={cx(s.bulguOk, acik && s.bulguOkAcik)} size={16} aria-hidden="true" />
      </button>

      {acik && (
        <>
          <ul className={s.bulguList}>
            {findings.map((f) => <Bulgu key={f.key} f={f} />)}
          </ul>
          {dataGaps.length > 0 && (
            <ul className={s.eksikList}>
              {dataGaps.map((g) => <li key={g}>{g}</li>)}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

/** Bulgu satırı — **kapalı açılır** (kullanıcı kararı, 2 Ocak 2027).
 *  Sekiz bulgunun ayrıntısı birden açıkken sayfa duvara dönüyordu; başlıklar
 *  tek ekranda görünsün, ayrıntı isteyene açılsın. */
function Bulgu({ f }) {
  const [acik, setAcik] = useState(false);
  const Icon = BULGU_IKON[f.level] ?? Info;
  return (
    <li className={cx(s.bulgu, s[`bulgu_${f.level}`], acik && s.bulguAcik)}>
      <button
        type="button"
        className={s.bulguBas}
        aria-expanded={acik}
        onClick={() => setAcik((v) => !v)}
      >
        <Icon className={s.bulguIkon} size={17} aria-hidden="true" />
        <span className={s.bulguBaslik}>{f.title}</span>
        <span className={s.bulguAlan}>{ALAN_ETIKET[f.area] ?? ''}</span>
        <ChevronDown className={s.bulguOk} size={15} aria-hidden="true" />
      </button>
      {acik && <p className={s.bulguDetay}>{f.detail}</p>}
    </li>
  );
}

function Stat({ label, value, hint, warn }) {
  return (
    <div className={cx(s.stat, warn && s.statWarn)}>
      <span className={s.statLabel}>{label}</span>
      <span className={s.statValue}>{value}</span>
      {hint && <span className={s.statHint}>{hint}</span>}
    </div>
  );
}
