-- Pérdidas de señal en el mar: la embarcación navegaba lejos de puerto y dejó de transmitir más de 2 h.
WITH r AS (
    SELECT Embarcacion, FechaRegistro, Actividad, Velocidad, DistPuertoKm, Latitud, Longitud,
           LEAD(FechaRegistro) OVER (PARTITION BY Embarcacion ORDER BY FechaRegistro) AS Siguiente
    FROM ml.ActividadEmbarcacion
    WHERE FechaRegistro >= TRY_CAST(@desde AS datetime2)
      AND FechaRegistro <  TRY_CAST(@hasta AS datetime2)
)
SELECT
    Embarcacion AS ep,
    CONVERT(varchar(19), FechaRegistro, 126) AS Fecha,
    CONVERT(varchar(19), Siguiente, 126)     AS Hasta,
    DATEDIFF(minute, FechaRegistro, Siguiente) AS Minutos,
    Actividad, Velocidad, DistPuertoKm, Latitud, Longitud
FROM r
WHERE DATEDIFF(minute, FechaRegistro, Siguiente) > 120
  AND Actividad <> 'puerto' AND DistPuertoKm > 10 AND Velocidad >= 2
ORDER BY FechaRegistro DESC;
