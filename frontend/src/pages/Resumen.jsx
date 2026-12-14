import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useFiltro } from '../api/useFiltro.js';
import BarrasApiladas from '../components/BarrasApiladas.jsx';
import Bitacora from '../components/Bitacora.jsx';
import { Cargando, ErrorCarga } from '../components/Estado.jsx';
import Kpi from '../components/Kpi.jsx';
import Legend from '../components/Legend.jsx';
import ListaBarras from '../components/ListaBarras.jsx';
import { iso, ms, num } from '../components/formato.js';
import { ACTIVIDADES, ORDEN, ORDEN_DETALLE } from '../constants/actividades.js';

const DIA = 24 * 3600e3;
const DIAS_BITACORA = 5;
const DIAS_MAX = 183; // 6 meses: más que eso hace la consulta demasiado lenta
// Las 8 actividades del modelo se agrupan en 4 para el resumen (el puerto no cuenta como tiempo en el mar)
const GRUPO = { nav: ['ida', 'retorno'], busq: ['busqueda'], cala: ['entrada_cala', 'cala', 'salida_cala'], esp: ['espera'] };
const suma = (obj, claves) => claves.reduce((s, k) => s + (obj[k] ?? 0), 0);
const fecha = (texto) => texto.slice(0, 10);

/** Indicadores de una embarcación (o de la flota) a partir de las horas y galones por actividad. */
function indicadores(e) {
  const horas = Object.fromEntries(ORDEN.map((g) => [g, suma(e.horas, GRUPO[g])]));
  const galones = Object.fromEntries(ORDEN.map((g) => [g, suma(e.galones, GRUPO[g])]));
  const conConsumo = Object.fromEntries(ORDEN.map((g) => [g, suma(e.horasConConsumo, GRUPO[g])]));
  const horasMar = ORDEN.reduce((s, g) => s + horas[g], 0);
  const pct = Object.fromEntries(ORDEN.map((g) => [g, horasMar ? Math.round((100 * horas[g]) / horasMar) : 0]));
  return {
    ep: e.ep, horas: horasMar, pct, galonesGrupo: galones, conConsumo,
    galones: ORDEN.reduce((s, g) => s + galones[g], 0),
    galhBusq: conConsumo.busq ? galones.busq / conConsumo.busq : 0,
    calas: e.calas, salidas: e.salidas,
  };
}

/** Suma las embarcaciones elegidas en una sola "flota" (velocidad: promedio ponderado por horas). */
function sumarFlota(lista) {
  const total = { ep: 'Flota', horas: {}, galones: {}, horasConConsumo: {}, velocidad: {}, calas: 0, salidas: 0 };
  const peso = {};
  for (const e of lista) {
    for (const k of ORDEN_DETALLE) {
      total.horas[k] = (total.horas[k] ?? 0) + (e.horas[k] ?? 0);
      total.galones[k] = (total.galones[k] ?? 0) + (e.galones[k] ?? 0);
      total.horasConConsumo[k] = (total.horasConConsumo[k] ?? 0) + (e.horasConConsumo[k] ?? 0);
      if (e.velocidad[k] != null) {
        total.velocidad[k] = (total.velocidad[k] ?? 0) + e.velocidad[k] * (e.horas[k] ?? 0);
        peso[k] = (peso[k] ?? 0) + (e.horas[k] ?? 0);
      }
    }
    total.calas += e.calas;
    total.salidas += e.salidas;
  }
  for (const k of Object.keys(total.velocidad)) total.velocidad[k] = peso[k] ? total.velocidad[k] / peso[k] : null;
  return total;
}

