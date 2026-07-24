# Reestructuración total — un negocio, agentes ilimitados, pool único

Documento de plan. Reemplaza el modelo de "una suscripción por tipo de agente"
que describen `CLAUDE.md` y `4-pricing.md`; esos dos hay que reescribirlos como
parte de este trabajo.

Decisiones ya tomadas:

| Tema | Decisión |
|------|----------|
| Precio | **Un plan único + recargas** de tokens |
| Publicación en redes | **Se diseña ahora, se implementa en tanda 2** |
| Esquema | **Baseline nuevo desde cero**, se archivan las 36 migraciones |
| Tipos de agente | **Solo 3**: leadgen, support, content. Research e Invoice se borran |
| Data actual | **Se puede borrar** — no hay migración de datos que preservar |

---

## 1. La idea en una frase

El usuario es **un negocio**. El negocio tiene **un cuerpo de conocimiento**.
Sobre ese negocio crea **todos los agentes que quiera**, y cada agente es una
**campaña**: un recorte específico con su propio encargo. Lo único que limita
es el consumo de tokens, que sale de **un pool compartido**.

La consecuencia de diseño más importante: **campaña y agente son la misma cosa**.
Dos LeadGen (uno para el 2x1, otro para descuentos de fin de semana) son dos
agentes, no un agente con dos campañas adentro. Eso elimina una tabla entera y
toda la UI de gestión de campañas.

```
usuario  ──  business (1)
                ├── knowledge_docs (agent_id = null)  ← lo ven TODOS los agentes
                │
                ├── agente "LeadGen 2x1"        ← brief propio + docs propios
                ├── agente "LeadGen finde"      ← brief propio + docs propios
                ├── agente "Soporte general"
                ├── agente "Soporte PQR"
                ├── agente "Contenido TikTok"
                └── agente "Contenido Facebook"       (ilimitados)

            subscription (1)  ──  pool de tokens compartido por todos
```

---

## 2. Modelo de datos

### `businesses` — nuevo, 1 por usuario

```sql
create table public.businesses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references auth.users(id) on delete cascade,
  name          text not null,
  business_type text not null,
  city          text,
  description   text,          -- qué hace, para quién, qué lo diferencia
  website       text,
  tone          text not null default 'profesional',   -- voz de marca por defecto
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
```

El `unique(user_id)` es lo que hace cumplir "un solo negocio" a nivel de base,
no de código. Se crea en el onboarding, antes de poder crear ningún agente.

Absorbe los campos de identidad que hoy están duplicados en dos lugares:
`areas.business_name/business_type/city` y `agents.config.business_*`.

### `agents` — ilimitados, cada uno es una campaña

```sql
create table public.agents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  type        text not null check (type in ('leadgen','support','content')),
  name        text not null,           -- "LeadGen 2x1", "Contenido TikTok"
  brief       text,                    -- ← el encargo específico, texto libre
  config      jsonb not null default '{}',
  status      text not null default 'inactive',
  monthly_credit_cap bigint,           -- null = sin tope (ver sugerencia S4)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
```

Cambios respecto a hoy: se va `area_id`, se van `usage_count`/`usage_limit`
(el cupo ahora es del pool, no del agente), y **entra `brief`**.

`brief` es la pieza central del modelo nuevo. Es donde el usuario escribe
"esta campaña es para la promo 2x1 de cafés, vigente hasta el 30, el gancho es
el precio". Hoy eso no tiene dónde vivir: o se mete en el prompt entero (que se
copia por agente y nadie edita) o no se dice.

`config` se queda solo con lo operativo del tipo: para leadgen el
`fit_threshold`, `extraction_strategy` y webhooks que hoy viven en `areas`;
para content las plataformas; para support el horario.

### `knowledge_docs` — global o de campaña

```sql
  user_id     uuid not null
  business_id uuid not null references public.businesses(id) on delete cascade
  agent_id    uuid     references public.agents(id) on delete cascade   -- nullable
```

- `agent_id is null` → **conocimiento del negocio**: lo ve todo agente.
- `agent_id` seteado → **conocimiento de esa campaña**: solo ese agente.

