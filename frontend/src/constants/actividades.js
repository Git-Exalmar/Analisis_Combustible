// Cada actividad conserva su color en todas las pantallas (EXA-017 §3.1).
// Los colores viven en CSS (tokens.css) para que cambien con el tema.
// Familias: azul = navegación, naranja = búsqueda, verde azulado = cala, rojo = al garete, gris = puerto.
// La clave interna del modelo sigue siendo 'espera'; en pantalla se llama "Al garete".
// Entrada y salida de cala: rayas con el color de la cala, para que se lean como
// "parte de la cala" sin depender de un tono parecido (y se distingan en daltonismo).
const RAYAS_CALA = 'repeating-linear-gradient(135deg, var(--c-cala) 0 3px, var(--c-trans) 3px 6px)';

export const ACTIVIDADES = {
  // --- Grupos del resumen de temporada (vistas con datos de ejemplo) ---
  nav: { nombre: 'Navegación', detalle: 'Ida y retorno', color: 'var(--c-nav)', texto: 'var(--on-nav)' },
  busq: { nombre: 'Búsqueda', detalle: 'Búsqueda de cardumen', color: 'var(--c-busq)', texto: 'var(--on-busq)' },
  esp: { nombre: 'Al garete', detalle: 'Detenida a la deriva, sin calar', color: 'var(--c-esp)', texto: 'var(--on-esp)' },

  // --- Las 8 clases del modelo actividad_v1 ---
  ida: { nombre: 'Ida', detalle: 'Navegación hacia la zona de pesca', color: 'var(--c-nav)', texto: 'var(--on-nav)' },
  busqueda: { nombre: 'Búsqueda', detalle: 'Búsqueda de cardumen', color: 'var(--c-busq)', texto: 'var(--on-busq)' },
  entrada_cala: { nombre: 'Entrada a cala', detalle: 'Maniobra antes de calar', color: RAYAS_CALA, texto: 'var(--on-trans)' },
  cala: { nombre: 'Cala', detalle: 'Lance de pesca', color: 'var(--c-cala)', texto: 'var(--on-cala)' },
  salida_cala: { nombre: 'Salida de cala', detalle: 'Maniobra después de calar', color: RAYAS_CALA, texto: 'var(--on-trans)' },
  retorno: { nombre: 'Retorno', detalle: 'Navegación de vuelta a puerto', color: 'var(--c-ret)', texto: 'var(--on-ret)' },
  espera: { nombre: 'Al garete', detalle: 'Detenida a la deriva lejos de puerto, sin calar', color: 'var(--c-esp)', texto: 'var(--on-esp)' },
  puerto: { nombre: 'Puerto', detalle: 'Detenida en puerto', color: 'var(--c-port)', texto: 'var(--ink)' },

  // --- Estados que muestra la API ---
  posible_entrada: { nombre: 'Posible entrada a cala', detalle: 'Se confirma si el siguiente registro es cala', color: RAYAS_CALA, texto: 'var(--on-trans)' },
  sin_datos: { nombre: 'Sin datos', detalle: 'No transmite desde hace más de 60 min', color: 'transparent', texto: 'var(--ink-2)' },
};

export const ORDEN = ['nav', 'busq', 'cala', 'esp'];
export const ORDEN_DETALLE = ['ida', 'busqueda', 'entrada_cala', 'cala', 'salida_cala', 'retorno', 'espera', 'puerto'];

/** Agrupación para los contadores de la vista en vivo. */
export const GRUPOS_VIVO = [
  { clave: 'navegando', nombre: 'Navegando', actividades: ['ida', 'retorno'] },
  { clave: 'buscando', nombre: 'Buscando cardumen', actividades: ['busqueda'] },
  { clave: 'calando', nombre: 'Calando', actividades: ['posible_entrada', 'entrada_cala', 'cala', 'salida_cala'] },
  { clave: 'espera', nombre: 'Al garete', actividades: ['espera'] },
  { clave: 'puerto', nombre: 'En puerto', actividades: ['puerto'] },
  { clave: 'sin_datos', nombre: 'Sin datos', actividades: ['sin_datos'] },
];

// Paradas detectadas que nadie ha validado: es un estado, no una actividad.
export const POR_REVISAR = { nombre: 'Por revisar' };
