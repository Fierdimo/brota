# Publicación automática en redes

Estado, trámites y pasos pendientes. Documento de trabajo: tachá lo que vayas
completando.

> Fuentes verificadas en julio de 2026. **Los requisitos de Meta cambian
> seguido** — antes de dar algo por sentado, confirmalo en el flujo de Meta, que
> es la única fuente que sabe qué acepta para tu país y tu caso.

---

## 1. Qué está construido

| Pieza | Estado |
|---|---|
| Esquema (`social_accounts`, campos `publish_*`) | ✅ en el baseline |
| Cifrado de tokens en reposo | ✅ AES-256-GCM |
| Adaptador de Meta (Facebook Pages + Instagram) | ✅ verificado contra la Graph API |
| Cola de publicación en el worker | ✅ cada 15 s |
| UI: conectar cuentas en `/negocio` | ✅ |
| UI: botón Publicar en cada pieza | ✅ |
| **OAuth de Meta** (`/api/social/meta/connect` + callback) | ❌ **falta** |
| Fallback manual (descargar + copiar caption) | ❌ falta |
| TikTok, LinkedIn, Twitter | ❌ sin publicador |

Falta una sola pieza de código para cerrar el círculo: el OAuth. Necesita
`META_APP_ID` y `META_APP_SECRET`.

---

## 2. Lo que Meta exige

### Permisos

Como publicamos en Página **e** Instagram, conviene el camino de **Facebook
Login**: un solo OAuth cubre los dos.

| Destino | Permisos |
|---|---|
| Facebook Page | `pages_manage_posts`, `pages_read_engagement`, `publish_video` (si hay video) |
| Instagram (vía FB Login) | `instagram_basic`, `instagram_content_publish` |

> Existe otro camino, **Instagram Login**, con permisos distintos
> (`instagram_business_basic`, `instagram_business_content_publish`). No lo
> usamos porque no cubre las Páginas de Facebook.

### Requisitos de la cuenta del cliente

- Instagram tiene que ser **Business o Creator**
- Tiene que estar **ligado a una Página de Facebook**
- Si la Página tiene *Page Publishing Authorization* pendiente, no se puede
  publicar hasta completarla

### Límites que ya conocemos

- **Instagram: 100 publicaciones por API cada 24 h** por cuenta
- El asset **tiene que estar en una URL pública** — ya lo cumplimos: los renders
  van al bucket público de Supabase
- Instagram publica en dos pasos (`/media` → `/media_publish`) y el video se
  procesa del lado de Meta antes de poder publicarse

---

## 3. El trámite

### Fase 1 — Se puede hacer ya, no depende de código

