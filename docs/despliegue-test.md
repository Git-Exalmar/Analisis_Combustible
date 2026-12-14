# Despliegue del panel de actividad de flota — ambiente TEST (Azure App Service)

Solicitud para TI. Describe qué hay que crear en Azure y en GitHub para publicar el ambiente TEST.
El código y el despliegue automático ya están en el repositorio (`Dockerfile.panel`, `Dockerfile.scoring`,
`.github/workflows/deploy-test.yml`). Producción se hará igual, con otros nombres, cuando TEST esté validado.

## Qué se despliega

| Componente | Qué hace | Imagen | Puerto |
|---|---|---|---|
| **Panel** (`app-flota-panel-test`) | API Node + panel React en una sola aplicación. Lee `BD_TEL_FLOTA_PRD` y avisa al navegador en tiempo real (SSE). | `flota-panel` | 8080 |
| **Scoring** (`app-flota-scoring-test`) | Cada 5 min lee la telemetría reciente, la clasifica con el modelo y escribe en `ml.ActividadEmbarcacion`. | `flota-scoring` | 8000 |

```
Perú Controls → BD_TEL_FLOTA_PRD (Azure SQL exalmar-rg-qas)
                    ↑ lee vistas dbo.VW_MP_*     ↓ escribe esquema ml
              [Web App scoring] ───────────────────┘
                    ↓ lee esquema ml
              [Web App panel]  ←── usuarios con cuenta Exalmar (Entra ID)
```

## 1. Recursos en Azure

Los nombres son sugeridos; si cambian, solo hay que actualizar las variables de GitHub (punto 4).

| Recurso | Configuración |
|---|---|
| Grupo de recursos | `rg-flota-test` (o el que TI prefiera), misma región que el servidor SQL `exalmar-rg-qas`. |
| App Service Plan | Linux, **B2** para TEST (P0v3 para producción). Uno solo para las dos Web Apps. |
| Web App `app-flota-panel-test` | Tipo **contenedor** (Linux). **Always On: activado.** Chequeo de salud: `/api/salud`. HTTPS solo, TLS 1.2+. |
| Web App `app-flota-scoring-test` | Tipo **contenedor** (Linux). **Always On: activado** (si se apaga, el scoring se detiene). Chequeo de salud: `/salud`. Sin acceso público (restricción de acceso: denegar todo). |
| Registro de imágenes | Reutilizar el existente **`regflotacombustible.azurecr.io`**. |
| Identidad de las Web Apps | Identidad administrada del sistema en ambas, con rol **AcrPull** sobre el registro, y `acrUseManagedIdentityCreds = true` (así no se guardan contraseñas del registro). |
| Red | Si `exalmar-rg-qas` solo acepta tráfico privado: integración con VNet `vmdb-prod-vnet` (subred nueva /27 delegada a `Microsoft.Web/serverFarms`). Si acepta servicios de Azure: agregar las IP de salida de las Web Apps al firewall del SQL. Más adelante el scoring también leerá BD_DWH_SILVER (red interna), así que se recomienda la integración con VNet desde ya. |

## 2. Inicio de sesión con cuentas de Exalmar (solo el panel)

En `app-flota-panel-test` → **Autenticación** → agregar proveedor **Microsoft** (Entra ID):

- Acceso restringido: *Requerir autenticación*; solicitudes sin autenticar → *HTTP 302 (redirigir al inicio de sesión)*.
- En la aplicación empresarial creada: **Asignación requerida = Sí** y asignar el grupo **"Panel Flota – TEST"** (usuarios clave que validan).
- No requiere cambios en el código.

## 3. Usuarios de base de datos (BD_TEL_FLOTA_PRD)

Un usuario por aplicación, con lo mínimo necesario. Ejecutar en la base `BD_TEL_FLOTA_PRD`:

```sql
-- Panel / API: solo lectura
CREATE USER usr_flota_panel_test WITH PASSWORD = '<generar>';
GRANT SELECT ON SCHEMA::ml TO usr_flota_panel_test;
GRANT SELECT ON dbo.VW_MP_M_ORDENADO TO usr_flota_panel_test;   -- vista "Datos anómalos"
GRANT SELECT ON dbo.VW_MP_E_ORDENADO TO usr_flota_panel_test;
GRANT SELECT ON dbo.MP_M_H TO usr_flota_panel_test;
GRANT SELECT ON dbo.MP_E_H TO usr_flota_panel_test;
GRANT SELECT ON dbo.Embarcacion TO usr_flota_panel_test;

-- Scoring: lee la telemetría y reescribe sus resultados
CREATE USER usr_flota_scoring_test WITH PASSWORD = '<generar>';
GRANT SELECT ON dbo.VW_MP_M_ORDENADO TO usr_flota_scoring_test;
GRANT SELECT ON dbo.VW_MP_E_ORDENADO TO usr_flota_scoring_test;
GRANT SELECT, INSERT, DELETE ON SCHEMA::ml TO usr_flota_scoring_test;
```

