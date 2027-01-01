import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import {
  Card, Button, Avatar, Field, Input, Select, EmptyState, Spinner, LoadError,
} from '../components/ui';
import WheelPicker from '../components/ui/WheelPicker';
import { listAppointments, createAppointment, deleteAppointment } from '../api/appointments';
import { listStudents } from '../api/students';
import s from './Takvim.module.css';

const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

/** Local YYYY-MM-DD — avoids the UTC shift that toISOString() introduces. */
const toKey = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Monday-first offset for the 1st of the month. */
const leadingBlanks = (y, m) => (new Date(y, m, 1).getDay() + 6) % 7;

/** Bir gün hücresine sığan etkinlik kutusu sayısı; fazlası "+N daha" olur.
 *  Hücre yüksekliği buna göre sabitlendiği için ikisi birlikte değişmeli
 *  (bkz. `.cell` min-height, Takvim.module.css). */
const CHIPS_PER_CELL = 2;
const catColor = (c) =>
  (c === 'Görüşme' ? 'var(--violet)' : c === 'Deneme' ? 'var(--warning)' : 'var(--accent)');

const TODAY = new Date();
const pad2 = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// 24-saat formatında saat (00–23) / dakika seçenekleri (AM/PM yok)
const HOUR_OPTS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MIN_OPTS = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

