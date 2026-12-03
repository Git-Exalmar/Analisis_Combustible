/** Mensajes de carga y error en la voz de la interfaz. */
export function Cargando() {
  return <p role="status" style={{ padding: '24px 0', color: 'var(--ink-2)' }}>Cargando datos…</p>;
}

export function ErrorCarga({ error }) {
  return (
    <div className="card" role="alert" style={{ marginTop: 12 }}>
      <div className="card-title status-critical">■ No se pudieron cargar los datos</div>
      <p className="card-sub">{error.message}. Revisa que el backend esté encendido y que VITE_API_URL apunte a él.</p>
    </div>
  );
}
