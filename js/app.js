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
// exagerado, se ve como un "abismo" en el mar. Interceptamos cada tesela del DEM
// y aplanamos a 0 m todo lo que esté bajo el nivel del mar. Es un recorte en el
// cliente, sin servidor extra: elimina los vértices malos del relieve sobre el agua.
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

// Teselas base y nota de soberanía:
//  · Esri World Imagery → alta resolución pero PROPIETARIA (solo prototipo).
//  · Sentinel-2 cloudless (EOX) → abierta (Copernicus), CC BY-NC-SA, ~10 m: soberana.
//  · OSM → datos libres (ODbL); el servicio tile.osm es para tráfico bajo.
//  · Grises → las mismas teselas OSM desaturadas en el cliente (soberano).
//  · OpenTopoMap → relieve/terrain (CC-BY-SA), servicio de terceros sin clave.
const OSM = [
  'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
  'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
  'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'
];
const SRC = {
  esri:     { tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], maxzoom: 19, attribution: 'Imágenes: Esri, Maxar, Earthstar Geographics' },
  sentinel: { tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], maxzoom: 16, attribution: 'Sentinel‑2 cloudless 2024 · EOX (Copernicus modificado) · CC BY‑NC‑SA' },
  osm:      { tiles: OSM, maxzoom: 19, attribution: '© colaboradores de OpenStreetMap' },
  topo:     { tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'], maxzoom: 17, attribution: '© OpenTopoMap (CC‑BY‑SA) · © OpenStreetMap' }
};
// Selector de base/estilo: valor → capa + nombre visible.
const BASES = [
  { v: 'satelite', id: 'base-satelite', nombre: 'Satélite (Esri · alta res)' },
  { v: 'sentinel', id: 'base-sentinel', nombre: 'Satélite soberano (Sentinel‑2)' },
  { v: 'mapa',     id: 'base-mapa',     nombre: 'Mapa (OSM)' },
  { v: 'grises',   id: 'base-grises',   nombre: 'Grises' },
  { v: 'terrain',  id: 'base-terrain',  nombre: 'Relieve (terrain)' }
];

// --- Registro de capas de datos ------------------------------------------
// Cada capa es un GeoJSON. Para añadir una capa nueva (p. ej. una consulta #ask
// de la wiki exportada a GeoJSON) basta agregar aquí una entrada.
//   tipo 'linea'  → se dibuja como línea (sin relleno).
//   tipo 'puntos' → círculos con etiqueta y popup de la ficha.
const CAPAS = [
  { id: 'perimetro', nombre: 'Perímetro predial', url: 'data/perimetro.geojson', tipo: 'linea', color: '#ffffff', visible: false },
  { id: 'obras', nombre: 'Obras', url: 'data/obras.geojson', tipo: 'puntos', color: '#b0472e', visible: false }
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
      'src-esri':     { type: 'raster', tiles: SRC.esri.tiles,     tileSize: 256, maxzoom: SRC.esri.maxzoom,     attribution: SRC.esri.attribution },
      'src-sentinel': { type: 'raster', tiles: SRC.sentinel.tiles, tileSize: 256, maxzoom: SRC.sentinel.maxzoom, attribution: SRC.sentinel.attribution },
      'src-osm':      { type: 'raster', tiles: SRC.osm.tiles,      tileSize: 256, maxzoom: SRC.osm.maxzoom,      attribution: SRC.osm.attribution },
      'src-topo':     { type: 'raster', tiles: SRC.topo.tiles,     tileSize: 256, maxzoom: SRC.topo.maxzoom,     attribution: SRC.topo.attribution },
      'dem': { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 15 }
    },
    layers: [
      { id: 'base-satelite', type: 'raster', source: 'src-esri' },
      { id: 'base-sentinel', type: 'raster', source: 'src-sentinel', layout: { visibility: 'none' } },
      { id: 'base-mapa', type: 'raster', source: 'src-osm', layout: { visibility: 'none' } },
      { id: 'base-grises', type: 'raster', source: 'src-osm', layout: { visibility: 'none' },
        paint: { 'raster-saturation': -1, 'raster-contrast': -0.12, 'raster-brightness-min': 0.18, 'raster-brightness-max': 0.96 } },
      { id: 'base-terrain', type: 'raster', source: 'src-topo', layout: { visibility: 'none' } },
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
  const vis = capa.visible ? 'visible' : 'none';

  if (capa.tipo === 'linea') {
    map.addLayer({
      id: capa.id + '-line', type: 'line', source: capa.id,
      layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': capa.color, 'line-width': 2.5 }
    });
    return;
  }

  // puntos (obras)
  map.addLayer({
    id: capa.id + '-pt', type: 'circle', source: capa.id,
    layout: { visibility: vis },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 8],
      'circle-color': capa.color,
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.6,
      'circle-opacity': 0.95
    }
  });
  map.addLayer({
    id: capa.id + '-lbl', type: 'symbol', source: capa.id,
    layout: {
      visibility: vis,
      'text-field': ['coalesce', ['get', 'nombre'], ['get', 'name']],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12, 'text-offset': [0, 1.1], 'text-anchor': 'top',
      'text-optional': true
    },
    paint: { 'text-color': '#2b2926', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 }
  });
  map.on('click', capa.id + '-pt', mostrarPopup);
  map.on('mouseenter', capa.id + '-pt', () => map.getCanvas().style.cursor = 'pointer');
  map.on('mouseleave', capa.id + '-pt', () => map.getCanvas().style.cursor = '');
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function mostrarPopup(e) {
  const p = e.features[0].properties || {};
  const meta = [p.autor, p.periodo].filter(Boolean).map(esc).join(' · ');
  let html = `<h3>${esc(p.nombre || 'Sin nombre')}</h3>`;
  if (p.imagen) html += `<img class="popimg" src="${esc(p.imagen)}" alt="" loading="lazy" />`;
  if (meta) html += `<p class="meta">${meta}</p>`;
  if (p.descripcion) html += `<p>${esc(p.descripcion)}</p>`;
  if (p.materialidad) html += `<p class="meta">${esc(p.materialidad)}</p>`;
  const links = [];
  if (p.flickr) links.push(`<a href="${esc(p.flickr)}" target="_blank" rel="noopener">📷 Flickr ↗</a>`);
  if (links.length) html += `<p class="links">${links.join('')}</p>`;

  const popup = new maplibregl.Popup({ offset: 12, maxWidth: '400px', className: 'ventana' })
    .setLngLat(e.lngLat).setHTML(`<div class="pop-body">${html}</div>`).addTo(map);
  const el = popup.getElement();
  const cont = el.querySelector('.maplibregl-popup-content');
  const body = el.querySelector('.pop-body');
  // Flecha a la ficha en la wiki Casiopea: fija arriba, a la izquierda del botón cerrar.
  if (p.url) {
    const a = document.createElement('a');
    a.className = 'pop-ficha'; a.href = p.url; a.target = '_blank'; a.rel = 'noopener';
    a.title = 'Ficha en la wiki Casiopea'; a.textContent = '↗';
    cont.appendChild(a);
  }
  hacerArrastrable(el);
  // Galería Flickr embebida (solo álbumes): feed público JSONP, sin API key.
  if (p.flickr_set) cargarFlickr(p.flickr_set, body);
}