- [ ] **Business Portfolio** en [business.facebook.com](https://business.facebook.com)
      → Configuración → Información del negocio.

      ⚠️ Los datos tienen que coincidir **carácter por carácter** con el
      documento que vas a subir. "Brota SAS" y "BROTA S.A.S." se rechazan entre sí.

      ⚠️ El sitio web tiene que mostrar los datos de la empresa **en el footer**
      (nombre legal, dirección). Es motivo de rechazo.

- [ ] **Business Verification** → Centro de Seguridad → Iniciar verificación.

      Tiempo: de 10 minutos a 14 días hábiles.

- [ ] **Crear la app**: [developers.facebook.com](https://developers.facebook.com)
      → Crear app → tipo **Business** → asociarla al Business Portfolio.

- [ ] Agregar el producto **Facebook Login** y poner como URI de redirección
      válida:

      ```
      https://TU-DOMINIO/api/social/meta/callback
      ```

- [ ] Pasar `META_APP_ID` y `META_APP_SECRET` (Configuración → Básica) a
      `.env.local`.

### Fase 2 — Después del OAuth

- [ ] **Desplegar a un dominio público con HTTPS.** El revisor de Meta tiene que
      poder entrar: con `localhost` no se puede grabar el screencast ni pasar la
      revisión. Ver `deploy.py`.

- [ ] **App Review** pidiendo Advanced Access de los 4 permisos.

      **Cada permiso se pide por separado**, con su propia justificación y su
      propio screencast. No se pueden agrupar.

      Tiempo: 3-7 días hábiles por vuelta. Contá con al menos un rechazo.

---

## 4. La situación del RUT

**Hoy solo hay RUT como persona natural.** Probablemente no alcance solo: Meta
pide que el documento muestre **el negocio como titular, no una persona**,
incluso cuando esa persona es el único dueño.

Dicho eso, Meta **sí acepta** "sole proprietorship" como tipo de negocio, y
existe una vía alternativa que usa dominio, email profesional, documento personal
y facturas de servicios.

- [ ] **Averiguarlo con certeza, gratis**: Centro de Seguridad → Iniciar
      verificación → seleccionar Colombia y "persona natural". El flujo muestra
      exactamente qué documentos acepta para ese caso. Son 5 minutos y no
      compromete a nada.

      Esto vale más que cualquier blog: los requisitos varían por país y esa
      pantalla es la fuente real.

- [ ] **Si no alcanza**: matrícula mercantil como **persona natural comerciante**
      en la Cámara de Comercio. Da un documento a nombre del establecimiento, es
      barato y sale rápido. Con eso RUT y matrícula coinciden.

---

## 5. Qué bloquea la verificación y qué no

| | Necesita verificación |
|---|---|
| Construir el OAuth | **No** |
| Probarlo con tu propia Página | **No** — Standard Access alcanza |
| Grabar el screencast | **No** |
| **Abrirlo a clientes** | **Sí** — Advanced Access lo exige |

Standard Access funciona con Páginas donde vos tenés rol. O sea: se puede
terminar todo, probarlo de punta a punta y dejarlo listo. Lo único que espera la
verificación es el último paso.

---

## 6. Los tres rechazos más frecuentes del App Review

1. **Screencast genérico.** Tiene que mostrar el flujo completo: login →
   conectar la cuenta → **la pantalla de consentimiento con el permiso visible**
   → la publicación saliendo. Un recorrido del producto que no muestra el scope
   en acción se rechaza.
2. **Pedir permisos de features que no existen.** Si no lo podés mostrar
   funcionando, rechazo directo.
3. **Un flujo que el revisor no puede reproducir.** Tiene que andar para un
   **usuario de prueba fresco**, no solo en tu máquina con tu cuenta.

---

## 7. El plan B que conviene tener igual

Un **fallback manual**: descargar el video, copiar el caption, y marcar la pieza
como publicada a mano. Un par de horas de trabajo, funciona **hoy**, con cero
dependencia de Meta.

Vale la pena aunque la verificación salga bien, por tres motivos: da valor
inmediato, cubre si el trámite se complica, y es el único camino para las
plataformas que nunca automaticemos.

---

## 8. Orden real de las cosas

```
HOY       →  Portfolio + averiguar qué acepta Meta con RUT   (vos, 5 min)
          →  Business Verification                            (vos, 1-14 días)
mientras  →  OAuth de Meta                                    (código)
después   →  desplegar a dominio público con HTTPS
luego     →  screencasts + App Review                         (3-7 días × intentos)
```

La verificación es lo único que puede arrancar ya y no depende de nadie. Todo lo
demás la espera.

---

## Fuentes

- [Publish Content using the Instagram Platform — Meta](https://developers.facebook.com/docs/instagram-platform/content-publishing/)
- [Pages API: Posts — Meta](https://developers.facebook.com/docs/pages-api/posts)
- [Meta Advanced Access: Which Permissions Need App Review](https://singhamandeep.com/what-is-meta-advanced-access/)
- [Meta App Review Screencast Guide (2026)](https://singhamandeep.com/meta-app-review-screencast-why-your-demo-video-gets-rejected-2026/)
- [Meta Verification Documents: What Gets Accepted (2026)](https://singhamandeep.com/meta-business-verification-documents-required/)
- [Meta App Review Now Takes 20 Days (2026) — bundle.social](https://bundle.social/blog/meta-app-review-20-days)
