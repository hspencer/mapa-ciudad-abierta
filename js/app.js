/* ------------------------------------------------------------------ *
 *  Mapa 3D · Ciudad Abierta (Ritoque)
 *  Autocontenido y soberano: MapLibre GL JS + datos abiertos, sin API key.
 *  - Terreno 3D (volumen) desde DEM abierto (AWS Terrarium / Copernicus).
 *  - Textura fotográfica drapeada sobre el relieve (imagen satelital).
 *  - Capas de datos georreferenciados (GeoJSON) que se prenden y apagan.
 * ------------------------------------------------------------------ */

// Centro aproximado de la Ciudad Abierta, Ritoque. Ajustar con datos reales.
const VISTA_INICIAL = { center: [-71.517, -32.918], zoom: 14, pitch: 62, bearing: -18 };

// --- Fuentes de datos abiertas (sin clave) -------------------------------
// DEM abierto codificado en "terrarium" (Mapzen/AWS Open Data, dominio público).
//
// El DEM global trae batimetría: frente a Concón hay un cañón submarino real que,
// exagerado, se ve como un "abismo" en el mar. MapLibre no recorta el fondo marino,
// así que interceptamos cada tesela del DEM y aplanamos a nivel del mar (0 m) todo
// lo que esté bajo 0. Es un recorte en el cliente, sin depender de ningún servidor
// extra: elimina los vértices malos del relieve sobre el agua.
maplibregl.addProtocol('clampsea', async (params, abortController) => {
  const resp = await fetch(params.url.replace('clampsea://', 'https://'),
    { signal: abortController && abortController.signal });
  const bmp = await createImageBitmap(await resp.blob());
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  const d = img.data;
  // terrarium: elevación = R*256 + G + B/256 - 32768  →  negativa cuando R < 128.
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] < 128) { d[i] = 128; d[i + 1] = 0; d[i + 2] = 0; } // = 0 m
  }
  ctx.putImageData(img, 0, 0);
  const blob = await cv.convertToBlob({ type: 'image/png' });
  return { data: await blob.arrayBuffer() };
});

const DEM_TILES = ['clampsea://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];

const BASES = {
  satelite: {
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imágenes: Esri, Maxar, Earthstar Geographics',
    maxzoom: 19
  },
  mapa: {
    tiles: [
      'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
      'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
      'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'
    ],
    attribution: '© colaboradores de OpenStreetMap',
    maxzoom: 19
  }
};

// --- Registro de capas de datos ------------------------------------------
// Cada capa es un GeoJSON. Para añadir una capa nueva (p. ej. desde una
// consulta #ask de la wiki Amereida exportada a GeoJSON) basta agregar aquí
// una entrada: {id, nombre, url, color, visible}.
const CAPAS = [
  { id: 'sitios', nombre: 'Sitios y obras (demo)', url: 'data/sitios-demo.geojson', color: '#e8b04b', visible: true }
];

// -------------------------------------------------------------------------
const map = new maplibregl.Map({
  container: 'mapa',
  hash: true,                 // la posición/ángulo queda en la URL (compartible)
  maxPitch: 80,
  attributionControl: false,
  style: {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      'base-satelite': { type: 'raster', tiles: BASES.satelite.tiles, tileSize: 256, maxzoom: BASES.satelite.maxzoom, attribution: BASES.satelite.attribution },
      'base-mapa':     { type: 'raster', tiles: BASES.mapa.tiles,     tileSize: 256, maxzoom: BASES.mapa.maxzoom,     attribution: BASES.mapa.attribution },
      'dem': { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 15 }
    },
    layers: [
      { id: 'base-satelite', type: 'raster', source: 'base-satelite' },
      { id: 'base-mapa', type: 'raster', source: 'base-mapa', layout: { visibility: 'none' } },
      { id: 'relieve', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#000000' } }
    ],
    terrain: { source: 'dem', exaggeration: 1.5 },
    sky: {
      'sky-color': '#8fb8e0', 'sky-horizon-blend': 0.6,
      'horizon-color': '#eef3f8', 'horizon-fog-blend': 0.6,
      'fog-color': '#dfe6ee', 'fog-ground-blend': 0.4
    },
    light: { anchor: 'viewport', intensity: 0.4 }
  },
  ...VISTA_INICIAL
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
if (maplibregl.GlobeControl) map.addControl(new maplibregl.GlobeControl(), 'top-right'); // solo MapLibre v5+

map.on('style.load', () => {
  CAPAS.forEach(agregarCapa);
  construirPanelCapas();
});

// --- Capas de datos -------------------------------------------------------
function agregarCapa(capa) {
  map.addSource(capa.id, { type: 'geojson', data: capa.url });

  map.addLayer({
    id: capa.id + '-pt', type: 'circle', source: capa.id,
    filter: ['!=', ['geometry-type'], 'Polygon'],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 9],
      'circle-color': capa.color,
      'circle-stroke-color': '#15171b', 'circle-stroke-width': 1.6,
      'circle-opacity': 0.95
    }
  });

  map.addLayer({
    id: capa.id + '-area', type: 'fill', source: capa.id,
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'fill-color': capa.color, 'fill-opacity': 0.18, 'fill-outline-color': capa.color }
  });

  map.addLayer({
    id: capa.id + '-lbl', type: 'symbol', source: capa.id,
    layout: {
      'text-field': ['coalesce', ['get', 'nombre'], ['get', 'name']],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top',
      'text-optional': true
    },
    paint: { 'text-color': '#ffffff', 'text-halo-color': '#000000', 'text-halo-width': 1.4 }
  });

  // Popup con las propiedades de cada elemento.
  map.on('click', capa.id + '-pt', (e) => mostrarPopup(e));
  map.on('mouseenter', capa.id + '-pt', () => map.getCanvas().style.cursor = 'pointer');
  map.on('mouseleave', capa.id + '-pt', () => map.getCanvas().style.cursor = '');
}

