import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useFiltro } from '../api/useFiltro.js';
import ChipActividad from '../components/ChipActividad.jsx';
import { Cargando, ErrorCarga } from '../components/Estado.jsx';
import Kpi from '../components/Kpi.jsx';
import Mapa from '../components/Mapa.jsx';
import Status from '../components/Status.jsx';
import { corta, duracion, iso, mn, ms, num } from '../components/formato.js';

const DIA = 24 * 3600e3;
const DIAS_MAX = 31;
const FILAS_DETALLE = 200;
const NIVEL = {
  error: { estado: 'critical', texto: 'Error' },
  extremo: { estado: 'serious', texto: 'Extremo' },
  anomalo: { estado: 'warn', texto: 'Anómalo' },
};
const fecha = (texto) => texto.slice(0, 10);
const pct = (n, total) => (total ? `${num((100 * n) / total, 1)} %` : '—');

export default function Anomalias() {
  const rg = useApi(() => api.rango());
  const [form, setForm] = useFiltro('anomalias.form', null);
  const [consulta, setConsulta] = useFiltro('anomalias.consulta', null);
  const [aviso, setAviso] = useState(null);
  const [ep, setEp] = useFiltro('anomalias.ep', '');
  const [tipo, setTipo] = useFiltro('anomalias.tipo', '');

  // Por defecto: los últimos 7 días con datos
  useEffect(() => {
    if (!rg.datos || form) return;
    const hasta = fecha(iso(ms(rg.datos.Hasta) + DIA));
    const inicial = { desde: fecha(iso(ms(`${hasta}T00:00:00`) - 7 * DIA)), hasta };
    setForm(inicial);
    setConsulta(inicial);
  }, [rg.datos, form]);

  const r = useApi(() => (consulta ? api.calidad(consulta) : new Promise(() => {})), [consulta?.desde, consulta?.hasta]);

  const ultimoDia = rg.datos && fecha(iso(ms(rg.datos.Hasta) + DIA));
  const ultimos = (dias) => {
    const p = { desde: fecha(iso(ms(`${ultimoDia}T00:00:00`) - dias * DIA)), hasta: ultimoDia };
    setAviso(null); setForm(p); setConsulta(p);
  };
  const consultar = (e) => {
    e.preventDefault();
    const dias = (ms(`${form.hasta}T00:00:00`) - ms(`${form.desde}T00:00:00`)) / DIA;
    if (dias <= 0) return setAviso('"Desde" debe ser anterior a "Hasta".');
    if (dias > DIAS_MAX) return setAviso(`Elige un periodo de ${DIAS_MAX} días como máximo.`);
    setAviso(null);
    setConsulta({ ...form });
  };

  // Los filtros guardados aparecen de inmediato, pero las listas necesitan sus datos
  const filtros = form && rg.datos && (
    <form className="filters" aria-label="Filtros" onSubmit={consultar}>
      <label className="field">Desde
        <input type="date" value={form.desde} max={form.hasta} onChange={(e) => setForm({ ...form, desde: e.target.value })} required />
      </label>
      <label className="field">Hasta
        <input type="date" value={form.hasta} min={form.desde} max={ultimoDia} onChange={(e) => setForm({ ...form, hasta: e.target.value })} required />
      </label>
      <button type="submit" className="btn btn-primary" style={{ height: 36 }}>Consultar</button>
      <button type="button" className="btn" style={{ height: 36 }} onClick={() => ultimos(7)}>Última semana</button>
      <button type="button" className="btn" style={{ height: 36 }} onClick={() => ultimos(DIAS_MAX)}>Último mes</button>
      <label className="field">Embarcación
        <select value={ep} onChange={(e) => setEp(e.target.value)}>
          <option value="">Todas</option>
          {(r.datos?.porEmbarcacion ?? []).map((e) => e.ep).sort().map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label className="field">Tipo
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos</option>
          {(r.datos?.porTipo ?? []).map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
        </select>
      </label>
      {aviso && <span className="status-warn" style={{ fontWeight: 600, alignSelf: 'center' }}>● {aviso}</span>}
    </form>
  );

  if (rg.error) return <ErrorCarga error={rg.error} />;
  if (!form || !(rg.datos)) return <Cargando />;
  if (r.error) return <>{filtros}<ErrorCarga error={r.error} /></>;
  if (r.cargando || !r.datos) return <>{filtros}<Cargando /></>;

  const d = r.datos;
  const nombreTipo = Object.fromEntries(d.porTipo.map((t) => [t.clave, t]));
  const embarcaciones = d.porEmbarcacion.filter((e) => !ep || e.ep === ep);
  const registros = embarcaciones.reduce((s, e) => s + e.registros, 0);
  const conAnomalia = embarcaciones.reduce((s, e) => s + e.conAnomalia, 0);
  const cuentaTipo = (clave) => embarcaciones.reduce((s, e) => s + (e.tipos[clave] ?? 0), 0);
  const errores = d.porTipo.filter((t) => t.nivel === 'error').reduce((s, t) => s + cuentaTipo(t.clave), 0);
  const detalle = d.detalle.filter((f) => (!ep || f.ep === ep) && (!tipo || f.tipos.includes(tipo)));
  const huecos = (tipo && tipo !== 'senal_perdida') ? [] : d.huecos.filter((h) => !ep || h.ep === ep);

  return (
    <>
      {filtros}
      <section className="grid-kpi" aria-label="Indicadores de calidad">
        <Kpi etiqueta="Registros revisados" valor={num(registros)} unidad="telemetría cruda del periodo" />
        <Kpi etiqueta="Con alguna anomalía" valor={pct(conAnomalia, registros)} unidad={`${num(conAnomalia)} registros`} />
        <Kpi etiqueta="Errores" valor={num(errores)} unidad="datos que no sirven (sensor, GPS, duplicados)" />
        <Kpi etiqueta="Señales perdidas en el mar" valor={num(cuentaTipo('senal_perdida'))} unidad="más de 2 h sin transmitir navegando" />
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Por tipo</h2>
        <div className="table-wrap">
          <table className="data" style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th scope="col">Nivel</th><th scope="col">Tipo</th><th scope="col">Regla</th>
                <th scope="col" className="num">Casos</th><th scope="col" className="num">% de registros</th>
                <th scope="col" className="num">Embarcaciones</th>
              </tr>
            </thead>
            <tbody>
              {d.porTipo.map((t) => {
                const n = cuentaTipo(t.clave);
                const eps = embarcaciones.filter((e) => e.tipos[t.clave]).length;
                return (
                  <tr key={t.clave} onClick={() => setTipo(tipo === t.clave ? '' : t.clave)} style={{ cursor: 'pointer', opacity: n ? 1 : 0.55 }}
                    aria-selected={tipo === t.clave} className={tipo === t.clave ? 'fila-elegida' : undefined}>
                    <td><Status estado={NIVEL[t.nivel].estado}>{NIVEL[t.nivel].texto}</Status></td>
                    <th scope="row">{t.nombre}</th>
                    <td style={{ color: 'var(--ink-2)' }}>{t.regla}</td>
                    <td className="num">{num(n)}</td>
                    <td className="num">{t.clave === 'senal_perdida' ? '—' : pct(n, registros)}</td>
                    <td className="num">{eps}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Por embarcación</h2>
        <div className="table-wrap">
          <table className="data" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col">Embarcación</th><th scope="col" className="num">Registros</th>
                <th scope="col" className="num">Con anomalía</th><th scope="col">Principales problemas</th>
              </tr>
            </thead>
            <tbody>
              {embarcaciones.map((e) => (
                <tr key={e.ep}>
                  <th scope="row">{e.ep}</th>
                  <td className="num">{num(e.registros)}</td>
                  <td className="num">{pct(e.conAnomalia, e.registros)}</td>
                  <td>
                    {Object.entries(e.tipos).sort((a, b) => b[1] - a[1]).slice(0, 3)
                      .map(([c, n]) => `${nombreTipo[c].nombre} (${num(n)})`).join(' · ') || <Status estado="good">Sin problemas</Status>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {huecos.length > 0 && (
        <div className="row">
          <section className="card col-main">
            <h2 className="card-title">Dónde se perdió la señal</h2>
            <Mapa barcos={huecos.map((h) => ({
              ep: h.ep, lat: h.lat, lon: h.lon, rumbo: null, actividad: 'sin_datos',
              detalle: `<strong>${h.ep}</strong><br>Sin señal ${duracion(h.minutos / 60)} desde ${corta(h.desde)}`,
            }))} claveAjuste={`${consulta.desde}|${consulta.hasta}|${ep}`} etiquetas={false} alto={420} />
          </section>
          <section className="card col-side" style={{ flexBasis: 420 }}>
            <h2 className="card-title">Señales perdidas en el mar</h2>
            <div className="table-wrap secuencia">
              <table className="data">
                <thead><tr><th scope="col">Embarcación</th><th scope="col">Desde</th><th scope="col" className="num">Sin señal</th><th scope="col">Estaba en</th></tr></thead>
                <tbody>
                  {huecos.map((h) => (
                    <tr key={`${h.ep}${h.desde}`}>
                      <th scope="row">{h.ep}</th>
                      <td style={{ whiteSpace: 'nowrap' }}>{corta(h.desde)}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{duracion(h.minutos / 60)}</td>
                      <td><ChipActividad actividad={h.actividad} /> <span style={{ color: 'var(--ink-2)' }}>a {num(mn(h.distPuertoKm), 0)} mn</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tipo !== 'senal_perdida' && (
        <section className="card" style={{ marginTop: 8 }}>
          <h2 className="card-title">Registros con anomalías{detalle.length > FILAS_DETALLE || d.detalleTruncado ? ` (los ${FILAS_DETALLE} más recientes)` : ''}</h2>
          {detalle.length === 0 ? <p style={{ color: 'var(--ink-2)' }}>No hay registros con ese filtro.</p> : (
            <div className="table-wrap">
              <table className="data" style={{ minWidth: 980 }}>
                <thead>
                  <tr>
                    <th scope="col">Fecha</th><th scope="col">Embarcación</th><th scope="col">Problemas</th>
                    <th scope="col" className="num">Velocidad</th><th scope="col" className="num">RPM</th>
                    <th scope="col" className="num">gal/h</th><th scope="col">Posición</th><th scope="col">Fuente</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.slice(0, FILAS_DETALLE).map((f, i) => (
                    <tr key={`${f.ep}${f.fecha}${i}`}>
                      <td style={{ whiteSpace: 'nowrap' }}>{corta(f.fecha)}/{f.fecha.slice(0, 4)}</td>
                      <th scope="row">{f.ep}</th>
                      <td>{f.tipos.map((c) => (
                        <div key={c}><Status estado={NIVEL[nombreTipo[c].nivel].estado}>{nombreTipo[c].nombre}</Status></div>
                      ))}</td>
                      <td className="num">{f.velocidad == null ? '—' : num(f.velocidad, 1)}</td>
                      <td className="num">{f.rpm == null ? '—' : num(f.rpm)}</td>
                      <td className="num">{f.galH == null ? '—' : num(f.galH, 1)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {f.lat == null ? '—' : `${num(f.lat, 4)}, ${num(f.lon, 4)}`}
                        {f.nudosEntreRegistros > 25 && <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>salto a {num(f.nudosEntreRegistros)} nudos</div>}
                      </td>
                      <td style={{ color: 'var(--ink-2)' }}>{f.origen}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}