Esta parte ya está medio construida: la columna `agent_id` nullable existe y
`listDocs`/`buildKnowledgeContext` ya saben filtrar por `onlyShared`. Lo que
cambia es **cuál es el default**: hoy el default es por agente y lo compartido
es la excepción; pasa a ser al revés.

### `subscriptions` — una sola

```sql
  plan          text not null default 'brota'   -- ya no es el tipo de agente
  credits_limit bigint
  credits_used  bigint
```

Se elimina la noción de una suscripción por tipo. `getCreditBalance(userId)`
pierde el parámetro `agentType`.

### `areas` — se elimina

Se reparte: identidad → `businesses`; config operativa de LeadGen →
`agents.config`. Y `leads.area_id` pasa a **`leads.agent_id`**, que además es
más correcto: un lead lo consiguió una campaña concreta, no un "área".

Toca ~24 archivos. Es la parte más invasiva del cambio.

---

## 3. Cómo se arma el prompt

Orden de lo general a lo específico, para que lo específico pueda pisar:

```
1. System prompt del tipo de agente        (código, no copiado por agente — ver S1)
2. PERFIL DEL NEGOCIO                      (businesses)
3. CONOCIMIENTO DEL NEGOCIO                (knowledge_docs where agent_id is null)
4. ESTA CAMPAÑA                            (agents.brief)
5. CONOCIMIENTO DE ESTA CAMPAÑA            (knowledge_docs where agent_id = este)
6. Bloques de runtime                      (estado del caso, calendario, etc.)
```

`buildKnowledgeContext(userId, { agentId })` pasa de filtrar **solo** los docs
del agente a traer **globales + del agente**. Es un cambio de una línea en la
query y es el corazón funcional de todo el pedido.

---

## 4. Créditos: un pool

- `getCreditBalance(userId)` — sin `agentType`.
- `deductCredits(userId, amount, { agentId, operation })` — el `agentId` ya no
  elige de qué bolsa se descuenta (hay una sola), sirve para **atribuir**.
- `CREDIT_COSTS` se mantiene tal cual: es exactamente el "gasto diferenciado por
  actividad" que pediste (llm_simple 100, llm_complex 500, whatsapp_send 50…).
- Se borra `checkAddonAccess` / `checkBasePlanAccess` y todo el gating por tipo.

### Productos en Stripe

Lo que hay que tener es **dos cosas**, y una ya existe:

1. **La suscripción base** — un solo producto, `STRIPE_PRICE_BROTA`. Precio y
   cupo mensual **se definen después**: el código lee ambos de un solo lugar
   (`PLAN` en `lib/plans.ts` + su price ID en env), así que cambiarlos más
   adelante es tocar dos valores, no refactorizar.
2. **Los packs de tokens** — `tokens_10k` $10 · `tokens_50k` $40 ·
   `tokens_100k` $70. **Ya existen** en Stripe y en env
   (`STRIPE_PRICE_TOKENS_10K/50K/100K`); se quedan tal cual.

Se borran los 5 price IDs por tipo de agente (`STRIPE_PRICE_LEADGEN`,
`STRIPE_PRICE_SUPPORT`, `STRIPE_PRICE_CONTENT`, `STRIPE_PRICE_RESEARCH`,
`STRIPE_PRICE_INVOICE`) y `productFromPriceId` deja de mapear precio → tipo de
agente: ahora solo distingue "es la suscripción" de "es un pack de tokens".

Mientras el precio no esté definido, el baseline arranca con un placeholder
(p. ej. $199 / 200.000 tokens) marcado como tal en el código.

---

## 5. Publicación en redes — diseño ahora, código en tanda 2

Las tablas entran en el baseline para no volver a migrar después:

```sql
create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  platform    text not null,      -- facebook | instagram | tiktok | linkedin | twitter
  external_id text not null,      -- page id / ig user id / open id
  display_name text,
  access_token  text not null,    -- cifrado en reposo
  refresh_token text,
  expires_at   timestamptz,
  scopes       text[],
  status       text not null default 'connected',
  created_at   timestamptz not null default now(),
  unique(business_id, platform, external_id)
);
```

