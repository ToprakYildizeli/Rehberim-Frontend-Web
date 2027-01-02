/* Öğrenciye özel Ders Programı — gerçek backend (/api/programs/ + /api/tasks/).

   Program penceresi esnektir: `start_date` + `day_count` (varsayılan 7). Tahtanın
   sütunları pencerenin günleridir, bu yüzden bloklar hafta günüyle değil **gün
   indeksiyle** (0 = pencerenin ilk günü) tutulur — 7 günden uzun pencerelerde
   hafta günü tekrar edeceği için tek başına ayırt edici olmaz. */
import api from './client';
import { blockColor } from './catalog';
import { getPreferences } from './preferences';

const pad2 = (n) => String(n).padStart(2, '0');

export const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const parseDate = (str) => {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => isoDate(new Date());
export const addDays = (str, n) => {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
export const daysBetween = (from, to) =>
  Math.round((parseDate(to) - parseDate(from)) / 86400000);
/** JS getDay() (Paz=0..Cmt=6) → backend weekday (Pzt=0..Paz=6). */
export const weekdayOf = (str) => (parseDate(str).getDay() + 6) % 7;
/** Verilen tarihi içeren haftanın Pazartesi'si. */
export const mondayOf = (str) => addDays(str, -weekdayOf(str));

const DAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
/* Tam adlar tahtanın sütun başlıkları için: orada yer var ve kısaltma
   okunurluğu düşürüyordu. Gün seçici hapları dar olduğu için kısayı kullanıyor. */
const DAY_FULL = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma',
  'Cumartesi', 'Pazar'];
const MONTH_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

/** Tercih okunamadığında kullanılan gün sayısı. Rehberin Ayarlar'daki
 *  `default_day_count` tercihi bunu ezer (bkz. `programDefaults`). */
export const DEFAULT_DAY_COUNT = 7;

/** Yeni program açılırken kullanılacak varsayılanlar — Ayarlar → Tercihler.
 *  Tercihler modülü kendi içinde önbelleklediği için her çağrı istek atmaz. */
export async function programDefaults() {
  const prefs = await getPreferences();
  return {
    dayCount: prefs.default_day_count || DEFAULT_DAY_COUNT,
    scheduleType: prefs.default_schedule_type || 'timed',
    /* 'hours' düzeni 1 Ekim 2026'da kalktı; kayıtlı eski tercih gelirse
       yeni varsayılana düşüyor, aksi hâlde tahta hiç çizilmezdi. */
    boardLayout: prefs.default_board_layout === 'subjects' ? 'subjects' : 'days',
    blockMinutes: prefs.default_block_minutes || 60,
    routinePrefill: prefs.routine_prefill !== false,
  };
}

/** Pencerenin sütunları: [{ index, date, weekday, short, full, dayNum, monthShort }] */
export function windowDays(startDate, dayCount) {
  return Array.from({ length: Math.max(1, dayCount) }, (_, index) => {
    const date = addDays(startDate, index);
    const d = parseDate(date);
    return {
      index,
      date,
      weekday: weekdayOf(date),
      short: DAY_SHORT[weekdayOf(date)],
      full: DAY_FULL[weekdayOf(date)],
      dayNum: d.getDate(),
      monthShort: MONTH_SHORT[d.getMonth()],
    };
  });
}

/** "25 Ağu – 29 Ağu" biçiminde pencere aralığı (özet metinleri için). */
export function windowRangeText(startDate, dayCount) {
  const days = windowDays(startDate, dayCount);
  const first = days[0];
  const last = days[days.length - 1];
  return `${first.dayNum} ${first.monthShort} – ${last.dayNum} ${last.monthShort}`;
}

/** Süreler tahtada **dakika** cinsinden tutulur: rehber 20 dk gibi serbest
 *  süreler girebildiği için saat cinsinden kesirli sayı tutmak yuvarlama hatası
 *  üretirdi.
 *
 *  Başlangıç saati diye bir şey YOK (1 Ekim 2026, kontrat v5.0). Görevin günü
 *  ve süresi var; gün içindeki yeri `order` ile belirleniyor. `startMin`,
 *  `SLOT_MIN`, `minutesOf`, `fmtMin` bu yüzden kaldırıldı. */

/** Haftalık toplamı saate çevirir: 255 → "4,25 saat".
 *  Tek blokların süresi dakika olarak gösterilir; yalnız toplamlarda saat kullanılır. */
export function fmtHours(min) {
  const h = min / 60;
  return `${(Math.round(h * 100) / 100).toString().replace('.', ',')} saat`;
}

/** Backend Task → board bloğu (denormalize gösterim alanlarıyla). */
function mapTaskToBlock(task, startDate) {
  const b = {
    id: `t${task.id}`,
    taskId: task.id,
    dayIndex: daysBetween(startDate, task.date),
    order: task.order ?? 0,
    durationMin: task.duration_minutes || 60,
    kind: task.kind || 'study',
    examScope: task.exam_scope || '',
    examType: task.exam_type != null ? String(task.exam_type) : '',
    examTypeName: task.exam_type_name || null,
    countsAsStudy: task.counts_as_study !== false,
    subject: task.subject != null ? String(task.subject) : '',
    subjectLabel: task.subject_label,
    type: task.task_type != null ? String(task.task_type) : '',
    typeName: task.task_type_name,
    topic: task.title || '',
    note: task.description || '',
    book: task.book != null ? task.book : null,
    bookLabel: task.book_label || null,
    completion: task.completion || 'none',
    isCompleted: task.completion === 'done',
    // Onay görev başına (kontrat v5.0). Onaylı görev öğrenciye kilitli ve
    // veliye görünür; tahtada rozet olarak gösteriliyor.
    isApproved: Boolean(task.is_approved),
    approvedAt: task.approved_at || null,
  };
  return { ...b, subjectColor: blockColor(b) };
}

/** Board bloğu → backend Task gövdesi. Dış bloklarda ders/metod/kitap gitmez. */
export function blockToTaskPayload(b, startDate) {
  const isExternal = b.kind === 'external';
  return {
    kind: b.kind || 'study',
    exam_scope: b.examScope || '',
    /* Branş denemesi (22 Eki 2026). Boş gönderimi de bir silme isteğidir:
       rehber türü kaldırdığında sunucuda da düşmeli. */
    exam_type: b.examType ? Number(b.examType) : null,
    subject: !isExternal && b.subject ? Number(b.subject) : null,
    task_type: !isExternal && b.type ? Number(b.type) : null,
    book: !isExternal && b.book ? Number(b.book) : null,
    title: b.topic || '',
    // Rehberin yönergesi ("45-70. sayfa", "40 soru"). Öğrenci yazamaz; bu yüzden
    // her kaydetmede gönderiyoruz, boşa dönmesi de bir silme isteğidir.
    description: b.note || '',
    date: addDays(startDate, b.dayIndex),
    duration_minutes: b.durationMin,
    order: b.order ?? 0,
  };
}

/** Board bloklarının çalışma süresi (dk) — dış meşguliyetler sayılmaz. */
export function studyMinutes(blocks) {
  return (blocks || []).reduce((sum, b) => (b.kind === 'external' ? sum : sum + b.durationMin), 0);
}

/** Dış meşguliyet bloklarının toplamı (dk; ayrı gösterilir). */
export function externalMinutes(blocks) {
  return (blocks || []).reduce((sum, b) => (b.kind === 'external' ? sum + b.durationMin : sum), 0);
}

// Diff için scope başına son yüklenen durum: { programId, startDate, dayCount, blocks }
const cache = new Map();

function programToEntry(program, defaultDayCount = DEFAULT_DAY_COUNT) {
  const startDate = program ? program.start_date : today();
  const dayCount = program ? program.day_count || defaultDayCount : defaultDayCount;
  return {
    programId: program ? program.id : null,
    startDate,
    dayCount,
    blocks: program ? program.tasks.map((t) => mapTaskToBlock(t, startDate)) : [],
  };
}

/** Öğrencinin güncel programını pencere + bloklar olarak döndürür. */
export async function getStudentProgram(studentId) {
  const [{ data }, defaults] = await Promise.all([
    api.get('/programs/'),
    programDefaults(),
  ]);
  const now = today();
  const mine = data
    .filter((p) => String(p.student) === String(studentId))
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  const current = mine.find((p) => p.start_date <= now && now <= p.end_date) || mine[0] || null;

  const entry = programToEntry(current, defaults.dayCount);
  cache.set(String(studentId), entry);
  // Referans kopyası döndür (board mutasyonu cache'i bozmasın)
  return { ...entry, blocks: entry.blocks.map((b) => ({ ...b })) };
}

/** Öğrencinin programlarının yalnız tarih aralıkları (yeni başta).
 *
 *  Tarih seçicideki dolu günler için. `slim=1` görevleri getirmiyor: tam liste
 *  rehberin bütün programlarını görevleriyle taşıyor ve canlıda öğrenci
 *  seçildikten saniyeler sonra dolu günler beliriyordu (19 Eyl 2026). */
export async function listProgramRanges(studentId) {
  const { data } = await api.get('/programs/', { params: { slim: 1 } });
  const now = today();
  return data
    .filter((p) => String(p.student) === String(studentId))
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1))
    .map((p) => ({
      id: p.id,
      start: p.start_date,
      end: p.end_date,
      dayCount: p.day_count || DEFAULT_DAY_COUNT,
      isCurrent: p.start_date <= now && now <= p.end_date,
      // Rehberin onayladığı hafta mühürlüdür; planlayıcıda düzenlenmez.
      isApproved: !!p.is_approved,
    }));
}

