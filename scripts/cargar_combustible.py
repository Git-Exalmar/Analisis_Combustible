"""Sube a ml.CombustibleViaje el combustible del radio operador por viaje.

Uso: py -m scripts.cargar_combustible
Lee data/processed/viajes.parquet (scripts.preparar_viajes) y reemplaza la tabla completa.
"""
import pandas as pd
import pyodbc

from src.config import DIR_DATA_PROC, cadena_conexion

COLS = ["IdViaje", "Embarcacion", "Zarpe", "FinViaje", "FuenteFin", "IdsFaena",
        "GalonesFaena", "FaenasConGalones", "CalidadGalones"]


def main():
    v = pd.read_parquet(DIR_DATA_PROC / "viajes.parquet").rename(columns={"ZarpeCorregido": "Zarpe"})
    v["IdsFaena"] = v["IdsFaena"].map(lambda l: ",".join(str(int(x)) for x in l))
    d = v[COLS]
    filas = d.astype(object).where(d.notna(), None).values.tolist()
    conn = pyodbc.connect(cadena_conexion("telemetria"), autocommit=False)
    try:
        cur = conn.cursor()
        cur.fast_executemany = True
        cur.execute("DELETE FROM ml.CombustibleViaje")
        cur.executemany(f"INSERT INTO ml.CombustibleViaje ({', '.join(COLS)}) "
                        f"VALUES ({', '.join('?' * len(COLS))})", filas)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    print(f"{len(filas):,} viajes cargados")
    print(d["CalidadGalones"].value_counts().to_string())


if __name__ == "__main__":
    main()