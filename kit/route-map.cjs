// Projects two places onto a local north-up route map and draws the journey between them.
// Mechanics adapted from Moh4696/cinematic-skill (MIT, (c) 2026 exploraX): make_map.py and engine.py (Route).
// In: a spoken journey or two named, verified coordinates, and the card renderer's accent and escaping function.
// Out: a map card specification, or its self-contained SVG and CSS.
'use strict';

// Approximate city centres for an offline draft. Other endpoints can be supplied with the card.
const centres = {
  Amsterdam: [52.37, 4.90], Berlin: [52.52, 13.40], Boston: [42.36, -71.06],
  Chicago: [41.88, -87.63], Delhi: [28.61, 77.21], Dubai: [25.20, 55.27],
  London: [51.51, -0.13], 'Los Angeles': [34.05, -118.24], Madrid: [40.42, -3.70],
  Melbourne: [-37.81, 144.96], Mumbai: [19.08, 72.88], Nairobi: [-1.29, 36.82],
  'New York': [40.71, -74.01], Paris: [48.86, 2.35], Rome: [41.90, 12.50],
  'San Francisco': [37.77, -122.42], Seattle: [47.61, -122.33], Seoul: [37.57, 126.98],
  Singapore: [1.35, 103.82], Sydney: [-33.87, 151.21], Tokyo: [35.68, 139.69],
  Toronto: [43.65, -79.38],
};
const cities = Object.keys(centres).join('|');
const journey = new RegExp('\\bfrom (' + cities + ') to (' + cities + ')(?=$|[.,!?;:]|\\s+(?:in|on|for|with|by|and|last|next|this|that|took|was)\\b)', 'i');
function fromLine(line) {
  const m = journey.exec(line);
  if (!m || m[1].toLowerCase() === m[2].toLowerCase()) return null;
  // A qualified destination such as Paris, Texas needs its own coordinates.
  if (/^,\s*\p{Lu}/u.test(line.slice(m.index + m[0].length))) return null;
  const stops = m.slice(1).map(name => {
    const label = Object.keys(centres).find(city => city.toLowerCase() === name.toLowerCase());
    const [lat, lon] = centres[label];
    return {label, lat, lon};
  });
  return {kind: 'map', stops};
}

function draw(stops, accent, esc) {
  const valid = p => p && typeof p.label === 'string' && p.label.trim().length > 0 && p.label.length <= 48 &&
    Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
  if (!Array.isArray(stops) || stops.length !== 2 || !stops.every(valid))
    throw Object.assign(new Error('A route map needs two named stops with latitude and longitude.'), {code: 400});
  const [a, b] = stops;
  // Local equirectangular projection, with the shorter longitude span across the dateline.
  const dx = ((b.lon - a.lon + 540) % 360 - 180) * Math.cos((a.lat + b.lat) * Math.PI / 360);
  const dy = a.lat - b.lat;
  if (Math.hypot(dx, dy) < 0.00001) throw Object.assign(new Error('The map endpoints coincide.'), {code: 400});
  const scale = 1 / Math.max(Math.abs(dx) / 62, Math.abs(dy) / 42);
  const x = dx * scale / 2, y = dy * scale / 2;
  const start = [50 - x, 36 - y], end = [50 + x, 36 + y];
  const path = 'M' + start.join(' ') + ' Q' + [50 + y * 0.32, 36 - x * 0.32, ...end].join(' ');
  const pin = ([cx, cy], i) => '<circle cx="' + cx + '" cy="' + cy + '" r="3.3"/><text x="' + cx +
    '" y="' + (cy - 5) + '" text-anchor="middle">' + (i + 1) + '</text>';
  const coordinate = (v, positive, negative) => Math.abs(v).toFixed(2) + '°' + (v < 0 ? negative : positive);
  const body = '<svg class="route" viewBox="0 0 100 70" aria-label="North-up route map"><defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="currentColor" opacity=".16" stroke-width=".3"/></pattern></defs>' +
    '<rect width="100" height="70" fill="url(#grid)"/><text x="3" y="7">↑ N</text><path class="travel" d="' +
    path + '" pathLength="1"/>' + [start, end].map(pin).join('') + '</svg><ol>' +
    stops.map(p => '<li>' + esc(p.label) + '<small>' + coordinate(p.lat, 'N', 'S') + ' · ' + coordinate(p.lon, 'E', 'W') + '</small></li>').join('') + '</ol>';
  const css = '.route{width:100%;max-height:56vh}.route text{font-family:inherit;font-size:4px;fill:currentColor}.route circle{fill:' +
    accent + '}.travel{fill:none;stroke:' + accent + ';stroke-width:1.2;stroke-dasharray:1;animation:travel .75s ease-in-out both}@keyframes travel{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}ol{box-sizing:border-box;width:min(100%,80vh);margin:3vmin 0;padding-left:8vmin;font-size:5vmin;font-weight:700;overflow-wrap:anywhere}li small{font-size:.62em;margin-left:2vmin;white-space:nowrap;font-weight:400}li::marker{color:' + accent + '}';
  return {body, css};
}
module.exports = {fromLine, draw};
