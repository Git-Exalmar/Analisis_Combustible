import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useFiltro } from '../api/useFiltro.js';
import ChipActividad from '../components/ChipActividad.jsx';
import { Cargando, ErrorCarga } from '../components/Estado.jsx';
import Kpi from '../components/Kpi.jsx';
import Legend from '../components/Legend.jsx';
import LineaTiempo from '../components/LineaTiempo.jsx';
import Mapa from '../components/Mapa.jsx';
import { corta, duracion, iso, kmEntre, mn, ms, num, rumbo } from '../components/formato.js';
import { ORDEN_DETALLE } from '../constants/actividades.js';

const HUECO_MAX_MS = 45 * 60e3;
const GAL_H_MAX = 120; // mismo límite que la vista de datos anómalos
const HORA = 3600e3;
const DIAS_MAX = 62;
const aInput = (texto) => texto.slice(0, 16); // "2026-04-25T14:00:00" -> valor de <input type="datetime-local">
/** "24/04 04:28 → 25/04 14:00 · 33.5 h · 2 calas · Tambo de Mora" */
const textoViaje = (v) => `${corta(v.inicio)} → ${corta(v.fin)} · ${num(v.horas, 1)} h · ${v.calas} ${v.calas === 1 ? 'cala' : 'calas'}`
  + ` · ${v.puertoSalida ?? '?'}${v.puertoLlegada && v.puertoLlegada !== v.puertoSalida ? ` → ${v.puertoLlegada}` : ''}`;

/** Indicadores del periodo: solo cuentan los intervalos sin huecos largos. */
function resumir(puntos, segmentos) {
  let horas = 0, km = 0, gal = 0, galBusq = 0;
  for (let i = 1; i < puntos.length; i++) {
    const p0 = puntos[i - 1], p1 = puntos[i];
    const dt = p1.t - p0.t;
    if (dt > HUECO_MAX_MS) continue;
    horas += dt / HORA;
    km += kmEntre(p0, p1);
    const g = (p0.GalH ?? 0) * (dt / HORA);
    gal += g;
    if (p0.Actividad === 'busqueda') galBusq += g;
  }
  return { horas, millas: mn(km), gal, pctBusq: gal ? (100 * galBusq) / gal : 0, calas: segmentos.filter((s) => s.actividad === 'cala').length };
}

/** Combustible de la telemetría en [t0, t1] y las horas con consumo válido (para la cobertura). */
function galEntre(puntos, t0, t1) {
  let gal = 0, horasGal = 0;
  for (let i = 1; i < puntos.length; i++) {
    const p0 = puntos[i - 1], p1 = puntos[i];
    if (p0.t < t0 || p1.t > t1) continue;
    const dt = p1.t - p0.t;
    if (dt > HUECO_MAX_MS || p0.GalH == null) continue;
    gal += p0.GalH * (dt / HORA);
    horasGal += dt / HORA;
  }
  return { gal, horasGal };
}

// Rango esperado de telemetría / faena (%). Fuera de él se marca en rojo con una flecha.
const RANGO_OK = [75, 85];
function Proporcion({ pct }) {
  const p = Math.round(pct);
  const [min, max] = RANGO_OK;
  if (p >= min && p <= max) return <strong>{p} %</strong>;
  const arriba = p > max;
  return (
    <strong style={{ color: 'var(--c-esp)', whiteSpace: 'nowrap' }}
      title={`Fuera del rango esperado (${min}–${max} %): ${arriba ? 'el motor gastó más' : 'el motor gastó menos'} de lo esperado`}>
      {arriba ? '▲' : '▼'} {p} %
    </strong>
  );
}

const CALIDAD = {
  sin_dato: 'Sin dato del radio operador',
  posible_copia: 'Posible copia de otra faena',
  varias_faenas: 'Varias faenas sumadas',
};

