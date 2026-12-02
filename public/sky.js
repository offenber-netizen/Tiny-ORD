// Where the sun is over O'Hare: elevation and azimuth in degrees (azimuth clockwise from north).
const rad = Math.PI / 180
export const ORD = { lat: 41.9786, lon: -87.9048 }
export function sun(ms, lat = ORD.lat, lon = ORD.lon) {
  const d = ms / 864e5 - 10957.5
  const g = (357.529 + 0.98560028 * d) * rad
  const q = 280.459 + 0.98564736 * d
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad
  const e = (23.439 - 3.6e-7 * d) * rad
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24
  const ha = (gmst * 15 + lon) * rad - ra
  const la = lat * rad
  const elev = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha))
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha))
  return { elev: elev / rad, az: (az / rad + 360) % 360 }
}
// 0 in daylight, 1 in full night; civil twilight in between.
export function darkness(ms) { return Math.max(0, Math.min(1, (4 - sun(ms).elev) / 10)) }
// Next sunrise and sunset after `ms` (minute resolution).
export function nextSunEvents(ms) {
  let rise = null, set = null, prev = sun(ms).elev
  for (let t = ms + 60e3; t < ms + 864e5 * 1.05 && !(rise && set); t += 60e3) {
    const e = sun(t).elev
    if (prev < -0.833 && e >= -0.833 && !rise) rise = t
    if (prev >= -0.833 && e < -0.833 && !set) set = t
    prev = e
  }
  return { rise, set }
}
