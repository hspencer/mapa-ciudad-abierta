# Mapa 3D · Ciudad Abierta

Mapa 3D **soberano y autocontenido** de la Ciudad Abierta (Ritoque, Chile): navega el
terreno con volumen —tipo Google Earth, pero solo de ese trozo del planeta— y
**superpone capas de datos georreferenciados** que se prenden y apagan.

Es una página web estática: **sin build, sin backend, sin claves de API, sin rastreo**.
Abrís un archivo y funciona. El objetivo a mediano plazo es convertirlo en una
**extensión de MediaWiki** para alimentarlo con los datos de la wiki de Amereida.

---

## Soberano y autocontenido: qué significa aquí

- **Autocontenido:** toda la aplicación son tres archivos de texto (`index.html`,
  `js/app.js`, `css/style.css`) más los datos en `data/`. No hay servidor propio, no hay
  base de datos, no hay proceso de compilación. Se sirve como archivos estáticos (p. ej.
  GitHub Pages) o incluso desde una carpeta local.
- **Soberano:** no depende de ningún servicio propietario ni de ninguna clave privada.
  No usa Google Maps, ni Mapbox, ni Cesium Ion, ni tokens. Todo el software es de
  **licencia libre** y todos los datos son de **acceso público**. Cada pieza externa
  (motor, relieve, imágenes, tipografías) es **sustituible y autohospedable**: se puede
  descolgar de internet y servir desde tu propia infraestructura sin cambiar la lógica.
- **Sin telemetría:** no se carga analítica, cookies ni scripts de terceros fuera de los
  estrictamente cartográficos. La posición de la cámara vive en la URL (`#`), no en un
  servidor.

> El norte es que, el día de mañana, esto pueda correr **100% dentro de tu propio
> servidor MediaWiki**, con el DEM, las teselas y las tipografías alojados por ti y los
> datos saliendo de la wiki de Amereida. Hoy ya es soberano en software y datos; lo único
> externo son los *hosts* que sirven las teselas, y están documentados para migrarlos.

---

## Qué hace hoy

- **Volumen real del terreno** (relieve 3D navegable: órbita, inclinación, zoom).
- **Textura fotográfica drapeada** sobre el relieve (imagen satelital proyectada sobre el
  modelo de elevación → sensación de volumen fotográfico).
- **Capas de datos GeoJSON** con encendido/apagado, etiquetas y ficha emergente.
- **Selector de bases/estilos** agrupado por soberanía: **vectorial propio** (*Mapa* y *Gris*,
  estilados por nosotros con la paleta tomada de **tokens CSS**), **Sentinel‑2** (soberano),
  abiertos (OpenTopoMap, CARTO) y varios **HD no soberanos** (familia Esri) para comparar.
- **Exageración de volumen** ajustable y **vista inicial** restaurable.
- **Mar aplanado:** el DEM global trae batimetría (el cañón submarino de Concón se veía
  como un "abismo"); se recorta a 0 m **en el navegador**, sin servidor extra.
- La posición y el ángulo quedan en la URL, así que cada encuadre es compartible.

---

## Tecnología, exactamente

