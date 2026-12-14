# Panel de actividad de flota (frontend)

React + Vite. Muestra en vivo qué hace cada embarcación (8 actividades del modelo
actividad_v1) y, con datos de ejemplo por ahora, el resumen de temporada, el detalle
de viaje, las paradas por revisar y la calidad del modelo.

```powershell
npm.cmd install
npm.cmd run dev      # http://localhost:5173 ; la API (../backend) debe estar corriendo en el 3000
```

| Vista | Datos |
|---|---|
| En vivo | API real: `/flota/actual`, `/flota/bitacora`, `/stream` (SSE) |
| Resumen de temporada, Detalle de viaje, Paradas, Calidad | Ejemplo (`src/data/mock.js`) hasta que existan sus endpoints |

## Estructura

```
src/
├── api/client.js        Llamadas a la API (api.*) y datos de ejemplo (api.ejemplo.*)
├── api/useFlotaEnVivo.js  Suscripción SSE: se actualiza sola cuando corre el scoring
├── data/mock.js         Datos ficticios con la misma forma que devolverá la API
├── constants/actividades.js  Actividades, nombres y variables de color
├── theme/ThemeProvider.jsx   Tema claro/oscuro (se recuerda por navegador)
├── styles/tokens.css    Colores de ambos temas (estándar EXA-017 + modo oscuro validado)
├── components/          Piezas reutilizables: KPI, leyenda, gráficos, mapa, tooltip
└── pages/               EnVivo, Resumen, Viaje, Paradas, Calidad
```

## Endpoints pendientes en el backend (hoy con datos de ejemplo)

| Método | Ruta | Pantalla |
|---|---|---|
| GET | `/flota/resumen?temporada=&puerto=` | Resumen |
| GET | `/flota/bitacora?desde=&hasta=` | Resumen (bitácora) |
| GET | `/viajes/:id` | Detalle de viaje |
| GET | `/paradas?estado=` | Paradas por revisar |
| POST | `/paradas/:id/validacion` `{ tipo }` | Paradas por revisar |
| GET | `/modelo/metricas?version=` | Calidad del modelo |

## Colores

Modo claro: paleta categórica del estándar EXA-017 (slots 1–4).
Modo oscuro: mismos tonos con la luminosidad ajustada para el fondo `#0F1B27`,
validados (banda de luminosidad, separación con daltonismo, contraste ≥ 3:1).
