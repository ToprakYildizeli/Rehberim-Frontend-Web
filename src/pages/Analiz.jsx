/* Karne — öğrencinin denemeleri, programı, konuları ve hedeflerinden çıkan
 * ders ders rapor. Sayfanın kendisi hesap yapmaz: bütün sayılar, dereceler ve
 * bulgu cümleleri `GET /api/analysis/` yanıtından geliyor (api-reference
 * §5.11). Eşikler ve ağırlıklar sunucuda tek yerde dursun diye böyle.
 *
 * Kenar çubuğunda kendi sayfası (kullanıcı kararı, 2 Ocak 2027): karne
 * öğrenci detayının bir sekmesiydi, ama rehber bunu bir ekran olarak
 * kullanıyor — öğrenci seçiciyle burada duruyor, seçim adrese yazılıyor
 * (`/analiz?ogrenci=7`) ki görüşme öncesi bağlantı paylaşılabilsin.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, AlertCircle, CheckCircle2, Info, Printer, CircleDashed,
} from 'lucide-react';
import {
  Card, Avatar, Select, Button, EmptyState, Spinner, LoadError,
} from '../components/ui';
import { listStudents } from '../api/students';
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

const BULGU_IKON = { kritik: AlertTriangle, dikkat: AlertCircle, iyi: CheckCircle2, bilgi: Info };

/* Derece → renk. Eşikler backend'de; burada yalnız adın karşılığı var. */
const DERECE_CLASS = {
  'çok iyi': 'dereceCokIyi',
  iyi: 'dereceIyi',
  orta: 'dereceOrta',
  zayıf: 'dereceZayif',
  'çok zayıf': 'dereceCokZayif',
};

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
  /* Adreste öğrenci yoksa listenin ilki: rehber sayfaya girdiğinde boş bir
     seçici değil, hazır bir karne görsün. */
  const aktif = useMemo(() => {
    if (!students?.length) return null;
    const bulunan = students.find((x) => String(x.id) === String(secili));
    return bulunan ?? students[0];
  }, [students, secili]);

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

  return (
    <div className={s.page}>
      <div className={s.bar} data-print="hide">
        <Select
          className={s.picker}
          value={aktif?.id ?? ''}
          onChange={(e) => setParams({ ogrenci: e.target.value })}
          aria-label="Öğrenci"
        >
          {students.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </Select>
        <Button variant="soft" onClick={() => window.print()}>
          <Printer size={15} /> Yazdır
        </Button>
      </div>

      {aktif && <Karne student={aktif} key={aktif.id} />}
    </div>
  );
}

function Karne({ student }) {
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
    return <LoadError title="Karne yüklenemedi" onRetry={() => setVersion((v) => v + 1)} />;
  }
  if (!data) return <Card><div className={s.center}><Spinner /></div></Card>;

  const { summary: o, subjects, findings, dataGaps, comment } = data;
  const alanIci = subjects.filter((r) => r.inField);
  const alanDisi = subjects.filter((r) => !r.inField);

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
        {o.grade && (
          <div className={cx(s.genelDerece, s[DERECE_CLASS[o.grade]])}>
            <span className={s.genelPuan}>{o.score}</span>
            <span className={s.genelAd}>{o.grade}</span>
          </div>
        )}
      </Card>

      {comment && (
        <Card className={s.yorum}>
          <p className={s.yorumMetin}>{comment}</p>
        </Card>
      )}

      <Card>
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
            hint={`${o.weakTopics}/${o.topicCount} konu zayıf`} />
          {o.pendingApproval > 0 && (
            <Stat label="Onay bekleyen görev" value={o.pendingApproval} warn />
          )}
        </div>
      </Card>

      <Card>
        <h3 className={s.baslik}>Ders ders</h3>
        {subjects.length === 0 ? (
          <EmptyState
            icon={<CircleDashed size={22} />}
            title="Ders satırı yok"
            text="Deneme, çalışma ya da konu seviyesi girildikçe dersler burada sıralanır."
          />
        ) : (
          <DersTablosu rows={alanIci} extra={alanDisi} />
        )}
      </Card>

      <Card>
        <h3 className={s.baslik}>Bulgular</h3>
        {findings.length === 0 ? (
          <EmptyState
            icon={<CircleDashed size={22} />}
            title="Bulgu yok"
            text="Veri biriktikçe dikkat edilecekler burada listelenir."
          />
        ) : (
          <ul className={s.bulguList}>
            {findings.map((f) => {
              const Icon = BULGU_IKON[f.level] ?? Info;
              return (
                <li key={f.key} className={cx(s.bulgu, s[`bulgu_${f.level}`])}>
                  <Icon className={s.bulguIkon} size={17} aria-hidden="true" />
                  <span className={s.bulguBaslik}>{f.title}</span>
                  <span className={s.bulguAlan}>{ALAN_ETIKET[f.area] ?? ''}</span>
                  <span className={s.bulguDetay}>{f.detail}</span>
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
    </div>
  );
}

/** Karne tablosu. Alan dışı dersler ayrı başlıkta: onlar bulgu üretmiyor,
 *  aynı listede durursa rehber neden uyarı çıkmadığını sorar. */
function DersTablosu({ rows, extra }) {
  return (
    <div className={s.tabloSar}>
      <table className={s.tablo}>
        <thead>
          <tr>
            <th className={s.thAd}>Ders</th>
            <th>Son net</th>
            <th>Ortalama</th>
            <th>Net oranı</th>
            <th>Konu sev.</th>
            <th>Son ay</th>
            <th className={s.thDerece}>Derece</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => <DersSatiri key={r.subject} r={r} />)}
          {extra.length > 0 && (
            <>
              <tr className={s.ayirac}>
                <td colSpan={7}>Alan dışı — bulgu üretilmez</td>
              </tr>
              {extra.map((r) => <DersSatiri key={r.subject} r={r} disi />)}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DersSatiri({ r, disi }) {
  const delta = r.netDelta;
  return (
    <tr className={cx(disi && s.satirDisi)}>
      <td className={s.tdAd}>
        {r.label}
        {r.isSection && <span className={s.bolumRozet}>bölüm</span>}
      </td>
      <td>
        {r.netLast == null ? '—' : (
          <>
            {nf(r.netLast, 2)}
            <span className={s.soru}>/{r.questionCount}</span>
          </>
        )}
      </td>
      <td>
        {r.netAvg == null ? '—' : nf(r.netAvg, 2)}
        {delta != null && delta !== 0 && (
          <span className={cx(s.delta, delta > 0 ? s.deltaArti : s.deltaEksi)}>
            {delta > 0 ? '▲' : '▼'} {nf(Math.abs(delta), 2)}
          </span>
        )}
      </td>
      <td>{r.netRatio == null ? '—' : `%${Math.round(r.netRatio * 100)}`}</td>
      <td>
        {r.topicAvg == null ? '—' : nf(r.topicAvg, 2)}
        {r.topicWeak > 0 && <span className={s.zayifKonu}>{r.topicWeak} zayıf</span>}
      </td>
      <td>{fmtHours(r.studyMinutes)}</td>
      <td className={s.tdDerece}>
        {r.grade
          ? <span className={cx(s.derece, s[DERECE_CLASS[r.grade]])}>{r.grade}</span>
          : '—'}
      </td>
    </tr>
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
