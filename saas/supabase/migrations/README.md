# Migraciones

## Índice

| # | Archivo | Qué hace |
|---|---------|----------|
| 000 | `000_baseline.sql` | **Baseline.** Esquema completo del modelo "un negocio, agentes ilimitados, pool único". Dropea el modelo anterior. |
| 001 | `001_grants_authenticated.sql` | GRANTs para el rol `authenticated`, que faltaban en la primera versión del baseline. Ya está incorporada al baseline: solo hace falta en bases creadas antes. |
| 002 | `002_credit_ledger.sql` | Tabla `credit_ledger`: una fila por descuento de créditos, con agente y actividad. `agent_jobs` solo registra los turnos del runtime, así que el gasto de video, envíos y extracción de leads no quedaba en ningún lado. |
| 003 | `003_drop_google_calendar.sql` | Elimina `google_calendar_integrations`. El agendado pasa a la app (`agent_calendar_events` + `/agenda`): sin OAuth, sin tokens que refrescar y sin la vulnerabilidad del `state`. |
| 004 | `004_leads_conversation_id.sql` | `leads.conversation_id`, que faltaba en el baseline. Sin ella el outreach de LeadGen no ata los mensajes entrantes a su lead y el pipeline no se mueve. Ya está en el baseline; solo hace falta en bases creadas antes. |

`000_baseline_partes/` no es una migración aparte: es el mismo baseline cortado
en cuatro para poder pegarlo en el SQL Editor. Ver "Por qué en partes".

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

1. **Vaciá los buckets.** Es obligatorio y no lo hace el SQL: Supabase protege
   `storage.objects` con un trigger que rechaza el DELETE directo
   (`Direct deletion from storage tables is not allowed`), porque borrar la fila
   dejaría el blob huérfano ocupando espacio invisible. Usá una de las dos:

   ```bash
   cd saas && node --env-file=.env.local scripts/reset-storage.mjs
   ```

   …o Dashboard → Storage → bucket → seleccionar todo → Delete.

2. Corré el baseline **en las 4 partes de `000_baseline_partes/`**, en orden
   (ver abajo).
3. Registrate en la app con tu email (signup normal).
4. Volvé al SQL Editor y corré el bootstrap comentado al final del baseline
   (sección 15) con tu email, para volver a ser `superadmin`.

### Por qué en partes

`000_baseline.sql` son ~49 KB y el SQL Editor se cae con
`Error: Load failed (api.supabase.com)`. Eso no es un error de SQL: es la
petición del dashboard que muere antes de ejecutar nada (Safari dice
"Load failed"; Chrome, "Failed to fetch").

`000_baseline_partes/` tiene el mismo contenido cortado en cuatro, de 7 a 16 KB:

| Parte | Contenido |
|-------|-----------|
| `parte1.sql` | Drops del modelo anterior + borrado de archivos y usuarios |
| `parte2.sql` | Tablas: cuenta, negocio, créditos, agentes, conocimiento, integraciones |
| `parte3.sql` | Tablas: conversaciones, soporte, contenido, leadgen, back-office |
| `parte4.sql` | Funciones, RLS, grants, storage y bootstrap |

**Van en orden**, cada una en su propia pestaña. La parte 4 crea policies y
grants sobre las tablas de las partes 2 y 3, así que saltear o desordenar falla.
Las partes 2 y 3 son solo `create table`: si una revienta a mitad, se reintenta
volviendo a correr la parte 1 primero.

Si la **parte 1** falla y las demás no, el sospechoso es `delete from
auth.users` (permisos sobre el esquema `auth`): borrá los usuarios desde
Authentication → Users y comentá esa línea.

⚠️ `000_baseline.sql` es la **fuente de verdad**. Las partes son un corte
derivado: si editás el baseline, regeneralas o quedan mintiendo.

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
