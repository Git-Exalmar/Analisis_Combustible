import { useCallback, useRef, useState } from 'react';

/** Tooltip que sigue al cursor dentro del contenedor del gráfico. */
export function useTooltip() {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  const mostrar = useCallback((evento, contenido) => {
    const caja = ref.current?.getBoundingClientRect();
    if (!caja) return;
    let x = evento.clientX - caja.left + 12;
    const y = evento.clientY - caja.top + 12;
    if (x > caja.width - 180) x -= 200;
    setTip({ x, y, contenido });
  }, []);
  const ocultar = useCallback(() => setTip(null), []);
  return { ref, tip, mostrar, ocultar };
}

export function Tooltip({ tip }) {
  if (!tip) return null;
  return (
    <div className="tooltip" role="status" style={{ left: tip.x, top: tip.y }}>
      {tip.contenido}
    </div>
  );
}
