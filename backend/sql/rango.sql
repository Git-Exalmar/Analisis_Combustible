-- Primer y último registro clasificado (para los filtros de fecha del panel).
SELECT
    CONVERT(varchar(19), MIN(FechaRegistro), 126) AS Desde,
    CONVERT(varchar(19), MAX(FechaRegistro), 126) AS Hasta,
    COUNT(*) AS Registros,
    COUNT(DISTINCT Embarcacion) AS Embarcaciones
FROM ml.ActividadEmbarcacion;
