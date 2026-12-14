import { Router } from 'express';
import { consultar } from '../db.js';
import { fechaValida, sumarHoras } from '../servicios/tiempo.js';
import { horaReferencia } from '../servicios/referencia.js';
import { armarResumen, armarSegmentos, estadoActual } from '../servicios/actividad.js';

export const rutasFlota = Router();

/** Estado actual de cada embarcación. */
export async function flotaActual() {
  const { ahora, modo, ultimoDato } = await horaReferencia();
  const filas = await consultar('flota_actual.sql', { ahora });
  return { ahora, modo, ultimoDato, embarcaciones: filas.map(estadoActual) };
}

// GET /api/flota/actual
rutasFlota.get('/actual', async (req, res, next) => {
  try { res.json(await flotaActual()); } catch (e) { next(e); }
});

// GET /api/flota/bitacora?desde=2026-04-20&hasta=2026-04-25   (por defecto: últimas 120 h)
rutasFlota.get('/bitacora', async (req, res, next) => {
  try {
    const hasta = req.query.hasta ? fechaValida(req.query.hasta, 'hasta') : (await horaReferencia()).ahora;
    const desde = req.query.desde ? fechaValida(req.query.desde, 'desde') : sumarHoras(hasta, -120);
    const filas = await consultar('bitacora.sql', { desde, hasta });
    res.json({ desde, hasta, embarcaciones: armarSegmentos(filas) });
  } catch (e) { next(e); }
});

// GET /api/flota/trazas?horas=12   (trayectorias recientes para el mapa en vivo; máximo 72 h)
rutasFlota.get('/trazas', async (req, res, next) => {
  try {
    const horas = Math.min(Math.max(Number(req.query.horas) || 12, 1), 72);
    const hasta = (await horaReferencia()).ahora;
    const desde = sumarHoras(hasta, -horas);
    const filas = await consultar('trazas.sql', { desde, hasta });
    const porEp = new Map();
    for (const f of filas) {
      if (!porEp.has(f.Embarcacion)) porEp.set(f.Embarcacion, []);
      porEp.get(f.Embarcacion).push({
        fecha: f.FechaRegistro, lat: f.Latitud, lon: f.Longitud, velocidad: f.Velocidad, actividad: f.Actividad,
      });
    }
    res.json({ desde, hasta, embarcaciones: [...porEp].map(([ep, puntos]) => ({ ep, puntos })) });
  } catch (e) { next(e); }
});

// GET /api/flota/rango   (primer y último dato disponible)
rutasFlota.get('/rango', async (req, res, next) => {
  try {
    const [r] = await consultar('rango.sql');
    res.json({ ...r, ...(await horaReferencia()) });
  } catch (e) { next(e); }
});

// GET /api/flota/resumen?desde=2026-04-01&hasta=2026-07-31   (horas, combustible y calas por embarcación)
rutasFlota.get('/resumen', async (req, res, next) => {
  try {
    const hasta = req.query.hasta ? fechaValida(req.query.hasta, 'hasta') : (await horaReferencia()).ahora;
    const desde = req.query.desde ? fechaValida(req.query.desde, 'desde') : sumarHoras(hasta, -30 * 24);
    // Máximo 6 meses (186 días): periodos más largos hacen la consulta demasiado lenta
    if (Date.parse(`${hasta}Z`) - Date.parse(`${desde}Z`) > 186 * 24 * 3600e3) {
      return res.status(400).json({ error: 'El periodo del resumen puede ser de 6 meses como máximo' });
    }
    const filas = await consultar('resumen.sql', { desde, hasta });
    res.json({ desde, hasta, embarcaciones: armarResumen(filas) });
  } catch (e) { next(e); }
});
