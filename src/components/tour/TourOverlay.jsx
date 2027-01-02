import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '../ui';
import s from './tour.module.css';

/**
 * Turun görünen yüzü: sayfayı karartan örtü, hedefin etrafındaki ışık halkası
 * ve yanındaki balon.
 *
 * Karartma tek bir kutunun dev `box-shadow`uyla yapılıyor (`.isik`), dört ayrı
 * dikdörtgenle değil: aynı sonuç, dörtte bir kod ve yeniden ölçerken tek
 * eleman. Modal'ın örtüsüyle aynı renk kullanılıyor (`ui.module.css` → .overlay).
 *
 * Hedef DOM'da hemen olmayabilir — sayfa verisi sunucudan geliyor ve Panel'in
 * kutuları istek dönene kadar çizilmiyor. Bu yüzden seçici bulunana kadar
 * ~3 saniye yoklanıyor; bulunamazsa balon ortada gösterilir ve adım yine
 * anlatılır (vurgusuz). Aynı yoklama `tikla` için de geçerli: sekmeyi açan
 * tıklama, sekme şeridi çizilmeden atılamaz.
 */

/** Balonun genişliği; dar ekranda kenar boşluğu bırakacak kadar daralır. */
const BALON_W = 360;
/** Işık halkasının hedefin etrafında bıraktığı pay. */
const PAY = 6;
/** Balonla hedef arasındaki boşluk ve balonun ekran kenarına bırakacağı pay. */
const ARA = 14;
const KENAR = 16;
/** Balon ilk kez çizilene kadar varsayılan yükseklik (ölçüm sonrası düzelir). */
const BALON_TAHMIN = 260;
/** Hedefi yoklama: 25 × 120 ms ≈ 3 sn. */
const YOKLAMA = 25;
const ARALIK = 120;

/** Seçici DOM'a düşene kadar bekler; düşmezse `null` döner. */
function elemanBekle(selector, iptalRef) {
  return new Promise((resolve) => {
    let kalan = YOKLAMA;
    const bak = () => {
      if (iptalRef.current) { resolve(null); return; }
      const el = document.querySelector(selector);
      if (el) { resolve(el); return; }
      kalan -= 1;
      if (kalan <= 0) { resolve(null); return; }
      setTimeout(bak, ARALIK);
    };
    bak();
  });
}

const bekle = (ms) => new Promise((r) => { setTimeout(r, ms); });

const sinirla = (deger, alt, ust) => Math.max(alt, Math.min(deger, ust));

/**
 * Balonu hedefin sığdığı ilk yöne koyar: önce altına, sonra üstüne, sonra
 * sağına, sonra soluna. Hiçbiri sığmıyorsa `null` döner ve balon ekranın
 * ortasına alınır.
 *
 * Yükseklik ölçülmeden yön seçilemiyor: soldaki menü gibi ekran boyu bir
 * hedefte "üstüne koy" demek balonu ekranın dışına taşırıyordu (görünen tek
 * şey düğmeler oluyordu, metin kırpılıyordu). Bu yüzden balon bir kez çizilip
 * ölçülüyor, yön ondan sonra kesinleşiyor.
 */
function balonKonumu(kutu, genislik, boy) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const yatay = sinirla(
    kutu.left + kutu.width / 2 - genislik / 2,
    KENAR,
    W - genislik - KENAR
  );
  const dikey = sinirla(
    kutu.top + kutu.height / 2 - boy / 2,
    KENAR,
    H - boy - KENAR
  );

  if (H - kutu.bottom - ARA - KENAR >= boy) return { top: kutu.bottom + ARA, left: yatay };
  if (kutu.top - ARA - KENAR >= boy) return { top: kutu.top - ARA - boy, left: yatay };
  if (W - kutu.right - ARA - KENAR >= genislik) return { top: dikey, left: kutu.right + ARA };
  if (kutu.left - ARA - KENAR >= genislik) return { top: dikey, left: kutu.left - ARA - genislik };
  return null;
}

