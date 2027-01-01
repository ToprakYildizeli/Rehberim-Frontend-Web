import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, CalendarClock, CalendarPlus, ChevronRight, Gauge, LineChart, BarChart3,
} from 'lucide-react';
import {
  Card, CardHeader, Avatar, PillGroup, Select, EmptyState, Spinner,
} from '../components/ui';
import { getDashboard, NET_MAX } from '../api/dashboard';
import s from './Panel.module.css';

/**
 * Rehber panosu — 1 Ocak 2027'de sadeleştirildi (kullanıcı isteği).
 *
 * Dört bölüm kaldı: özet kutuları · bugünkü görüşmeler · **tek** öğrencinin net
 * grafiği · iki öğrenciyi karşılaştırma kutusu. Kalkanlar: program gerekenler
 * listesi, net değişimi, program uyumu sıralaması, konu takibi ve ders/alan
 * kırılımlı eski kıyaslama. Gerekçe: panel altmış öğrencide ağırdı ve
 * listelerin çoğu aynı bilgiyi başka sıradan tekrar ediyordu.
 *
 * Net grafiğinde **tek seçim** var. Çok çizgili hâlde altmış çizgi okunmuyordu;
 * iki öğrenciyi yan yana görmek isteyen karşılaştırma kutusunu kullanıyor.
 */

const NET_TYPES = [
  { value: 'tyt', label: '1. Aşama' },
  { value: 'ayt', label: '2. Aşama' },
];

const MONTH_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

const pad2 = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/** `2026-09-08` → `8 Eyl` */
function trDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

const complianceColor = (c) => (c >= 80 ? 'var(--success)' : c >= 60 ? 'var(--warning)' : 'var(--danger)');

