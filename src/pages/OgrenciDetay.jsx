import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, ChevronDown, BookOpen, ClipboardList, CalendarDays, Target, Check,
  ArrowUpDown, ShieldCheck, Lock, Trophy, CircleDashed,
  AlertTriangle, AlertCircle, CheckCircle2, Info,
} from 'lucide-react';
import {
  Card, Avatar, Badge, Button, Select, PillGroup, EmptyState, Spinner, ProgressBar, SearchInput,
  LoadError,
} from '../components/ui';
import { getStudent } from '../api/students';
import { listStudentBooks, getBook } from '../api/books';
import { listStudentExams } from '../api/exams';
import {
  getComplianceHistory, getProgramCompliance, getStudentPrograms, setProgramApproval,
  setTaskCompletion, nextCompletion, COMPLETION_LABEL, windowDays,
} from '../api/programs';
import { listSubjects, listTopics, blockLabel, flattenTopics } from '../api/catalog';
import { getTopicLevels, setTopicLevel } from '../api/topicProgress';
import { getStudentAchievements } from '../api/achievements';
import { getStudentAnalysis, ALAN_ETIKET } from '../api/analysis';
import s from './OgrenciDetay.module.css';

const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Dakika → "6,5 sa" / "45 dk". Uyum ve çalışma süreleri hep bu biçimde yazılır. */
const fmtHours = (min) => {
  if (!min) return '0 sa';
  if (min < 60) return `${min} dk`;
  return `${(min / 60).toFixed(1).replace('.', ',').replace(',0', '')} sa`;
};

const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const fmtMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};

const FIELD_LABEL = { say: 'Sayısal', ea: 'Eşit Ağırlık', soz: 'Sözel' };
const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
};

/* `tour`: tanıtım turunun sekmeyi bulup tıklaması için (bkz. components/tour).
   Görünür bir etkisi yok, yalnız hap `data-tour` niteliği taşır. Yalnız turun
   uğradığı sekmede var; tur yeni bir sekmeye uğrayacaksa oraya da eklenir. */
/* Sekmeler alfabetik (2 Oca 2027, kullanıcı isteği) — bir sekmeyi aramak
   yerine adından yerini bilmek için. Sayfa ilk sekmede, Başarımlar'da
   açılıyor (aynı gün, kullanıcı isteği); eskiden Kitaplar'da açılıyordu. */
const TABS = [
  { value: 'analiz', label: 'Analiz' },
  { value: 'basarimlar', label: 'Başarımlar', tour: 'sekme-basarimlar' },
  { value: 'denemeler', label: 'Denemeler' },
  { value: 'program', label: 'Ders Programı' },
  { value: 'kitaplar', label: 'Kitaplar' },
  { value: 'konular', label: 'Konu Takibi' },
];

