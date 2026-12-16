import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeSolarPosition,
  computeOutdoorLuminance,
  createFallbackEnvironment,
  fetchIpEnvironment,
} from './ipEnvironment';

describe('IP Environment, Astronomy & Network Resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('computeSolarPosition', () => {
    it('computes high positive elevation at equatorial solar noon and negative at midnight', () => {
      // Equinox around March 20, 12:00 UTC at lon=0, lat=0
      const noon = new Date(Date.UTC(2026, 2, 20, 12, 0, 0));
      const midnight = new Date(Date.UTC(2026, 2, 20, 0, 0, 0));

      const sunNoon = computeSolarPosition(0, 0, noon);
      const sunMidnight = computeSolarPosition(0, 0, midnight);

      expect(sunNoon.elevationDeg).toBeGreaterThan(75);
      expect(sunMidnight.elevationDeg).toBeLessThan(-75);
      expect(sunNoon.azimuthRad).toBeGreaterThanOrEqual(0);
      expect(sunNoon.azimuthRad).toBeLessThanOrEqual(Math.PI * 2);
    });

    it('produces higher midday elevation in Northern summer than Northern winter (Paris)', () => {
      const summerNoon = new Date(Date.UTC(2026, 5, 21, 12, 0, 0));
      const winterNoon = new Date(Date.UTC(2026, 11, 21, 12, 0, 0));

      const summer = computeSolarPosition(48.8566, 2.3522, summerNoon);
      const winter = computeSolarPosition(48.8566, 2.3522, winterNoon);

      expect(summer.elevationDeg).toBeGreaterThan(55);
      expect(winter.elevationDeg).toBeGreaterThan(10);
      expect(summer.elevationDeg).toBeGreaterThan(winter.elevationDeg + 35);
    });
  });

  describe('computeOutdoorLuminance', () => {
    it('is 0 in deep night, ~1 in clear bright sun, and clamped within [0, 1]', () => {
      expect(computeOutdoorLuminance(-25, 0)).toBe(0);
      expect(computeOutdoorLuminance(-8, 0)).toBe(0);
      expect(computeOutdoorLuminance(50, 0)).toBe(1);
      expect(computeOutdoorLuminance(90, -20)).toBe(1);
      expect(computeOutdoorLuminance(50, 150)).toBeGreaterThan(0.3);
      expect(computeOutdoorLuminance(50, 150)).toBeLessThan(0.5);
    });

    it('decreases monotonically as cloud cover increases', () => {
      const clear = computeOutdoorLuminance(35, 0);
      const partly = computeOutdoorLuminance(35, 50);
      const overcast = computeOutdoorLuminance(35, 100);
      expect(clear).toBeGreaterThan(partly);
      expect(partly).toBeGreaterThan(overcast);
    });
  });

  describe('fetchIpEnvironment network resilience', () => {
    it('uses primary ipwho.is + Open-Meteo when both succeed', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            city: 'Buenos Aires',
            country_code: 'AR',
            latitude: -34.6037,
            longitude: -58.3816,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            current: {
              temperature_2m: 24.5,
              cloud_cover: 15,
              wind_speed_10m: 18.2,
              wind_direction_10m: 140,
              surface_pressure: 1012,
            },
          }),
        });
      vi.stubGlobal('fetch', fetchMock);

      const env = await fetchIpEnvironment();
      expect(env.source).toBe('live');
      expect(env.city).toBe('Buenos Aires');
      expect(env.country).toBe('AR');
      expect(env.windSpeedKmh).toBeCloseTo(18.2);
      expect(env.cloudCover).toBe(15);
      expect(env.temperatureC).toBeCloseTo(24.5);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails over to secondary ipapi.co when primary ipwho.is fails', async () => {
      const fetchMock = vi.fn()
        .mockRejectedValueOnce(new Error('Network timeout'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            city: 'Milan',
            country_code: 'IT',
            latitude: 45.4642,
            longitude: 9.19,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            current: {
              temperature_2m: 11,
              cloud_cover: 60,
              wind_speed_10m: 9,
              wind_direction_10m: 270,
              surface_pressure: 1018,
            },
          }),
        });
      vi.stubGlobal('fetch', fetchMock);

      const env = await fetchIpEnvironment();
      expect(env.source).toBe('live');
      expect(env.city).toBe('Milan');
      expect(env.country).toBe('IT');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('returns clean offline fallback when all geolocation endpoints fail', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('Offline'));
      vi.stubGlobal('fetch', fetchMock);

      const env = await fetchIpEnvironment();
      expect(env.source).toBe('fallback');
      expect(env.city).toBe('Local Horizon');
      expect(env.outdoorLuminance).toBeGreaterThanOrEqual(0);
      expect(env.outdoorLuminance).toBeLessThanOrEqual(1);
    });

    it('preserves resolved city and falls back cleanly if Open-Meteo returns HTTP 500', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            city: 'Mendoza',
            country_code: 'AR',
            latitude: -32.8895,
            longitude: -68.8458,
          }),
        })
        .mockResolvedValueOnce({ ok: false, status: 500 });
      vi.stubGlobal('fetch', fetchMock);

      const env = await fetchIpEnvironment();
      expect(env.source).toBe('fallback');
      expect(env.city).toBe('Mendoza');
      expect(env.latitude).toBeCloseTo(-32.8895);
    });

    it('creates valid default fallback environment', () => {
      const fb = createFallbackEnvironment();
      expect(fb.source).toBe('fallback');
      expect(Number.isFinite(fb.solarElevationDeg)).toBe(true);
      expect(Number.isFinite(fb.outdoorLuminance)).toBe(true);
    });
  });
});
