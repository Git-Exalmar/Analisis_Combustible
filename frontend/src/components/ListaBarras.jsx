/** Barras horizontales de un solo color (categorías nominales, EXA-017 §3.1). */
export default function ListaBarras({ items }) {
  const max = Math.max(...items.map((i) => i.valor));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((i) => (
        <div key={i.etiqueta} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, gap: 8 }}>
            <span>{i.etiqueta}</span>
            <span style={{ fontWeight: 600 }}>{i.texto}</span>
          </div>
          <div className="meter" role="img" aria-label={`${i.etiqueta}: ${i.texto}`}>
            <span style={{ width: `${(100 * i.valor) / max}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
