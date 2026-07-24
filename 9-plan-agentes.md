# Plan: Sistema de Agentes IA — Por tipo

> Cada usuario tiene 1 instancia por tipo de agente. Los agentes son personalizables
> (prompt, documentos, configuración) y se conectan a canales según su tipo.

## Estado actual

### Lo que existe
- CRUD completo de agentes (create, read, update, soft-delete, toggle)
- Control de acceso por addon/suscripción
- UI de configuración por tipo (formularios en `/agents/[id]`)
- Pipeline de documentos: upload → OCR → OKF → inyección a prompts
- Pipeline LeadGen completo: extracción de Google Places → análisis IA → entrega
- Multi-channel delivery: webhook, WhatsApp (Meta API), Telegram
- Memoria de nicho compartida entre usuarios

### Lo que falta
- System prompts personalizables por agente
- Documentos vinculados a agentes (no solo a usuario/área)
- Runtime de ejecución para Soporte, Contenido, Research, Invoice
- Manejo de conversaciones vinculadas a agentes
- Logs y observabilidad por agente
- Conexiones de canales por agente (no por área)

---

## 1. Datos y documentos

### Estado actual
- Tabla `knowledge_docs` vinculada a `user_id` + `area_id`
- Solo LeadGen inyecta documentos en prompts (`lib/knowledge/inject.ts`)
- Upload en `/settings/knowledge`, OCR vía Python, formato OKF

### Cambio necesario
- Agregar columna `agent_id` a `knowledge_docs` (nullable para retrocompat)
- Cuando `agent_id` es NULL → docs compartidos entre todos los agentes del usuario
- Cuando `agent_id` tiene valor → docs exclusivos de ese agente
- Límites por plan:
  - Starter: 10 docs por agente, 50MB total
  - Growth: 50 docs por agente, 200MB total
  - Enterprise: ilimitado

### Formatos soportados
- PDF, PNG, JPG, TIFF, BMP (OCR existente)
- TXT, MD (texto directo)
- DOCX (extraer texto)
- URLs (scraping de contenido)

### Tabla modificada
```sql
ALTER TABLE knowledge_docs
  ADD COLUMN agent_id uuid REFERENCES agents(id) ON DELETE CASCADE;

CREATE INDEX idx_knowledge_docs_agent ON knowledge_docs(agent_id);
```

---

## 2. System prompts personalizables

### Estado actual
- No hay sistema de prompts. Cada tipo tiene config básica en `config` jsonb.

### Diseño nuevo
- Tabla `agent_prompts`:
```sql
CREATE TABLE agent_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  system_prompt text NOT NULL,
  user_prompt_template text,        -- template con {{variables}}
  temperature numeric DEFAULT 0.7,
  max_tokens integer DEFAULT 2048,
  model text DEFAULT 'gpt-4o-mini', -- modelo por defecto
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(agent_id)
);
```

- Cada agente tiene exactamente 1 registro en `agent_prompts`
- Al crear agente → se inserta el prompt base del template para ese tipo
- El usuario puede customizar el prompt libremente
- El sistema inyecta automáticamente: docs del agente + contexto del canal

### Templates base por tipo

| Tipo | System prompt base |
|------|-------------------|
| LeadGen | "Sos un agente de captación de clientes. Analizá negocios de {{city}} en el rubro {{business_type}}. Identificá pain points y generá propuestas personalizadas..." |
| Soporte | "Sos el asistente de atención al cliente de {{business_name}}. Respondé consultas sobre {{business_type}}. Usá el tono: {{tone}}. Horario: {{business_hours}}..." |
| Contenido | "Sos un creador de contenido para {{business_name}}. Generá posts para {{platforms}} sobre {{topics}}. Tono: {{tone}}..." |
| Research | "Sos un analista de mercado. Investigá sobre {{focus_areas}}. Compará con {{competitors}}. Generá reportes detallados..." |
| Invoice & Pay | "Sos el sistema de facturación de {{business_name}}. Generá facturas profesionales, enviá recordatorios, y registrá pagos..." |

---

## 2. Memoria y contexto