| Capa | Qué es | Versión / endpoint | Licencia |
|---|---|---|---|
| **Motor de render** | [MapLibre GL JS](https://maplibre.org) — render WebGL de mapas vectoriales/ráster y **terreno 3D** | `maplibre-gl@4.7.1` (vía unpkg CDN) | BSD-3-Clause |
| **Relieve / DEM** | Teselas de elevación codificadas en **`terrarium`**, consumidas como fuente `raster-dem` | `s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` | Dominio público / abiertas |
| **Base vectorial (soberana)** | **OpenFreeMap** (OpenMapTiles) — estilo propio en `js/app.js`, colores desde tokens CSS; variantes *Mapa* y *Gris* | `tiles.openfreemap.org/planet` | Libre, sin clave (ODbL) |
| **Satélite soberano** | **Sentinel‑2 cloudless** (EOX · datos Copernicus), ~10 m | `tiles.maps.eox.at/.../s2cloudless-2024_3857/...` | CC BY‑NC‑SA |
| **Abiertas (terceros)** | OpenTopoMap (topográfico) · CARTO (Positron/Voyager/Dark) | XYZ respectivos, sin clave | CC‑BY‑SA · © CARTO·OSM |
| **HD (no soberanas)** | Familia **Esri** (Satélite, Topo, Calles, Relieve sombreado, Físico, NatGeo, Gris claro/oscuro) — para comparar | `server.arcgisonline.com/.../{service}/MapServer/tile/{z}/{y}/{x}` | Atribución; no redistribuible |
| **Tipografías (glyphs)** | Fuentes PBF para las etiquetas, servidas por **OpenFreeMap** | `tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf` | Libre, sin clave |
| **Datos propios** | Capas GeoJSON en `data/` (`EPSG:4326`) | archivos locales del repo | tuya (CC-BY sugerida) |

Nada de lo anterior requiere registro ni clave. Todo se carga por HTTPS directo.

### Cómo se arma el mapa (en `js/app.js`)

1. **Un estilo MapLibre armado en código:** una capa ráster por base (lista `RASTER_BASES`),
   más la **base vectorial** (`ofm` → OpenFreeMap) con su juego de capas propio (`v-*`), el
   `dem`, el `hillshade` de relieve, el `terrain` (volumen) y el `sky`. Un **puente CSS→mapa**
   (`leerPaleta`/`aplicarPaleta`) lee tokens `--map-*` / `--mapg-*` y pinta las capas `v-*`,
   así el estilo del mapa se edita desde el CSS.
2. **Terreno 3D:** `terrain: { source: 'dem', exaggeration: 1.5 }` levanta la geometría a
   partir del DEM. El `hillshade` añade sombreado.
3. **Recorte de la batimetría:** se registra un *protocolo* propio de MapLibre
   (`addProtocol('clampsea', …)`) que intercepta cada tesela del DEM, la decodifica
   (`elevación = R·256 + G + B/256 − 32768`) y **aplana a 0 m todo lo que esté bajo el
   nivel del mar**. Así el fondo marino no deforma la escena. Ocurre en el cliente, sin
   depender de ningún servidor.
4. **Capas de datos:** un registro `CAPAS = [{id, nombre, url, color, visible}]`. Cada
   entrada carga un GeoJSON y genera automáticamente capas de puntos, polígonos y
   etiquetas, con *popup* al hacer clic. Añadir una capa = añadir una línea.
5. **Interfaz:** panel flotante (base, capas, exageración, vista inicial) +
   `NavigationControl`/`ScaleControl` de MapLibre. El estado de cámara va en el `hash`.

### De dónde vienen los datos del relieve

Las teselas `terrarium` (proyecto *Tilezen/Mapzen*, hoy en **AWS Open Data**) combinan
varias fuentes públicas: **SRTM**, **Copernicus GLO-30**, **GMTED2010**, **NED/3DEP** y
batimetría **GEBCO/ETOPO1**. Resolución del orden de ~30 m. Es el relieve "de arranque":
suficiente para probar la navegación, y **reemplazable** por el modelo del dron.

---

## Soberanía plena: cómo cortar toda dependencia externa

Hoy el software y los datos son libres, pero las teselas se sirven desde *hosts* de
terceros. Para quedar 100% autónomos, cada pieza se autohospeda:

| Pieza | Hoy (host externo) | Autohospedaje soberano |
|---|---|---|
| MapLibre GL JS | unpkg CDN | copiar `maplibre-gl.js/.css` al repo (`vendor/`) |
| DEM | AWS terrarium | generar teselas `terrarium` del bbox con **GDAL** desde Copernicus/SRTM (o desde el dron) y servirlas locales |
| Imagen satelital | Esri | **Sentinel-2 cloudless (EOX, CC-BY)** o el **ortofotomosaico del dron** |
| Base OSM | openstreetmap.org | teselas OSM propias o un `.pmtiles` local |
| Tipografías | OpenFreeMap | copiar los PBF de las fuentes usadas al repo |

Con esos cinco pasos, el mapa corre sin tocar un solo servidor ajeno: ideal para
empotrarlo dentro de la infraestructura de la wiki.

### Caché del área (recomendado para la wiki)

Como la Ciudad Abierta es un área pequeña, lo más robusto es **pre-generar la pirámide de
teselas del recuadro** (satélite abierto + relieve) y servirla **estática** (un directorio
`{z}/{x}/{y}` o un único `.pmtiles`). Así el visor no depende de ningún proveedor en tiempo
de vista, funciona sin conexión y **los bots de spam no cuestan nada**: son archivos
estáticos, sin facturación por render —a diferencia de Google Maps, donde el abuso disparó
la cuenta—. Importante: el caché debe partir de imagen **abierta** (Sentinel‑2 o el
ortofotomosaico del dron); cachear Esri violaría sus términos.

---

## Cómo correrlo

Por las capas GeoJSON hay que servirlo por HTTP (no `file://`):

```bash
cd mapa-ciudad-abierta
python3 -m http.server 8787
```

Abrir http://localhost:8787. Para publicarlo basta **GitHub Pages** (rama `main`, carpeta
raíz): al ser estático, funciona tal cual.

---

## Añadir una capa de datos

Cada capa es un archivo GeoJSON. Para sumar una, se agrega una entrada al registro `CAPAS`
en [`js/app.js`](js/app.js):

```js
const CAPAS = [
  { id: 'sitios', nombre: 'Sitios y obras (demo)', url: 'data/sitios-demo.geojson', color: '#e8b04b', visible: true },
  // { id: 'perimetro', nombre: 'Perímetro', url: 'data/perimetro.geojson', color: '#4bb3e8', visible: true },
];
```

Coordenadas en `EPSG:4326` (lon, lat). Propiedades reconocidas en las fichas:
`nombre`/`name`, `descripcion`/`description`, y `aprox: true` para marcar ubicaciones
provisorias. La capa `data/sitios-demo.geojson` trae ubicaciones **aproximadas, solo para
probar el render**; se reemplazan por datos reales.

---

