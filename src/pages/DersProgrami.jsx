import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DndContext, DragOverlay, PointerSensor, useSensor, useSensors,
  useDraggable, useDroppable,
} from '@dnd-kit/core';
import { X, Trash2, RotateCcw, Bookmark, Send, ChevronDown, Repeat, Pencil, Printer, StickyNote } from 'lucide-react';
import {
  Card, Button, Field, Select, Input, Textarea, NumberInput, PillGroup, Spinner, Modal,
} from '../components/ui';
import DateField from '../components/ui/DateField';
import StudentPicker from '../components/ui/StudentPicker';
import TopicPicker from '../components/ui/TopicPicker';
import { listStudents } from '../api/students';
import { getSchedule, saveSchedule, setGeneralWindow } from '../api/schedule';
import {
  getStudentPrograms, updateProgramWindow, listProgramRanges, openStudentProgram,
  forgetStudentProgram, deleteProgram, windowDays, windowRangeText, studyMinutes, externalMinutes,
  addDays, fmtHours, DEFAULT_DAY_COUNT, programDefaults, today,
} from '../api/programs';
import {
  listTemplates, createTemplate, updateTemplate, deleteTemplate, templateToBlocks,
  assignBoard,
} from '../api/templates';
import {
  listSubjects, listFieldSubjects, listTaskTypes, listExamTypes, listTopics, listBooks,
  loadDurationMemory, durationKey,
  BLOCK_KINDS, blockLabel, blockColor,
} from '../api/catalog';
import s from './DersProgrami.module.css';

const MODES = [
  { value: 'genel', label: 'Genel Program' },
  { value: 'ogrenci', label: 'Öğrenciye Özel' },
];
const CATEGORIES = [
  { value: 'tyt', label: 'TYT' },
  { value: 'ayt', label: 'AYT' },
];

/* Tahtanın "Tür" ayracı öğrencinin SINIFINA bağlı (31 Eki 2026, rehberin
   isteği). 12 ve mezun bu yılki sınava giriyor; onlarda TYT/AYT devam.
   9/10/11 maarif müfredatını okuyor — onlara sınav ayracı göstermek yanlış
   konuyu veriyordu (11. sınıfın tahtasında AYT seçilince İntegral, Türev
   çıkıyordu; ikisi de eski müfredatın 12. sınıf konusu).

   11'de 9 ve 10 ayrı ayrı değil, "1. Aşama (TYT)" adıyla BİRLİKTE geliyor:
   o sınıfta rehber artık alt sınıfların içeriğini sınavın ilk aşaması diye
   düşünüyor (kullanıcı kararı, 31 Eki 2026). */
const SINIF_KAPSAMLARI = {
  9: [{ value: 'g9', label: '9. Sınıf' }],
  10: [{ value: 'g9', label: '9. Sınıf' }, { value: 'g10', label: '10. Sınıf' }],
  11: [{ value: 'stage1', label: '1. Aşama' },
       { value: 'g11', label: '11. Sınıf' }],
};

/** Kapsam → `?grade=` değeri. Virgüllü liste uçta destekleniyor. */
const KAPSAM_SINIFLARI = { g9: '9', g10: '10', g11: '11', stage1: '9,10' };

/** Bir kapsamın okul dersi (maarif) olup olmadığı. */
function okulKapsami(kapsam) {
  return Object.hasOwn(KAPSAM_SINIFLARI, kapsam);
}

/** Öğrencinin sınıfına düşen "Tür" seçenekleri. Öğrenci yoksa (şablon kipi)
 *  ya da sınava giriyorsa eski TYT/AYT ayracı. */
function kapsamSecenekleri(student) {
  if (!student || student.isExam) return CATEGORIES;
  return SINIF_KAPSAMLARI[student.gradeCode] ?? CATEGORIES;
}
/** Program uzunluğu: en az 1, en çok 7 gün. */
const MIN_DAYS = 1;
const MAX_DAYS = 7;
/** Tahta düzeni. "Saat satırlı" 1 Ekim 2026'da kaldırıldı: görevin saati yok
 *  artık (kontrat v5.0), ızgara olmayan bir kesinliği çiziyordu. Yerine günün
 *  görevlerinin alt alta yığıldığı sütun görünümü geldi. */
const VIEWS = [
  { value: 'days', label: 'Gün sütunlu' },
  { value: 'subjects', label: 'Ders satırlı' },
];
const cx = (...parts) => parts.filter(Boolean).join(' ');

const MIN_DURATION = 5;
const MAX_DURATION = 12 * 60;
/* Yönerge bir cümle olsun diye sınırlı: bloğa sığmayan bir metin tahtayı
   okunmaz hâle getiriyor. Backend'de `TextField`, yani sınır yalnız burada. */
const NOTE_MAX = 280;

/* Ders satırı tercihleri yalnız bir görünüm ayarı; sunucuya yazılmıyor (yol
   haritası A2 kararı), ama her açılışta sıfırlanmasın diye tarayıcıda saklanıyor. */
function readRowPrefs(key) {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeRowPrefs(key, rows) {
  try {
    window.localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    /* kota dolu / gizli mod — tercih kaydedilmez, akış bozulmaz */
  }
}

function clearRowPrefs(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* yok sayılabilir */
  }
}

/* Başlangıç tarihi kısıtı KALKTI (kontrat v5.0, 1 Ekim 2026).
 *
 *  Program pencereleri artık üst üste binebiliyor: rehber 20 Eylül'de programı
 *  olan öğrenciye 15-22 Eylül programı girebiliyor ve o günün görevleri
 *  yığılıyor. `makeStartBlocker`/`firstFreeStart` bu yasağı uyguluyordu, ikisi
 *  de kaldırıldı. Varsayılan başlangıç artık doğrudan bugün — sunucu da
 *  tarihsiz atamayı bugüne alıyor. */

/** Backend hata gövdesinden ilk okunabilir mesajı çıkarır. */
function apiMessage(err, fallback) {
  const data = err?.response?.data;
  if (typeof data === 'string') return data;
  if (data && typeof data === 'object') {
    const first = Object.values(data)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
    if (typeof first === 'string') return first;
  }
  return fallback;
}

// Kütüphaneden blok eklenince metod (task_type) kitabın formatından varsayılır;
// kullanıcı bloğu ekledikten sonra dilerse değiştirir. Okuma kitabında metod yok.
const FORMAT_TO_TYPE = {
  soru_bankasi: 'Test',
  paragraf: 'Test',
  konu_anlatimi: 'Konu Çalışması',
  deneme: 'Deneme',
};

/** Bloğun süresi, blokta gösterilen kısa metin olarak. */
/* Deneme bloğunun varsayılan süresi: gerçek sınav süreleri (kullanıcı kararı,
   24 Eki 2026). TYT 165 dk, AYT 180 dk. Diğer bloklarda rehberin Tercihler'deki
   "varsayılan blok süresi" geçerli (kendi varsayılanı 60 dk) — burada 60'ı
   sabitlemek o ayarı sessizce işlevsiz bırakırdı. */
const EXAM_DEFAULT_MINUTES = { tyt: 165, ayt: 180 };

/* Deneme seçiminin üç sekmesi. TYT/AYT o sınavın dersleri ve bölümleri
   ("TYT Türkçe", "TYT Sosyal Bilimler"), Özel ise rehberin kendi kataloğu
   ("Paragraf Denemesi"). Rehberin istediği ayrım bu. */
const EXAM_TABS = [
  { value: 'tyt', label: 'TYT' },
  { value: 'ayt', label: 'AYT' },
  { value: 'ozel', label: 'Özel' },
];

/* Deneme sekmeleri de öğrencinin sınıfına bağlı (31 Eki 2026). 9/10/11 yeni
   sistemin sınavına girecek: AYT diye bir şey yok, TYT'nin karşılığı
   "1. Aşama". Branş denemeleri (TYT/AYT'nin içindeki dersler) ayrı sekme
   DEĞİL — 1. Aşama'nın kapsam listesinde duruyorlar (kullanıcı kararı).
   "Özel" her sınıfta rehberin kendi kataloğu (Paragraf Denemesi vb.).

   `examTab` değeri `tyt` kalıyor: `Task.exam_scope` modelde `tyt`/`ayt`
   ve 1. Aşama TYT'nin ardılı. Sadece ETİKET değişiyor, veri değil. */
const MAARIF_EXAM_TABS = [
  { value: 'tyt', label: '1. Aşama' },
  { value: 'ozel', label: 'Özel' },
];

function denemeSekmeleri(student) {
  if (!student || student.isExam) return EXAM_TABS;
  return SINIF_KAPSAMLARI[student.gradeCode] ? MAARIF_EXAM_TABS : EXAM_TABS;
}

const durationText = (b) => (b.durationMin >= 60
  ? `${Math.floor(b.durationMin / 60)} sa${b.durationMin % 60 ? ` ${b.durationMin % 60} dk` : ''}`
  : `${b.durationMin} dk`);

/** Bir günün bloklarını gösterim sırasına dizer.
 *
 *  Sıra `order`; eşitlikte blok kimliği son çare, böylece aynı `order`la gelen
 *  iki görev her render'da aynı yerde durur. Eskiden sıra başlangıç saatiydi —
 *  saat kalkınca (kontrat v5.0) sıralamanın tek kaynağı `order` oldu.
 */
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0)
  || String(a.id).localeCompare(String(b.id));

/** Bir güne eklenecek bloğun alacağı `order`: yığının sonu. */
function nextOrder(blocks, dayIndex) {
  const sameDay = blocks.filter((b) => b.dayIndex === dayIndex);
  return sameDay.length
    ? Math.max(...sameDay.map((b) => b.order ?? 0)) + 1
    : 0;
}

