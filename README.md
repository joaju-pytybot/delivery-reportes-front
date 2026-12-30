# Delivery Reportes — Front

SPA para el sistema de delivery: vendedores cargan pedidos, deliverys los toman y los entregan,
y cada uno descarga su reporte mensual en PDF o Excel. Consume la API de
[`Delivery-reportes-api`](../Delivery-reportes-api) (casos de uso CU-01 a CU-17 en `use_cases/`).

> **Compatibilidad:** este front usa los campos y filtros de las etapas 1 a 5 de la API
> (número de pedido, asignación, catálogo, Excel…). La API es estricta, así que **siempre se
> deploya primero la API (con `npm run migrate`) y después el front**.

**Stack:** React 19 · Vite 8 · TypeScript · Tailwind CSS v4 · React Router · TanStack Query ·
React Hook Form + Zod · Vitest + Testing Library + MSW.

## Requisitos

- Node.js 22+
- El backend corriendo (por defecto en `http://localhost:3000`)

## Puesta en marcha

```bash
npm install
cp .env.example .env.local   # opcional: solo si la API no está en el proxy por defecto
npm run dev                  # http://localhost:5173
```

En desarrollo, Vite hace proxy de `/api` al destino de `API_PROXY_TARGET` (por defecto
`http://localhost:3000`), así que no hace falta configurar CORS. Dos opciones:

**Contra la API deployada** (rápido, sin backend local). En `.env.local`:

```bash
API_PROXY_TARGET=https://delivery-reportes-api.onrender.com
```

Ojo: son datos reales de ese entorno. El plan gratuito de Render "duerme" el servicio, así
que la primera request puede tardar ~1 minuto.

**Contra la API local** (en `../Delivery-reportes-api`):

```bash
docker run --name delivery-mongo -p 127.0.0.1:27017:27017 -d mongo:8
npm ci
cp .env.example .env      # completar JWT_SECRET y BOOTSTRAP_*; PORT si el 3000 está ocupado
npm run bootstrap:admin   # crea el primer ADMIN
npm run dev
```

Si la API corre en otro puerto, apuntar `API_PROXY_TARGET` ahí (p. ej. `http://localhost:3001`).

Con el admin creado: iniciá sesión, cargá al menos una **zona** y después registrá
vendedores y deliverys desde `/registro`. Quedan pendientes hasta que el admin los acepta en **Usuarios**.

## Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `VITE_API_URL` | `/api/v1` | URL base que usa el navegador. En producción: `https://delivery-reportes-api.onrender.com/api/v1`, y el origen del front debe estar en `CORS_ORIGINS` del backend. |
| `VITE_ESTADISTICAS_DESDE` | vacío | Primer día que muestran las estadísticas al entrar (`AAAA-MM-DD`). Lo anterior se ve cambiando "Desde". Vacío: sin límite. |
| `API_PROXY_TARGET` | `http://localhost:3000` | Solo desarrollo: a dónde reenvía el proxy de Vite las llamadas a `/api`. |

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con HMR |
| `npm run build` | Typecheck + build de producción en `dist/` |
| `npm run preview` | Sirve el build localmente |
| `npm run lint` | ESLint |
| `npm test` | Tests (Vitest + MSW, sin backend real) |
| `npm run test:watch` | Tests en modo watch |

## Roles y pantallas

| Rol | Rutas | Puede |
|---|---|---|
| Vendedor | `/pedidos`, `/pedidos/nuevo`, `/pedidos/:id`, `/catalogo`, `/estadisticas`, `/reportes` | Crear, ver, editar y cancelar sus pedidos (mientras estén sin asignar o asignados); marcar "el cliente ya me pagó"; ver el catálogo de la empresa y vender de ahí; estadísticas de sus pedidos (CU-29); reporte mensual |
| Delivery | `/entregas` (Asignados / Pendientes / Entregados / Cancelados), `/reportes` | Ver solo los pedidos que le asignaron (no hay "disponibles para todos"), buscar uno por su número en cualquier estado, tomarlos al retirarlos, marcarlos como entregados, cancelar los suyos (asignados o tomados), subir la foto de la boleta de la transportadora |
| Admin | `/admin/pedidos`, `/admin/deliverys`, `/admin/zonas`, `/admin/catalogo`, `/admin/usuarios`, `/admin/estadisticas`, `/reportes` | Todos los pedidos (crear a nombre de un vendedor, asignar o liberar el delivery), carga por delivery y zona, zonas con delivery por defecto, catálogo de la empresa (productos, stock y fotos), usuarios, estadísticas de pedidos y entregas (CU-29) y reportes |