export default function Takvim() {
  // Etkinlikler backend'den geliyor; takvimi içinde bulunduğumuz ay/günde aç.
  const [cursor, setCursor] = useState({ year: TODAY.getFullYear(), month: TODAY.getMonth() });
  // Seçim **çoklu**: aynı etkinliği birden çok güne bir kerede eklemek için
  // (kullanıcı isteği, 13 Eyl 2026). Dizi, tıklama sırasını koruyor; son
  // tıklanan gün "birincil" sayılır ve ajanda onu gösterir.
  const [selectedDays, setSelectedDays] = useState([isoDate(TODAY)]);
  const selected = selectedDays[selectedDays.length - 1];
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState({ time: '09:00', studentId: '', category: 'Toplantı', note: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    Promise.all([listAppointments(), listStudents()]).then(([ap, st]) => {
      if (!alive) return;
      setItems(ap);
      setStudents(st);
      setForm((f) => ({ ...f, studentId: String(st[0]?.id ?? '') }));
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [reloadKey]);

  /* Randevu ucunda öğrencinin alanı yok; avatar rengi öğrenci listesinden
     okunuyor ki takvimdeki avatar öğrenci kartındakiyle aynı renkte olsun. */
  const renkler = useMemo(
    () => new Map(students.map((st) => [st.id, st.color])),
    [students]
  );
  const ogrenciRengi = (id) => renkler.get(id);

  const byDate = useMemo(() => {
    const map = new Map();
    (items ?? []).forEach((a) => {
      if (!map.has(a.date)) map.set(a.date, []);
      map.get(a.date).push(a);
    });
    map.forEach((list) => list.sort((a, b) => a.time.localeCompare(b.time)));
    return map;
  }, [items]);

  const dayCount = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const blanks = leadingBlanks(cursor.year, cursor.month);
  const todayKey = toKey(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const selectedItems = byDate.get(selected) ?? [];

  function shiftMonth(delta) {
    setCursor(({ year, month }) => {
      const next = month + delta;
      if (next < 0) return { year: year - 1, month: 11 };
      if (next > 11) return { year: year + 1, month: 0 };
      return { year, month: next };
    });
  }

  /** Gün hücresine tıklama: seçime ekler ya da çıkarır.
   *  En az bir gün hep seçili kalır — seçim boşalırsa ajandanın hangi güne
   *  ait olduğu belirsizleşirdi. */
  function toggleDay(key) {
    setSelectedDays((prev) => {
      if (!prev.includes(key)) return [...prev, key];
      if (prev.length === 1) return prev;
      return prev.filter((d) => d !== key);
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.time || selectedDays.length === 0) return;  // öğrenci opsiyonel
    setSaving(true);
    try {
      // Tarih sırasıyla kaydediliyor ki listeye düşen kayıtlar da sıralı olsun.
      const gunler = [...selectedDays].sort();
      const created = await Promise.all(
        gunler.map((date) => createAppointment({ ...form, date })),
      );
      setItems((prev) => [...prev, ...created]);
      setForm((f) => ({ ...f, time: '09:00', note: '' }));
      // Seçim birincil güne iniyor: aynı etkinliği yanlışlıkla ikinci kez
      // hepsine eklemek, çoklu seçimin en olası hatası.
      setSelectedDays([gunler[gunler.length - 1]]);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    await deleteAppointment(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  }

  // Hata muhafızı spinner'dan ÖNCE. Burada iki kat önemli: `byDate` hesabı
  // `items ?? []` kullanıyor, yani muhafız olmasa hoca hata yerine BOŞ bir
  // takvim görür ve "bugün toplantım yok" sanardı. Sessizce yanlış veri
  // göstermek, hata göstermekten kötüdür.
  if (failed) {
    return (
      <LoadError
        title="Takvim yüklenemedi"
        text="Etkinlikler alınamadı. Boş bir takvim göstermemek için yükleme durduruldu; tekrar deneyin."
        onRetry={() => { setItems(null); setReloadKey((k) => k + 1); }}
      />
    );
  }

  if (!items) {
    return <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}><Spinner size={24} /></div>;
  }

  // Ajanda birincil günü gösteriyor; çoklu seçimde kaç gün olduğu başlığın
  // yanındaki rozette yazıyor. Seçili günlerin hepsinin etkinliklerini birden
  // listelemek, hangi kaydın hangi güne ait olduğunu belirsizleştirirdi.
  const selectedLabel = (() => {
    const [y, m, d] = selected.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
  })();

  return (
    <div className={s.page}>
      <Card data-tour="takvim-ay">
        <div className={s.calHead}>
          <h2 className={s.month}>{MONTHS[cursor.month]} {cursor.year}</h2>
          <div className={s.navGroup}>
            <button type="button" className={s.navBtn} onClick={() => shiftMonth(-1)} aria-label="Önceki ay">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className={s.navBtn} onClick={() => shiftMonth(1)} aria-label="Sonraki ay">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className={s.grid}>
          {WEEKDAYS.map((d) => (
            <span className={s.weekday} key={d}>{d}</span>
          ))}

          {Array.from({ length: blanks }, (_, i) => (
            <span className={`${s.cell} ${s.cellEmpty}`} key={`blank-${i}`} />
          ))}

          {Array.from({ length: dayCount }, (_, i) => {
            const day = i + 1;
            const key = toKey(cursor.year, cursor.month, day);
            const dayItems = byDate.get(key) ?? [];
            // Hücreye kaç kutu sığdığı sabit; kalanı sessizce düşmesin diye sayılır.
            const shown = dayItems.slice(0, CHIPS_PER_CELL );
            const hidden = dayItems.length - shown.length;
            return (
              <button
                type="button"
                key={key}
                className={[
                  s.cell,
                  selectedDays.includes(key) ? s.cellSelected : '',
                  key === todayKey ? s.cellToday : '',
                ].join(' ')}
                onClick={() => toggleDay(key)}
                aria-pressed={selectedDays.includes(key)}
                aria-label={`${day} ${MONTHS[cursor.month]}, ${dayItems.length} etkinlik`}
              >
                <span className={s.cellDay}>{day}</span>
                <span className={s.cellEvents}>
                  {shown.map((a) => (
                    <span
                      className={s.chip}
                      key={a.id}
                      style={{ borderLeftColor: catColor(a.category) }}
                      title={`${a.time} ${a.student?.name ?? ''} ${a.category}`.trim()}
                    >
                      {a.time && <span className={s.chipTime}>{a.time}</span>}
                      <span className={s.chipText}>{a.student?.name ?? a.category}</span>
                    </span>
                  ))}
                  {hidden > 0 && <span className={s.chipMore}>+{hidden} daha</span>}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className={s.agendaCard} data-tour="takvim-form">
        <div className={s.agendaHead}>
          <h2 className={s.agendaDate}>{selectedLabel}</h2>
          {selectedDays.length > 1 && (
            <button
              type="button"
              className={s.selectionBadge}
              onClick={() => setSelectedDays([selected])}
              title="Seçimi tek güne indir"
            >
              {selectedDays.length} gün seçili ×
            </button>
          )}
        </div>

        {selectedItems.length === 0 ? (
            <EmptyState text="Bu gün için planlanmış bir etkinlik yok." />
        ) : (
            <div className={s.agendaList}>
              {selectedItems.map((a) => (
                  <div
                      className={s.event}
                      key={a.id}
                      style={{ borderLeftColor: catColor(a.category) }}
                  >
                    <span className={s.eventTime}>{a.time}</span>

                    {a.student && (
                        <Avatar
                            name={a.student.name}
                            color={ogrenciRengi(a.studentId) ?? a.student.color}
                            size="sm"
                        />
                    )}

                    <span className={s.eventBody}>
            <span className={s.eventName} title={a.category}>
              {a.category}
            </span>

            <p className={s.eventNote}>
              {[a.student?.name ?? 'Kişisel', a.note]
                  .filter(Boolean)
                  .join(' · ')}
            </p>
          </span>

                    <button
                        type="button"
                        className={s.eventDelete}
                        onClick={() => handleDelete(a.id)}
                        aria-label={`${a.time} etkinliğini sil`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
              ))}
            </div>
        )}

      <form className={s.form} onSubmit={handleSave}>

          <Field label="Saat">
            <div className={s.timePicker}>
              <WheelPicker
                ariaLabel="Saat"
                options={HOUR_OPTS}
                value={form.time.split(':')[0]}
                onChange={(hh) => setForm((f) => ({ ...f, time: `${hh}:${f.time.split(':')[1]}` }))}
              />
              <span className={s.timeSep}>:</span>
              <WheelPicker
                ariaLabel="Dakika"
                options={MIN_OPTS}
                value={form.time.split(':')[1]}
                onChange={(mm) => setForm((f) => ({ ...f, time: `${f.time.split(':')[0]}:${mm}` }))}
              />
            </div>
          </Field>

          <Field label="Tür">
            <Select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            >
              <option>Toplantı</option>
              <option>Görüşme</option>
              <option>Deneme</option>
              <option>Diğer</option>
            </Select>
          </Field>

          <Field label="Öğrenci">
            <Select
              value={form.studentId}
              onChange={(e) => setForm((f) => ({ ...f, studentId: e.target.value }))}
            >
              <option value="">Kişisel (öğrencisiz)</option>
              {students.map((st) => (
                <option value={st.id} key={st.id}>
                  {st.name} · {st.grade}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Not">
            <Input
              placeholder="Örn. Haftalık değerlendirme"
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </Field>

          <div className={s.formActions}>
            <Button
              variant="ghost"
              onClick={() => setForm((f) => ({ ...f, time: '09:00', note: '' }))}
            >
              İptal
            </Button>
            <Button type="submit" disabled={saving || !form.time}>
              <Plus size={14} />{' '}
              {saving
                ? 'Kaydediliyor…'
                : selectedDays.length > 1
                  ? `${selectedDays.length} güne ekle`
                  : 'Kaydet'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