export default function DersProgrami() {
  const [params, setParams] = useSearchParams();
  const studentParam = params.get('ogrenci');

  const [mode, setMode] = useState(studentParam ? 'ogrenci' : 'genel');
  const [studentId, setStudentId] = useState(studentParam ?? '');
  const [students, setStudents] = useState([]);
  const [blocks, setBlocks] = useState(null);
  const [library, setLibrary] = useState([]);
  const [activeDrag, setActiveDrag] = useState(null);
  // Ders satırlı görünümde sürüklerken üstünde durulan gün sütunu (tümü vurgulanır).
  const [overDay, setOverDay] = useState(null);
  // Planlayıcı tercihleri (Ayarlar → Tercihler): blok süresi, rutin.
  const [boardPrefs, setBoardPrefs] = useState({
    blockMinutes: 60, routinePrefill: true,
  });
  // Ders satırlı görünümde tıklanan hücre: { dayIndex, rowKey } → düzenleme penceresi.
  const [cellEdit, setCellEdit] = useState(null);
  // Sürükleme bitince bırakılan hücreye "tıklama" da düşer; o tıklama pencere açmasın.
  const lastDragEnd = useRef(0);

  // Program penceresi: başlangıç günü + gün sayısı. Tahtanın sütunları budur.
  const [win, setWin] = useState({ startDate: null, dayCount: DEFAULT_DAY_COUNT });
  /* Öğrenci modunda tahtada AÇIK olan program; `null` = yeni plan taslağı.
     Taslak hiçbir yere kaydedilmez, yalnız "Ata" ile yeni program olur. Mevcut
     bir programı düzenlemek için şeritteki program seçiminden açıkça seçilir
     (19 Eyl 2026). Eskiden öğrenci modu doğrudan güncel programı açıyor ve her
     değişikliği ona yazıyordu: rehber yeni hafta planladığını sanırken eski
     programı değiştiriyordu. */
  const [programId, setProgramId] = useState(null);
  const [windowError, setWindowError] = useState('');
  // Öğrencinin programlarının tarih aralıkları (dolu günler + program seçimi).
  const [ranges, setRanges] = useState([]);
  // Taslaktan bir programa geçip geri dönünce taslak kaybolmasın.
  const draftStore = useRef({ blocks: [], win: null });
  // "Programı sil" onay penceresi.
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /* Tema uyumlu onay penceresi (tarayıcının düz window.confirm kutusu yerine):
     `{ title, body, confirmLabel, danger, onConfirm }`. */
  const [confirmAsk, setConfirmAsk] = useState(null);

  // Şablonlar + atama
  const [templates, setTemplates] = useState([]);
  /* Atanan şey artık her zaman TAHTA (31 Eki 2026): şablonu doğrudan atama
     yolu kalktı, rehber şablonu önce tahtaya yüklüyor sonra atıyor. Ayrı bir
     "kaynak" nesnesi tutmaya gerek kalmadı, açık/kapalı yetiyor. */
  const [assignOpen, setAssignOpen] = useState(false)
  const [loadedTemplate, setLoadedTemplate] = useState(null); // {id,name} — düzenlenen şablon
  const [history, setHistory] = useState([]); // öğrencinin tüm programları (geçen hafta + toplam özeti)

  // Gerçek backend katalogları
  const [subjects, setSubjects] = useState([]);
  const [taskTypes, setTaskTypes] = useState([]);
  /* Branş denemeleri (22 Eki 2026): deneme bloğunun TÜRÜ. Bölüm
     denemeleri burada değil — onlar ders listesinde `isSection` satırı. */
  const [examTypes, setExamTypes] = useState([]);
  const [topics, setTopics] = useState([]);
  /* Konu listesinin durumu: 'bos' | 'yukleniyor' | 'hazir' | 'hata'.
     Üçü de boş liste demek ama kullanıcıya söyleyecekleri farklı. */
  const [topicState, setTopicState] = useState('bos');
  const [catalogError, setCatalogError] = useState(false);
  // Süre hafızası (A4): durationKey(ders, metod, konu) → dakika. Rehber özelinde.
  const [durationMemory, setDurationMemory] = useState(() => new Map());

  // Tahta düzeni artık tercihlerden geliyor (13 Eyl 2026): rehber her cihazda
  // yeniden seçmesin. Sayfada değiştirmek yine serbest, o oturumluk kalır.
  const [view, setView] = useState('days');
  const [draft, setDraft] = useState({
    kind: 'study', examScope: 'tyt', externalTitle: '', examType: '',
    examTab: 'tyt',
    category: 'tyt', subject: '', type: '', topic: '', book: '',
    note: '', durationMin: 60, days: [],
  });

  /* Yerleştirilmiş bir bloğun yönergesini düzenleme kipi: `{ id, text }`.
     Blok listesine ancak kaydedilince dokunuluyor — her tuşta `commit`
     çağırmak tahtayı ve kaydetme kuyruğunu gereksiz yere döverdi. */
  const [noteEdit, setNoteEdit] = useState(null);

  const scope = mode === 'ogrenci' && studentId ? studentId : null;

  const subjectMap = useMemo(
    () => Object.fromEntries(subjects.map((x) => [String(x.id), x])),
    [subjects]
  );
  const taskTypeMap = useMemo(
    () => Object.fromEntries(taskTypes.map((x) => [String(x.id), x])),
    [taskTypes]
  );
  /* Bileşeni olan sınav bölümleri ("TYT Fen Bilimleri" gibi). Bunlar deneme
   * için anlamlı, çalışma için değil: öğrenci Fizik çalışır, "Fen Bilimleri"
   * çalışmaz. Bileşeni olmayan bölüm (TYT Türkçe zaten tam bir bölüm) normal
   * bir derstir, süzülmez. */
  const aggregateSectionIds = useMemo(() => {
    const keysWithMembers = new Set(
      subjects.filter((x) => !x.isSection && x.sectionKey).map((x) => x.sectionKey)
    );
    return new Set(
      subjects.filter((x) => x.isSection && keysWithMembers.has(x.sectionKey)).map((x) => x.id)
    );
  }, [subjects]);

  /* Sadece seçili sınav (TYT/AYT) dersleri; okul dersleri gösterilmez.
   * Deneme bloğunda bölümler de listelenir — rehber "TYT Fen denemesi"
   * yazdırabilsin diye. Çalışma bloğunda listelenmez. */
  const filteredSubjects = useMemo(
    () => subjects.filter(
      (x) => (okulKapsami(draft.category) ? x.category === 'okul'
        : x.category === draft.category)
        && (draft.kind === 'exam' || !aggregateSectionIds.has(x.id))
    ),
    [subjects, draft.category, draft.kind, aggregateSectionIds]
  );
  // Metod adı → task_type id (kitap formatından varsayılan metodu çözmek için).
  const typeIdByName = useMemo(
    () => Object.fromEntries(taskTypes.map((t) => [t.name, String(t.id)])),
    [taskTypes]
  );

  /** Kütüphaneden sürüklenen kitabı bir bloğun alanlarına çevirir (kaynak = kitap). */
  const bookBlockFields = useCallback(
    (bk) => {
      const typeName = FORMAT_TO_TYPE[bk.bookFormat];
      return {
        kind: 'study',
        examScope: '',
        subject: bk.subject || '',
        subjectLabel: bk.subjectLabel || bk.label,
        subjectColor: bk.color,
        type: typeName ? (typeIdByName[typeName] || '') : '',
        typeName: typeName || undefined,
        topic: '',
        book: bk.id,
        bookLabel: bk.label,
      };
    },
    [typeIdByName]
  );

  // Katalogları ve öğrencileri bir kez yükle; draft varsayılanlarını ata.
  useEffect(() => {
    let alive = true;
    Promise.all([
      listSubjects(), listTaskTypes(), listStudents(),
      // Hafıza olmaması normal (ilk kullanım) — katalog yüklemesini düşürmesin.
      loadDurationMemory().catch(() => new Map()),
      // Branş denemesi listesi boş olabilir (rehber hepsini silmiş olabilir);
      // yüklenemezse deneme bloğu türsüz kalır, sayfa açılmayı sürdürür.
      listExamTypes().catch(() => []),
    ]).then(
      ([subs, types, sts, memory, denemeTurleri]) => {
        if (!alive) return;
        setSubjects(subs);
        setTaskTypes(types);
        setExamTypes(denemeTurleri);
        setStudents(sts);
        setDurationMemory(memory);
        setStudentId((id) => id || String(sts[0]?.id ?? ''));
        setDraft((d) => {
          const firstInCat = subs.find((x) => x.category === d.category);
          return {
            ...d,
            subject: d.subject || String(firstInCat?.id ?? subs[0]?.id ?? ''),
            type: d.type || String(types[0]?.id ?? ''),
          };
        });
      }
    ).catch(() => { if (alive) setCatalogError(true); });
    return () => { alive = false; };
  }, []);

  // Pencere daralınca dışarıda kalan gün seçimleri düşer.
  useEffect(() => {
    setDraft((d) =>
      d.days.some((i) => i >= win.dayCount)
        ? { ...d, days: d.days.filter((i) => i < win.dayCount) }
        : d
    );
  }, [win.dayCount]);

  /* Seçili derse göre konu kataloğunu çek.
   *
   * Temizlik **istek atılmadan önce**, eşzamanlı yapılıyor. Önceden hem liste
   * hem seçili konu yalnız yanıt geldikten sonra sıfırlanıyordu; o aralıkta
   * ekranda ÖNCEKİ dersin konuları duruyor ve rehber tam o anda bloğu
   * sürüklerse yeni dersle eski dersin konusu kaydediliyordu. */
  useEffect(() => {
    let alive = true;
    setTopics([]);
    setDraft((d) => (d.topic ? { ...d, topic: '' } : d));
    if (!draft.subject) { setTopicState('bos'); return undefined; }
    setTopicState('yukleniyor');
    /* Okul kapsamında (9/10/11) süzgeç AÇIKÇA sınıf + maarif: kapsamın
       tanımı zaten o. "1. Aşama (TYT)" iki sınıf birden istiyor, uç virgüllü
       liste kabul ediyor.

       Sınav kapsamında (12/mezun) `scope` (öğrenci id) geçiliyor: müfredatı
       sunucu öğrencinin sınıfından türetsin. Geçilmezse backend iki müfredatı
       birden döndürüyor. Şablon ('genel') kipinde öğrenci yok — orada iki set
       birden kaçınılmaz, şablon bir öğrenciye bağlı değil. */
    const kitapKipi = draft.kind === 'study' && draft.category === 'kitap';
    if (kitapKipi && !draft.book) { setTopicState('bos'); return undefined; }
    const konuSuzgeci = kitapKipi
      /* Kitap kipinde konular KİTABIN kendi dersinden geliyor (31 Eki 2026,
         rehberin isteği): ders zaten kitaptan otomatik seçiliyordu ama konu
         hiç sorulmuyordu, "şu kitaptan şu konu" denemiyordu. `?book=` ucu
         sınav dersini okul dersine çevirmeyi de üstleniyor. */
      ? { book: draft.book }
      : okulKapsami(draft.category)
        ? { grade: KAPSAM_SINIFLARI[draft.category], curriculum: 'maarif' }
        : (scope ? { student: scope } : undefined);
    listTopics(draft.subject, konuSuzgeci).then((list) => {
      if (!alive) return;
      setTopics(list);
      setTopicState(list.length ? 'hazir' : 'bos');
    }).catch(() => {
      if (!alive) return;
      // Hata ile "konu yok" ayrı şeyler: ikisi de boş liste gösteriyordu ve
      // rehber ucun düştüğünü hiç öğrenmiyordu.
      setTopicState('hata');
    });
    return () => { alive = false; };
  }, [draft.subject, draft.category, draft.kind, draft.book, scope]);

  useEffect(() => {
    let alive = true;
    setBlocks(null);
    setWindowError('');
    setProgramId(null);
    draftStore.current = { blocks: [], win: null };
    if (!scope) {
      setRanges([]);
      setLibrary([]);
      getSchedule(null).then((d) => {
        if (!alive) return;
        setBlocks(d.blocks);
        setWin({ startDate: d.startDate, dayCount: d.dayCount });
      }).catch(() => {
        // Tahta `{!blocks ? <Spinner/>}` ile bekliyor; `blocks` null kalırsa
        // sonsuza kadar döner. Öğrenci modundaki dal da aynı şeyi yapıyor:
        // boş bir tahtayla aç, hatayı yaz — rehber çalışmaya başlayabilsin.
        if (!alive) return;
        setWin({ startDate: today(), dayCount: DEFAULT_DAY_COUNT });
        setBlocks([]);
        setWindowError('Kayıtlı taslak yüklenemedi; boş bir tahta açıldı.');
      });
      return () => { alive = false; };
    }
    // Öğrenci modu: taslakla açılır, pencere ilk boş günden başlar. Öğrencinin
    // rutini varsa taslak onun görevleriyle dolu gelir (19 Eyl 2026 kararı):
    // rutin "her hafta buradan başla" demek, rehber üstünde oynayıp Ata der.
    forgetStudentProgram(scope);
    Promise.all([
      listProgramRanges(scope),
      programDefaults(),
      listTemplates().catch(() => []),
    ])
      .then(([r, defaults, tpls]) => {
        if (!alive) return;
        const dayCount = defaults.dayCount || DEFAULT_DAY_COUNT;
        const startDate = today();
        const routine = defaults.routinePrefill
          ? tpls.find((t) => t.auto_apply && String(t.student) === String(scope))
          : null;
        setRanges(r);
        setWin({ startDate, dayCount });
        setBlocks(routine ? templateToBlocks(routine, startDate, dayCount).blocks : []);
      })
      .catch(() => {
        if (!alive) return;
        setWin({ startDate: today(), dayCount: DEFAULT_DAY_COUNT });
        setBlocks([]);
      });
    // Kitaplık rafı yan bilgi; gelmezse boş kalır, tahtayı düşürmez.
    listBooks(scope).then((d) => { if (alive) setLibrary(d); }).catch(() => {
      if (alive) setLibrary([]);
    });
    return () => { alive = false; };
  }, [scope]);

  /** Öğrencinin program listesi değişince (atama, taşıma) dolu günler ve özet. */
  const refreshStudentData = useCallback(() => {
    if (!scope) return;
    listProgramRanges(scope).then(setRanges).catch(() => {});
    getStudentPrograms(scope).then(setHistory).catch(() => {});
  }, [scope]);

  /** Öğrenci modunda tahtayı sunucudaki gerçek hâline getirir.
   *  Tahtanın dışında (atama penceresinden) program değişince ya da bir kayıt
   *  reddedilince çağrılır; aksi hâlde tahta sunucuda olmayan bir şeyi gösterir. */
  const reloadBoard = useCallback(async () => {
    if (!scope) return;
    if (programId != null) {
      try {
        const d = await openStudentProgram(scope, programId);
        setBlocks(d.blocks);
        setWin({ startDate: d.startDate, dayCount: d.dayCount });
      } catch {
        /* tahta olduğu gibi kalır; hata mesajı zaten gösteriliyor */
      }
    }
    refreshStudentData();
  }, [scope, programId, refreshStudentData]);

  const commit = useCallback(
    (raw) => {
      // Ders satırlı görünümde satır değiştirmek bloğun türünü de değiştirebilir;
      // dış bloğun adı boş kalmasın (backend başlık ister).
      const next = raw.map(ensureBlockValid);
      setBlocks(next);                       // iyimser güncelleme
      // Öğrenci taslağı kaydedilmez; program yalnız "Ata" ile oluşur.
      if (scope && programId == null) return;
      saveSchedule(scope, next, win)
        .then((saved) => {
          if (!saved) return;
          setBlocks(saved);                  // geçici id'ler → gerçek task id'leri
          // Backend blok kaydedilirken süre hafızasını günceller; yerel kopyayı tazele.
          loadDurationMemory().then(setDurationMemory).catch(() => {});
        })
        .catch((err) => {
          // Eskiden sessizce yutuluyordu: blok tahtada kalıyor ama sunucuya hiç
          // gitmiyordu (ör. program oluşturma örtüşmeden 400). Rehber kaydettiğini
          // sanıyordu, öğrenci hiçbir şey görmüyordu. Artık hata gösteriliyor ve
          // tahta sunucudaki gerçek hâline dönüyor.
          setWindowError(apiMessage(err, 'Değişiklik kaydedilemedi.'));
          reloadBoard();
        });
    },
    [scope, win, programId, reloadBoard]
  );

  /** Pencereyi değiştirir. Program varsa backend'e PATCH'lenir (örtüşme reddedilir). */
  const changeWindow = useCallback(
    async (patch) => {
      const next = { ...win, ...patch };
      setWindowError('');
      if (!scope) {
        setGeneralWindow(next);
        setWin(next);
        return;
      }
      if (programId == null) { setWin(next); return; }   // taslak: yalnız yerel
      try {
        await updateProgramWindow(programId, next);
        const d = await openStudentProgram(scope, programId);
        setWin({ startDate: d.startDate, dayCount: d.dayCount });
        setBlocks(d.blocks);
        refreshStudentData();
      } catch (err) {
        setWindowError(apiMessage(err, 'Pencere değiştirilemedi.'));
      }
    },
    [win, scope, programId, refreshStudentData]
  );

  /** Açık programı siler (ör. hatalı atamayla boş kalmış hafta) ve taslağa döner.
   *  Yalnız onay penceresinden çağrılır. */
  async function removeOpenProgram() {
    if (!scope || programId == null) return;
    setDeleting(true);
    try {
      await deleteProgram(programId);
      refreshStudentData();
      setDeleteAsk(false);
      await selectProgram('');
    } catch (err) {
      setDeleteAsk(false);
      setWindowError(apiMessage(err, 'Program silinemedi.'));
    } finally {
      setDeleting(false);
    }
  }

  /** Şerit: taslak ("") ya da düzenlenecek mevcut program. */
  async function selectProgram(id) {
    setWindowError('');
    if (!id) {
      forgetStudentProgram(scope);
      setProgramId(null);
      const saved = draftStore.current;
      setBlocks(saved.blocks || []);
      setWin(saved.win || { startDate: today(), dayCount: win.dayCount });
      return;
    }
    const r = ranges.find((x) => String(x.id) === String(id));
    if (r?.isApproved) return;   // listede zaten seçilemez
    const label = r ? windowRangeText(r.start, r.dayCount) : 'Seçilen';
    setConfirmAsk({
      title: 'Haftayı düzenle',
      body: <><strong>{label}</strong> haftasının programını düzenlemek istediğinize emin misiniz? Değişiklikler öğrenciye anında yansır.</>,
      confirmLabel: 'Düzenle',
      onConfirm: () => openProgram(id),
    });
  }

  async function openProgram(id) {
    if (programId == null) draftStore.current = { blocks: blocks || [], win };
    setBlocks(null);
    try {
      const d = await openStudentProgram(scope, id);
      setProgramId(Number(id));
      setBlocks(d.blocks);
      setWin({ startDate: d.startDate, dayCount: d.dayCount });
    } catch (err) {
      setWindowError(apiMessage(err, 'Program açılamadı.'));
      setProgramId(null);
      setBlocks(draftStore.current.blocks || []);
    }
  }

  // Öğrenci geçmişi (alttaki özet çubuğu: geçen hafta + toplam)
  useEffect(() => {
    if (mode === 'ogrenci' && studentId) {
      getStudentPrograms(studentId).then(setHistory).catch(() => setHistory([]));
    } else {
      setHistory([]);
    }
  }, [mode, studentId]);

  // Şablonları yükle
  useEffect(() => { listTemplates().then(setTemplates).catch(() => {}); }, []);

  /* Tahta düzeni tercihi (Ayarlar → Program varsayılanları). Bir kez, açılışta
     uygulanıyor: sonrasında sayfadaki düğmeyle değiştirmek serbest ve o
     değişiklik tercihi ezmez — geçici bir bakış için ayarlara gitmek gerekmesin. */
  useEffect(() => {
    let alive = true;
    programDefaults()
      .then(({ boardLayout, blockMinutes, routinePrefill }) => {
        if (!alive) return;
        if (boardLayout) setView(boardLayout);
        setBoardPrefs({ blockMinutes, routinePrefill });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const reloadTemplates = () => listTemplates().then(setTemplates).catch(() => {});

  async function handleSaveTemplate() {
    // Bir şablon yüklüyse: aynı objeyi güncelle (adı korunur). İstersen yeni olarak da kaydet.
    if (loadedTemplate) {
      const update = window.confirm(
        `"${loadedTemplate.name}" şablonunu güncelle?\n(İptal: yeni şablon olarak kaydet)`
      );
      if (update) {
        try {
          await updateTemplate(loadedTemplate.id, loadedTemplate.name, blocks || [], win.startDate);
          await reloadTemplates();
          window.alert(`"${loadedTemplate.name}" güncellendi.`);
        } catch (err) {
          window.alert(apiMessage(err, 'Şablon güncellenemedi.'));
        }
        return;
      }
    }
    const name = window.prompt('Şablon adı (ör. "Sayısal 1 default"):');
    if (!name || !name.trim()) return;
    try {
      const created = await createTemplate(name.trim(), blocks || [], win.startDate);
      await reloadTemplates();
      setLoadedTemplate({ id: created.id, name: created.name });   // artık bu şablonu düzenliyoruz
      window.alert(`"${name.trim()}" şablonu kaydedildi.`);
    } catch (err) {
      window.alert(apiMessage(err, 'Şablon kaydedilemedi (aynı isim olabilir).'));
    }
  }

  function handleLoadTemplate(tpl) {
    // Şablon hafta gününe göre saklanır; pencereye düşmeyen günler atlanır.
    const { blocks: loaded, skipped } = templateToBlocks(tpl, win.startDate, win.dayCount);
    commit(loaded);                                      // tahtaya yükle (mode'a göre kaydedilir)
    setLoadedTemplate({ id: tpl.id, name: tpl.name });   // düzenlenen şablon = bu obje
    if (skipped > 0) {
      window.alert(
        `${skipped} blok bu ${win.dayCount} günlük pencereye düşmediği için yüklenmedi. `
        + 'Gün sayısını artırıp yeniden yükleyebilirsin.'
      );
    }
  }

  /* Öğrencinin rutini = ona bağlı ve `auto_apply` açık şablon. Tahta
     açılışındaki ön dolgu da aynı ölçütü kullanıyor (bkz. yukarıdaki
     `routinePrefill`); ikisi ayrışmasın diye buradan okunuyor. */
  const ogrenciRutini = scope
    ? templates.find((t) => t.auto_apply && String(t.student) === String(scope))
    : null;

  async function handleDeleteTemplate(id) {
    if (!window.confirm('Şablon silinsin mi?')) return;
    await deleteTemplate(id);
    if (loadedTemplate?.id === id) setLoadedTemplate(null);
    reloadTemplates();
  }

  /** Seçili öğrencinin rutinini tahtaya aktarır.
   *
   *  Rutin öğrencinin KENDİ uygulamasında kurduğu plandır (rehber rutin
   *  kurmaz, 31 Eki 2026 kullanıcı kararı); burada yalnız okunup yükleniyor.
   *  Tahta açılırken `routinePrefill` açıksa zaten bir kez dolduruluyor — bu
   *  düğme tahtayı temizledikten sonra geri getirmeye yarıyor. */
  function handleLoadRoutine() {
    if (!ogrenciRutini) return;
    handleLoadTemplate(ogrenciRutini);
  }

  /* Gün sütunu başına o günün blokları, gösterim sırasında.
     Tahtanın tek yerleşim bilgisi bu: saat yok, sütun ve sıra var. */
  const blocksByDay = useMemo(() => {
    const map = new Map();
    (blocks ?? []).forEach((b) => {
      if (!map.has(b.dayIndex)) map.set(b.dayIndex, []);
      map.get(b.dayIndex).push(b);
    });
    map.forEach((list) => list.sort(byOrder));
    return map;
  }, [blocks]);

  // Çalışma saati dış meşguliyetleri saymaz; onlar ayrı gösterilir.
  const totalMin = useMemo(() => studyMinutes(blocks ?? []), [blocks]);
  const outsideMin = useMemo(() => externalMinutes(blocks ?? []), [blocks]);
  const days = useMemo(
    () => (win.startDate ? windowDays(win.startDate, win.dayCount) : []),
    [win.startDate, win.dayCount]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  function handleDragStart(event) {
    setActiveDrag(event.active.data.current);
  }

  function handleDragOver(event) {
    const parts = event.over ? String(event.over.id).split(':') : [];
    setOverDay(parts[1] === 'row' ? Number(parts[0]) : null);
  }

  function handleDragEnd(event) {
    setActiveDrag(null);
    setOverDay(null);
    lastDragEnd.current = Date.now();
    const { active, over } = event;
    if (!over) return;

    const payload = active.data.current;
    const durationMin = payload.durationMin ?? 60;
    /* Droppable id iki biçimde gelir:
       gün sütunlu düzen → "gun"
       ders satırlı düzen → "gun:row:<satır anahtarı>"
       İkisinde de bırakma yeri GÜN SÜTUNUDUR: hangi satırın üstüne bırakılırsa
       bırakılsın blok kendi dersinde kalır, yalnız günü değişir. Yerleştirme
       için saat hesabı yok — blok o günün yığınının sonuna eklenir. */
    const parts = String(over.id).split(':');
    const dayIndex = Number(parts[0]);
    if (Number.isNaN(dayIndex)) return;

    if (payload.dragKind === 'new') {
      commit([...blocks, {
        ...blockFromPayload(payload), id: `b${Date.now()}`, dayIndex, durationMin,
        order: nextOrder(blocks, dayIndex),
      }]);
    } else {
      const block = blocks.find((b) => b.id === payload.blockId);
      if (!block || block.dayIndex === dayIndex) return;   // aynı güne bırakmak işlem değil
      commit(blocks.map((b) => (b.id === payload.blockId
        ? { ...b, dayIndex, order: nextOrder(blocks, dayIndex) }
        : b)));
    }
  }

  function openNote(id) {
    const block = blocks.find((b) => b.id === id);
    if (block) setNoteEdit({ id, text: block.note || '' });
  }

  function saveNote() {
    if (!noteEdit) return;
    const text = noteEdit.text.trim();
    commit(blocks.map((b) => (b.id === noteEdit.id ? { ...b, note: text } : b)));
    setNoteEdit(null);
  }

  function removeBlock(id) {
    commit(blocks.filter((b) => b.id !== id));
  }

  /** Hücre penceresindeki düzenlemeleri uygular.
   *
   *  Eskiden süre uzayınca çakışma aranıp blok kaydırılıyor, sığmazsa hata
   *  dönüyordu. Saat kalkınca (kontrat v5.0) çakışma diye bir şey kalmadı:
   *  süre serbestçe büyür, gün ne kadar dolu olursa olsun kabul edilir. */
  function saveCell(edits) {
    let next = blocks.map((b) => {
      const e = edits[b.id];
      if (!e) return b;
      const patch = { durationMin: e.durationMin, note: (e.note || '').trim() };
      if (b.kind === 'external') {
        patch.topic = (e.topic || '').trim() || 'Dış meşguliyet';
      } else if (b.kind === 'study') {
        const book = library.find((bk) => String(bk.id) === e.book);
        Object.assign(patch, {
          type: e.type,
          typeName: e.type ? taskTypeMap[e.type]?.name ?? b.typeName : null,
          topic: e.topic,
          book: e.book ? Number(e.book) : null,
          bookLabel: e.book ? (book?.label ?? b.bookLabel) : null,
        });
      }
      return { ...b, ...patch };
    });
    commit(next);
    return null;
  }

  function clearAll() {
    // Açık bir programda "Temizle" öğrencinin görevlerini siler; taslakta değil.
    const doClear = () => {
      commit([]);
      setLoadedTemplate(null);   // boş board = artık bir şablon düzenlenmiyor
    };
    if (scope && programId != null) {
      const r = ranges.find((x) => x.id === programId);
      const label = r ? windowRangeText(r.start, r.dayCount) : 'Bu';
      setConfirmAsk({
        title: 'Programı temizle',
        body: <><strong>{label}</strong> haftasındaki bütün görevler silinecek. Öğrenci bu görevleri artık göremeyecek.</>,
        confirmLabel: 'Evet, temizle',
        danger: true,
        onConfirm: doClear,
      });
      return;
    }
    doClear();
  }

  /** Tahtanın penceresinden önce başlayan en yakın programın bloklarını getirir.
   *  Bloklar kopya: görev kimlikleri atılır, tamamlanma sıfırlanır. */
  function loadLastWeek() {
    const candidates = history.filter((p) => p.id !== programId && p.blocks?.length);
    const prev = candidates.find((p) => p.startDate < win.startDate) || candidates[0];
    if (!prev) { setWindowError('Yüklenecek önceki program yok.'); return; }
    const stamp = Date.now();
    commit(prev.blocks.map((b, i) => ({
      ...b, id: `b${stamp}-${i}`, taskId: undefined, completion: 'none', isCompleted: false,
    })));
  }

  /** Bloğa tıklanınca sağdaki formu o bloğun değerleriyle doldurur.
   *
   *  Blok tahtada sürüklenebilir olduğu için tıklama ile sürükleme ayrışmalı;
   *  ayrım `StackedBlock` içinde (sürükleme bittiyse tıklama sayılmaz).
   */
  /** "Bu güne ekle": draft'ı seçili günlerin yığınına ekler.
   *  Gün ne kadar doluysa dolsun eklenir — sığmama diye bir durum yok. */
  function addToSelectedDays() {
    if (draft.days.length === 0 || !draftFields) return;
    const base = draftFields;
    let next = [...blocks];
    draft.days.forEach((dayIndex) => {
      next = [
        ...next,
        {
          ...base,
          id: `b${Date.now()}-${dayIndex}`,
          dayIndex,
          order: nextOrder(next, dayIndex),
          durationMin: draft.durationMin,
        },
      ];
    });
    commit(next);
    setDraft((d) => ({ ...d, days: [] }));
  }

  function switchMode(next) {
    setMode(next);
    setLoadedTemplate(null);   // mod değişince şablon düzenleme bağlamı biter
    if (next === 'genel') {
      setParams({}, { replace: true });
      // Genel modda kitap yok → Kitap türündeysek TYT'ye dön.
      setDraft((d) => {
        if (d.category !== 'kitap') return d;
        const first = subjects.find((x) => x.category === 'tyt');
        return { ...d, category: 'tyt', subject: String(first?.id ?? ''), book: '' };
      });
    } else {
      setParams({ ogrenci: studentId }, { replace: true });
    }
  }

  const activeStudent = students.find((x) => String(x.id) === String(studentId));
  const catalogReady = subjects.length > 0 && taskTypes.length > 0;

  // Kitap yalnız çalışma bloğunda anlamlı; dış/deneme bloklarında kaynak kitap yok.
  const isBookMode = draft.kind === 'study' && draft.category === 'kitap';
  const isExternal = draft.kind === 'external';
  const isExam = draft.kind === 'exam';

  // Tür toggle: kapsamlar öğrencinin sınıfından (bkz. `kapsamSecenekleri`);
  // Kitap yalnız öğrenci modunda (kitap öğrenciye bağlı) ve yalnız çalışma
  // bloğunda — denemenin kaynak kitabı olmaz.
  const typeOptions = useMemo(
    () => {
      const kapsamlar = kapsamSecenekleri(mode === 'ogrenci' ? activeStudent : null);
      return (mode === 'ogrenci' && !isExam
        ? [...kapsamlar, { value: 'kitap', label: 'Kitap' }]
        : kapsamlar);
    },
    [mode, isExam, activeStudent]
  );

  /* Öğrenci değişince seçili kapsam listede kalmayabilir (11'den 9'a geçince
     "11. Sınıf" diye bir seçenek yok). Kalmıyorsa ilk kapsama ve onun ilk
     dersine düşülüyor; yoksa tahta hiçbir derse uymayan bir türde kalıyor ve
     Ders listesi boşalıyordu. */
  useEffect(() => {
    const gecerli = typeOptions.map((o) => o.value);
    if (gecerli.includes(draft.category)) return;
    const ilk = gecerli[0];
    if (!ilk) return;
    const dersler = subjects.filter(
      (x) => (okulKapsami(ilk) ? x.category === 'okul' : x.category === ilk)
        && !aggregateSectionIds.has(x.id)
    );
    setDraft((d) => ({
      ...d, category: ilk, subject: String(dersler[0]?.id ?? ''), topic: '', book: '',
    }));
  }, [typeOptions, draft.category, subjects, aggregateSectionIds]);

  /* Deneme sekmeleri de öğrencinin sınıfından (bkz. `denemeSekmeleri`).
     Şablon kipinde öğrenci yok → TYT/AYT/Özel. */
  const examTabs = useMemo(
    () => denemeSekmeleri(mode === 'ogrenci' ? activeStudent : null),
    [mode, activeStudent]
  );

  /* Seçili deneme sekmesi listede kalmayabilir: 12'den 11'e geçince "AYT"
     diye bir sekme yok. Kalmıyorsa ilk sekmeye düşülüyor ve seçim
     sıfırlanıyor — AYT kapsamı 1. Aşama'nın listesinde geçerli değil. */
  useEffect(() => {
    if (examTabs.some((o) => o.value === draft.examTab)) return;
    const ilk = examTabs[0]?.value;
    if (!ilk) return;
    setDraft((d) => ({
      ...d, examTab: ilk, examScope: '', examType: '', subject: '',
    }));
  }, [examTabs, draft.examTab]);

  /* Konu alanı iki yerde birden çiziliyor: çalışma bloğunda ve kitap
     bloğunda (31 Eki 2026). Kitapta ders zaten kitaptan geliyordu ama konu
     hiç sorulmuyordu; rehber "şu kitaptan şu konu" diyemiyordu. */
  const konuAlani = (
    <Field label="Konu">
      {/* İki düzeyli katalog: şemsiye konunun üzerine gelince alt konuları
          solda açılır. Şemsiye de seçilebilir kalır. */}
      <TopicPicker
        topics={topics}
        value={draft.topic}
        onChange={(ad) => setDraft((d) => ({ ...d, topic: ad }))}
        disabled={topicState !== 'hazir'}
        placeholder={{
          yukleniyor: 'Konular yükleniyor…',
          hata: 'Konular yüklenemedi',
          bos: 'Bu derse konu tanımlı değil',
          hazir: 'Konu seçin (opsiyonel)',
        }[topicState]}
      />
    </Field>
  );

  // Ders alanı: dış blokta ve genel denemede gösterilmez.
  /* Denemede ders/tür alanları YOK: seçim artık deneme sekmesinin kendi
     listesinden yapılıyor. İkisi birden durduğunda çelişkili seçimler
     üretilebiliyordu. */
  const showSubjectFields = !isExternal && !isExam;

  /* Seçili sekmenin seçenekleri. TYT/AYT'de "Genel" + o sınavın dersleri
     (bölüm satırları dahil: "TYT Sosyal Bilimler" ayrı bir seçenek);
     Özel'de rehberin branş denemesi kataloğu. */
  const examChoices = useMemo(() => {
    if (draft.examTab === 'ozel') {
      return examTypes.map((x) => ({ value: `t${x.id}`, label: x.name }));
    }
    const birinciAsama = examTabs === MAARIF_EXAM_TABS;
    const genel = draft.examTab === 'tyt'
      ? (birinciAsama ? 'Genel 1. Aşama Denemesi' : 'Genel TYT Denemesi')
      : 'Genel AYT Denemesi';
    return [
      { value: `g${draft.examTab}`, label: genel },
      ...subjects
        .filter((x) => x.category === draft.examTab)
        .map((x) => ({ value: `s${x.id}`, label: x.label })),
    ];
  }, [draft.examTab, examTypes, subjects, examTabs]);

  /* Seçimin tek gösterimi: hangi alan doluysa ondan türetiliyor. Ayrı bir
     state tutulsaydı blok düzenlemeye açıldığında ikisi ayrışabilirdi. */
  const examChoiceValue = draft.examType
    ? `t${draft.examType}`
    : draft.examScope
      ? `g${draft.examScope}`
      : draft.subject
        ? `s${draft.subject}`
        : '';

  /** Sekme değişince seçim sıfırlanır: önceki sekmenin seçeneği burada
   *  geçerli değil ve taşınırsa çelişki doğar. */
  const setExamTab = useCallback((tab) => {
    setDraft((d) => ({
      ...d, examTab: tab, examScope: '', subject: '', examType: '',
    }));
  }, []);

  /** Üç alandan YALNIZ birini doldurur; ötekiler temizlenir. */
  const setExamChoice = useCallback((val) => {
    setDraft((d) => {
      const temiz = { ...d, examScope: '', subject: '', examType: '' };
      if (!val) return temiz;
      const tur = val[0];
      const id = val.slice(1);
      if (tur === 'g') return { ...temiz, examScope: id };
      if (tur === 's') return { ...temiz, subject: id };
      return { ...temiz, examType: id };
    });
  }, []);
  /* Çalışma türü ve konu **denemede sorulmaz**: deneme kendi başına bir çalışma
     türüdür ve tek bir konusu yoktur, sınavın kapsadığı her şeyi içerir. */
  const showMethodFields = showSubjectFields && !isExam;

  /* Seçili ders, o anda GÖSTERİLEN listede yoksa ilk geçerli derse kay.
   *
   * Bu olmadan `draft.subject` listede bulunmayan bir derste takılı kalıyordu
   * ve belirti kullanıcıya rastgele görünüyordu: Konu alanı "Bu derse konu
   * tanımlı değil" diyor, başka bir ders seçip geri dönünce düzeliyordu.
   * Sebebi deneme bloğu: denemede bileşik sınav bölümleri de listeleniyor
   * ("TYT Fen Bilimleri"), çalışmada listelenmiyor. Denemede o bölüm seçilip
   * çalışmaya dönülünce seçim listede olmayan bir id'de kalıyor, konu ucu da
   * boş dönüyordu. Aynı şey "Tür" düğmesinde de oluyordu: ilk ders SÜZÜLMEMİŞ
   * listeden seçiliyordu (aşağıdaki `onChange` da düzeltildi).
   *
   * Düzeltme listeye bakıyor, tek tek sebeplere değil: hangi yoldan gelirse
   * gelsin geçersiz seçim kendini toparlar. */
  useEffect(() => {
    if (isBookMode || !showSubjectFields) return;
    if (!filteredSubjects.length) return;
    if (filteredSubjects.some((x) => String(x.id) === String(draft.subject))) return;
    setDraft((d) => ({ ...d, subject: String(filteredSubjects[0].id) }));
  }, [filteredSubjects, draft.subject, isBookMode, showSubjectFields]);

  /* Süre hafızası (A4): ders/metod/konu üçlüsü değişince, rehberin bu kombinasyonda
     en son kullandığı süre varsayılan olarak gelir — hafıza rehber özelinde olduğu
     için başka bir öğrencide de aynı süre açılır. Kombinasyon değişmedikçe tetiklenmez,
     böylece elle girilen süre ezilmez. Ders/metodu olmayan bloklarda (dış meşguliyet,
     genel deneme) hafıza yoktur. */
  /* Hafızada yoksa rehberin varsayılan blok süresi (Tercihler, 20 Eyl 2026):
     "varsayılan 40 dk" dendiyse hiç kullanılmamış her kombinasyon 40 dk açılır. */
  useEffect(() => {
    const remembered = showSubjectFields
      ? durationMemory.get(durationKey(draft.subject, draft.type, draft.topic))
      : null;
    /* Denemede sınav süresi: kapsam seçiliyse ondan, ders bazlı denemede
       dersin kategorisinden. Hafıza önce gelir — "ilk seçildiğinde" 165/180
       demek, rehberin daha önce elle verdiği süreyi ezmek değil. */
    // Sekmeden okunuyor: "Özel"de sınav süresi diye bir şey yok, oradaki
    // bloklar rehberin varsayılan blok süresiyle açılır.
    const examDefault = isExam ? EXAM_DEFAULT_MINUTES[draft.examTab] : null;
    setDraft((d) => ({
      ...d,
      durationMin: remembered || examDefault || boardPrefs.blockMinutes,
    }));
  }, [showSubjectFields, draft.subject, draft.type, draft.topic, durationMemory,
    boardPrefs.blockMinutes, isExam, draft.examTab]);

  // Kitap modu: öğrencinin ders-kitaplarındaki dersler + seçilen derse göre kitaplar.
  const bookSubjects = useMemo(() => {
    const seen = new Map();
    library
      .filter((b) => b.kind === 'ders' && b.subject)
      .forEach((b) => { if (!seen.has(b.subject)) seen.set(b.subject, { id: b.subject, name: b.subjectLabel }); });
    return [...seen.values()];
  }, [library]);
  const booksForSubject = useMemo(
    () => library.filter((b) => b.kind === 'ders' && String(b.subject) === String(draft.subject)),
    [library, draft.subject]
  );
  const activeBook = useMemo(
    () => library.find((b) => String(b.id) === String(draft.book)) || null,
    [library, draft.book]
  );

  // Önizleme ve "güne ekle"nin kullandığı blok alanları — moda göre üretilir.
  const draftFields = useMemo(() => {
    // Kitap bloğunda da konu seçilebiliyor; `bookBlockFields` kitabın
    // künyesini kuruyor, konu taslaktan geliyor.
    if (isBookMode) {
      return activeBook
        ? { ...bookBlockFields(activeBook), topic: draft.topic }
        : null;
    }
    return draftBlockFields(draft, subjectMap, taskTypeMap, examTypes);
  }, [isBookMode, activeBook, bookBlockFields, draft, subjectMap, taskTypeMap,
    examTypes]);


  // Ders satırlı görünümün satırları. Kullanıcının yönettiği bir liste: varsayılanı
  // öğrencinin alanına düşen dersler (backend'den), üstüne ekleyip çıkarabiliyor.
  // Blok içeren satırlar listede olmasa da gösterilir — hiçbir blok gizlenmemeli.
  const [rowKeys, setRowKeys] = useState(null);
  const [rowsEditing, setRowsEditing] = useState(false);

  // Öğrenci (ya da genel mod) değişince varsayılan satırları kur. Kullanıcının
  // önceki düzenlemesi varsa localStorage'dan geri gelir; görünüm tercihi olduğu
  // için sunucuya yazılmıyor.
  useEffect(() => {
    let alive = true;
    const storeKey = `dp-rows-${scope || 'genel'}`;
    const saved = readRowPrefs(storeKey);
    if (saved) { setRowKeys(saved); return () => { alive = false; }; }
    setRowKeys(null);
    listFieldSubjects(scope || undefined)
      .then((subs) => { if (alive) setRowKeys(subs.map((x) => `sub-${x.id}`)); })
      .catch(() => { if (alive) setRowKeys([]); });
    return () => { alive = false; };
  }, [scope]);

  const setRows = useCallback((next) => {
    setRowKeys(next);
    writeRowPrefs(`dp-rows-${scope || 'genel'}`, next);
  }, [scope]);

  // Satır anahtarı → görünen ad/renk. Blok taşıyan satırlar için bloğun kendi
  // alanlarından, boş satırlar için ders kataloğundan çözülür.
  const rowInfo = useCallback((key) => {
    // Katalog sırası: dersin sınav kitapçığındaki yeri (sunucudan, bkz. catalog.js).
    const katalogSira = key.startsWith('sub-')
      ? (subjects.find((x) => `sub-${x.id}` === key)?.order ?? 9999)
      : 0;
    const withBlock = (blocks ?? []).find((b) => subjectRowKey(b) === key);
    if (withBlock) {
      return { key, label: subjectRowLabel(withBlock), color: withBlock.subjectColor,
        order: subjectRowOrder(withBlock), katalogSira };
    }
    const fields = subjectRowFields(key, subjects);
    return { key, label: subjectRowLabel(fields), color: fields.subjectColor,
      order: subjectRowOrder(fields), katalogSira };
  }, [blocks, subjects]);

  /* Satır sırası üç kademeli:
   *
   *  1. **Görevi olan satırlar üstte.** Rehber görev eklediği dersi aramasın;
   *     AYT Matematik listenin en altındaki satır olsa bile görev girilince
   *     boş satırların üstüne çıkar (kullanıcı isteği, 1 Ekim 2026).
   *  2. Grup: dersler → genel denemeler → dış meşguliyet.
   *  3. Katalog sırası: TYT (Türkçe · Sosyal · Matematik · Fen), sonra AYT
   *     (Edebiyat · Sosyal · Matematik · Fen). Bu sıra SUNUCUDA tutuluyor
   *     (`Subject.display_order`); burada alfabetik sıralanıyordu ve sınav
   *     kitapçığının dizilimiyle ilgisiz bir sonuç veriyordu.
   */
  const subjectRows = useMemo(() => {
    const keys = new Set(rowKeys ?? []);
    // Blok taşıyan ve taslağın satırı her hâlükârda görünür.
    (blocks ?? []).forEach((b) => keys.add(subjectRowKey(b)));
    if (draftFields) keys.add(subjectRowKey(draftFields));
    const doluAnahtarlar = new Set((blocks ?? []).map(subjectRowKey));
    return [...keys]
      .map((key) => ({ ...rowInfo(key), dolu: doluAnahtarlar.has(key) }))
      .sort((a, b) => (
        (a.dolu === b.dolu ? 0 : a.dolu ? -1 : 1)
        || a.order - b.order
        || a.katalogSira - b.katalogSira
        || a.label.localeCompare(b.label, 'tr')
      ));
  }, [rowKeys, blocks, draftFields, rowInfo]);

  // Henüz satırı olmayan, eklenebilir seçenekler.
  const addableRows = useMemo(() => {
    const shown = new Set(subjectRows.map((r) => r.key));
    const opts = subjects
      // Tahta satırları çalışma satırıdır; toplu bölümler satır olarak açılmaz.
      .filter((x) => !aggregateSectionIds.has(x.id))
      .map((x) => ({ key: `sub-${x.id}`, label: x.label }))
      .concat([
        { key: 'exam-tyt', label: 'Genel TYT' },
        { key: 'exam-ayt', label: 'Genel AYT' },
        { key: 'ext', label: 'Dış meşguliyet' },
      ]);
    return opts.filter((o) => !shown.has(o.key));
  }, [subjects, subjectRows, aggregateSectionIds]);

  /** Blok taşıyan satır silinemez — silinirse blokları görünmez olurdu. */
  const rowHasBlocks = useCallback(
    (key) => (blocks ?? []).some((b) => subjectRowKey(b) === key),
    [blocks]
  );

  /** Satırları öğrencinin alan listesine geri döndürür. */
  const resetRows = useCallback(() => {
    clearRowPrefs(`dp-rows-${scope || 'genel'}`);
    setRowKeys(null);
    listFieldSubjects(scope || undefined)
      .then((subs) => setRowKeys(subs.map((x) => `sub-${x.id}`)))
      .catch(() => setRowKeys([]));
  }, [scope]);

  // Kitap modunda seçili ders/kitap kütüphaneyle tutarlı kalsın (öğrenci değişince
  // ya da moda ilk geçişte ilk uygun ders+kitaba düşer).
  useEffect(() => {
    if (!isBookMode) return;
    const subjectOk = bookSubjects.some((x) => String(x.id) === String(draft.subject));
    const subjectId = subjectOk ? draft.subject : String(bookSubjects[0]?.id ?? '');
    const books = library.filter((b) => b.kind === 'ders' && String(b.subject) === String(subjectId));
    const bookOk = books.some((b) => String(b.id) === String(draft.book));
    const bookId = bookOk ? draft.book : String(books[0]?.id ?? '');
    if (subjectId !== draft.subject || bookId !== draft.book) {
      setDraft((d) => ({ ...d, subject: subjectId, book: bookId }));
    }
  }, [isBookMode, library, bookSubjects, draft.subject, draft.book]);

  return (
    <div className={s.page}>
      <div className={s.screen}>
      {/* Tek şerit: mod, pencere ve eylemler ayrı satırlara bölünmüyor. Önce iki
          ayrı çubuktu (mod + pencere) ve ikisi birlikte 117px yer kaplayıp tahtayı
          ekrandan taşırıyordu. Gruplar arasına ince ayıraç konuyor; alan
          yetmezse şerit sarar. */}
      {/* Şerit iki AÇIK satır. Tek saran flex satırıyken eylemler alta düşüyor
          ve o satırın solu bomboş kalıyordu; ızgara denemesi ise ayarları
          547px'e sıkıştırıp üç satıra çıkardı. Burada her satırın iki ucu da
          dolu: solda bağlam, sağda o satırın çıktısı. */}
      {/* Şeridin tamamı baskıda düşer: öğrenci adı ve hafta aralığı
          tahtanın kendi baskı başlığında zaten yazıyor. */}
      <div data-print="hide" data-tour="plan-serit" className={s.ribbon}>
        <div className={s.ribbonRow}>
          <div className={s.ribbonGroup}>
            <PillGroup options={MODES} value={mode} onChange={switchMode} />
            {mode === 'ogrenci' && (
              <StudentPicker
                className={s.studentSelect}
                students={students}
                value={studentId}
                onChange={(id) => {
                  setStudentId(id);
                  setParams({ ogrenci: id }, { replace: true });
                }}
                ariaLabel="Öğrenci seç"
              />
            )}
            {mode === 'ogrenci' && studentId && (
              <Select
                className={s.programSelect}
                value={programId ?? ''}
                onChange={(e) => selectProgram(e.target.value)}
                aria-label="Program"
              >
                <option value="">Yeni Plan</option>
                {ranges.map((r) => (
                  <option key={r.id} value={r.id} disabled={r.isApproved}>
                    {windowRangeText(r.start, r.dayCount)}{r.isApproved ? ' · onaylı' : ''}
                  </option>
                ))}
              </Select>
            )}
            {mode === 'ogrenci' && programId != null && (
              <Button variant="danger" size="sm" onClick={() => setDeleteAsk(true)} title="Bu programı sil">
                <Trash2 size={13} /> Programı sil
              </Button>
            )}
          </div>

          {win.startDate && (
            <div className={s.ribbonGroup}>
              {/* Etiketler Field'ın üstten bloklu düzeni yerine yan yana:
                  şeritte dikey yer kalmıyor. */}
              <label className={s.inlineField} title="Program başlangıç tarihi">
                <DateField
                  value={win.startDate}
                  onChange={(iso) => changeWindow({ startDate: iso })}
                  ariaLabel="Program başlangıç tarihi"
                />
              </label>
              <label className={s.inlineField}>
                <span className={s.inlineLabel}>Gün</span>
                <NumberInput
                  className={s.dayCountInput}
                  value={win.dayCount}
                  min={MIN_DAYS}
                  max={MAX_DAYS}
                  onCommit={(n) => changeWindow({ dayCount: n })}
                  aria-label="Gün sayısı"
                />
              </label>
              {/* Şeritteki tarih aralığı yazısı kaldırıldı (9 Eylül 2026):
                  bu grup başlangıç gününü ve kaç günlük olduğunu SEÇMEK için;
                  aralık ikisinden zaten çıkıyor ve tahtanın gün başlıklarında
                  tarihler yazılı. Kâğıda basarken aralık gerekiyor, o yüzden
                  tahtanın baskı başlığında duruyor. */}
            </div>
          )}
        </div>

        <div className={s.ribbonRow}>
          <div className={s.ribbonGroup}>
            {win.startDate && (
              <PillGroup options={VIEWS} value={view} onChange={setView} />
            )}
          </div>

          <div className={s.ribbonEnd}>
            <span className={s.totalStat}>
              <span className={s.totalStatLabel}>Çalışma</span>
              <span className={s.totalStatValue}>{fmtHours(totalMin)}</span>
              {outsideMin > 0 && (
                <span className={s.totalStatSub}>+{fmtHours(outsideMin)} dış</span>
              )}
            </span>

            {/* Eylem düğmeleri tek tip: aynı boyut, aynı görünüm. Yalnız "Ata"
                birincil eylem olduğu için dolgulu. */}
            <div className={s.actions} data-tour="plan-eylemler">
              <TemplatePanel
                templates={templates}
                mode={mode}
                activeStudent={activeStudent}
                routine={ogrenciRutini}
                onSave={handleSaveTemplate}
                onLoad={handleLoadTemplate}
                onLoadRoutine={handleLoadRoutine}
                onDelete={handleDeleteTemplate}
              />
              {mode === 'ogrenci' && (
                <Button className={s.action} variant="soft" size="sm" onClick={loadLastWeek} title="Geçen haftanın programını yükle">
                  <RotateCcw size={13} /> Geçen Hafta
                </Button>
              )}
              {/* Tek düğme, iki iş: tarayıcının baskı penceresinde hedef olarak
                  yazıcı ya da "PDF olarak kaydet" seçilir. Ayrı bir "PDF indir"
                  düğmesi aynı pencereyi açardı; gerçek bir indirme için PDF
                  üreten bir kitaplık ya da sunucu ucu gerekir. */}
              <Button
                className={s.action}
                variant="soft"
                size="sm"
                onClick={() => window.print()}
                title="Programı yazdır veya PDF olarak kaydet"
              >
                <Printer size={13} /> Yazdır / PDF
              </Button>
              <Button className={s.action} variant="danger" size="sm" onClick={clearAll} title="Tümünü temizle">
                <Trash2 size={13} /> Temizle
              </Button>
              {!(mode === 'ogrenci' && programId != null) && (
                <Button className={s.action} variant="primary" size="sm" onClick={() => setAssignOpen(true)}>
                  <Send size={13} /> Ata
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {windowError && <p className={s.windowError}>{windowError}</p>}

      {!blocks ? (
        <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}>
          <Spinner size={24} />
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDragCancel={() => { setActiveDrag(null); setOverDay(null); }}
        >
          <div className={s.layout}>
            {/* Baskıda kâğıda yalnız bu kutu çıkar; kenar çubuğu, üst çubuk,
                araç şeridi ve sağdaki blok paneli `data-print="hide"` ile
                gizleniyor (bkz. index.css → @media print). */}
            <Card className={s.gridCard} data-print="board" data-tour="plan-tahta">
              {/* Yalnız baskıda görünür: kâğıtta kimin programı ve hangi hafta
                  olduğu yazmazsa sayfa tek başına anlamsız kalıyor. */}
              <div className={s.printHeader} aria-hidden="true">
                <strong>{activeStudent ? activeStudent.name : 'Ders Programı'}</strong>
                <span>{windowRangeText(win.startDate, win.dayCount)}</span>
              </div>
              {/* Ders satırlı görünümde ilk sütun ders adlarını taşıdığı için
                  saat sütunundan çok daha geniş olmalı. */}
              <div
                className={s.grid}
                /* Gün sütunlu düzende SOL ETİKET SÜTUNU YOK (kullanıcı kararı,
                   1 Ekim 2026): yanda saat yazmıyor, yalnız üstte günler var ve
                   altlarında o günün görevleri yığılıyor. */
                style={{ '--cols': days.length, '--labelw': view === 'subjects' ? '156px' : '0px' }}
              >
                <span className={s.corner} />
                {days.map((d) => (
                  <span className={s.dayHead} key={d.index}>
                    {/* Tam ad: sütun başlığında yer var, kısaltma okunurluğu
                        düşürüyordu. Gün seçici hapları dar olduğu için orada
                        kısa ad kalıyor. */}
                    {d.full}
                    <span className={s.dayHeadDate}>{d.dayNum} {d.monthShort}</span>
                  </span>
                ))}

                {view === 'days'
                  ? (
                    <DayStackRow
                      days={days}
                      blocksByDay={blocksByDay}
                      onRemove={removeBlock}
                      onEditBlock={(b) => {
                        // Sürükleme biter bitmez gelen tıklama sayılmaz —
                        // ders satırlı görünümdeki hücre açmayla aynı eşik.
                        if (Date.now() - lastDragEnd.current < 300) return;
                        setCellEdit({
                          dayIndex: b.dayIndex,
                          rowKey: subjectRowKey(b),
                          blockId: b.id,
                        });
                      }}
                      overDay={overDay}
                    />
                  )
                  : subjectRows.map((row) => (
                    <SubjectRow
                      key={row.key}
                      row={row}
                      days={days}
                      blocks={blocks}
                      onRemove={removeBlock}
                      onEditNote={openNote}
                      editing={rowsEditing}
                      onRemoveRow={(key) => setRows((rowKeys ?? []).filter((k) => k !== key))}
                      canRemoveRow={!rowHasBlocks(row.key)}
                      overDay={overDay}
                      dragRowKey={activeDrag?.rowKey ?? null}
                      onOpenCell={(dayIndex, rowKey) => {
                        if (Date.now() - lastDragEnd.current < 300) return;
                        setCellEdit({ dayIndex, rowKey });
                      }}
                    />
                  ))}
              </div>

              {/* Satır ekle/çıkar kontrolleri normalde gizli; "Satırları düzenle"
                  açıldığında beliriyor ki tahta kalabalık görünmesin. */}
              {view === 'subjects' && (
                <div className={s.rowTools}>
                  <Button
                    variant={rowsEditing ? 'primary' : 'soft'}
                    size="sm"
                    onClick={() => setRowsEditing((v) => !v)}
                  >
                    <Pencil size={13} /> {rowsEditing ? 'Bitir' : 'Satırları düzenle'}
                  </Button>

                  {rowsEditing && (
                    <>
                      <Select
                        value=""
                        aria-label="Ders satırı ekle"
                        className={s.rowAddSelect}
                        disabled={addableRows.length === 0}
                        onChange={(e) => {
                          if (e.target.value) setRows([...(rowKeys ?? []), e.target.value]);
                        }}
                      >
                        <option value="">
                          {addableRows.length ? 'Satır ekle…' : 'Tüm satırlar açık'}
                        </option>
                        {addableRows.map((o) => (
                          <option value={o.key} key={o.key}>{o.label}</option>
                        ))}
                      </Select>
                      <Button variant="soft" size="sm" onClick={resetRows}>
                        Varsayılana dön
                      </Button>
                      <span className={s.rowToolsHint}>
                        Blok taşıyan satırlar gizlenemez.
                      </span>
                    </>
                  )}
                </div>
              )}
            </Card>

            <div data-print="hide" data-tour="plan-kutuphane" className={s.rail}>
            <Card className={s.blockCard}>
              {catalogError ? (
                <p className={s.librarySub}>Katalog yüklenemedi. Sayfayı yenileyin.</p>
              ) : !catalogReady ? (
                <div style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
                  <Spinner />
                </div>
              ) : (
                <>
                  <div className={s.railForm}>
                    <Field label="Blok Türü">
                      <PillGroup
                        className={s.catToggle}
                        options={BLOCK_KINDS}
                        value={draft.kind}
                        onChange={(val) =>
                          setDraft((d) => ({
                            ...d,
                            kind: val,
                            /* Denemeye geçince TYT sekmesi ve "Genel TYT"
                               seçili başlar; çalışmaya dönünce denemeye ait
                               üç alan da düşer. */
                            examTab: val === 'exam' ? (d.examTab || 'tyt') : d.examTab,
                            examScope: val === 'exam' ? (d.examScope || 'tyt') : '',
                            examType: val === 'exam' ? d.examType : '',
                            // Dış/deneme bloğunda kitap kaynağı yok.
                            category: val === 'study' ? d.category : 'tyt',
                            book: val === 'study' ? d.book : '',
                          }))
                        }
                      />
                    </Field>

                    {isExternal && (
                      <Field label="Ad">
                        <Input
                          value={draft.externalTitle}
                          placeholder="Okul, antrenman, doktor…"
                          onChange={(e) => setDraft((d) => ({ ...d, externalTitle: e.target.value }))}
                        />
                      </Field>
                    )}

                    {/* Deneme seçimi TEK yerde: sekme + liste.
                        Önce üç ayrı alan vardı (kapsam · ders · branş türü) ve
                        birbirini tutmayan seçimler üretiyordu — "Logaritma ve
                        Diziler" seçiliyken altta ders "Türkçe" kalabiliyordu.
                        Artık sekme neyin seçileceğini belirliyor; biri
                        seçilince diğer ikisi temizleniyor. */}
                    {draft.kind === 'exam' && (
                      <>
                        <Field label="Deneme">
                          <PillGroup
                            value={draft.examTab}
                            onChange={setExamTab}
                            options={examTabs}
                            ariaLabel="Deneme kapsamı"
                          />
                        </Field>
                        <Field label={draft.examTab === 'ozel' ? 'Deneme türü' : 'Kapsam'}>
                          <Select
                            value={examChoiceValue}
                            onChange={(e) => setExamChoice(e.target.value)}
                          >
                            {examChoices.length === 0 && (
                              <option value="">Bu sekmede seçenek yok</option>
                            )}
                            {examChoices.map((x) => (
                              <option value={x.value} key={x.value}>{x.label}</option>
                            ))}
                          </Select>
                        </Field>
                      </>
                    )}

                    {showSubjectFields && (
                    <>
                    <Field label="Tür">
                      <PillGroup
                        className={s.catToggle}
                        options={typeOptions}
                        value={draft.category}
                        onChange={(val) => {
                          if (val === 'kitap') {
                            const firstSub = bookSubjects[0];
                            const firstBook = library.find(
                              (b) => b.kind === 'ders' && String(b.subject) === String(firstSub?.id)
                            );
                            setDraft((d) => ({
                              ...d, category: val,
                              subject: String(firstSub?.id ?? ''), book: String(firstBook?.id ?? ''),
                            }));
                          } else {
                            /* Süzme ÖNEMLİ: ham listeden seçilirse çalışma
                               bloğunda gösterilmeyen bir sınav bölümü
                               ("TYT Fen Bilimleri") seçili kalabiliyordu. */
                            const gorunur = subjects.filter(
                              (x) => (okulKapsami(val) ? x.category === 'okul'
                                : x.category === val)
                                && (draft.kind === 'exam' || !aggregateSectionIds.has(x.id))
                            );
                            setDraft((d) => ({
                              ...d, category: val,
                              subject: String(gorunur[0]?.id ?? ''), book: '',
                            }));
                          }
                        }}
                      />
                    </Field>

                    <Field label="Ders">
                      <Select
                        value={draft.subject}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isBookMode) {
                            const fb = library.find(
                              (b) => b.kind === 'ders' && String(b.subject) === String(val)
                            );
                            setDraft((d) => ({ ...d, subject: val, book: String(fb?.id ?? '') }));
                          } else {
                            setDraft((d) => ({ ...d, subject: val }));
                          }
                        }}
                      >
                        {(isBookMode ? bookSubjects : filteredSubjects).map((x) => (
                          <option value={x.id} key={x.id}>{x.name}</option>
                        ))}
                      </Select>
                    </Field>

                    {isBookMode ? (
                      <>
                      <Field label="Kitap">
                        <Select
                          value={draft.book}
                          onChange={(e) => setDraft((d) => ({ ...d, book: e.target.value }))}
                        >
                          {booksForSubject.length === 0 && <option value="">Bu derste kitap yok</option>}
                          {booksForSubject.map((b) => (
                            <option value={b.id} key={b.id}>{b.label}</option>
                          ))}
                        </Select>
                      </Field>
                      {konuAlani}
                      </>
                    ) : showMethodFields ? (
                      <>
                        <Field label="Çalışma Türü">
                          <Select
                            value={draft.type}
                            onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value }))}
                          >
                            {taskTypes.map((x) => (
                              <option value={x.id} key={x.id}>{x.name}</option>
                            ))}
                          </Select>
                        </Field>

                        {konuAlani}
                      </>
                    ) : null}
                    </>
                    )}

                    <Field label="Süre (dakika)">
                      <NumberInput
                        value={draft.durationMin}
                        min={MIN_DURATION}
                        max={MAX_DURATION}
                        onCommit={(n) => setDraft((d) => ({ ...d, durationMin: n }))}
                        aria-label="Süre (dakika)"
                      />
                    </Field>

                    {/* Yönerge: bloğun ne olduğu değil, öğrencinin ne yapacağı.
                        Öğrenci bunu salt-okur — kendi cevabı üç düğmeyle. */}
                    <Field label="Açıklama (opsiyonel)">
                      <Textarea
                        value={draft.note}
                        rows={2}
                        maxLength={NOTE_MAX}
                        placeholder="Ör. 45-70. sayfa · 40 soru · önce konu tekrarı"
                        onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                      />
                      <span className={s.noteHint}>
                        Öğrenci bu notu görür, değiştiremez.
                      </span>
                    </Field>
                  </div>

                  <p className={s.previewLabel}>Sürüklenebilir blok</p>
                  {draftFields ? (
                    <>
                      <DraftBlock fields={draftFields} durationMin={draft.durationMin} />
                      <p className={s.previewHint}>
                        Bu bloğu bir güne sürükle ya da aşağıdan gün seç
                      </p>
                    </>
                  ) : (
                    <p className={s.previewHint}>
                      {isExternal
                        ? 'Dış meşguliyet bloğu için bir ad girin.'
                        : 'Önce bu öğrencinin kütüphanesinden bir kitap seçin.'}
                    </p>
                  )}

                  <div
                    className={s.dayPills}
                    style={{ '--cols': days.length, marginTop: 'var(--space-3)' }}
                  >
                    {days.map((d) => (
                      <button
                        key={d.index}
                        type="button"
                        className={`${s.dayPill} ${draft.days.includes(d.index) ? s.dayPillActive : ''}`}
                        title={`${d.dayNum} ${d.monthShort}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            days: prev.days.includes(d.index)
                              ? prev.days.filter((x) => x !== d.index)
                              : [...prev.days, d.index],
                          }))
                        }
                        aria-pressed={draft.days.includes(d.index)}
                      >
                        {d.short}
                      </button>
                    ))}
                  </div>

                  <Button
                    block
                    size="sm"
                    style={{ marginTop: 'var(--space-3)' }}
                    disabled={draft.days.length === 0 || !draftFields}
                    onClick={addToSelectedDays}
                  >
                    Seçili {draft.days.length || ''} güne ekle
                  </Button>
                </>
              )}

              {/* Düzenleme modu: blok zaten bir günde olduğu için gün seçici
                  ve "ekle" düğmesi gizli, yerlerine kaydet/vazgeç geliyor. */}

            </Card>
            </div>
          </div>

          <DragOverlay dropAnimation={null}>
            {activeDrag && (
              <div className={s.overlayBlock} style={{ background: activeDrag.subjectColor }}>
                {activeDrag.subjectLabel}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      </div>

      {/* Ekranın dışında: öğrenci modunda tahta bir ekranı tam kapladığı için
          özet çubuğu kaydırılarak görülür. Sürükleme bağlamına ihtiyacı yok. */}
      <SummaryBar
        current={blocks}
        history={history}
        subjectMap={subjectMap}
        inStudent={mode === 'ogrenci'}
      />

      {cellEdit && (() => {
        /* Gün sütunlu görünümde tek bloğa tıklanıyor; ders satırlıda hücrenin
           tamamı açılıyor. İkisi de AYNI pop-up: tek fark hangi blokların
           listeleneceği. */
        const items = (blocks || [])
          .filter((b) => (cellEdit.blockId
            ? b.id === cellEdit.blockId
            : b.dayIndex === cellEdit.dayIndex && subjectRowKey(b) === cellEdit.rowKey))
          .sort(byOrder);
        if (!items.length) return null;
        const day = days.find((d) => d.index === cellEdit.dayIndex);
        return (
          <CellEditor
            key={cellEdit.blockId || `${cellEdit.dayIndex}:${cellEdit.rowKey}`}
            items={items}
            dayText={day ? `${day.dayNum} ${day.monthShort} ${day.short}` : ''}
            taskTypes={taskTypes}
            library={library}
            studentId={scope}
            onSave={saveCell}
            onRemove={removeBlock}
            onClose={() => setCellEdit(null)}
          />
        );
      })()}

      {confirmAsk && (
        <Modal open onClose={() => setConfirmAsk(null)} width={460} labelledBy="confirm-title">
          <h2 id="confirm-title" className={s.modalTitle}>{confirmAsk.title}</h2>
          <div className={s.assignForm}>
            <p>{confirmAsk.body}</p>
            {confirmAsk.danger && <p className={s.assignError}>Bu işlem geri alınamaz.</p>}
            <div className={s.assignActions}>
              <Button variant="ghost" onClick={() => setConfirmAsk(null)}>Vazgeç</Button>
              <Button
                variant={confirmAsk.danger ? 'danger' : 'primary'}
                onClick={() => { const run = confirmAsk.onConfirm; setConfirmAsk(null); run(); }}
              >
                {confirmAsk.confirmLabel}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {deleteAsk && programId != null && (() => {
        const r = ranges.find((x) => x.id === programId);
        const label = r ? windowRangeText(r.start, r.dayCount) : 'Bu';
        const count = (blocks || []).length;
        return (
          <Modal open onClose={() => !deleting && setDeleteAsk(false)} width={460} labelledBy="delete-title">
            <h2 id="delete-title" className={s.modalTitle}>Programı sil</h2>
            <div className={s.assignForm}>
              <p>
                <strong>{activeStudent?.name}</strong> için <strong>{label}</strong> haftasının
                programı{count ? <> ve içindeki <strong>{count} görev</strong></> : ''} kalıcı
                olarak silinecek. Öğrenci bu programı artık göremeyecek.
              </p>
              <p className={s.assignError}>Bu işlem geri alınamaz. Emin misiniz?</p>
              <div className={s.assignActions}>
                <Button variant="ghost" onClick={() => setDeleteAsk(false)} disabled={deleting}>
                  Vazgeç
                </Button>
                <Button variant="danger" onClick={removeOpenProgram} disabled={deleting}>
                  {deleting ? 'Siliniyor…' : 'Evet, sil'}
                </Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {assignOpen && mode === 'ogrenci' && activeStudent && (
        <AssignConfirm
          student={activeStudent}
          win={win}
          blocks={blocks || []}
          onAssigned={() => {
            // Yeni program listeye ve dolu günlere hemen yansısın. Taslak
            // tahtada kalır, pencere bir sonraki boş güne kayar: aynı plan
            // başka bir haftaya da atanabilsin.
            getStudentPrograms(scope).then(setHistory).catch(() => {});
            listProgramRanges(scope).then((r) => {
              setRanges(r);
              // Pencere artık kaydırılmıyor: örtüşme serbest (kontrat v5.0).
              setRanges(r);
            }).catch(() => {});
          }}
          onClose={() => setAssignOpen(false)}
        />
      )}
      {assignOpen && mode !== 'ogrenci' && (
        <AssignModal
          students={students}
          blocks={blocks || []}
          boardStart={win.startDate}
          boardDayCount={win.dayCount}
          onClose={() => setAssignOpen(false)}
        />
      )}

      {noteEdit && (
        <Modal open onClose={() => setNoteEdit(null)} width={420} labelledBy="note-title">
          <h2 id="note-title" className={s.modalTitle}>Blok açıklaması</h2>
          <Field label="Öğrenciye yönerge">
            <Textarea
              autoFocus
              rows={4}
              maxLength={NOTE_MAX}
              value={noteEdit.text}
              placeholder="Ör. 45-70. sayfa · 40 soru · önce konu tekrarı"
              onChange={(e) => setNoteEdit((n) => ({ ...n, text: e.target.value }))}
            />
            <span className={s.noteHint}>
              Öğrenci bu notu görür, değiştiremez. Boş bırakırsanız açıklama silinir.
            </span>
          </Field>
          <div className={s.assignActions}>
            <Button variant="soft" onClick={() => setNoteEdit(null)}>Vazgeç</Button>
            <Button onClick={saveNote}>Kaydet</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* Türkçe tamlayan eki: "Burak" → "Burak'ın", "Merve" → "Merve'nin".
   Kesme işareti özel ada bitişik yazıldığı için ünsüz yumuşaması yok
   ("Burak'ın", "Burağın" değil) — ek yalnız son ünlüye bakıyor. */
const UNLULER = 'aeıioöuüAEIİOÖUÜ';
function tamlayanEki(ad) {
  const harfler = [...ad].filter((h) => UNLULER.includes(h));
  if (!harfler.length) return `${ad}'in`;
  const son = harfler[harfler.length - 1].toLocaleLowerCase('tr-TR');
  const ek = 'aı'.includes(son) ? 'ın'
    : 'ei'.includes(son) ? 'in'
      : 'ou'.includes(son) ? 'un'
        : 'ün';
  // Ünlüyle bitiyorsa araya kaynaştırma 'n'si girer: "Merve'nin".
  const kaynastirma = UNLULER.includes(ad[ad.length - 1]) ? 'n' : '';
  return `${ad}'${kaynastirma}${ek}`;
}

/** Şablon paneli — tek düğme, kipe göre iki farklı üst eylem.
 *
 *  Eskiden iki ayrı düğme vardı ("Şablon" kaydeder, "Şablonlar" listeler) ve
 *  listedeki her satırda dört işlem duruyordu (rutin / yükle / ata / sil).
 *  Rehberin isteği (31 Eki 2026): tek düğme, satırda yalnız yükle.
 *
 *  - **Genel programda** üstte "Şablonu kaydet": öğrenci seçili değil, rutin
 *    diye bir şey yok ("kimin rutini?"), atama da yok.
 *  - **Öğrenciye özelde** üstte "X'in rutinini aktar". Rutin öğrencinin KENDİ
 *    uygulamasında kurduğu plandır; rehber rutin kurmaz, yalnız aktarır.
 *    Bu yüzden şablon kaydetme burada yok.
 */
function TemplatePanel({
  templates, mode, activeStudent, routine, onSave, onLoad, onLoadRoutine, onDelete,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const ogrenciKipi = mode === 'ogrenci';
  const ilkAd = activeStudent?.name?.split(' ')[0] || '';
  const rutinEtiketi = ilkAd ? `${tamlayanEki(ilkAd)} rutinini aktar` : 'Rutini aktar';

  function calistir(fn) {
    setOpen(false);
    fn();
  }

  return (
    <div className={s.tplMenu} ref={ref}>
      <Button className={s.action} variant="soft" size="sm" onClick={() => setOpen((o) => !o)}>
        <Bookmark size={13} /> Şablon <ChevronDown size={12} />
      </Button>
      {open && (
        <div className={s.tplList} role="menu">
          {ogrenciKipi ? (
            <>
              <Button
                variant="primary"
                size="sm"
                block
                disabled={!routine}
                onClick={() => calistir(onLoadRoutine)}
              >
                <Repeat size={14} /> {rutinEtiketi}
              </Button>
              {!routine && (
                <p className={s.tplNote}>
                  {ilkAd || 'Öğrenci'} uygulamasında henüz rutin oluşturmamış.
                </p>
              )}
            </>
          ) : (
            <Button variant="primary" size="sm" block onClick={() => calistir(onSave)}>
              <Bookmark size={14} /> Şablonu kaydet
            </Button>
          )}

          <div className={s.tplSep} />

          {templates.length === 0 ? (
            <p className={s.tplEmpty}>Kayıtlı şablon yok.</p>
          ) : templates.map((tpl) => (
            <div className={s.tplItem} key={tpl.id}>
              <span className={s.tplName} title={tpl.name}>{tpl.name}</span>
              <span className={s.tplActions}>
                <button
                  type="button"
                  className={s.tplBtn}
                  onClick={() => calistir(() => onLoad(tpl))}
                >
                  Yükle
                </button>
                <button
                  type="button"
                  className={s.tplDel}
                  onClick={() => onDelete(tpl.id)}
                  aria-label="Sil"
                >
                  <X size={12} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Atama modalı — öğrenci + pencere (başlangıç + gün sayısı) seçilir. */
/**
 * Öğrenci modunda atama: öğrenci, tarih ve plan ana ekranda zaten belli.
 * Pencere yalnız özet gösterip onay ister; burada hiçbir şey değiştirilmez
 * (kullanıcı kararı, 19 Eyl 2026). Her zaman yeni program açar.
 */
function AssignConfirm({ student, win, blocks, onAssigned, onClose }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  /* Çakışma uyarısı kalktı: pencereler üst üste binebiliyor (kontrat v5.0),
     dolu bir aralığa atamak artık normal bir iş. */
  const noBoard = blocks.length === 0;
  const range = win.startDate ? windowRangeText(win.startDate, win.dayCount) : '—';

  async function confirm() {
    setBusy(true); setError('');
    const target = { startDate: win.startDate, dayCount: win.dayCount };
    try {
      const prog = await assignBoard(student.id, blocks, win.startDate, target);
      onAssigned?.(prog);
      setResult(prog);
    } catch (err) {
      setError(apiMessage(err, 'Atama başarısız oldu.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} width={480} labelledBy="assign-title">
      <h2 id="assign-title" className={s.modalTitle}>
        Programı ata
      </h2>
      {result ? (
        <div className={s.assignForm}>
          <p><strong>{result.student_name}</strong> için program atandı.</p>
          <p className={s.assignWeek}>
            {result.start_date} – {result.end_date} ({result.day_count} gün) · {result.tasks?.length || 0} görev
          </p>
          <Button block onClick={onClose}>Kapat</Button>
        </div>
      ) : (
        <div className={s.assignForm}>
          <p>Aşağıdaki program atanacak. Emin misiniz?</p>
          <dl className={s.assignSummary}>
            <dt>Öğrenci</dt><dd>{student.name}{student.grade ? ` · ${student.grade}` : ''}</dd>
            <dt>Tarih</dt><dd>{range} · {win.dayCount} gün</dd>
            <dt>Görev</dt><dd>{blocks.length} blok</dd>
          </dl>
          {noBoard && <p className={s.assignError}>Tahta boş — önce blok ekleyin.</p>}
          {error && <p className={s.assignError}>{error}</p>}
          <div className={s.assignActions}>
            <Button variant="ghost" onClick={onClose}>Vazgeç</Button>
            <Button onClick={confirm} disabled={busy || noBoard || !win.startDate}>
              {busy ? 'Atanıyor…' : 'Ata'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * Genel Program'dan atama: öğrenci ve tarih burada seçilir. **Her zaman yeni
 * program açar**; öğrencinin mevcut programlarına dokunmaz, hepsi dolu gün sayılır.
 */
function AssignModal({
  students, onAssigned, blocks, boardStart, boardDayCount, onClose,
}) {
  const [studentId, setStudentId] = useState('');
  const [date, setDate] = useState('');
  const [dayCount, setDayCount] = useState(boardDayCount || DEFAULT_DAY_COUNT);
  const [ranges, setRanges] = useState([]);
  const [loadingRanges, setLoadingRanges] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  // Seçilen öğrencinin dolu aralıkları (hafif liste) + varsayılan tarih.
  // Yüklenene kadar hiçbir gün seçilemez: eskiden bu arada bütün günler boş
  // görünüyordu ve dolu bir gün seçilebiliyordu.
  useEffect(() => {
    if (!studentId) { setRanges([]); setDate(''); return undefined; }
    let alive = true;
    setLoadingRanges(true);
    setDate('');
    setError('');
    listProgramRanges(studentId)
      .then((r) => {
        if (!alive) return;
        const rr = r.map((x) => ({ start: x.start, end: x.end }));
        setRanges(rr);
        // Tahtada seçili gün varsa o, yoksa bugün. Dolu olması engel değil.
        const preferred = boardStart && boardStart >= today() ? boardStart : null;
        setDate(preferred ?? today());
      })
      .catch(() => { if (alive) setError('Öğrencinin programları yüklenemedi.'); })
      .finally(() => { if (alive) setLoadingRanges(false); });
    return () => { alive = false; };
  }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aralıklar yalnız bilgi amaçlı duruyor; hiçbir tarihi kapatmıyorlar.
  const dateBlocked = false;

  async function confirm() {
    if (!studentId || !date || dateBlocked) return;
    setBusy(true); setError('');
    const win = { startDate: date, dayCount };
    try {
      const prog = await assignBoard(studentId, blocks, boardStart, win);
      onAssigned?.(prog);
      setResult(prog);
    } catch (err) {
      setError(apiMessage(err, 'Atama başarısız oldu.'));
    } finally {
      setBusy(false);
    }
  }

  const title = 'Programı ata';
  const noBoard = blocks.length === 0;

  return (
    <Modal open onClose={onClose} width={560} labelledBy="assign-title" className={s.assignModal}>
      <h2 id="assign-title" className={s.modalTitle}>{title}</h2>
      {result ? (
        <div className={s.assignForm}>
          <p><strong>{result.student_name}</strong> için program atandı.</p>
          <p className={s.assignWeek}>
            {result.start_date} – {result.end_date} ({result.day_count} gün) · {result.tasks?.length || 0} görev
          </p>
          <Button block onClick={onClose}>Kapat</Button>
        </div>
      ) : (
        <div className={s.assignForm}>
          <Field label="Öğrenci">
            <StudentPicker
              students={students}
              value={studentId}
              onChange={setStudentId}
              placeholder="Öğrenci adı yazın…"
              ariaLabel="Öğrenci"
            />
          </Field>
          <div className={s.assignWindow}>
            <Field label="Başlangıç (görüşme günü)">
              <DateField
                value={date}
                onChange={setDate}
                /* `isDisabled` YOK: aralıklar yalnız bilgi amaçlı, hiçbir
                   tarihi kapatmıyorlar (bkz. `dateBlocked = false`). Burada
                   1 Ekim'den beri tanımsız bir `isBlocked` okunuyordu —
                   tarih kapatma kaldırılırken bu çağrı unutulmuş; öğrenci
                   seçiliyken pencere ReferenceError ile çöküyordu. */
                disabledHint={loadingRanges
                  ? 'Öğrencinin programları yükleniyor…'
                  : ranges.length
                    ? 'Üstü çizili günler öğrencinin mevcut bir programıyla çakışıyor.'
                    : undefined}
                ariaLabel="Program başlangıç tarihi"
              />
            </Field>
            <Field label="Gün sayısı">
              <NumberInput
                value={dayCount}
                min={MIN_DAYS}
                max={MAX_DAYS}
                onCommit={setDayCount}
                aria-label="Gün sayısı"
              />
            </Field>
          </div>
          {loadingRanges && <p className={s.assignHint}>Öğrencinin programları yükleniyor…</p>}
          {date && !loadingRanges && (
            <p className={dateBlocked ? s.assignError : s.assignHint}>
              {dateBlocked
                ? 'Bu tarih aralığı öğrencinin mevcut bir programıyla çakışıyor.'
                : `Bitiş: ${addDays(date, dayCount - 1)}`}
            </p>
          )}
          {noBoard && <p className={s.assignHint}>Board boş — önce blok ekleyin.</p>}
          {error && <p className={s.assignError}>{error}</p>}
          <div className={s.assignActions}>
            <Button variant="ghost" onClick={onClose}>Vazgeç</Button>
            <Button
              onClick={confirm}
              disabled={busy || !studentId || !date || loadingRanges || dateBlocked || noBoard}
            >
              {busy ? 'Atanıyor…' : 'Ata'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Bloklardan ağırlık özeti üretir (toplam dk, TYT/AYT %, ders donut'u).
 *  Dış meşguliyet blokları çalışma saati olmadığı için tamamen dışarıda bırakılır;
 *  genel denemeler kapsamlarına (TYT/AYT) sayılır. Süreler dakika cinsindendir;
 *  yalnız gösterimde saate çevrilir. */
function computeWeights(allBlocks, subjectMap) {
  const blocks = (allBlocks || []).filter((b) => b.kind !== 'external');
  const total = studyMinutes(blocks);
  const cat = { tyt: 0, ayt: 0 };
  const bySub = {};
  blocks.forEach((b) => {
    const c = b.examScope || subjectMap[String(b.subject)]?.category;
    if (c === 'tyt' || c === 'ayt') cat[c] += b.durationMin;
    const label = blockLabel(b);
    if (!bySub[label]) bySub[label] = { minutes: 0, color: b.subjectColor };
    bySub[label].minutes += b.durationMin;
  });
  const examTotal = cat.tyt + cat.ayt;
  const tytPct = examTotal ? Math.round((cat.tyt / examTotal) * 100) : 0;
  const aytPct = examTotal ? 100 - tytPct : 0;

  let subs = Object.entries(bySub)
    .map(([label, v]) => ({ label, minutes: v.minutes, color: v.color }))
    .sort((a, b) => b.minutes - a.minutes);
  const MAX = 5;
  if (subs.length > MAX) {
    const rest = subs.slice(MAX).reduce((sum, x) => sum + x.minutes, 0);
    subs = [...subs.slice(0, MAX), { label: 'Diğer', minutes: rest, color: 'var(--subj-genel)' }];
  }
  let acc = 0;
  const stops = subs.map((x) => {
    const start = total ? (acc / total) * 100 : 0;
    acc += x.minutes;
    const end = total ? (acc / total) * 100 : 0;
    return `${x.color} ${start}% ${end}%`;
  });
  return { total, tytPct, aytPct, subs, pieStyle: { background: `conic-gradient(${stops.join(', ')})` } };
}

/** Alttaki yatay özet çubuğunun tek sütunu (geçen hafta / şu anki / toplam). */
function SummaryColumn({ title, blocks, subjectMap, accent }) {
  const w = computeWeights(blocks, subjectMap);
  const pctOf = (min) => (w.total ? Math.round((min / w.total) * 100) : 0);
  return (
    <div className={`${s.sumCol} ${accent ? s.sumColActive : ''}`}>
      <span className={s.sumTitle}>{title}</span>
      {w.total === 0 ? (
        <span className={s.sumEmpty}>Kayıt yok</span>
      ) : (
        <div className={s.sumBody}>
          <div className={s.sumPie} style={w.pieStyle}><div className={s.sumPieHole} /></div>
          <div className={s.sumInfo}>
            <span className={s.sumTotal}>{fmtHours(w.total)}</span>
            <div className={s.split}>
              {w.tytPct > 0 && <div className={s.splitSeg} style={{ width: `${w.tytPct}%`, background: 'var(--accent)' }} />}
              {w.aytPct > 0 && <div className={s.splitSeg} style={{ width: `${w.aytPct}%`, background: 'var(--violet)' }} />}
            </div>
            <span className={s.sumSplitTxt}>TYT %{w.tytPct} · AYT %{w.aytPct}</span>
            <ul className={s.sumLegend}>
              {w.subs.slice(0, 4).map((x) => (
                <li className={s.sumLegItem} key={x.label}>
                  <span className={s.wDot} style={{ background: x.color }} />
                  <span className={s.sumLegName} title={x.label}>{x.label}</span>
                  <span className={s.sumLegPct}>%{pctOf(x.minutes)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

/** Program ağırlığı — alt yatay çubuk: geçen hafta · şu anki plan · toplam. */
function SummaryBar({ current, history, subjectMap, inStudent }) {
  const curIdx = Math.max(0, history.findIndex((p) => p.isCurrent));
  const lastWeek = history[curIdx + 1] || null;
  const totalBlocks = history.flatMap((p) => p.blocks || []);

  // Genel modda özet yok (kullanıcı kararı, 2 Eyl 2026): tek sütunlu "Bu Genel
  // Plan" kutusu geçen hafta/toplam kıyası olmadığı için bilgi taşımıyordu ve
  // ekranın tam sığmasını engelliyordu. Öğrenci modunda üç sütun anlamlı.
  if (!inStudent) return null;
  return (
    <div className={s.sumBar}>
      <SummaryColumn title="Geçen Hafta" blocks={lastWeek?.blocks || []} subjectMap={subjectMap} />
      <SummaryColumn title="Şu Anki Plan" blocks={current || []} subjectMap={subjectMap} accent />
      <SummaryColumn title="Toplam (tüm haftalar)" blocks={totalBlocks} subjectMap={subjectMap} />
    </div>
  );
}

/** Draft alanlarından bir bloğun denormalize gösterim alanlarını üretir.
 *  Blok türüne göre şekil değişir: dış blokta yalnız ad, genel denemede kapsam. */
function draftBlockFields(draft, subjectMap, taskTypeMap, examTypes = []) {
  if (draft.kind === 'external') {
    const title = draft.externalTitle.trim();
    if (!title) return null;                       // dış blokta ad zorunlu
    const b = { kind: 'external', examScope: '', subject: '', subjectLabel: null,
      type: '', typeName: null, topic: title, note: draft.note.trim(),
      book: null, bookLabel: null };
    return { ...b, subjectColor: blockColor(b) };
  }
  const isExam = draft.kind === 'exam';
  const isGeneralExam = isExam && draft.examScope;
  const sub = isGeneralExam ? null : subjectMap[draft.subject];
  const tt = taskTypeMap[draft.type];
  /* Deneme bloğu çalışma türü ve konu taşımaz — ders bazlı olanı da. Deneme
     kendi başına bir çalışma türüdür; konusu da sınavın kapsadığı her şeydir,
     tek bir konu seçmek yanlış bilgi üretir. */
  const b = {
    kind: draft.kind,
    examScope: isGeneralExam ? draft.examScope : '',
    /* Branş denemesi yalnız DERS BAZLI denemede anlamlı: genel TYT bloğu
       zaten bütün sınavı kapsıyor, içine "paragraf denemesi" koymak çelişki
       olurdu. Sunucu da deneme dışı blokta reddediyor. */
    examType: isExam && !isGeneralExam ? draft.examType : '',
    // Etiket sunucuyu beklemeden doğru yazılsın (iyimser güncelleme).
    examTypeName: isExam && !isGeneralExam
      ? (examTypes.find((x) => String(x.id) === String(draft.examType))?.name ?? null)
      : null,
    subject: isGeneralExam ? '' : draft.subject,
    subjectLabel: sub?.label,
    type: isExam ? '' : draft.type,
    typeName: isExam ? null : tt?.name,
    topic: isExam ? '' : draft.topic,
    // Yönerge her blok türünde anlamlı: denemede "TYT 1. deneme", çalışmada
    // "45-70. sayfa", dış blokta "servis 07:40'ta".
    note: draft.note.trim(),
    book: null,
    bookLabel: null,
  };
  return { ...b, subjectColor: blockColor(b) };
}

/** Sürükleme payload'ından bloğun denormalize alanlarını çıkarır. */
function blockFromPayload(payload) {
  return {
    kind: payload.kind || 'study',
    examScope: payload.examScope || '',
    examType: payload.examType || '',
    examTypeName: payload.examTypeName || null,
    subject: payload.subject,
    subjectLabel: payload.subjectLabel,
    subjectColor: payload.subjectColor,
    type: payload.type,
    typeName: payload.typeName,
    topic: payload.topic,
    note: payload.note ?? '',
    book: payload.book ?? null,
    bookLabel: payload.bookLabel ?? null,
  };
}

/* ---------------- Gün sütunlu görünüm (1 Ekim 2026) ----------------
   Saatli ızgaranın yerini aldı. Görevin saati olmadığı için (kontrat v5.0)
   ızgara rehbere gerçekte olmayan bir kesinlik dayatıyordu: bir güne kaç
   saatlik iş verildiği rehberin kararı, nerede durduğu değil.

   Düzen: üstte günler, YANDA HİÇBİR ŞEY, altında o günün görevleri alt alta.
   Sütunun tamamı tek bırakma hedefi — blok bırakıldığı günün yığınının sonuna
   ekleniyor. */

/** Gün sütunlarının tek satırı: her sütun o günün görev yığını. */
function DayStackRow({ days, blocksByDay, onRemove, onEditBlock, overDay }) {
  return (
    <>
      <span className={s.corner} />
      {days.map((day) => (
        <DayStack
          key={day.index}
          day={day.index}
          items={blocksByDay.get(day.index) ?? []}
          onRemove={onRemove}
          onEditBlock={onEditBlock}
          isOverDay={overDay === day.index}
        />
      ))}
    </>
  );
}

function DayStack({ day, items, onRemove, onEditBlock, isOverDay }) {
  const { setNodeRef, isOver } = useDroppable({ id: String(day) });
  return (
    <div
      ref={setNodeRef}
      className={cx(s.dayStack, (isOver || isOverDay) && s.dayStackOver)}
    >
      {items.map((b) => (
        <StackedBlock
          key={b.id}
          block={b}
          onRemove={onRemove}
          onEdit={onEditBlock}
        />
      ))}
      {items.length === 0 && <span className={s.dayStackEmpty}>—</span>}
    </div>
  );
}

/* ---------------- Ders satırlı görünüm (A2) ----------------
   Aynı görevler; satırlar saat yerine DERS. Dış meşguliyetler ve genel denemeler
   bir dersle eşleşmediğinden kendi satırlarını alır. */

/** Bloğun hangi ders satırına düştüğü. */
function subjectRowKey(b) {
  if (b.kind === 'external') return 'ext';
  if (b.examScope) return `exam-${b.examScope}`;
  // Özel denemenin dersi yok; kendi satırını türünden alır, yoksa hepsi
  // "Dersi yok" satırında toplanırdı.
  if (b.examType) return `examtype-${b.examType}`;
  return `sub-${b.subject || ''}`;
}

/** Satır başlığı — blok adı değil, satırın kendi adı (aynı satırda çok blok olur). */
function subjectRowLabel(b) {
  if (b.kind === 'external') return 'Dış meşguliyet';
  if (b.examScope || b.examType) return blockLabel(b);
  return b.subjectLabel || 'Dersi yok';
}

/** Sıralama: dersler önce, sonra genel denemeler, en sonda dış meşguliyet. */
function subjectRowOrder(b) {
  if (b.kind === 'external') return 2;
  if (b.examScope) return 1;
  return 0;
}

/** Bir satıra bırakılan bloğun alması gereken alanlar (satır = ders/tür). */
function subjectRowFields(key, subjects) {
  if (key === 'ext') {
    return { kind: 'external', examScope: '', subject: '', subjectLabel: null,
      type: '', typeName: null, book: null, bookLabel: null,
      subjectColor: blockColor({ kind: 'external' }) };
  }
  if (key.startsWith('exam-')) {
    const examScope = key.slice(5);
    return { kind: 'exam', examScope, subject: '', subjectLabel: null,
      type: '', typeName: null, book: null, bookLabel: null,
      subjectColor: blockColor({ examScope }) };
  }
  const id = key.slice(4);
  const sub = subjects.find((x) => String(x.id) === id);
  return { kind: 'study', examScope: '', subject: id,
    subjectLabel: sub?.label, subjectColor: sub?.color };
}

/** Dış bloğun adı boş kalamaz (backend başlık ister) — düşülecek son çare. */
function ensureBlockValid(b) {
  if (b.kind === 'external' && !(b.topic || '').trim()) {
    return { ...b, topic: b.subjectLabel || 'Dış meşguliyet' };
  }
  return b;
}

function SubjectRow({ row, days, blocks, editing, onRemoveRow, canRemoveRow,
                     overDay, dragRowKey, onOpenCell }) {
  return (
    <>
      <span className={s.rowLabel} title={row.label}>
        <span className={s.rowDot} style={{ background: row.color }} />
        <span className={s.rowName}>{row.label}</span>
        {editing && (
          <button
            type="button"
            className={s.rowRemove}
            disabled={!canRemoveRow}
            title={canRemoveRow
              ? `${row.label} satırını gizle`
              : 'Bu satırda blok var; önce blokları kaldırın'}
            aria-label={`${row.label} satırını gizle`}
            onClick={() => onRemoveRow(row.key)}
          >
            <X size={11} />
          </button>
        )}
      </span>
      {days.map((day) => (
        <SubjectCell
          key={`${day.index}:${row.key}`}
          dayIndex={day.index}
          rowKey={row.key}
          columnOver={overDay === day.index}
          isTarget={overDay === day.index && dragRowKey === row.key}
          items={blocks
            .filter((b) => b.dayIndex === day.index && subjectRowKey(b) === row.key)
            .sort(byOrder)}
          onOpen={onOpenCell}
        />
      ))}
    </>
  );
}

function SubjectCell({ dayIndex, rowKey, items, columnOver, isTarget, onOpen }) {
  // Bırakma yeri gün sütunu; hücre yalnız o sütunun bir parçası (bkz. handleDragEnd).
  const { setNodeRef } = useDroppable({ id: `${dayIndex}:row:${rowKey}` });
  return (
    <div
      ref={setNodeRef}
      className={cx(s.subjCell, columnOver && s.colOver, isTarget && s.cellTarget,
        items.length > 0 && s.subjCellFilled)}
      onClick={items.length ? () => onOpen(dayIndex, rowKey) : undefined}
    >
      {items.length > 0 && <SubjectChip block={items[0]} extra={items.length - 1} />}
    </div>
  );
}

/** Ders satırlı görünümde bloğun içinde yazan tek şey: KONU.
 *  Satır zaten dersi söylüyor; saat ve süre bu ekranda gösterilmiyor. */
function chipText(b) {
  if (b.kind === 'exam') return 'Deneme';
  return b.topic || b.bookLabel || b.typeName || blockLabel(b);
}

/** Hücreyi bloğun rengiyle tamamen kaplar. Aynı hücrede birden çok görev varsa
 *  ilki görünür, kalanı "+N" rozetiyle; hepsi tıklayınca açılan pencerede. */
function SubjectChip({ block, extra }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: block.id,
    data: {
      dragKind: 'move',
      blockId: block.id,
      rowKey: subjectRowKey(block),
      durationMin: block.durationMin,
      subjectLabel: blockLabel(block),
      subjectColor: block.subjectColor,
    },
  });
  return (
    <div
      ref={setNodeRef}
      className={cx(s.chipFill, isDragging && s.blockDragging)}
      style={{ background: block.subjectColor }}
      title={block.note || chipText(block)}
      {...listeners}
      {...attributes}
    >
      <span className={s.chipFillText}>{chipText(block)}</span>
      {block.note && <StickyNote size={10} className={s.chipFillNote} aria-hidden />}
      {extra > 0 && <span className={s.chipMore}>+{extra}</span>}
    </div>
  );
}

/**
 * Ders satırlı görünümde tıklanan hücrenin görevleri: hepsi görünür ve
 * düzenlenir (çalışma türü, konu, kitap, süre, açıklama) ya da silinir.
 * Ders değiştirilemez — satır dersin kendisi; başka derse taşımak istenmiyor.
 */
function CellEditor({ items, dayText, taskTypes, library, studentId, onSave, onRemove, onClose }) {
  const [edits, setEdits] = useState(() => Object.fromEntries(items.map((b) => [b.id, {
    type: b.type ? String(b.type) : '',
    topic: b.topic || '',
    book: b.book != null ? String(b.book) : '',
    durationMin: b.durationMin,
    note: b.note || '',
  }])));
  const [topicsBySubject, setTopicsBySubject] = useState({});
  const [error, setError] = useState('');

  const subjectIds = [...new Set(items.filter((b) => b.kind === 'study' && b.subject)
    .map((b) => String(b.subject)))].join(',');
  useEffect(() => {
    let alive = true;
    subjectIds.split(',').filter(Boolean).forEach((id) => {
      // Müfredat süzgeci için öğrenciyi söyle (bkz. listTopics notu).
      listTopics(id, studentId ? { student: studentId } : undefined)
        .then((t) => { if (alive) setTopicsBySubject((m) => ({ ...m, [id]: t })); })
        .catch(() => {});
    });
    return () => { alive = false; };
  }, [subjectIds, studentId]);

  const set = (id, patch) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  function save() {
    const msg = onSave(edits);
    if (msg) setError(msg); else onClose();
  }

  return (
    <Modal open onClose={onClose} width={560} labelledBy="cell-title">
      <h2 id="cell-title" className={s.modalTitle}>
        {blockLabel(items[0])} · {dayText}
      </h2>
      <div className={s.assignForm}>
        {items.map((b) => {
          const e = edits[b.id] ?? {};
          const topics = topicsBySubject[String(b.subject)] ?? [];
          const books = library.filter((bk) => bk.kind === 'ders'
            && String(bk.subject) === String(b.subject));
          const hasBook = books.some((bk) => String(bk.id) === e.book);
          return (
            <div key={b.id} className={s.cellItem} style={{ borderLeftColor: b.subjectColor }}>
              <div className={s.cellItemHead}>
                <strong>
                  {b.kind === 'exam' ? 'Deneme' : b.kind === 'external' ? 'Dış meşguliyet' : 'Çalışma'}
                </strong>
                <Button variant="ghost" size="sm" onClick={() => onRemove(b.id)}>
                  <Trash2 size={13} /> Sil
                </Button>
              </div>
              {b.kind === 'external' && (
                <Field label="Ad">
                  <Input value={e.topic} onChange={(ev) => set(b.id, { topic: ev.target.value })} />
                </Field>
              )}
              {b.kind === 'study' && (
                <div className={s.cellItemGrid}>
                  <Field label="Çalışma türü">
                    <Select value={e.type} onChange={(ev) => set(b.id, { type: ev.target.value })}>
                      <option value="">—</option>
                      {taskTypes.map((x) => <option value={x.id} key={x.id}>{x.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Konu">
                    {/* Katalogda olmayan bir konu (eski serbest metin) ayrı
                        seçenek gerektirmiyor: tetikleyici mevcut değeri her
                        hâlükârda yazıyor. */}
                    <TopicPicker
                      topics={topics}
                      value={e.topic}
                      onChange={(ad) => set(b.id, { topic: ad })}
                      placeholder="Konu yok"
                    />
                  </Field>
                  {(books.length > 0 || e.book) && (
                    <Field label="Kitap">
                      <Select value={e.book} onChange={(ev) => set(b.id, { book: ev.target.value })}>
                        <option value="">Kitap yok</option>
                        {e.book && !hasBook && <option value={e.book}>{b.bookLabel || 'Mevcut kitap'}</option>}
                        {books.map((bk) => <option value={bk.id} key={bk.id}>{bk.label}</option>)}
                      </Select>
                    </Field>
                  )}
                </div>
              )}
              <div className={s.cellItemGrid}>
                <Field label="Süre (dk)">
                  <NumberInput
                    value={e.durationMin}
                    min={MIN_DURATION}
                    max={MAX_DURATION}
                    onCommit={(n) => set(b.id, { durationMin: n })}
                    aria-label="Süre (dakika)"
                  />
                </Field>
              </div>
              <Field label="Açıklama (öğrenci görür)">
                <Textarea
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={e.note}
                  placeholder="Ör. 45-70. sayfa · 40 soru"
                  onChange={(ev) => set(b.id, { note: ev.target.value })}
                />
              </Field>
            </div>
          );
        })}
        {error && <p className={s.assignError}>{error}</p>}
        <div className={s.assignActions}>
          <Button variant="ghost" onClick={onClose}>Vazgeç</Button>
          <Button onClick={save}>Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Blok içeriğinin ikinci satırı: dış blokta yok, denemede kapsam, çalışmada kitap/metod. */
/** Yığın bloğunun İKİNCİ satırı: metot ya da kitap; denemede "Deneme". */
function blockTypeText(b) {
  if (b.kind === 'external') return 'Çalışma saatine sayılmaz';
  if (b.kind === 'exam') return 'Deneme';
  return b.bookLabel || b.typeName || '';
}

/** Yığın bloğunun ÜÇÜNCÜ satırı: konu. Yalnız çalışma bloğunda var —
 *  denemenin tek bir konusu yok, dış bloğun ne olduğu zaten adında. */
function blockTopicText(b) {
  return b.kind === 'study' ? (b.topic || '') : '';
}

function blockMetaText(b) {
  if (b.kind === 'external') return 'Çalışma saatine sayılmaz';
  // Ders bazlı deneme de deneme: çalışma türü ve konu taşımıyor.
  if (b.kind === 'exam') return 'Deneme';
  return `${b.bookLabel || b.typeName || ''}${b.topic ? ` · ${b.topic}` : ''}`;
}

/** Gün yığınındaki tek görev.
 *
 *  Eskiden `PlacedBlock`tı ve saat ızgarasına piksel hesabıyla konumlanıyordu
 *  (`top`/`height`, 1 saat = 38px). Artık akışta duran normal bir kutu: boyu
 *  içeriğine göre, yeri yığındaki sırasına göre. Süre, bloğun boyu yerine
 *  üstünde yazıyor — 20 dakikalık bir görev de okunabilir kalsın. */
function StackedBlock({ block, onRemove, onEdit }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: block.id,
    data: {
      dragKind: 'move',
      blockId: block.id,
      rowKey: subjectRowKey(block),
      durationMin: block.durationMin,
      subjectLabel: blockLabel(block),
      subjectColor: block.subjectColor,
    },
  });
  const label = blockLabel(block);
  const typeText = blockTypeText(block);
  const topicText = blockTopicText(block);
  /* Açıklama balonu. Blok `overflow: hidden` olduğu için içine konan normal
     bir balon kırpılırdı; konum bloğun dikdörtgeninden hesaplanıp `fixed`
     veriliyor (alt menüdeki kalıbın aynısı). */
  const [tip, setTip] = useState(null);
  const not = (block.note || '').trim();

  function tipAc(e) {
    if (!not) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({
      left: Math.max(8, Math.min(r.left, window.innerWidth - 280)),
      // Bloğun üstünde; yer yoksa altına geçer.
      top: r.top > 120 ? r.top - 8 : r.bottom + 8,
      ustte: r.top > 120,
    });
  }

  return (
    <div
      ref={setNodeRef}
      data-block={block.id}
      onMouseEnter={tipAc}
      onMouseLeave={() => setTip(null)}
      className={[
        s.stackBlock,
        isDragging ? s.blockDragging : '',
        block.kind === 'external' ? s.blockExternal : '',
        block.isApproved ? s.blockApproved : '',
      ].filter(Boolean).join(' ')}
      style={{ background: block.subjectColor }}
      /* Tıklama sağdaki formu bu blokla doldurur. Sürükleme de aynı
         elemandan başlıyor; ayrımı `onEdit` içindeki süre eşiği yapıyor
         (sürükleme bittiyse tıklama sayılmaz). */
      onClick={() => onEdit?.(block)}
      {...listeners}
      {...attributes}
    >
      {/* Üç satır: ders + sil · metot + süre · konu.
          Açıklama düğmesi kalktı — açıklama artık düzenleme pop-up'ından
          giriliyor ve bloğun üstüne gelince balon olarak çıkıyor. */}
      <span className={s.blockRow}>
        <span className={s.blockSubject}>
          {block.book ? '📖 ' : ''}{label}
        </span>
        <button
          type="button"
          className={s.blockRemove}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onRemove(block.id)}
          aria-label={`${label} bloğunu kaldır`}
        >
          <X size={14} />
        </button>
      </span>

      <span className={s.blockRow}>
        <span className={s.blockMeta}>{typeText}</span>
        <span className={s.blockTime}>{durationText(block)}</span>
      </span>

      {topicText && <span className={s.blockTopic}>{topicText}</span>}

      {tip && (
        <span
          className={s.blockTip}
          data-ustte={tip.ustte || undefined}
          style={{ left: tip.left, top: tip.top }}
        >
          {not}
        </span>
      )}
    </div>
  );
}

/** Önizleme bloğu: moda göre üretilen alanları (ders akışı veya kitap) sürüklenebilir
 *  bir blok olarak gösterir; bir güne bırakılınca yeni blok oluşur. */
function DraftBlock({ fields, durationMin }) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: 'draft',
    // `dragKind` sürükleme türü (yeni/taşı); `fields.kind` bloğun kendi türü.
    // subjectLabel sürükleme katmanının (DragOverlay) gösterdiği ad — dış blokta
    // ders olmadığı için blockLabel ile çözülür.
    data: {
      dragKind: 'new',
      durationMin,
      ...fields,
      rowKey: subjectRowKey(fields),
      subjectLabel: blockLabel(fields),
    },
  });
  const meta = blockMetaText(fields);

  return (
    <div
      ref={setNodeRef}
      data-draft-block
      className={s.preview}
      style={{ background: fields.subjectColor }}
      {...listeners}
      {...attributes}
    >
      <span className={s.previewSubject}>
        {fields.kind === 'external' ? '🚫 ' : fields.book ? '📖 ' : ''}{blockLabel(fields)}
      </span>
      <span className={s.previewMeta}>
        {meta ? `${meta} · ` : ''}{durationMin} dk
      </span>
    </div>
  );
}
