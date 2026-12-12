import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RouteMap } from './RouteMap';

const route = {
  latDeg: [1.29, 1.2901, 1.2902, 1.2903, 1.2904],
  lngDeg: [103.8, 103.8001, 103.8002, 103.8003, 103.8004],
  distanceM: [0, 500, 1000, 1500, 2000],
};

describe('RouteMap km markers', () => {
  it('renders one marker per completed kilometre', () => {
    const { container } = render(<RouteMap {...route} />);
    expect(container.querySelectorAll('.route-km-marker')).toHaveLength(2);
  });

  it('supports a 5 km marker interval', () => {
    const longRoute = {
      latDeg: Array.from({ length: 13 }, (_, i) => 1.29 + i * 0.0001),
      lngDeg: Array.from({ length: 13 }, (_, i) => 103.8 + i * 0.0001),
      distanceM: Array.from({ length: 13 }, (_, i) => i * 1000),
    };
    const { container } = render(<RouteMap {...longRoute} markerIntervalKm={5} />);
    expect(container.querySelectorAll('.route-km-marker')).toHaveLength(2);
    expect(container.textContent).toContain('5');
    expect(container.textContent).toContain('10');
  });

  it('hides markers when the option is disabled', () => {
    const { container, rerender } = render(<RouteMap {...route} />);
    expect(container.querySelectorAll('.route-km-marker')).toHaveLength(2);
    rerender(<RouteMap {...route} showKmMarkers={false} />);
    expect(container.querySelectorAll('.route-km-marker')).toHaveLength(0);
  });

  it('renders no markers without a distance stream', () => {
    const { container } = render(<RouteMap latDeg={route.latDeg} lngDeg={route.lngDeg} />);
    expect(container.querySelectorAll('.route-km-marker')).toHaveLength(0);
  });
});
