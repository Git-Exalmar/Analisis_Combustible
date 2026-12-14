import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useFlotaEnVivo } from '../api/useFlotaEnVivo.js';
import Bitacora from '../components/Bitacora.jsx';
import ChipActividad from '../components/ChipActividad.jsx';
import { Cargando, ErrorCarga } from '../components/Estado.jsx';
import Kpi from '../components/Kpi.jsx';
import Legend from '../components/Legend.jsx';
import Mapa from '../components/Mapa.jsx';
import { corta, mn, num, rumbo } from '../components/formato.js';
import { ACTIVIDADES, GRUPOS_VIVO, ORDEN_DETALLE } from '../constants/actividades.js';

const HORAS_BITACORA = 48;
const HORAS_TRAZA = 12;
const ORDEN_FILAS = [...ORDEN_DETALLE, 'posible_entrada', 'sin_datos'];

function hace(min) {
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} días`;
}

/** Medianoche del día que estaba `h` horas antes (así las líneas de la bitácora caen a las 00:00). */
function inicioDelDia(texto, h) {
  return `${new Date(Date.parse(`${texto}Z`) - h * 3600e3).toISOString().slice(0, 10)}T00:00:00`;
}

const PUNTOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const cardinal = (g) => PUNTOS[Math.round(g / 45) % 8];
const GAL_H_MAX = 120; // más es un dato erróneo del sensor

/** Ficha que se abre al hacer clic en una embarcación del mapa (HTML para Leaflet). */
function ficha(e, rumboGrados) {
  const a = ACTIVIDADES[e.actividadMostrada] ?? { nombre: e.actividadMostrada, color: 'var(--ink-3)' };
  const consumo = e.GalH == null ? '—' : e.GalH > GAL_H_MAX ? '<span class="ficha-aviso">error del sensor</span>' : `${num(e.GalH, 1)} <small>gal/h</small>`;
  return `
    <div class="ficha-titulo">${e.Embarcacion}</div>
    <div class="ficha-act"><span class="swatch" style="background:${a.color}"></span>${a.nombre}
      <span class="ficha-conf">${Math.round(100 * e.Probabilidad)} % de confianza</span></div>
    <div class="ficha-medidas">
      <div><span>Velocidad</span><b>${num(e.Velocidad ?? 0, 1)} <small>nudos</small></b></div>
      <div><span>RPM</span><b>${e.Rpm == null ? '—' : num(e.Rpm)}</b></div>
      <div><span>Consumo</span><b>${consumo}</b></div>
    </div>
    <div class="ficha-pie">
      ${rumboGrados == null ? '' : `Rumbo ${cardinal(rumboGrados)} (${Math.round(rumboGrados)}°) · `}${e.PuertoCercano} a ${num(mn(e.DistPuertoKm), 1)} mn<br>
      Último dato: ${corta(e.FechaRegistro)} (${hace(e.MinDesdeUltimo)})
    </div>`;
}

const TEXTO_CONEXION = { conectando: '○ Conectando…', en_vivo: '● En vivo', reconectando: '○ Reconectando…' };

export default function EnVivo() {
  const { datos, conexion, recibido } = useFlotaEnVivo();
  const [seleccionado, setSeleccionado] = useState(null); // embarcación abierta en el mapa
  const refMapa = useRef(null);
  const ahora = datos?.ahora;
  const idProceso = datos?.proceso?.IdProceso;
  const nunca = () => new Promise(() => {});
  // Bitácora y trayectorias se vuelven a pedir cuando cambia la hora de referencia o llega un proceso nuevo
  const b = useApi(() => (ahora ? api.bitacora({ desde: inicioDelDia(ahora, HORAS_BITACORA), hasta: ahora }) : nunca()), [ahora, idProceso]);
  const tz = useApi(() => (ahora ? api.trazas({ horas: HORAS_TRAZA }) : nunca()), [ahora, idProceso]);

  const barra = (
    <div className="vivo-barra" role="status">
      <span className={`vivo-conexion ${conexion}`}>{TEXTO_CONEXION[conexion]}</span>
      {datos?.modo === 'ultimo_dato' && (
        <span className="tag-warn">● Sin datos en vivo: se muestra el último dato disponible ({corta(datos.ultimoDato)})</span>
      )}
      {ahora && <span>Hora de referencia: {corta(ahora)}</span>}
      {recibido && <span>Recibido a las {recibido.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</span>}
    </div>
  );
  if (!datos) return <>{barra}{conexion === 'reconectando' ? <ErrorCarga error={new Error('No hay conexión con la API')} /> : <Cargando />}</>;

  const flota = [...datos.embarcaciones].sort((x, y) =>
    ORDEN_FILAS.indexOf(x.actividadMostrada) - ORDEN_FILAS.indexOf(y.actividadMostrada) || x.Embarcacion.localeCompare(y.Embarcacion));
  const cuenta = (acts) => flota.filter((e) => acts.includes(e.actividadMostrada)).length;

  // En el mapa solo las embarcaciones que están transmitiendo
  const activas = flota.filter((e) => !e.sinDatos && e.Latitud != null);
  const nombresActivas = new Set(activas.map((e) => e.Embarcacion));
  const trazas = (tz.datos?.embarcaciones ?? []).filter((t) => nombresActivas.has(t.ep));
  const barcos = activas.map((e) => {
    const pts = trazas.find((t) => t.ep === e.Embarcacion)?.puntos ?? [];
    const previo = pts.length > 1 ? pts[pts.length - 2] : null;
    const actual = { lat: e.Latitud, lon: e.Longitud };
    const r = previo ? rumbo(previo, actual) : null;
    return {
      ep: e.Embarcacion,
      lat: e.Latitud,
      lon: e.Longitud,
      rumbo: r,
      actividad: e.actividadMostrada,
      ficha: ficha(e, r),
    };
  });

  return (
    <>
      {barra}
      <section className="grid-grupos" aria-label="Embarcaciones por actividad">
        {GRUPOS_VIVO.map((g) => (
          <Kpi key={g.clave} etiqueta={g.nombre} valor={cuenta(g.actividades)} unidad={`de ${flota.length} embarcaciones`} />
        ))}
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Mapa de la flota</h2>
        <Legend actividades={ORDEN_DETALLE} />
        {tz.error ? <ErrorCarga error={tz.error} /> : (
          <div ref={refMapa}>
            <Mapa trazas={trazas} barcos={barcos} claveAjuste={`${ahora}|${tz.datos ? 'ok' : ''}`} alto={520}
              seleccionado={seleccionado} onSeleccionar={setSeleccionado} />
          </div>
        )}
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Qué está haciendo cada embarcación</h2>
        <div className="table-wrap">
          <table className="data" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col">Embarcación</th>
                <th scope="col">Actividad</th>
                <th scope="col" className="num">Confianza</th>
                <th scope="col" className="num">Velocidad</th>
                <th scope="col">Último dato</th>
                <th scope="col">Puerto más cercano</th>
              </tr>
            </thead>
            <tbody>
              {flota.map((e) => (
                <tr key={e.Embarcacion}
                  className={[e.sinDatos && 'fila-sin-datos', e.Embarcacion === seleccionado && 'fila-elegida'].filter(Boolean).join(' ') || undefined}
                  style={nombresActivas.has(e.Embarcacion) ? { cursor: 'pointer' } : undefined}
                  title={nombresActivas.has(e.Embarcacion) ? 'Ver en el mapa' : undefined}
                  onClick={() => {
                    if (!nombresActivas.has(e.Embarcacion)) return;
                    setSeleccionado(e.Embarcacion);
                    refMapa.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}>
                  <th scope="row">{e.Embarcacion}</th>
                  <td><ChipActividad actividad={e.actividadMostrada} /></td>
                  <td className="num">
                    {e.sinDatos ? '—' : (
                      <span className={e.Probabilidad < 0.5 ? 'confianza-baja' : undefined}>
                        {e.Probabilidad < 0.5 && '● '}{Math.round(100 * e.Probabilidad)} %
                      </span>
                    )}
                  </td>
                  <td className="num">{num(e.Velocidad, 1)} nudos</td>
                  <td>{corta(e.FechaRegistro)} <span style={{ color: 'var(--ink-2)' }}>({hace(e.MinDesdeUltimo)})</span></td>
                  <td>{e.PuertoCercano} <span style={{ color: 'var(--ink-2)' }}>a {num(mn(e.DistPuertoKm), 1)} mn</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Bitácora de los últimos días</h2>
        <Legend actividades={ORDEN_DETALLE} />
        {b.error ? <ErrorCarga error={b.error} /> : b.cargando || !b.datos ? <Cargando /> : <Bitacora datos={b.datos} />}
      </section>
    </>
  );
}