### Memoria de conversación
- Tabla `conversations` ya existe pero no tiene `agent_id`
- Agregar `agent_id` a `conversations`:
```sql
ALTER TABLE conversations
  ADD COLUMN agent_id uuid REFERENCES agents(id) ON DELETE CASCADE;
```

### Límites de historial
- Starter: últimos 50 mensajes por conversación
- Growth: últimos 200 mensajes
- Enterprise: ilimitado

### Memoria entre sesiones
- Cada agente tiene un `memory` jsonb en su config:
```json
{
  "memory": {
    "facts": ["El cliente Juan prefiere WhatsApp", "La empresa vende productos orgánicos"],
    "last_interaction": "2026-07-10T15:30:00Z",
    "interaction_count": 42
  }
}
```
- Se actualiza automáticamente después de cada interacción
- Se inyecta en el contexto de cada nueva conversación

---

## 3. Runtime de ejecución

### Arquitectura
```
Trigger (webhook/message/schedule)
  → Agent Router (determina agente + contexto)
    → Prompt Builder (system_prompt + docs + memoria + datos)
      → LLM Call (OpenAI/Anthropic)
        → Post-processor (formato de salida)
          → Channel Sender (WhatsApp/Telegram/CRM/Dashboard)
```

### Cola de ejecución
- Tabla `agent_jobs`:
```sql
CREATE TABLE agent_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES agents(id),
  user_id uuid NOT NULL,
  type text NOT NULL,           -- 'message', 'content_gen', 'research', 'invoice', 'extraction'
  input jsonb NOT NULL,
  output jsonb,
  status text DEFAULT 'pending', -- pending, running, completed, failed
  error text,
  tokens_used integer DEFAULT 0,
  cost_cents integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  completed_at timestamptz
);
```

### Ejecución por tipo

| Tipo | Trigger | Ejecución | Canal salida |
|------|---------|-----------|-------------|
| LeadGen | Manual (botón) o programado | Extracción + análisis IA | Dashboard + export |
| Soporte | Mensaje entrante (WhatsApp/Telegram/Web) | RAG: docs + memoria → respuesta | Mismo canal |
| Contenido | Schedule (diario/semanal) o manual | Generación de posts | Publicación directa |
| Research | Schedule o manual | Análisis + reporte | Dashboard + email |
| Invoice & Pay | Evento (factura creada/pago pendiente) | Generación + envío | WhatsApp + email |

---

## 4. Integraciones por agente

### LeadGen
- **Credenciales**: Google Maps API (propia del SaaS)
- **Canales salida**: Dashboard, webhook, export CSV
- **Pipeline existente**: ✅ Completo

### Soporte
- **Credenciales del usuario**: WhatsApp Business API (o proveedor propio), Telegram bot token
- **Canales entrada**: WhatsApp, Telegram, Web widget
- **Canales salida**: Mismo canal de entrada
- **Flujo**:
  1. Mensaje entra por webhook
  2. Se busca/crea conversación (por `channel` + `channel_id`)
  3. Se inyecta contexto: system_prompt + docs + memoria
  4. LLM genera respuesta
  5. Se envía por el mismo canal
  6. Se registra en `messages`

### Contenido
- **Credenciales del usuario**: Facebook/IG Graph API, Twitter API, LinkedIn API
- **Canales salida**: Publicación directa en redes
- **Flujo**:
  1. Schedule o manual
  2. Se generan posts según topics + tone
  3. Preview en dashboard (para aprobación si `auto_publish: false`)
  4. Publicación en plataformas seleccionadas
  5. Registro de posts publicados

### Research
- **Credenciales**: Ninguna del usuario
- **Canales salida**: Dashboard, email (PDF)
- **Flujo**:
  1. Schedule o manual
  2. Búsqueda web + análisis de competidores
  3. Generación de reporte estructurado
  4. Almacenamiento en dashboard
  5. Envío por email si está configurado

### Invoice & Pay
- **Credenciales del usuario**: WhatsApp Business API, email SMTP
- **Canales salida**: WhatsApp, email
- **Flujo**:
  1. Usuario crea factura (manual o API)
  2. Se genera PDF/datos estructurados
  3. Se envía por WhatsApp al cliente
  4. Registro de estado (pendiente/pagada)
  5. Recordatorios automáticos según `reminder_days`
  6. Conciliación con Stripe Connect

