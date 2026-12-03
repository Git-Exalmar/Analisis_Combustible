-- Registros livianos de una embarcación para detectar sus viajes (salida de puerto -> regreso).
SELECT
    CONVERT(varchar(19), FechaRegistro, 126) AS FechaRegistro,
    Actividad, Velocidad, PuertoCercano, DistPuertoKm
FROM ml.ActividadEmbarcacion
WHERE Embarcacion = @ep
  AND FechaRegistro >= TRY_CAST(@desde AS datetime2)
  AND FechaRegistro <  TRY_CAST(@hasta AS datetime2)
ORDER BY FechaRegistro;
