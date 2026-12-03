import { ACTIVIDADES } from '../constants/actividades.js';

/** Actividad con su color y su nombre (nunca solo color: EXA-017). */
/** `texto` reemplaza el nombre, por ejemplo "Cala 2". */
export default function ChipActividad({ actividad, texto }) {
  const a = ACTIVIDADES[actividad] ?? { nombre: actividad, color: 'var(--ink-3)' };
  return (
    <span className="chip-act" title={a.detalle}>
      {actividad === 'sin_datos'
        ? <span className="swatch-vacio" aria-hidden="true" />
        : <span className="swatch" style={{ background: a.color }} aria-hidden="true" />}
      {texto ?? a.nombre}
    </span>
  );
}