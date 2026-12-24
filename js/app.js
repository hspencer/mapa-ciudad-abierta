/* ------------------------------------------------------------------ *
 *  Mapa 3D · Ciudad Abierta (Ritoque)
 *  Autocontenido y soberano: MapLibre GL JS + datos abiertos, sin API key.
 *  - Terreno 3D (volumen) desde DEM abierto (AWS Terrarium / Copernicus).
 *  - Textura fotográfica drapeada sobre el relieve (imagen satelital).
 *  - Capas de datos georreferenciados (GeoJSON) que se prenden y apagan.
 * ------------------------------------------------------------------ */

// Vista inicial sobre la Ciudad Abierta (Ritoque).
const VISTA_INICIAL = { center: [-71.506678, -32.89018], zoom: 17.06, pitch: 71, bearing: 58 };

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
  { id: 'perimetro', nombre: 'Perímetro predial (aprox)', url: 'data/perimetro.geojson', color: '#4bb3e8', visible: false },
  { id: 'sitios', nombre: 'Sitios (demo, reubicar)', url: 'data/sitios-demo.geojson', color: '#e8b04b', visible: false }
];

// --- Overlays de imagen georreferenciables -------------------------------
// Planos/ortofotos sin coordenadas: se calzan a mano sobre el satélite por la
// costa, el estero y los caminos. center/width/height/rotation son el ajuste;
// width·height en metros deben respetar el aspecto de la imagen.
const OVERLAYS = [
  { id: 'ortofoto', nombre: 'Ortofoto dron · Vega-Bólsico', url: 'data/ortofoto-vega-bolsico.png',
    center: [-71.503459, -32.886414], width: 966, height: 682, rotation: 0, opacity: 0.9, visible: false },
  { id: 'plano', nombre: 'Plano general · predio', url: 'data/plano-general.png',
    center: [-71.50034, -32.881656], width: 3292.5, height: 2533.5, rotation: -96.4, opacity: 0.7, visible: false }
];
let overlayActivo = OVERLAYS[0].id;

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

