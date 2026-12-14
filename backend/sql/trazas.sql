-- Puntos recientes de todas las embarcaciones (para dibujar su trayectoria en el mapa en vivo).
SELECT
    Embarcacion,
    CONVERT(varchar(19), FechaRegistro, 126) AS FechaRegistro,
    Latitud, Longitud, Velocidad, Actividad
FROM ml.ActividadEmbarcacion
WHERE FechaRegistro >  TRY_CAST(@desde AS datetime2)
  AND FechaRegistro <= TRY_CAST(@hasta AS datetime2)
  AND Latitud IS NOT NULL AND Longitud IS NOT NULL
ORDER BY Embarcacion, FechaRegistro;
