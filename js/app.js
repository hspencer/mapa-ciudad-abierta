/* ------------------------------------------------------------------ *
 *  Mapa 3D · Ciudad Abierta (Ritoque)
 *  Autocontenido y soberano: MapLibre GL JS + datos abiertos, sin API key.
 *  - Terreno 3D (volumen) desde DEM abierto (AWS Terrarium / Copernicus).
 *  - Textura fotográfica drapeada sobre el relieve (imagen satelital).
 *  - Capas de datos georreferenciados (GeoJSON) que se prenden y apagan.
 * ------------------------------------------------------------------ */

// Vista inicial sobre la Ciudad Abierta (Ritoque).
const VISTA_INICIAL = { center: [-71.506598, -32.883065], zoom: 15.29, bearing: 55.6, pitch: 56 };

// Vistas con nombre (botones). Formato del hash de MapLibre: zoom/lat/lng/bearing/pitch.
const VISTAS = [
  { nombre: 'Inicio',      ...VISTA_INICIAL },
  { nombre: 'Hospederías', center: [-71.5069, -32.890136], zoom: 18.12, bearing: 74.4, pitch: 50 },
  { nombre: 'La Vega',     center: [-71.504766, -32.885565], zoom: 17.91, bearing: -169.2, pitch: 58 },
  { nombre: 'Cementerio',  center: [-71.500617, -32.890685], zoom: 18, bearing: 90.7, pitch: 58 },
  { nombre: 'Parte alta',  center: [-71.496277, -32.887921], zoom: 15.95, bearing: -71.7, pitch: 59 },
  { nombre: 'Lado norte',  center: [-71.505933, -32.879056], zoom: 16.18, bearing: -14.4, pitch: 55 }
];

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
//  · Mapa y Gris → base VECTORIAL propia sobre teselas OpenFreeMap (OpenMapTiles),
//    estilada por nosotros; los colores salen de tokens CSS (puente CSS→mapa).
//  · OpenTopoMap → ráster topográfico con sombreado (CC-BY-SA), terceros sin clave.
function esriT(s) { return ['https://server.arcgisonline.com/ArcGIS/rest/services/' + s + '/MapServer/tile/{z}/{y}/{x}']; }

