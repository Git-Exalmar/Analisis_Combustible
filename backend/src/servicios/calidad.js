// Tipos de datos erróneos, extremos o anómalos. El nivel indica qué tan grave es:
//  error   = el dato no sirve (sensor caído, sin posición, duplicado)
//  extremo = el valor existe pero es físicamente improbable
//  anomalo = cada valor parece normal, pero la combinación o la secuencia no cuadra
export const TIPOS = [
  { clave: 'gal_h_error', nivel: 'error', nombre: 'Consumo fuera de rango', regla: 'Más de 120 gal/h (incluye el código de error del sensor, 6,551–6,553)' },
  { clave: 'sin_posicion', nivel: 'error', nombre: 'Sin posición GPS', regla: 'Coordenadas vacías o en 90° / 180°' },
  { clave: 'duplicado', nivel: 'error', nombre: 'Registro duplicado', regla: 'Misma embarcación y misma hora más de una vez' },
  { clave: 'fuera_zona', nivel: 'error', nombre: 'Posición fuera del mar peruano', regla: 'Latitud fuera de −20° a −2° o longitud fuera de −84° a −70°' },
  { clave: 'rpm_fuera_rango', nivel: 'extremo', nombre: 'RPM fuera de rango', regla: 'Menos de 300 o más de 2,000 RPM' },
  { clave: 'velocidad_extrema', nivel: 'extremo', nombre: 'Velocidad extrema', regla: 'Más de 14 nudos' },
  { clave: 'salto_posicion', nivel: 'anomalo', nombre: 'Salto de posición', regla: 'Para llegar desde el registro anterior habría que ir a más de 25 nudos' },
  { clave: 'inconsistente', nivel: 'anomalo', nombre: 'Motor y velocidad no cuadran', regla: 'Más de 8 nudos con menos de 400 RPM, o 1,000 RPM o más con menos de 5 gal/h' },
  { clave: 'senal_perdida', nivel: 'anomalo', nombre: 'Señal perdida en el mar', regla: 'Navegaba lejos de puerto y no transmitió por más de 2 h' },
];
const CLAVES_REGISTRO = TIPOS.map((t) => t.clave).filter((c) => c !== 'senal_perdida');
const MAX_DETALLE = 500;

/** Junta los totales por embarcación, los registros anómalos y las pérdidas de señal. */
export function armarCalidad(totales, anomalos, huecos) {
  const porEp = new Map(totales.map((t) => [t.ep, { ep: t.ep, registros: t.Registros, conAnomalia: 0, tipos: {} }]));
  const ep = (nombre) => {
    if (!porEp.has(nombre)) porEp.set(nombre, { ep: nombre, registros: 0, conAnomalia: 0, tipos: {} });
    return porEp.get(nombre);
  };
  const conteo = Object.fromEntries(TIPOS.map((t) => [t.clave, { n: 0, eps: new Set() }]));

  const detalle = anomalos.map((f) => {
    const tipos = CLAVES_REGISTRO.filter((c) => f[c] === 1 || f[c] === true);
    const e = ep(f.ep);
    e.conAnomalia += 1;
    for (const c of tipos) {
      e.tipos[c] = (e.tipos[c] ?? 0) + 1;
      conteo[c].n += 1;
      conteo[c].eps.add(f.ep);
    }
    return {
      fecha: f.Fecha, ep: f.ep, origen: f.origen, tipos,
      lat: f.Latitud, lon: f.Longitud, velocidad: f.Velocidad, rpm: f.Rpm, galH: f.GalH,
      nudosEntreRegistros: f.NudosEntreRegistros,
    };
  });
  for (const h of huecos) {
    const e = ep(h.ep);
    e.tipos.senal_perdida = (e.tipos.senal_perdida ?? 0) + 1;
    conteo.senal_perdida.n += 1;
    conteo.senal_perdida.eps.add(h.ep);
  }

  const registros = [...porEp.values()].reduce((s, e) => s + e.registros, 0);
  return {
    totales: { registros, conAnomalia: detalle.length, embarcaciones: porEp.size, senalesPerdidas: huecos.length },
    porTipo: TIPOS.map((t) => ({ ...t, n: conteo[t.clave].n, embarcaciones: conteo[t.clave].eps.size })),
    porEmbarcacion: [...porEp.values()].sort((a, b) => b.conAnomalia - a.conAnomalia || a.ep.localeCompare(b.ep)),
    detalle: detalle.slice(0, MAX_DETALLE),
    detalleTruncado: detalle.length > MAX_DETALLE,
    huecos: huecos.map((h) => ({
      ep: h.ep, desde: h.Fecha, hasta: h.Hasta, minutos: h.Minutos, actividad: h.Actividad,
      velocidad: h.Velocidad, distPuertoKm: h.DistPuertoKm, lat: h.Latitud, lon: h.Longitud,
    })),
  };
}