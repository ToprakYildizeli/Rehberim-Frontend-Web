/* Rehber panosu — TAMAMEN gerçek veriden türetilir (mock yok).
 *
 * 1 Ocak 2027'de panel sadeleşti (kullanıcı isteği) ve bu dosya onunla birlikte
 * küçüldü. Panelin bugün gösterdiği yalnız şunlar:
 *   · özet kutuları (öğrenci sayısı · bu hafta programsız · 1. ve 2. aşama
 *     ortalama netleri — bütün öğrencilerin bütün denemeleri üzerinden)
 *   · bugünkü görüşmeler
 *   · TEK öğrencinin net grafiği
 *   · iki öğrenciyi karşılaştırma kutusu (net · uyum · çalışma saati)
 *
 * Kalkan bölümlerle birlikte üç istek de kalktı: `/topics/`, `/topic-progress/`
 * (konu puanı) ve `/subjects/` (ders bazlı net ölçekleri). Altmış yedi
 * öğrencili bir rehberde bu üçü 157 KB ve ~70 ms idi; panelin artık onlara
 * ihtiyacı yok. Ders/alan kırılımlı net ortalamaları da kalktı — kıyaslama
 * toplam net üzerinden yapılıyor.
 */
import api from './client';
import { listStudents } from './students';
import { listAppointments } from './appointments';
import { getPreferences } from './preferences';

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayIso = () => isoOf(new Date());
const round1 = (n) => Math.round(n * 10) / 10;

/** Sınavın tavan neti: 1. aşama (TYT) 120 soru, 2. aşama (AYT) 80 soru.
 *  Kıyaslama çubuklarının ölçeği bu; alana göre değişmez, çünkü ikisinde de
 *  soru sayısı sabittir. */
export const NET_MAX = { tyt: 120, ayt: 80 };

/** İçinde bulunulan takvim haftasının Pazartesi'si. */
function haftaBasi(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return isoOf(t);
}

const gunEkle = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  t.setDate(t.getDate() + n);
  return isoOf(t);
};

/* Panel birkaç yerden açılıyor (menü, geri tuşu). Otuz saniyelik önbellek aynı
   ziyarette ikinci kez bütün veriyi çekmeyi önler; `force` ile tazelenir. */
const CACHE_TTL_MS = 30_000;
let cached = null;
let inflight = null;

export function clearDashboardCache() {
  cached = null;
  inflight = null;
}

