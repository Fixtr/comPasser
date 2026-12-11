// Shared by the generation prompt (city sunset per day) and the client gap fill (no parks after dark).
const RAD = Math.PI / 180;

// Local clock minutes of sunset at a stop (NOAA sunrise equation, within a few minutes); null without a time zone
// or on a day the sun does not set.
export function sunsetMinutes(date, { lat, lng } = {}, timeZone) {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  if (!timeZone || ![y, m, d, lat, lng].every(Number.isFinite)) return null;
  const solarNoon = Math.ceil(Date.UTC(y, m - 1, d) / 86400000 + 2440587.5 - 2451545 + 0.0008) - lng / 360;
  const anomaly = (357.5291 + 0.98560028 * solarNoon) % 360;
  const centre = 1.9148 * Math.sin(anomaly * RAD) + 0.02 * Math.sin(2 * anomaly * RAD) + 0.0003 * Math.sin(3 * anomaly * RAD);
  const longitude = (anomaly + centre + 282.9372) % 360;
  const transit = 2451545 + solarNoon + 0.0053 * Math.sin(anomaly * RAD) - 0.0069 * Math.sin(2 * longitude * RAD);
  const declination = Math.asin(Math.sin(longitude * RAD) * Math.sin(23.4397 * RAD));
  const cosHour = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(declination)) / (Math.cos(lat * RAD) * Math.cos(declination));
  if (Math.abs(cosHour) > 1) return null;
  const sunset = new Date((transit + Math.acos(cosHour) / RAD / 360 - 2440587.5) * 86400000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(sunset).map(part => [part.type, part.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}
