# Mi cargador

Controla tu cargador, sea de la marca que sea, y mira cuánto te cuesta **de verdad** cargar el coche eléctrico, en casa y fuera.

Una web app para el móvil (HTML + CSS + JS, sin compilar) con un servidor pequeño y opcional para hablar con los cargadores.

Para ver la demostración, abre la app con `#demo` al final de la dirección.

<p>
<img src="docs/resumen.jpg" width="200" alt="Resumen del mes con el precio de la luz de cada hora">
<img src="docs/cargador.jpg" width="200" alt="Control del cargador">
<img src="docs/luz.jpg" width="200" alt="Factura de la luz y comparación">
<img src="docs/anadir.jpg" width="200" alt="Añadir factura, captura, carga o CSV">
<img src="docs/oscuro.jpg" width="200" alt="Modo oscuro">
</p>

La primera vez te hace tres preguntas (dónde cargas, tu tarifa y tu coche) y queda lista.

## Qué hace

**En casa**
- Calcula el coste de cada carga hora a hora con tu tarifa 2.0TD (punta, llano y valle, festivos nacionales incluidos).
- Reparte lo fijo del contrato entre las cargas del mes: potencia, alquiler del contador y bono social, con impuesto eléctrico e IVA. Útil si el contrato es solo para el cargador, como en un garaje aparte.
- Te dice cuánto habrían costado esas mismas cargas con otras tarifas.
- Fuentes de datos: cargadores conectados (tabla de abajo), CSV de cualquier cargador o cargas a mano.

**Factura de la luz**
- Sube el PDF o una foto, o rellena los datos. La app separa lo que gastó el coche en ese periodo.
- Calcula lo que habrías pagado con otras tarifas, con tu consumo por horas y tu potencia.
- Dentro de Claude, «Buscar ofertas de hoy» busca en la web ofertas y opiniones, con enlace a cada fuente. No envía datos de tu factura.

**Fuera de casa** (Zunder, Tesla Supercharger, Ionity, Iberdrola, Endesa X Way, Acciona Recarga, Electromaps, Wenea, Repsol…)
- Apunta cada recarga con importe, kWh y lugar, y adjunta la factura en PDF o una foto.
- Lee las facturas en PDF para rellenar el formulario. Dentro de Claude también lee fotos y capturas de pantalla, y si en una captura o factura salen varias recargas, crea una entrada por cada una (puedes desmarcar las que no quieras).
- El botón + admite cualquier archivo: reconoce si es una recarga, la factura de la luz o un historial en CSV.
- Admite varias facturas a la vez, de redes distintas, y avisa de las recargas que ya tenías (mismo día e importe).
- En Android, con la app instalada, puedes compartir la factura desde la app de la red directamente a «Mi cargador».
- Importa el historial en CSV si la app lo da.

**Resumen**: gasto del mes, €/100 km, €/kWh medio y comparación mes a mes entre casa y fuera.

**Ahorro**
- Lo que ahorras (o pagas de más) frente a un coche de gasolina o diésel, este mes y desde el principio. El consumo y el precio del litro se configuran en Ajustes.
- Simulador de horas valle: cuánto te habrías ahorrado en cada carga, en el mes y en total cargando solo en valle, y aviso si la última carga entró en horas caras. Si tu tarifa cobra igual a cualquier hora, te dice con qué tarifa de 3 periodos te saldría más barato.

**App instalable (PWA)**: con icono propio, a pantalla completa y funciona sin conexión cuando la abres desde GitHub Pages.

## Qué cargadores se pueden conectar

| Cargador | Estado y cargas | Iniciar y pausar | Bloquear | Potencia | Solo horas baratas | Cómo se conecta |
|---|---|---|---|---|---|---|
| V2C, dentro de Claude | Sí | No | Sí | Sí | Sí | Conector de V2C |
| V2C, en la web | Sí | Sí | Sí | Sí | Desde la app de V2C | Clave API |
| Wallbox | Sí | Sí | Sí | Sí | Desde su app | Cuenta de Wallbox (API no oficial) |
| Easee | Sí | Sí | Sí | Sí | Desde su app | Cuenta de Easee |
| Zaptec | Sí | Sí | No | Sí | Desde su app | Cuenta de Zaptec |
| go-e | Estado; cargas por CSV | Sí | No | Sí | Desde su app | Número de serie y clave API |
| Cualquiera con OCPP 1.6 | Sí | Sí | Sí | Si admite perfiles de carga | Sí | Dirección OCPP de tu servidor |

