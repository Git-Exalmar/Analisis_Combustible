import { ACTIVIDADES, ORDEN } from '../constants/actividades.js';

export default function Legend({ actividades = ORDEN, extra, porRevisar = false }) {
  return (
    <ul className="legend" aria-label="Leyenda">
      {actividades.map((k) => (
        <li key={k}>
          <span className="swatch" style={{ background: ACTIVIDADES[k].color }} aria-hidden="true" />
          {ACTIVIDADES[k].nombre}{extra?.[k] ? `: ${extra[k]}` : ''}
        </li>
      ))}
      {porRevisar && (
        <li><span className="swatch-dash" aria-hidden="true" />Parada por revisar</li>
      )}
    </ul>
  );
}