/** Öğrencinin belirli bir programını tahtada düzenlemek için açar.
 *  Önbelleğe o program yazılır; tahtadaki değişiklikler (persistStudentSchedule)
 *  yalnız bu programa gider. */
export async function openStudentProgram(studentId, programId) {
  const [{ data }, defaults] = await Promise.all([
    api.get(`/programs/${programId}/`),
    programDefaults(),
  ]);
  const entry = programToEntry(data, defaults.dayCount);
  cache.set(String(studentId), entry);
  return { ...entry, blocks: entry.blocks.map((b) => ({ ...b })) };
}

/** Programı (görevleriyle) siler. Geri alınamaz; çağıran onay almalı. */
export async function deleteProgram(programId) {
  await api.delete(`/programs/${programId}/`);
  for (const [key, entry] of cache.entries()) {
    if (entry.programId === programId) cache.delete(key);
  }
}

/** Öğrenci için taslak tahta: hiçbir programa bağlı değil, kaydedilmez.
 *  Önbellek temizlenir ki yanlışlıkla eski bir programa yazılmasın. */
export function forgetStudentProgram(studentId) {
  cache.delete(String(studentId));
}

/** Öğrencinin TÜM programlarını (geçmiş dahil) salt-okunur döndürür.
 *  Detay sayfasının "Ders Programı" sekmesi için; en yeni başta sıralı. */
