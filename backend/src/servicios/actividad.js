// Reglas de negocio para mostrar la actividad (se decidieron con el análisis del modelo).
import { config } from '../config.js';

const MIN_POR_REGISTRO = 15;   // Perú Controls envía un registro cada ~15 min
const HUECO_MAX_MIN = 45;      // si pasan más de 45 min entre registros, se corta el segmento

/** Qué se muestra en el panel para el último registro de una embarcación. */
export function estadoActual(fila) {
  const sinDatos = fila.MinDesdeUltimo > config.limiteSinDatosMin;
  let mostrada = fila.Actividad;
  if (sinDatos) mostrada = 'sin_datos';
  // Precisión de "entrada a cala" ≈ 0.34 en tiempo real: se muestra como posible
  else if (fila.Actividad === 'entrada_cala') mostrada = 'posible_entrada';
  return { ...fila, sinDatos, actividadMostrada: mostrada };
}

const minutos = (a, b) => (Date.parse(`${b}Z`) - Date.parse(`${a}Z`)) / 60000;
const masMinutos = (iso, m) => new Date(Date.parse(`${iso}Z`) + m * 60000).toISOString().slice(0, 19);

/** Une registros consecutivos con la misma actividad en segmentos {actividad, ini, fin, registros}.
 *  Espera filas ordenadas por Embarcacion y FechaRegistro. */
export function armarSegmentos(filas) {
  const porEp = new Map();
  for (const f of filas) {
    if (!porEp.has(f.Embarcacion)) porEp.set(f.Embarcacion, []);
    const segs = porEp.get(f.Embarcacion);
    const ult = segs.at(-1);
    const continuo = ult && minutos(ult.ultimoRegistro, f.FechaRegistro) <= HUECO_MAX_MIN;
    if (continuo) ult.fin = f.FechaRegistro;   // el segmento anterior llega hasta este registro
    if (continuo && ult.actividad === f.Actividad) {
      ult.ultimoRegistro = f.FechaRegistro;
      ult.fin = masMinutos(f.FechaRegistro, MIN_POR_REGISTRO);
      ult.registros += 1;
    } else {
      segs.push({
        actividad: f.Actividad,
        ini: f.FechaRegistro,
        fin: masMinutos(f.FechaRegistro, MIN_POR_REGISTRO),
        ultimoRegistro: f.FechaRegistro,
        registros: 1,
      });
    }
  }
  return [...porEp].map(([ep, segs]) => ({
    ep,
    segmentos: segs.map(({ ultimoRegistro, ...s }) => s),
  }));
}

const HUECO_VIAJE_MIN = 180; // 3 h sin datos fuera de puerto: se considera otro viaje (motor apagado / amarrada)
// Llegada a puerto / descarga: detenida cerca de un puerto. Las descargas suelen hacerse en chatas,
// fuera del muelle, y el modelo puede llamarlas "al garete"; por eso no basta con la clase "puerto".
export const RADIO_PUERTO_KM = 10;   // ≈ 5.4 mn del punto del puerto
export const VEL_DETENIDA = 2;       // nudos
const REGISTROS_DETENIDA = 2;        // al menos 2 registros seguidos (~30 min), para no cortar por una maniobra

/** Marca los registros en que la embarcación está en puerto: clase "puerto", o detenida a menos de
 *  RADIO_PUERTO_KM durante al menos REGISTROS_DETENIDA registros seguidos. */
export function marcarEnPuerto(filas) {
  const cerca = filas.map((f) => f.Actividad === 'puerto'
    || ((f.DistPuertoKm ?? Infinity) <= RADIO_PUERTO_KM && (f.Velocidad ?? Infinity) < VEL_DETENIDA));
  const enPuerto = filas.map((f) => f.Actividad === 'puerto');
  for (let i = 0; i < filas.length;) {
    if (!cerca[i]) { i += 1; continue; }
    let j = i;
    while (j + 1 < filas.length && cerca[j + 1] && minutos(filas[j].FechaRegistro, filas[j + 1].FechaRegistro) <= HUECO_MAX_MIN) j += 1;
    if (j - i + 1 >= REGISTROS_DETENIDA) for (let k = i; k <= j; k++) enPuerto[k] = true;
    i = j + 1;
  }
  return enPuerto;
}

