export const num = (n, dec = 0) => Number(n).toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Fecha base + horas → "dd/mm hh:mm" (datos de ejemplo) */
export function fechaHora(baseIso, horas) {
  const d = new Date(new Date(baseIso).getTime() + horas * 3600e3);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function duracion(horas) {
  const total = Math.round(horas * 60); // se redondea primero el total, así nunca sale "1 h 60 min"
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

// ---- Fechas de la API: texto ISO en hora de Perú, sin zona ("2026-04-25T14:00:00") ----
// Se tratan como si fueran UTC solo para calcular; así ninguna zona horaria las altera.
export const ms = (iso) => Date.parse(`${iso.length === 16 ? `${iso}:00` : iso}Z`);
export const iso = (t) => new Date(t).toISOString().slice(0, 19);
/** "2026-04-25T13:58:29" -> "25/04 13:58" */
export const corta = (texto) => `${texto.slice(8, 10)}/${texto.slice(5, 7)} ${texto.slice(11, 16)}`;

// ---- Distancias: millas náuticas (mn) ----
export const KM_POR_MN = 1.852;
export const mn = (km) => km / KM_POR_MN;

/** Distancia en km entre dos puntos (fórmula del haversine). */
export function kmEntre(a, b) {
  const r = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

/** Rumbo en grados (0 = norte, sentido horario) para ir de a hacia b. */
export function rumbo(a, b) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}