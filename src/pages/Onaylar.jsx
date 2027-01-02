import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Check, CheckCheck, ChevronLeft, ChevronRight,
  Circle, CircleDashed, ListChecks, ShieldCheck,
} from 'lucide-react';
import {
  Card, Avatar, Button, Spinner, EmptyState, LoadError, ProgressBar, Modal,
} from '../components/ui';
import Directory from '../components/directory/Directory';
import { listStudents } from '../api/students';
import {
  listPendingApproval, listTasksInRange, approveTasks, unapproveTasks,
  getComplianceHistory, fmtHours, addDays, today,
} from '../api/programs';
import { blockLabel, blockColor } from '../api/catalog';
import s from './Onaylar.module.css';

/**
 * Onay ekranı — iki kademe (1 Ekim 2026).
 *
 * **1. Öğrenci rehberi.** Öğrenciler ekranındaki gibi telefon rehberi düzeni
 * (1 Ocak 2027): solda arama, kategori süzgeçleri ve soyada göre alfabetik ad
 * listesi; sağda süzgeçten geçen kare kartlar. "Kime gitmem lazım" hem
 * "Onay durumu" süzgecinden hem kartın/satırın vurgusundan okunuyor: bekleyen
 * kartın çevresinde halka var, bekleyeni olmayan sönük. Sağ üstteki
 * "Tümünü onayla" bütün öğrencilerin bekleyenlerini tek istekte onaylar
 * (2 Ocak 2027): on yedi öğrenciyi tek tek gezmek istemeyen rehber için.
 *
 * **2. Haftalık görünüm.** Bir öğrenciye tıklayınca haftanın yedi günü yan
 * yana açılıyor — planlayıcıdaki gün sütunlu tahtayla aynı mantık. Hafta
 * Pazartesi-Pazar: uyumun ölçüldüğü birim bu (kontrat v5.0), onay da aynı
 * çerçevede verilsin.
 *
 * Haftanın üstünde iki onay düğmesi var: bu haftanınkiler ve öğrencinin
 * **bütün** bekleyenleri (ikincisi uyarı penceresiyle soruluyor).
 *
 * **3. Haftalık istatistik.** Haftanın altında öğrencinin hafta hafta çalışma
 * süresi ve uyum yüzdesi (1 Ocak 2027). Tek istek (`GET /api/programs/compliance/`),
 * satıra tıklayınca tahta o haftaya gidiyor.
 *
 * Görevler tarihe göre çekiliyor (`GET /api/tasks/`), programa göre değil:
 * pencereler üst üste binebildiği için bir günün görevleri birden çok
 * programdan gelebiliyor.
 */
export default function Onaylar() {
  const [selected, setSelected] = useState(null);   // seçili öğrenci ya da null
  return selected
    ? <HaftaGorunumu student={selected} onBack={() => setSelected(null)} />
    : <OgrenciRehberi onPick={setSelected} />;
}

/* ---------------- 1) Öğrenci rehberi ---------------- */

/** Sol sütundaki kategori süzgeçleri (açılır liste); ilk seçenek süzgeci kapatır. */
const FILTRELER = [
  {
    key: 'onay',
    label: 'Onay durumu',
    options: [
      { value: 'all', label: 'Tümü' },
      { value: 'bekleyen', label: 'Bekleyen', test: (st) => st.pending > 0 },
      { value: 'temiz', label: 'Güncel', test: (st) => st.pending === 0 },
    ],
  },
  {
    key: 'sinif',
    label: 'Sınıf',
    options: [
      { value: 'all', label: 'Tümü' },
      { value: '9', label: '9. sınıf', test: (st) => st.gradeCode === '9' },
      { value: '10', label: '10. sınıf', test: (st) => st.gradeCode === '10' },
      { value: '11', label: '11. sınıf', test: (st) => st.gradeCode === '11' },
      { value: '12', label: '12. sınıf', test: (st) => st.gradeCode === '12' },
      { value: 'mezun', label: 'Mezun', test: (st) => st.gradeCode === 'mezun' },
    ],
  },
];

