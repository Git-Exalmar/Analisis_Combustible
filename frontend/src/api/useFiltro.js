import { useCallback, useState } from 'react';

// Filtros que se mantienen al cambiar de pestaña (y al recargar la página en la misma pestaña).
// Se guardan en memoria y en sessionStorage; si el navegador no deja usar sessionStorage
// (modo privado, bloqueado), siguen funcionando en memoria.
const memoria = new Map();
const PREFIJO = 'panel-flota:';

function leer(clave) {
  if (memoria.has(clave)) return memoria.get(clave);
  try {
    const texto = sessionStorage.getItem(PREFIJO + clave);
    if (texto != null) return JSON.parse(texto);
  } catch { /* sin sessionStorage: solo memoria */ }
  return undefined;
}

function guardar(clave, valor) {
  memoria.set(clave, valor);
  try { sessionStorage.setItem(PREFIJO + clave, JSON.stringify(valor)); } catch { /* sin sessionStorage */ }
}

/** Igual que useState, pero el valor sobrevive al cambiar de pestaña. `clave` debe ser única por filtro. */
export function useFiltro(clave, inicial) {
  const [valor, setValor] = useState(() => {
    const guardado = leer(clave);
    return guardado === undefined ? inicial : guardado;
  });
  const fijar = useCallback((nuevo) => {
    setValor((previo) => {
      const v = typeof nuevo === 'function' ? nuevo(previo) : nuevo;
      guardar(clave, v);
      return v;
    });
  }, [clave]);
  return [valor, fijar];
}