export default function Resumen() {
  const rg = useApi(() => api.rango());
  const [form, setForm] = useFiltro('resumen.form', null);
  const [consulta, setConsulta] = useFiltro('resumen.consulta', null);
  const [ep, setEp] = useFiltro('resumen.ep', '');
  const [aviso, setAviso] = useState(null);

  // Por defecto: los últimos 30 días con datos
  useEffect(() => {
    if (!rg.datos || form) return;
    const hasta = fecha(iso(ms(rg.datos.Hasta) + DIA));
    const inicial = { desde: fecha(iso(ms(`${hasta}T00:00:00`) - 30 * DIA)), hasta };
    setForm(inicial);
    setConsulta(inicial);
  }, [rg.datos, form]);

  const r = useApi(() => (consulta ? api.resumen(consulta) : new Promise(() => {})), [consulta?.desde, consulta?.hasta]);
  const b = useApi(
    () => (consulta
      ? api.bitacora({ desde: fecha(iso(ms(`${consulta.hasta}T00:00:00`) - DIAS_BITACORA * DIA)), hasta: consulta.hasta })
      : new Promise(() => {})),
    [consulta?.hasta],
  );

  const ultimoDia = rg.datos && fecha(iso(ms(rg.datos.Hasta) + DIA));
  const primerDia = rg.datos && fecha(rg.datos.Desde);
  const ultimos = (dias) => {
    const p = { desde: fecha(iso(ms(`${ultimoDia}T00:00:00`) - dias * DIA)), hasta: ultimoDia };
    setAviso(null); setForm(p); setConsulta(p);
  };
  const consultar = (e) => {
    e.preventDefault();
    const dias = (ms(`${form.hasta}T00:00:00`) - ms(`${form.desde}T00:00:00`)) / DIA;
    if (dias <= 0) return setAviso('"Desde" debe ser anterior a "Hasta".');
    if (dias > DIAS_MAX) return setAviso('Elige un periodo de 6 meses como máximo.');
    setAviso(null);
    setConsulta({ ...form });
  };

  // Los filtros guardados aparecen de inmediato, pero las listas necesitan sus datos
  const filtros = form && rg.datos && (
    <form className="filters" aria-label="Filtros" onSubmit={consultar}>
      <label className="field">Desde
        <input type="date" value={form.desde} min={primerDia} max={form.hasta} onChange={(e) => setForm({ ...form, desde: e.target.value })} required />
      </label>
      <label className="field">Hasta
        <input type="date" value={form.hasta} min={form.desde} max={ultimoDia} onChange={(e) => setForm({ ...form, hasta: e.target.value })} required />
      </label>
      <button type="submit" className="btn btn-primary" style={{ height: 36 }}>Consultar</button>
      <button type="button" className="btn" style={{ height: 36 }} onClick={() => ultimos(30)}>Último mes</button>
      <button type="button" className="btn" style={{ height: 36 }} onClick={() => ultimos(91)}>Últimos 3 meses</button>
      <button type="button" className="btn" style={{ height: 36 }} onClick={() => ultimos(DIAS_MAX)}>Últimos 6 meses</button>
      <label className="field">Embarcación
        <select value={ep} onChange={(e) => setEp(e.target.value)}>
          <option value="">Todas{r.datos ? ` (${r.datos.embarcaciones.length})` : ''}</option>
          {(r.datos?.embarcaciones ?? []).map((e) => e.ep).sort().map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      {aviso && <span className="status-warn" style={{ fontWeight: 600, alignSelf: 'center' }}>● {aviso}</span>}
    </form>
  );

  if (rg.error) return <ErrorCarga error={rg.error} />;
  if (!form || !(rg.datos)) return <Cargando />;
  if (r.error) return <>{filtros}<ErrorCarga error={r.error} /></>;
  if (r.cargando || !r.datos) return <>{filtros}<Cargando /></>;

  const elegidas = r.datos.embarcaciones.filter((e) => !ep || e.ep === ep);
  if (!elegidas.length) return <>{filtros}<div className="card" role="status">No hay datos en el periodo elegido.</div></>;

  const flotaCruda = sumarFlota(elegidas);
  const flota = indicadores(flotaCruda);
  const filas = elegidas.map(indicadores).filter((f) => f.horas > 0).sort((x, y) => y.pct.busq - x.pct.busq);
  const promedio = Object.fromEntries(ORDEN.map((g) => [g, `${flota.pct[g]} %`]));
  const velGrupo = (g) => {
    const h = suma(flotaCruda.horas, GRUPO[g]);
    return h ? GRUPO[g].reduce((s, k) => s + (flotaCruda.velocidad[k] ?? 0) * (flotaCruda.horas[k] ?? 0), 0) / h : 0;
  };
  const bitacora = b.datos && (ep ? { ...b.datos, embarcaciones: b.datos.embarcaciones.filter((e) => e.ep === ep) } : b.datos);

  return (
    <>
      {filtros}
      <section className="grid-kpi" aria-label="Indicadores clave">
        <Kpi etiqueta="Salidas de puerto" valor={num(flota.salidas)} unidad="detectadas con la telemetría" />
        <Kpi etiqueta="Horas en el mar" valor={num(flota.horas)} unidad="horas" />
        <Kpi etiqueta="Tiempo buscando cardumen" valor={`${flota.pct.busq} %`} unidad="de las horas en el mar" />
        <Kpi etiqueta="Calas detectadas" valor={num(flota.calas)} unidad="según el modelo" />
        <Kpi etiqueta="Combustible" valor={num(flota.galones)} unidad="galones en el mar" />
      </section>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Bitácora de los últimos {DIAS_BITACORA} días del periodo</h2>
        <Legend actividades={ORDEN_DETALLE} />
        {b.error ? <ErrorCarga error={b.error} /> : !bitacora ? <Cargando /> : <Bitacora datos={bitacora} />}
      </section>

      <div className="row">
        <section className="card col-main">
          <h2 className="card-title">En qué se va el tiempo en el mar</h2>
          <Legend extra={promedio} />
          <BarrasApiladas filas={filas} />
        </section>
        <div className="col-side">
          <section className="card">
            <h2 className="card-title">Combustible por actividad</h2>
            <ListaBarras items={ORDEN.map((g) => ({
              etiqueta: ACTIVIDADES[g].nombre,
              valor: flota.galonesGrupo[g],
              texto: `${num(flota.galonesGrupo[g])} gal (${flota.galones ? Math.round((100 * flota.galonesGrupo[g]) / flota.galones) : 0} %)`,
            })).sort((x, y) => y.valor - x.valor)} />
          </section>
          <section className="card">
            <h2 className="card-title">Consumo medio por actividad</h2>
            <table className="data">
              <thead><tr><th scope="col">Actividad</th><th scope="col" className="num">gal/h</th><th scope="col" className="num">Velocidad</th></tr></thead>
              <tbody>
                {ORDEN.map((g) => (
                  <tr key={g}>
                    <th scope="row" style={{ fontWeight: 400 }}>{ACTIVIDADES[g].nombre}</th>
                    <td className="num">{flota.conConsumo[g] ? num(flota.galonesGrupo[g] / flota.conConsumo[g], 1) : '—'}</td>
                    <td className="num">{num(velGrupo(g), 1)} nudos</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>

      <section className="card" style={{ marginTop: 8 }}>
        <h2 className="card-title">Detalle por embarcación</h2>
        <div className="table-wrap">
          <table className="data" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col">Embarcación</th>
                <th scope="col" className="num">Salidas</th>
                <th scope="col" className="num">Horas en el mar</th>
                <th scope="col" className="num">% búsqueda</th>
                <th scope="col" className="num">gal/h buscando</th>
                <th scope="col" className="num">Combustible (gal)</th>
                <th scope="col" className="num">Calas detectadas</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((e) => (
                <tr key={e.ep}>
                  <th scope="row">{e.ep}</th>
                  <td className="num">{num(e.salidas)}</td>
                  <td className="num">{num(e.horas)}</td>
                  <td className="num">{e.pct.busq} %</td>
                  <td className="num">{num(e.galhBusq, 1)}</td>
                  <td className="num">{num(e.galones)}</td>
                  <td className="num">{num(e.calas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}