function OgrenciRehberi({ onPick }) {
  const [rows, setRows] = useState(null);
  const [gruplar, setGruplar] = useState([]);   // bekleyenler, gün gün
  const [tumuAcik, setTumuAcik] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setRows(null);
    /* Bekleyen listesi yalnız **bekleyeni olan** öğrencileri taşıyor; rehberde
       hepsi görünsün diye öğrenci listesiyle birleştiriliyor. */
    Promise.all([listStudents(), listPendingApproval()])
      .then(([students, pending]) => {
        if (!alive) return;
        const sayac = new Map();
        pending.forEach((g) => {
          sayac.set(g.student, (sayac.get(g.student) ?? 0) + g.tasks.length);
        });
        setGruplar(pending);
        setRows(students.map((st) => ({ ...st, pending: sayac.get(st.id) ?? 0 })));
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [reloadKey]);

  /* Hem başlıktaki sayaç hem de "Tümünü onayla" penceresi aynı özetten
     besleniyor: iki ayrı sayım er geç ayrışır. */
  const ozet = useMemo(() => {
    const gunler = [...new Set(gruplar.map((g) => g.date))].sort();
    return {
      gorev: gruplar.reduce((n, g) => n + g.tasks.length, 0),
      gun: gunler.length,
      enEski: gunler[0] ?? null,
      ogrenci: new Set(gruplar.map((g) => g.student)).size,
    };
  }, [gruplar]);

  if (failed) return <LoadError onRetry={() => setReloadKey((k) => k + 1)} />;
  if (rows === null) return <Card><div className={s.center}><Spinner /></div></Card>;

  return (
    <div className={s.page}>
      <div className={s.topBar}>
        <div className={s.summary}>
          <span className={s.summaryCount}>{ozet.gorev}</span>
          <span className={s.summaryLabel}>
            görev onay bekliyor · {ozet.ogrenci} öğrenci
          </span>
        </div>

        {/* Öğrenci öğrenci gezmek istemeyen rehber için tek düğme; onayın
            sonuçları ağır olduğu için yine uyarı penceresinden geçiyor. */}
        <Button onClick={() => setTumuAcik(true)} disabled={ozet.gorev === 0}>
          <ListChecks size={15} /> Tümünü onayla
        </Button>
      </div>

      <Directory
        items={rows}
        filters={FILTRELER}
        searchPlaceholder="Öğrenci ara…"
        searchLabel="Öğrenci ara"
        searchText={(st) => st.grade}
        rowMeta={(st) => st.grade}
        rowBadge={(st) => (st.pending > 0
          ? <span className={s.rowCount}>{st.pending}</span>
          : <Check size={13} className={s.rowClear} />)}
        onPick={onPick}
        renderCard={(st) => <OgrenciKarti key={st.id} student={st} onPick={onPick} />}
        noMatchTitle="Öğrenci bulunamadı"
        empty={(
          <Card>
            <EmptyState
              icon={<ShieldCheck size={22} />}
              title="Henüz öğrenci yok"
              text="Öğrenciler davet kodunuzla bağlandıkça burada görünür."
            />
          </Card>
        )}
      />

      {tumuAcik && (
        <TumOgrencileriOnay
          ozet={ozet}
          onClose={() => setTumuAcik(false)}
          onDone={() => { setTumuAcik(false); setReloadKey((k) => k + 1); }}
        />
      )}
    </div>
  );
}

/** Bütün öğrencilerin bekleyen görevlerini tek istekte onaylar
 *  (`POST /api/tasks/approve/` → `{all: true}`, kontrat v5.4).
 *
 *  Özeti kendi çekmiyor: rehber listesi bekleyenleri zaten okudu, aynı veriyi
 *  ikinci kez istemek yalnız iki sayının ayrışma ihtimalini doğurur. */
function TumOgrencileriOnay({ ozet, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onayla() {
    setBusy(true);
    setError('');
    try {
      await approveTasks({ all: true });
      onDone();
    } catch {
      setError('Onaylanamadı. Tekrar deneyin.');
      setBusy(false);
    }
  }

  return (
    <OnayPenceresi
      baslik="Tüm öğrencileri onayla"
      ozet={ozet}
      busy={busy}
      error={error}
      onClose={onClose}
      onOnayla={onayla}
      bos="Onay bekleyen görev yok."
      anlatim={(
        <p>
          <strong>{ozet.ogrenci} öğrencinin</strong> bugüne kadarki{' '}
          <strong>{ozet.gorev} görevi</strong> onaylanacak — {ozet.gun} güne
          yayılmış, en eskisi {gunEtiketi(ozet.enEski)}. İleri tarihli görevler
          onaylanmaz.
        </p>
      )}
      not="Geri almak için öğrenciyi açıp görev kutusuna tıklayın."
    />
  );
}

function OgrenciKarti({ student, onPick }) {
  const bekliyor = student.pending > 0;
  return (
    <Card pad={false} className={`${s.card} ${bekliyor ? s.cardPending : s.cardClear}`}>
      <button
        type="button"
        className={s.cardBtn}
        onClick={() => onPick(student)}
        aria-label={`${student.name} — ${bekliyor ? `${student.pending} görev onay bekliyor` : 'onay bekleyen görev yok'}`}
      >
        <Avatar name={student.name} color={student.color} size="md" />
        <span className={s.name}>{student.name}</span>
        <span className={s.grade}>{student.grade}</span>
        {bekliyor
          ? <span className={s.pendingPill}>{student.pending} görev bekliyor</span>
          : <span className={s.clearPill}><Check size={12} /> Güncel</span>}
      </button>
    </Card>
  );
}

/* ---------------- 2) Haftalık görünüm ---------------- */

/* Gün ve ay adları açık yazılıyor (kullanıcı isteği, 1 Ocak 2027): yedi sütuna
   yer var, "Pzt 7 Eyl" gibi kısaltmalara gerek yok. */
const GUNLER = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Verilen ISO günün içinde bulunduğu haftanın Pazartesi'si. */
function haftaBasi(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const gun = new Date(y, m - 1, d).getDay();      // 0 = Pazar
  return addDays(iso, -((gun + 6) % 7));
}

const gunEtiketi = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${AYLAR[m - 1]}`;
};

/** "7 – 13 Eylül 2026" · ay ya da yıl değişiyorsa iki yanı da yazar. */
function haftaAraligi(basIso, sonIso) {
  const [by, bm, bd] = basIso.split('-').map(Number);
  const [sy, sm, sd] = sonIso.split('-').map(Number);
  if (by !== sy) return `${bd} ${AYLAR[bm - 1]} ${by} – ${sd} ${AYLAR[sm - 1]} ${sy}`;
  if (bm !== sm) return `${bd} ${AYLAR[bm - 1]} – ${sd} ${AYLAR[sm - 1]} ${sy}`;
  return `${bd} – ${sd} ${AYLAR[sm - 1]} ${sy}`;
}

/** İstatistik satırı için kısa aralık: "7 – 13 Eyl". */
function kisaAralik(basIso, sonIso) {
  const [, bm, bd] = basIso.split('-').map(Number);
  const [, sm, sd] = sonIso.split('-').map(Number);
  const kisa = (i) => AYLAR[i - 1].slice(0, 3);
  return bm === sm ? `${bd} – ${sd} ${kisa(sm)}` : `${bd} ${kisa(bm)} – ${sd} ${kisa(sm)}`;
}

function HaftaGorunumu({ student, onBack }) {
  const [week, setWeek] = useState(() => haftaBasi(today()));
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [topluAcik, setTopluAcik] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    setData(null);
    return listTasksInRange(student.id, { from: week, to: addDays(week, 6) })
      .then(setData)
      .catch(() => setFailed(true));
  }, [student.id, week]);

  useEffect(() => { load(); }, [load]);

  const gunler = useMemo(() => {
    const byDate = new Map();
    (data?.tasks ?? []).forEach((t) => {
      if (!byDate.has(t.date)) byDate.set(t.date, []);
      byDate.get(t.date).push(t);
    });
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(week, i);
      return { iso, short: GUNLER[i], label: gunEtiketi(iso), tasks: byDate.get(iso) ?? [] };
    });
  }, [data, week]);

  const bekleyen = useMemo(
    () => (data?.tasks ?? []).filter((t) => !t.isApproved),
    [data]
  );
  const bugun = today();

  /** Tek bir görevin onayını çevirir — tahtadaki tamamlama döngüsüyle aynı
   *  mantık: öğeye tıkla, durumu değişsin, sunucu doğrulasın. */
  async function toggle(task) {
    setBusy(true); setError('');
    try {
      const govde = { tasks: [task.id] };
      if (task.isApproved) await unapproveTasks(govde);
      else await approveTasks(govde);
      await load();
    } catch {
      setError('İşlem kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  /** Haftanın bekleyenlerini onaylar. Düğme "Bu haftayı onayla" der ama
   *  **ileri tarihli görev onaylanmaz**: onay yapılmış işin teyididir
   *  (kontrat v5.1). Geçmiş haftalarda ikisi zaten aynı şey; içinde
   *  bulunulan haftada yalnız bugüne kadarki görevler onaylanır ve düğmedeki
   *  sayı kaçının onaylanacağını söyler. */
  async function approveWeek() {
    const hedef = bekleyen.filter((t) => t.date <= bugun).map((t) => t.id);
    if (!hedef.length) return;
    setBusy(true); setError('');
    try {
      await approveTasks({ tasks: hedef });
      await load();
    } catch {
      setError('Onaylanamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  const onaylanabilir = bekleyen.filter((t) => t.date <= bugun).length;

  return (
    <div className={s.page}>
      {/* Üst şerit iki satır (kullanıcı isteği, 1 Ocak 2027): önce geri dönüş,
          altında kimin hangi haftasına bakıldığı. Ad ve tarih büyütüldü —
          ekranın "neredeyim" bilgisi bu iki satırda. */}
      <div className={s.weekBar}>
        <Button variant="soft" size="sm" className={s.backBtn} onClick={onBack}>
          <ArrowLeft size={15} /> Öğrenciler
        </Button>

        <div className={s.weekHead}>
          <div className={s.weekWho}>
            <Avatar name={student.name} color={student.color} size="md" />
            <div className={s.weekWhoText}>
              <span className={s.weekName}>{student.name}</span>
              <div className={s.weekNav}>
                <Button
                  variant="soft"
                  size="sm"
                  iconOnly
                  aria-label="Önceki hafta"
                  onClick={() => setWeek(addDays(week, -7))}
                >
                  <ChevronLeft size={16} />
                </Button>
                <span className={s.weekRange}>{haftaAraligi(week, addDays(week, 6))}</span>
                <Button
                  variant="soft"
                  size="sm"
                  iconOnly
                  aria-label="Sonraki hafta"
                  onClick={() => setWeek(addDays(week, 7))}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          </div>

          <div className={s.weekActions}>
            {error && <span className={s.error}>{error}</span>}
            <Button variant="soft" disabled={busy} onClick={() => setTopluAcik(true)}>
              <ListChecks size={15} /> Bekleyen hepsini onayla
            </Button>
            <Button disabled={busy || !onaylanabilir} onClick={approveWeek}>
              <CheckCheck size={15} /> Bu haftayı onayla
              {onaylanabilir ? ` (${onaylanabilir})` : ''}
            </Button>
          </div>
        </div>
      </div>

      {failed && <LoadError onRetry={load} />}
      {!failed && data === null && <Card><div className={s.center}><Spinner /></div></Card>}

      {!failed && data !== null && (
        <div className={s.week}>
          {gunler.map((g) => (
            <div
              key={g.iso}
              className={`${s.day} ${g.iso === bugun ? s.dayToday : ''}`}
            >
              <span className={s.dayHead}>
                {g.short}
                <span className={s.dayDate}>{g.label}</span>
              </span>
              {g.tasks.length === 0
                ? <span className={s.dayEmpty}>—</span>
                : g.tasks.map((t) => (
                  <GorevKutusu key={t.id} task={t} busy={busy} onToggle={toggle} />
                ))}
            </div>
          ))}
        </div>
      )}

      <HaftaIstatistikleri studentId={student.id} week={week} onPick={setWeek} />

      {topluAcik && (
        <TopluOnay
          student={student}
          onClose={() => setTopluAcik(false)}
          onDone={() => { setTopluAcik(false); load(); }}
        />
      )}
    </div>
  );
}

/** Öğrencinin **bütün** bekleyen görevlerini tek seferde onaylar
 *  (`POST /api/tasks/approve/` → `{student}`; `until` verilmediği için sunucu
 *  bugünü alır, ileri tarihli görev onaylanmaz).
 *
 *  Onayın üç sonucu var ve ikisi geri alınması zahmetli olduğu için işlem
 *  uyarıyla soruluyor: onaylı göreve öğrenci artık yazamaz, veli onaylı
 *  görevleri görür ve uzun vadeli uyum ortalaması yalnız onaylı haftalardan
 *  kurulur — bakılmadan onaylanan hafta istatistiği bozar. */
function TopluOnay({ student, onClose, onDone }) {
  const [ozet, setOzet] = useState(null);      // null = yükleniyor
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    listPendingApproval(student.id)
      .then((gruplar) => {
        if (!alive) return;
        const gunler = gruplar.map((g) => g.date).sort();
        setOzet({
          gorev: gruplar.reduce((n, g) => n + g.tasks.length, 0),
          gun: gunler.length,
          enEski: gunler[0] ?? null,
        });
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [student.id]);

  async function onayla() {
    setBusy(true);
    setError('');
    try {
      await approveTasks({ student: student.id });
      onDone();
    } catch {
      setError('Onaylanamadı. Tekrar deneyin.');
      setBusy(false);
    }
  }

  return (
    <OnayPenceresi
      baslik="Bekleyen hepsini onayla"
      ozet={ozet}
      failed={failed}
      busy={busy}
      error={error}
      onClose={onClose}
      onOnayla={onayla}
      bos={<><strong>{student.name}</strong> için onay bekleyen görev yok.</>}
      anlatim={ozet && (
        <p>
          <strong>{student.name}</strong> için bugüne kadarki{' '}
          <strong>{ozet.gorev} görev</strong> onaylanacak — {ozet.gun} güne yayılmış,
          en eskisi {gunEtiketi(ozet.enEski)}. Bu haftanın dışındaki görevler de
          onaylanır; ileri tarihliler onaylanmaz.
        </p>
      )}
      not="Tek tek geri almak için görev kutusuna tıklayın."
    />
  );
}

/** İki toplu onayın ortak penceresi (bir öğrencininki ve bütün öğrenciler).
 *
 *  Sayı ve anlatım çağırandan geliyor; uyarı, düğmeler ve hata burada duruyor:
 *  onayın sonuçları iki yerde de aynı, uyarının iki kopyası zamanla ayrışır. */
function OnayPenceresi({
  baslik, ozet, failed = false, busy, error, onClose, onOnayla, bos, anlatim, not,
}) {
  return (
    <Modal open onClose={() => !busy && onClose()} width={480} labelledBy="toplu-onay-baslik">
      <h2 id="toplu-onay-baslik" className={s.modalTitle}>{baslik}</h2>

      {failed && <p className={s.modalWarn}>Bekleyen görevler okunamadı. Tekrar deneyin.</p>}

      {!failed && ozet === null && <div className={s.center}><Spinner /></div>}

      {!failed && ozet !== null && (
        <div className={s.modalBody}>
          {ozet.gorev === 0 ? <p>{bos}</p> : (
            <>
              {anlatim}
              <p className={s.modalWarn}>
                <AlertTriangle size={15} /> Onaylanan görevi öğrenci artık değiştiremez,
                veli onaylı görevleri görür ve uyum ortalaması yalnız onaylı haftalardan
                kurulur. Bakılmadan onaylanan haftalar istatistiği bozar.
              </p>
              <p className={s.modalNote}>{not}</p>
            </>
          )}

          {error && <p className={s.error}>{error}</p>}

          <div className={s.modalActions}>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              {ozet.gorev === 0 ? 'Kapat' : 'Vazgeç'}
            </Button>
            {ozet.gorev > 0 && (
              <Button onClick={onOnayla} disabled={busy}>
                <CheckCheck size={15} />
                {busy ? 'Onaylanıyor…' : `Evet, ${ozet.gorev} görevi onayla`}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- 3) Haftalık istatistik ---------------- */

/** Öğrencinin hafta hafta çalışma süresi ve uyum yüzdesi.
 *
 *  Veri `GET /api/programs/compliance/` uçundan tek istekle geliyor — hafta
 *  başına ayrı sorgu yok, bu yüzden ekrana yük bindirmiyor. İstek öğrenci
 *  değişince yenileniyor; onay vermek bu sayıları değiştirmiyor (uyum
 *  tamamlamadan çıkar, onaydan değil), o yüzden her onayda tekrar çekilmiyor.
 *
 *  Satıra tıklamak o haftayı yukarıdaki tahtada açar.
 */
const GOSTERILEN_HAFTA = 12;

function HaftaIstatistikleri({ studentId, week, onPick }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    getComplianceHistory(studentId)
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [studentId]);

  // İstatistik ikincil: yüklenemezse onay ekranını bloke etmesin.
  if (failed) return null;
  if (data === null) return <Card><div className={s.center}><Spinner /></div></Card>;

  const haftalar = data.weeks.filter((w) => w.totalMinutes > 0).slice(-GOSTERILEN_HAFTA).reverse();
  if (!haftalar.length) return null;

  return (
    <Card>
      <h3 className={s.statsTitle}>Haftalık çalışma ve uyum</h3>
      <div className={s.statsWrap}>
        <table className={s.stats}>
          <thead>
            <tr>
              <th scope="col">Hafta</th>
              <th scope="col">Çalışma</th>
              <th scope="col" className={s.statsBarCol}>Uyum</th>
            </tr>
          </thead>
          <tbody>
            {haftalar.map((w) => (
              <tr
                key={w.weekStart}
                className={w.weekStart === week ? s.statsRowActive : undefined}
              >
                <th scope="row" className={s.statsWeek}>
                  <button type="button" className={s.statsLink} onClick={() => onPick(w.weekStart)}>
                    {kisaAralik(w.weekStart, w.weekEnd)}
                  </button>
                  {w.isCurrent && <span className={s.statsNote}>bu hafta</span>}
                </th>
                <td className={s.statsHours}>
                  {saatSayisi(w.completedMinutes)}
                  <span className={s.statsNote}>/ {fmtHours(w.totalMinutes)}</span>
                </td>
                <td>
                  <div className={s.statsBar}>
                    <ProgressBar value={w.percent ?? 0} color={uyumRengi(w.percent)} />
                    <span className={s.statsPercent}>
                      {w.percent != null ? `%${w.percent}` : '—'}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** "4,25 saat" → "4,25": aynı hücrede birim bir kez yazılsın. */
const saatSayisi = (min) => fmtHours(min).replace(' saat', '');

const uyumRengi = (p) => (p == null ? 'var(--text-muted)'
  : p >= 80 ? 'var(--success)' : p >= 60 ? 'var(--warning)' : 'var(--danger)');

/* Kutu zemini öğrencinin beyanını taşıyor (kullanıcı isteği, 1 Ocak 2027):
   yaptım yeşil, yarım sarı, yapılmadı kırmızı — hepsi soluk tonda, çünkü
   kutunun içindeki yazı okunur kalmalı ve sol kenardaki ders rengi
   boğulmamalı. */
const DURUM = {
  done: { Icon: Check, label: 'Yaptım', cls: 'done', box: 'taskDone' },
  half: { Icon: CircleDashed, label: 'Yarım', cls: 'half', box: 'taskHalf' },
  none: { Icon: Circle, label: 'Yapılmadı', cls: 'none', box: 'taskNone' },
};

function GorevKutusu({ task, busy, onToggle }) {
  const d = DURUM[task.completion] ?? DURUM.none;
  const label = blockLabel(task);
  /* Kutu sabit boyda ve metin kırpılıyor; tamamı baloncukta dursun. */
  const balon = [
    label,
    task.title,
    [d.label, task.typeName, task.durationMin ? `${task.durationMin} dk` : null]
      .filter(Boolean).join(' · '),
    task.note,
    task.isApproved ? 'Onaylı — tıkla, onayı geri al' : 'Tıkla, onayla',
  ].filter(Boolean).join('\n');
  return (
    <button
      type="button"
      className={`${s.task} ${s[d.box]} ${task.isApproved ? s.taskApproved : ''}`}
      style={{ borderLeftColor: blockColor(task) }}
      disabled={busy}
      onClick={() => onToggle(task)}
      title={balon}
    >
      {/* Onay damgası: kâğıt damgası gibi çapraz, içeriğin üstünde.
          Metin `title`da tam hâliyle durduğu için damga okumayı kesmiyor. */}
      {task.isApproved && <span className={s.stamp} aria-hidden="true">Onaylandı</span>}

      <span className={s.taskHead}>
        <span className={s.taskLabel}>{label}</span>
      </span>
      {task.title && <span className={s.taskTopic}>{task.title}</span>}
      <span className={s.taskMeta}>
        <span className={`${s.state} ${s[d.cls]}`}><d.Icon size={11} /> {d.label}</span>
        {[task.typeName, task.durationMin ? `${task.durationMin} dk` : null]
          .filter(Boolean).join(' · ')}
      </span>
      {task.note && <span className={s.taskNote}>{task.note}</span>}
    </button>
  );
}
