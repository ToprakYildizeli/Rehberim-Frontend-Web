/* Rehber görünümünün ad yardımcıları. Ayrı dosyada: bileşen dosyası yalnız
   bileşen dışa aktarırsa Vite'ın hızlı yenilemesi çalışıyor (`avatarUtils.js`
   ile aynı gerekçe). */

const trUpper = (x) => String(x ?? '').toLocaleUpperCase('tr-TR');

const parts = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean);

/** Soyadı = adın son sözcüğü. Tek sözcüklü adlarda o sözcük soyadı sayılır. */
export function surnameOf(name) {
  const p = parts(name);
  return p.length ? p[p.length - 1] : '';
}

/** Soyadından önceki bütün sözcükler. */
export function firstNamesOf(name) {
  const p = parts(name);
  return p.length > 1 ? p.slice(0, -1).join(' ') : '';
}

/** Harf başlığı. Harfle başlamayan adlar (sayı, simge) "#" altında toplanır. */
export function letterOf(name) {
  const c = trUpper(surnameOf(name)).charAt(0);
  return /\p{L}/u.test(c) ? c : '#';
}

/** Soyad, sonra ad; Türkçe sıralama (Ç, Ğ, İ, Ö, Ş, Ü kendi yerlerinde). */
export function compareBySurname(a, b) {
  const byLast = surnameOf(a.name).localeCompare(surnameOf(b.name), 'tr');
  if (byLast !== 0) return byLast;
  return firstNamesOf(a.name).localeCompare(firstNamesOf(b.name), 'tr');
}