Las contraseñas se guardan en **Key Vault** y las Web Apps las leen con referencias
`@Microsoft.KeyVault(SecretUri=...)` (o, como mínimo, en la Configuración de la Web App; nunca en GitHub ni en el código).

## 4. Configuración de las Web Apps (variables de entorno)

**app-flota-panel-test**

| Variable | Valor |
|---|---|
| `WEBSITES_PORT` | `8080` |
| `DB_SERVER` | `exalmar-rg-qas.database.windows.net` |
| `DB_NAME` | `BD_TEL_FLOTA_PRD` |
| `DB_USER` / `DB_PASS` | `usr_flota_panel_test` / referencia a Key Vault |
| `CORS_ORIGIN` | `https://app-flota-panel-test.azurewebsites.net` |
| `LIMITE_SIN_DATOS_MIN` | `60` |
| `INTERVALO_SSE_SEG` | `30` |
| `AHORA_FIJO` | *(vacío: hora real)* |

**app-flota-scoring-test**

| Variable | Valor |
|---|---|
| `WEBSITES_PORT` | `8000` |
| `DB_SERVER_TELEMETRIA` | `exalmar-rg-qas.database.windows.net,1433` |
| `DB_USER_QAS` / `DB_PASS_QAS` | `usr_flota_scoring_test` / referencia a Key Vault |
| `INTERVALO_MIN` | `5` |

## 5. GitHub (despliegue automático)

1. Crear la rama **`test`** desde `develop`. Cada fusión en `test` despliega.
2. **Settings → Environments → `test`**: regla *Deployment branches = solo `test`*.
3. Registro de aplicación (Entra ID) para GitHub Actions con **credencial federada** (sin contraseña):
   sujeto `repo:Git-Exalmar/Analisis_Combustible:environment:test`.
   Roles: **AcrPush** sobre `regflotacombustible` y **Website Contributor** sobre las dos Web Apps.
4. Variables del environment `test` (*Variables*, no secretos: ninguna es una contraseña):

| Variable | Ejemplo |
|---|---|
| `AZURE_CLIENT_ID` | id del registro de aplicación del punto 3 |
| `AZURE_TENANT_ID` | id del tenant de Exalmar |
| `AZURE_SUBSCRIPTION_ID` | suscripción donde están las Web Apps |
| `ACR_SERVIDOR` | `regflotacombustible.azurecr.io` |
| `AZ_GRUPO` | `rg-flota-test` |
| `APP_PANEL` | `app-flota-panel-test` |
| `APP_SCORING` | `app-flota-scoring-test` |

## 6. Cómo comprobar que funciona

- `https://app-flota-panel-test.azurewebsites.net` pide la cuenta de Exalmar y abre el panel con la etiqueta **"Ambiente TEST"**.
- `https://app-flota-panel-test.azurewebsites.net/api/salud` → `ok: true` y `ultimoProceso` con menos de 5 min de antigüedad.
- Registros (Log stream) de `app-flota-scoring-test`: una línea `OK en N s` cada 5 minutos.

## Decisiones pendientes antes de PRODUCCIÓN

- **Un solo proceso puede escribir en `ml.ActividadEmbarcacion`.** TEST y PROD usan hoy la misma base (`BD_TEL_FLOTA_PRD`).
  Antes de crear PROD hay que separar: base o esquema propio para TEST (`ml_test`), o dejar el scoring solo en PROD y que TEST lo lea.
- El flujo antiguo `.github/workflows/deploy.yml` (Streamlit en Container Instances, rama `main`) sigue activo:
  decidir si se retira antes de fusionar este panel en `main`.
- La carga de combustible de faenas (`scripts/cargar_combustible.py`) se sigue ejecutando a mano desde la red de Exalmar;
  automatizarla necesita acceso a BD_DWH_SILVER desde Azure.
