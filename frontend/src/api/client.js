// Cliente de la API. Las vistas "en vivo" usan la API real; las demás siguen con datos
// de ejemplo (api.ejemplo) hasta que existan sus endpoints.
import * as mock from '../data/mock.js';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';

const esperar = (valor) => new Promise((ok) => setTimeout(() => ok(structuredClone(valor)), 250));

async function pedir(ruta, opciones) {
  const res = await fetch(`${API_URL}${ruta}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opciones,
  });
  if (!res.ok) {
    const cuerpo = await res.json().catch(() => ({}));
    throw new Error(cuerpo.error ?? `El servidor respondió ${res.status} en ${ruta}`);
  }
  return res.json();
}

/** La API entrega segmentos con fechas (hora de Perú); el gráfico de bitácora trabaja
 *  en horas desde el inicio del periodo. Esta función hace la conversión. */
function bitacoraEnHoras({ desde, hasta, embarcaciones }) {
  const t0 = Date.parse(desde);
  const horas = (Date.parse(hasta) - t0) / 3600e3;
  const h = (iso) => Math.min(Math.max((Date.parse(iso) - t0) / 3600e3, 0), horas);
  return {
    desde,
    horas,
    embarcaciones: embarcaciones.map((e) => ({
      ep: e.ep,
      segmentos: e.segmentos.map((s) => ({ act: s.actividad, ini: h(s.ini), fin: h(s.fin), registros: s.registros })),
    })),
  };
}

const consulta = (filtros) => new URLSearchParams(Object.entries(filtros).filter(([, v]) => v)).toString();

export const api = {
  // ---- API real ----
  salud: () => pedir('/salud'),
  flotaActual: () => pedir('/flota/actual'),
  bitacora: (filtros = {}) => pedir(`/flota/bitacora?${consulta(filtros)}`).then(bitacoraEnHoras),
  rango: () => pedir('/flota/rango'),
  resumen: (filtros = {}) => pedir(`/flota/resumen?${consulta(filtros)}`),
  viajes: (ep, filtros = {}) => pedir(`/embarcaciones/${encodeURIComponent(ep)}/viajes?${consulta(filtros)}`),
  calidad: (filtros = {}) => pedir(`/calidad?${consulta(filtros)}`),
  trazas: (filtros = {}) => pedir(`/flota/trazas?${consulta(filtros)}`),
  registros: (ep, filtros = {}) => pedir(`/embarcaciones/${encodeURIComponent(ep)}/registros?${consulta(filtros)}`),
  urlStream: `${API_URL}/stream`,

  // ---- Datos de ejemplo (vistas aún sin endpoint) ----
  ejemplo: {
    paradas: () => esperar(mock.paradas),
    validarParada: (id, tipo) => esperar({ id, tipo }),
  },
};