Y en `content_outputs`: `publish_status`, `published_external_id`,
`publish_error`, `published_at` (ya existe `scheduled_for`).

La cola de publicación sigue el patrón que ya funciona en el worker
(`pollVideoGenerations`): filas en estado `queued` que un loop levanta.

Dos cosas que conviene saber desde ahora:
- Las cuentas se conectan **a nivel negocio**, no por agente. El agente
  "Contenido TikTok" elige a cuál publicar, pero la credencial es del negocio —
  si no, reconectar OAuth por cada agente sería insoportable.
- IG y TikTok exigen que el asset esté en una **URL pública** al publicar. Eso
  ya lo cumplimos: los renders se suben a Supabase Storage con URL pública.

---

## 6. Back-office: el admin que destraba a los usuarios

Hay cosas que el usuario **no puede resolver solo** porque dependen de una
credencial o una aprobación nuestra. El caso claro es WhatsApp Business: la
línea la provisionamos nosotros. Con la publicación en redes se suma otro,
porque las apps de Meta y TikTok son de Brota, no del cliente.

Parte de esto ya existe y **se conserva tal cual**:

- Tabla `admins` con roles `admin` / `superadmin`, y `checkAdmin()`.
- `/admin` con métricas de usuarios, agentes y suscripciones.
- `/admin/whatsapp`: aprueba `whatsapp_line_requests`, asigna el número y
  **escribe por el usuario** su `user_integrations` + `agent_channels`.

Lo que hay que agregar en el modelo nuevo:

| Capacidad | Por qué |
|---|---|
| Ajustar créditos de un usuario | Corregir un cobro mal hecho o compensar una falla nuestra. Hoy no hay forma que no sea entrar a la base a mano. |
| Ver negocio y agentes de un usuario | Diagnosticar "mi agente responde cualquier cosa" exige ver su `brief`, su knowledge y su config. |
| Conectar/reparar cuentas sociales | Igual que WhatsApp: la app de Meta/TikTok es nuestra, así que reconectar un token vencido puede requerir intervención. |
| Suspender / reactivar una cuenta | Abuso, fraude, o impago que Stripe no resolvió. |

### `admin_audit_log` — nuevo

Si el admin puede escribir datos de otros usuarios, **tiene que quedar
registro**. No es burocracia: es la única forma de responder "¿quién le cambió
los créditos a este cliente?" y de distinguir un bug de una intervención.

```sql
create table public.admin_audit_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references public.admins(id) on delete restrict,
  target_user uuid references auth.users(id) on delete set null,
  action      text not null,      -- 'grant_credits' | 'approve_wa_line' | 'suspend' ...
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
```

`on delete restrict` en `admin_id` es a propósito: borrar un admin no debe
borrar la evidencia de lo que hizo.

Una nota de seguridad que conviene arreglar de paso: hoy el gate de admin es
solo la fila en `admins`, chequeada en cada endpoint. Con el back-office
escribiendo datos ajenos, vale mover ese chequeo también al `middleware` para
`/admin/*` y `/api/admin/*`, y así no depender de que cada endpoint nuevo se
acuerde de llamar a `checkAdmin()`.

## 7. Qué se borra

- Tipos `research` e `invoice`: de `agent-meta.ts`, `prompts.ts`, `plans.ts`,
  la UI de `/planes` y `/agents/new`, y los `ConfigForms` correspondientes.
- `lib/area.ts`, `app/api/area/`, `app/api/agents/[id]/area/`.
- `checkAddonAccess`, `checkBasePlanAccess`, `getAllCreditBalances`,
  `AGENT_PLANS` y el gating por tipo en la UI.
- El límite de un agente por tipo en `POST /api/agents`.

---

## 8. Sugerencias

### S1 — Que `agent_prompts` deje de copiar el template

Hoy `initAgentPrompt` **copia** el template por defecto a una fila por agente.
Con agentes ilimitados eso multiplica copias que nacen desactualizadas: mejorar
un prompt base no llega a ningún agente ya creado, y con 10 agentes por usuario
el problema se hace visible rápido.