---

## 5. Seguridad y aislamiento

### Aislamiento de datos
- Cada agente opera dentro del namespace del usuario
- RLS en Supabase: `user_id = auth.uid()` en todas las tablas
- Nunca se mezclan datos entre usuarios

### RAG: estado real (julio 2026)
Hoy **no hay retrieval vectorial**. El conocimiento se inyecta como texto:
`buildKnowledgeContext` fusiona los documentos del negocio + los de la campaña y
los mete en el prompt, con un tope de tamaño (`MAX_KNOWLEDGE_CHARS`, ~12k
caracteres) para que muchos documentos no revienten la ventana del modelo ni
disparen el costo por turno. El truncado es por orden de aparición, no por
relevancia.

Embeddings + pgvector quedan **pendientes**, y bloqueados por una decisión: no
hay proveedor de embeddings en el stack (Moonshot no los ofrece). Cuando un
cliente real tenga tanto material que el tope se quede corto, se decide el
proveedor (OpenAI `text-embedding-3-small` o `gte-small` en una Edge de
Supabase) y recién ahí se arma el retrieval por similitud. Para negocios locales
con un menú y una lista de precios, el tope alcanza.

### API keys del usuario
- Tabla `user_integrations`:
```sql
CREATE TABLE user_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  provider text NOT NULL,    -- 'whatsapp', 'telegram', 'facebook', 'twitter', 'linkedin', 'smtp'
  credentials jsonb NOT NULL, -- encryptado en aplicación
  status text DEFAULT 'active',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(user_id, provider)
);
```
- Credenciales encriptadas antes de almacenar
- Cada agente referencia una integración por canal

### PII
- Agentes de Soporte manejan datos de clientes del usuario
- Datos de clientes no se almacenan permanentemente (solo en memoria de conversación)
- Logs de conversación se anonymizan después de 90 días

---

## 6. Sistema de créditos

### Modelo de facturación
Cada usuario recibe una cantidad mensual de **créditos** que se consumen por operación.
Los créditos se resetean automáticamente al inicio de cada mes o al renovar la suscripción.

### Créditos por plan base
| Plan | Créditos/mes | Agentes |
|------|-------------|---------|
| Starter ($499/mes) | 100,000 | 1 |
| Growth ($1,499/mes) | 500,000 | 2 |
| Enterprise ($3,999/mes) | 5,000,000 | Ilimitado |

### Créditos addon (se suman al plan base)
| Addon | Créditos/mes |
|-------|-------------|
| Soporte | 200,000 |
| Contenido | 50,000 |
| Research | 30,000 |
| Invoice & Pay | 100,000 |

### Costo por operación (en créditos)
| Operación | Créditos | Ejemplo |
|-----------|----------|---------|
| `llm_simple` | 100 | Respuesta corta (<2k tokens) |
| `llm_complex` | 500 | Respuesta larga (>2k tokens) |
| `search_web` | 200 | Búsqueda en internet |
| `whatsapp_send` | 50 | Envío de mensaje WhatsApp |
| `telegram_send` | 10 | Envío de mensaje Telegram |
| `content_publish` | 25 | Publicación en redes sociales |

### Costo real por agente (ejemplo mensual)
| Agente | Operación típica | Créditos/mes estimado |
|--------|------------------|----------------------|
| LeadGen | ~50 extracciones + ~50 análisis | ~15,000 |
| Soporte | ~500 conversaciones (5 msgs c/u) | ~150,000 |
| Contenido | ~30 posts | ~7,500 |
| Research | ~10 reportes | ~5,000 |
| Invoice | ~100 facturas + ~200 recordatorios | ~20,000 |

### Reset de créditos
- **Automático al renovar**: webhook `invoice.paid` de Stripe resetea `credits_used = 0`
- **Cron job**: `POST /api/cron/reset-credits` con header `Authorization: Bearer $CRON_SECRET`
- **Historial**: tabla `credit_history` almacena uso mensual por usuario

