import { ACTIVIDADES, ORDEN } from '../constants/actividades.js';
import { num } from './formato.js';
import { Tooltip, useTooltip } from './useTooltip.jsx';

/** Horas legibles: "45 min", "2.8 h", "136 h". */
export function horasTexto(h) {
  if (h < 1) return `${Math.round(h * 60)} min`;
  return h < 10 ? `${num(h, 1)} h` : `${num(h)} h`;
}

/** Barras al 100 %: reparto del tiempo por actividad, una por embarcación. */
export default function BarrasApiladas({ filas }) {
  const { ref, tip, mostrar, ocultar } = useTooltip();
  return (
    <div className="chart" ref={ref} onMouseLeave={ocultar} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {filas.map((f) => (
        <div key={f.ep} className="apilada-fila">
          <div className="apilada-ep">{f.ep}</div>
          <div className="apilada-barra" role="img"
            aria-label={`${f.ep}: ${ORDEN.map((k) => `${ACTIVIDADES[k].nombre} ${f.pct[k]} %`).join(', ')}`}>
            {ORDEN.map((k) => (
              <span key={k} style={{ width: `${f.pct[k]}%`, background: ACTIVIDADES[k].color, color: ACTIVIDADES[k].texto }}
                onMouseMove={(ev) => mostrar(ev, (
                  <><strong>{f.ep}</strong>{ACTIVIDADES[k].nombre}: {f.pct[k]} %<br />{horasTexto((f.horas * f.pct[k]) / 100)} de {horasTexto(f.horas)} en el mar</>
                ))}>
                {/* Con espacio: porcentaje y horas; si el tramo es angosto, solo el porcentaje */}
                {f.pct[k] >= 16 ? `${f.pct[k]} % · ${horasTexto((f.horas * f.pct[k]) / 100)}` : f.pct[k] >= 7 ? `${f.pct[k]} %` : ''}
              </span>
            ))}
          </div>
          <div className="apilada-total">{horasTexto(f.horas)}</div>
        </div>
      ))}
      <Tooltip tip={tip} />
    </div>
  );
}