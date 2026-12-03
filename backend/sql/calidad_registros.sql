-- Datos erróneos, extremos o anómalos en la telemetría CRUDA (antes de la limpieza del modelo).
-- Devuelve DOS resultados: 1) registros por embarcación  2) registros con al menos una anomalía.
-- Mismas fuentes y conversiones que sql/telemetria/*.sql (sin los registros con motor apagado: rpm o gal/h = 0).
SET NOCOUNT ON;
DECLARE @d datetime2(0) = TRY_CAST(@desde AS datetime2(0));
DECLARE @h datetime2(0) = TRY_CAST(@hasta AS datetime2(0));

SELECT * INTO #crudo FROM (
    SELECT 'mp_e' AS origen, UPPER(LTRIM(RTRIM(ep))) AS ep, TRY_CAST(fecha_registro AS datetime2(0)) AS fecha,
           TRY_CAST(latitud AS float) AS Latitud, TRY_CAST(longitud AS float) AS Longitud,
           TRY_CAST(velocidad AS float) AS Velocidad, TRY_CAST(rpm AS float) AS Rpm, TRY_CAST(consumo_gal_h AS float) AS GalH
    FROM dbo.VW_MP_E_ORDENADO
    WHERE rpm <> '0' AND consumo_gal_h <> '0'
      AND TRY_CAST(fecha_registro AS datetime2) >= @d AND TRY_CAST(fecha_registro AS datetime2) < @h
    UNION ALL
    SELECT 'mp_m', UPPER(LTRIM(RTRIM(ep))), TRY_CAST(fecha_Registro AS datetime2(0)),
           TRY_CAST(latitud AS float) * 100000.0 / 60000.0, TRY_CAST(longitud AS float) * 100000.0 / 60000.0,
           TRY_CAST(velocidad AS float) / 10.0, TRY_CAST(rpm AS float), TRY_CAST(gal_h AS float) / 10.0
    FROM dbo.VW_MP_M_ORDENADO
    WHERE rpm <> '0' AND gal_h <> '0'
      AND TRY_CAST(fecha_Registro AS datetime2) >= @d AND TRY_CAST(fecha_Registro AS datetime2) < @h
    UNION ALL
    SELECT 'mp_e_h', UPPER(LTRIM(RTRIM(e.Embarcacion))), CAST(m.fecha AS datetime2(0)),
           TRY_CAST(m.Latitude AS float) / 60000.0, TRY_CAST(m.Longitude AS float) / 60000.0,
           TRY_CAST(m.Speed AS float) / 10.0, TRY_CAST(m.parameter02 AS float), TRY_CAST(m.parameter12 AS float) / 3.785
    FROM dbo.MP_E_H m INNER JOIN dbo.Embarcacion e ON m.IdEmbarcacion = e.IdEmbarcacion
    WHERE m.parameter02 <> '0' AND m.parameter12 <> '0' AND m.fecha >= @d AND m.fecha < @h
    UNION ALL
    SELECT 'mp_m_h', UPPER(LTRIM(RTRIM(e.Embarcacion))), CAST(m.fecha AS datetime2(0)),
           TRY_CAST(m.Latitude AS float) / 60000.0, TRY_CAST(m.Longitude AS float) / 60000.0,
           TRY_CAST(m.Speed AS float) / 10.0, TRY_CAST(m.RPM AS float), TRY_CAST(m.GAL_H AS float) / 10.0
    FROM dbo.MP_M_H m INNER JOIN dbo.Embarcacion e ON m.IdEmbarcacion = e.IdEmbarcacion
    WHERE m.RPM <> '0' AND m.GAL_H <> '0' AND m.fecha >= @d AND m.fecha < @h
) t;

-- 1) Total de registros por embarcación (para calcular porcentajes)
SELECT ep, COUNT(*) AS Registros FROM #crudo GROUP BY ep ORDER BY ep;

-- 2) Registros con alguna anomalía y qué regla cumple cada uno
WITH c AS (
    SELECT *,
        COUNT(*) OVER (PARTITION BY ep, fecha) AS Repetidos,
        CASE WHEN Latitud IS NULL OR Longitud IS NULL OR ABS(Latitud) >= 89 OR ABS(Longitud) >= 179 THEN 1 ELSE 0 END AS SinPosicion
    FROM #crudo
), v AS (
    SELECT *,
        LAG(CASE WHEN SinPosicion = 0 THEN Latitud END)  OVER (PARTITION BY ep ORDER BY fecha) AS LatAnt,
        LAG(CASE WHEN SinPosicion = 0 THEN Longitud END) OVER (PARTITION BY ep ORDER BY fecha) AS LonAnt,
        LAG(fecha) OVER (PARTITION BY ep ORDER BY fecha) AS FechaAnt
    FROM c
), f AS (
    SELECT *,
        CASE WHEN SinPosicion = 0 AND LatAnt IS NOT NULL AND DATEDIFF(second, FechaAnt, fecha) >= 60
             THEN geography::Point(Latitud, Longitud, 4326).STDistance(geography::Point(LatAnt, LonAnt, 4326)) / 1852.0
                  / (DATEDIFF(second, FechaAnt, fecha) / 3600.0) END AS NudosEntreRegistros
    FROM v
), r AS (
    SELECT *,
        CASE WHEN GalH > 120 THEN 1 ELSE 0 END                                            AS gal_h_error,   -- incluye el código de error (6,551–6,553)
        CASE WHEN Repetidos > 1 THEN 1 ELSE 0 END                                         AS duplicado,
        CASE WHEN SinPosicion = 1 THEN 1 ELSE 0 END                                       AS sin_posicion,
        CASE WHEN SinPosicion = 0 AND (Latitud NOT BETWEEN -20 AND -2 OR Longitud NOT BETWEEN -84 AND -70) THEN 1 ELSE 0 END AS fuera_zona,
        CASE WHEN Rpm > 2000 OR (Rpm > 0 AND Rpm < 300) THEN 1 ELSE 0 END                AS rpm_fuera_rango,
        CASE WHEN Velocidad > 14 THEN 1 ELSE 0 END                                        AS velocidad_extrema,
        CASE WHEN NudosEntreRegistros > 25 THEN 1 ELSE 0 END                              AS salto_posicion,
        CASE WHEN (Velocidad > 8 AND Rpm < 400) OR (Rpm >= 1000 AND GalH > 0 AND GalH < 5) THEN 1 ELSE 0 END AS inconsistente
    FROM f
)
SELECT origen, ep, CONVERT(varchar(19), fecha, 126) AS Fecha, Latitud, Longitud, Velocidad, Rpm, GalH, NudosEntreRegistros,
       gal_h_error, duplicado, sin_posicion, fuera_zona, rpm_fuera_rango, velocidad_extrema, salto_posicion, inconsistente
FROM r
WHERE gal_h_error + duplicado + sin_posicion + fuera_zona + rpm_fuera_rango
      + velocidad_extrema + salto_posicion + inconsistente > 0
ORDER BY fecha DESC;

DROP TABLE #crudo;