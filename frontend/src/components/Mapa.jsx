// Mapa de trazabilidad con Leaflet.
// - Mapa base en teselas (por defecto OpenStreetMap + señales náuticas de OpenSeaMap).
// - Si la red bloquea las teselas, se dibuja la costa de Perú incluida en el panel (Natural Earth).
// - Los colores salen de las clases CSS (tokens.css), así cambian con el tema claro/oscuro.
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import costa from '../data/costa_peru.json';
import { PUERTOS } from '../constants/puertos.js';
import { ms } from './formato.js';

const TESELAS = import.meta.env.VITE_MAPA_TESELAS ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATRIBUCION = import.meta.env.VITE_MAPA_ATRIBUCION ?? '© OpenStreetMap';
const NAUTICO = import.meta.env.VITE_MAPA_NAUTICO ?? 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png';
const HUECO_MAX_MS = 45 * 60e3; // más de 45 min sin datos: la línea se corta

// Silueta de embarcación vista desde arriba, apuntando al norte (se rota con el rumbo)
const BARCO = 'M12 1.5 L17 8.5 L17 20 Q12 23 7 20 L7 8.5 Z';
const ANCLA = '<circle cx="12" cy="6" r="2"/><path d="M12 8v11 M8.5 11h7 M6 14.5a6 6 0 0 0 12 0"/>';

