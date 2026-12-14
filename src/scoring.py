"""Scoring en tiempo real: telemetría reciente -> actividad de cada registro.

Usa EXACTAMENTE las mismas funciones que el entrenamiento (limpieza, distancia
a puerto y variables), para que el modelo vea en producción lo mismo que vio al entrenar.
"""
import datetime as dt

import joblib
import numpy as np
import pandas as pd
import pyodbc

from src.config import DIR_MODELOS, cadena_conexion
from src.db import leer_sql
from src.limpieza import limpiar_telemetria
from src.puertos import distancia_puerto
from src.variables import construir_variables

UTC_OFFSET_PERU = -5   # Perú no cambia de horario; Azure (servidor y contenedor) trabaja en UTC
KM_POR_MILLA = 1.852
RADIO_PUERTO_MN = 3    # regla de negocio: "al garete" a 3 mn o menos de un puerto es estar en puerto

COLUMNAS_TABLA = {   # columna del DataFrame -> columna de ml.ActividadEmbarcacion
    "ep": "Embarcacion", "fecha": "FechaRegistro", "Latitud": "Latitud", "Longitud": "Longitud",
    "Velocidad": "Velocidad", "rpm": "Rpm", "gal_h": "GalH", "PuertoCercano": "PuertoCercano",
    "DistPuertoKm": "DistPuertoKm", "Actividad": "Actividad", "Probabilidad": "Probabilidad",
    "P_ida": "P_ida", "P_busqueda": "P_busqueda", "P_entrada_cala": "P_entrada_cala",
    "P_cala": "P_cala", "P_salida_cala": "P_salida_cala", "P_retorno": "P_retorno",
    "P_espera": "P_espera", "P_puerto": "P_puerto", "TipoEtiqueta": "TipoEtiqueta",
    "VersionModelo": "VersionModelo", "FechaProceso": "FechaProceso",
}


def ahora_peru() -> dt.datetime:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=UTC_OFFSET_PERU)).replace(tzinfo=None, microsecond=0)


def cargar_paquete(nombre="actividad_v1.joblib") -> dict:
    p = joblib.load(DIR_MODELOS / nombre)
    if "puertos" not in p:
        raise ValueError("El paquete no trae los puertos. Ejecuta la celda que los agrega (paso 11).")
    return p


def leer_telemetria_reciente(horas: float, ahora: dt.datetime | None = None) -> pd.DataFrame:
    hasta = ahora or ahora_peru()
    desde = hasta - dt.timedelta(hours=horas)
    with pyodbc.connect(cadena_conexion("telemetria")) as conn:
        return pd.read_sql(leer_sql("scoring/telemetria_reciente.sql"), conn,
                           params=[desde, hasta, desde, hasta])


def ultima_fecha_escrita(fuente="telemetria") -> dt.datetime | None:
    """Fecha del último registro ya clasificado en ml.ActividadEmbarcacion (None si la tabla está vacía)."""
    with pyodbc.connect(cadena_conexion(fuente)) as conn:
        return conn.execute("SELECT MAX(FechaRegistro) FROM ml.ActividadEmbarcacion").fetchone()[0]


def puntuar(tel: pd.DataFrame, paquete: dict, ahora: dt.datetime | None = None) -> pd.DataFrame:
    t = limpiar_telemetria(tel)
    t = distancia_puerto(t, paquete["puertos"])
    t = construir_variables(t)
    if t.empty:  # nada que clasificar (sin telemetría o todo descartado por la limpieza)
        return pd.DataFrame()

    modelo = paquete["modelo"]
    proba = modelo.predict_proba(t[paquete["variables"]])
    clases = np.array(modelo.classes_)

    res = t[["ep", "fecha", "Latitud", "Longitud", "Velocidad", "rpm", "gal_h",
             "PuertoCercano", "DistPuertoKm"]].copy()
    for i, c in enumerate(clases):
        res[f"P_{c}"] = proba[:, i]
    res["Actividad"] = clases[proba.argmax(axis=1)]
    res["Probabilidad"] = proba.max(axis=1)
    aplicar_reglas(res)
    res["TipoEtiqueta"] = "provisional"
    res["VersionModelo"] = paquete["version"]
    res["FechaProceso"] = ahora or ahora_peru()
    return res.reset_index(drop=True)


def aplicar_reglas(res: pd.DataFrame) -> pd.DataFrame:
    """Reglas de negocio sobre la predicción del modelo (las probabilidades P_* no se tocan).

    Al garete a RADIO_PUERTO_MN millas o menos de un puerto -> puerto (descargas en chata, fondeo).
    Solo cambia "al garete" (clave 'espera'): ida, retorno y las demás actividades se respetan.
    La probabilidad pasa a ser P(espera) + P(puerto): la confianza de que está detenida ahí.
    """
    regla = (res["Actividad"] == "espera") & (res["DistPuertoKm"] <= RADIO_PUERTO_MN * KM_POR_MILLA)
    res.loc[regla, "Probabilidad"] = res.loc[regla, "P_espera"] + res.loc[regla, "P_puerto"]
    res.loc[regla, "Actividad"] = "puerto"
    return res


def ultimo_por_embarcacion(res: pd.DataFrame, ahora: dt.datetime) -> pd.DataFrame:
    """Minutos desde el último registro de cada embarcación (no es el retraso de Perú Controls:
    también crece si la embarcación dejó de transmitir)."""
    u = res.groupby("ep")["fecha"].max().rename("UltimoRegistro").to_frame()
    u["MinDesdeUltimo"] = (ahora - u["UltimoRegistro"]).dt.total_seconds() / 60
    return u.sort_values("MinDesdeUltimo")


def escribir_sql(nuevos: pd.DataFrame, desde: dt.datetime, hasta: dt.datetime, fuente="telemetria") -> int:
    """Reemplaza en ml.ActividadEmbarcacion lo que hay entre `desde` y `hasta`.
    Borrar + insertar en una sola transacción: si algo falla, no queda a medias,
    y si el proceso se ejecuta dos veces el resultado es el mismo."""
    d = nuevos[list(COLUMNAS_TABLA)].rename(columns=COLUMNAS_TABLA)
    filas = d.astype(object).where(d.notna(), None).values.tolist()
    cols = ", ".join(d.columns)
    marcas = ", ".join("?" * len(d.columns))
    conn = pyodbc.connect(cadena_conexion(fuente), autocommit=False)
    try:
        cur = conn.cursor()
        cur.fast_executemany = True
        cur.execute("DELETE FROM ml.ActividadEmbarcacion WHERE FechaRegistro >= ? AND FechaRegistro <= ?",
                    desde, hasta)
        if filas:
            cur.executemany(f"INSERT INTO ml.ActividadEmbarcacion ({cols}) VALUES ({marcas})", filas)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return len(filas)


def registrar_proceso(fuente="telemetria", **campos) -> None:
    cols = ", ".join(campos)
    with pyodbc.connect(cadena_conexion(fuente), autocommit=True) as conn:
        conn.execute(f"INSERT INTO ml.ProcesoScoring ({cols}) VALUES ({', '.join('?' * len(campos))})",
                     *campos.values())