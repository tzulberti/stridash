import { useMemo } from 'react';
import { t } from '../lib/i18n/index';

const WIDTH = 640;
const HEIGHT = 320;
const PAD = 18;
const TILE = 256;
const MAX_ROUTE_POINTS = 1200;
const MAX_ZOOM = 19;

type LatLng = [number, number];

/** Pair the parallel FIT arrays defensively; missing values are skipped. */
function routePoints(latDeg?: number[], lngDeg?: number[]): LatLng[] {
  const n = Math.min(latDeg?.length ?? 0, lngDeg?.length ?? 0);
  const out: LatLng[] = [];
  for (let i = 0; i < n; i++) {
    const lat = latDeg?.[i];
    const lng = lngDeg?.[i];
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    ) {
      out.push([lat, lng]);
    }
  }
  if (out.length <= MAX_ROUTE_POINTS) return out;
  // Keep the SVG/tile path bounded for multi-hour recordings while preserving
  // the first/last points and overall shape.
  const step = (out.length - 1) / (MAX_ROUTE_POINTS - 1);
  return Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => out[Math.round(i * step)]!);
}

/** Web-Mercator pixel coordinates at a given zoom (OSM slippy-map scheme). */
function project([lat, lng]: LatLng, zoom: number): [number, number] {
  const scale = TILE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [
    ((lng + 180) / 360) * scale,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  ];
}

function bounds(points: LatLng[], zoom: number) {
  const xy = points.map((p) => project(p, zoom));
  return {
    minX: Math.min(...xy.map(([x]) => x)),
    maxX: Math.max(...xy.map(([x]) => x)),
    minY: Math.min(...xy.map(([, y]) => y)),
    maxY: Math.max(...xy.map(([, y]) => y)),
  };
}

/** Largest zoom at which the route fits inside the preview with padding. */
function fittingZoom(points: LatLng[]): number {
  for (let zoom = MAX_ZOOM; zoom >= 1; zoom--) {
    const b = bounds(points, zoom);
    if (b.maxX - b.minX <= WIDTH - 2 * PAD && b.maxY - b.minY <= HEIGHT - 2 * PAD) return zoom;
  }
  return 1;
}

/** OSM raster basemap with the FIT route overlaid as SVG. */
export function RouteMap({ latDeg, lngDeg }: { latDeg?: number[]; lngDeg?: number[] }) {
  const points = useMemo(() => routePoints(latDeg, lngDeg), [latDeg, lngDeg]);
  const map = useMemo(() => {
    if (points.length < 2) return null;
    const zoom = fittingZoom(points);
    const b = bounds(points, zoom);
    const originX = (b.minX + b.maxX) / 2 - WIDTH / 2;
    const originY = (b.minY + b.maxY) / 2 - HEIGHT / 2;
    const xy = points.map(([lat, lng]) => {
      const [x, y] = project([lat, lng], zoom);
      return [x - originX, y - originY] as [number, number];
    });
    const tiles: Array<{ x: number; y: number; left: number; top: number }> = [];
    for (let x = Math.floor(originX / TILE); x <= Math.floor((originX + WIDTH) / TILE); x++) {
      for (let y = Math.floor(originY / TILE); y <= Math.floor((originY + HEIGHT) / TILE); y++) {
        tiles.push({ x, y, left: x * TILE - originX, top: y * TILE - originY });
      }
    }
    return {
      zoom,
      xy,
      tiles,
      start: points[0]!,
      end: points[points.length - 1]!,
    };
  }, [points]);

  if (!map) return null;
  const path = map.xy
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const [startX, startY] = map.xy[0]!;
  const [endX, endY] = map.xy[map.xy.length - 1]!;
  const [startLat, startLng] = map.start;

  return (
    <div className="route-map">
      <div className="route-map-canvas">
        {map.tiles.map((tile) => (
          <img
            key={`${map.zoom}/${tile.x}/${tile.y}`}
            className="route-map-tile"
            src={`https://tile.openstreetmap.org/${map.zoom}/${tile.x}/${tile.y}.png`}
            alt=""
            style={{
              left: `${(tile.left / WIDTH) * 100}%`,
              top: `${(tile.top / HEIGHT) * 100}%`,
              width: `${(TILE / WIDTH) * 100}%`,
              height: `${(TILE / HEIGHT) * 100}%`,
            }}
            draggable={false}
            loading="lazy"
          />
        ))}
        <svg
          className="route-map-overlay"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={t('detail.route')}
          preserveAspectRatio="xMidYMid meet"
        >
          <path className="route-line" d={path} />
          <circle className="route-start" cx={startX} cy={startY} r="7" />
          <circle className="route-end" cx={endX} cy={endY} r="7" />
        </svg>
        <a
          className="route-map-attrib"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap
        </a>
      </div>
      <a
        className="route-map-link"
        href={`https://www.openstreetmap.org/?mlat=${startLat}&mlon=${startLng}#map=15/${startLat}/${startLng}`}
        target="_blank"
        rel="noreferrer"
      >
        {t('detail.openMap')}
      </a>
    </div>
  );
}