export async function getStudentPrograms(studentId) {
  const { data } = await api.get('/programs/');
  const now = today();
  return data
    .filter((p) => String(p.student) === String(studentId))
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1))
    .map((p) => ({
      id: p.id,
      startDate: p.start_date,
      endDate: p.end_date,
      dayCount: p.day_count || DEFAULT_DAY_COUNT,
      isCurrent: p.start_date <= now && now <= p.end_date,
      // Haftalık onay (B1): onay ancak pencere kapandıktan sonra verilebilir.
      isApproved: !!p.is_approved,
      isFinished: !!p.is_finished,
      approvedAt: p.approved_at || null,
      approvedByName: p.approved_by_name || null,
      // Uyum özeti (B2) sunucudan gelir — süre üzerinden hesaplanır, tarayıcıda tekrar
      // hesaplanmaz ki panel, öğrenci sayfası ve veli aynı sayıyı görsün.
      compliance: mapCompliance(p.compliance),
      blocks: (p.tasks || []).map((t) => mapTaskToBlock(t, p.start_date)),
    }));
}

/** Backend uyum özeti → kamelCase. Boş programda `percent` null gelir. */
function mapCompliance(c) {
  if (!c) return null;
  return {
    percent: c.percent,
    basis: c.basis,                        // 'duration' | 'count' | 'empty'
    totalMinutes: c.total_minutes,
    completedMinutes: c.completed_minutes,
    totalTasks: c.total_tasks,
    completedTasks: c.completed_tasks,
    studyHours: c.study_hours,
    weeklyHours: c.weekly_hours,
  };
}

/** Öğrencinin uyum geçmişi (B2): bitmiş haftaların serisi + ay ay ve genel özet.
 *  Aylık/genel özet yalnız **onaylanmış** haftalardan çıkar (B1'in güven modeli). */
