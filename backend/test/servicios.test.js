// Pruebas sin base de datos: node --test test/
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.LIMITE_SIN_DATOS_MIN = '60';
const { armarSegmentos, estadoActual, asignarFaenas } = await import('../src/servicios/actividad.js');
const { sumarHoras, fechaValida } = await import('../src/servicios/tiempo.js');

const fila = (ep, h, act) => ({ Embarcacion: ep, FechaRegistro: `2026-04-25T${h}:00`, Actividad: act });

test('une registros seguidos con la misma actividad', () => {
  const r = armarSegmentos([
    fila('A', '10:00', 'ida'), fila('A', '10:15', 'ida'), fila('A', '10:30', 'busqueda'),
    fila('A', '10:45', 'busqueda'), fila('A', '11:00', 'cala'),
  ]);
  assert.deepEqual(r[0].segmentos.map((s) => [s.actividad, s.ini.slice(11, 16), s.fin.slice(11, 16), s.registros]), [
    ['ida', '10:00', '10:30', 2], ['busqueda', '10:30', '11:00', 2], ['cala', '11:00', '11:15', 1],
  ]);
});

test('corta el segmento si hay un hueco de más de 45 min', () => {
  const r = armarSegmentos([fila('A', '10:00', 'ida'), fila('A', '12:00', 'ida')]);
  assert.equal(r[0].segmentos.length, 2);
  assert.equal(r[0].segmentos[0].fin, '2026-04-25T10:15:00');
});

test('separa embarcaciones', () => {
  const r = armarSegmentos([fila('A', '10:00', 'ida'), fila('B', '10:15', 'ida')]);
  assert.deepEqual(r.map((e) => e.ep), ['A', 'B']);
});

test('sin datos y posible entrada', () => {
  assert.equal(estadoActual({ Actividad: 'cala', MinDesdeUltimo: 300 }).actividadMostrada, 'sin_datos');
  assert.equal(estadoActual({ Actividad: 'entrada_cala', MinDesdeUltimo: 10 }).actividadMostrada, 'posible_entrada');
  assert.equal(estadoActual({ Actividad: 'cala', MinDesdeUltimo: 10 }).actividadMostrada, 'cala');
});

test('fechas: suma horas sin depender de la zona del servidor y rechaza texto inválido', () => {
  assert.equal(sumarHoras('2026-04-25T14:00:00', -120), '2026-04-20T14:00:00');
  assert.equal(sumarHoras('2026-04-25', 24), '2026-04-26T00:00:00');
  assert.throws(() => fechaValida("2026-04-25'; DROP TABLE x--", 'desde'));
});

test('fechas: se completan al formato ISO que entiende SQL Server', () => {
  assert.equal(fechaValida('2026-04-23T14:00', 'desde'), '2026-04-23T14:00:00');
  assert.equal(fechaValida('2026-04-23', 'desde'), '2026-04-23T00:00:00');
  assert.equal(fechaValida('2026-04-23T14:00:30', 'desde'), '2026-04-23T14:00:30');
});

test('viajes: de la salida de puerto al regreso, con calas y puertos', async () => {
  const { detectarViajes } = await import('../src/servicios/actividad.js');
  const f = (h, act, p = 'CALLAO', km = 20) => ({ FechaRegistro: `2026-04-25T${h}:00`, Actividad: act, PuertoCercano: p, DistPuertoKm: km });
  const v = detectarViajes([
    f('05:00', 'puerto', 'CHANCAY', 1), f('05:15', 'ida'), f('05:30', 'ida'), f('05:45', 'busqueda', 'CALLAO', 60),
    f('06:00', 'cala'), f('06:15', 'cala'), f('06:30', 'busqueda'), f('06:45', 'cala'), f('07:00', 'retorno'),
    f('07:15', 'puerto', 'CALLAO', 2),
    f('12:00', 'ida'), // salida corta: menos de 4 registros, no cuenta
  ]);
  assert.equal(v.length, 1);
  assert.deepEqual([v[0].inicio.slice(11, 16), v[0].fin.slice(11, 16), v[0].calas, v[0].puertoSalida, v[0].puertoLlegada],
    ['05:15', '07:15', 2, 'CHANCAY', 'CALLAO']);
  assert.equal(v[0].maxDistKm, 60);
});

test('viajes: un hueco de más de 3 h separa viajes', async () => {
  const { detectarViajes } = await import('../src/servicios/actividad.js');
  const f = (d, h) => ({ FechaRegistro: `2026-04-${d}T${h}:00`, Actividad: 'busqueda', PuertoCercano: 'CALLAO', DistPuertoKm: 30 });
  const v = detectarViajes([f(25, '01:00'), f(25, '01:15'), f(25, '01:30'), f(25, '02:15'), f(25, '09:00'), f(25, '09:15'), f(25, '09:30'), f(25, '10:15')]);
  assert.equal(v.length, 2);
});