### Control de acceso
- **Pre-ejecución**: `runAgent()` verifica `credits_remaining >= cost` antes de ejecutar
- **Deducción**: después de ejecutar, se descuentan los créditos reales consumidos
- **Error**: si no hay créditos, retorna error con mensaje de upgrade sugerido
- **UI**: barra de progreso en Dashboard y Agent Detail, warning al 80%

---

## 7. Storage por agente

### Límites de documentos
| Plan | Docs | Tamaño total |
|------|------|-------------|
| Starter | 10 | 50MB |
| Growth | 50 | 200MB |
| Enterprise | Ilimitado | Ilimitado |

### Manejo de límites
- Starter: agente se pausa al agotar docs, notificación al usuario
- Growth: notificación + sugerencia de upgrade
- Enterprise: sin límites

---

## 8. Templates por nicho

### Template structure
```json
{
  "id": "restaurante-soporte",
  "name": "Soporte para Restaurantes",
  "agent_type": "support",
  "industry": "restaurante",
  "config": {
    "welcome_message": "¡Hola! Soy el asistente de [nombre]. ¿En qué puedo ayudarte?",
    "business_hours": "Lun-Sáb 10:00-22:00",
    "auto_reply": true
  },
  "system_prompt": "Sos el asistente virtual del restaurante {{business_name}}...",
  "tags": ["restaurante", "food", "delivery"]
}
```

### Flujo
1. Usuario crea agente → puede elegir "Empezar desde cero" o "Usar template"
2. Templates se cargan de una tabla `agent_templates`
3. Al seleccionar un template → se pre-llenan config + system_prompt
4. Usuario puede customizar todo después

---

## Archivos a crear/modificar

### Nuevos
- `saas/lib/prompts.ts` — CRUD de prompts, templates base
- `saas/lib/runtime.ts` — Ejecutor de agentes (llamadas LLM + verificación de créditos)
- `saas/lib/channels/whatsapp.ts` — Conector WhatsApp Business
- `saas/lib/channels/telegram.ts` — Conector Telegram
- `saas/app/api/agents/[id]/prompt/route.ts` — API de prompts
- `saas/app/api/agents/[id]/documents/route.ts` — API de docs por agente
- `saas/app/api/agents/[id]/conversations/route.ts` — API de conversaciones
- `saas/app/api/agents/[id]/run/route.ts` — API de ejecución + stats + créditos
- `saas/app/api/webhooks/whatsapp/route.ts` — Webhook entrante WhatsApp
- `saas/app/api/webhooks/telegram/route.ts` — Webhook entrante Telegram
- `saas/app/api/credit-history/route.ts` — API de historial de créditos
- `saas/app/api/cron/reset-credits/route.ts` — Cron job para reset mensual de créditos
- `saas/app/agents/[id]/prompt/page.tsx` — UI de edición de prompt
- `saas/app/agents/[id]/documents/page.tsx` — UI de documentos
- `saas/app/agents/[id]/conversations/page.tsx` — UI de conversaciones

### Modificar
- `saas/supabase/schema.sql` — Nuevas tablas + columnas
- `saas/supabase/migrations/002_agent_system.sql` — Tablas de agentes + prompts + jobs + conversations
- `saas/supabase/migrations/003_credits_system.sql` — credits_used/limit en accounts + credit_history
- `saas/lib/agents.ts` — Integración con runtime + recalculateAccount con créditos
- `saas/lib/subscriptions.ts` — PLAN_LIMITS con créditos, CREDIT_COSTS, getCreditBalance, deductCredits
- `saas/lib/knowledge/index.ts` — Soporte para `agent_id`
- `saas/lib/knowledge/inject.ts` — Inyección por agente
- `saas/app/dashboard/page.tsx` — Barra de créditos
- `saas/app/agents/[id]/page.tsx` — Créditos por agente + 4 tabs
- `saas/app/agents/page.tsx` — Badges de suscripción
- `saas/app/agents/new/page.tsx` — Tipos bloqueados por addon
- `saas/app/planes/page.tsx` — Historial de créditos + badges past_due
- `saas/app/api/webhooks/stripe/route.ts` — Reset de créditos en invoice.paid
