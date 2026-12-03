import { ACTIVIDADES } from '../constants/actividades.js';
import { duracion, fechaHora } from './formato.js';
import { Tooltip, useTooltip } from './useTooltip.jsx';

/** Bitácora de la flota: una fila por embarcación con su actividad en el tiempo. */
export default function Bitacora({ datos }) {
  const { ref, tip, mostrar, ocultar } = useTooltip();
  const { desde, horas, embarcaciones } = datos;
  const pct = (h) => `${(100 * h) / horas}%`;
  const dias = Array.from({ length: Math.floor(horas / 24) + 1 }, (_, i) => i * 24);

  return (
    <div className="chart bitacora" ref={ref} onMouseLeave={ocultar}>
      <div className="bitacora-eje" aria-hidden="true">
        <div />
        <div className="bitacora-dias">
          {dias.slice(0, -1).map((h) => (
            <span key={h} style={{ left: pct(h) }}>{fechaHora(desde, h).slice(0, 5)}</span>
          ))}
        </div>
      </div>
      {embarcaciones.map((e) => {
        const enMar = e.segmentos.reduce((s, x) => s + x.fin - x.ini, 0);
        return (
          <div className="bitacora-fila" key={e.ep}>
            <div className="bitacora-ep">{e.ep}</div>
            <div className="bitacora-carril" role="img" aria-label={`${e.ep}: ${Math.round(enMar)} horas en el mar en el periodo`}>
              {dias.map((h) => <span key={h} className="bitacora-linea" style={{ left: pct(h) }} />)}
              {e.segmentos.map((s, i) => {
                const a = ACTIVIDADES[s.act];
                return (
                  <span
                    key={i}
                    className="bitacora-seg"
                    style={{ left: pct(s.ini), width: `calc(${pct(s.fin - s.ini)} - 1px)`, background: a.color }}
                    onMouseMove={(ev) => mostrar(ev, (
                      <>
                        <strong>{e.ep}</strong>
                        {a.nombre}<br />
                        {fechaHora(desde, s.ini)} a {fechaHora(desde, s.fin)}<br />
                        {duracion(s.fin - s.ini)}
                      </>
                    ))}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <Tooltip tip={tip} />
    </div>
  );
}