function mostrarPopup(e) {
  const p = e.features[0].properties || {};
  const nombre = p.nombre || p.name || 'Sin nombre';
  const desc = p.descripcion || p.description || '';
  const nota = p.aprox ? '<p style="color:#e8b04b;font-size:11px">⚠ ubicación aproximada — reemplazar con dato de la wiki/dron</p>' : '';
  new maplibregl.Popup({ offset: 12 })
    .setLngLat(e.lngLat)
    .setHTML(`<h3>${nombre}</h3>${desc ? `<p>${desc}</p>` : ''}${nota}`)
    .addTo(map);
}

// --- Panel: capas, base, volumen -----------------------------------------
function construirPanelCapas() {
  const cont = document.getElementById('capas');
  cont.innerHTML = '';
  CAPAS.forEach((capa) => {
    const l = document.createElement('label');
    l.className = 'capa';
    l.innerHTML = `
      <input type="checkbox" ${capa.visible ? 'checked' : ''} />
      <span class="punto" style="background:${capa.color}"></span>
      <span>${capa.nombre}</span>`;
    l.querySelector('input').addEventListener('change', (ev) => {
      const v = ev.target.checked ? 'visible' : 'none';
      [capa.id + '-pt', capa.id + '-area', capa.id + '-lbl'].forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
      });
    });
    cont.appendChild(l);
  });
}

document.querySelectorAll('#base button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#base button').forEach((b) => b.classList.remove('activo'));
    btn.classList.add('activo');
    const sel = btn.dataset.base;
    map.setLayoutProperty('base-satelite', 'visibility', sel === 'satelite' ? 'visible' : 'none');
    map.setLayoutProperty('base-mapa', 'visibility', sel === 'mapa' ? 'visible' : 'none');
  });
});

const exag = document.getElementById('exag');
exag.addEventListener('input', () => {
  const v = parseFloat(exag.value);
  document.getElementById('exag-val').textContent = v.toFixed(1);
  map.setTerrain(v > 0 ? { source: 'dem', exaggeration: v } : null);
});

document.getElementById('reset').addEventListener('click', () => {
  map.easeTo({ ...VISTA_INICIAL, duration: 1200 });
});