export async function getDashboard({ force = false } = {}) {
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;
  if (!force && inflight) return inflight;

  inflight = fetchDashboard()
    .then((data) => {
      cached = { at: Date.now(), data };
      return data;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

/** Panoyu besleyen veriyi çeker ve toplar. */
async function fetchDashboard() {
  const [students, appts, programsRes, examsRes, meRes, prefs] = await Promise.all([
    listStudents(),
    listAppointments(),
    // `slim=1`: görevler HARİÇ. Panelin görevlere ihtiyacı yok; haftalık saat
    // ve uyum `compliance` içinde özetli.
    api.get('/programs/', { params: { slim: 1 } }),
    api.get('/exams/'),
    api.get('/auth/me/'),    // net grafiğinin ekseni rehberin katılma gününden başlar
    getPreferences(),        // hangi bölüm görünecek
  ]);

  const programs = programsRes.data || [];
  const exams = examsRes.data || [];
  const today = todayIso();
  const pzt = haftaBasi(today);
  const paz = gunEkle(pzt, 6);
  const joinedDate = meRes.data?.joined_date || null;

  // Öğrenci başına verileri grupla
  const bucket = {};
  students.forEach((s) => { bucket[s.id] = { exams: [], programs: [] }; });
  exams.forEach((e) => { bucket[e.student]?.exams.push(e); });
  programs.forEach((p) => { bucket[p.student]?.programs.push(p); });

  /** Bir türün (tyt/ayt) son ve ortalama neti. */
  function netOzeti(list, type) {
    const tur = list
      .filter((e) => e.exam_type === type && e.exam_date <= today)
      .sort((a, c) => (a.exam_date < c.exam_date ? 1 : -1));   // yeniden eskiye
    if (!tur.length) return { last: null, avg: null, count: 0, lastDate: null, lastName: '' };
    const toplam = tur.reduce((a, e) => a + e.total_net, 0);
    return {
      last: round1(tur[0].total_net),
      avg: round1(toplam / tur.length),
      count: tur.length,
      lastDate: tur[0].exam_date,
      lastName: (tur[0].name || '').replace(/^(TYT|AYT)\s+/, ''),
    };
  }

  /** Bir türün ders kırılımı: her ders için son deneme neti ve ortalaması.
   *
   *  Ders adı **denemenin kendi satırlarından** okunur (`subject_label`), ders
   *  kataloğundan değil — panel `/subjects/` çekmiyor. Ders listesi öğrenciye
   *  göre değişir (alan dersleri), bu yüzden sabit bir liste yerine o
   *  öğrencinin denemelerinde geçen dersler gösteriliyor.
   *
   *  Sıra: **en yeni denemedeki sıra**. Backend ders satırlarını müfredat
   *  sırasıyla gönderiyor; alfabetik sıralamak Türkçe'yi Matematik'ten sonraya
   *  atıyordu. */
  function dersOzeti(list, type) {
    const tur = list
      .filter((e) => e.exam_type === type && e.exam_date <= today)
      .sort((a, c) => (a.exam_date < c.exam_date ? 1 : -1));   // yeniden eskiye
    if (!tur.length) return [];

    const toplam = new Map();   // ders id → { label, max, nets: [] }
    tur.forEach((e) => {
      (e.subject_nets || []).forEach((n) => {
        if (n.net == null) return;
        if (!toplam.has(n.subject)) {
          toplam.set(n.subject, { label: n.subject_label || '', max: n.question_count || null, nets: [] });
        }
        toplam.get(n.subject).nets.push(n.net);
      });
    });

    // Son deneme neti: dersin geçtiği EN YENİ deneme (her deneme her dersi
    // içermeyebilir — öğrenci yalnız iki dersin denemesini girmiş olabilir).
    const sonlar = new Map();
    tur.forEach((e) => {
      (e.subject_nets || []).forEach((n) => {
        if (n.net != null && !sonlar.has(n.subject)) sonlar.set(n.subject, n.net);
      });
    });

    // Sıra: en yeni denemedeki sıra, sonra kalanlar.
    const sira = [];
    tur.forEach((e) => {
      (e.subject_nets || []).forEach((n) => {
        if (!sira.includes(n.subject) && toplam.has(n.subject)) sira.push(n.subject);
      });
    });

    return sira.map((id) => {
      const d = toplam.get(id);
      return {
        key: id,
        label: d.label,
        max: d.max,
        last: round1(sonlar.get(id)),
        avg: round1(d.nets.reduce((a, x) => a + x, 0) / d.nets.length),
      };
    });
  }

  const enriched = students.map((s) => {
    const b = bucket[s.id];
    const tyt = netOzeti(b.exams, 'tyt');
    const ayt = netOzeti(b.exams, 'ayt');

    /* Haftalık saat YALNIZ çalışma + deneme bloklarını sayar; dış meşguliyet
       (okul, dershane, antrenman) programda yer kaplar ama çalışma değildir.
       Hesap sunucuda yapılıyor (`compliance.weekly_hours`), burada yalnız
       programların ortalaması alınıyor. */
    const saatler = b.programs
      .map((p) => p.compliance?.weekly_hours)
      .filter((h) => h != null);
    const weeklyHours = saatler.length
      ? round1(saatler.reduce((a, x) => a + x, 0) / saatler.length)
      : 0;

    /* "Bu hafta programsız": içinde bulunulan takvim haftasına (Pzt–Paz)
       DEĞEN programı olmayan öğrenci. Eskiden yalnız bugüne bakılıyordu;
       Cuma günü bakan rehber, Pazartesi–Perşembe programı olan öğrenciyi
       "programsız" görüyordu. */
    const haftalik = b.programs.find((p) => p.start_date <= paz && pzt <= p.end_date);
    const bugunku = b.programs.find((p) => p.start_date <= today && today <= p.end_date);
    // Uyum yüzdesi sunucuda **süre** üzerinden hesaplanır (B2); burada tekrar
    // hesaplanmaz ki panel ile öğrenci sayfası aynı sayıyı göstersin.
    const compliance = (bugunku ?? haftalik)?.compliance?.percent ?? null;

    return {
      ...s,
      examCount: b.exams.length,
      tytLast: tyt.last, tytAvg: tyt.avg, tytCount: tyt.count,
      aytLast: ayt.last, aytAvg: ayt.avg, aytCount: ayt.count,
      lastExamDate: [tyt.lastDate, ayt.lastDate].filter(Boolean).sort().at(-1) ?? null,
      /* Net grafiğinin yanındaki ders ayrıntısı bu ikisinden besleniyor;
         grafikte hangi aşama seçiliyse o anahtar okunuyor. */
      net: { tyt, ayt },
      dersler: { tyt: dersOzeti(b.exams, 'tyt'), ayt: dersOzeti(b.exams, 'ayt') },
      weeklyHours,
      hasWeekProgram: !!haftalik,
      compliance,
    };
  });

  /* Öğrenci net serisi (grafik tek öğrenci gösteriyor ama seri herkes için
     hazırlanıyor; seçim ekranda değişiyor, yeni istek atılmıyor).
     Eksen **tarih**tir: aynı gün girilen denemeler gerçekten aynı hizada.
     Aralık rehberin katıldığı günden bugüne; daha eski tarihli bir deneme
     varsa eksen ona kadar geriye uzar — girilen hiçbir deneme düşmemeli. */
  const seriesFor = (type) => students
    .map((s) => {
      const exs = bucket[s.id].exams
        .filter((e) => e.exam_type === type && e.exam_date <= today)
        .sort((a, c) => (a.exam_date < c.exam_date ? -1 : 1));
      return exs.length ? {
        id: s.id,
        name: s.name,
        points: exs.map((e) => ({
          date: e.exam_date,
          label: (e.name || '').replace(/^(TYT|AYT)\s+/, ''),
          net: e.total_net,
        })),
      } : null;
    })
    .filter(Boolean);

  const tytSeries = seriesFor('tyt');
  const aytSeries = seriesFor('ayt');
  const earliestExam = [...tytSeries, ...aytSeries]
    .flatMap((se) => se.points.map((p) => p.date))
    .reduce((a, d) => (a == null || d < a ? d : a), null);
  const axisStart = [joinedDate, earliestExam].filter(Boolean).sort()[0] || today;
  const netSeries = {
    tyt: tytSeries,
    ayt: aytSeries,
    range: { start: axisStart, end: today },
  };

  /* Bugünkü görüşmeler — saate göre. Avatar rengi öğrenci listesinden alınır:
     randevu ucu rengi addan üretiyor, oysa renk 1 Ocak 2027'den beri **alanı**
     anlatıyor (sayısal mavi, EA sarı, sözel turuncu). Takvim ekranı da aynı
     eşlemeyi yapıyor. */
  const renkler = new Map(students.map((s) => [s.id, s.color]));
  const bugunkuGorusmeler = appts
    .filter((a) => a.date === today)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
    .map((a) => (a.student
      ? { ...a, student: { ...a.student, color: renkler.get(a.student.id) ?? a.student.color } }
      : a));

  /* Özet kutuları. Net ortalaması **bütün öğrencilerin bütün denemeleri**
     üzerinden alınır (kullanıcı isteği): öğrenci başına önce kendi ortalamasını
     alıp sonra ortalamaların ortalamasını almak, iki denemesi olan öğrenciyi
     yirmi denemesi olanla eşit ağırlıkta sayardı. */
  const turOrtalamasi = (type) => {
    const list = exams.filter((e) => e.exam_type === type && e.exam_date <= today);
    return list.length
      ? round1(list.reduce((a, e) => a + e.total_net, 0) / list.length)
      : null;
  };

  const programsiz = enriched.filter((e) => !e.hasWeekProgram);
  const kpis = {
    count: enriched.length,
    withoutProgram: programsiz.length,
    tytAvg: turOrtalamasi('tyt'),
    aytAvg: turOrtalamasi('ayt'),
    tytExamCount: exams.filter((e) => e.exam_type === 'tyt' && e.exam_date <= today).length,
    aytExamCount: exams.filter((e) => e.exam_type === 'ayt' && e.exam_date <= today).length,
  };

  return { students: enriched, bugunkuGorusmeler, kpis, netSeries, prefs };
}