test('viajes: una descarga cerca de puerto corta el viaje aunque el modelo diga "al garete"', async () => {
  const { detectarViajes } = await import('../src/servicios/actividad.js');
  const f = (d, h, act, km = 40, vel = 10) => ({ FechaRegistro: `2026-04-${d}T${h}:00`, Actividad: act, Velocidad: vel, PuertoCercano: 'CALLAO', DistPuertoKm: km });
  const v = detectarViajes([
    // viaje 1
    f(13, '20:00', 'ida'), f(13, '20:15', 'busqueda'), f(13, '20:30', 'cala', 40, 0.5), f(13, '20:45', 'retorno'), f(13, '21:00', 'retorno'),
    // descarga en chata: detenida a 6 km del puerto, el modelo la llama "espera"
    f(13, '21:15', 'espera', 6, 0.4), f(13, '21:30', 'espera', 6, 0.3), f(13, '21:45', 'espera', 6, 0.5),
    // viaje 2, sin pasar por la clase "puerto"
    f(13, '22:00', 'ida'), f(13, '22:15', 'ida'), f(13, '22:30', 'busqueda'), f(13, '22:45', 'cala', 40, 0.4), f(13, '23:00', 'retorno'),
  ]);
  assert.equal(v.length, 2);
  assert.equal(v[0].fin, '2026-04-13T21:15:00');
  assert.equal(v[1].inicio, '2026-04-13T22:00:00');
});

test('viajes: un solo registro lento cerca de puerto (maniobra) no corta el viaje', async () => {
  const { detectarViajes } = await import('../src/servicios/actividad.js');
  const f = (h, act, km = 40, vel = 10) => ({ FechaRegistro: `2026-04-13T${h}:00`, Actividad: act, Velocidad: vel, PuertoCercano: 'CALLAO', DistPuertoKm: km });
  const v = detectarViajes([f('20:00', 'ida', 12), f('20:15', 'ida', 8, 1.5), f('20:30', 'ida', 15), f('20:45', 'busqueda'), f('21:00', 'cala', 40, 0.5)]);
  assert.equal(v.length, 1);
});

test('calidad: cuenta por tipo y por embarcación, con señales perdidas', async () => {
  const { armarCalidad } = await import('../src/servicios/calidad.js');
  const r = armarCalidad(
    [{ ep: 'A', Registros: 100 }, { ep: 'B', Registros: 50 }],
    [
      { ep: 'A', Fecha: '2026-04-25T10:00:00', gal_h_error: 1, duplicado: 1, GalH: 6552 },
      { ep: 'A', Fecha: '2026-04-25T09:00:00', gal_h_error: 1 },
      { ep: 'B', Fecha: '2026-04-25T08:00:00', salto_posicion: 1 },
    ],
    [{ ep: 'B', Fecha: '2026-04-25T01:00:00', Hasta: '2026-04-25T04:00:00', Minutos: 180 }],
  );
  assert.deepEqual(r.totales, { registros: 150, conAnomalia: 3, embarcaciones: 2, senalesPerdidas: 1 });
  const n = Object.fromEntries(r.porTipo.map((t) => [t.clave, t.n]));
  assert.equal(n.gal_h_error, 2);
  assert.equal(n.senal_perdida, 1);
  assert.deepEqual(r.detalle[0].tipos, ['gal_h_error', 'duplicado']);
  assert.equal(r.porEmbarcacion[0].ep, 'A');
});

test('asignarFaenas: cada viaje detectado toma el viaje de faenas con más cruce', () => {
  const faenas = [
    { IdViaje: 1, Zarpe: '2026-04-12T10:00:00', FinViaje: '2026-04-14T00:43:00' },
    { IdViaje: 2, Zarpe: '2026-04-14T01:25:00', FinViaje: '2026-04-17T17:55:00' },
  ];
  const viajes = [
    { inicio: '2026-04-14T02:00:00', fin: '2026-04-15T06:00:00' },
    { inicio: '2026-04-16T03:00:00', fin: '2026-04-17T16:00:00' },
    { inicio: '2026-05-01T00:00:00', fin: '2026-05-01T08:00:00' },
  ];
  const r = asignarFaenas(viajes, faenas);
  assert.deepEqual(r.map((v) => v.idViajeFaena), [2, 2, null]);
});