Propuesta: el template base vive en código, y `agent_prompts` guarda **solo el
override** del usuario (`null` = usa el de código). Con `agents.brief` cubriendo
el 90% de la personalización real, editar el prompt entero pasa a ser lo que
debería haber sido siempre: una función avanzada.

Beneficio extra: desaparece el badge "Usando el prompt por defecto", que hoy
señala como problema algo que es el estado sano.

### S2 — Deducción atómica en Postgres (hay un bug hoy)

`deductCredits` intenta un compare-and-swap:

```ts
.update({ credits_used: balance.used + cost })
.eq("id", balance.subscriptionId)
.eq("credits_used", balance.used)   // CAS
```

...pero **nunca comprueba cuántas filas afectó**. Supabase no devuelve error
cuando un UPDATE no matchea nada, así que si dos turnos corren en paralelo el
segundo CAS falla en silencio y la función igual devuelve `success: true`. Hoy
el daño está acotado porque cada tipo de agente tiene su bolsa; **con un pool
compartido y agentes ilimitados corriendo a la vez, esto es consumo gratis**.

Propuesta: una función SQL

```sql
create function deduct_credits(p_user_id uuid, p_amount bigint)
returns table (ok boolean, remaining bigint)
```

que haga el `update ... where credits_used + p_amount <= credits_limit
returning` en una sola transacción. Resuelve la carrera de raíz.

### S3 — Atribución de gasto por agente

Con un solo pool, "¿quién se comió los 200k?" tiene que ser respondible o el
modelo se vuelve opaco. La buena noticia: `agent_jobs` ya guarda `agent_id`,
`tokens_used` y `cost_cents`, así que el desglose por agente y por actividad
sale casi gratis. Vale un panel en el dashboard.

### S4 — Tope opcional por agente

Un agente en bucle puede vaciar el pool del negocio entero. `monthly_credit_cap`
nullable en `agents` (null = sin tope) es barato y es lo que hace *seguro* el
pool compartido. Sin esto, agentes ilimitados + bolsa única es un pie apuntado.

### S5 — Crear agente desde plantilla