export async function getComplianceHistory(studentId) {
  const { data } = await api.get('/programs/compliance/', {
    params: studentId ? { student: studentId } : undefined,
  });
  const sum = (o) => ({
    percent: o.percent,
    studyHours: o.study_hours,
    weekCount: o.week_count,
    totalMinutes: o.total_minutes,
    completedMinutes: o.completed_minutes,
  });
  /* Birim **takvim haftası** (Pzt-Paz), program değil (kontrat v5.0). Sunucu
     `weeks` döndürüyor; devam eden hafta da seride ve `isCurrent` ile işaretli.
     Haftanın kimliği başlangıç tarihidir — program id'si gibi bir anahtarı yok. */
  return {
    pendingApproval: data.pending_approval,
    weeks: (data.weeks || []).map((w) => ({
      weekStart: w.week_start,
      weekEnd: w.week_end,
      isCurrent: Boolean(w.is_current),
      approvedTasks: w.approved_tasks ?? 0,
      pendingTasks: w.pending_tasks ?? 0,
      ...mapCompliance(w),
    })),
    months: (data.months || []).map((m) => ({ month: m.month, ...sum(m) })),
    overall: sum(data.overall || {}),
  };
}

/** `GET /api/tasks/pending-approval/` — onay bekleyen görevler (öğrenci+gün gruplu). */
export async function listPendingApproval(studentId) {
  const { data } = await api.get('/tasks/pending-approval/', {
    params: studentId ? { student: studentId } : undefined,
  });
  return (data || []).map((g) => ({
    student: g.student,
    studentName: g.student_name,
    date: g.date,
    tasks: (g.tasks || []).map((t) => ({
      id: t.id,
      title: t.title || '',
      note: t.description || '',
      subjectLabel: t.subject_label,
      typeName: t.task_type_name,
      kind: t.kind || 'study',
      examScope: t.exam_scope || '',
      durationMin: t.duration_minutes || 0,
      completion: t.completion || 'none',
    })),
  }));
}

/** `GET /api/tasks/?student=&from=&to=` — tarih aralığındaki görevler.
 *
 *  Bir haftanın görevleri birden çok programdan gelebiliyor (pencereler üst
 *  üste binebiliyor, kontrat v5.0), bu yüzden "programı aç, görevlerini al"
 *  yolu doğru cevabı vermiyor. Tarih verilmezse sunucu içinde bulunulan
 *  takvim haftasını (Pzt-Paz) döndürüyor.
 */
export async function listTasksInRange(studentId, { from, to } = {}) {
  const { data } = await api.get('/tasks/', {
    params: { student: studentId, ...(from ? { from } : {}), ...(to ? { to } : {}) },
  });
  return {
    student: data.student,
    studentName: data.student_name,
    from: data.from,
    to: data.to,
    tasks: (data.tasks || []).map((t) => ({
      id: t.id,
      date: t.date,
      order: t.order ?? 0,
      title: t.title || '',
      note: t.description || '',
      subjectLabel: t.subject_label,
      typeName: t.task_type_name,
      bookLabel: t.book_label,
      kind: t.kind || 'study',
      examScope: t.exam_scope || '',
      durationMin: t.duration_minutes || 0,
      completion: t.completion || 'none',
      isApproved: Boolean(t.is_approved),
    })),
  };
}

/** `POST /api/tasks/approve/` — görevleri onaylar.
 *  `{ tasks: [...] }` tek tek, `{ student, until }` bir öğrencinin hepsi,
 *  `{ all: true }` ise **bütün öğrencilerin** bekleyenleri (kontrat v5.4).
 *  `until` verilmezse bugün; ileri tarihli görev onaylanmaz.
 *  Dönen: onayı değişen görev sayısı. */
export async function approveTasks(body) {
  const { data } = await api.post('/tasks/approve/', body);
  return data.updated ?? 0;
}

/** `DELETE /api/tasks/approve/` — onayı geri alır (aynı gövde). */
export async function unapproveTasks(body) {
  const { data } = await api.delete('/tasks/approve/', { data: body });
  return data.updated ?? 0;
}

/** Görevin tamamlanma durumu: yapılmadı → yarısı → tamamlandı → yapılmadı.
 *  Öğrenci mobilde işaretliyor; rehber onay öncesi buradan düzeltiyor. */
export const COMPLETION_STATES = ['none', 'half', 'done'];

export const COMPLETION_LABEL = {
  none: 'Yapılmadı',
  half: 'Yarısı tamamlandı',
  done: 'Tamamlandı',
};

/** Bir sonraki durum (üçlü döngü). */
export function nextCompletion(state) {
  const i = COMPLETION_STATES.indexOf(state || 'none');
  return COMPLETION_STATES[(i + 1) % COMPLETION_STATES.length];
}

/** Görevi verilen duruma getirir; backend'in yazdığı durumu geri döner. */
export async function setTaskCompletion(taskId, completion) {
  const { data } = await api.patch(`/tasks/${taskId}/`, { completion });
  return data.completion || 'none';
}

