-- Fecha del último registro clasificado (consulta liviana: usa el índice de FechaRegistro).
SELECT CONVERT(varchar(19), MAX(FechaRegistro), 126) AS Hasta
FROM ml.ActividadEmbarcacion;
