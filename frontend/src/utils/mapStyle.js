// Our own warm map style (not plain Google Maps) on free OpenFreeMap vector tiles (OpenStreetMap
// data, no key needed), with 3D buildings. Colours follow the brown / gold palette, with a darker
// version for dark mode.
const SOURCE_URL = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const PALETTES = {
  light: {
    land: '#f6ead3',
    park: '#d9e4b8',
    water: '#9fd0d6',
    waterLine: '#7fbac2',
    road: '#fffaf0',
    roadMajor: '#f2c46d',
    roadCase: '#e3cfa8',
    building: '#e9c79a',
    buildingTop: '#f3dab7',
    label: '#5b3a22',
    labelHalo: '#fff6e6',
    rail: '#c9a77c',
  },
  dark: {
    land: '#2b2119',
    park: '#33402a',
    water: '#1f4a50',
    waterLine: '#2b5c63',
    road: '#4a3a2c',
    roadMajor: '#9a7333',
    roadCase: '#3a2d22',
    building: '#5a4532',
    buildingTop: '#6b533d',
    label: '#f2dcc0',
    labelHalo: '#1d1612',
    rail: '#6b5440',
  },
};

const road = (id, classes, color, widths) => ({
  id,
  type: 'line',
  source: 'omt',
  'source-layer': 'transportation',
  filter: ['in', ['get', 'class'], ['literal', classes]],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], ...widths] },
});

export function mapStyle(dark = false) {
  const c = PALETTES[dark ? 'dark' : 'light'];
  return {
    version: 8,
    name: 'Groupites warm',
    glyphs: GLYPHS,
    sources: { omt: { type: 'vector', url: SOURCE_URL } },
    // A soft sky and haze where the tilted map meets the horizon (no hard straight edge)
    sky: {
      'sky-color': dark ? '#1b2433' : '#bcd9ee',
      'horizon-color': dark ? '#3a3028' : '#f6ead3',
      'fog-color': c.land,
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.4,
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      {
        id: 'park',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['park', 'grass', 'cemetery', 'recreation_ground', 'pitch', 'stadium']]],
        paint: { 'fill-color': c.park, 'fill-opacity': 0.8 },
      },
      { id: 'park-areas', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.park, 'fill-opacity': 0.8 } },
      {
        id: 'wood',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]],
        paint: { 'fill-color': c.park, 'fill-opacity': 0.45 },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': c.waterLine, 'line-width': 1.5 } },
      road('road-case', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], c.roadCase, [10, 2, 18, 26]),
      road('road-minor', ['minor', 'service', 'street', 'residential', 'track', 'path'], c.road, [12, 0.5, 18, 14]),
      road('road-major', ['tertiary', 'secondary', 'primary', 'trunk'], c.road, [8, 1, 18, 20]),
      road('road-motorway', ['motorway'], c.roadMajor, [6, 1, 18, 22]),
      road('rail', ['rail'], c.rail, [10, 0.5, 18, 3]),
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, c.building, 40, c.buildingTop],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.9,
        },
      },
      {
        id: 'road-names',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.5 },
      },
      {
        id: 'places',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['match', ['get', 'class'], 'city', 16, 'town', 14, 12],
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 2 },
      },
    ],
  };
}

export const MAP_PITCH = 55;
