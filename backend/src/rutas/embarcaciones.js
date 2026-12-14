import { Router } from 'express';
import { consultar } from '../db.js';
import { fechaValida, sumarHoras } from '../servicios/tiempo.js';
import { horaReferencia } from '../servicios/referencia.js';
import { armarSegmentos, asignarFaenas, detectarViajes } from '../servicios/actividad.js';

export const rutasEmbarcaciones = Router();

// GET /api/embarcaciones/CUZCO%204/registros?desde=...&hasta=...   (por defecto: últimas 48 h)
rutasEmbarcaciones.get('/:ep/registros', async (req, res, next) => {
  try {
    const ep = String(req.params.ep).trim().toUpperCase().slice(0, 50);
    const hasta = req.query.hasta ? fechaValida(req.query.hasta, 'hasta') : (await horaReferencia()).ahora;
    const desde = req.query.desde ? fechaValida(req.query.desde, 'desde') : sumarHoras(hasta, -48);
    const registros = await consultar('registros_embarcacion.sql', { ep, desde, hasta });
    const segmentos = armarSegmentos(registros.map((r) => ({ ...r, Embarcacion: ep })))[0]?.segmentos ?? [];
    res.json({ ep, desde, hasta, registros, segmentos });
  } catch (e) { next(e); }
});

// GET /api/embarcaciones/CUZCO%204/viajes?desde=...&hasta=...   (viajes detectados con la telemetría; por defecto, 30 días)
rutasEmbarcaciones.get('/:ep/viajes', async (req, res, next) => {
  try {
    const ep = String(req.params.ep).trim().toUpperCase().slice(0, 50);
    const hasta = req.query.hasta ? fechaValida(req.query.hasta, 'hasta') : (await horaReferencia()).ahora;
    const desde = req.query.desde ? fechaValida(req.query.desde, 'desde') : sumarHoras(hasta, -30 * 24);
    const [filas, faenas] = await Promise.all([
      consultar('viajes_embarcacion.sql', { ep, desde, hasta }),
      // Si la tabla aún no existe, los viajes se muestran igual (sin la comparación)
      consultar('combustible_viajes.sql', { ep, desde, hasta }).catch((e) => {
        console.warn('combustible_viajes:', e.message);
        return [];
      }),
    ]);
    res.json({ ep, desde, hasta, viajes: asignarFaenas(detectarViajes(filas), faenas), faenas });
  } catch (e) { next(e); }
});
