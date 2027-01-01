import { useMemo, useState } from 'react';
import { Avatar, Card, EmptyState, SearchInput, Select } from '../ui';
import { compareBySurname, firstNamesOf, letterOf, surnameOf } from './directoryUtils';
import s from './Directory.module.css';

/**
 * Rehber görünümü — telefon rehberi gibi iki sütun (kullanıcı isteği, 1 Ocak 2027).
 *
 * **Sol sütun:** arama alanı, altında kategori süzgeçleri, onun altında
 * **soyada göre** alfabetik ad listesi — harf başlıklarıyla gruplu. Bir ada
 * tıklamak `onPick` ile kaydı açar.
 *
 * **Sağ sütun:** süzgeçten geçen kayıtların kutuları. Sıra solla aynıdır
 * (soyada göre), böylece soldaki ad ile sağdaki kutu aynı akışta bulunur.
 *
 * Süzgeç durumu burada tutulur; sayfalar yalnız kategori tanımını (`filters`)
 * ve kutu çizimini (`renderCard`) verir.
 */

const cx = (...xs) => xs.filter(Boolean).join(' ');

const trLower = (x) => String(x ?? '').toLocaleLowerCase('tr-TR');

export default function Directory({
  items,
  filters = [],
  searchPlaceholder = 'Ara…',
  searchLabel,
  /** (item) => aranacak metin(ler). Ad her zaman aranır. */
  searchText,
  onPick,
  activeId = null,
  renderCard,
  /** Hiç kayıt yokken sağ sütunda gösterilecek düğüm (boş durum kartı). */
  empty = null,
  noMatchTitle = 'Sonuç yok',
  noMatchText,
  /** (item) => adın altındaki küçük satır (sınıf, alan…). */
  rowMeta,
  /** (item) => satırın sağındaki rozet. */
  rowBadge,
}) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(() =>
    Object.fromEntries(filters.map((f) => [f.key, f.options[0].value]))
  );

  const ordered = useMemo(() => (items ?? []).slice().sort(compareBySurname), [items]);

  const filtered = useMemo(() => {
    const q = trLower(query).trim();
    return ordered.filter((it) => {
      for (const f of filters) {
        const opt = f.options.find((o) => o.value === picked[f.key]);
        if (opt?.test && !opt.test(it)) return false;
      }
      if (!q) return true;
      const hay = [it.name, ...[].concat(searchText?.(it) ?? [])]
        .filter(Boolean)
        .map(trLower);
      return hay.some((h) => h.includes(q));
    });
  }, [ordered, filters, picked, query, searchText]);

  // Harf grupları: liste zaten soyada göre sıralı, tek geçişte bölünüyor.
  const groups = useMemo(() => {
    const out = [];
    filtered.forEach((it) => {
      const letter = letterOf(it.name);
      const last = out[out.length - 1];
      if (last && last.letter === letter) last.items.push(it);
      else out.push({ letter, items: [it] });
    });
    return out;
  }, [filtered]);

  const bos = (items ?? []).length === 0;

  return (
    <div className={s.shell}>
      <aside className={s.side}>
        <SearchInput
          className={s.search}
          placeholder={searchPlaceholder}
          aria-label={searchLabel ?? searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {/* Süzgeçler açılır liste: dar sol sütunda hap şeridi alt satıra taşıyor
            ve şeridin yuvarlak zemini dağılıyordu (kullanıcı, 1 Ocak 2027). */}
        {filters.length > 0 && (
          <div className={s.filters}>
            {filters.map((f) => (
              <label key={f.key} className={s.filter}>
                <span className={s.filterLabel}>{f.label}</span>
                <Select
                  className={s.filterSelect}
                  value={picked[f.key]}
                  onChange={(e) => setPicked((prev) => ({ ...prev, [f.key]: e.target.value }))}
                >
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        )}

        <div className={s.listWrap}>
          {groups.length === 0 ? (
            <p className={s.listEmpty}>{noMatchTitle}</p>
          ) : (
            groups.map((g) => (
              <section key={g.letter} className={s.group}>
                <h4 className={s.letter}>{g.letter}</h4>
                <ul className={s.rows}>
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        className={cx(s.row, it.id === activeId && s.rowActive)}
                        onClick={() => onPick?.(it)}
                        aria-label={it.name}
                      >
                        <Avatar name={it.name} color={it.color} size="xs" />
                        <span className={s.rowText}>
                          <span className={s.rowName}>
                            <strong>{surnameOf(it.name)}</strong>
                            {firstNamesOf(it.name) ? `, ${firstNamesOf(it.name)}` : ''}
                          </span>
                          {rowMeta?.(it) ? (
                            <span className={s.rowMeta}>{rowMeta(it)}</span>
                          ) : null}
                        </span>
                        {rowBadge?.(it) ?? null}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </aside>

      <div className={s.main}>
        {bos
          ? empty
          : filtered.length === 0
            ? (
              <Card>
                <EmptyState
                  title={noMatchTitle}
                  text={noMatchText ?? (query.trim()
                    ? `"${query.trim()}" aramasıyla eşleşen kayıt yok.`
                    : undefined)}
                />
              </Card>
            )
            : <div className={s.grid}>{filtered.map((it) => renderCard(it))}</div>}
      </div>
    </div>
  );
}