function iconoBarco(actividad, rumboGrados, nombre, resaltado) {
  const giro = Number.isFinite(rumboGrados) ? rumboGrados : 0;
  return L.divIcon({
    className: 'mapa-barco',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<svg viewBox="0 0 24 24" width="26" height="26" style="transform: rotate(${giro}deg)" class="barco barco-${actividad}${resaltado ? ' barco-resaltado' : ''}">
             <path d="${BARCO}" /><circle cx="12" cy="11" r="1.6" class="barco-puente" /></svg>
           ${nombre ? `<span class="barco-nombre">${nombre}</span>` : ''}`,
  });
}

// Escala en millas náuticas (Leaflet solo trae km y millas terrestres)
const EscalaMillas = L.Control.Scale.extend({
  _updateMetric(maxMetros) {
    const maxMn = maxMetros / 1852;
    const valor = maxMn >= 1 ? this._getRoundNum(maxMn) : Math.round(maxMn * 10) / 10 || 0.1;
    this._updateScale(this._mScale, `${valor} mn`, valor / maxMn);
  },
});

const iconoPuerto = (nombre) => L.divIcon({
  className: 'mapa-puerto',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  html: `<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="11.5" class="puerto-fondo"/><g class="puerto-ancla">${ANCLA}</g></svg><span class="puerto-nombre">${nombre}</span>`,
});

const iconoCala = (n) => L.divIcon({
  className: 'mapa-cala',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
  html: `<span>${n}</span>`,
});

/** Agrupa puntos consecutivos con la misma actividad en tramos de línea. */
function tramos(puntos) {
  const salida = [];
  let actual = null;
  puntos.forEach((p, i) => {
    const previo = puntos[i - 1];
    const hueco = previo && ms(p.fecha) - ms(previo.fecha) > HUECO_MAX_MS;
    if (!actual || hueco || p.actividad !== actual.actividad) {
      // El tramo nuevo empieza en el último punto del anterior para que la línea no quede cortada
      actual = { actividad: p.actividad, latlngs: previo && !hueco ? [[previo.lat, previo.lon]] : [] };
      salida.push(actual);
    }
    actual.latlngs.push([p.lat, p.lon]);
  });
  return salida.filter((t) => t.latlngs.length > 1);
}

/**
 * trazas:  [{ ep, puntos: [{ lat, lon, fecha, actividad }] }]
 * barcos:  [{ ep, lat, lon, rumbo, actividad, detalle, resaltado }]
 * calas:   [{ lat, lon, n, detalle }]
 * claveAjuste: cuando cambia, el mapa se encuadra de nuevo sobre los datos
 * seleccionado / onSeleccionar: embarcación elegida. Al hacer clic en un barco que trae `ficha`
 *   (HTML), el mapa se acerca a él y abre su ficha; al cerrarla se deselecciona.
 */
export default function Mapa({
  trazas = [], barcos = [], calas = [], claveAjuste, alto = 460, etiquetas = true, seleccionado = null, onSeleccionar,
}) {
  const contenedor = useRef(null);
  const capas = useRef(null);
  const marcadores = useRef(new Map());   // embarcación -> marcador (para abrir su ficha)
  const redibujando = useRef(false);      // al redibujar se cierran fichas: no es el usuario quien las cierra
  const alSeleccionar = useRef(onSeleccionar);
  alSeleccionar.current = onSeleccionar;

  // Crear el mapa una sola vez
  useEffect(() => {
    const mapa = L.map(contenedor.current, { zoomControl: true, attributionControl: true, preferCanvas: false })
      .setView([-11, -78.5], 6);
    const costaCapa = L.geoJSON(costa, { className: 'mapa-costa', interactive: false });
    const base = L.tileLayer(TESELAS, { maxZoom: 16, attribution: ATRIBUCION });
    let falloBase = false;
    base.on('tileerror', () => {
      if (!falloBase) { falloBase = true; costaCapa.addTo(mapa); contenedor.current?.classList.add('sin-teselas'); }
    });
    base.addTo(mapa);
    // Señales náuticas (OpenSeaMap): apagadas por defecto; se activan desde el control de capas
    if (NAUTICO) {
      const nautico = L.tileLayer(NAUTICO, { maxZoom: 16, opacity: 0.9 });
      L.control.layers(null, { 'Señales náuticas': nautico }, { position: 'topright' }).addTo(mapa);
    }
    new EscalaMillas({ metric: true, imperial: false, position: 'bottomleft' }).addTo(mapa);

    const puertos = L.layerGroup(PUERTOS.map((p) => L.marker([p.lat, p.lon], { icon: iconoPuerto(p.nombre), keyboard: false }))).addTo(mapa);
    capas.current = {
      mapa,
      puertos,
      trazas: L.layerGroup().addTo(mapa),
      calas: L.layerGroup().addTo(mapa),
      barcos: L.layerGroup().addTo(mapa),
    };
    return () => { mapa.remove(); capas.current = null; };
  }, []);

  // Redibujar los datos cuando cambian
  useEffect(() => {
    const c = capas.current;
    if (!c) return;
    redibujando.current = true;
    c.trazas.clearLayers();
    c.calas.clearLayers();
    c.barcos.clearLayers();
    marcadores.current.clear();
    redibujando.current = false;

    for (const t of trazas) {
      for (const tramo of tramos(t.puntos)) {
        L.polyline(tramo.latlngs, { className: `traza traza-${tramo.actividad}`, weight: 3, interactive: false }).addTo(c.trazas);
      }
    }
    for (const k of calas) {
      L.marker([k.lat, k.lon], { icon: iconoCala(k.n), keyboard: false })
        .bindTooltip(k.detalle ?? `Cala ${k.n}`, { direction: 'top' }).addTo(c.calas);
    }
    for (const b of barcos) {
      const m = L.marker([b.lat, b.lon], {
        icon: iconoBarco(b.actividad, b.rumbo, etiquetas ? b.ep : null, b.resaltado || b.ep === seleccionado),
        zIndexOffset: b.ep === seleccionado ? 2000 : 1000,
      }).addTo(c.barcos);
      if (b.ficha) {
        m.bindPopup(b.ficha, { className: 'ficha-barco', offset: [0, -10], maxWidth: 280, autoPanPadding: [40, 40] });
        m.on('click', () => alSeleccionar.current?.(b.ep));
        m.on('popupclose', () => { if (!redibujando.current) alSeleccionar.current?.(null); });
      } else {
        m.bindTooltip(b.detalle ?? b.ep, { direction: 'top', offset: [0, -12] });
      }
      marcadores.current.set(b.ep, m);
    }
    // Si había una embarcación elegida, su ficha se vuelve a abrir con los datos nuevos
    if (seleccionado) marcadores.current.get(seleccionado)?.openPopup();
  }, [trazas, barcos, calas, etiquetas, seleccionado]);

  // Al elegir una embarcación (en el mapa o en la tabla): acercarse a ella
  useEffect(() => {
    const c = capas.current;
    const m = seleccionado && marcadores.current.get(seleccionado);
    if (!c || !m) return;
    c.mapa.flyTo(m.getLatLng(), Math.max(c.mapa.getZoom(), 11), { duration: 0.8 });
    m.openPopup();
  }, [seleccionado]);

  // Encuadrar solo cuando cambia la consulta (no en cada movimiento del cursor)
  useEffect(() => {
    const c = capas.current;
    if (!c) return;
    const puntos = [...trazas.flatMap((t) => t.puntos.map((p) => [p.lat, p.lon])), ...barcos.map((b) => [b.lat, b.lon])];
    if (puntos.length) c.mapa.fitBounds(L.latLngBounds(puntos).pad(0.15), { maxZoom: 10 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveAjuste]);

  return <div ref={contenedor} className="mapa-leaflet" style={{ height: alto }} role="region" aria-label="Mapa de trayectorias" />;
}