Ciclo del pedido: **Sin asignar** (recibe su número `#N`; ningún delivery lo ve) → **Asignado** (por el
admin o por la zona) → **Tomado** → **Entregado** (o **Cancelado** mientras nadie
lo tomó). El admin puede reasignar o liberar un pedido tomado. En la API, "Sin asignar" y "Asignado"
son el mismo estado, `INICIADO`, sin o con `repartidorId`: la conversión (`estadoVisible`) y las etiquetas
(`estadoLabels`) están en `src/features/pedidos/types.ts`.

## Marca

El logo de Ato Logística está en `public/`, con fondo transparente:

- `logo-ato-256.webp` (encabezado) y `logo-ato-512.webp` (login y registro);
- `logo-ato.png` (512 × 512), el mismo logo en PNG para usar fuera del front, por ejemplo en el PDF o el Excel del backend;
- `favicon.svg`, un ícono vectorial simplificado (pin con "A") que se lee a 16 px;
- `apple-touch-icon.png` (180 × 180, fondo blanco).

## Estructura

```
src/
  app/            router (rutas lazy por rol), layouts, providers
  components/ui/  kit propio: Button, Field/Input/Select, Card, Dialog, Toast, Tabs, MoneyInput…
  features/
    auth/         sesión (localStorage + logout al vencer el JWT), login, registro, guards
    pedidos/      tipos, API + hooks de Query, formulario, listado, detalle, acciones, asignación
    catalogo/     catálogo de la empresa y de los proveedores (y selector del formulario de pedido)
    proveedores/  ventas y saldo de cada proveedor (los ve él y el admin)
    entregas/     vista mobile-first del delivery
    reportes/     descarga del reporte mensual (PDF o Excel)
    estadisticas/ pedidos y entregados por día, semana o mes (admin, y el vendedor los suyos)
    admin/        pedidos, deliverys, zonas y usuarios
  lib/            cliente HTTP (ApiError), formatos (Gs, fechas en America/Asuncion)
  test/           MSW, fixtures y helper para montar la app
```

## Convenciones

- **Importes:** enteros en guaraníes, formateados `es-PY` (`350.000 Gs`). El front muestra
  una vista previa (`calcularMontos`, con pago directo y ganancia), pero **los importes los
  calcula siempre el backend**: nunca se envían.
- **El envío se suma al precio:** el vendedor carga lo que vale el producto. El delivery cobra venta + delivery
  y a rendir = venta. Los pedidos cargados cuando el precio incluía el envío conservan esa regla, salvo que se
  editen antes de que alguien los tome: ahí pasan a sumarlo (`envioAparte`, ver `cobraEnvioAparte` en `features/pedidos/cobro.ts`).
- **Delivery tercerizado (CU-28):** el admin lo tilda en Deliverys y carga su tarifa por zona. Rinde todo lo que cobró y se le
  paga aparte (`pagoDelivery`, fijado al entregar). El precio de la zona no cambia y solo el admin ve estos datos.
- **Detalle de un delivery:** Usuarios → Ver detalle. La API no tiene un resumen propio: los números son el `total` de `GET /pedidos` por estado.
- **Fulfillment (CU-31):** la empresa le cobra al vendedor un monto por pedido, que el admin cambia en el detalle del vendedor. Queda
  fijado en el pedido al crearlo (`costoFulfillment`; ausente en los viejos = no paga) y se descuenta de su ganancia y su saldo, no de "a rendir".
- **Saldo y rendición (CU-23):** lo entregado desde el 01/01/2027 entra en el saldo del vendedor cuando el delivery rinde lo que cobró; mientras tanto se
  muestra aparte (`porRendir`) y no se puede pagar. La regla la aplica la API: `esperaRendicion` en `features/saldos/saldo.ts` solo la explica en pantalla.
