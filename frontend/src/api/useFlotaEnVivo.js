import { useEffect, useState } from 'react';
import { api } from './client.js';

/** Se suscribe al canal SSE de la API. El navegador reconecta solo si se corta.
 *  Devuelve { datos, conexion: 'conectando' | 'en_vivo' | 'reconectando', recibido }. */
export function useFlotaEnVivo() {
  const [estado, setEstado] = useState({ datos: null, conexion: 'conectando', recibido: null });

  useEffect(() => {
    const fuente = new EventSource(api.urlStream);
    fuente.addEventListener('flota', (e) => {
      setEstado({ datos: JSON.parse(e.data), conexion: 'en_vivo', recibido: new Date() });
    });
    fuente.addEventListener('aviso', () => setEstado((s) => ({ ...s, conexion: 'reconectando' })));
    fuente.onerror = () => setEstado((s) => ({ ...s, conexion: 'reconectando' }));
    return () => fuente.close();
  }, []);

  return estado;
}
