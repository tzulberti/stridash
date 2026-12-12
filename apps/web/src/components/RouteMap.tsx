import { useMemo } from 'react';
import { t } from '../lib/i18n/index';

const WIDTH = 640;
const HEIGHT = 320;
const PAD = 18;
const TILE = 256;
const MAX_ROUTE_POINTS = 1200;
const MAX_ZOOM = 19;

type LatLng = [number, number];
type RouteSample = { lat: number; lng: number; distanceM: number | null };

/** Pair the parallel FIT arrays defensively; missing values are skipped. */
function routeSamples(latDeg?: number[], lngDeg?: number[], distanceM?: number[]): RouteSample[] {
  const n = Math.min(latDeg?.length ?? 0, lngDeg?.length ?? 0);
  const out: RouteSample[] = [];
  for (let i = 0; i < n; i++) {
    const lat = latDeg?.[i];
    const lng = lngDeg?.[i];
    const distance = distanceM?.[i];
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    ) {
      out.push({
        lat,
        lng,
        distanceM:
          typeof distance === 'number' && Number.isFinite(distance) && distance >= 0
            ? distance
            : null,
      });
    }
  }
  return out;
}

function simplifyRoute(samples: RouteSample[]): RouteSample[] {
  if (samples.length <= MAX_ROUTE_POINTS) return samples;
  // Keep the SVG/tile path bounded for multi-hour recordings while preserving
  // the first/last points and overall shape.
  const step = (samples.length - 1) / (MAX_ROUTE_POINTS - 1);
  return Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => samples[Math.round(i * step)]!);
}

/** Interpolate one marker per whole interval along the distance stream. */
function kmMarkers(
  samples: RouteSample[],
  intervalKm: number,
): Array<{ km: number; lat: number; lng: number }> {
  const withDistance = samples.filter(
    (sample): sample is RouteSample & { distanceM: number } => sample.distanceM !== null,
  );
  const last = withDistance[withDistance.length - 1]?.distanceM;
  if (last == null) return [];

  const markers: Array<{ km: number; lat: number; lng: number }> = [];
  const stepKm = Math.max(1, Math.round(intervalKm));
  let cursor = 0;
  for (let km = stepKm; km * 1000 <= last; km += stepKm) {
    const target = km * 1000;
    while (cursor < withDistance.length && withDistance[cursor]!.distanceM < target) cursor++;
    const next = withDistance[cursor];
    if (!next) break;
    const prev = withDistance[cursor - 1] ?? next;
    const span = next.distanceM - prev.distanceM;
    const ratio = span > 0 ? (target - prev.distanceM) / span : 0;
    markers.push({
      km,
      lat: prev.lat + (next.lat - prev.lat) * ratio,
      lng: prev.lng + (next.lng - prev.lng) * ratio,
    });
  }
  return markers;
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

function bounds(points: RouteSample[], zoom: number) {
  const xy = points.map((point) => project([point.lat, point.lng], zoom));
  return {
    minX: Math.min(...xy.map(([x]) => x)),
    maxX: Math.max(...xy.map(([x]) => x)),
    minY: Math.min(...xy.map(([, y]) => y)),
    maxY: Math.max(...xy.map(([, y]) => y)),
  };
}

/** Largest zoom at which the route fits inside the preview with padding. */
function fittingZoom(points: RouteSample[]): number {
  for (let zoom = MAX_ZOOM; zoom >= 1; zoom--) {
    const b = bounds(points, zoom);
    if (b.maxX - b.minX <= WIDTH - 2 * PAD && b.maxY - b.minY <= HEIGHT - 2 * PAD) return zoom;
  }
  return 1;
}

/** OSM raster basemap with the FIT route overlaid as SVG. */
export function RouteMap({
  latDeg,
  lngDeg,
  distanceM,
  showKmMarkers = true,
  markerIntervalKm = 1,
  marker = null,
  zoomOffset = 0,
}: {
  latDeg?: number[];
  lngDeg?: number[];
  distanceM?: number[];
  showKmMarkers?: boolean;
  /** Spacing between route distance markers, in kilometres. */
  markerIntervalKm?: number;
  /** Optional moving position marker (used by the race replay). */
  marker?: { lat: number; lng: number } | null;
  /** Extra zoom steps beyond the zoom that fits the whole route. */
  zoomOffset?: number;
}) {
  const samples = useMemo(
    () => routeSamples(latDeg, lngDeg, distanceM),
    [latDeg, lngDeg, distanceM],
  );
  const points = useMemo(() => simplifyRoute(samples), [samples]);
  const markers = useMemo(
    () => (showKmMarkers ? kmMarkers(samples, markerIntervalKm) : []),
    [samples, showKmMarkers, markerIntervalKm],
  );
  // Zooming follows the replay marker so the current position stays centred.
  const focus = zoomOffset > 0 ? marker : null;
  const map = useMemo(() => {
    if (points.length < 2) return null;
    const zoom = Math.min(MAX_ZOOM, fittingZoom(points) + Math.max(0, zoomOffset));
    const b = bounds(points, zoom);
    let centerX = (b.minX + b.maxX) / 2;
    let centerY = (b.minY + b.maxY) / 2;
    if (focus) {
      [centerX, centerY] = project([focus.lat, focus.lng], zoom);
    }
    const originX = centerX - WIDTH / 2;
    const originY = centerY - HEIGHT / 2;
    const xy = points.map(({ lat, lng }) => {
      const [x, y] = project([lat, lng], zoom);
      return [x - originX, y - originY] as [number, number];
    });
    const tiles: Array<{ x: number; y: number; left: number; top: number }> = [];
    for (let x = Math.floor(originX / TILE); x <= Math.floor((originX + WIDTH) / TILE); x++) {
      for (let y = Math.floor(originY / TILE); y <= Math.floor((originY + HEIGHT) / TILE); y++) {
        tiles.push({ x, y, left: x * TILE - originX, top: y * TILE - originY });
      }
    }
    const projectedMarkers = markers.map((marker) => {
      const [x, y] = project([marker.lat, marker.lng], zoom);
      return { km: marker.km, x: x - originX, y: y - originY };
    });
    return {
      zoom,
      originX,
      originY,
      xy,
      tiles,
      markers: projectedMarkers,
      start: [points[0]!.lat, points[0]!.lng] as LatLng,
      end: [points[points.length - 1]!.lat, points[points.length - 1]!.lng] as LatLng,
    };
  }, [points, markers, zoomOffset, focus]);

  const activeMarker = useMemo(() => {
    if (!map || !marker) return null;
    const [x, y] = project([marker.lat, marker.lng], map.zoom);
    return { x: x - map.originX, y: y - map.originY };
  }, [map, marker]);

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
          {map.markers.map((marker) => (
            <g
              key={marker.km}
              className="route-km-marker"
              transform={`translate(${marker.x.toFixed(1)} ${marker.y.toFixed(1)})`}
            >
              <title>{`${marker.km} km`}</title>
              <circle r="8" />
              <text>{marker.km}</text>
            </g>
          ))}
          <circle className="route-start" cx={startX} cy={startY} r="7" />
          <circle className="route-end" cx={endX} cy={endY} r="7" />
          {activeMarker ? (
            <g
              className="route-replay-marker"
              transform={`translate(${activeMarker.x.toFixed(1)} ${activeMarker.y.toFixed(1)})`}
            >
              <circle className="route-replay-halo" r="8" />
              <circle className="route-replay-dot" r="6" />
            </g>
          ) : null}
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
