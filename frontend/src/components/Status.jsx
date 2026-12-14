const ICONO = { good: '▲', warn: '●', serious: '▼', critical: '■' };

export default function Status({ estado, children }) {
  return <span className={`status-${estado}`} style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{ICONO[estado]} {children}</span>;
}