- **Proveedores (CU-32):** es un rol propio (`PROVEEDOR`) que se elige al registrarse; el admin aprueba la cuenta, no cada producto. Usa las mismas pantallas
  del catálogo que el admin (`features/catalogo`, prop `propio`), pero solo con lo suyo: pone el precio a vendedores, carga el stock y, si quiere, su costo, que solo ven él y
  el admin. Lo que archiva un admin solo lo reactiva un admin (`archivadoPorAdmin`). `proveedorId: null` es la empresa, que sigue teniendo productos propios con margen.
  Por cada pedido con productos suyos se le debe lo que valen menos **un** fulfillment (aparte del que paga el vendedor), sin importar las unidades; entra a su saldo
  con la misma regla que el del vendedor. `features/proveedores` muestra sus ventas y su saldo, al proveedor y al admin; nunca le llegan datos del cliente ni del vendedor.
- **Posibles duplicados (CU-33):** `/admin/pedidos/duplicados`, a la que se llega por el aviso de Pedidos. Muestra juntos los pedidos sin entregar del
  mismo teléfono y producto; el admin se queda con uno (los otros se cancelan) o los marca como compras distintas.
  Si el cliente ya pidió el producto a otro vendedor, el pedido que carga un vendedor queda "En revisión" (`enRevision`), sin
  delivery, hasta que un admin decide; el formulario solo le avisa al admin, porque lo que él carga no se retiene. Es un estado visible más: usar `estadoVisible`, no `estado === 'INICIADO'`.
- **Forma de cobro:** solo se ofrece contraentrega. La transferencia al vendedor y el pago mixto siguen apareciendo en los pedidos que ya los tenían.
- **Pago directo al vendedor (pedidos viejos):** el delivery no cobra (`montoTotal = 0`) y a rendir = −delivery.
- **Costos:** el delivery nunca los recibe; el vendedor y el admin ven costo y ganancia.
- **Boleta de depósito (CU-17):** la foto se comprime a JPEG en el navegador y se sube directo a
  Cloudflare R2 con una URL firmada (`features/pedidos/boleta.ts`); la API solo firma y confirma.
  El bucket tiene que tener en su CORS el origen del front (`http://localhost:5173` en dev).
- **Teléfonos:** cada contacto ofrece llamar y WhatsApp (`lib/telefono.ts`: `0981…` → `wa.me/595981…`).
- **Contratos estrictos:** la API rechaza campos desconocidos, así que los opcionales vacíos
  se omiten (ver `toCreatePayload` / `toUpdatePayload` en `features/pedidos/form.ts`).
- **Errores:** `ApiError { status, message, detalles }`. Los `detalles` de un 400 se mapean a
  los campos del formulario (`applyApiErrors`).
- **Sesión:** el JWT dura lo que configure el backend (1 h por defecto) y no hay refresh: al
  vencer, o ante cualquier 401, se vuelve al login con un aviso.
- **Fechas:** se muestran y filtran en hora de Paraguay; los filtros `desde`/`hasta` se envían
  como ISO con offset en un intervalo `[desde, hasta)`.
- **Rate limit:** la API permite 300 requests cada 15 min por IP, así que la lista de pedidos
  asignados del delivery se refresca cada 30 s y solo con la pestaña visible.

## Deploy

Es una SPA estática: el build genera `dist/` y no necesita un servidor Node en ejecución.

```bash
nvm use        # Node 22 (ver .nvmrc)
npm ci
npm run build  # usa .env.production → API en Render
```

Checklist del hosting:

1. **Publicar `dist/`** por HTTPS.
2. **Fallback de SPA:** cualquier ruta que no sea un archivo debe devolver `index.html`
   (si no, recargar en `/pedidos` da 404). En **Netlify** ya está resuelto con
   `public/_redirects` (y el caché de assets con `public/_headers`), que el build copia a
   `dist/`. En nginx:

   ```nginx
   location / {
     try_files $uri /index.html;
   }
   ```

3. **Caché:** `assets/*` puede cachearse por un año (los nombres cambian en cada build);
   `index.html` sin caché (`Cache-Control: no-cache`), para que cada deploy se vea al instante.
4. **CORS en el backend:** agregar el dominio del front (p. ej. `https://tudominio.com`) a
   `CORS_ORIGINS` del servicio en Render. Sin eso el navegador bloquea todas las llamadas,
   incluido el login.
5. **Datos iniciales:** un usuario ADMIN en la base de producción (`npm run bootstrap:admin`
   en el backend) y al menos una zona activa, cargada desde **Zonas**.

Para apuntar a otra API, cambiar `VITE_API_URL` en `.env.production` (o pasarla como variable
de entorno al build) y volver a buildear: el valor queda fijo dentro del bundle.
