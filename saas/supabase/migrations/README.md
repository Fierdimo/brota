# Migraciones

## Índice

| # | Archivo | Qué hace |
|---|---------|----------|
| 000 | `000_baseline.sql` | **Baseline.** Esquema completo del modelo "un negocio, agentes ilimitados, pool único". Dropea el modelo anterior. |

## El baseline

`000_baseline.sql` reemplaza el `schema.sql` y las 36 migraciones que existían
hasta julio de 2026. Esas se borraron a propósito: describían el modelo viejo
(una suscripción por tipo de agente, `areas`, conocimiento por agente) y
tenerlas al lado del modelo nuevo solo generaba confusión sobre cuál era la
verdad.

Si hace falta consultarlas, están en git:

```bash
git log --oneline -- saas/supabase/migrations
git show <commit>^:saas/supabase/schema.sql
```

El diseño del modelo nuevo está explicado en
[`10-reestructuracion.md`](../../../10-reestructuracion.md).

⚠️ **Aplicar el baseline es un reset total.** Borra las 27 tablas del modelo
anterior con su data, los archivos de los buckets `documents` y
`content-videos`, y **todos los usuarios registrados**. Es deliberado —
el proyecto está en desarrollo — pero no lo corras contra una base que te
importe.

⚠️ **Después de aplicarlo la app no funciona** hasta que aterricen las fases 2-6
del plan: el baseline define el destino, y el código todavía habla el modelo
viejo.

## Cómo se aplica el baseline

A mano, en el **SQL Editor de Supabase**. No hay CLI en este proyecto.

Como borra todos los usuarios, también te borra a vos como admin. El orden es:

1. *(Opcional pero recomendado)* Vaciá los buckets desde el Dashboard
   (Storage → bucket → seleccionar todo → Delete). El `delete from
   storage.objects` del script borra las filas, pero los blobs pueden quedar en
   el almacenamiento hasta que Supabase los recolecte.
2. Corré `000_baseline.sql` completo en el SQL Editor.
3. Registrate en la app con tu email (signup normal).
4. Volvé al SQL Editor y corré el bootstrap comentado al final del baseline
   (sección 15) con tu email, para volver a ser `superadmin`.

## Convenciones

- **Numeración**: correlativa de tres dígitos (`001_`, `002_`…) a partir del
  baseline. El número no se reutiliza aunque una migración se descarte.
- **Idempotencia**: toda migración tiene que poder correrse dos veces sin
  romper. `create table if not exists`, `add column if not exists`,
  `drop policy if exists` antes de `create policy`.
- **GRANTs**: el baseline deja `alter default privileges` puesto para
  `service_role`, así que las tablas nuevas heredan el permiso solas. Si
  agregás una **función**, sí hay que darle el `grant execute` explícito.
- **RLS**: toda tabla nueva con datos de usuario arranca con
  `enable row level security` y su política `own ...` por `auth.uid()`.
- **Índice**: toda migración nueva se agrega a la tabla de arriba **en el mismo
  commit** que la crea.
