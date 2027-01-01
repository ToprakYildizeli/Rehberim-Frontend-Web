import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Check } from 'lucide-react';
import {
  Card, Avatar, EmptyState, Spinner, Button, LoadError,
} from '../components/ui';
import Directory from '../components/directory/Directory';
import { listStudents } from '../api/students';
import { useAuth } from '../context/AuthContext';
import s from './Ogrenciler.module.css';

/** Sol sütundaki kategori süzgeçleri (açılır liste). İlk seçenek her zaman
 *  "Tümü"dür ve süzgeci kapatır (`test` yok). Alan yalnız 11 ve üzerinde dolu;
 *  9/10'da boş olduğu için "Alan" süzgeci onları eler. */
const FILTRELER = [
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
];

const FIELD_LABEL = { say: 'Sayısal', ea: 'Eşit Ağırlık', soz: 'Sözel' };

export default function Ogrenciler() {
  const navigate = useNavigate();
  const [students, setStudents] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    listStudents()
      .then((sts) => { if (alive) setStudents(sts); })
      .catch(() => { if (alive) setFailed(true); });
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
    <Card className={s.inviteCard} data-tour="davet-kodu">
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

/** Öğrenci kartı: ızgarada kare. Kartın tamamı tıklanabilir, detay sayfasına gider.
 *
 *  Kartta yalnız **kimlik** var (kullanıcı isteği, 1 Ocak 2027): fotoğraf, ad,
 *  sınıf, alan. Net/trend/toplantı satırları kalktı — çoğu öğrencide "Deneme
 *  yok · Planlı toplantı yok" yazıyordu, yani kalabalık bilgi taşımıyordu.
 *  Avatarın rengi alanı söylüyor (mavi sayısal · sarı eşit ağırlık · turuncu
 *  sözel · gri alan yok).
 */
function StudentCard({ student }) {
  const navigate = useNavigate();
  const alan = FIELD_LABEL[student.study_field];

  return (
    <Card pad={false} className={s.card}>
      <button
        type="button"
        className={s.cardBtn}
        onClick={() => navigate(`/ogrenciler/${student.id}`)}
        aria-label={`${student.name} — öğrenci detayı`}
      >
        <Avatar name={student.name} color={student.color} size="lg" />
        <span className={s.name} title={student.name}>{student.name}</span>
        <span className={s.grade}>{student.grade}</span>
        {alan && <span className={s.field}>{alan}</span>}
      </button>
    </Card>
  );
}
