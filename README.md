# Mi cargador

Cuánto te cuesta **de verdad** cargar el coche eléctrico, en casa y fuera.

Una web app de un solo archivo (HTML + CSS + JS, sin compilar ni dependencias) pensada para el móvil.

**Pruébala:** https://aristewi.github.io/mi-cargador/ · **Demostración con datos de ejemplo:** https://aristewi.github.io/mi-cargador/#demo

<p>
<img src="docs/resumen.jpg" width="200" alt="Resumen del mes con el dial de 24 horas">
<img src="docs/casa.jpg" width="200" alt="Cargas en casa por horas">
<img src="docs/anadir.jpg" width="200" alt="Añadir factura, captura, carga o CSV">
<img src="docs/oscuro.jpg" width="200" alt="Modo oscuro">
</p>

La primera vez te hace tres preguntas (dónde cargas, tu tarifa y tu coche) y queda lista.

## Qué hace

**En casa**
- Calcula el coste de cada carga hora a hora con tu tarifa 2.0TD (punta, llano y valle, festivos nacionales incluidos).
- Reparte lo fijo del contrato entre las cargas del mes: potencia, alquiler del contador y bono social, con impuesto eléctrico e IVA. Útil si el contrato es solo para el cargador, como en un garaje aparte.
- Te dice cuánto habrían costado esas mismas cargas con otras tarifas.
- Fuentes de datos:
  - **V2C (Trydan, Trydan Pro…)** en directo, usando el conector de V2C cuando abres la app en Claude. También permite bloquear, cambiar la intensidad y programar «solo horas valle».
  - **CSV de cualquier cargador** (Wallbox, Easee, Zaptec, Ohme, Tesla Wall Connector, Pod Point, V2C Cloud…). Detecta las columnas solo y puedes corregirlas.
  - Cargas a mano.

**Fuera de casa** (Zunder, Tesla Supercharger, Ionity, Iberdrola, Endesa X Way, Electromaps, Wenea, Repsol…)
- Apunta cada recarga con importe, kWh y lugar, y adjunta la factura en PDF o una foto.
- Lee las facturas en PDF para rellenar el formulario. Dentro de Claude también lee fotos y capturas de pantalla, y si en una captura o factura salen varias recargas, crea una entrada por cada una (puedes desmarcar las que no quieras).
- Importa el historial en CSV si la app lo da, por ejemplo el de Tesla.

**Resumen**: gasto del mes, €/100 km, €/kWh medio y comparación mes a mes entre casa y fuera.

**Ahorro**
- Lo que ahorras (o pagas de más) frente a un coche de gasolina o diésel, este mes y desde el principio. El consumo y el precio del litro se configuran en Ajustes.
- Simulador de horas valle: cuánto te habrías ahorrado en cada carga, en el mes y en total cargando solo en valle, y aviso si la última carga entró en horas caras. Si tu tarifa cobra igual a cualquier hora, te dice con qué tarifa de 3 periodos te saldría más barato.

**App instalable (PWA)**: con icono propio, a pantalla completa y funciona sin conexión cuando la abres desde GitHub Pages.

## Funciona en cualquier navegador, no solo en Claude

| Función | En Claude | En la web (GitHub Pages) |
|---|---|---|
| V2C: cargas, estado, bloquear, intensidad | Conector V2C | Tu **clave API de V2C** (Ajustes → Conexiones) |
| V2C: programar «solo valle» | Sí | Desde la app de V2C (la API pública no lo permite) |
| Leer facturas PDF | Claude | Sí, en el móvil; mejor con clave de Anthropic |
| Leer fotos y capturas | Claude | Con **clave de Anthropic**, o reconocimiento de texto básico en el propio móvil |
| CSV de cualquier cargador o app | Sí | Sí |

**Clave API de V2C**: en v2c.cloud → Usuario → API → «Obtener token». La API permite 1000 llamadas al día y da 5 sesiones por consulta, así que la app pide el historial semana a semana (12 semanas la primera vez).

**Si el navegador no deja conectar con V2C (CORS)**, despliega el proxy de `proxy/worker.js` en Cloudflare Workers (plan gratuito):
1. dash.cloudflare.com → Workers → Create → pega `proxy/worker.js` → Deploy.
2. Si tu web no es `https://aristewi.github.io`, añade la variable `ALLOWED_ORIGINS` con tu dirección.
3. En la app, Ajustes → Conexiones → «Proxy para V2C», pega la dirección del worker (`https://….workers.dev`).

El proxy solo reenvía a la API de V2C, solo desde tu web, y no guarda la clave.

**Clave de Anthropic** (opcional): en console.anthropic.com. La app llama directamente a la API desde tu navegador; cada lectura cuesta céntimos.

## Dónde se guardan los datos

| Cómo la abres | Cargas y gastos | Facturas adjuntas |
|---|---|---|
| Web normal (GitHub Pages, tu servidor) | En ese navegador (`localStorage`), también las claves API | En ese navegador (IndexedDB) |
| Como artifact de Claude | En tu cuenta de Claude, privados | En ese dispositivo |

Haz copias de seguridad desde **Ajustes → Copia de seguridad**: es un archivo `.json` que luego puedes restaurar en otro dispositivo. Las facturas adjuntas no van incluidas.

No hay servidor propio. Fuera de Claude, la app solo habla con: Google Fonts, cdnjs (pdf.js) y jsDelivr (Tesseract, para leer fotos sin IA) cuando hacen falta, la API de V2C si pones tu clave, y la API de Anthropic si pones la suya.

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

## Añadir otro cargador en directo

La integración en directo con V2C usa el conector MCP de V2C dentro de Claude (`app.js`, sección *V2C*). Para otra marca con API o conector MCP, añade otro bloque igual que `v2cInit` / `v2cSync`, que convierta sus sesiones al formato de registro:

```js
{ id, k: 'casa', src: 'Marca', s: 'AAAA-MM-DDTHH:MM', e: 'AAAA-MM-DDTHH:MM', kwh: 12.3, h: [kWh por hora opcional] }
```

## Licencia

MIT
