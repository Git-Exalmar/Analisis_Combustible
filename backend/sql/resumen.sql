-- Horas, combustible, calas y salidas por embarcación y actividad en un periodo.
-- Cada registro "dura" hasta el siguiente de su embarcación; si el siguiente llega más de
-- 45 min después (motor apagado, sin señal), ese hueco no se cuenta.
-- gal/h mayor a 120 es un dato erróneo (incluye el código de error del sensor): no suma combustible.
-- "En puerto" = clase puerto, o detenida (< 2 nudos) a menos de 10 km de un puerto: así una
-- descarga en chata, aunque el modelo la llame "al garete", también cuenta como llegada.
-- (Mismas reglas que detectarViajes en src/servicios/actividad.js.)
WITH b AS (
    SELECT
        Embarcacion, FechaRegistro, Actividad, Velocidad, GalH,
        CASE WHEN Actividad = 'puerto' OR (DistPuertoKm <= 10 AND Velocidad < 2) THEN 1 ELSE 0 END AS Cerca
    FROM ml.ActividadEmbarcacion
    WHERE FechaRegistro >= TRY_CAST(@desde AS datetime2)
      AND FechaRegistro <  TRY_CAST(@hasta AS datetime2)
), r AS (
    SELECT *,
        LEAD(FechaRegistro) OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS Siguiente,
        LAG(FechaRegistro)  OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS Anterior,
        LAG(Actividad)      OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS ActividadAnterior,
        LAG(Cerca, 1)       OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS Cerca1,
        LAG(Cerca, 2)       OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS Cerca2
    FROM b
), d AS (
    SELECT *,
        CASE WHEN DATEDIFF(second, FechaRegistro, Siguiente) BETWEEN 1 AND 2700
             THEN DATEDIFF(second, FechaRegistro, Siguiente) / 3600.0 ELSE 0 END AS Horas,
        CASE WHEN ActividadAnterior IS NULL OR ActividadAnterior <> Actividad
               OR DATEDIFF(second, Anterior, FechaRegistro) > 2700 THEN 1 ELSE 0 END AS Inicio,
        -- Salida: deja de estar en puerto después de al menos ~30 min en puerto (o de un registro "puerto")
        CASE WHEN Cerca = 0 AND Cerca1 = 1 AND (Cerca2 = 1 OR ActividadAnterior = 'puerto') THEN 1 ELSE 0 END AS Salida
    FROM r
)
SELECT
    Embarcacion,
    Actividad,
    COUNT(*)                                                  AS Registros,
    SUM(Horas)                                                AS Horas,
    SUM(CASE WHEN GalH <= 120 THEN GalH * Horas ELSE 0 END)   AS Galones,
    SUM(CASE WHEN GalH <= 120 THEN Horas ELSE 0 END)          AS HorasConConsumo,
    AVG(Velocidad)                                            AS VelocidadMedia,
    SUM(Inicio)                                               AS Episodios,   -- en 'cala' = calas detectadas
    SUM(Salida)                                               AS Salidas
FROM d
GROUP BY Embarcacion, Actividad
ORDER BY Embarcacion, Actividad;