export default function TourOverlay({ adim, toplam, onIleri, onGeri, onKapat }) {
  const navigate = useNavigate();
  const [kutu, setKutu] = useState(null);       // hedefin ekrandaki yeri
  const [balonBoy, setBalonBoy] = useState(0);  // ölçülen balon yüksekliği
  const hedefEl = useRef(null);
  const balonRef = useRef(null);

  const sonAdim = adim.no === toplam - 1;

  /* Rota + hedef çözümü. Bulunulan yol `useLocation` yerine doğrudan adresten
     okunuyor: yönlendirmeyi bu etkinin kendisi yapıyor, yani yolu bağımlılık
     saymak aynı adımı iki kez kurar (vurgu sıfırlanıp yeniden çizilir). */
  useEffect(() => {
    const iptal = { current: false };
    let gozcu = null;
    setKutu(null);
    hedefEl.current = null;

    if (adim.yol && adim.yol !== window.location.pathname) navigate(adim.yol);

    (async () => {
      if (adim.tikla) {
        const dugme = await elemanBekle(adim.tikla, iptal);
        if (iptal.current) return;
        // Zaten açık sekmeye tekrar tıklamak gereksiz bir render demek.
        if (dugme && dugme.getAttribute('aria-selected') !== 'true') dugme.click();
      }
      if (!adim.hedef) return;
      const el = await elemanBekle(adim.hedef, iptal);
      if (iptal.current || !el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      // Yumuşak kaydırma bitmeden ölçmek halkayı yanlış yere koyuyor.
      await bekle(320);
      if (iptal.current) return;
      hedefEl.current = el;
      setKutu(el.getBoundingClientRect());

      /* Hedef sonradan büyüyebilir: sekme içeriği önce spinner, sonra tablo
         oluyor. Ölçüyü bir kez alıp bırakmak, halkayı spinner kadar küçük
         bırakıyordu. */
      gozcu = new ResizeObserver(() => {
        if (!iptal.current && hedefEl.current) {
          setKutu(hedefEl.current.getBoundingClientRect());
        }
      });
      gozcu.observe(el);
    })();

    return () => { iptal.current = true; gozcu?.disconnect(); };
  }, [adim, navigate]);

  /* Balonun yüksekliği yönü belirlediği için ölçülüyor. Gözcü bir kez kuruluyor:
     balon turun boyunca aynı eleman, yalnız içeriği değişiyor — metin değişince
     yükseklik de değişiyor ve ölçü kendiliğinden tazeleniyor. */
  useLayoutEffect(() => {
    const el = balonRef.current;
    if (!el) return undefined;
    const gozcu = new ResizeObserver(() => {
      const boy = el.offsetHeight;
      setBalonBoy((onceki) => (Math.abs(onceki - boy) > 1 ? boy : onceki));
    });
    gozcu.observe(el);
    return () => gozcu.disconnect();
  }, []);

  // Pencere boyu değişince ya da sayfa kayınca halka hedefin üstünde kalsın.
  useEffect(() => {
    const olc = () => {
      if (hedefEl.current) setKutu(hedefEl.current.getBoundingClientRect());
    };
    window.addEventListener('resize', olc);
    window.addEventListener('scroll', olc, true);
    return () => {
      window.removeEventListener('resize', olc);
      window.removeEventListener('scroll', olc, true);
    };
  }, []);

  // Klavye: Esc kapatır, sağ/sol ok ve Enter adım değiştirir.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { onKapat(); return; }
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (sonAdim) onKapat(); else onIleri();
        return;
      }
      if (e.key === 'ArrowLeft') onGeri();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onIleri, onGeri, onKapat, sonAdim]);

  const genislik = Math.min(BALON_W, window.innerWidth - KENAR * 2);
  const konum = kutu
    ? balonKonumu(kutu, genislik, balonBoy || BALON_TAHMIN)
    : null;

  return createPortal(
    <div className={s.katman} role="dialog" aria-modal="true" aria-labelledby="tur-baslik">
      {kutu
        ? (
          <div
            className={s.isik}
            style={{
              top: kutu.top - PAY,
              left: kutu.left - PAY,
              width: kutu.width + PAY * 2,
              height: kutu.height + PAY * 2,
            }}
          />
        )
        : <div className={s.perde} />}

      <div
        ref={balonRef}
        className={`${s.balon} ${konum ? '' : s.balonOrta}`}
        style={konum ? { ...konum, width: genislik } : { width: genislik }}
      >
        <button type="button" className={s.kapat} onClick={onKapat} aria-label="Turu kapat">
          <X size={16} />
        </button>

        <span className={s.ekran}>{adim.ekran}</span>
        <h2 id="tur-baslik" className={s.baslik}>{adim.baslik}</h2>
        {adim.satirlar.map((satir) => (
          <p key={satir} className={s.satir}>{satir}</p>
        ))}

        <div className={s.alt}>
          <span className={s.sayac}>{adim.no + 1} / {toplam}</span>
          <div className={s.dugmeler}>
            {adim.no > 0 && (
              <Button variant="ghost" size="sm" onClick={onGeri}>Geri</Button>
            )}
            {sonAdim
              ? <Button size="sm" onClick={onKapat}>Bitir</Button>
              : <Button size="sm" onClick={onIleri}>İleri</Button>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
