import { createContext, useContext } from 'react';

/* Tur bağlamı ayrı dosyada: `TourProvider.jsx` yalnız bileşen dışa aktarsın
   (oxlint → react/only-export-components; bileşenin yanında hook dışa aktarmak
   Vite'ın hızlı yenilemesini bozuyor). */

export const TourContext = createContext(null);

/** @returns {{baslat: () => void, aktif: boolean}} */
export function useTour() {
  const ctx = useContext(TourContext);
  /* Sağlayıcı dışında da çağrılabilsin: misafir sayfaları (giriş, kayıt) tur
     katmanının dışında ve orada "tur" diye bir şey yok. Hata atmak yerine
     etkisiz bir API dönmek, menü bileşenlerinin tek kopya kalmasını
     kolaylaştırıyor. */
  return ctx ?? { baslat: () => {}, aktif: false };
}