map.on('style.load', async () => {
  CAPAS.forEach(agregarCapa);
  construirPanelCapas();
  map.keyboard.disable(); // liberar las flechas para mover el overlay activo
  for (const ov of OVERLAYS) { try { await cargarOverlay(ov); } catch (e) { console.warn('overlay', ov.id, e); } }
  construirPanelOverlays();

  map.addSource('traza', { type: 'geojson', data: trazaFC() });
  map.addLayer({ id: 'traza-fill', type: 'fill', source: 'traza', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#ff5a5f', 'fill-opacity': 0.15 } });
  map.addLayer({ id: 'traza-line', type: 'line', source: 'traza', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#ff5a5f', 'line-width': 2 } });
  map.addLayer({ id: 'traza-pt', type: 'circle', source: 'traza', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#fff', 'circle-stroke-color': '#ff5a5f', 'circle-stroke-width': 2 } });
  wireTraza();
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

document.getElementById('panel-toggle').addEventListener('click', () => {
  const p = document.getElementById('panel');
  const colapsado = p.classList.toggle('colapsado');
  document.getElementById('panel-toggle').textContent = colapsado ? '+' : '–';
});

// --- Trazado del perímetro (clic = vértice) ------------------------------
let trazaOn = false;
let trazaPts = [];
function trazaFC() {
  const f = [];
  if (trazaPts.length >= 2) {
    f.push({ type: 'Feature', properties: {},
      geometry: trazaPts.length >= 3
        ? { type: 'Polygon', coordinates: [[...trazaPts, trazaPts[0]]] }
        : { type: 'LineString', coordinates: trazaPts } });
  }
  trazaPts.forEach((p) => f.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  return { type: 'FeatureCollection', features: f };
}
function trazaRender() { const s = map.getSource('traza'); if (s) s.setData(trazaFC()); }

function wireTraza() {
  document.getElementById('traza-on').addEventListener('change', (e) => {
    trazaOn = e.target.checked;
    map.getCanvas().style.cursor = trazaOn ? 'crosshair' : '';
    if (trazaOn) { const a = document.getElementById('ajuste'); if (a.checked) { a.checked = false; a.dispatchEvent(new Event('change')); } }
  });
  document.getElementById('traza-undo').addEventListener('click', () => { trazaPts.pop(); trazaRender(); });
  document.getElementById('traza-clear').addEventListener('click', () => { trazaPts = []; trazaRender(); });
  document.getElementById('traza-load').addEventListener('click', async () => {
    try {
      const gj = await fetch('data/perimetro.geojson').then((r) => r.json());
      const poly = gj.features.find((x) => x.geometry.type === 'Polygon');
      trazaPts = poly.geometry.coordinates[0].slice(0, -1).map((p) => [+p[0], +p[1]]);
      trazaRender();
    } catch (err) { console.warn('no se pudo cargar el perímetro actual', err); }
  });
  document.getElementById('traza-copy').addEventListener('click', () => {
    if (trazaPts.length < 3) { console.warn('traza: faltan vértices (mínimo 3)'); return; }
    const gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { nombre: 'Perímetro predial' }, geometry: { type: 'Polygon', coordinates: [[...trazaPts, trazaPts[0]]] } }] };
    const txt = JSON.stringify(gj);
    console.log('PERÍMETRO:\n' + txt);
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => console.log('(copiado al portapapeles)'), () => {});
  });
}

map.on('click', (e) => {
  if (!trazaOn) return;
  trazaPts.push([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]);
  trazaRender();
});

// --- Overlays de imagen (georreferenciado manual) ------------------------
const M_LAT = 110540; // metros por grado de latitud (aprox.)
function mLon(lat) { return 111320 * Math.cos(lat * Math.PI / 180); }

// Cuatro esquinas [TL, TR, BR, BL] en lon/lat a partir de center/size/rotación.
function cornersDe(o) {
  const hw = o.width / 2, hh = o.height / 2;
  const r = o.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const ml = mLon(o.center[1]);
  return [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(([x, y]) => {
    const xr = x * c - y * s, yr = x * s + y * c;
    return [o.center[0] + xr / ml, o.center[1] + yr / M_LAT];
  });
}

// Carga la imagen, hace transparente el blanco (sin herramientas externas) y
// la agrega como fuente 'image' con sus esquinas.
function cargarOverlay(o) {
  // Imagen original (con su fondo blanco); se mezcla con la opacidad.
  map.addSource(o.id, { type: 'image', url: o.url, coordinates: cornersDe(o) });
  map.addLayer({ id: o.id, type: 'raster', source: o.id,
    layout: { visibility: o.visible ? 'visible' : 'none' },
    paint: { 'raster-opacity': o.opacity, 'raster-fade-duration': 0 } });
}

function refrescarOverlay(o) {
  const src = map.getSource(o.id);
  if (src) src.setCoordinates(cornersDe(o));
}

function marcarActivo() {
  document.querySelectorAll('#overlays .overlay-row').forEach((r) => {
    r.classList.toggle('activo', r.dataset.id === overlayActivo);
  });
}

function construirPanelOverlays() {
  const cont = document.getElementById('overlays');
  cont.innerHTML = '';
  OVERLAYS.forEach((o) => {
    const row = document.createElement('div');
    row.className = 'overlay-row';
    row.dataset.id = o.id;
    row.innerHTML = `
      <div class="fila">
        <input type="checkbox" class="ov-show" ${o.visible ? 'checked' : ''} />
        <span class="ov-nom">${o.nombre}</span>
      </div>
      <input type="range" class="ov-op" min="0" max="1" step="0.05" value="${o.opacity}" />`;
    row.querySelector('.ov-nom').addEventListener('click', () => { overlayActivo = o.id; marcarActivo(); });
    row.querySelector('.ov-show').addEventListener('change', (e) => {
      map.setLayoutProperty(o.id, 'visibility', e.target.checked ? 'visible' : 'none');
      if (e.target.checked) { overlayActivo = o.id; marcarActivo(); }
    });
    row.querySelector('.ov-op').addEventListener('input', (e) => {
      map.setPaintProperty(o.id, 'raster-opacity', parseFloat(e.target.value));
    });
    cont.appendChild(row);
  });
  marcarActivo();
}

// Modo ajuste: arrastrar con el mouse mueve el overlay activo.
let ajusteOn = false, arrastrando = false, ultLL = null;
function overlayActivoVisible() {
  const o = OVERLAYS.find((x) => x.id === overlayActivo);
  if (!o || !map.getLayer(o.id) || map.getLayoutProperty(o.id, 'visibility') === 'none') return null;
  return o;
}
document.getElementById('ajuste').addEventListener('change', (e) => {
  ajusteOn = e.target.checked;
  if (ajusteOn) { map.dragPan.disable(); map.getCanvas().style.cursor = 'grab'; }
  else { map.dragPan.enable(); map.getCanvas().style.cursor = ''; }
});
map.on('mousedown', (e) => {
  if (!ajusteOn || !overlayActivoVisible()) return;
  arrastrando = true; ultLL = e.lngLat; map.getCanvas().style.cursor = 'grabbing';
});
map.on('mousemove', (e) => {
  if (!arrastrando) return;
  const o = overlayActivoVisible(); if (!o) return;
  o.center[0] += e.lngLat.lng - ultLL.lng;
  o.center[1] += e.lngLat.lat - ultLL.lat;
  ultLL = e.lngLat;
  refrescarOverlay(o);
});
map.on('mouseup', () => { if (arrastrando) { arrastrando = false; map.getCanvas().style.cursor = ajusteOn ? 'grab' : ''; } });

// Teclado: ajusta el overlay activo (las flechas del mapa están desactivadas).
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const o = OVERLAYS.find((x) => x.id === overlayActivo);
  if (!o || !map.getLayer(o.id)) return;
  const stepM = e.shiftKey ? 20 : 3;         // metros por paso
  const sc = e.shiftKey ? 1.03 : 1.008;      // factor de escala
  const rot = e.shiftKey ? 2 : 0.3;          // grados por paso
  let h = true;
  switch (e.key) {
    case 'ArrowUp': o.center[1] += stepM / M_LAT; break;
    case 'ArrowDown': o.center[1] -= stepM / M_LAT; break;
    case 'ArrowLeft': o.center[0] -= stepM / mLon(o.center[1]); break;
    case 'ArrowRight': o.center[0] += stepM / mLon(o.center[1]); break;
    case '+': case '=': o.width *= sc; o.height *= sc; break;
    case '-': case '_': o.width /= sc; o.height /= sc; break;
    case 'q': case 'Q': o.rotation -= rot; break;
    case 'e': case 'E': o.rotation += rot; break;
    case 'c': case 'C':
      console.log(`${o.id}:`, JSON.stringify({ center: o.center.map(n => +n.toFixed(6)), width: +o.width.toFixed(1), height: +o.height.toFixed(1), rotation: +o.rotation.toFixed(2) }));
      break;
    default: h = false;
  }
  if (h) { e.preventDefault(); refrescarOverlay(o); }
});
