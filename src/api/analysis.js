/* Öğrenci karnesi — `GET /api/analysis/?student=<id>` (api-reference §5.11).
   Karneyi üreten kural motoru **backend'de** (`Rehberim/analysis.py`); burada
   yalnız alan adları ekranın beklediği şekle çevriliyor.

   Sıra ve cümleler sunucudan geldiği gibi kullanılır: bulgular kritikten
   bilgiye sıralı, ders satırları alan içi → kapsam → ad sırasında geliyor ve
   sayı biçimlendirmesi (ondalık virgül) orada yapılıyor. Arayüz yeniden
   sıralamaya kalkarsa iki yerde iki farklı öncelik olur. */
import api from './client';

/** Bulgunun hangi veriden çıktığı — satırın sağındaki etiket. */
export const ALAN_ETIKET = {
  deneme: 'Deneme',
  program: 'Program',
  konu: 'Konu',
  hedef: 'Hedef',
};

/** Karne derecesi → renk sınıfı seçmek için sıra. Eşik backend'de. */
export const DERECELER = ['çok iyi', 'iyi', 'orta', 'zayıf', 'çok zayıf'];

function satir(r) {
  return {
    subject: r.subject,
    label: r.label,
    category: r.category,
    isSection: r.is_section,
    inField: r.in_field,
    questionCount: r.question_count,
    examCount: r.exam_count,
    netLast: r.net_last,
    netAvg: r.net_avg,
    netPrev: r.net_prev,
    netRatio: r.net_ratio,
    netDelta: r.net_delta,
    topicAvg: r.topic_avg,
    topicWeak: r.topic_weak,
    topicTotal: r.topic_total,
    topicRated: r.topic_rated,
    studyMinutes: r.study_minutes,
    studyPrev: r.study_prev,
    score: r.score,
    grade: r.grade,
    gradeBasis: r.grade_basis,
  };
}

/** GET /api/analysis/?student=<id> → karne. */
export async function getStudentAnalysis(studentId) {
  const { data } = await api.get('/analysis/', { params: { student: studentId } });
  const o = data.summary ?? {};
  return {
    student: data.student,
    studentName: data.student_name,
    grade: data.grade,
    studyField: data.study_field || '',
    generatedAt: data.generated_at,
    period: { from: data.period?.from ?? null, to: data.period?.to ?? null },
    summary: {
      examCount: o.exam_count ?? 0,
      examCountTyt: o.exam_count_tyt ?? 0,
      examCountAyt: o.exam_count_ayt ?? 0,
      lastExamDate: o.last_exam_date ?? null,
      compliance4w: o.compliance_4w ?? null,
      weeklyHours4w: o.weekly_hours_4w ?? 0,
      weekCount: o.week_count ?? 0,
      pendingApproval: o.pending_approval ?? 0,
      topicLevelAvg: o.topic_level_avg ?? null,
      weakTopics: o.weak_topics ?? 0,
      topicCount: o.topic_count ?? 0,
      studyMinutes4w: o.study_minutes_4w ?? 0,
      studyMinutesPrev: o.study_minutes_prev ?? 0,
      score: o.score ?? null,
      grade: o.grade ?? null,
    },
    subjects: (data.subjects ?? []).map(satir),
    findings: (data.findings ?? []).map((f) => ({
      key: f.key,
      level: f.level,
      area: f.area,
      title: f.title,
      detail: f.detail,
      tab: f.tab || '',
    })),
    dataGaps: data.data_gaps ?? [],
    // Geçen analizle fark (api-reference §5.11). Geçmiş yoksa ya da çok
    // tazeyse uç `null` gönderiyor; ekran o zaman bölümü hiç çizmiyor.
    sinceLast: data.since_last
      ? {
        at: data.since_last.at,
        resolved: data.since_last.resolved ?? [],
        ongoing: data.since_last.ongoing ?? [],
        neu: data.since_last.new ?? [],      // `new` ayrılmış sözcük
        deltas: data.since_last.deltas ?? {},
        previousGrade: data.since_last.previous_grade ?? null,
      }
      : null,
    // Yorum düz metin değil, sabit bölümlü bir nesne (api-reference §5.11).
    // Eksik alan gelirse bölüm boş liste olarak çizilmiyor.
    comment: data.comment
      ? {
        giris: data.comment.giris ?? '',
        guclu: data.comment.guclu ?? [],
        stabil: data.comment.stabil ?? [],
        gelisim: data.comment.gelisim ?? [],
        oneriler: data.comment.oneriler ?? [],
      }
      : null,
  };
}
