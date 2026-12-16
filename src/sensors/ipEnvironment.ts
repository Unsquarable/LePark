export interface IpEnvironmentData {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  /** Wind speed in km/h */
  windSpeedKmh: number;
  /** Meteorological wind direction in degrees (0 = N, 90 = E, 180 = S, 270 = W) */
  windDirectionDeg: number;
  /** Cloud cover percentage 0..100 */
  cloudCover: number;
  /** Temperature in Celsius */
  temperatureC: number;
  /** Surface barometric pressure in hPa */
  pressureHpa: number;
  /** Solar elevation in degrees (-90..90) */
  solarElevationDeg: number;
  /** Solar azimuth in radians (0..2PI) */
  solarAzimuthRad: number;
  /** Computed outdoor irradiance 0 (deep night) .. 1 (clear midday sun) */
  outdoorLuminance: number;
  /** Whether live network data succeeded or local astronomical fallback is active */
  source: 'live' | 'fallback';
}

/**
 * Approximate solar elevation & azimuth for a given lat/lon and UTC Date.
 * Accurate within ~1 degree — ideal for setting real-time raking sun angles.
 */
export function computeSolarPosition(
  latDeg: number,
  lonDeg: number,
  now: Date = new Date()
): { elevationDeg: number; azimuthRad: number } {
  const rad = Math.PI / 180;
  const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 0));
  const dayOfYear = Math.floor(
    (now.getTime() - startOfYear.getTime()) / 86400000
  );
  const utcHours =
    now.getUTCHours() +
    now.getUTCMinutes() / 60 +
    now.getUTCSeconds() / 3600;

  // Fractional year & declination
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma);

  const solarTimeHours = (((utcHours + lonDeg / 15) % 24) + 24) % 24;
  const hourAngle = (solarTimeHours - 12) * 15 * rad;
  const lat = latDeg * rad;

  const sinElev =
    Math.sin(lat) * Math.sin(decl) +
    Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const elevRad = Math.asin(Math.max(-1, Math.min(1, sinElev)));

  const cosAz =
    (Math.sin(decl) - Math.sin(lat) * Math.sin(elevRad)) /
    Math.max(0.0001, Math.cos(lat) * Math.cos(elevRad));
  let azRad = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (hourAngle > 0) {
    azRad = 2 * Math.PI - azRad;
  }

  return {
    elevationDeg: elevRad / rad,
    azimuthRad: azRad,
  };
}

export function computeOutdoorLuminance(
  solarElevationDeg: number,
  cloudCover: number
): number {
  // Smooth twilight ramp from -8 deg (night) to +38 deg (bright day)
  const rawSun = Math.max(0, Math.min(1, (solarElevationDeg + 8) / 46));
  const sunCurve = rawSun * rawSun * (3 - 2 * rawSun);
  // Overcast skies still retain ~38% diffuse daylight
  const clearFactor = 1 - 0.62 * Math.max(0, Math.min(1, cloudCover / 100));
  return Math.max(0, Math.min(1, sunCurve * clearFactor));
}

export function createFallbackEnvironment(): IpEnvironmentData {
  // Default to Paris (Julio Le Parc's home since 1958) using local clock
  const now = new Date();
  const lat = 48.8566;
  const lon = 2.3522;
  const { elevationDeg, azimuthRad } = computeSolarPosition(lat, lon, now);
  const cloudCover = 28;
  return {
    city: 'Local Horizon',
    country: '',
    latitude: lat,
    longitude: lon,
    windSpeedKmh: 11,
    windDirectionDeg: 225,
    cloudCover,
    temperatureC: 16,
    pressureHpa: 1015,
    solarElevationDeg: elevationDeg,
    solarAzimuthRad: azimuthRad,
    outdoorLuminance: computeOutdoorLuminance(elevationDeg, cloudCover),
    source: 'fallback',
  };
}

interface GeoResult {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
}

function createTimeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms);
    return controller.signal;
  }
  return undefined;
}

async function fetchIpGeo(): Promise<GeoResult | null> {
  // Primary: ipwho.is (HTTPS, CORS-friendly, no API key)
  try {
    const res = await fetch('https://ipwho.is/', {
      signal: createTimeoutSignal(4500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success !== false && typeof data.latitude === 'number') {
        return {
          city: data.city || 'Unknown',
          country: data.country_code || '',
          latitude: data.latitude,
          longitude: data.longitude,
        };
      }
    }
  } catch {
    // Try secondary provider
  }

  // Secondary: ipapi.co
  try {
    const res = await fetch('https://ipapi.co/json/', {
      signal: createTimeoutSignal(4500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.latitude === 'number') {
        return {
          city: data.city || 'Unknown',
          country: data.country_code || '',
          latitude: data.latitude,
          longitude: data.longitude,
        };
      }
    }
  } catch {
    // Fall back gracefully
  }

  return null;
}

export async function fetchIpEnvironment(): Promise<IpEnvironmentData> {
  const fallback = createFallbackEnvironment();
  const geo = await fetchIpGeo();
  if (!geo) return fallback;

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude.toFixed(4)}` +
      `&longitude=${geo.longitude.toFixed(4)}` +
      `&current=temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,surface_pressure`;
    const res = await fetch(url, { signal: createTimeoutSignal(5000) });
    if (!res.ok) throw new Error('Open-Meteo unavailable');
    const json = await res.json();
    const c = json.current || {};

    const windSpeedKmh = typeof c.wind_speed_10m === 'number' ? c.wind_speed_10m : 10;
    const windDirectionDeg = typeof c.wind_direction_10m === 'number' ? c.wind_direction_10m : 220;
    const cloudCover = typeof c.cloud_cover === 'number' ? c.cloud_cover : 30;
    const temperatureC = typeof c.temperature_2m === 'number' ? c.temperature_2m : 18;
    const pressureHpa = typeof c.surface_pressure === 'number' ? c.surface_pressure : 1015;

    const { elevationDeg, azimuthRad } = computeSolarPosition(
      geo.latitude,
      geo.longitude,
      new Date()
    );

    return {
      city: geo.city,
      country: geo.country,
      latitude: geo.latitude,
      longitude: geo.longitude,
      windSpeedKmh,
      windDirectionDeg,
      cloudCover,
      temperatureC,
      pressureHpa,
      solarElevationDeg: elevationDeg,
      solarAzimuthRad: azimuthRad,
      outdoorLuminance: computeOutdoorLuminance(elevationDeg, cloudCover),
      source: 'live',
    };
  } catch {
    const { elevationDeg, azimuthRad } = computeSolarPosition(
      geo.latitude,
      geo.longitude,
      new Date()
    );
    return {
      ...fallback,
      city: geo.city,
      country: geo.country,
      latitude: geo.latitude,
      longitude: geo.longitude,
      solarElevationDeg: elevationDeg,
      solarAzimuthRad: azimuthRad,
      outdoorLuminance: computeOutdoorLuminance(elevationDeg, fallback.cloudCover),
    };
  }
}