/** Viajes detectados SOLO con la telemetría: desde que sale de puerto hasta que vuelve a estar en
 *  puerto (o hasta un hueco de más de 3 h). Cada llegada a puerto o descarga corta el viaje, así que
 *  dos salidas seguidas con una descarga corta entre medio son dos viajes.
 *  No depende de las faenas: incluye las salidas no registradas.
 *  Espera filas de UNA embarcación ordenadas por FechaRegistro. */
export function detectarViajes(filas) {
  const enPuerto = marcarEnPuerto(filas);
  const viajes = [];
  let actual = null;
  let previo = null;
  let previoEnPuerto = false;
  const cerrar = () => {
    if (actual && actual.registros >= 4 && minutos(actual.inicio, actual.ultimo) >= 60) {
      const { ultimo, ...v } = actual;
      viajes.push({ ...v, fin: masMinutos(ultimo, MIN_POR_REGISTRO), horas: (minutos(v.inicio, ultimo) + MIN_POR_REGISTRO) / 60 });
    }
    actual = null;
  };
  filas.forEach((f, i) => {
    const hueco = previo && minutos(previo.FechaRegistro, f.FechaRegistro) > HUECO_VIAJE_MIN;
    if (hueco) cerrar();
    if (enPuerto[i]) {
      if (actual) actual.puertoLlegada = f.PuertoCercano;
      cerrar();
    } else {
      if (!actual) {
        actual = {
          inicio: f.FechaRegistro, ultimo: f.FechaRegistro, registros: 0, calas: 0, maxDistKm: 0,
          puertoSalida: previoEnPuerto && !hueco ? previo.PuertoCercano : f.PuertoCercano,
          puertoLlegada: null,
        };
      }
      if (f.Actividad === 'cala' && previo?.Actividad !== 'cala') actual.calas += 1;
      actual.registros += 1;
      actual.ultimo = f.FechaRegistro;
      actual.maxDistKm = Math.max(actual.maxDistKm, f.DistPuertoKm ?? 0);
      actual.puertoLlegada = f.PuertoCercano;
    }
    previo = f;
    previoEnPuerto = enPuerto[i];
  });
  cerrar();
  return viajes;
}

/** A cada viaje detectado le asigna el viaje de faenas (ml.CombustibleViaje) con el que más se cruza.
 *  Un viaje de faenas puede abarcar varios detectados (p. ej. 'Espera en zona' con descargas en chata). */
export function asignarFaenas(viajes, faenas) {
  return viajes.map((v) => {
    let mejor = null;
    let cruce = 0;
    for (const f of faenas) {
      const ini = v.inicio > f.Zarpe ? v.inicio : f.Zarpe;   // fechas ISO: se comparan como texto
      const fin = v.fin < f.FinViaje ? v.fin : f.FinViaje;
      const m = minutos(ini, fin);
      if (m > cruce) { cruce = m; mejor = f; }
    }
    return { ...v, idViajeFaena: mejor?.IdViaje ?? null };
  });
}

/** Resumen por embarcación a partir de las filas de resumen.sql (una por embarcación y actividad). */
export function armarResumen(filas) {
  const porEp = new Map();
  for (const f of filas) {
    if (!porEp.has(f.Embarcacion)) {
      porEp.set(f.Embarcacion, { ep: f.Embarcacion, horas: {}, galones: {}, horasConConsumo: {}, velocidad: {}, calas: 0, salidas: 0, registros: 0 });
    }
    const e = porEp.get(f.Embarcacion);
    e.horas[f.Actividad] = f.Horas;
    e.galones[f.Actividad] = f.Galones;
    e.horasConConsumo[f.Actividad] = f.HorasConConsumo;
    e.velocidad[f.Actividad] = f.VelocidadMedia;
    e.registros += f.Registros;
    e.salidas += f.Salidas;
    if (f.Actividad === 'cala') e.calas = f.Episodios;
  }
  return [...porEp.values()];
}