export default function Viaje() {
  const flota = useApi(() => api.flotaActual());
  const rg = useApi(() => api.rango());
  const [form, setForm] = useFiltro('viaje.form', null);           // lo que se está escribiendo en los filtros
  const [consulta, setConsulta] = useFiltro('viaje.consulta', null); // lo que se consultó (al presionar "Consultar")
  const [aviso, setAviso] = useState(null);

  // Valores iniciales: la embarcación con el dato más reciente y los últimos 7 días con datos
  useEffect(() => {
    if (!flota.datos || !rg.datos || form) return;
    const primera = [...flota.datos.embarcaciones].sort((x, y) => x.MinDesdeUltimo - y.MinDesdeUltimo)[0];
    const fin = Math.ceil((ms(rg.datos.Hasta) + 1) / HORA) * HORA; // la hora siguiente al último dato
    const inicial = { ep: primera?.Embarcacion ?? '', desde: aInput(iso(fin - 7 * 24 * HORA)), hasta: aInput(iso(fin)) };
    setForm(inicial);
    setConsulta(inicial);
  }, [flota.datos, rg.datos, form]);

  const consultar = (e) => {
    e.preventDefault();
    const dias = (ms(form.hasta) - ms(form.desde)) / (24 * HORA);
    if (dias <= 0) return setAviso('"Desde" debe ser anterior a "Hasta".');
    if (dias > DIAS_MAX) return setAviso(`Elige un periodo de ${DIAS_MAX} días como máximo.`);
    setAviso(null);
    setViajeSel('');
    setConsulta({ ...form });
  };

  const r = useApi(
    () => (consulta ? api.registros(consulta.ep, { desde: consulta.desde, hasta: consulta.hasta }) : new Promise(() => {})),
    [consulta?.ep, consulta?.desde, consulta?.hasta],
  );
  // Viajes detectados con la telemetría (incluye las salidas que no están en faenas) + viajes de faenas con su combustible
  const vj = useApi(
    () => (consulta ? api.viajes(consulta.ep, { desde: consulta.desde, hasta: consulta.hasta }) : new Promise(() => {})),
    [consulta?.ep, consulta?.desde, consulta?.hasta],
  );
  const [viajeSel, setViajeSel] = useFiltro('viaje.viaje', ''); // inicio del viaje elegido ('' = todo el periodo)

  const datos = useMemo(() => {
    if (!r.datos) return null;
    const puntos = r.datos.registros
      .filter((p) => p.Latitud != null && p.Longitud != null)
      .map((p) => ({
        ...p,
        // más de 120 gal/h es un dato erróneo (incluye el código de error 6,551–6,553): se descarta el valor, no el registro
        GalH: p.GalH != null && p.GalH <= GAL_H_MAX ? p.GalH : null,
        t: ms(p.FechaRegistro), fecha: p.FechaRegistro, lat: p.Latitud, lon: p.Longitud, actividad: p.Actividad,
      }));
    const segmentos = r.datos.segmentos.map((s) => ({ ...s, t0: ms(s.ini), t1: ms(s.fin) }));
    const rango = puntos.length ? [puntos[0].t, puntos.at(-1).t + 15 * 60e3] : null;
    return { puntos, segmentos, rango };
  }, [r.datos]);

  const [ventana, setVentana] = useState(null);
  const [cursor, setCursor] = useState(null);
  // Al cargar los datos: si había un viaje elegido (por ejemplo, al volver a esta pestaña), se acerca a él
  useEffect(() => {
    setCursor(null);
    if (!datos?.rango) return setVentana(null);
    const v = viajeSel && vj.datos?.viajes.find((x) => x.inicio === viajeSel);
    setVentana(v
      ? [Math.max(ms(v.inicio) - HORA / 2, datos.rango[0]), Math.min(ms(v.fin) + HORA / 2, datos.rango[1])]
      : datos.rango);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos, vj.datos]);

  // Los filtros guardados aparecen de inmediato, pero las listas necesitan sus datos
  const filtros = form && flota.datos && rg.datos && (
    <form className="filters" aria-label="Filtros" onSubmit={consultar}>
      <label className="field">Embarcación
        <select value={form.ep} onChange={(e) => setForm({ ...form, ep: e.target.value })}>
          {[...flota.datos.embarcaciones].sort((x, y) => x.Embarcacion.localeCompare(y.Embarcacion)).map((e) => (
            <option key={e.Embarcacion} value={e.Embarcacion}>{e.Embarcacion}</option>
          ))}
        </select>
      </label>
      <label className="field">Desde
        <input type="datetime-local" value={form.desde} max={form.hasta} onChange={(e) => setForm({ ...form, desde: e.target.value })} required />
      </label>
      <label className="field">Hasta
        <input type="datetime-local" value={form.hasta} min={form.desde} onChange={(e) => setForm({ ...form, hasta: e.target.value })} required />
      </label>
      <button type="submit" className="btn btn-primary" style={{ height: 36 }}>Consultar</button>
      {rg.datos && <span style={{ fontSize: 12, color: 'var(--ink-2)', alignSelf: 'center' }}>Datos del {corta(rg.datos.Desde).slice(0, 5)}/{rg.datos.Desde.slice(0, 4)} al {corta(rg.datos.Hasta).slice(0, 5)}/{rg.datos.Hasta.slice(0, 4)}</span>}
      {aviso && <span className="status-warn" style={{ fontWeight: 600, alignSelf: 'center' }}>● {aviso}</span>}
    </form>
  );

  if (flota.error || rg.error) return <ErrorCarga error={flota.error ?? rg.error} />;
  if (!form || !(flota.datos && rg.datos)) return <Cargando />;
  if (r.error) return <>{filtros}<ErrorCarga error={r.error} /></>;
  if (r.cargando || !datos) return <>{filtros}<Cargando /></>;
  if (!datos.puntos.length) {
    return <>{filtros}<div className="card" role="status">No hay registros de {consulta.ep} entre {corta(consulta.desde)} y {corta(consulta.hasta)}.</div></>;
  }
  if (!ventana) return <>{filtros}<Cargando /></>;

  // Toda ventana pedida (clic, arrastre, tiradores) se recorta al rango con datos
  const fijarVentana = ([x, y]) => setVentana([Math.max(x, datos.rango[0]), Math.min(y, datos.rango[1])]);
  const viajes = vj.datos?.viajes ?? [];
  const elegirViaje = (valor) => {
    setViajeSel(valor);
    if (valor === '') return fijarVentana(datos.rango);
    const v = viajes.find((x) => x.inicio === valor);
    fijarVentana([ms(v.inicio) - HORA / 2, ms(v.fin) + HORA / 2]);
  };
  const [a, b] = ventana;
  const enVentana = datos.puntos.filter((p) => p.t >= a && p.t <= b);
  const segVentana = datos.segmentos.filter((s) => s.t1 > a && s.t0 < b);

  // Número de cala dentro de su viaje (1, 2, 3…). La entrada y la salida llevan el número de su cala.
  // Si la cala no cae en un viaje detectado, se numera dentro del periodo consultado.
  const numeroCala = new Map();
  const viajeDe = (t) => viajes.findIndex((v) => t >= ms(v.inicio) && t < ms(v.fin));
  const contador = new Map();
  datos.segmentos.forEach((s) => {
    if (s.actividad !== 'cala') return;
    const clave = viajeDe(s.t0);
    contador.set(clave, (contador.get(clave) ?? 0) + 1);
    numeroCala.set(s, contador.get(clave));
  });
  const etiquetaSeg = (s, i) => {
    const vecina = (paso) => {
      for (let k = i + paso; k >= 0 && k < datos.segmentos.length; k += paso) {
        const o = datos.segmentos[k];
        if (o.actividad === 'cala') return Math.abs((paso > 0 ? o.t0 - s.t1 : s.t0 - o.t1)) <= HORA ? o : null;
        if (o.actividad !== 'entrada_cala' && o.actividad !== 'salida_cala') return null;
      }
      return null;
    };
    if (s.actividad === 'cala') return `Cala ${numeroCala.get(s)}`;
    if (s.actividad === 'entrada_cala') { const c = vecina(1); return c ? `Entrada a cala ${numeroCala.get(c)}` : undefined; }
    if (s.actividad === 'salida_cala') { const c = vecina(-1); return c ? `Salida de cala ${numeroCala.get(c)}` : undefined; }
    return undefined;
  };
  // Indicadores: con un viaje elegido se cuentan solo sus horas (sin el margen de 30 min que se ve en el mapa)
  const elegido = viajeSel && viajes.find((v) => v.inicio === viajeSel);
  const [ka, kb] = elegido ? [Math.max(a, ms(elegido.inicio)), Math.min(b, ms(elegido.fin))] : [a, b];
  const k = resumir(
    datos.puntos.filter((p) => p.t >= ka && p.t <= kb),
    datos.segmentos.filter((s) => s.t1 > ka && s.t0 < kb),
  );

  // Embarcación en el mapa: donde está el cursor o, si no, en el último punto del periodo
  const idx = cursor != null ? enVentana.findIndex((p) => p.t === cursor) : enVentana.length - 1;
  const actual = enVentana[Math.max(idx, 0)];
  const previo = enVentana[Math.max(idx, 0) - 1];
  const barcos = actual ? [{
    ep: consulta.ep, lat: actual.lat, lon: actual.lon, rumbo: previo ? rumbo(previo, actual) : null,
    actividad: actual.Actividad, resaltado: true,
    detalle: `<strong>${consulta.ep}</strong><br>${corta(actual.FechaRegistro)} · ${num(actual.Velocidad ?? 0, 1)} nudos`,
  }] : [];
  const calas = segVentana.filter((s) => s.actividad === 'cala').map((s) => {
    const pts = enVentana.filter((p) => p.t >= s.t0 && p.t < s.t1);
    if (!pts.length) return null;
    return {
      n: numeroCala.get(s),
      lat: pts.reduce((x, p) => x + p.lat, 0) / pts.length,
      lon: pts.reduce((x, p) => x + p.lon, 0) / pts.length,
      detalle: `Cala ${numeroCala.get(s)}: ${corta(s.ini)}, ${duracion((s.t1 - s.t0) / HORA)}`,
    };
  }).filter(Boolean);

  const galSegmento = (s) => {
    let g = 0;
    const pts = datos.puntos.filter((p) => p.t >= s.t0 && p.t <= s.t1);
    for (let i = 1; i < pts.length; i++) {
      const dt = pts[i].t - pts[i - 1].t;
      if (dt <= HUECO_MAX_MS) g += (pts[i - 1].GalH ?? 0) * (dt / HORA);
    }
    return g;
  };

  // Combustible: radio operador (faenas) vs. telemetría, sobre la ventana completa de cada viaje de faenas.
  // Un viaje de faenas puede abarcar varios viajes detectados (p. ej. 'Espera en zona' con descargas en chata).
  // La ventana es la unión del viaje de faenas con sus viajes detectados: el radio operador suele anotar
  // el zarpe unos minutos después de que el motor ya salió, y ese combustible también es del viaje.
  const comb = (vj.datos?.faenas ?? []).map((f) => {
    const suyos = viajes.filter((v) => v.idViajeFaena === f.IdViaje);
    const t0 = Math.min(ms(f.Zarpe), ...suyos.map((v) => ms(v.inicio)));
    const t1 = Math.max(ms(f.FinViaje), ...suyos.map((v) => ms(v.fin)));
    const { gal, horasGal } = galEntre(datos.puntos, t0, t1);
    const completa = t0 >= ms(consulta.desde) && t1 <= ms(consulta.hasta);
    return { ...f, t0, t1, gal, cobertura: horasGal / ((t1 - t0) / HORA), completa };
  });
  const verFaena = (f) => {
    const p = { ...form, desde: aInput(iso(f.t0 - HORA)), hasta: aInput(iso(f.t1 + HORA)) };
    setViajeSel(''); setForm(p); setConsulta(p);
  };
  // Para el indicador: con un viaje elegido se compara su viaje de faenas; si no, todos los del periodo.
  // Solo cuentan los viajes de faenas que caen completos en el periodo y tienen el dato del radio operador.
  const aComparar = elegido ? comb.filter((f) => f.IdViaje === elegido.idViajeFaena) : comb;
  const validas = aComparar.filter((f) => f.completa && f.GalonesFaena);
  const galFaenas = validas.reduce((s, f) => s + f.GalonesFaena, 0);
  const galTelFaenas = validas.reduce((s, f) => s + f.gal, 0);
  const textoCombustible = vj.cargando ? 'galones según la telemetría · buscando faenas…'
    : validas.length
      ? <>galones según la telemetría · <Proporcion pct={(100 * galTelFaenas) / galFaenas} /> de lo registrado en faenas
          ({num(galTelFaenas)} de {num(galFaenas)} gal; esperado {RANGO_OK[0]}–{RANGO_OK[1]} %)</>
      : aComparar.length
        ? 'galones según la telemetría · sin comparación: el viaje de faenas no está completo en el periodo o no tiene dato'
        : 'galones según la telemetría · sin viaje registrado en faenas';

  return (
    <>
      {filtros}
      <div className="filters" style={{ paddingTop: 0 }}>
        <label className="field">Viaje detectado
          <select value={viajeSel} onChange={(e) => elegirViaje(e.target.value)} style={{ minWidth: 420 }} disabled={!viajes.length}>
            <option value="">{vj.cargando ? 'Buscando viajes…' : `Todo el periodo (${viajes.length} ${viajes.length === 1 ? 'viaje' : 'viajes'})`}</option>
            {viajes.map((v) => <option key={v.inicio} value={v.inicio}>{textoViaje(v)}</option>)}
          </select>
        </label>
      </div>
      <section className="grid-kpi" aria-label="Indicadores del periodo">
        <Kpi etiqueta="Horas con datos" valor={num(k.horas, 1)} unidad="horas" />
        <Kpi etiqueta="Distancia recorrida" valor={num(k.millas, 1)} unidad="millas náuticas" />
        <Kpi etiqueta="Calas detectadas" valor={k.calas} unidad="según el modelo" />
        <Kpi etiqueta="Combustible del motor" valor={num(k.gal)} unidad={textoCombustible} />
      </section>

      <div className="row">
        <section className="card col-main">
          <h2 className="card-title">Trayectoria</h2>
          <Legend actividades={ORDEN_DETALLE} />
          <Mapa trazas={[{ ep: consulta.ep, puntos: enVentana }]} barcos={barcos} calas={calas}
            claveAjuste={`${consulta.ep}|${a}|${b}`} etiquetas={false} alto={480} />
        </section>

        <section className="card col-side" style={{ flexBasis: 380 }}>
          <h2 className="card-title">Secuencia de actividades</h2>
          <div className="table-wrap secuencia">
            <table className="data">
              <thead><tr><th scope="col">Actividad</th><th scope="col">Inicio</th><th scope="col" className="num">Duración</th><th scope="col" className="num">gal</th></tr></thead>
              <tbody>
                {segVentana.map((s, i) => (
                  <tr key={i} onClick={() => fijarVentana([s.t0 - HORA, s.t1 + HORA])} title="Acercar a esta actividad">
                    <td><ChipActividad actividad={s.actividad} texto={etiquetaSeg(s, datos.segmentos.indexOf(s))} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{corta(s.ini)}</td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>{duracion((s.t1 - s.t0) / HORA)}</td>
                    <td className="num">{num(galSegmento(s))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Línea de tiempo</h2>
        <LineaTiempo puntos={datos.puntos} segmentos={datos.segmentos} rango={datos.rango}
          ventana={ventana} onVentana={fijarVentana} cursor={cursor} onCursor={setCursor} />
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Combustible: radio operador vs. telemetría</h2>
        <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
          Rango esperado: {RANGO_OK[0]}–{RANGO_OK[1]} % de lo registrado en faenas.
          Fuera de él se marca en rojo: <span style={{ color: 'var(--c-esp)' }}>▲</span> el motor gastó más,{' '}
          <span style={{ color: 'var(--c-esp)' }}>▼</span> gastó menos.
        </div>
        {vj.cargando ? <Cargando /> : !comb.length ? (
          <div role="status">No hay viajes de faenas registrados en este periodo.</div>
        ) : (
          <div className="table-wrap">
            <table className="data" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col">Viaje según faenas</th>
                  <th scope="col">Faenas</th>
                  <th scope="col" className="num">Radio operador</th>
                  <th scope="col" className="num">Telemetría</th>
                  <th scope="col" className="num">Telemetría / faena</th>
                  <th scope="col" className="num">Cobertura</th>
                  <th scope="col">Nota</th>
                </tr>
              </thead>
              <tbody>
                {comb.map((f) => (
                  <tr key={f.IdViaje} className={elegido?.idViajeFaena === f.IdViaje ? 'fila-elegida' : undefined}>
                    <td style={{ whiteSpace: 'nowrap' }}>{corta(f.Zarpe)} → {corta(f.FinViaje)}</td>
                    <td>{f.IdsFaena}</td>
                    <td className="num">{f.GalonesFaena == null ? '—' : `${num(f.GalonesFaena)} gal`}</td>
                    <td className="num">{f.completa ? `${num(f.gal)} gal` : '—'}</td>
                    <td className="num">
                      {f.completa && f.GalonesFaena ? <Proporcion pct={(100 * f.gal) / f.GalonesFaena} /> : '—'}
                    </td>
                    <td className="num">
                      {f.completa && (
                        <span className={f.cobertura < 0.8 ? 'confianza-baja' : undefined}>
                          {f.cobertura < 0.8 && '● '}{Math.round(100 * f.cobertura)} %
                        </span>
                      )}
                    </td>
                    <td>
                      {!f.completa
                        ? <button type="button" className="btn" onClick={() => verFaena(f)}>Consultar todo el viaje</button>
                        : CALIDAD[f.CalidadGalones] ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}