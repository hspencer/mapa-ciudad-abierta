# Mapa 3D · Ciudad Abierta

Mapa 3D **autocontenido y soberano** de la Ciudad Abierta (Ritoque, Chile), pensado
para navegar el terreno con volumen —tipo Google Earth, pero solo de ese trozo del
planeta— y **superponer capas de datos georreferenciados** que se prenden y apagan.

Es una página estática (sin build, sin servidor, sin claves de API). El objetivo a
mediano plazo es **convertirlo en una extensión de MediaWiki** para alimentarlo con
los datos de la wiki de Amereida.

---

## Qué hace hoy

- **Volumen real del terreno** a partir de un DEM abierto (relieve 3D navegable: órbita, inclinación, zoom).
- **Textura fotográfica drapeada** sobre el relieve (imagen satelital proyectada sobre el modelo de elevación).
- **Capas de datos GeoJSON** con encendido/apagado, etiquetas y fichas emergentes.
- **Base conmutable** satélite ↔ mapa (OpenStreetMap).
- **Exageración de volumen** ajustable y **vista inicial** restaurable.
- La posición y el ángulo quedan en la URL (`#`), así que cada encuadre es compartible.
- **Mar aplanado:** el DEM global trae batimetría (el cañón submarino de Concón se veía como un "abismo"); se recorta a 0 m en el cliente, sin servidor extra.

Todo con [MapLibre GL JS](https://maplibre.org) (licencia BSD) y datos de acceso público.

## Stack soberano (sin Google, sin claves)

| Pieza | Fuente | Licencia |
|---|---|---|
| Motor 3D | MapLibre GL JS | BSD-3 (libre) |
| Relieve (DEM) | AWS Terrain Tiles / Mapzen (`terrarium`) — base Copernicus GLO-30, SRTM | Dominio público / abiertas |
| Imagen satelital | Esri World Imagery (XYZ) | Uso con atribución |
| Base cartográfica | OpenStreetMap | ODbL |
| Tipografías | tiles.openfreemap.org (OpenFreeMap) | Libre, sin clave |

> **Nota de soberanía:** nada de esto depende de una clave privada ni de un servicio de
> pago. Las teselas satelitales de Esri se pueden sustituir por **Sentinel-2 cloudless
> (EOX, CC-BY)** o por el ortofotomosaico del dron cuando esté. El DEM y las fuentes de
> MapLibre se pueden **autohospedar** para cortar toda dependencia externa.

---

## Cómo correrlo

Por las capas GeoJSON hay que servirlo por HTTP (no `file://`):

```bash
cd mapa-ciudad-abierta
python3 -m http.server 8787
```

Y abrir http://localhost:8787. Para publicarlo basta **GitHub Pages** (rama `main`,
carpeta raíz): al ser estático, funciona tal cual.

---

## Añadir una capa de datos

Cada capa es un archivo GeoJSON. Para sumar una (p. ej. exportada de una consulta de la
wiki) se agrega una entrada en el registro `CAPAS` de [`js/app.js`](js/app.js):

```js
const CAPAS = [
  { id: 'sitios', nombre: 'Sitios y obras (demo)', url: 'data/sitios-demo.geojson', color: '#e8b04b', visible: true },
  // { id: 'travesias', nombre: 'Travesías', url: 'data/travesias.geojson', color: '#4bb3e8', visible: false },
];
```

El GeoJSON usa coordenadas `EPSG:4326` (lon, lat). Propiedades reconocidas en las
fichas: `nombre`/`name`, `descripcion`/`description`, y `aprox: true` para marcar
ubicaciones provisorias.

> La capa `data/sitios-demo.geojson` trae ubicaciones **aproximadas, puestas a mano
> solo para probar el render**. Hay que reemplazarlas por datos reales.

---

## Hoja de ruta

