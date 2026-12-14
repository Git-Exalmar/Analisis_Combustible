import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useFiltro } from '../api/useFiltro.js';
import { Cargando, ErrorCarga } from '../components/Estado.jsx';
import Kpi from '../components/Kpi.jsx';
import Status from '../components/Status.jsx';
import { mn, num } from '../components/formato.js';

const SUGERENCIA = { cala: 'Probable cala', espera: 'Probable al garete', dudosa: 'Dudosa' };
const DECISION = { cala: 'Validada como cala', espera: 'Validada como al garete', descartada: 'Descartada' };

export default function Paradas() {
  const { datos, cargando, error } = useApi(() => api.ejemplo.paradas({ estado: 'pendiente' }));
  const [decisiones, setDecisiones] = useState({});
  const [guardando, setGuardando] = useState(null);
  const [filtro, setFiltro] = useFiltro('paradas.sugerencia', 'todas');

  const filtros = (
    <form className="filters" aria-label="Filtros" onSubmit={(e) => e.preventDefault()}>
      <label className="field">Sugerencia del modelo
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="todas">Todas</option><option value="cala">Probable cala</option>
          <option value="espera">Probable al garete</option><option value="dudosa">Dudosa</option>
        </select>
      </label>
    </form>
  );
  if (error) return <>{filtros}<ErrorCarga error={error} /></>;
  if (cargando) return <>{filtros}<Cargando /></>;

  const validar = async (id, tipo) => {
    setGuardando(id);
    try {
      if (tipo) await api.ejemplo.validarParada(id, tipo);
      setDecisiones((d) => { const n = { ...d }; if (tipo) n[id] = tipo; else delete n[id]; return n; });
    } finally {
      setGuardando(null);
    }
  };

  const cuenta = (k) => datos.filter((p) => p.sugerencia === k).length;
  const visibles = datos.filter((p) => filtro === 'todas' || p.sugerencia === filtro);
  const hechas = Object.keys(decisiones).length;

  return (
    <>
      {filtros}
      <section className="grid-kpi" aria-label="Indicadores clave">
        <Kpi etiqueta="Paradas sin cala registrada" valor={datos.length} unidad="en el periodo" />
        <Kpi etiqueta="Probable cala" valor={cuenta('cala')} unidad="según el modelo" />
        <Kpi etiqueta="Probable al garete" valor={cuenta('espera')} unidad="según el modelo" />
        <Kpi etiqueta="Dudosas" valor={cuenta('dudosa')} unidad="necesitan tu criterio" />
      </section>

      <div className="row">
        <section className="card col-main" style={{ flexBasis: 760 }}>
          <div>
            <h2 className="card-title">Paradas para validar</h2>
          </div>
          <div className="table-wrap">
            <table className="data" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th scope="col">Embarcación</th><th scope="col">Inicio</th>
                  <th scope="col" className="num">Duración</th><th scope="col" className="num">Giro previo</th>
                  <th scope="col" className="num">Consumo</th><th scope="col" className="num">Deriva</th>
                  <th scope="col">Sugerencia</th><th scope="col">Estado</th><th scope="col">Validar</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((p) => {
                  const d = decisiones[p.id];
                  const ocupado = guardando === p.id;
                  return (
                    <tr key={p.id}>
                      <th scope="row" style={{ whiteSpace: 'nowrap' }}>{p.ep}<div style={{ fontWeight: 400, fontSize: 12, color: 'var(--ink-2)' }}>Viaje N.° {p.viaje}</div></th>
                      <td style={{ whiteSpace: 'nowrap' }}>{p.inicio}</td>
                      <td className="num">{p.duracionMin} min</td>
                      <td className="num">{p.giroPrevio}°</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{num(p.galH, 1)} gal/h</td>
                      <td className="num">{num(mn(p.derivaKm), 1)} mn</td>
                      <td style={{ minWidth: 150 }}>
                        <div style={{ fontWeight: 600 }}>{SUGERENCIA[p.sugerencia]}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-2)' }}>
                          <div className="meter" style={{ width: 64, height: 6 }}><span style={{ width: `${p.confianza}%` }} /></div>
                          {p.confianza} % de confianza
                        </div>
                      </td>
                      <td>{d ? <Status estado="good">{DECISION[d]}</Status> : <Status estado="warn">Pendiente</Status>}</td>
                      <td>
                        {d ? (
                          <button type="button" className="btn" onClick={() => validar(p.id, null)}>Deshacer</button>
                        ) : (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn btn-primary" disabled={ocupado} onClick={() => validar(p.id, 'cala')}>Es cala</button>
                            <button type="button" className="btn" disabled={ocupado} onClick={() => validar(p.id, 'espera')}>Es al garete</button>
                            <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => validar(p.id, 'descartada')}>Descartar</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="col-side">
          <section className="card">
            <h2 className="card-title">Cómo se reconoce una cala</h2>
            <table className="data">
              <thead><tr><th scope="col">Señal</th><th scope="col">Cala</th><th scope="col">Al garete</th></tr></thead>
              <tbody>
                <tr><th scope="row" style={{ fontWeight: 400 }}>Duración</th><td>30 a 150 min</td><td>más de 150 min</td></tr>
                <tr><th scope="row" style={{ fontWeight: 400 }}>Giro previo</th><td>90° o más</td><td>bajo</td></tr>
                <tr><th scope="row" style={{ fontWeight: 400 }}>Consumo</th><td>11 a 17 gal/h</td><td>menos de 8 gal/h</td></tr>
                <tr><th scope="row" style={{ fontWeight: 400 }}>Deriva</th><td>menos de 0.8 mn</td><td>larga y recta</td></tr>
                <tr><th scope="row" style={{ fontWeight: 400 }}>Después</th><td>sale a 9 o 10 nudos</td><td>variable</td></tr>
              </tbody>
            </table>
          </section>
          <section className="card">
            <h2 className="card-title">Avance de la revisión</h2>
            <p style={{ fontSize: 13 }}>{hechas} de {datos.length} paradas validadas</p>
            <div className="meter" role="img" aria-label={`${hechas} de ${datos.length} paradas validadas`} style={{ height: 10 }}>
              <span style={{ width: `${(100 * hechas) / datos.length}%` }} />
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}