// Trae las miniaturas de un álbum de Flickr al popup usando el feed público
// (JSONP: esquiva CORS y no necesita clave de API). NSID de la cuenta
// archivo-escuela (Escuela de Arquitectura y Diseño PUCV).
const FLICKR_NSID = '44793557@N00';
function cargarFlickr(setId, cont) {
  if (!cont) return;
  const cb = 'flk_' + Math.random().toString(36).slice(2);
  const s = document.createElement('script');
  window[cb] = (data) => {
    try { delete window[cb]; } catch (e) {}
    s.remove();
    const items = ((data && data.items) || []).slice(0, 16);
    if (!items.length) return;
    const g = document.createElement('div');
    g.className = 'popgal';
    items.forEach((it) => {
      if (!it.media || !it.media.m) return;
      const a = document.createElement('a');
      a.href = it.link; a.target = '_blank'; a.rel = 'noopener';
      const im = document.createElement('img');
      im.src = it.media.m; im.loading = 'lazy'; im.alt = it.title || '';
      a.appendChild(im); g.appendChild(a);
    });
    cont.appendChild(g);
  };
  s.src = `https://www.flickr.com/services/feeds/photoset.gne?set=${encodeURIComponent(setId)}&nsid=${FLICKR_NSID}&format=json&jsoncallback=${cb}`;
  s.onerror = () => { try { delete window[cb]; } catch (e) {} };
  document.body.appendChild(s);
}

// Arrastrar una "ventana" (popup) tomándola por su cuerpo; los enlaces y el
// botón de cerrar siguen funcionando. El desplazamiento se acumula como margen,
// así la ventana se queda donde la dejaste aunque muevas el mapa.
function hacerArrastrable(el) {
  const cuerpo = el.querySelector('.maplibregl-popup-content');
  if (!cuerpo) return;
  cuerpo.style.cursor = 'move';
  let dx = 0, dy = 0, px, py, on = false;
  cuerpo.addEventListener('mousedown', (ev) => {
    if (ev.target.closest('a') || ev.target.classList.contains('maplibregl-popup-close-button')) return;
    on = true; px = ev.clientX; py = ev.clientY; ev.preventDefault();
    document.addEventListener('mousemove', mover);
    document.addEventListener('mouseup', soltar);
  });
  function mover(ev) {
    if (!on) return;
    dx += ev.clientX - px; dy += ev.clientY - py; px = ev.clientX; py = ev.clientY;
    el.style.marginLeft = dx + 'px'; el.style.marginTop = dy + 'px';
  }
  function soltar() { on = false; document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar); }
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
      [capa.id + '-pt', capa.id + '-lbl', capa.id + '-line'].forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
      });
    });
    cont.appendChild(l);
  });
}

// Selector de base/estilo.
const selBase = document.getElementById('base');
BASES.forEach((b) => { const o = document.createElement('option'); o.value = b.v; o.textContent = b.nombre; selBase.appendChild(o); });
selBase.addEventListener('change', () => {
  const sel = selBase.value;
  BASES.forEach((b) => { if (map.getLayer(b.id)) map.setLayoutProperty(b.id, 'visibility', b.v === sel ? 'visible' : 'none'); });
  // OpenTopoMap ya trae su propio sombreado; evitamos duplicar el hillshade.
  if (map.getLayer('relieve')) map.setLayoutProperty('relieve', 'visibility', sel === 'terrain' ? 'none' : 'visible');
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

// El panel también es una ventana arrastrable (por su cabecera).
(function panelArrastrable() {
  const panel = document.getElementById('panel');
  const asa = panel.querySelector('h1');
  asa.style.cursor = 'move';
  let sx, sy, sl, st, on = false;
  asa.addEventListener('mousedown', (e) => {
    if (e.target.id === 'panel-toggle') return;
    on = true; sx = e.clientX; sy = e.clientY;
    const r = panel.getBoundingClientRect(); sl = r.left; st = r.top;
    panel.style.right = 'auto'; panel.style.bottom = 'auto';
    e.preventDefault();
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  });
  function mv(e) { if (!on) return; panel.style.left = (sl + e.clientX - sx) + 'px'; panel.style.top = (st + e.clientY - sy) + 'px'; }
  function up() { on = false; document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }
})();
