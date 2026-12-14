import { useRef, useState } from 'react';
import { ACTIVIDADES } from '../constants/actividades.js';
import { corta, iso, num } from './formato.js';

const HUECO_MAX_MS = 45 * 60e3;
const PASO_MS = 15 * 60e3;
const HORA = 3600e3;

/** Recorrido de una medida como trazo SVG (0–1000 en x, 0–100 en y), cortado en los huecos. */
function trazo(puntos, campo, max, x) {
  let d = '';
  puntos.forEach((p, i) => {
    const v = p[campo];
    if (v == null) return;
    const nuevo = i === 0 || p.t - puntos[i - 1].t > HUECO_MAX_MS || puntos[i - 1][campo] == null;
    d += `${nuevo ? 'M' : 'L'}${x(p.t).toFixed(1)},${(100 - (100 * Math.min(v, max)) / max).toFixed(1)} `;
  });
  return d;
}

/** Marcas del eje: el paso más chico (1, 2, 3, 6, 12 o 24 h) que deje como máximo 10 marcas. */
function marcasEje(a, b) {
  const paso = [1, 2, 3, 6, 12, 24].find((h) => (b - a) / (h * HORA) <= 10) ?? 48;
  const marcas = [];
  for (let t = Math.ceil(a / (paso * HORA)) * paso * HORA; t <= b; t += paso * HORA) marcas.push(t);
  return marcas;
}

/**
 * Franja de actividad + velocidad + RPM + consumo, con:
 *  - cursor compartido (también mueve la embarcación en el mapa),
 *  - arrastrar sobre un gráfico para acercar,
 *  - clic en una actividad para acercar a ella,
 *  - barra de navegación con dos tiradores para elegir el periodo.
 */
