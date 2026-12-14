// Hora de referencia del panel: qué momento se considera "ahora".
//
// - en_vivo:     la hora real de Perú (lo normal mientras llega telemetría).
// - ultimo_dato: si el último registro clasificado tiene más de HORAS_SIN_DATOS_EN_VIVO horas
//                (por ejemplo, porque el proveedor dejó de enviar datos o por veda), el panel se ubica en
//                el último dato disponible. Así "En vivo" muestra la última posición conocida de la flota
//                en vez de quedar vacío. Cuando vuelve la telemetría, regresa solo a en_vivo.
// - demo:        AHORA_FIJO en el .env (solo para pruebas).
import { config } from '../config.js';
import { consultar } from '../db.js';
import { ahoraPeru, sumarHoras } from './tiempo.js';

const CACHE_MS = 60e3; // la fecha del último dato se consulta como máximo una vez por minuto
let cache = { hasta: null, en: 0 };

async function ultimoDato() {
  if (Date.now() - cache.en > CACHE_MS) {
    const [fila] = await consultar('ultimo_dato.sql');
    cache = { hasta: fila?.Hasta ?? null, en: Date.now() };
  }
  return cache.hasta;
}

/** Devuelve { ahora, modo, ultimoDato }. `ahora` es texto ISO en hora de Perú. */
export async function horaReferencia() {
  if (config.ahoraFijo) return { ahora: config.ahoraFijo, modo: 'demo', ultimoDato: null };
  const real = ahoraPeru();
  const hasta = await ultimoDato();
  const horasSinDatos = hasta ? (Date.parse(`${real}Z`) - Date.parse(`${hasta}Z`)) / 3600e3 : Infinity;
  if (hasta && horasSinDatos > config.horasSinDatosEnVivo) {
    // 15 min después del último registro: las embarcaciones que transmitían salen "con datos"
    return { ahora: sumarHoras(hasta, 0.25), modo: 'ultimo_dato', ultimoDato: hasta };
  }
  return { ahora: real, modo: 'en_vivo', ultimoDato: hasta };
}

/** Solo para las pruebas: olvida la fecha guardada. */
export function _limpiarCache() { cache = { hasta: null, en: 0 }; }
