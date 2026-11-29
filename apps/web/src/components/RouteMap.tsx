import { useMemo } from 'react';
import { t } from '../lib/i18n/index';

const WIDTH = 640;
const HEIGHT = 320;
const PAD = 18;
const MAX_ROUTE_POINTS = 1200;

/** Pair the parallel FIT arrays defensively; missing values are skipped. */
function routePoints(latDeg?: number[], lngDeg?: number[]): Array<[number, number]> {
  const n = Math.min(latDeg?.length ?? 0, lngDeg?.length ?? 0);
  const out: Array<[number, number]> = [];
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
  // Keep the SVG path bounded for multi-hour recordings while preserving the
  // first/last points and overall shape.
  const step = (out.length - 1) / (MAX_ROUTE_POINTS - 1);
  return Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => out[Math.round(i * step)]!);
}

/** Pure-SVG route preview: no map tiles, API keys or external requests. */
export function RouteMap({ latDeg, lngDeg }: { latDeg?: number[]; lngDeg?: number[] }) {
  const points = useMemo(() => routePoints(latDeg, lngDeg), [latDeg, lngDeg]);
  const projected = useMemo(() => {
    if (points.length < 2) return null;
    const meanLat = points.reduce((sum, [lat]) => sum + lat, 0) / points.length;
    const lngScale = Math.max(0.01, Math.cos((meanLat * Math.PI) / 180));
    const raw = points.map(([lat, lng]) => [lng * lngScale, lat] as [number, number]);
    const xs = raw.map(([x]) => x);
    const ys = raw.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1e-9);
    const spanY = Math.max(maxY - minY, 1e-9);
    const scale = Math.min((WIDTH - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY);
    const offsetX = (WIDTH - spanX * scale) / 2;
    const offsetY = (HEIGHT - spanY * scale) / 2;
    const xy = raw.map(
      ([x, y]) =>
        [offsetX + (x - minX) * scale, HEIGHT - (offsetY + (y - minY) * scale)] as [number, number],
    );
    return { xy, start: points[0]!, end: points[points.length - 1]! };
  }, [points]);

  if (!projected) return null;
  const path = projected.xy
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const [startX, startY] = projected.xy[0]!;
  const [endX, endY] = projected.xy[projected.xy.length - 1]!;
  const [startLat, startLng] = projected.start;

  return (
    <div className="route-map">
      <svg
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
