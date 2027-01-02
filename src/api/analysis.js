/* Öğrenci analizi — `GET /api/analysis/?student=<id>` (api-reference §5.11).
   Bulguları üreten kural motoru **backend'de** (`Rehberim/analysis.py`); burada
   yalnız alan adları ekranın beklediği şekle çevriliyor.

   Sıra sunucudan geldiği gibi korunur: liste kritikten bilgiye doğru sıralı
   geliyor, arayüz yeniden sıralamaya kalkarsa iki yerde iki farklı öncelik
   olur. Cümleler de hazır gelir — sayı biçimlendirmesi (ondalık virgül) orada
   yapılıyor, burada metne dokunulmuyor. */
import api from './client';

/** Bulgu düzeyleri, aciliyet sırasıyla. Renk eşlemesi ekranda. */
export const DUZEYLER = ['kritik', 'dikkat', 'iyi', 'bilgi'];

/** Bulgunun hangi veriden çıktığı — satırın sağındaki etiket. */
export const ALAN_ETIKET = {
  deneme: 'Deneme',
  program: 'Program',
  konu: 'Konu',
  hedef: 'Hedef',
};

/** GET /api/analysis/?student=<id> → { generatedAt, summary, findings[], dataGaps[] } */
export async function getStudentAnalysis(studentId) {
  const { data } = await api.get('/analysis/', { params: { student: studentId } });
  const o = data.summary ?? {};
  return {
    generatedAt: data.generated_at,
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
    },
    findings: (data.findings ?? []).map((f) => ({
      key: f.key,
      level: f.level,
      area: f.area,
      title: f.title,
      detail: f.detail,
      tab: f.tab || '',
    })),
    dataGaps: data.data_gaps ?? [],
  };
}
