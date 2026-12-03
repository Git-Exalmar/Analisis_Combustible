// Conexión a SQL Server: UN pool compartido por toda la API (abrir una conexión
// por petición sería lento). Las consultas viven en /sql, igual que en Python.
import { readFileSync } from 'node:fs';
import sql from 'mssql';
import { config } from './config.js';

const DIR_SQL = new URL('../sql/', import.meta.url);
const cache = new Map();
let pool = null;

function leerSql(nombre) {
  if (!cache.has(nombre)) cache.set(nombre, readFileSync(new URL(nombre, DIR_SQL), 'utf8'));
  return cache.get(nombre);
}

let conectando = null;

/** Devuelve el pool ya conectado. Si varias consultas llegan a la vez mientras se conecta,
 *  todas esperan la MISMA conexión (antes usaban el pool antes de que terminara de conectarse
 *  y fallaban con "Connection is closed"). Si la conexión se cayó, se crea una nueva. */
async function obtenerPool() {
  if (pool?.connected) return pool;
  if (!conectando) {
    const nuevo = new sql.ConnectionPool(config.db());
    nuevo.on('error', () => { if (pool === nuevo) pool = null; });
    conectando = nuevo.connect()
      .then(() => { pool = nuevo; return nuevo; })
      .finally(() => { conectando = null; });
  }
  return conectando;
}

async function ejecutar(archivo, parametros, reintento = true) {
  const p = await obtenerPool();
  const req = p.request();
  for (const [nombre, valor] of Object.entries(parametros)) {
    req.input(nombre, sql.VarChar(50), valor);
  }
  try {
    return await req.query(leerSql(archivo));
  } catch (e) {
    // Conexión cerrada (red caída, VPN, Azure cerró la conexión inactiva): un reintento con conexión nueva
    if (reintento && ['ECONNCLOSED', 'ESOCKET', 'ENOTOPEN'].includes(e.code)) {
      if (pool === p) pool = null;
      return ejecutar(archivo, parametros, false);
    }
    throw e;
  }
}

export async function consultar(archivo, parametros = {}) {
  return (await ejecutar(archivo, parametros)).recordset;
}

/** Para los .sql que devuelven varios resultados (varios SELECT): devuelve la lista de tablas. */
export async function consultarVarios(archivo, parametros = {}) {
  return (await ejecutar(archivo, parametros)).recordsets;
}

export async function cerrar() {
  if (pool) await pool.close();
  pool = null;
}