Si crear el cuarto agente cuesta lo mismo que el primero, nadie crea el cuarto.
Plantillas por tipo ("LeadGen para una promoción", "Soporte PQR", "Contenido
para TikTok") que precarguen `brief` y `config`. Es lo que hace que "agentes
ilimitados" se sienta ilimitado.

### S6 — Onboarding que empieza por el negocio

Como `businesses` es requisito de todo, el primer login tiene que llevar a
cargarlo. Si no, el usuario cae en `/agents` vacío sin entender que primero va
el negocio.

---

## 9. Fases

**Fase 1 — Esquema.** `000_baseline.sql` con el modelo completo; las 36
migraciones actuales a `_archive/`. Recrear la base. Actualizar el README de
migraciones.

**Fase 2 — Negocio y knowledge.** `lib/business.ts`, API y UI de perfil del
negocio, onboarding. `buildKnowledgeContext` pasa a globales + del agente.
Documentos globales se gestionan fuera del agente.

**Fase 3 — Agentes ilimitados.** Sacar el gating por tipo y el límite por tipo.
`brief` en la UI del agente. Migrar lo de `areas` a `agents.config`,
`leads.area_id` → `leads.agent_id`, borrar `lib/area.ts`. Es la fase más grande.

**Fase 4 — Pool único.** Una suscripción, `deduct_credits` en SQL, atribución
por agente, `/planes` con un solo plan, webhooks de Stripe.

**Fase 5 — Back-office.** Ajuste de créditos, ver negocio/agentes de un usuario,
suspender cuenta, `admin_audit_log`, y el gate de admin en el middleware. Va
después del pool porque "ajustar créditos" necesita que el pool ya exista.

**Fase 6 — Limpieza.** Borrar research/invoice. Reescribir `CLAUDE.md`,
`4-pricing.md`, `1-productos.md`, `9-plan-agentes.md`.

**Fase 7 (tanda 2) — Publicación.** OAuth + publicación real, una plataforma
end-to-end primero, con la provisión asistida por admin del back-office.

---

## 10. Pendientes

Lo que quedó abierto al cerrar las seis fases.

### Bot de calificación de prospectos — **pendiente**

`/planes` ofrece consultoría, integraciones y proyectos a medida, con un CTA que
abre WhatsApp. Del otro lado hoy no hay nadie: el link lleva al número que se
configure y contesta un humano.

La idea es que atienda **un agente de Soporte de Brota**, que califique al
prospecto antes de pasarlo. Y lo importante: **no hay que construirlo, hay que
configurarlo.** El runtime ya hace exactamente eso:

1. Conversa y extrae estado de lo que dice el cliente (`extractTicketState`)
2. Pide un dato por mensaje hasta entender el caso
3. Cuando hay algo concreto, crea el ticket y avisa al dueño
   (`notifyOwnerOfTicket`) — **ese paso ES el handoff al humano**

**Probado de punta a punta con el chat de prueba** (mismo runtime que WhatsApp):
califica, junta los datos y escala. Lo que falta es solo la línea.

- [x] ~~Que el caso escale como prospecto y no como problema de cliente~~ — el
      extractor ahora recibe el `brief` del agente y existe el tipo `lead`.
- [ ] Una línea de WhatsApp propia para Brota
- [ ] Un agente de Soporte en la cuenta de Brota, con esa línea conectada
- [ ] Setear `NEXT_PUBLIC_CONTACT_WHATSAPP` con ese número

### El brief que funcionó

Probado contra el guión de un prospecto real (panadería que pierde pedidos):

```
Atendés a PROSPECTOS que preguntan por nuestros servicios a medida:
consultoría ($150-300/h), integraciones ($2.000-8.000) y proyectos
($5.000-20.000).

NO son clientes todavía: nadie compró nada. No hables como si ya
tuvieran una cuenta con nosotros.

Tu trabajo es calificar antes de pasarlo a una persona. Averiguá, de a
un dato por mensaje:
1. Qué negocio tiene y a qué se dedica
2. Qué necesita resolver
3. Qué urgencia tiene
4. Si maneja un presupuesto

Cuando tengas eso, ofrecé pasarlo con alguien del equipo.
```

Vale la pena por dos motivos además del filtrado: es el mejor caso de demo
posible (el prospecto *usa* el producto mientras pregunta por él), y cualquier
fricción que encontremos ahí la están sufriendo también los clientes.

### Otros

- [x] ~~**Gate de onboarding**~~ — hecho. `AppShell` redirige a `/negocio`
      mientras no haya negocio; `/planes` queda afuera para poder contratar.
- [x] ~~**Documentos del negocio vs. de la campaña**~~ — hecho. Un solo
      componente (`components/KnowledgeDocs.tsx`) con dos alcances: sin
      `agentId` gestiona los del negocio, con `agentId` los de la campaña.
- [x] ~~**Panel de gasto por agente**~~ (sugerencia S3) — hecho, pero NO desde
      `agent_jobs` como decía este plan: ahí solo quedan los turnos del runtime,
      así que se perdía el gasto de video, envíos y extracción de leads. Se
      agregó `credit_ledger`, que escribe `deductCredits` — el único camino por
      el que se descuenta.
- [ ] **Precio definitivo del plan**: $199/200.000 créditos es placeholder.
- [ ] **Publicación en redes**: el pipeline y la UI están hechos; falta el OAuth
      de Meta y los trámites. Todo el detalle en
      [`11-publicacion-redes.md`](11-publicacion-redes.md).

---

## 11. Riesgos

- **Stripe**: ~~migrar suscripciones vivas~~ — descartado. Las suscripciones que
  existen son de desarrollo y se pueden tirar, así que solo hay que crear el
  precio nuevo. Es el momento barato para hacer este cambio.
- **Fase 3 es la pesada**: `areas` toca ~24 archivos y `leads.area_id` es FK
  NOT NULL. Conviene hacerla de un tirón, no a medias.
- **Alcance**: fases 1-5 son una reescritura del núcleo. Vale hacerlas en rama
  aparte y verificar con el skill `saas:verify` al cierre de cada fase.
