import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTheme } from '../theme/ThemeProvider.jsx';

// real = la vista ya usa la API; el resto muestra datos de ejemplo
const SECCIONES = [
  { ruta: '/', titulo: 'En vivo', real: true },
  { ruta: '/temporada', titulo: 'Resumen de temporada', real: true },
  { ruta: '/viaje', titulo: 'Detalle de viaje', real: true },
  { ruta: '/paradas', titulo: 'Paradas por revisar' },
  { ruta: '/anomalias', titulo: 'Datos anómalos', real: true },
];

function IconoTema({ oscuro }) {
  return oscuro ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
  );
}

const AMBIENTE = import.meta.env.VITE_AMBIENTE ?? 'DESARROLLO';

export default function Layout() {
  const { tema, alternar } = useTheme();
  const { pathname } = useLocation();
  const actual = SECCIONES.find((s) => s.ruta === pathname) ?? SECCIONES[0];
  const oscuro = tema === 'dark';

  return (
    <>
      <header className="app-header">
        <div className="logo-slot" role="img" aria-label="Logotipo de Exalmar (marcador)">[Logotipo]</div>
        <h1 className="app-title">Actividad de flota: {actual.titulo.toLowerCase()}</h1>
        <div className="app-meta">
          {AMBIENTE !== 'PRODUCCION' && <span className="tag-warn">● Ambiente {AMBIENTE}</span>}
          {!actual.real && <span className="tag-warn">● Datos de ejemplo</span>}
          <button type="button" className="theme-toggle" onClick={alternar} aria-pressed={oscuro}>
            <IconoTema oscuro={oscuro} />
            {oscuro ? 'Modo claro' : 'Modo oscuro'}
          </button>
        </div>
      </header>
      <nav className="app-nav" aria-label="Secciones del panel">
        {SECCIONES.map((s) => (
          <NavLink key={s.ruta} to={s.ruta} end>{s.titulo}</NavLink>
        ))}
      </nav>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