Wallbox, Easee, Zaptec, go-e y OCPP necesitan el servidor y **no funcionan dentro de Claude**, que no deja a la página hablar con otros sitios. Las conexiones están probadas con simuladores hechos a partir de la documentación de cada marca, no con aparatos reales.

## El servidor (Cloudflare Workers, plan gratuito)

Sirve la app y habla con las marcas.

```sh
npm install
npx wrangler deploy
```

Abre la dirección que te da (`https://mi-cargador.….workers.dev`) y pulsa Cargador → Conectar un cargador.

- **Claves:** no guarda las de las marcas. Se quedan en tu navegador y viajan en cada petición.
- **OCPP:** la app crea una dirección con una clave secreta y la pones en tu cargador. El servidor guarda su estado y sus cargas. Un cargador solo suele admitir una dirección OCPP: si ya usas otra, dejará de estar en ella.
- **Solo horas baratas con OCPP:** el servidor limita la potencia a 0 A en llano y punta y la sube en valle, con fines de semana y festivos nacionales, aunque la app esté cerrada.
- **Variables opcionales:** `ALLOWED_ORIGINS` (otras webs que pueden usarlo, separadas por comas) y `OCPP_KEY` (si la pones, es la única clave OCPP válida).

Para desarrollar: `npm run dev` y `npm test`.

**Clave API de V2C**: en v2c.cloud → Usuario → API → «Obtener token». La API permite 1000 llamadas al día y da 5 sesiones por consulta, así que la app pide el historial semana a semana (12 semanas la primera vez).

**Clave de Anthropic** (opcional): en console.anthropic.com. La app llama directamente a la API desde tu navegador; cada lectura cuesta céntimos.

## Dónde se guardan los datos

| Cómo la abres | Cargas y gastos | Facturas adjuntas |
|---|---|---|
| Web normal (GitHub Pages, tu servidor) | En ese navegador (`localStorage`), también las claves API | En ese navegador (IndexedDB) |
| Como artifact de Claude | En tu cuenta de Claude, privados | En ese dispositivo |

Haz copias de seguridad desde **Ajustes → Copia de seguridad**: es un archivo `.json` que luego puedes restaurar en otro dispositivo. No lleva las facturas adjuntas ni las claves.

Fuera de Claude, la app solo habla con tu servidor, si lo usas, y con: Google Fonts, cdnjs (pdf.js) y jsDelivr (Tesseract, para leer fotos sin IA) cuando hacen falta, la API de V2C si pones tu clave, y la API de Anthropic si pones la suya.

## Publicarla en GitHub Pages

1. Settings → Pages → *Deploy from a branch* → `main` / raíz.
2. Abre `https://<tu-usuario>.github.io/mi-cargador/`.
3. En el móvil: en Android, menú ⋮ → «Instalar aplicación»; en iPhone, Compartir → «Añadir a pantalla de inicio».

## Configurar

En **Ajustes**:
- Elige tu tarifa o crea una nueva con los precios de tu contrato.
- Marca si los precios llevan impuestos y si hay descuento en la energía.
- Indica los kW contratados, la fecha de inicio del contrato y el consumo de tu coche (kWh/100 km).
- Desmarca «El contrato es solo para el cargador» si el cargador comparte contador con la casa. Así no se le imputa lo fijo.

Las tarifas que vienen de ejemplo son ofertas vistas en noviembre de 2026. Compruébalas antes de contratar.

## Añadir otra marca

1. En `server/marcas.js`, un adaptador con `login`, `devices`, `status`, `sessions` y las órdenes que admita.
2. En `cargadores.js`, su nombre, lo que sabe hacer (`caps`) y los datos que pide.

## Licencia

MIT
