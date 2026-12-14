-- Combustible del radio operador (ml.CombustibleViaje, lo carga scripts/cargar_combustible.py)
-- para los viajes de faenas que se cruzan con el periodo consultado.
SELECT
    IdViaje,
    CONVERT(varchar(19), Zarpe, 126)    AS Zarpe,
    CONVERT(varchar(19), FinViaje, 126) AS FinViaje,
    FuenteFin, IdsFaena,
    CAST(GalonesFaena AS float) AS GalonesFaena,
    CalidadGalones
FROM ml.CombustibleViaje
WHERE Embarcacion = @ep
  AND FinViaje >= TRY_CAST(@desde AS datetime2)
  AND Zarpe    <  TRY_CAST(@hasta AS datetime2)
ORDER BY Zarpe;