1. **Concepto (esto).** Navegación 3D + capas sobre datos públicos. Abstracto a propósito.
2. **Datos de Amereida.** Conectar las fichas georreferenciadas de la wiki (ver abajo) como capas: travesías, obras, hitos, fotografías localizadas.
3. **Levantamiento con dron.** Reemplazar el DEM e imagen públicos por el **modelo del geógrafo**: ortofoto de alta resolución + modelo de elevación propio (drapeado directo). Soberanía total de los datos.
4. **Volumen fotográfico fino (follaje, edificaciones).** La proyección de texturas sobre relieve da volumen de terreno; el detalle real de árboles y construcciones necesita **malla fotogramétrica (3D Tiles / nube de puntos)**, que excede el drapeado ráster. Camino previsto: `deck.gl` (`Tile3DLayer`) sobre MapLibre, o CesiumJS para 3D Tiles — a partir del vuelo del dron.
5. **Extensión MediaWiki.** Empaquetar como extensión que incruste el mapa con una etiqueta/parser (`<mapa3d>`) y lea las capas desde `#ask` de SMW o desde páginas de datos del wiki.

---

## Ecosistema MediaWiki: extensiones concomitantes

Para meter esto en el ecosistema MediaWiki y, en particular, **trabajar con GeoJSON
dentro de la wiki**, estas son las extensiones pertinentes:

### Mapas y GeoJSON

- **[Maps](https://www.mediawiki.org/wiki/Extension:Maps)** (Professional Wiki / Jeroen De Dauw). Función `#display_map`, basada en Leaflet. **Renderiza GeoJSON, KML y GPX**, marcadores, popups y capas. Es la opción más directa para mostrar GeoJSON en una página.
- **Semantic Maps** — hoy **integrada dentro de Maps**. Da el formato `format=maps` para `#ask`: convierte consultas de **Semantic MediaWiki** en mapas. *Es la pieza clave para Amereida*, porque la wiki ya es SMW: una propiedad de coordenadas en las fichas → puntos en el mapa, sin exportar nada a mano.
- **[Kartographer](https://www.mediawiki.org/wiki/Extension:Kartographer)** (Wikimedia; el de Wikipedia/Wikivoyage). Etiquetas `<mapframe>` y `<maplink>`. **Acepta GeoJSON en línea** y, combinado con lo de abajo, GeoJSON almacenado en el wiki. Usa estilo vectorial MapLibre/Mapbox.
- **[JsonConfig](https://www.mediawiki.org/wiki/Extension:JsonConfig)** + espacio de nombres `Data:`. Permite guardar **páginas `.map` que son GeoJSON** (como `Data:*.map` en Wikimedia Commons) y que Kartographer las consuma. Es *la* forma canónica de versionar GeoJSON dentro de MediaWiki.
- **[GeoData](https://www.mediawiki.org/wiki/Extension:GeoData)** (Wikimedia). Guarda coordenadas como metadato de página (`{{#coordinates:}}`) y expone búsqueda geográfica por API. Es la base sobre la que Kartographer resuelve ubicaciones.

### Volumen y 3D

- **[3D](https://www.mediawiki.org/wiki/Extension:3D)** (Wikimedia). Visor de modelos **STL** con three.js. No hace terreno, pero sirve para incrustar modelos 3D de obras concretas (p. ej. una hospedería levantada con el dron).

### Datos semánticos (ya presentes en Amereida)

- **[Semantic MediaWiki](https://www.semantic-mediawiki.org)** + **[Maps](https://www.mediawiki.org/wiki/Extension:Maps)**: con una propiedad de tipo *Geographic coordinate*, un `#ask` puede exportar directamente a `format=geojson` o pintarse con `format=maps`. Ese GeoJSON es justo lo que consume este visor.

### Dónde encaja este repositorio

Este mapa es, por ahora, un **visor independiente**. La ruta natural para el wiki es una
extensión propia que:

1. registre una etiqueta `<mapa3d>` que incruste este visor MapLibre;
2. obtenga las capas desde una consulta SMW (`#ask … format=geojson`) o desde páginas
   `Data:*.map` servidas por JsonConfig;
3. sirva localmente DEM, teselas y tipografías para soberanía completa.

Mientras tanto, Maps + Semantic Maps ya permiten mostrar lo georreferenciado de Amereida
en 2D; este proyecto añade el **volumen 3D** y el camino a la fotogrametría del dron.

---

## Licencia

Por definir (se sugiere una licencia libre: MIT para el código, CC-BY para los datos
propios). Las fuentes externas conservan sus licencias (ver tabla arriba).
