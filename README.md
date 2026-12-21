# Mi cargador

Cuánto te cuesta **de verdad** cargar el coche eléctrico, en casa y fuera.

Una web app de un solo archivo (HTML + CSS + JS, sin compilar ni dependencias) pensada para el móvil.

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

## Dónde se guardan los datos

| Cómo la abres | Cargas y gastos | Facturas adjuntas |
|---|---|---|
| Web normal (GitHub Pages, tu servidor) | En ese navegador (`localStorage`) | En ese navegador (IndexedDB) |
| Como artifact de Claude | En tu cuenta de Claude, privados | En ese dispositivo |

Haz copias de seguridad desde **Ajustes → Copia de seguridad**: es un archivo `.json` que luego puedes restaurar en otro dispositivo. Las facturas adjuntas no van incluidas.

No se envía nada a ningún servidor propio. Fuera de Claude, la única petición externa es la de las fuentes de Google y, si lees un PDF, la descarga de pdf.js desde cdnjs.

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