/** Tek programın güncel uyum özetini çeker — görev işaretlendikten sonra yüzdeyi
 *  tarayıcıda yeniden hesaplamak yerine sunucudan almak için. */
export async function getProgramCompliance(programId) {
  const { data } = await api.get(`/programs/${programId}/`);
  return mapCompliance(data.compliance);
}

/** Haftalık onay (B1). `approved=false` onayı geri alır. Backend program objesi döner. */
export async function setProgramApproval(programId, approved) {
  const url = `/programs/${programId}/approve/`;
  const { data } = approved ? await api.post(url) : await api.delete(url);
  return {
    isApproved: !!data.is_approved,
    isFinished: !!data.is_finished,
    approvedAt: data.approved_at || null,
    approvedByName: data.approved_by_name || null,
    compliance: mapCompliance(data.compliance),
  };
}

/** Atama için önerilen başlangıç: öğrenciye program atanmamış ilk gün.
 *  Backend `first_free_day` ile aynı kural (son programın bitişinden sonraki gün,
 *  geçmişte kalıyorsa bugün). */
export async function suggestNextWeekStart(studentId) {
  const progs = await getStudentPrograms(studentId);   // en yeni başta
  const now = today();
  if (!progs.length) return now;
  const next = addDays(progs[0].endDate, 1);
  return next < now ? now : next;
}

/** Mevcut programın penceresini değiştirir (başlangıç ve/veya gün sayısı).
 *  Backend örtüşen aralığı reddeder; hata çağırana yükselir. */
export async function updateProgramWindow(programId, { startDate, dayCount }) {
  const body = {};
  if (startDate) body.start_date = startDate;
  if (dayCount) body.day_count = dayCount;
  const { data } = await api.patch(`/programs/${programId}/`, body);
  const key = [...cache.entries()].find(([, e]) => e.programId === programId)?.[0];
  if (key) cache.set(key, programToEntry(data));
  return data;
}

/** Board değişikliklerini backend'e yazar; reconcile edilmiş blokları döndürür.
 *  `win` = { startDate, dayCount } — program yoksa bu pencerede oluşturulur. */
export async function persistStudentSchedule(studentId, nextBlocks, win) {
  const key = String(studentId);
  const entry = cache.get(key)
    || { programId: null, startDate: win.startDate, dayCount: win.dayCount, blocks: [] };
  const prevById = new Map(entry.blocks.map((b) => [b.id, b]));

  // Program yoksa ve eklenen blok varsa önce oluştur.
  let { programId } = entry;
  if (programId == null && nextBlocks.length > 0) {
    // Program tipi rehberin tercihinden gelir (Ayarlar → Tercihler); pencere
    // zaten tahtada seçilmiş durumda.
    const { scheduleType } = await programDefaults();
    const { data } = await api.post('/programs/', {
      student: Number(studentId),
      start_date: win.startDate,
      day_count: win.dayCount,
      schedule_type: scheduleType,
    });
    programId = data.id;
    entry.programId = data.id;
    entry.startDate = data.start_date;
    entry.dayCount = data.day_count;
  }
  const startDate = entry.startDate;

  const changed = (a, b) =>
    a.dayIndex !== b.dayIndex || a.order !== b.order || a.durationMin !== b.durationMin ||
    a.subject !== b.subject || a.type !== b.type || a.topic !== b.topic ||
    a.book !== b.book || a.kind !== b.kind || a.examScope !== b.examScope ||
    a.note !== b.note;

  const nextIds = new Set(nextBlocks.map((b) => b.id));
  // Silinenler
  const deletes = entry.blocks
    .filter((b) => b.taskId && !nextIds.has(b.id))
    .map((b) => api.delete(`/tasks/${b.taskId}/`));

  // Ekle / güncelle
  const result = [];
  const ops = nextBlocks.map(async (b) => {
    if (!b.taskId) {
      const { data } = await api.post(`/programs/${programId}/tasks/`, blockToTaskPayload(b, startDate));
      result.push(mapTaskToBlock(data, startDate));
    } else {
      const prev = prevById.get(b.id);
      if (prev && changed(prev, b)) {
        const { data } = await api.patch(`/tasks/${b.taskId}/`, blockToTaskPayload(b, startDate));
        result.push(mapTaskToBlock(data, startDate));
      } else {
        result.push(b);
      }
    }
  });

  await Promise.all([...deletes, ...ops]);
  entry.blocks = result.map((b) => ({ ...b }));
  cache.set(key, entry);
  return result;
}
