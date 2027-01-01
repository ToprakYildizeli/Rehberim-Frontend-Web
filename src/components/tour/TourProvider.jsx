import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPreferences, updatePreferences } from '../../api/preferences';
import { listStudents } from '../../api/students';
import { TourContext } from './tourContext';
import { turAdimlari } from './turAdimlari';
import TourOverlay from './TourOverlay';

/**
 * Tanıtım turunun beyni: ne zaman açılacağı, hangi adımda olduğumuz ve
 * "görüldü" bilgisinin sunucuya yazılması.
 *
 * **Neden hazır bir kütüphane değil:** bu repoda CSS framework ve state
 * kütüphanesi yok, paket listesi bilerek dar tutuluyor (bkz. CLAUDE.md).
 * İhtiyaç duyulan şey bir örtü, bir balon ve bir dizi — `react-joyride` bunun
 * için 40 KB ve kendi tema sistemi demekti.
 *
 * **Durum hesapta, tarayıcıda değil** (kullanıcı kararı, 1 Ocak 2027):
 * `CounselorPreferences.tour_completed` (api-reference §5.9). Rehber ikinci bir
 * cihazdan girdiğinde turu baştan izlemek zorunda kalmasın diye.
 *
 * Turun kendisi yalnız bu katmanda yaşıyor; ekranlara kalıcı yardım metni
 * eklenmiyor (3 Eylül 2026 kararı). Sayfalardaki tek iz, turun tutunduğu
 * `data-tour` nitelikleri.
 */

export default function TourProvider({ children }) {
  const [aktif, setAktif] = useState(false);
  const [adimlar, setAdimlar] = useState([]);
  const [i, setI] = useState(0);
  /* Turun gezeceği örnek öğrenci. `undefined` = henüz bakılmadı,
     `null` = öğrencisi yok (detay adımları hedefsiz gösterilir). */
  const ogrenciId = useRef(undefined);
  // Aynı oturumda otomatik açılış bir kez denensin.
  const otomatikDenendi = useRef(false);

  /** Örnek öğrenciyi bir kez çözer; liste çekilemezse öğrencisiz sayılır. */
  const ogrenciBul = useCallback(async () => {
    if (ogrenciId.current !== undefined) return ogrenciId.current;
    try {
      const liste = await listStudents();
      ogrenciId.current = liste.length ? liste[0].id : null;
    } catch {
      ogrenciId.current = null;
    }
    return ogrenciId.current;
  }, []);

  const baslat = useCallback(async () => {
    const id = await ogrenciBul();
    setAdimlar(turAdimlari(id));
    setI(0);
    setAktif(true);
  }, [ogrenciBul]);

  /** Turu kapatır ve bir daha kendiliğinden açılmaması için sunucuya yazar.
   *  Yazma başarısız olursa sessiz geçiliyor: turu kapatmak kullanıcının
   *  gördüğü iş, onun üstüne hata penceresi açmak bir şeyi düzeltmiyor —
   *  en kötü ihtimalle tur bir sonraki girişte bir kez daha açılır. */
  const kapat = useCallback(() => {
    setAktif(false);
    updatePreferences({ tour_completed: true }).catch(() => {});
  }, []);

  const ileri = useCallback(() => {
    setI((n) => {
      if (n + 1 >= adimlar.length) return n;
      return n + 1;
    });
  }, [adimlar.length]);

  const geri = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  // İlk giriş: tercih okunabildiyse ve tur hiç izlenmediyse kendiliğinden aç.
  useEffect(() => {
    if (otomatikDenendi.current) return;
    otomatikDenendi.current = true;
    let iptal = false;
    getPreferences().then((p) => {
      if (!iptal && p.tour_completed === false) baslat();
    });
    return () => { iptal = true; };
  }, [baslat]);

  const deger = useMemo(() => ({ baslat, aktif }), [baslat, aktif]);

  const adim = aktif ? adimlar[i] : null;

  return (
    <TourContext.Provider value={deger}>
      {children}
      {adim && (
        <TourOverlay
          adim={adim}
          toplam={adimlar.length}
          onIleri={ileri}
          onGeri={geri}
          onKapat={kapat}
        />
      )}
    </TourContext.Provider>
  );
}
