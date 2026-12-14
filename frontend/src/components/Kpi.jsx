const ICONO = { good: '▲', warn: '●', serious: '▼', critical: '■' };

export default function Kpi({ etiqueta, valor, unidad, variacion, estado }) {
  return (
    <div className="card" style={{ gap: 2 }}>
      <div className="kpi-label">{etiqueta}</div>
      <div className="kpi-value">{valor}</div>
      <div className="kpi-unit">{unidad}</div>
      {variacion && <div className={`kpi-delta status-${estado}`}>{ICONO[estado]} {variacion}</div>}
    </div>
  );
}