export default function Panel() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [netType, setNetType] = useState('tyt');   // grafik: 1. / 2. aşama
  const [chartId, setChartId] = useState(null);    // grafikte gösterilen TEK öğrenci
  const [cmpA, setCmpA] = useState('');            // karşılaştırmanın iki tarafı
  const [cmpB, setCmpB] = useState('');

  useEffect(() => {
    let alive = true;
    getDashboard()
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setData({ error: true }); });
    return () => { alive = false; };
  }, []);

  const ogrenciler = useMemo(
    () => (data?.students ?? []).slice().sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [data]
  );

  if (!data) return <div className={s.center}><Spinner size={24} /></div>;
  if (data.error) return <EmptyState title="Panel yüklenemedi" text="Sayfayı yenileyin." />;

  const { kpis, bugunkuGorusmeler, netSeries, prefs } = data;
  const seri = netSeries[netType] || [];
  /* Varsayılan: en çok denemesi olan öğrenci. Grafiği boş açmak, ekranın
     yarısını "öğrenci seçin" yazısına ayırmak demekti. */
  const varsayilan = seri.length
    ? seri.reduce((a, b) => (b.points.length > a.points.length ? b : a)).id
    : null;
  /* Seçili öğrencinin o türde denemesi olmayabilir (1. aşamadan 2. aşamaya
     geçince). O durumda varsayılana düşülür; yoksa grafiğin yerinde
     "deneme girilmiş öğrenci yok" yazardı — oysa başkalarının denemesi var. */
  const secili = seri.find((x) => x.id === chartId)
    ?? seri.find((x) => x.id === varsayilan)
    ?? null;

  const a = ogrenciler.find((x) => String(x.id) === cmpA) ?? null;
  const b = ogrenciler.find((x) => String(x.id) === cmpB) ?? null;

  return (
    <div className={s.page}>
      {/* ── Özet kutuları ── */}
      {prefs.show_kpis && (
        <div className={s.kpiRow}>
          <KpiCard icon={<Users size={18} />} value={kpis.count} label="Öğrenci" tone="accent" />
          <KpiCard
            icon={<CalendarPlus size={18} />}
            value={kpis.withoutProgram}
            label="Bu hafta programsız"
            tone={kpis.withoutProgram ? 'danger' : 'success'}
          />
          <KpiCard
            icon={<Gauge size={18} />}
            value={kpis.tytAvg ?? '—'}
            label="1. Aşama ort. net"
            hint={kpis.tytExamCount ? `${kpis.tytExamCount} deneme` : null}
            tone="cyan"
          />
          <KpiCard
            icon={<Gauge size={18} />}
            value={kpis.aytAvg ?? '—'}
            label="2. Aşama ort. net"
            hint={kpis.aytExamCount ? `${kpis.aytExamCount} deneme` : null}
            tone="violet"
          />
        </div>
      )}

      {/* ── Bugünkü görüşmeler ── */}
      {prefs.show_upcoming && (
        <Card>
          <CardHeader
            title="Bugünkü Görüşmeler"
            actions={<span className={s.countBadge}>{bugunkuGorusmeler.length}</span>}
          />
          {bugunkuGorusmeler.length === 0 ? (
            <EmptyState icon={<CalendarClock size={20} />} text="Bugün görüşme yok." />
          ) : (
            <div className={s.list}>
              {bugunkuGorusmeler.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={s.row}
                  onClick={() => (g.studentId ? navigate(`/ogrenciler/${g.studentId}`) : navigate('/takvim'))}
                >
                  <span className={s.timeChip}>{g.time || '—'}</span>
                  {g.student
                    ? <Avatar name={g.student.name} color={g.student.color} size="sm" />
                    : null}
                  <span className={s.rowMain}>
                    <span className={s.rowName}>{g.student?.name || 'Kişisel'}</span>
                    <span className={s.rowSub}>{g.category}</span>
                  </span>
                  <ChevronRight size={16} className={s.rowChevron} />
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* ── Net grafiği: tek öğrenci ── */}
      {prefs.show_net_chart && (
        <Card>
          <div className={s.cmpHead}>
            <h2 className={s.cmpTitle}><LineChart size={16} /> Öğrenci Net Grafiği</h2>
            <div className={s.cmpControls}>
              <Select
                className={s.dimSelect}
                value={String(secili?.id ?? '')}
                onChange={(e) => setChartId(Number(e.target.value))}
                aria-label="Grafikteki öğrenci"
              >
                {seri.length === 0 && <option value="">Deneme girilmiş öğrenci yok</option>}
                {[...seri]
                  .sort((x, y) => x.name.localeCompare(y.name, 'tr'))
                  .map((se) => (
                    <option key={se.id} value={se.id}>
                      {se.name} ({se.points.length})
                    </option>
                  ))}
              </Select>
              <PillGroup options={NET_TYPES} value={netType} onChange={setNetType} />
            </div>
          </div>
          {secili
            ? <NetChart series={secili} range={netSeries.range} />
            : (
              <EmptyState
                icon={<LineChart size={20} />}
                text={netType === 'tyt'
                  ? '1. aşama denemesi girilmiş öğrenci yok.'
                  : '2. aşama denemesi girilmiş öğrenci yok.'}
              />
            )}
        </Card>
      )}

      {/* ── Karşılaştırma: iki öğrenci, ölçütler alt alta ── */}
      {prefs.show_comparison && (
        <Card>
          <div className={s.cmpHead}>
            <h2 className={s.cmpTitle}><BarChart3 size={16} /> Karşılaştır</h2>
            <div className={s.cmpControls}>
              <Select
                className={s.dimSelect}
                value={cmpA}
                onChange={(e) => setCmpA(e.target.value)}
                aria-label="Birinci öğrenci"
              >
                <option value="">Birinci öğrenci</option>
                {ogrenciler.map((st) => (
                  <option key={st.id} value={st.id} disabled={String(st.id) === cmpB}>
                    {st.name}
                  </option>
                ))}
              </Select>
              <Select
                className={s.dimSelect}
                value={cmpB}
                onChange={(e) => setCmpB(e.target.value)}
                aria-label="İkinci öğrenci"
              >
                <option value="">İkinci öğrenci</option>
                {ogrenciler.map((st) => (
                  <option key={st.id} value={st.id} disabled={String(st.id) === cmpA}>
                    {st.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {!a || !b ? (
            <EmptyState icon={<BarChart3 size={20} />} text="Karşılaştırmak için iki öğrenci seçin." />
          ) : (
            <div className={s.cmpBody}>
              <NetOlcut
                title="1. Aşama neti"
                a={a} b={b}
                last={(st) => st.tytLast} avg={(st) => st.tytAvg}
                max={NET_MAX.tyt}
              />
              <NetOlcut
                title="2. Aşama neti"
                a={a} b={b}
                last={(st) => st.aytLast} avg={(st) => st.aytAvg}
                max={NET_MAX.ayt}
              />
              <TekOlcut
                title="Program uyumu"
                a={a} b={b}
                value={(st) => st.compliance}
                max={100}
                fmt={(v) => `%${v}`}
                renk={complianceColor}
              />
              <TekOlcut
                title="Haftalık çalışma"
                a={a} b={b}
                value={(st) => st.weeklyHours}
                max={Math.max(20, Math.ceil(Math.max(a.weeklyHours, b.weeklyHours)))}
                fmt={(v) => `${String(v).replace('.', ',')} saat`}
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function KpiCard({ icon, value, label, hint, tone }) {
  return (
    <Card pad={false} className={s.kpiCard}>
      <span className={`${s.kpiIcon} ${s[`kpi_${tone}`]}`}>{icon}</span>
      {/* Sayı ve etiket ikonun YANINDA, altında değil: dikey yığın kutuyu
          130px'e çıkarıp sağını boş bırakıyordu. */}
      <span className={s.kpiText}>
        <span className={s.kpiValue}>{value}</span>
        <span className={s.kpiLabel}>{label}</span>
        {hint && <span className={s.kpiHint}>{hint}</span>}
      </span>
    </Card>
  );
}

/* ---------------- Karşılaştırma ölçütleri ---------------- */

/** İki öğrencinin rengi: ad değil **taraf** belirliyor. Avatar rengi alana
 *  bağlı olduğu için iki sayısalcı aynı renkte çıkardı. */
const TARAF = ['var(--accent)', 'var(--violet)'];

/** Net ölçütü: ortalama ile son deneme **iç içe** (kullanıcı isteği).
 *  Açık çubuk ortalama, onun içindeki koyu çubuk son deneme. */
function NetOlcut({ title, a, b, last, avg, max }) {
  const taraflar = [a, b];
  const veriVar = taraflar.some((st) => avg(st) != null || last(st) != null);
  return (
    <section className={s.olcut}>
      <h3 className={s.olcutTitle}>{title}</h3>
      {!veriVar ? (
        <p className={s.olcutBos}>Deneme girilmemiş.</p>
      ) : (
        <div className={s.olcutRows}>
          {taraflar.map((st, i) => {
            const o = avg(st);
            const sn = last(st);
            return (
              <div key={st.id} className={s.olcutRow}>
                <span className={s.olcutWho}>
                  <Avatar name={st.name} color={st.color} size="xs" />
                  <span className={s.olcutName}>{st.name}</span>
                </span>
                <span className={s.track}>
                  <span
                    className={s.barAvg}
                    style={{ width: `${Math.min(100, ((o ?? 0) / max) * 100)}%`, background: TARAF[i] }}
                  />
                  <span
                    className={s.barLast}
                    style={{ width: `${Math.min(100, ((sn ?? 0) / max) * 100)}%`, background: TARAF[i] }}
                  />
                </span>
                <span className={s.olcutVal}>
                  <span className={s.valStrong}>{sn ?? '—'}</span>
                  <span className={s.valSoft}>ort {o ?? '—'}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Tek değerli ölçüt (uyum, çalışma saati). */
function TekOlcut({ title, a, b, value, max, fmt, renk }) {
  const taraflar = [a, b];
  const veriVar = taraflar.some((st) => value(st) != null);
  return (
    <section className={s.olcut}>
      <h3 className={s.olcutTitle}>{title}</h3>
      {!veriVar ? (
        <p className={s.olcutBos}>Veri yok.</p>
      ) : (
        <div className={s.olcutRows}>
          {taraflar.map((st, i) => {
            const v = value(st);
            return (
              <div key={st.id} className={s.olcutRow}>
                <span className={s.olcutWho}>
                  <Avatar name={st.name} color={st.color} size="xs" />
                  <span className={s.olcutName}>{st.name}</span>
                </span>
                <span className={s.track}>
                  <span
                    className={s.barLast}
                    style={{
                      width: `${Math.min(100, ((v ?? 0) / max) * 100)}%`,
                      background: renk && v != null ? renk(v) : TARAF[i],
                    }}
                  />
                </span>
                <span className={s.olcutVal}>
                  <span className={s.valStrong}>{v == null ? '—' : fmt(v)}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------------- Net grafiği ---------------- */

/** `YYYY-MM-DD` → gün sayısı (UTC, saat farkından etkilenmesin). */
const dayNum = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

/** Eksende gösterilecek ay başları — yalnız aralığın İÇİNE düşenler.
 *
 *  Aralık ayın ortasında başlayabiliyor (ilk deneme 26 Haziran gibi); o ayın
 *  1'i grafiğin solunda kalır ve etiket dışarı taşardı. */
function monthTicks(startIso, endIso) {
  const [sy, sm] = startIso.split('-').map(Number);
  const start = dayNum(startIso);
  const end = dayNum(endIso);
  const ticks = [];
  let y = sy; let m = sm;
  for (let i = 0; i < 24; i += 1) {
    const iso = `${y}-${String(m).padStart(2, '0')}-01`;
    const at = dayNum(iso);
    if (at > end) break;
    if (at >= start) ticks.push({ iso, label: MONTH_SHORT[m - 1] });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return ticks;
}

/** Tek öğrencinin net grafiği (SVG, tek eksen).
 *
 *  Yatay eksen **tarih**tir, deneme sırası değil: aralar gerçek zaman kadar.
 *  Büyük viewBox + non-scaling-stroke → çizgi ve nokta ekranda ince ve net kalır. */
function NetChart({ series, range }) {
  const W = 760; const H = 300; const padL = 42; const padR = 20; const padT = 18; const padB = 38;

  const x0 = dayNum(range.start);
  const x1 = Math.max(dayNum(range.end), x0 + 1);
  const nets = series.points.map((p) => p.net);
  const lo = Math.min(...nets); const hi = Math.max(...nets);
  const min = Math.floor(lo - (hi - lo || 4) * 0.15);
  const max = Math.ceil(hi + (hi - lo || 4) * 0.15);
  const xs = (iso) => padL + ((dayNum(iso) - x0) / (x1 - x0)) * (W - padL - padR);
  const ys = (v) => padT + (1 - (v - min) / ((max - min) || 1)) * (H - padT - padB);
  const grids = [min, Math.round((min + max) / 2), max];
  const ticks = monthTicks(range.start, range.end);
  const bugun = todayIso();
  const line = series.points
    .map((p, i) => `${i ? 'L' : 'M'}${xs(p.date).toFixed(1)},${ys(p.net).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      className={s.trendSvg}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMinYMid meet"
      role="img"
      aria-label={`${series.name} net grafiği, ${series.points.length} deneme`}
    >
      {grids.map((g) => (
        <g key={g}>
          <line x1={padL} y1={ys(g)} x2={W - padR} y2={ys(g)} className={s.grid} vectorEffect="non-scaling-stroke" />
          <text x={padL - 8} y={ys(g) + 4} className={s.axisTxt} textAnchor="end">{g}</text>
        </g>
      ))}
      {ticks.map((t) => (
        <text key={t.iso} x={xs(t.iso)} y={H - 12} className={s.axisTxt} textAnchor="middle">{t.label}</text>
      ))}
      <path
        d={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {series.points.map((p) => (
        <circle
          key={`${p.date}-${p.label}`}
          cx={xs(p.date)} cy={ys(p.net)} r="3.5"
          fill="var(--bg-card)" stroke="var(--accent)" strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        >
          <title>{p.label || 'Deneme'} ({trDate(p.date)}{p.date === bugun ? ', bugün' : ''}): {p.net} net</title>
        </circle>
      ))}
    </svg>
  );
}
