import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Copy, Check } from 'lucide-react';
import {
  Card, Avatar, Badge, EmptyState, Spinner, Button, LoadError,
} from '../components/ui';
import Directory from '../components/directory/Directory';
import { trendMeta } from '../components/dashboard/trend';
import { listStudents } from '../api/students';
import { listAppointments } from '../api/appointments';
import { useAuth } from '../context/AuthContext';
import s from './Ogrenciler.module.css';

/** Sol sütundaki kategori süzgeçleri. İlk seçenek her zaman "Tümü"dür ve
 *  süzgeci kapatır (`test` yok). Alan yalnız 11 ve üzerinde dolu; 9/10'da
 *  boş olduğu için "Alan" süzgeci onları eler. */
const FILTRELER = [
  {
    key: 'sinif',
    label: 'Sınıf',
    options: [
      { value: 'all', label: 'Tümü' },
      { value: '9', label: '9', test: (st) => st.gradeCode === '9' },
      { value: '10', label: '10', test: (st) => st.gradeCode === '10' },
      { value: '11', label: '11', test: (st) => st.gradeCode === '11' },
      { value: '12', label: '12', test: (st) => st.gradeCode === '12' },
      { value: 'mezun', label: 'Mezun', test: (st) => st.gradeCode === 'mezun' },
    ],
  },
  {
    key: 'alan',
    label: 'Alan',
    options: [
      { value: 'all', label: 'Tümü' },
      { value: 'say', label: 'Sayısal', test: (st) => st.study_field === 'say' },
      { value: 'ea', label: 'Eşit Ağırlık', test: (st) => st.study_field === 'ea' },
      { value: 'soz', label: 'Sözel', test: (st) => st.study_field === 'soz' },
    ],
  },
  {
    key: 'toplanti',
    label: 'Toplantı',
    options: [
      { value: 'all', label: 'Tümü' },
      { value: 'var', label: 'Planlı', test: (st) => !!st.nextMeeting },
      { value: 'yok', label: 'Planı yok', test: (st) => !st.nextMeeting },
    ],
  },
];

const FIELD_LABEL = { say: 'Sayısal', ea: 'Eşit Ağırlık', soz: 'Sözel' };

const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const pad2 = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtMeeting = (a) => { const [y, m, d] = a.date.split('-').map(Number); return `${d} ${MONTHS_SHORT[m - 1]} ${y}, ${a.time}`; };

export default function Ogrenciler() {
  const navigate = useNavigate();
  const [students, setStudents] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    // Öğrencileri çek + takvimden her öğrencinin son/sonraki toplantısını türet.
    Promise.all([listStudents(), listAppointments()]).then(([sts, appts]) => {
      if (!alive) return;
      const today = todayIso();
      const byStudent = {};
      appts.forEach((a) => {
        if (!a.studentId) return;
        (byStudent[a.studentId] ||= []).push(a);
      });
      const enriched = sts.map((st) => {
        const evs = (byStudent[st.id] || []).slice()
          .sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`));
        const future = evs.filter((e) => e.date >= today);
        const past = evs.filter((e) => e.date < today);
        return {
          ...st,
          nextMeeting: future[0] ? fmtMeeting(future[0]) : null,
          lastMeeting: past.length ? fmtMeeting(past[past.length - 1]) : null,
        };
      });
      setStudents(enriched);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [reloadKey]);

  // Hata muhafızı spinner'dan ÖNCE: aksi hâlde istek patladığında `students`
  // sonsuza kadar `null` kalıyor ve ekran sonsuz spinner'a dönüyordu.
  if (failed) {
    return (
      <LoadError
        title="Öğrenciler yüklenemedi"
        onRetry={() => { setStudents(null); setReloadKey((k) => k + 1); }}
      />
    );
  }

  if (!students) {
    return <div style={{ display: 'grid', placeItems: 'center', padding: 60 }}><Spinner size={24} /></div>;
  }

  return (
    <div className={s.page}>
      <InviteCodeCard />

      <Directory
        items={students}
        filters={FILTRELER}
        searchPlaceholder="Öğrenci ara..."
        searchLabel="Öğrenci ara"
        searchText={(st) => [st.grade, FIELD_LABEL[st.study_field]]}
        rowMeta={(st) => [st.grade, FIELD_LABEL[st.study_field]].filter(Boolean).join(' · ')}
        onPick={(st) => navigate(`/ogrenciler/${st.id}`)}
        renderCard={(st) => <StudentCard key={st.id} student={st} />}
        noMatchTitle="Öğrenci bulunamadı"
        empty={(
          <Card>
            <EmptyState
              title="Henüz öğrenci yok"
              text="Öğrenciler davet kodunuzla bağlandıkça burada görünür."
            />
          </Card>
        )}
      />
    </div>
  );
}

/** Rehberin davet kodu. Öğrenci mobil uygulamada bu kodu girerek rehbere bağlanır.
 *  Kod hesap açılırken bir kez üretilir ve değişmez (`/auth/me/` → profile). */
function InviteCodeCard() {
  const { user } = useAuth();
  const code = user?.profile?.invite_code;
  const [copied, setCopied] = useState(false);

  if (!code) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Pano izni yoksa kullanıcı kodu elle okuyabilir; sessizce geç.
    }
  }

  return (
    <Card className={s.inviteCard}>
      <div className={s.inviteText}>
        <p className={s.inviteLabel}>Davet Kodun</p>
      </div>
      <div className={s.inviteActions}>
        <code className={s.inviteCode}>{code}</code>
        <Button variant="soft" size="sm" onClick={copy} aria-label="Davet kodunu kopyala">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Kopyalandı' : 'Kopyala'}
        </Button>
      </div>
    </Card>
  );
}

/** Öğrenci kartı: ızgarada kare. Kartın tamamı tıklanabilir, detay sayfasına gider. */
function StudentCard({ student }) {
  const navigate = useNavigate();
  const t = trendMeta(student.trend);

  return (
    <Card pad={false} className={s.card}>
      <button
        type="button"
        className={s.cardBtn}
        onClick={() => navigate(`/ogrenciler/${student.id}`)}
        aria-label={`${student.name} — öğrenci detayı`}
      >
        <Avatar name={student.name} color={student.color} size="md" />
        <span className={s.name}>{student.name}</span>
        <span className={s.grade}>{student.grade}</span>

        <span className={s.stats}>
          <span className={s.netPill}>
            {student.lastNet != null ? `${student.lastNet} net` : 'Deneme yok'}
          </span>
          <Badge tone={t.tone}><t.Icon size={12} /></Badge>
        </span>

        <span className={s.meeting}>
          <CalendarDays size={13} />
          {student.nextMeeting ?? 'Planlı toplantı yok'}
        </span>
      </button>
    </Card>
  );
}