export default function OgrenciDetay() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);
  /* Açılış sekmesi `TABS[0]` DEĞİL: alfabetik sıraya Analiz eklenince ilk sıra
     değişti, ama sayfanın Başarımlar'da açılması kullanıcının ayrı kararı
     (2 Oca 2027) — sıralama kararıyla birlikte kaymasın. */
  const [tab, setTab] = useState('basarimlar');

  useEffect(() => {
    let alive = true;
    getStudent(id).then((st) => {
      if (!alive) return;
      if (st) setStudent(st);
      else setNotFound(true);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [id]);

  if (notFound) {
    return (
      <div className={s.page}>
        <BackLink onClick={() => navigate('/ogrenciler')} />
        <Card>
          <EmptyState title="Öğrenci bulunamadı" text="Bu öğrenci mevcut değil veya erişiminiz yok." />
        </Card>
      </div>
    );
  }

  // Hata muhafızı spinner'dan ÖNCE: istek patladığında `student` sonsuza kadar
  // `null` kalıyor ve sayfa sonsuz spinner'a dönüyordu. `notFound` (öğrenci yok)
  // ile ayrı tutuluyor — biri yetki/varlık sorunu, öteki bağlantı sorunu.
  if (failed) {
    return (
      <div className={s.page}>
        <BackLink onClick={() => navigate('/ogrenciler')} />
        <LoadError title="Öğrenci bilgileri yüklenemedi" />
      </div>
    );
  }

  if (!student) {
    return <div className={s.center}><Spinner size={24} /></div>;
  }

  return (
    <div className={s.page}>
      <BackLink onClick={() => navigate('/ogrenciler')} />

      <Card className={s.header}>
        <Avatar name={student.name} color={student.color} size="lg" />
        <div className={s.headerText}>
          <h2 className={s.name}>{student.name}</h2>
          <div className={s.meta}>
            <span className={s.grade}>{student.grade}</span>
            {student.study_field && (
              <Badge tone="accent">{FIELD_LABEL[student.study_field] || student.study_field}</Badge>
            )}
          </div>
        </div>
      </Card>

      <PillGroup options={TABS} value={tab} onChange={setTab} className={s.tabs} />

      {/* Sekme içeriği tek bir sarmalda: tanıtım turu açık sekmenin içeriğini
          bütün olarak vurgulayabilsin. Sarmalın kendi stili yok. */}
      <div data-tour="ogrenci-icerik">
        {tab === 'analiz' && <AnalizTab student={student} onGoTab={setTab} />}
        {tab === 'kitaplar' && <KitaplarTab studentId={student.id} />}
        {tab === 'denemeler' && <DenemelerTab studentId={student.id} />}
        {tab === 'program' && <ProgramTab studentId={student.id} />}
        {tab === 'basarimlar' && <BasarimlarTab studentId={student.id} />}
        {tab === 'konular' && <KonuTakibiTab student={student} />}
      </div>
    </div>
  );
}

function BackLink({ onClick }) {
  return (
    <button type="button" className={s.back} onClick={onClick}>
      <ChevronLeft size={16} /> Öğrenciler
    </button>
  );
}

/** Sekme yükleme/hata/boş durumları için ortak sarmalayıcı.
 *
 *  `failed` muhafızı `loading`den ÖNCE geliyor ve bu sıra kritik: sekmelerin
 *  hepsi `loading={!veri}` kalıbını kullanıyor, yani istek hata aldığında veri
 *  sonsuza kadar `null` kalıyor ve spinner hiç durmuyordu. Hata durumu olmadan
 *  kullanıcıya ne olduğu söylenemiyor, yeniden deneme yolu da yok. */
function TabState({ loading, failed, onRetry, empty, emptyProps, children }) {
  if (failed) return <LoadError onRetry={onRetry} />;
  if (loading) return <div className={s.center}><Spinner size={22} /></div>;
  if (empty) return <Card><EmptyState {...emptyProps} /></Card>;
  return children;
}

/* ---------------- Analiz (kural motoru) ---------------- */

/* Bulgular sunucudan **sıralı** geliyor (kritik → dikkat → iyi → bilgi) ve
   cümleleri de orada kuruluyor; burada yalnız düzey → ikon/renk eşlemesi var.
   Yeniden sıralanmıyor: öncelik iki yerde yazılsaydı ikisi ayrışırdı.

   Satıra tıklamak bulgunun çıktığı sekmeye götürüyor — rehberin bir sonraki
   hareketi hep "ayrıntısına bakayım" oluyor, sekmeyi elle aramasın. */
const BULGU_IKON = { kritik: AlertTriangle, dikkat: AlertCircle, iyi: CheckCircle2, bilgi: Info };

function AnalizTab({ student, onGoTab }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    getStudentAnalysis(student.id)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [student.id, version]);

  if (failed) {
    return <LoadError title="Analiz yüklenemedi" onRetry={() => setVersion((v) => v + 1)} />;
  }
  if (!data) return <Card><div className={s.center}><Spinner /></div></Card>;

  const { summary: o, findings, dataGaps } = data;
  const duzeyClass = {
    kritik: s.bulguKritik, dikkat: s.bulguDikkat, iyi: s.bulguIyi, bilgi: s.bulguBilgi,
  };

  return (
    <Card>
      <div className={s.statRow}>
        <Stat
          label="Deneme"
          value={o.examCount}
          hint={o.lastExamDate ? `son: ${fmtDate(o.lastExamDate)}` : 'girilmemiş'}
        />
        <Stat
          label="Dört haftalık uyum"
          value={o.compliance4w != null ? `%${o.compliance4w}` : '—'}
          hint={`${o.weekCount} bitmiş hafta`}
          warn={o.compliance4w != null && o.compliance4w < 70}
        />
        <Stat
          label="Haftalık çalışma"
          value={`${String(o.weeklyHours4w).replace('.', ',')} sa`}
          hint="son dört haftada gerçekleşen"
        />
        <Stat
          label="Konu seviyesi"
          value={o.topicLevelAvg != null ? String(o.topicLevelAvg).replace('.', ',') : '—'}
          hint={`${o.weakTopics}/${o.topicCount} konu zayıf`}
        />
        {o.pendingApproval > 0 && (
          <Stat label="Onay bekleyen görev" value={o.pendingApproval} warn />
        )}
      </div>

      {findings.length === 0 ? (
        <EmptyState
          icon={<CircleDashed size={22} />}
          title="Bulgu yok"
          text="Deneme, program ve konu verisi biriktikçe bulgular burada görünür."
        />
      ) : (
        <ul className={s.bulguList}>
          {findings.map((f) => {
            const Icon = BULGU_IKON[f.level] ?? Info;
            const govde = (
              <>
                <Icon className={s.bulguIkon} size={17} aria-hidden="true" />
                <span className={s.bulguBaslik}>{f.title}</span>
                <span className={s.bulguAlan}>{ALAN_ETIKET[f.area] ?? ''}</span>
                <span className={s.bulguDetay}>{f.detail}</span>
              </>
            );
            return (
              <li key={f.key} className={cx(s.bulgu, duzeyClass[f.level])}>
                {f.tab ? (
                  <button type="button" className={s.bulguTus} onClick={() => onGoTab(f.tab)}>
                    {govde}
                    <ChevronRight className={s.bulguOk} size={15} aria-hidden="true" />
                  </button>
                ) : (
                  <div className={s.bulguTus}>{govde}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {dataGaps.length > 0 && (
        <ul className={s.eksikList}>
          {dataGaps.map((g) => <li key={g}>{g}</li>)}
        </ul>
      )}
    </Card>
  );
}

/* ---------------- Kitaplar ---------------- */
const BOOK_CAT_FILTERS = [
  { value: 'all', label: 'Tümü' },
  { value: 'tyt', label: 'TYT' },
  { value: 'ayt', label: 'AYT' },
  { value: 'genel', label: 'Genel' },
];
const BOOK_FORMAT_FILTERS = [
  { value: 'all', label: 'Tüm' },
  { value: 'konu_anlatimi', label: 'Konu' },
  { value: 'soru_bankasi', label: 'Soru' },
  { value: 'deneme', label: 'Deneme' },
];
const BOOK_SORTS = [
  { value: 'status', label: 'Duruma göre' },
  { value: 'name', label: 'Ada göre' },
  { value: 'topics', label: 'Konu sayısı' },
];
const BOOK_STATUS_RANK = { tamamlandi: 0, devam: 1, baslanmadi: 2 };
// Kitabın sınav kategorisi (ders etiketinin ön ekinden) ve baz ders adı
const bookCat = (b) => (b.subjectLabel?.startsWith('TYT ') ? 'tyt' : b.subjectLabel?.startsWith('AYT ') ? 'ayt' : 'genel');
const bookSubject = (b) => ((b.kind === 'okuma' || !b.subjectLabel) ? null : stripExamPrefix(b.subjectLabel));

/* Şeritteki "Okuma Kitapları" girdisinin anahtarı. Okuma kitabının dersi yok,
   bu yüzden ders adlarıyla aynı listeye bir takma anahtarla giriyor. */
const OKUMA_KEY = '__okuma';

function KitaplarTab({ studentId }) {
  const [books, setBooks] = useState(null);
  const [booksFailed, setBooksFailed] = useState(false);
  const [booksReload, setBooksReload] = useState(0);
  const [cat, setCat] = useState('all');       // TYT/AYT/Genel
  const [subj, setSubj] = useState(null);      // şeritte seçili ders; null = ilk sıradaki
  const [fmt, setFmt] = useState('all');       // Konu/Soru/Deneme
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('status');

  useEffect(() => {
    let alive = true;
    listStudentBooks(studentId)
      .then((d) => { if (alive) setBooks(d); })
      .catch(() => { if (alive) setBooksFailed(true); });
    return () => { alive = false; };
  }, [studentId, booksReload]);

  /* Şeride giren kitaplar: kategori ve arama burada süzülür ki şerit yalnız
     gerçekten kitabı olan dersleri göstersin. Biçim süzgeci BİLEREK dışarıda
     — o, seçili dersin içindeki bir daraltma; şeride girseydi biçim her
     değiştiğinde şerit ve seçili ders altından kayardı. */
  const matching = useMemo(() => {
    let list = books || [];
    if (cat !== 'all') list = list.filter((b) => bookCat(b) === cat);
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (q) {
      list = list.filter((b) => [b.label, b.title, b.author, b.subjectLabel, b.publisher]
        .filter(Boolean).some((x) => x.toLocaleLowerCase('tr-TR').includes(q)));
    }
    return list;
  }, [books, cat, query]);

  // Ders şeridi: dersler alfabetik, okuma kitapları en sonda tek girdi.
  const rail = useMemo(() => {
    const dersler = new Map();
    const okuma = [];
    matching.forEach((b) => {
      if (b.kind === 'okuma') { okuma.push(b); return; }
      const ad = bookSubject(b) || 'Dersi belirtilmemiş';
      if (!dersler.has(ad)) dersler.set(ad, []);
      dersler.get(ad).push(b);
    });
    const items = [...dersler.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'tr'))
      .map(([ad, list]) => ({ key: ad, label: ad, books: list }));
    if (okuma.length) items.push({ key: OKUMA_KEY, label: 'Okuma Kitapları', books: okuma });
    return items;
  }, [matching]);

  /* Seçim yoksa (ya da arama seçili dersi şeritten düşürdüyse) ilk ders
     açılır; şerit boşsa ana bölme "sonuç yok" gösterir. */
  const active = rail.find((x) => x.key === subj) || rail[0] || null;

  const listed = useMemo(() => {
    let arr = active ? active.books : [];
    if (fmt !== 'all') arr = arr.filter((b) => b.format === fmt);
    arr = [...arr];
    if (sortBy === 'name') arr.sort((a, b) => (a.title || a.label).localeCompare(b.title || b.label, 'tr'));
    else if (sortBy === 'topics') arr.sort((a, b) => (b.topicCount || 0) - (a.topicCount || 0));
    else arr.sort((a, b) => (BOOK_STATUS_RANK[a.status] ?? 9) - (BOOK_STATUS_RANK[b.status] ?? 9));
    return arr;
  }, [active, fmt, sortBy]);

  const mevcutKategoriler = new Set((books || []).map(bookCat));

  return (
    <TabState
      loading={!books}
      failed={booksFailed}
      onRetry={() => { setBooksFailed(false); setBooksReload((k) => k + 1); }}
      empty={books && books.length === 0}
      emptyProps={{ icon: <BookOpen size={22} />, title: 'Kitap yok', text: 'Öğrenci henüz kitaplığına kitap eklememiş.' }}
    >
      <div className={s.konuWrap}>
        <aside className={s.konuRail}>
          <div className={s.railTools}>
            {/* Süzgeç öğrencinin GERÇEKTEN sahip olduğu kategorilerle sınırlı
                (31 Eki 2026): 9/10/11'in kitapları okul dersi kitabı, TYT ve
                AYT düğmeleri her zaman boş sonuç veriyordu. Aynı kalıp deneme
                süzgecinde de var (`availableTypes`). */}
            <PillGroup
              options={BOOK_CAT_FILTERS.filter(
                (o) => o.value === 'all' || mevcutKategoriler.has(o.value)
              )}
              value={cat}
              onChange={(v) => { setCat(v); setSubj(null); }}
            />
            <SearchInput
              placeholder="Kitap ara (ör. 345, yayınevi)..."
              aria-label="Kitap ara"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <ul className={s.railList}>
            {rail.map((g) => {
              const on = active && active.key === g.key;
              const bitti = g.books.filter((b) => b.status === 'tamamlandi').length;
              return (
                <li key={g.key}>
                  <button
                    type="button"
                    className={`${s.railItem} ${on ? s.railItemOn : ''}`}
                    aria-current={on ? 'true' : undefined}
                    onClick={() => setSubj(g.key)}
                  >
                    <span className={s.railTop}>
                      <span className={s.railName}>{g.label}</span>
                      <span className={s.railAvg}>{bitti}/{g.books.length}</span>
                    </span>
                    <ProgressBar value={(bitti / g.books.length) * 100} />
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className={s.konuMain}>
          {!active ? (
            <Card><EmptyState icon={<BookOpen size={22} />} title="Sonuç yok" text="Bu filtreyle eşleşen kitap yok." /></Card>
          ) : (
            <>
              <header className={s.konuHead}>
                <div className={s.konuHeadTop}>
                  <h3 className={s.konuHeadName}>{active.label}</h3>
                  <div className={s.bookTools}>
                    <PillGroup options={BOOK_FORMAT_FILTERS} value={fmt} onChange={setFmt} />
                    <SortMenu value={sortBy} options={BOOK_SORTS} onChange={setSortBy} />
                  </div>
                </div>
                <div className={s.konuFacts}>
                  <span className={s.factAvg}>
                    {active.books.filter((b) => b.status === 'tamamlandi').length}
                  </span>
                  <span className={s.factAvgUnit}>/ {active.books.length} kitap bitti</span>
                  <span className={s.fact}>
                    <span className={s.factValue}>
                      {active.books.filter((b) => b.status === 'devam').length}
                    </span> devam ediyor
                  </span>
                  <span className={s.fact}>
                    <span className={s.factValue}>
                      {active.books.reduce((n, b) => n + (b.topicCount || 0), 0)}
                    </span> konu
                  </span>
                </div>
                <ProgressBar
                  value={(active.books.filter((b) => b.status === 'tamamlandi').length
                    / active.books.length) * 100}
                />
              </header>

              {listed.length === 0 ? (
                <Card><EmptyState icon={<BookOpen size={22} />} title="Sonuç yok" text="Bu biçimde kitap yok." /></Card>
              ) : (
                <div className={s.bookList}>{listed.map((b) => <BookRow key={b.id} book={b} />)}</div>
              )}
            </>
          )}
        </div>
      </div>
    </TabState>
  );
}

const bookStatusTone = (st) => (st === 'tamamlandi' ? 'success' : st === 'devam' ? 'warning' : 'neutral');

/** Tek kitap satırı — tıklayınca içindeki konuları (kitap özelindeki ilerleme) açar. */
function BookRow({ book }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [detailFailed, setDetailFailed] = useState(false);

  useEffect(() => {
    if (!open || detail) return undefined;
    let alive = true;
    setDetailFailed(false);
    getBook(book.id)
      .then((d) => { if (alive) setDetail(d); })
      // Kitabın içi `{!detail ? <Spinner/>}` ile bekliyor; hata durumunda
      // satır açıldığı gibi sonsuza kadar dönüyordu.
      .catch(() => { if (alive) setDetailFailed(true); });
    return () => { alive = false; };
  }, [open, detail, book.id]);

  const doneCount = detail ? detail.topics.filter((t) => t.done).length : null;

  return (
    <Card className={s.bookCard} pad={false}>
      <button type="button" className={s.bookHead} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`${s.chevron} ${open ? s.chevronOpen : ''}`}><ChevronRight size={16} /></span>
        <div className={s.bookMain}>
          <span className={s.bookLabel}>{book.title || book.label}</span>
          <div className={s.bookTags}>
            {book.subjectLabel && <Badge tone="cyan">{book.subjectLabel}</Badge>}
            {book.formatLabel && <Badge tone="neutral">{book.formatLabel}</Badge>}
            {book.author && <span className={s.bookMuted}>{book.author}</span>}
            {book.kind === 'ders' && book.topicCount != null && (
              <span className={s.bookMuted}>{book.topicCount} konu</span>
            )}
          </div>
        </div>
        <Badge tone={bookStatusTone(book.status)}>{book.statusLabel}</Badge>
      </button>

      {open && (
        <div className={s.bookBody}>
          {detailFailed ? (
            <p className={s.bookSummary}>
              Kitabın konuları yüklenemedi. Satırı kapatıp yeniden açmayı deneyin.
            </p>
          ) : !detail ? (
            <div className={s.center}><Spinner size={18} /></div>
          ) : detail.topics.length > 0 ? (
            <>
              <p className={s.bookSummary}>
                {doneCount} / {detail.topics.length} konu tamamlandı
              </p>
              <ul className={s.topicList}>
                {detail.topics.map((t) => (
                  <li key={t.id} className={`${s.topicItem} ${t.done ? s.topicDone : ''}`}>
                    <span className={s.topicCheck}>{t.done && <Check size={13} />}</span>
                    <span className={s.topicName}>{t.name}</span>
                    <span className={s.topicStatus}>{t.statusLabel}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className={s.bookMuted}>
              {detail.description || 'Bu kitap için konu takibi yok.'}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/* ---------------- Denemeler ---------------- */
// "TYT "/"AYT " ön ekini at (deneme kartında zaten tür rozeti var → kısa etiket).
const stripExamPrefix = (label = '') => label.replace(/^(TYT|AYT)\s+/, '');
const round2 = (n) => Math.round(n * 100) / 100;   // net için 2 ondalık (0.25 → 0.25)

/* Deneme kırılımının bölüm sırası (ÖSYM kitapçık sırası).
 *
 * Bölümlerin hangi dersleri kapsadığı **artık burada yazmıyor**: backend her
 * derse `section_key` veriyor ve bölüm satırlarını `is_section` ile
 * işaretliyor (api-reference → GET /api/subjects/). Listeyi iki yerde tutmak,
 * müfredat değiştiğinde birinin geride kalması demekti. Burada yalnız sıra
 * var — o bir sunum tercihi. */
const SECTION_ORDER = {
  tyt: ['tyt_tur', 'tyt_sos', 'tyt_mat', 'tyt_fen'],
  ayt: ['ayt_sos1', 'ayt_sos2', 'ayt_mat', 'ayt_fen'],
};

// AYT puan türleri: hangi bölümlerin netleri toplanır (ÖSYM YKS).
const AYT_FIELDS = [
  { label: 'Sayısal', short: 'SAY', keys: ['ayt_mat', 'ayt_fen'] },
  { label: 'Eşit Ağırlık', short: 'EA', keys: ['ayt_mat', 'ayt_sos1'] },
  { label: 'Sözel', short: 'SÖZ', keys: ['ayt_sos1', 'ayt_sos2'] },
];

const EXAM_TYPE_FILTERS = [
  { value: 'all', label: 'Tümü' },
  { value: 'tyt', label: 'TYT' },
  { value: 'ayt', label: 'AYT' },
];

const SORT_OPTIONS = [
  { value: 'new', label: 'En yeni' },
  { value: 'old', label: 'En eski' },
  { value: 'high', label: 'Yüksek net' },
  { value: 'low', label: 'Düşük net' },
];

/** Uygulama tarzına uyan özel sıralama dropdown'ı (native select yerine). */
function SortMenu({ value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  const current = options.find((o) => o.value === value);
  return (
    <div className={s.sortMenu} ref={ref}>
      <button type="button" className={s.sortBtn} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <ArrowUpDown size={14} />
        <span className={s.sortBtnLabel}>{current?.label}</span>
        <ChevronDown size={14} className={s.sortChevron} />
      </button>
      {open && (
        <div className={s.sortList} role="listbox">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={`${s.sortOption} ${o.value === value ? s.sortOptionActive : ''}`}
              onClick={() => { onChange(o.value); setOpen(false); }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DenemelerTab({ studentId }) {
  const [exams, setExams] = useState(null);
  const [examsFailed, setExamsFailed] = useState(false);
  const [examsReload, setExamsReload] = useState(0);
  const [byType, setByType] = useState({});   // { tyt: [subjects], ayt: [...] } katalog
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('new');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([listStudentExams(studentId), listSubjects()]).then(([ex, subs]) => {
      if (!alive) return;
      const grouped = { tyt: [], ayt: [] };
      subs
        .filter((x) => x.category === 'tyt' || x.category === 'ayt')
        .forEach((x) => grouped[x.category].push(x));
      setByType(grouped);
      setExams(ex);
    }).catch(() => { if (alive) setExamsFailed(true); });
    return () => { alive = false; };
  }, [studentId, examsReload]);

  /** Denemeyi sınav bölümlerine göre gruplar; girilmeyen ders 0 net gösterilir.
   *
   *  Net iki biçimde girilebiliyor (exam-contract v1.3): **bölüm bazında**
   *  (gerçek sonuç belgelerindeki gibi tek "TYT Fen" neti) ya da **ders
   *  bazında**. Hangisi girilmişse o gösterilir — ikisi aynı denemede
   *  bulunamaz, sunucu reddediyor. */
  function examGroups(exam) {
    const order = SECTION_ORDER[exam.type];
    const catalog = byType[exam.type];
    if (!order || !catalog || catalog.length === 0) {
      // Tür yoksa: tek grup, yalnızca girilen dersler.
      return [{ title: null, subjects: exam.subjectNets, totalNet: exam.totalNet, totalMax: null }];
    }
    const recorded = new Map(exam.subjectNets.map((n) => [n.subject, n]));

    return order
      .map((key) => {
        const section = catalog.find((sub) => sub.isSection && sub.sectionKey === key);
        const members = catalog.filter((sub) => !sub.isSection && sub.sectionKey === key);

        /* Bölüm satırı girilmişse onu göster. Bileşeni olmayan bölümde
           (TYT Türkçe zaten tam bir bölüm) her hâlükârda bölüm satırı. */
        const asSection = section && (recorded.has(section.id) || members.length === 0);
        const rows = (asSection ? [section] : members)
          .filter(Boolean)
          .map((sub) => {
            const rec = recorded.get(sub.id);
            return {
              id: sub.id,
              subjectLabel: sub.label,
              correct: rec ? rec.correct : 0,   // doğru
              net: rec ? rec.net : 0,           // net = doğru - yanlış/4
              max: sub.questionCount || null,   // soru sayısı
            };
          });

        return {
          key,
          title: section ? section.name : null,
          subjects: rows,
          totalNet: round2(rows.reduce((a, x) => a + x.net, 0)),
          totalMax: rows.reduce((a, x) => a + (x.max || 0), 0),
        };
      })
      .filter((g) => g.subjects.length > 0);
  }

  // Tür filtresi + ad araması + sıralama uygula.
  const visible = useMemo(() => {
    let list = exams || [];
    if (typeFilter !== 'all') list = list.filter((e) => e.type === typeFilter);
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (q) list = list.filter((e) => (e.name || '').toLocaleLowerCase('tr-TR').includes(q));
    const arr = [...list];
    if (sortBy === 'old') arr.sort((a, b) => (a.date < b.date ? -1 : 1));
    else if (sortBy === 'high') arr.sort((a, b) => b.totalNet - a.totalNet);
    else if (sortBy === 'low') arr.sort((a, b) => a.totalNet - b.totalNet);
    else arr.sort((a, b) => (a.date < b.date ? 1 : -1));   // en yeni
    return arr;
  }, [exams, typeFilter, sortBy, query]);

  // Hangi türler mevcut → boş filtre butonu göstermemek için (opsiyonel bilgi).
  const availableTypes = useMemo(
    () => new Set((exams || []).map((e) => e.type)),
    [exams]
  );

  return (
    <TabState
      loading={!exams}
      failed={examsFailed}
      onRetry={() => { setExamsFailed(false); setExamsReload((k) => k + 1); }}
      empty={exams && exams.length === 0}
      emptyProps={{ icon: <ClipboardList size={22} />, title: 'Deneme yok', text: 'Öğrenci henüz deneme sonucu girmemiş.' }}
    >
      <div className={s.stack}>
        <div className={s.examToolbar}>
          <PillGroup
            className={s.examFilter}
            options={EXAM_TYPE_FILTERS.filter((o) => o.value === 'all' || availableTypes.has(o.value))}
            value={typeFilter}
            onChange={setTypeFilter}
          />
          <SearchInput
            className={s.examSearch}
            placeholder="Deneme ara (ör. Özdebir)..."
            aria-label="Deneme ara"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <SortMenu value={sortBy} options={SORT_OPTIONS} onChange={setSortBy} />
        </div>
        <div className={s.examCountRow}>{visible.length} deneme</div>

        {visible.length === 0 ? (
          <Card><EmptyState icon={<ClipboardList size={22} />} title="Sonuç yok" text="Bu filtreyle eşleşen deneme yok." /></Card>
        ) : (
          visible.map((e) => {
            const groups = examGroups(e);
            // AYT'de puan türü netleri: ilgili bölümlerin netleri toplanır.
            const aytFields = e.type === 'ayt'
              ? AYT_FIELDS.map((f) => {
                const gs = groups.filter((g) => f.keys.includes(g.key));
                return {
                  label: f.label,
                  short: f.short,
                  net: round2(gs.reduce((a, g) => a + g.totalNet, 0)),
                  max: gs.reduce((a, g) => a + g.totalMax, 0),
                };
              })
              : null;
            return <ExamRow key={e.id} exam={e} groups={groups} aytFields={aytFields} />;
          })
        )}
      </div>
    </TabState>
  );
}

/** Deneme satırı — kapalı: ince satır + özet net(ler); açık: tam detay. */
function ExamRow({ exam, groups, aytFields }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className={s.examCard} pad={false}>
      <button type="button" className={s.examHeadBtn} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`${s.chevron} ${open ? s.chevronOpen : ''}`}><ChevronRight size={16} /></span>
        <span className={s.examHeadMain}>
          <span className={s.examName}>{exam.name || 'Deneme'}</span>
          <span className={s.bookMuted}>{fmtDate(exam.date)}</span>
        </span>
        {!open && (
          <span className={s.examSummary}>
            {aytFields
              ? aytFields.map((f) => (
                <span className={s.examSummaryItem} key={f.short}>
                  <span className={s.examSummaryLbl}>{f.short}</span> {f.net}
                </span>
              ))
              : <span className={s.examNet}>{exam.totalNet} net</span>}
          </span>
        )}
        {exam.typeLabel && <Badge tone="accent">{exam.typeLabel}</Badge>}
      </button>

      {open && (
        <div className={s.examBody}>
          {aytFields && (
            <div className={s.netFields}>
              {aytFields.map((f) => (
                <div key={f.label} className={s.netField}>
                  <span className={s.netFieldLabel}>{f.label}</span>
                  <span className={s.netFieldValue}>
                    {f.net}
                    {f.max ? <span className={s.netMax}> / {f.max}</span> : null}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className={s.netGroups}>
            {groups.map((g, i) => (
              <div className={s.netGroup} key={g.title || i}>
                {g.title && <div className={s.netGroupTitle}>{g.title}</div>}
                <div className={s.netColList}>
                  {g.subjects.map((n) => (
                    <div key={n.id} className={s.netCell}>
                      <span className={s.netLabel}>{stripExamPrefix(n.subjectLabel)}</span>
                      <span className={s.netValue} title={`${n.net} net`}>
                        {n.correct}
                        {n.max != null && <span className={s.netMax}> / {n.max}</span>}
                      </span>
                    </div>
                  ))}
                </div>
                {g.totalMax ? (
                  <div className={s.netGroupFoot}>
                    <span>Net</span>
                    <span className={s.netGroupTotal}>{g.totalNet}</span>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

/* ---------------- Ders Programı (geçmiş dahil) ---------------- */
function ProgramTab({ studentId }) {
  const [programs, setPrograms] = useState(null);
  const [programsFailed, setProgramsFailed] = useState(false);
  // Yeniden çekim anahtarı `version`dan AYRI: `version` görev işaretlendiğinde de
  // artıyor ve listeyi baştan çekmek `patchProgram`ın yerinde güncellemesini boşa
  // çıkarıp tahtayı sıfırlardı.
  const [programsReload, setProgramsReload] = useState(0);
  const [activeId, setActiveId] = useState(null);
  // Onay ya da görev işareti değişince geçmiş kartı yeniden çekilsin.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    getStudentPrograms(studentId).then((d) => {
      if (!alive) return;
      setPrograms(d);
      setActiveId(d.length ? d[0].id : null);
    }).catch(() => { if (alive) setProgramsFailed(true); });
    return () => { alive = false; };
  }, [studentId, programsReload]);

  const active = useMemo(
    () => (programs || []).find((p) => p.id === activeId) || null,
    [programs, activeId]
  );

  /** Tek bir programı yerinde günceller (onay ya da görev işareti sonrası). */
  const patchProgram = (programId, patch) => {
    setPrograms((prev) => (prev || []).map(
      (p) => (p.id === programId ? { ...p, ...patch } : p)
    ));
    setVersion((v) => v + 1);
  };

  const options = useMemo(
    () => (programs || []).map((p) => ({
      value: p.id,
      label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}`
        + `${p.isCurrent ? ' • Güncel' : ''}${p.isApproved ? ' • Onaylı' : ''}`,
    })),
    [programs]
  );

  return (
    <TabState
      loading={!programs}
      failed={programsFailed}
      onRetry={() => { setProgramsFailed(false); setProgramsReload((k) => k + 1); }}
      empty={programs && programs.length === 0}
      emptyProps={{ icon: <CalendarDays size={22} />, title: 'Program yok', text: 'Bu öğrenci için henüz ders programı oluşturulmamış.' }}
    >
      <div className={s.stack}>
        {options.length > 1 && (
          <Select
            className={s.programSelect}
            value={activeId ?? ''}
            onChange={(e) => setActiveId(Number(e.target.value))}
            aria-label="Program haftası seç"
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        )}
        {active && (
          <>
            <ApprovalBar program={active} onChange={(patch) => patchProgram(active.id, patch)} />
            <WeekBoard
              program={active}
              onToggleTask={async (taskId, next) => {
                patchProgram(active.id, {
                  blocks: active.blocks.map(
                    (b) => (b.taskId === taskId
                      ? { ...b, completion: next, isCompleted: next === 'done' }
                      : b)
                  ),
                });
                // Yüzdeyi tarayıcıda tekrar hesaplamak yerine sunucudan al.
                const fresh = await getProgramCompliance(active.id).catch(() => null);
                if (fresh) patchProgram(active.id, { compliance: fresh });
              }}
            />
            <ComplianceHistory studentId={studentId} version={version} />
          </>
        )}
      </div>
    </TabState>
  );
}

/** Haftalık onay çubuğu (B1): uyum özeti + onay/geri alma.
 *
 *  Onay, "öğrencinin yaptım dedikleri gerçekten yapılmış" beyanıdır; bu yüzden
 *  yalnızca **pencere kapandıktan sonra** verilebilir (backend de zorlar) ve
 *  onaydan sonra öğrenci görevlere dokunamaz. */
function ApprovalBar({ program, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Uyum sunucuda **süre** üzerinden hesaplanır; burada tekrar hesaplanmaz ki
  // panel, öğrenci sayfası ve veli aynı sayıyı görsün.
  const c = program.compliance;

  async function toggle(approved) {
    setBusy(true);
    setError('');
    try {
      onChange(await setProgramApproval(program.id, approved));
    } catch (err) {
      const data = err?.response?.data;
      const first = data && typeof data === 'object' ? Object.values(data)[0] : data;
      setError(String(Array.isArray(first) ? first[0] : first || 'İşlem tamamlanamadı.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={s.approvalBar}>
      <div className={s.approvalInfo}>
        {program.isApproved
          ? <Badge tone="success"><ShieldCheck size={12} /> Onaylandı</Badge>
          : <Badge tone={program.isFinished ? 'warning' : 'neutral'}>
              {program.isFinished ? 'Onay bekliyor' : 'Devam ediyor'}
            </Badge>}
        {c && c.percent != null ? (
          <span className={s.approvalStat}>
            %{c.percent} uyum
            <span className={s.approvalSub}>
              {c.basis === 'duration'
                ? ` · ${fmtHours(c.completedMinutes)} / ${fmtHours(c.totalMinutes)} çalışma`
                : ` · ${c.completedTasks}/${c.totalTasks} görev`}
            </span>
          </span>
        ) : (
          <span className={s.approvalNote}>Bu programda çalışma bloğu yok</span>
        )}
        {program.isApproved && program.approvedByName && (
          <span className={s.approvalNote}>
            {program.approvedByName} onayladı{program.approvedAt ? ` · ${fmtDate(program.approvedAt.slice(0, 10))}` : ''}
          </span>
        )}
        {!program.isApproved && (
          <span className={s.approvalNote}>
            Onay görev başına verilir; bu düğme bu programın hepsini onaylar.
          </span>
        )}
      </div>
      <div className={s.approvalActions}>
        {error && <span className={s.approvalError}>{error}</span>}
        {program.isApproved ? (
          <Button variant="subtle" size="sm" disabled={busy} onClick={() => toggle(false)}>
            Onayı geri al
          </Button>
        ) : (
          /* Pencere kapanma şartı kalktı (kontrat v5.0): rehber öğrenciyle ne
              zaman görüşüyorsa o zaman onaylıyor. */
          <Button size="sm" disabled={busy} onClick={() => toggle(true)}>
            <Check size={14} /> Hepsini onayla
          </Button>
        )}
      </div>
    </Card>
  );
}

/** Programın günleri — uzunluk esnek olduğundan sabit 7 gün değil, pencerenin
 *  kendi günleri (windowDays) çizilir. Onaydan **önce** rehber her bloğu
 *  tamamlandı/tamamlanmadı olarak düzeltebilir; onaydan sonra tahta salt-okunur
 *  görünür (rehber yine yetkilidir ama mühürü kazara bozmasın diye kilitli). */
function WeekBoard({ program, onToggleTask }) {
  const days = windowDays(program.startDate, program.dayCount);
  const [busyTask, setBusyTask] = useState(null);
  const locked = program.isApproved;

  /* Tıklama durumu ilerletir: yapılmadı → yarısı → tamamlandı → yapılmadı.
     Öğrenci mobilde üç düğmeden seçiyor; burada tahta yeri dar olduğu için
     aynı üç durum tek düğmede döngüye alındı. */
  async function cycle(block) {
    if (locked || busyTask) return;
    const target = nextCompletion(block.completion);
    setBusyTask(block.taskId);
    try {
      onToggleTask(block.taskId, await setTaskCompletion(block.taskId, target));
    } catch {
      /* sunucu reddettiyse tahta olduğu gibi kalır */
    } finally {
      setBusyTask(null);
    }
  }

  return (
    <div className={s.week} style={{ '--cols': days.length }}>
      {days.map((day) => {
        const items = program.blocks
          .filter((b) => b.dayIndex === day.index)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        return (
          <div className={s.day} key={day.index}>
            <span className={s.dayName}>{day.short} {day.dayNum}</span>
            {items.length === 0 ? (
              <span className={s.dayEmpty}>—</span>
            ) : (
              items.map((b) => (
                <button
                  type="button"
                  className={cx(
                    s.block,
                    b.completion === 'done' && s.blockDone,
                    b.completion === 'half' && s.blockHalf,
                    locked && s.blockLocked,
                  )}
                  key={b.id}
                  style={{ borderLeftColor: b.subjectColor }}
                  disabled={locked || busyTask === b.taskId}
                  onClick={() => cycle(b)}
                  title={[
                    COMPLETION_LABEL[b.completion] || COMPLETION_LABEL.none,
                    b.note || null,
                    locked
                      ? 'Onaylanmış program kilitlidir'
                      : `Tıkla: ${COMPLETION_LABEL[nextCompletion(b.completion)].toLowerCase()}`,
                  ].filter(Boolean).join('\n')}
                >
                  {/* Saat yerine SÜRE (kontrat v5.0): görevin gün içinde
                      saati yok, ne kadar sürdüğü var. */}
                  <span className={s.blockTime}>
                    {b.completion === 'done' ? <Check size={10} />
                      : b.completion === 'half' ? <CircleDashed size={10} />
                        : (locked ? <Lock size={10} /> : null)}
                    {b.durationMin} dk
                  </span>
                  <span className={s.blockSubject}>{blockLabel(b)}</span>
                  {b.kind !== 'external' && b.topic && <span className={s.blockTopic}>{b.topic}</span>}
                  {b.bookLabel && <span className={s.blockBook}>{b.bookLabel}</span>}
                  {b.note && <span className={s.blockNote}>{b.note}</span>}
                </button>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Başarımlar (C3) ---------------- */

/** Başarım eşikleri **rehbere** aittir; hoca ileride Ayarlar'dan ekleyip
 *  çıkarabilecek (uçlar hazır: `src/api/achievements.js`). Burası yalnızca
 *  öğrencinin durumunu gösterir — kazanım sunucuda anlık hesaplanır. */
function BasarimlarTab({ studentId }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getStudentAchievements(studentId)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [studentId]);

  if (failed) {
    return <EmptyState icon={<Trophy size={22} />} title="Başarımlar yüklenemedi" />;
  }
  return (
    <TabState
      loading={!data}
      empty={data && data.totalCount === 0}
      emptyProps={{
        icon: <Trophy size={22} />,
        title: 'Başarım tanımlı değil',
        text: 'Bu öğrenci için geçerli bir başarım listesi yok.',
      }}
    >
      {data && <BasarimIcerik data={data} />}
    </TabState>
  );
}

function BasarimIcerik({ data }) {
  const { facts } = data;
  const earned = data.achievements.filter((a) => a.earned);
  const pending = data.achievements.filter((a) => !a.earned);
  return (
    <div className={s.stack}>
      <div className={s.statRow}>
        <Stat
          label="Kazanılan başarım"
          value={`${data.earnedCount}/${data.totalCount}`}
          hint={data.totalCount ? `%${Math.round(data.earnedCount / data.totalCount * 100)}` : null}
        />
        <Stat label="En iyi TYT net" value={fmtNet(facts.examNetTyt)} hint="tüm denemeler içinde" />
        <Stat label="En iyi AYT net" value={fmtNet(facts.examNetAyt)} hint="tüm denemeler içinde" />
        <Stat
          label="Konu tamamlama"
          value={facts.topicCompletion == null ? '—' : `%${facts.topicCompletion}`}
          hint={`${facts.topicsDone}/${facts.topicsTotal} konu`}
        />
      </div>

      {earned.length > 0 && (
        <div>
          <h4 className={s.chartTitle}>Kazanılanlar</h4>
          <div className={s.badgeGrid}>
            {earned.map((a) => <BasarimKarti key={a.id} a={a} />)}
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div>
          <h4 className={s.chartTitle}>
            Sıradakiler <span className={s.chartNote}>(eşiğe en yakından uzağa)</span>
          </h4>
          <div className={s.badgeGrid}>
            {pending.map((a) => <BasarimKarti key={a.id} a={a} />)}
          </div>
        </div>
      )}
    </div>
  );
}

const fmtNet = (n) => (n == null ? '—' : String(n).replace('.', ','));

/** Ölçüte göre ham değerin nasıl yazılacağı — net sayı, yüzde ise yüzde. */
const fmtDeger = (a) => {
  if (a.value == null) return 'veri yok';
  return a.metric === 'exam_net' ? `${fmtNet(a.value)} net` : `%${a.value}`;
};

function BasarimKarti({ a }) {
  return (
    <div className={cx(s.badgeCard, a.earned && s.badgeCardEarned)}>
      <span className={s.badgeIcon} aria-hidden="true">
        <Trophy size={16} />
      </span>
      <span className={s.badgeBody}>
        <span className={s.badgeName}>{a.name}</span>
        {a.description && <span className={s.badgeDesc}>{a.description}</span>}
        {a.earned ? (
          <span className={s.badgeEarned}><Check size={11} /> Kazanıldı · {fmtDeger(a)}</span>
        ) : (
          <>
            <ProgressBar className={s.badgeBar} value={a.progress} />
            <span className={s.badgeDesc}>{fmtDeger(a)} · hedef {fmtNet(a.threshold)}</span>
          </>
        )}
      </span>
    </div>
  );
}

/* ---------------- Uyum geçmişi (B2) ---------------- */

/** Öğrencinin uyum geçmişi: genel özet + haftalık zaman serisi + ay ay dağılım.
 *
 *  Yüzdeler sunucudan gelir ve **süre** üzerinden hesaplanır. Aylık ve genel
 *  ortalamalar yalnız **onaylanmış** haftalardan çıkar (B1): onaysız haftanın
 *  beyanı doğrulanmamıştır, uzun vadeli istatistiği kirletmemeli. Haftalık seride
 *  onaysızlar da görünür ama içi boş nokta ile ayrışır. */
function ComplianceHistory({ studentId, version }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getComplianceHistory(studentId)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [studentId, version]);

  if (failed) return null;
  if (!data) {
    return <Card><div className={s.center}><Spinner /></div></Card>;
  }
  /* Birim takvim haftası (Pzt-Paz), program değil (kontrat v5.0). Devam eden
     hafta da seride; grafikte içi boş noktayla işaretleniyor. */
  const points = data.weeks.filter((w) => w.percent != null);
  if (!points.length) {
    return (
      <Card>
        <h3 className={s.sectionTitle}>Uyum Geçmişi</h3>
        <p className={s.approvalNote}>
          Henüz görev yok — hafta geçtikçe burada uyum geçmişi birikir.
        </p>
      </Card>
    );
  }

  const { overall, months, pendingApproval } = data;
  return (
    <Card>
      <h3 className={s.sectionTitle}>Uyum Geçmişi</h3>

      <div className={s.statRow}>
        <Stat
          label="Genel uyum"
          value={overall.percent != null ? `%${overall.percent}` : '—'}
          hint={`${overall.weekCount} bitmiş hafta`}
        />
        <Stat label="Planlanan çalışma" value={`${overall.studyHours} sa`} hint="bitmiş haftalarda" />
        <Stat label="Tamamlanan" value={fmtHours(overall.completedMinutes)} hint="bitmiş haftalarda" />
        {pendingApproval > 0 && (
          <Stat label="Onay bekleyen görev" value={pendingApproval} warn />
        )}
      </div>

      <h4 className={s.chartTitle}>Haftalık uyum</h4>
      <ComplianceLine points={points} />

      {months.length > 0 && (
        <>
          <h4 className={s.chartTitle}>Ay ay uyum <span className={s.chartNote}>(yalnız bitmiş haftalar)</span></h4>
          <MonthBars months={months} />
        </>
      )}
    </Card>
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

/** Haftalık uyum çizgisi. Tek seri olduğu için lejant yok — başlık seriyi adlandırıyor.
 *  Onaysız haftalar içi boş nokta (ikincil kodlama), renk tek başına anlam taşımıyor. */
function ComplianceLine({ points }) {
  const W = 720;
  const H = 190;
  const PAD = { top: 12, right: 16, bottom: 26, left: 34 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v) => PAD.top + plotH - (v / 100) * plotH;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.percent)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <div className={s.chartWrap}>
      <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Haftalık uyum yüzdesi grafiği, ${points.length} hafta, son hafta yüzde ${last.percent}`}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line className={s.grid} x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text className={s.axisLabel} x={PAD.left - 7} y={y(v) + 3.5} textAnchor="end">{v}</text>
          </g>
        ))}
        <path className={s.line} d={path} />
        {points.map((p, i) => (
          <g key={p.weekStart}>
            <circle
              className={p.isCurrent ? s.dotOpen : s.dot}
              cx={x(i)} cy={y(p.percent)} r={4.5}
            >
              <title>
                {`${fmtDate(p.weekStart)} – ${fmtDate(p.weekEnd)}\n`}
                {`%${p.percent} uyum · ${fmtHours(p.completedMinutes)} / ${fmtHours(p.totalMinutes)}\n`}
                {p.isCurrent
                  ? 'Devam eden hafta (ortalamaya girmiyor)'
                  : `${p.approvedTasks} onaylı · ${p.pendingTasks} onay bekliyor`}
              </title>
            </circle>
          </g>
        ))}
        {/* Yalnız ilk ve son etiketlenir; her noktaya sayı yazmak grafiği okunmaz yapar. */}
        <text className={s.axisLabel} x={PAD.left} y={H - 8} textAnchor="start">
          {fmtDate(points[0].weekStart)}
        </text>
        {points.length > 1 && (
          <text className={s.axisLabel} x={W - PAD.right} y={H - 8} textAnchor="end">
            {fmtDate(last.weekStart)}
          </text>
        )}
        <text className={s.pointLabel} x={x(points.length - 1)} y={y(last.percent) - 10} textAnchor="end">
          %{last.percent}
        </text>
      </svg>
      <p className={s.chartNote}>
        Her nokta bir takvim haftası (Pzt-Paz). İçi boş nokta devam eden haftadır;
        yarısı yaşanmadığı için ay ve genel ortalamaya girmez.
      </p>
    </div>
  );
}

/** Ay ay uyum — büyüklük karşılaştırması olduğu için çubuk. */
function MonthBars({ months }) {
  return (
    <ul className={s.monthList}>
      {months.map((m) => (
        <li className={s.monthRow} key={m.month}>
          <span className={s.monthName}>{fmtMonth(m.month)}</span>
          <span className={s.monthTrack}>
            <span className={s.monthFill} style={{ width: `${m.percent ?? 0}%` }} />
          </span>
          <span className={s.monthValue}>%{m.percent ?? 0}</span>
          <span className={s.monthHint}>
            {m.weekCount} hafta · {m.studyHours} sa
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Konu Takibi ---------------- */
const LEVELS = [1, 2, 3, 4, 5];
const LEVEL_COLORS = { 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#4ade80', 5: '#16a34a' };
const LEVEL_LABELS = { 1: 'Çok zayıf', 2: 'Zayıf', 3: 'Orta', 4: 'İyi', 5: 'Çok iyi' };
/* Hiç dokunulmamış konunun seviyesi. Backend'le AYNI olmak zorunda:
   `TopicProgress.level`ın varsayılanı (2 Oca 2027'den beri 3, öncesinde 1'di)
   ve `my_progress.level/percent` oradan türüyor. Ayrışırsa aynı konu rehberde
   %60, öğrenci uygulamasında %20 dolu görünür. */
const LEVEL_FLOOR = 3;
const colorForAvg = (avg) => LEVEL_COLORS[Math.min(5, Math.max(1, Math.round(avg)))];

/** Bir dersin konuları + seviyelerinden özet metrikler üretir. */
/** Seviyelenebilir konular = YAPRAKLAR: çocuğu olmayan şemsiyeler + alt konular.
 *
 *  Çocuğu olan şemsiye sayıma girmez; girerse aynı şey iki kez sayılır
 *  ("Problemler" + dokuz alt konusu on birim olurdu) ve ders ortalaması
 *  şemsiyenin seviyesiyle sulanırdı. */
function levelableTopics(topics = []) {
  return topics.filter((t) => t.depth === 1 || !(t.children || []).length);
}

function subjectStats(flatTopics, levels) {
  const topics = levelableTopics(flatTopics);
  const n = topics.length;
  if (!n) return { n: 0, avg: 0, done: 0, weak: 0, dist: {}, lowest: null };
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  let lowest = null;
  topics.forEach((t) => {
    const lvl = levels[t.id] ?? LEVEL_FLOOR;   // kayıt yoksa taban (3)
    dist[lvl] += 1;
    sum += lvl;
    if (!lowest || lvl < lowest.lvl) lowest = { name: t.name, lvl };
  });
  return {
    n,
    avg: sum / n,
    done: dist[5],
    weak: dist[1] + dist[2],
    dist,
    lowest,
  };
}

const KONU_CAT_LABELS = { tyt: 'TYT Dersleri', ayt: 'AYT Dersleri', okul: 'Dersler' };
const KONU_CAT_ORDER = ['tyt', 'ayt', 'okul'];

// Ders sırası = sınav sırası (alfabetik değil).
const SUBJECT_ORDER = {
  tyt: ['Türkçe', 'Tarih', 'Coğrafya', 'Felsefe', 'Din Kültürü ve Ahlak Bilgisi',
    'Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji'],
  ayt: ['Türk Dili ve Edebiyatı', 'Tarih-1', 'Coğrafya-1', 'Tarih-2', 'Coğrafya-2',
    'Felsefe', 'Din Kültürü ve Ahlak Bilgisi', 'Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji'],
  okul: ['Türk Dili ve Edebiyatı', 'Tarih', 'Coğrafya', 'Felsefe', 'Din Kültürü ve Ahlak Bilgisi',
    'Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji', 'İngilizce'],
};
const subjectOrderIndex = (sub) => {
  const arr = SUBJECT_ORDER[sub.category] || [];
  const i = arr.indexOf(sub.name);
  return i === -1 ? 999 : i;
};

function KonuTakibiTab({ student }) {
  const [subjects, setSubjects] = useState(null);           // görebileceği dersler
  const [topicsBySubject, setTopicsBySubject] = useState({});// { sid: [topics] }
  const [levels, setLevels] = useState({});                 // { topicId: level } (tüm dersler)
  const [selected, setSelected] = useState(null);           // seçili ders id (null = önizleme)
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');        // Tümü | tyt | ayt
  const [saving, setSaving] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Tüm dersler + konuları + öğrencinin seviyeleri (önizleme metrikleri için tek seferde).
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    const params = student.isExam
      ? { curriculum: 'eski' }
      : { grade: student.gradeCode, curriculum: student.curriculum };
    listSubjects().then((all) => {
      const cats = student.isExam ? ['tyt', 'ayt'] : ['okul'];
      const avail = all.filter((x) => cats.includes(x.category));
      return Promise.all([
        /* Katalog iki düzeyli; ekran düz liste istiyor. Şemsiye başlık
           satırı oluyor, seviye alt konularda tutuluyor. */
        Promise.all(avail.map((sub) => listTopics(sub.id, params)
          .then((tp) => [sub.id, flattenTopics(tp)]))),
        getTopicLevels(student.id),
        Promise.resolve(avail),
      ]);
    }).then(([pairs, lv, avail]) => {
      if (!alive) return;
      setSubjects(avail);
      setTopicsBySubject(Object.fromEntries(pairs));
      setLevels(lv);
      setLoading(false);
    }).catch(() => { if (alive) { setFailed(true); setLoading(false); } });
    return () => { alive = false; };
  }, [student.id, student.isExam, student.gradeCode, student.curriculum, reloadKey]);

  async function changeLevel(topicId, level) {
    const prev = levels[topicId];
    setLevels((m) => ({ ...m, [topicId]: level }));   // iyimser güncelleme
    setSaving(topicId);
    try {
      await setTopicLevel(student.id, topicId, level);
    } catch {
      setLevels((m) => ({ ...m, [topicId]: prev }));   // hata → geri al
    } finally {
      setSaving(null);
    }
  }

  // Ders başına özet + en geride kalan ders.
  const overview = useMemo(() => {
    if (!subjects) return [];
    return subjects
      .map((sub) => ({ sub, stats: subjectStats(topicsBySubject[sub.id] || [], levels) }))
      .filter((x) => x.stats.n > 0);
    /* Sıralama burada değil: şerit dersleri sınav sırasında gösteriyor
       (`subjectOrderIndex`), en geride kalan ders ayrıca işaretleniyor. */
  }, [subjects, topicsBySubject, levels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (!q) return overview;
    return overview.filter((x) => x.sub.label.toLocaleLowerCase('tr-TR').includes(q));
  }, [overview, query]);

  // Hata muhafızı `loading`den önce; `setLoading(false)` catch içinde de çağrılıyor
  // ki spinner her koşulda dursun. Aksi hâlde "Konu yok" boş durumu gösterilip
  // hata, veri yokluğu gibi görünürdü.
  if (failed) {
    return (
      <LoadError
        title="Konu takibi yüklenemedi"
        onRetry={() => setReloadKey((k) => k + 1)}
      />
    );
  }
  if (loading) return <div className={s.center}><Spinner size={22} /></div>;
  if (!subjects || overview.length === 0) {
    return <Card><EmptyState icon={<Target size={22} />} title="Konu yok" text="Bu öğrenci için konu kataloğu bulunamadı." /></Card>;
  }

  /* Ders şeridi: kategoriye göre gruplu, sınav sırasında. Arama ve TYT/AYT
     filtresi şeridi daraltır, seçili dersi değil. */
  const showFilter = student.isExam;   // sınav öğrencisi → TYT + AYT filtresi
  const byFilter = catFilter === 'all' ? filtered : filtered.filter((e) => e.sub.category === catFilter);
  const grouped = KONU_CAT_ORDER
    .map((c) => ({
      cat: c,
      label: KONU_CAT_LABELS[c],
      items: byFilter.filter((e) => e.sub.category === c)
        .sort((a, b) => subjectOrderIndex(a.sub) - subjectOrderIndex(b.sub)),
    }))
    .filter((g) => g.items.length);
  const weakest = byFilter.length
    ? byFilter.reduce((a, b) => (b.stats.avg < a.stats.avg ? b : a))
    : null;

  /* Seçim yoksa (ya da arama seçili dersi şeritten düşürdüyse) **en geride
     kalan ders** açılır: hoca sayfayı açar açmaz ilgilenmesi gereken yerde
     olur. Eskiden bunu ayrı bir "En geride kalan ders" kartı söylüyordu;
     şeritte o ders zaten işaretli olduğu için kart kalktı. */
  const active = byFilter.find((x) => String(x.sub.id) === String(selected)) || weakest;

  return (
    <div className={s.konuWrap}>
      <aside className={s.konuRail}>
        <div className={s.railTools}>
          {showFilter && (
            <PillGroup
              className={s.examFilter}
              options={EXAM_TYPE_FILTERS}
              value={catFilter}
              onChange={setCatFilter}
            />
          )}
          <SearchInput
            placeholder="Ders ara..."
            aria-label="Ders ara"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {grouped.map((g) => (
          <div key={g.cat} className={s.railGroup}>
            {showFilter && <h3 className={s.railGroupTitle}>{g.label}</h3>}
            <ul className={s.railList}>
              {g.items.map(({ sub, stats }) => {
                const on = active && active.sub.id === sub.id;
                return (
                  <li key={sub.id}>
                    <button
                      type="button"
                      className={`${s.railItem} ${on ? s.railItemOn : ''}`}
                      aria-current={on ? 'true' : undefined}
                      onClick={() => setSelected(String(sub.id))}
                    >
                      <span className={s.railTop}>
                        <span className={s.railName}>
                          {weakest && weakest.sub.id === sub.id && (
                            <span className={s.railWeak} title="En geride kalan ders">
                              <Target size={13} />
                            </span>
                          )}
                          {stripExamPrefix(sub.label)}
                        </span>
                        <span className={s.railAvg} style={{ color: colorForAvg(stats.avg) }}>
                          {stats.avg.toFixed(1)}
                        </span>
                      </span>
                      {/* Çubuk her derste çizilir: seviyesiz ders kalmadı,
                          taban 3 olduğu için ortalama her zaman hesaplanıyor. */}
                      <ProgressBar value={(stats.avg / 5) * 100} color={colorForAvg(stats.avg)} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </aside>

      <div className={s.konuMain}>
        {active ? (
          <KonuDetay
            entry={active}
            topics={topicsBySubject[active.sub.id] || []}
            levels={levels}
            saving={saving}
            onChange={changeLevel}
          />
        ) : (
          <Card><EmptyState icon={<Target size={22} />} title="Sonuç yok" text="Bu aramayla eşleşen ders yok." /></Card>
        )}
      </div>
    </div>
  );
}

/** Seçili dersin konu-seviye editörü: üstte özet şeridi, altında konu listesi. */
function KonuDetay({ entry, topics, levels, saving, onChange }) {
  const { sub, stats } = entry;
  return (
    <>
      <header className={s.konuHead}>
        <div className={s.konuHeadTop}>
          <h3 className={s.konuHeadName}>{sub.label}</h3>
          <LevelLegend />
        </div>

        <div className={s.konuFacts}>
          <span className={s.factAvg} style={{ color: colorForAvg(stats.avg) }}>
            {stats.avg.toFixed(1)}
          </span>
          <span className={s.factAvgUnit}>/ 5 ort.</span>
          <span className={s.fact}>
            <span className={s.factValue}>{stats.n}</span> konu
          </span>
          <span className={s.fact}>
            <span className={s.factValue}>{stats.done}</span> tam hâkim
          </span>
          <span className={s.fact}>
            <span className={s.factValue}>{stats.weak}</span> zayıf
          </span>
          {stats.lowest && (
            <span className={`${s.fact} ${s.factLowest}`} title={stats.lowest.name}>
              En geri: <span className={s.factValue}>{stats.lowest.name}</span>
            </span>
          )}
        </div>

        {/* Seviye dağılımı: dikey liste yerine tek yatay yığın — aynı bilgi,
            sağ panel kadar yer kaplamadan. Renk eşlemesi üstteki göstergede. */}
        <div className={s.distBar}>
          {LEVELS.map((n) => (
            stats.dist[n] > 0 && (
              <span
                key={n}
                className={s.distPart}
                style={{ flexGrow: stats.dist[n], background: LEVEL_COLORS[n] }}
                title={`${n} — ${LEVEL_LABELS[n]}: ${stats.dist[n]} konu`}
              />
            )
          ))}
        </div>
      </header>

      <Card className={s.konuCard}>
        <ul className={s.konuList}>
          {topics.map((t) => {
            /* Çocuğu olan şemsiye seviyelenmiyor: seviye alt konularda.
               Başlık satırı olarak duruyor ki kırılım okunabilsin. */
            if (t.depth === 0 && (t.children || []).length) {
              return (
                <li key={t.id} className={s.konuGroup}>
                  <span className={s.konuGroupName}>{t.name}</span>
                </li>
              );
            }
            const lvl = levels[t.id] ?? LEVEL_FLOOR;
            return (
              <li key={t.id} className={`${s.konuRow} ${t.depth ? s.konuChild : ''}`}>
                <span className={s.konuName}>{t.name}</span>
                <div
                  className={s.dots}
                  role="radiogroup"
                  aria-label={`${t.name} seviyesi`}
                  data-saving={saving === t.id ? '' : undefined}
                >
                  {LEVELS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={lvl === n}
                      title={`${n} — ${LEVEL_LABELS[n]}`}
                      className={s.dot}
                      onClick={() => onChange(t.id, n)}
                      style={n <= lvl ? { background: LEVEL_COLORS[lvl], borderColor: LEVEL_COLORS[lvl] } : undefined}
                    />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

function LevelLegend() {
  return (
    <div className={s.legend}>
      {LEVELS.map((n) => (
        <span key={n} className={s.legendItem} title={LEVEL_LABELS[n]}>
          <span className={s.legendDot} style={{ background: LEVEL_COLORS[n] }} />
          {n}
        </span>
      ))}
    </div>
  );
}
