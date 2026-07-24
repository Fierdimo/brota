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
| OAuth de Meta (`/api/social/meta/connect` + callback) | ✅ falta probarlo con credenciales reales |
| Fallback manual (descargar + copiar caption) | ❌ falta |
| TikTok, LinkedIn, Twitter | ❌ sin publicador |

El código está completo. Para probarlo de punta a punta solo faltan
`META_APP_ID` y `META_APP_SECRET` de una app real: el flujo se verificó hasta el
canje del código, que es donde Meta pide credenciales válidas.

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
      pantalla es la fuente real. La documentación para desarrolladores **no
      lista los documentos** — remite al Business Help Center, y esa página
      exige sesión iniciada, así que no hay forma de verla desde afuera.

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

Esto está **confirmado en la documentación oficial**, no inferido:

> "Apps requesting advanced level access to permissions must complete Business
> Verification. **Exception: if your app is only used by people with roles on the
> app itself, verification isn't necessary.**"
> — [Business Verification, Meta for Developers](https://developers.facebook.com/documentation/development/release/business-verification)

O sea: se puede terminar todo, probarlo de punta a punta y dejarlo listo. Lo
único que espera la verificación es abrirlo a clientes.

---

## 5 bis. Access Verification — pregunta abierta ⚠️

Además de la Business Verification y del App Review, existe una tercera cosa:
**Access Verification**, que determina si el negocio opera como **Tech Provider**.

> "Access verification is the process Facebook uses to determine if a business
> operates as a Tech Provider. When an app created by a business calls certain
> endpoints, the system checks whether the user has a role on the app. If not, it
> verifies the business's Tech Provider status. **Access verification is
> independent of App Review.**"
> — [Access Verification, Meta for Developers](https://developers.facebook.com/documentation/development/release/access-verification)

Lo que **no** pude determinar: a qué endpoints aplica. La documentación no lo
dice y casi todo lo que se encuentra afuera está atado a WhatsApp, no a
publicación en Páginas o Instagram.

**Por qué importa más allá de redes**: Brota ya provisiona líneas de WhatsApp a
sus usuarios (`whatsapp_line_requests`, aprobación por admin). Eso es
exactamente el perfil de un ISV, y hay referencias a que los ISVs debían
inscribirse al Tech Provider Program antes de junio de 2025. Si aplica, sería un
tema **de la función que ya está en el producto**, no del futuro.

- [ ] Averiguar si Access Verification / Tech Provider aplica al caso de Brota,
      tanto para WhatsApp como para publicación en redes. La consola de Meta
      avisa al admin del negocio cuando hace falta.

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

Oficiales de Meta (mandan sobre todo lo demás):

- [Business Verification — Meta for Developers](https://developers.facebook.com/documentation/development/release/business-verification)
- [Access Verification — Meta for Developers](https://developers.facebook.com/documentation/development/release/access-verification)
- [Publish Content using the Instagram Platform](https://developers.facebook.com/docs/instagram-platform/content-publishing/)
- [Pages API: Posts](https://developers.facebook.com/docs/pages-api/posts)

De terceros (útiles para tiempos y motivos de rechazo, no para requisitos):
- [Meta Advanced Access: Which Permissions Need App Review](https://singhamandeep.com/what-is-meta-advanced-access/)
- [Meta App Review Screencast Guide (2026)](https://singhamandeep.com/meta-app-review-screencast-why-your-demo-video-gets-rejected-2026/)
- [Meta Verification Documents: What Gets Accepted (2026)](https://singhamandeep.com/meta-business-verification-documents-required/)
- [Meta App Review Now Takes 20 Days (2026) — bundle.social](https://bundle.social/blog/meta-app-review-20-days)