## Georreferenciar planos sin coordenadas (overlays)

Los planos de la Ciudad Abierta (ortofoto Vega-Bólsico, plano general) **no traen
coordenadas**: son imágenes ploteadas. Para ubicarlos sobre el mundo se montan como
**capas-imagen ajustables** y se *calzan a mano* contra el satélite usando rasgos
reconocibles (la costa, el estero, los caminos).

- Cada imagen se muestra con su **fondo original**; se mezcla con el satélite ajustando
  la **opacidad** del overlay.
- En el panel, cada overlay tiene: ○ activo (para el teclado), casilla mostrar y opacidad.
- Con el overlay activo: **flechas** mover · **+ −** escalar · **Q E** rotar ·
  **Mayús** = pasos grandes · **C** imprime las coordenadas en la consola.
- Una vez calzado, esas coordenadas (`center/width/height/rotation` en
  [`js/app.js`](js/app.js)) quedan fijas, y de ahí se **traza el perímetro del predio**
  como una capa GeoJSON. Es un calce aproximado (no topográfico); se vuelve exacto el día
  que haya un archivo georreferenciado (KMZ/SHP/GeoJSON) o el ortomosaico del dron con su
  *world file*.

---

## Hoja de ruta

1. **Concepto (esto).** Navegación 3D + capas sobre datos públicos.
2. **Datos de Amereida.** Conectar las fichas georreferenciadas de la wiki como capas:
   travesías, obras, hitos, fotografías localizadas. Perímetro de la Ciudad Abierta.
3. **Levantamiento con dron.** Reemplazar DEM e imagen públicos por el **modelo del
   geógrafo**: ortofoto de alta resolución + modelo de elevación propio. Soberanía total.
4. **Volumen fotográfico fino (follaje, edificaciones).** El drapeado da volumen de
   terreno; el detalle real de árboles y construcciones necesita **malla fotogramétrica
   (3D Tiles / nube de puntos)**. Camino: `deck.gl` (`Tile3DLayer`) sobre MapLibre, o
   CesiumJS, a partir del vuelo del dron.
5. **Extensión MediaWiki.** Empaquetar como extensión que incruste el mapa con una
   etiqueta (`<mapa3d>`) y lea las capas desde `#ask` de SMW o desde páginas de datos.

---

## Ecosistema MediaWiki: extensiones concomitantes

Para meter esto en el ecosistema MediaWiki y, en particular, **trabajar con GeoJSON dentro
de la wiki**, estas son las extensiones pertinentes:

### Mapas y GeoJSON

- **[Maps](https://www.mediawiki.org/wiki/Extension:Maps)** (Professional Wiki). Función
  `#display_map` (Leaflet). **Renderiza GeoJSON, KML y GPX**, marcadores y popups. La vía
  más directa para mostrar GeoJSON en una página.
- **Semantic Maps** — hoy **integrada en Maps**. Da `format=maps` para `#ask`: convierte
  consultas de **Semantic MediaWiki** en mapas. *Pieza clave para Amereida*: una propiedad
  de coordenadas en las fichas → puntos en el mapa, sin exportar nada a mano.
- **[Kartographer](https://www.mediawiki.org/wiki/Extension:Kartographer)** (Wikimedia).
  Etiquetas `<mapframe>`/`<maplink>`. **Acepta GeoJSON en línea** y estilo MapLibre/Mapbox.
- **[JsonConfig](https://www.mediawiki.org/wiki/Extension:JsonConfig)** + espacio de
  nombres `Data:`. Guarda **páginas `.map` que son GeoJSON** y que Kartographer consume.
  Es *la* forma canónica de versionar GeoJSON dentro de MediaWiki.
- **[GeoData](https://www.mediawiki.org/wiki/Extension:GeoData)** (Wikimedia). Guarda
  coordenadas como metadato de página (`{{#coordinates:}}`) y expone búsqueda por API.

### Volumen y 3D

- **[3D](https://www.mediawiki.org/wiki/Extension:3D)** (Wikimedia). Visor de modelos
  **STL** con three.js. Sirve para incrustar modelos 3D de obras concretas.

### Datos semánticos (ya presentes en Amereida)

- **[Semantic MediaWiki](https://www.semantic-mediawiki.org)** + **Maps**: con una
  propiedad *Geographic coordinate*, un `#ask` exporta directo a `format=geojson` o se
  pinta con `format=maps`. Ese GeoJSON es justo lo que consume este visor.

### Dónde encaja este repositorio

La ruta natural para el wiki es una extensión propia que (1) registre una etiqueta
`<mapa3d>` que incruste este visor, (2) obtenga las capas desde `#ask … format=geojson` o
desde páginas `Data:*.map`, y (3) sirva localmente DEM, teselas y tipografías para
soberanía completa. Mientras tanto, Maps + Semantic Maps ya muestran lo georreferenciado
de Amereida en 2D; este proyecto añade el **volumen 3D** y el camino a la fotogrametría.

---

## Licencia

Por definir (se sugiere MIT para el código y CC-BY para los datos propios). Las fuentes
externas conservan sus licencias (ver tablas arriba).