export default function LineaTiempo({ puntos, segmentos, rango, ventana, onVentana, cursor, onCursor }) {
  const [a, b] = ventana;
  const span = b - a;
  const x = (t) => (1000 * (t - a)) / span;
  const pct = (t) => `${(100 * (t - a)) / span}%`;
  const [arrastre, setArrastre] = useState(null);
  const refs = useRef([]);

  const visibles = puntos.filter((p) => p.t >= a - PASO_MS && p.t <= b + PASO_MS);
  const segVisibles = segmentos.filter((s) => s.t1 > a && s.t0 < b);
  const maxGal = Math.max(10, Math.ceil(Math.max(0, ...visibles.map((p) => p.GalH ?? 0)) / 10) * 10);
  const graficos = [
    { campo: 'Velocidad', etiqueta: 'Velocidad (nudos)', max: 14, ticks: [5, 10], dec: 1, unidad: 'nudos', alto: 120 },
    { campo: 'Rpm', etiqueta: 'RPM', max: 1400, ticks: [500, 1000], dec: 0, unidad: 'rpm', alto: 100 },
    { campo: 'GalH', etiqueta: 'Consumo (gal/h)', max: maxGal, ticks: [maxGal / 2, maxGal], dec: 1, unidad: 'gal/h', alto: 100 },
  ];

  const tiempoEn = (ev, el) => {
    const caja = el.getBoundingClientRect();
    return a + Math.min(Math.max((ev.clientX - caja.left) / caja.width, 0), 1) * span;
  };
  const masCercano = (t) => {
    let mejor = null;
    for (const p of visibles) if (!mejor || Math.abs(p.t - t) < Math.abs(mejor.t - t)) mejor = p;
    return mejor;
  };

  const eventos = (i) => ({
    onMouseDown: (ev) => { const t = tiempoEn(ev, refs.current[i]); setArrastre({ t0: t, t1: t }); },
    onMouseMove: (ev) => {
      const t = tiempoEn(ev, refs.current[i]);
      if (arrastre) setArrastre((s) => ({ ...s, t1: t }));
      const p = masCercano(t);
      onCursor(p ? p.t : null);
    },
    onMouseUp: () => {
      if (arrastre && Math.abs(arrastre.t1 - arrastre.t0) > PASO_MS) {
        onVentana([Math.min(arrastre.t0, arrastre.t1), Math.max(arrastre.t0, arrastre.t1)]);
      }
      setArrastre(null);
    },
    onMouseLeave: () => { setArrastre(null); onCursor(null); },
  });

  // Mover la ventana completa arrastrándola en la barra de periodo
  const refNavegador = useRef(null);
  const moviendo = useRef(null);
  const iniciarMover = (ev) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    moviendo.current = { x0: ev.clientX, a0: a, b0: b, ancho: refNavegador.current.getBoundingClientRect().width };
  };
  const mover = (ev) => {
    const m = moviendo.current;
    if (!m) return;
    let d = ((ev.clientX - m.x0) / m.ancho) * (rango[1] - rango[0]);
    d = Math.max(rango[0] - m.a0, Math.min(rango[1] - m.b0, d));
    onVentana([m.a0 + d, m.b0 + d]);
  };
  const terminarMover = () => { moviendo.current = null; };

  const pCursor = cursor != null ? visibles.find((p) => p.t === cursor) : null;
  const segCursor = pCursor && segmentos.find((s) => pCursor.t >= s.t0 && pCursor.t < s.t1);
  const marcas = marcasEje(a, b);
  const total = rango[1] - rango[0];
  const pctTotal = (t) => `${(100 * (t - rango[0])) / total}%`;
  const redondear = (t) => Math.round(t / PASO_MS) * PASO_MS;

  return (
    <div className="chart">
      <div className="tl">
        {/* Barra de periodo arriba: es el control (qué tramo ver); la franja de actividad queda pegada
            a los gráficos porque muestra el detalle del tramo elegido, alineado con ellos. */}
        <div className="tl-label">Periodo</div>
        <div className="navegador-fila">
          <div className="navegador" ref={refNavegador}>
            <div className="navegador-banda">
              {segmentos.map((s, i) => (
                <span key={i} style={{ left: pctTotal(s.t0), width: `${(100 * (s.t1 - s.t0)) / total}%`, background: ACTIVIDADES[s.actividad]?.color }} />
              ))}
            </div>
            <span className="navegador-fuera" style={{ left: 0, width: pctTotal(a) }} />
            <span className="navegador-fuera" style={{ left: pctTotal(b), right: 0 }} />
            <span className={`navegador-ventana${a === rango[0] && b === rango[1] ? '' : ' movible'}`}
              style={{ left: pctTotal(a), width: `${(100 * span) / total}%` }}
              title="Arrastra para mover el periodo" onPointerDown={iniciarMover} onPointerMove={mover} onPointerUp={terminarMover} />
            <input type="range" aria-label="Inicio del periodo" min={rango[0]} max={rango[1]} step={PASO_MS} value={a}
              onChange={(e) => onVentana([Math.min(redondear(Number(e.target.value)), b - HORA), b])} />
            <input type="range" aria-label="Fin del periodo" min={rango[0]} max={rango[1]} step={PASO_MS} value={b}
              onChange={(e) => onVentana([a, Math.max(redondear(Number(e.target.value)), a + HORA)])} />
          </div>
          <div className="tl-acciones">
            <span>{corta(iso(a))} a {corta(iso(b))}</span>
            <button type="button" className="btn" onClick={() => onVentana(rango)} disabled={a === rango[0] && b === rango[1]}>Ver todo</button>
          </div>
        </div>

        <div className="tl-label">Actividad</div>
        <div className="tl-banda" role="img" aria-label="Secuencia de actividades">
          {segVisibles.map((s, i) => {
            const t0 = Math.max(s.t0, a);
            const t1 = Math.min(s.t1, b);
            const act = ACTIVIDADES[s.actividad];
            return (
              <span key={i} className="clic" title={`${act?.nombre ?? s.actividad}: ${corta(iso(s.t0))} a ${corta(iso(s.t1))}`}
                style={{ left: pct(t0), width: `calc(${(100 * (t1 - t0)) / span}% - 1px)`, background: act?.color }}
                onClick={() => onVentana([s.t0 - HORA, s.t1 + HORA])} />
            );
          })}
        </div>

        {graficos.map((g, i) => (
          <div key={g.campo} style={{ display: 'contents' }}>
            <div className="tl-label">{g.etiqueta}</div>
            <div ref={(el) => { refs.current[i] = el; }} className={`tl-plot${arrastre ? ' arrastrando' : ''}`}
              style={{ height: g.alto, cursor: 'crosshair', userSelect: 'none' }} {...eventos(i)}>
              {segVisibles.filter((s) => s.actividad === 'cala').map((s, k) => (
                <span key={k} className="tl-sombra cala" style={{ left: pct(Math.max(s.t0, a)), width: `${(100 * (Math.min(s.t1, b) - Math.max(s.t0, a))) / span}%` }} />
              ))}
              {g.ticks.map((t) => (
                <span key={t}>
                  <span className="tl-grid" style={{ top: `${100 - (100 * t) / g.max}%` }} />
                  <span className="tl-y" style={{ top: `${100 - (100 * t) / g.max}%` }}>{num(t)}</span>
                </span>
              ))}
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label={g.etiqueta} style={{ overflow: 'hidden' }}>
                <path d={trazo(visibles, g.campo, g.max, x)} style={{ fill: 'none', stroke: 'var(--brand)', strokeWidth: 2, strokeLinejoin: 'round' }} vectorEffect="non-scaling-stroke" />
              </svg>
              {arrastre && (
                <span className="tl-seleccion" style={{ left: pct(Math.min(arrastre.t0, arrastre.t1)), width: `${(100 * Math.abs(arrastre.t1 - arrastre.t0)) / span}%` }} />
              )}
              {pCursor && <span className="tl-cursor" style={{ left: pct(pCursor.t) }} />}
              {pCursor && i === 0 && (
                <div className="tooltip" style={{ left: `min(calc(${pct(pCursor.t)} + 12px), calc(100% - 200px))`, top: 6 }}>
                  <strong>{corta(pCursor.FechaRegistro)}</strong>
                  {ACTIVIDADES[segCursor?.actividad ?? pCursor.Actividad]?.nombre}<br />
                  Velocidad: {num(pCursor.Velocidad ?? 0, 1)} nudos<br />
                  RPM: {num(pCursor.Rpm ?? 0)}<br />
                  Consumo: {pCursor.GalH == null ? 'sin dato' : `${num(pCursor.GalH, 1)} gal/h`}
                </div>
              )}
            </div>
          </div>
        ))}

        <div />
        <div className="tl-eje" aria-hidden="true">
          {marcas.map((t) => {
            const texto = iso(t);
            return <span key={t} style={{ left: pct(t) }}>{texto.slice(11, 13) === '00' ? corta(texto).slice(0, 5) : `${texto.slice(11, 13)}:00`}</span>;
          })}
        </div>

      </div>
    </div>
  );
}