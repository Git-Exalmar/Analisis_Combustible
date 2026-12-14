"""Carga histórica: clasifica TODA la telemetría disponible y la escribe en ml.ActividadEmbarcacion.

Usa los parquet de data/raw/telemetria (las 4 fuentes: 2025 y 2026), así que primero conviene
actualizarlos con:   py -m scripts.extraer_datos telemetria

Uso (desde la raíz del proyecto):
    py -m scripts.backfill                         # prueba: resumen por mes, no escribe nada
    py -m scripts.backfill --destino sql           # escribe todo, mes por mes
    py -m scripts.backfill --desde 2026-04-01 --destino sql

Clasifica cada embarcación con TODA su historia de una vez. Como las variables solo usan el
pasado, el resultado de cada registro es el mismo que habría dado el proceso en vivo (con la
ventaja de que el contexto del viaje no se corta a las 120 h).
Todos los registros se clasifican, tengan o no faena: el modelo solo necesita la telemetría.
"""
import argparse
import datetime as dt
import time

import pandas as pd

from src.config import DIR_DATA_RAW
from src.scoring import ahora_peru, cargar_paquete, escribir_sql, puntuar, registrar_proceso


def main():
    ap = argparse.ArgumentParser(description="Clasifica toda la telemetría histórica")
    ap.add_argument("--desde", default="2025-01-01", help="primer día a escribir (AAAA-MM-DD)")
    ap.add_argument("--hasta", default=None, help="último día a escribir (por defecto, hoy)")
    ap.add_argument("--destino", choices=["archivo", "sql"], default="archivo")
    a = ap.parse_args()

    inicio = time.time()
    hoy = ahora_peru()
    desde = pd.Timestamp(a.desde)
    hasta = pd.Timestamp(a.hasta) + pd.Timedelta(days=1) if a.hasta else pd.Timestamp(hoy)

    paquete = cargar_paquete()
    archivos = sorted((DIR_DATA_RAW / "telemetria").glob("*.parquet"))
    tel = pd.concat([pd.read_parquet(f) for f in archivos], ignore_index=True)
    print(f"Leídos {len(tel):,} registros de {len(archivos)} archivos ({', '.join(f.stem for f in archivos)})")

    res = puntuar(tel, paquete, hoy)
    res = res[(res["fecha"] >= desde) & (res["fecha"] < hasta)]
    print(f"Clasificados: {len(res):,} registros entre {desde:%Y-%m-%d} y {hasta:%Y-%m-%d} "
          f"({time.time() - inicio:.0f} s)\n")

    meses = res["fecha"].dt.to_period("M")
    resumen = (res.groupby(meses)
                  .agg(registros=("ep", "size"), embarcaciones=("ep", "nunique"))
                  .join(res.groupby(meses)["Actividad"].value_counts(normalize=True).unstack(fill_value=0).round(2)))
    print(resumen.to_string(), "\n")

    if a.destino == "archivo":
        print("Modo prueba: no se escribió nada. Para cargar a la base agrega --destino sql")
        return

    total = 0
    for mes, grupo in res.groupby(meses):
        ini = max(mes.start_time, desde).to_pydatetime()
        fin = min(mes.end_time, hasta - pd.Timedelta(seconds=1)).floor("s").to_pydatetime()
        n = escribir_sql(grupo, ini, fin)
        total += n
        print(f"  {mes}: {n:,} registros escritos")

    registrar_proceso(Inicio=hoy, Fin=ahora_peru(), RegistrosLeidos=len(tel), RegistrosEscritos=total,
                      UltimoRegistro=res["fecha"].max().to_pydatetime(), MinDesdeUltimo=None,
                      VersionModelo=paquete["version"], Estado="ok")
    print(f"\nListo: {total:,} registros en ml.ActividadEmbarcacion ({time.time() - inicio:.0f} s)")


if __name__ == "__main__":
    main()