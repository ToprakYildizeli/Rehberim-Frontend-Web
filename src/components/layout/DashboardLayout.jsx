import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, ClipboardCheck, Calendar, CalendarDays, ShieldCheck, Settings,
  PanelLeftClose, PanelLeftOpen, Menu, Moon, Sun, LogOut, Compass,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Avatar } from '../ui';
import ConsentGate from '../ConsentGate';
import ErrorBoundary from '../ErrorBoundary';
import TourProvider from '../tour/TourProvider';
import { useTour } from '../tour/tourContext';
import { Logo, LogoMark } from '../ui/Logo';
import s from './layout.module.css';

const NAV = [
  { to: '/panel', label: 'Panel', icon: LayoutDashboard },
  { to: '/ogrenciler', label: 'Öğrenciler', icon: Users },
  { to: '/analiz', label: 'Karne', icon: ClipboardCheck },
  { to: '/takvim', label: 'Takvim', icon: Calendar },
  { to: '/ders-programi', label: 'Ders Programı', icon: CalendarDays },
  { to: '/onaylar', label: 'Onaylar', icon: ShieldCheck },
  { to: '/ayarlar', label: 'Ayarlar', icon: Settings },
];

const TITLES = {
  '/panel': 'Panel',
  '/ogrenciler': 'Öğrenciler',
  '/analiz': 'Karne',
  '/takvim': 'Takvim',
  '/ders-programi': 'Ders Programı Planlayıcı',
  '/onaylar': 'Onay Bekleyen Görevler',
  '/ayarlar': 'Ayarlar',
};

/** Avatar → tema geçişi + çıkış tek bir menüde toplanır (üst bar dağınık durmasın). */
function ProfileMenu({ displayName, avatar }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { clearSession } = useAuth();
  const { theme, toggle } = useTheme();
  const { baslat: turuBaslat } = useTour();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  async function handleLogout() {
    setOpen(false);
    await clearSession();
    /* Giriş formuna değil karşılama sayfasına: çıkış yapan kullanıcı ürünün
       dışına çıkıyor, yeniden giriş yapmak isteyip istemediği belli değil.
       `replace` ile geçmişe yazılmıyor, geri tuşu panele döndürmüyor. */
    navigate('/', { replace: true });
  }

  return (
    <div className={s.profileWrap} ref={ref}>
      <button
        type="button"
        className={s.profileBtn}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={displayName}
      >
        <Avatar name={displayName} size="sm" color="var(--accent)" src={avatar} />
      </button>
      {open && (
        <div className={s.menu} role="menu">
          <div className={s.menuHeader}>
            <span className={s.menuName}>{displayName}</span>
            <span className={s.menuRole}>Rehber</span>
          </div>
          <button type="button" className={s.menuItem} role="menuitem" onClick={toggle}>
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            {theme === 'light' ? 'Koyu tema' : 'Açık tema'}
          </button>
          {/* Tur ilk girişte kendiliğinden açılıyor; buradan her zaman yeniden
              izlenebilir (kullanıcı kararı, 1 Ocak 2027). */}
          <button
            type="button"
            className={s.menuItem}
            role="menuitem"
            onClick={() => { setOpen(false); turuBaslat(); }}
          >
            <Compass size={15} /> Tanıtım turu
          </button>
          <button
            type="button"
            className={`${s.menuItem} ${s.menuDanger}`}
            role="menuitem"
            onClick={handleLogout}
          >
            <LogOut size={15} /> Çıkış Yap
          </button>
        </div>
      )}
    </div>
  );
}

export default function DashboardLayout() {
  const location = useLocation();
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('sidebarCollapsed') === '1'
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
  }, [collapsed]);

  // Close the mobile drawer on navigation.
  useEffect(() => setMobileOpen(false), [location.pathname]);

  const title =
    TITLES[location.pathname] ??
    (location.pathname.startsWith('/ogrenciler/') ? 'Öğrenci Detayı' : 'Panel');
  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'Rehber';

  return (
    /* Tur katmanı panelin EN DIŞINDA: hem kenar çubuğunu hem sayfayı
       vurgulayabilmesi, hem de profil menüsünün turu başlatabilmesi için.
       Misafir sayfaları (giriş, kayıt) bu katmanın dışında kalıyor — orada
       gezdirecek bir şey yok. */
    <TourProvider>
    <div className={s.shell}>
      <div
        data-print="hide"
        className={`${s.scrim} ${mobileOpen ? s.scrimOpen : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <div className={s.body}>
      {/* `data-print`: CSS modülleri sınıf adlarını karıştırdığı için baskı
          kuralları (index.css) bu niteliklere bakıyor. */}
      <aside
        data-print="hide"
        className={[
          s.sidebar,
          collapsed ? s.sidebarCollapsed : '',
          mobileOpen ? s.sidebarOpen : '',
        ].join(' ')}
      >
        {/* Daraltılmış kenar çubuğunda yalnız kep sığıyor; açıkken tam logo. */}
        <NavLink to="/panel" className={s.brand} aria-label="Rehberim">
          {collapsed
            ? <LogoMark size={26} className={s.brandLogo} />
            : <Logo height={31} className={s.brandLogo} />}
        </NavLink>

        <nav className={s.nav} data-tour="menu">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                `${s.navItem} ${isActive ? s.navItemActive : ''}`
              }
            >
              <span className={s.navIcon}>
                <Icon size={17} />
              </span>
              {!collapsed && label}
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          className={s.collapseBtn}
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          {!collapsed && 'Daralt'}
        </button>
      </aside>

      <div className={s.main}>
        <header data-print="hide" className={s.topbar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button
              type="button"
              className={`${s.iconBtn} ${s.mobileToggle}`}
              onClick={() => setMobileOpen(true)}
              aria-label="Menüyü aç"
            >
              <Menu size={18} />
            </button>
            <h1 className={s.pageTitle}>{title}</h1>
          </div>

          <div className={s.topbarRight}>
            {/* Buradaki arama kutusu kaldırıldı (9 Eylül 2026): hiçbir zaman
                bağlanmamıştı — `value`/`onChange` yoktu, yazılan hiçbir şey bir
                yere gitmiyordu. Çalışan öğrenci araması Öğrenciler sayfasında. */}
            <ProfileMenu displayName={displayName} avatar={user?.avatar} />
          </div>
        </header>

        <main data-print="area" className={s.canvas}>
          {/* Sınır Outlet'i sarıyor, kökü DEĞİL: patlayan bir sayfada kenar
              çubuğu ve üst çubuk ayakta kalsın, kullanıcı başka bir sayfaya
              geçerek kurtulabilsin. `key` olarak yol veriliyor — gezinince React
              sınırı yeniden kurar, yoksa bir kez patlayıp orada kalırdı. */}
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
        {/* Onayı eksik kullanıcıya hukuki metinleri gösterir; kapatılabilir
            (bkz. ConsentGate). */}
        <ConsentGate />
      </div>
      </div>
    </div>
    </TourProvider>
  );
}
