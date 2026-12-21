# Despliegue del panel de actividad de flota — ambiente TEST (Azure Container Instances)

Solicitud para TI. El panel nuevo se publica **por el mismo camino que el panel de Streamlit**
(`contenedor-flota-v6`): Container Instances en `prod-nuevo`, VNet `vmdb-prod-vnet`, subred `subred-docker-flota`,
registro `regflotacombustible.azurecr.io` y los mismos secretos de GitHub. No hay que crear recursos nuevos
en Azure ni secretos nuevos en GitHub: el workflow `.github/workflows/deploy-test.yml` crea los contenedores.

El panel viejo **no se toca**: sigue publicándose con `deploy.yml` desde `main` hasta que el nuevo esté validado.

## Qué se despliega

| Contenedor | Qué hace | Puerto | Acceso |
|---|---|---|---|
| `contenedor-flota-panel-test` | API Node + panel React. Lee `BD_TEL_FLOTA_PRD`. | **8080** | Usuarios (por la IP pública, igual que el viejo) |
| `contenedor-flota-scoring-test` | Cada 5 min clasifica la telemetría reciente y escribe en el esquema `ml`. | 8000 (`/salud`) | Ninguno: solo sale a la base |

```
Perú Controls → BD_TEL_FLOTA_PRD (exalmar-rg-qas)
                   ↑ lee vistas      ↓ escribe esquema ml
          [contenedor scoring] ──────┘
                   ↓ lee esquema ml
          [contenedor panel :8080] ←── IP pública restringida (TI) ←── usuarios autorizados
```

## Lo que se le pide a TI

1. **Regla de acceso al panel nuevo.** Lo que hoy expone `contenedor-flota-v6` (puerto 8501) en la IP pública,
   replicarlo para `contenedor-flota-panel-test` en el **puerto 8080**, con la misma restricción de usuarios.
   La IP privada del contenedor aparece al final del log de cada despliegue (pestaña *Actions* de GitHub).
   Mientras se valida, el panel viejo debe seguir funcionando.
2. **Confirmar dos datos:**
   - ¿Qué hay delante de la IP pública (Application Gateway, Firewall u otro) y quién lo administra?
   - ¿Cómo manejan que la IP privada de un contenedor cambie al recrearlo? (cada despliegue recrea los contenedores).
3. **Capacidad de la subred** `subred-docker-flota`: pasan a ser 3 contenedores (viejo + panel + scoring).
4. **Permisos de base de datos.** Por ahora se usan las credenciales existentes (`DB_USER_QAS`, `DB_USER_INDICADORES`).
   El scoring necesita **SELECT, INSERT y DELETE sobre el esquema `ml`** de `BD_TEL_FLOTA_PRD` con `DB_USER_QAS`.
   Recomendado antes de producción: un usuario propio de solo lectura para el panel y otro para el scoring.

## Cómo se despliega

- Cada fusión en la rama **`test`** (o *Run workflow* en *Actions → Desplegar TEST*) compila las dos imágenes,
  las sube al registro con la etiqueta del commit y crea/actualiza los dos contenedores.
- El workflow termina en verde cuando los dos están en *Running* y el panel registró `API escuchando`.

## Cómo comprobar que funciona

- Por la IP pública (puerto 8080): el panel abre con la etiqueta **"Ambiente TEST"**.
- `/api/salud` → `ok: true`; `modo: "en_vivo"` (o `"ultimo_dato"` mientras el proveedor no envíe telemetría).
- Log del scoring (`az container logs -g prod-nuevo -n contenedor-flota-scoring-test`): una línea cada 5 minutos.

## Decisiones pendientes antes de PRODUCCIÓN

- **Un solo proceso puede escribir en `ml.ActividadEmbarcacion`**: al activar el scoring en Azure se deja de correr en local.
- Reemplazar `deploy.yml` (Streamlit) por la versión de producción de este workflow y apagar `contenedor-flota-v6`.
- Automatizar `scripts/cargar_combustible.py` (hoy es manual).
