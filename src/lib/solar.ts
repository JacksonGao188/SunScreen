/**
 * Sunrise / sunset approximation (NOAA simplified) using manual coordinates.
 * No network or location permission is needed or requested.
 */

export interface SolarTimes {
  /** Local time of day in minutes after midnight. */
  sunrise: number;
  sunset: number;
}

export interface TwilightState {
  dayFactor: number; // 1 = full day, 0 = full night
  inTransition: boolean;
}

const toRad = (deg: number) => (deg * Math.PI) / 180;

function normalizeMinutes(minutes: number): number {
  return ((minutes % 1440) + 1440) % 1440;
}

export function solarTimes(
  date: Date,
  latitude: number,
  longitude: number,
): SolarTimes | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 89.8) return null;

  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor(
    (date.getTime() - start.getTime()) / 86_400_000,
  );
  const gamma = (2 * Math.PI * (dayOfYear - 1 + 0.5)) / 365;

  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const cosHa =
    Math.cos(toRad(90.833)) /
      (Math.cos(toRad(latitude)) * Math.cos(decl)) -
    Math.tan(toRad(latitude)) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;

  const haDeg = (Math.acos(cosHa) * 180) / Math.PI;
  const sunriseUtc = 720 - 4 * (longitude + haDeg) - eqTime;
  const sunsetUtc = 720 - 4 * (longitude - haDeg) - eqTime;
  const offset = -date.getTimezoneOffset();

  return {
    sunrise: normalizeMinutes(sunriseUtc + offset),
    sunset: normalizeMinutes(sunsetUtc + offset),
  };
}

export function nowMinutes(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/**
 * Smooth day/night factor around sunrise and sunset.
 * `transition` is the total cross-fade duration in minutes.
 */
export function twilightState(
  date: Date,
  times: SolarTimes,
  transitionMinutes: number,
): TwilightState {
  const now = nowMinutes(date);
  const transition = Math.max(0.5, transitionMinutes);
  const half = transition / 2;

  const sunriseStart = times.sunrise - half;
  const sunriseEnd = times.sunrise + half;
  const sunsetStart = times.sunset - half;
  const sunsetEnd = times.sunset + half;

  const within = (value: number, start: number, end: number) =>
    value >= start && value <= end;

  if (within(now, sunriseStart, sunriseEnd)) {
    return {
      dayFactor: (now - sunriseStart) / transition,
      inTransition: true,
    };
  }
  if (within(now, sunsetStart, sunsetEnd)) {
    return {
      dayFactor: 1 - (now - sunsetStart) / transition,
      inTransition: true,
    };
  }
  const isDay =
    times.sunrise < times.sunset
      ? now > times.sunrise && now < times.sunset
      : now > times.sunrise || now < times.sunset;
  return { dayFactor: isDay ? 1 : 0, inTransition: false };
}