// Bases RÁSTER (imágenes ya dibujadas). 'grupo' arma el selector; mezclo soberanas
// y abiertas con opciones "HD (no soberano)" para comparar.
const RASTER_BASES = [
  { v: 'sentinel',       grupo: 'Satélite abierto', nombre: 'Sentinel‑2 (soberano)',     tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], maxzoom: 16, attribution: 'Sentinel‑2 cloudless 2024 · EOX (Copernicus) · CC BY‑NC‑SA' },
  { v: 'topo',           grupo: 'Abierto',          nombre: 'OpenTopoMap (topográfico)', tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'], maxzoom: 17, attribution: '© OpenTopoMap (CC‑BY‑SA) · © OSM' },
  { v: 'osm',            grupo: 'Abierto',          nombre: 'OpenStreetMap',             tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'], maxzoom: 19, attribution: '© OpenStreetMap' },
  { v: 'osm-hot',        grupo: 'Abierto',          nombre: 'OSM Humanitario',           tiles: ['https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png'], maxzoom: 19, attribution: '© OpenStreetMap · Humanitarian OSM Team' },
  { v: 'satelite',       grupo: 'HD (no soberano)', nombre: 'Esri · Satélite',           tiles: esriT('World_Imagery'),               maxzoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' },
  { v: 'esri-topo',      grupo: 'HD (no soberano)', nombre: 'Esri · Topográfico',        tiles: esriT('World_Topo_Map'),              maxzoom: 19, attribution: 'Esri' },
  { v: 'esri-calles',    grupo: 'HD (no soberano)', nombre: 'Esri · Calles',             tiles: esriT('World_Street_Map'),            maxzoom: 19, attribution: 'Esri' },
  { v: 'esri-relieve',   grupo: 'HD (no soberano)', nombre: 'Esri · Relieve sombreado',  tiles: esriT('World_Shaded_Relief'),         maxzoom: 13, attribution: 'Esri' },
  { v: 'esri-fisico',    grupo: 'HD (no soberano)', nombre: 'Esri · Físico',             tiles: esriT('World_Physical_Map'),          maxzoom: 8,  attribution: 'Esri' },
  { v: 'esri-natgeo',    grupo: 'HD (no soberano)', nombre: 'Esri · NatGeo',             tiles: esriT('NatGeo_World_Map'),            maxzoom: 16, attribution: 'Esri, National Geographic' },
  { v: 'esri-gris',      grupo: 'HD (no soberano)', nombre: 'Esri · Gris claro',         tiles: esriT('Canvas/World_Light_Gray_Base'), maxzoom: 16, attribution: 'Esri' },
  { v: 'esri-oscuro',    grupo: 'HD (no soberano)', nombre: 'Esri · Gris oscuro',        tiles: esriT('Canvas/World_Dark_Gray_Base'),  maxzoom: 16, attribution: 'Esri' },
  { v: 'esri-ocean',     grupo: 'HD (no soberano)', nombre: 'Esri · Océano',             tiles: esriT('Ocean/World_Ocean_Base'),       maxzoom: 13, attribution: 'Esri, GEBCO, NOAA' }
];

// Base VECTORIAL soberana: teselas OpenFreeMap (OpenMapTiles), estilo propio en V_LAYERS,
// con colores desde tokens CSS (puente CSS→mapa). 'mapa' y 'gris' comparten capas.
const OFM_TILEJSON = 'https://tiles.openfreemap.org/planet';
const V_LAYERS = ['v-fondo', 'v-area', 'v-verde', 'v-agua', 'v-waterway', 'v-via-menor', 'v-via', 'v-edificio', 'v-borde', 'v-texto', 'v-via-texto'];
const VECTOR_BASES = [
  { v: 'mapa', grupo: 'Vectorial (soberano)', nombre: 'Mapa (vectorial)', vector: true, paleta: '--map-' },
  { v: 'gris', grupo: 'Vectorial (soberano)', nombre: 'Gris (vectorial)', vector: true, paleta: '--mapg-' },
  { v: 'oscuro', grupo: 'Vectorial (soberano)', nombre: 'Oscuro (vectorial)', vector: true, paleta: '--mapd-' }
];
// Base especial soberana: solo relieve del DEM (sin bitmap); las Cotas encima dan el "wireframe".
const SPECIAL_BASES = [{ v: 'volumen', grupo: 'Vectorial (soberano)', nombre: 'Volumen (relieve)', relieve: true }];
const TODAS_BASES = [...VECTOR_BASES, ...SPECIAL_BASES, ...RASTER_BASES];
const GRUPOS = ['Vectorial (soberano)', 'Satélite abierto', 'Abierto', 'HD (no soberano)'];
const BASE_DEFAULT = 'satelite';

// --- Registro de capas de datos ------------------------------------------
// Cada capa es un GeoJSON. Para añadir una capa nueva (p. ej. una consulta #ask
// de la wiki exportada a GeoJSON) basta agregar aquí una entrada.
//   tipo 'linea'  → se dibuja como línea (sin relleno).
//   tipo 'puntos' → círculos con etiqueta y popup de la ficha.
const CAPAS = [
  { id: 'perimetro', nombre: 'Perímetro predial', url: 'data/perimetro.geojson', tipo: 'linea', color: '#ffffff', visible: false },
  { id: 'obras', nombre: 'Obras', url: 'data/obras.geojson', tipo: 'puntos', color: '#b0472e', visible: false },
  { id: 'cotas', nombre: 'Cotas (curvas de nivel)', url: 'data/cotas.geojson', tipo: 'cotas', color: '#b0472e', visible: false }
];

// --- Construcción del estilo: bases ráster + base vectorial + DEM ---------
const estiloSources = {
  'ofm': { type: 'vector', url: OFM_TILEJSON, attribution: '© OpenFreeMap · © OpenStreetMap' },
  'dem': { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 15 }
};
const estiloLayers = [];
// Fondo sólido para la base "Volumen" (relieve sin bitmap): se drapea sobre el terreno.
estiloLayers.push({ id: 'relieve-bg', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': '#e9e4da' } });
RASTER_BASES.forEach((b) => {
  estiloSources['r-' + b.v] = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
  estiloLayers.push({ id: 'base-' + b.v, type: 'raster', source: 'r-' + b.v, layout: { visibility: b.v === BASE_DEFAULT ? 'visible' : 'none' } });
});
// Estilo vectorial propio (oculto; se enciende al elegir Mapa/Gris).
estiloLayers.push(
  { id: 'v-fondo', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': '#f3efe7' } },
  { id: 'v-area', type: 'fill', source: 'ofm', 'source-layer': 'landuse', layout: { visibility: 'none' }, paint: { 'fill-color': '#ece6da', 'fill-opacity': 0.5 } },
  { id: 'v-verde', type: 'fill', source: 'ofm', 'source-layer': 'landcover', layout: { visibility: 'none' }, paint: { 'fill-color': '#dfe7d2', 'fill-opacity': 0.55 } },
  { id: 'v-agua', type: 'fill', source: 'ofm', 'source-layer': 'water', layout: { visibility: 'none' }, paint: { 'fill-color': '#cfe0e8' } },
  { id: 'v-waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway', layout: { visibility: 'none' }, paint: { 'line-color': '#cfe0e8', 'line-width': 1 } },
  { id: 'v-via-menor', type: 'line', source: 'ofm', 'source-layer': 'transportation', layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' }, filter: ['!', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]]], paint: { 'line-color': '#f1e9db', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.4, 18, 4] } },
  { id: 'v-via', type: 'line', source: 'ofm', 'source-layer': 'transportation', layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' }, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 18, 7] } },
  { id: 'v-edificio', type: 'fill', source: 'ofm', 'source-layer': 'building', minzoom: 14, layout: { visibility: 'none' }, paint: { 'fill-color': '#e6dece', 'fill-opacity': 0.85 } },
  { id: 'v-borde', type: 'line', source: 'ofm', 'source-layer': 'boundary', layout: { visibility: 'none' }, filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': '#cdbfa8', 'line-width': 1, 'line-dasharray': [3, 2] } }
);
estiloLayers.push({ id: 'relieve', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#000000' } });
estiloLayers.push({ id: 'v-via-texto', type: 'symbol', source: 'ofm', 'source-layer': 'transportation_name', minzoom: 13, layout: { visibility: 'none', 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-color': '#5a5349', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } });
estiloLayers.push({ id: 'v-texto', type: 'symbol', source: 'ofm', 'source-layer': 'place', layout: { visibility: 'none', 'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 14, 16], 'text-max-width': 7 }, paint: { 'text-color': '#5a5349', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } });

const map = new maplibregl.Map({
  container: 'mapa',
  hash: true,                 // la posición/ángulo queda en la URL (compartible)
  maxPitch: 80,
  attributionControl: false,
  style: {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: estiloSources,
    layers: estiloLayers,
    terrain: { source: 'dem', exaggeration: 1 },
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

  // cotas (curvas de nivel): línea + etiqueta de elevación; índice cada 100 m más marcado
  if (capa.tipo === 'cotas') {
    map.addLayer({
      id: capa.id + '-line', type: 'line', source: capa.id,
      layout: { visibility: vis, 'line-join': 'round' },
      paint: {
        'line-color': capa.color, 'line-opacity': 0.55,
        'line-width': ['case', ['==', ['%', ['get', 'ele'], 100], 0], 1.4, 0.6]
      }
    });
    map.addLayer({
      id: capa.id + '-lbl', type: 'symbol', source: capa.id, minzoom: 14,
      layout: {
        visibility: vis, 'symbol-placement': 'line', 'symbol-spacing': 260,
        'text-field': ['concat', ['to-string', ['get', 'ele']], ' m'],
        'text-font': ['Noto Sans Regular'], 'text-size': 10, 'text-optional': true
      },
      paint: { 'text-color': capa.color, 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 }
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

// Selector de base/estilo: agrupado por soberanía.
const selBase = document.getElementById('base');
GRUPOS.forEach((g) => {
  const og = document.createElement('optgroup'); og.label = g;
  TODAS_BASES.filter((b) => b.grupo === g).forEach((b) => {
    const o = document.createElement('option'); o.value = b.v; o.textContent = b.nombre; og.appendChild(o);
  });
  if (og.children.length) selBase.appendChild(og);
});
selBase.value = BASE_DEFAULT;

// Puente CSS → mapa: los colores de la base vectorial salen de tokens CSS.
function leerPaleta(pref) {
  const cs = getComputedStyle(document.documentElement);
  const g = (n) => cs.getPropertyValue(pref + n).trim();
  return { fondo: g('fondo'), area: g('area'), verde: g('verde'), agua: g('agua'), via: g('via'), viaMenor: g('via-menor'), edificio: g('edificio'), borde: g('borde'), texto: g('texto'), halo: g('halo') };
}
function aplicarPaleta(p) {
  const set = (id, prop, val) => { if (val && map.getLayer(id)) map.setPaintProperty(id, prop, val); };
  set('v-fondo', 'background-color', p.fondo);
  set('v-area', 'fill-color', p.area);
  set('v-verde', 'fill-color', p.verde);
  set('v-agua', 'fill-color', p.agua);
  set('v-waterway', 'line-color', p.agua);
  set('v-via-menor', 'line-color', p.viaMenor);
  set('v-via', 'line-color', p.via);
  set('v-edificio', 'fill-color', p.edificio);
  set('v-borde', 'line-color', p.borde);
  set('v-texto', 'text-color', p.texto);
  set('v-texto', 'text-halo-color', p.halo);
  set('v-via-texto', 'text-color', p.texto);
  set('v-via-texto', 'text-halo-color', p.halo);
}
function aplicarBase(sel) {
  const def = TODAS_BASES.find((b) => b.v === sel) || {};
  const vectorOn = !!def.vector;
  const relieveOn = !!def.relieve;
  RASTER_BASES.forEach((b) => {
    if (map.getLayer('base-' + b.v)) map.setLayoutProperty('base-' + b.v, 'visibility', (!vectorOn && !relieveOn && b.v === sel) ? 'visible' : 'none');
  });
  V_LAYERS.forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vectorOn ? 'visible' : 'none'); });
  if (vectorOn) aplicarPaleta(leerPaleta(def.paleta));
  if (map.getLayer('relieve-bg')) map.setLayoutProperty('relieve-bg', 'visibility', relieveOn ? 'visible' : 'none');
  // Hillshade: fuerte en modo Volumen; suave en el resto; oculto donde la base ya trae sombreado.
  const traeSombra = ['topo', 'esri-relieve', 'esri-fisico', 'esri-natgeo'].includes(sel);
  if (map.getLayer('relieve')) {
    map.setLayoutProperty('relieve', 'visibility', traeSombra ? 'none' : 'visible');
    map.setPaintProperty('relieve', 'hillshade-exaggeration', relieveOn ? 0.85 : 0.45);
  }
}
selBase.addEventListener('change', () => aplicarBase(selBase.value));

// Vistas con nombre: botones que vuelan a cada encuadre.
const contVistas = document.getElementById('vistas');
if (contVistas) VISTAS.forEach((v) => {
  const b = document.createElement('button');
  b.className = 'accion mini';
  b.textContent = v.nombre;
  b.addEventListener('click', () => map.flyTo({ center: v.center, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch, duration: 1600 }));
  contVistas.appendChild(b);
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
