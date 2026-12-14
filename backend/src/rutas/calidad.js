import { Router } from 'express';
import { consultar, consultarVarios } from '../db.js';
import { armarCalidad } from '../servicios/calidad.js';
import { fechaValida, sumarHoras } from '../servicios/tiempo.js';
import { horaReferencia } from '../servicios/referencia.js';

export const rutasCalidad = Router();
const DIAS_MAX = 31; // lee las tablas crudas de Perú Controls: periodos largos son lentos

// GET /api/calidad?desde=2026-04-01&hasta=2026-04-30   (por defecto, los últimos 7 días)
rutasCalidad.get('/', async (req, res, next) => {
  try {
    const hasta = req.query.hasta ? fechaValida(req.query.hasta, 'hasta') : (await horaReferencia()).ahora;
    const desde = req.query.desde ? fechaValida(req.query.desde, 'desde') : sumarHoras(hasta, -7 * 24);
    if (Date.parse(`${hasta}Z`) - Date.parse(`${desde}Z`) > DIAS_MAX * 24 * 3600e3) {
      return res.status(400).json({ error: `El periodo puede ser de ${DIAS_MAX} días como máximo` });
    }
    const [[totales, anomalos], huecos] = await Promise.all([
      consultarVarios('calidad_registros.sql', { desde, hasta }),
      consultar('calidad_huecos.sql', { desde, hasta }),
    ]);
    res.json({ desde, hasta, ...armarCalidad(totales ?? [], anomalos ?? [], huecos) });
  } catch (e) { next(e); }
});
