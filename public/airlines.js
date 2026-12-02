// Airlines seen at O'Hare: ICAO prefix → name, IATA code, radio callsign and a simple top-down livery.
// body: fuselage top, belly: wing/lower tone, tail: fin, stripe: optional cheatline, eng: engine nacelles.
const W = '#f3f5f7'
export const AIRLINES = {
  UAL: { name: 'United Airlines', iata: 'UA', call: 'United', body: W, wing: '#9aa3ad', tail: '#0a2a66', stripe: '#1b4fb0', eng: '#0a2a66', hub: true },
  AAL: { name: 'American Airlines', iata: 'AA', call: 'American', body: '#cdd3d9', wing: '#9ba3ab', tail: '#0078d2', tail2: '#c30019', eng: '#c3c9cf', hub: true },
  SKW: { name: 'SkyWest Airlines', iata: 'OO', call: 'Skywest', body: W, wing: '#9aa3ad', tail: '#0a2a66', eng: '#c5cbd1', regional: true },
  ENY: { name: 'Envoy Air', iata: 'MQ', call: 'Envoy', body: '#cdd3d9', wing: '#9ba3ab', tail: '#0078d2', tail2: '#c30019', eng: '#c3c9cf', regional: true },
  RPA: { name: 'Republic Airways', iata: 'YX', call: 'Brickyard', body: W, wing: '#9aa3ad', tail: '#0a2a66', eng: '#d0d5da', regional: true },
  ASH: { name: 'Mesa Airlines', iata: 'YV', call: 'Air Shuttle', body: W, wing: '#9aa3ad', tail: '#0a2a66', eng: '#d0d5da', regional: true },
  GJS: { name: 'GoJet Airlines', iata: 'G7', call: 'Lindbergh', body: W, wing: '#9aa3ad', tail: '#0a2a66', eng: '#d0d5da', regional: true },
  JIA: { name: 'PSA Airlines', iata: 'OH', call: 'Bluestreak', body: '#cdd3d9', wing: '#9ba3ab', tail: '#0078d2', tail2: '#c30019', eng: '#c3c9cf', regional: true },
  PDT: { name: 'Piedmont Airlines', iata: 'PT', call: 'Piedmont', body: '#cdd3d9', wing: '#9ba3ab', tail: '#0078d2', tail2: '#c30019', eng: '#c3c9cf', regional: true },
  AWI: { name: 'Air Wisconsin', iata: 'ZW', call: 'Wisconsin', body: W, wing: '#9aa3ad', tail: '#0a2a66', eng: '#d0d5da', regional: true },
  EDV: { name: 'Endeavor Air', iata: '9E', call: 'Endeavor', body: W, wing: '#9aa3ad', tail: '#b5172f', tail2: '#0b2a55', eng: '#d0d5da', regional: true },
  DAL: { name: 'Delta Air Lines', iata: 'DL', call: 'Delta', body: W, wing: '#9aa3ad', tail: '#b5172f', tail2: '#0b2a55', eng: '#0b2a55' },
  SWA: { name: 'Southwest Airlines', iata: 'WN', call: 'Southwest', body: '#304cb2', wing: '#8d96a3', tail: '#304cb2', tail2: '#e31837', stripe: '#ffbf27', eng: '#c8cdd2' },
  NKS: { name: 'Spirit Airlines', iata: 'NK', call: 'Spirit Wings', body: '#ffe600', wing: '#a9a596', tail: '#ffe600', eng: '#1d1d1b' },
  FFT: { name: 'Frontier Airlines', iata: 'F9', call: 'Frontier Flight', body: W, wing: '#9aa3ad', tail: '#0f7a3d', stripe: '#0f7a3d', eng: '#0f7a3d' },
  JBU: { name: 'JetBlue', iata: 'B6', call: 'JetBlue', body: W, wing: '#9aa3ad', tail: '#0c2b5e', tail2: '#2b6fd6', eng: '#0c2b5e' },
  ASA: { name: 'Alaska Airlines', iata: 'AS', call: 'Alaska', body: W, wing: '#9aa3ad', tail: '#01426a', tail2: '#48c3b1', eng: '#01426a' },
  AAY: { name: 'Allegiant Air', iata: 'G4', call: 'Allegiant', body: W, wing: '#9aa3ad', tail: '#003da5', tail2: '#f5a800', eng: '#d0d5da' },
  SCX: { name: 'Sun Country', iata: 'SY', call: 'Sun Country', body: W, wing: '#9aa3ad', tail: '#f47b20', tail2: '#0d2c54', eng: '#0d2c54' },
  MXY: { name: 'Breeze Airways', iata: 'MX', call: 'Moxy', body: W, wing: '#9aa3ad', tail: '#0a2240', tail2: '#68c8f0', eng: '#0a2240' },
  ACA: { name: 'Air Canada', iata: 'AC', call: 'Air Canada', body: W, wing: '#9aa3ad', tail: '#111', tail2: '#d22630', eng: '#111', intl: true },
  JZA: { name: 'Air Canada Express', iata: 'QK', call: 'Jazz', body: W, wing: '#9aa3ad', tail: '#111', tail2: '#d22630', eng: '#d0d5da', intl: true, regional: true },
  WJA: { name: 'WestJet', iata: 'WS', call: 'Westjet', body: W, wing: '#9aa3ad', tail: '#00a8b5', tail2: '#0b3a68', eng: '#0b3a68', intl: true },
  ROU: { name: 'Air Canada Rouge', iata: 'RV', call: 'Rouge', body: W, wing: '#9aa3ad', tail: '#b5001e', eng: '#b5001e', intl: true },
  AMX: { name: 'Aeroméxico', iata: 'AM', call: 'Aeromexico', body: W, wing: '#9aa3ad', tail: '#0b2343', eng: '#0b2343', intl: true },
  VOI: { name: 'Volaris', iata: 'Y4', call: 'Volaris', body: W, wing: '#9aa3ad', tail: '#a12885', tail2: '#16a1d9', eng: '#a12885', intl: true },
  VIV: { name: 'Viva Aerobus', iata: 'VB', call: 'Aeroenlaces', body: W, wing: '#9aa3ad', tail: '#00a650', eng: '#00a650', intl: true },
  CMP: { name: 'Copa Airlines', iata: 'CM', call: 'Copa', body: W, wing: '#9aa3ad', tail: '#0a2f6b', tail2: '#c1a364', eng: '#0a2f6b', intl: true },
  AVA: { name: 'Avianca', iata: 'AV', call: 'Avianca', body: W, wing: '#9aa3ad', tail: '#d6001c', eng: '#d6001c', intl: true },
  BAW: { name: 'British Airways', iata: 'BA', call: 'Speedbird', body: W, wing: '#9aa3ad', tail: '#0b2a62', tail2: '#d0112b', belly: '#0b2a62', eng: '#0b2a62', intl: true },
  VIR: { name: 'Virgin Atlantic', iata: 'VS', call: 'Virgin', body: W, wing: '#9aa3ad', tail: '#d40e14', tail2: '#5a1e4b', eng: '#d40e14', intl: true },
  AFR: { name: 'Air France', iata: 'AF', call: 'Airfrans', body: W, wing: '#9aa3ad', tail: '#002157', tail2: '#ed1c24', eng: '#d0d5da', intl: true },
  KLM: { name: 'KLM', iata: 'KL', call: 'KLM', body: '#00a1de', wing: '#8d96a3', tail: '#00a1de', eng: '#d0d5da', intl: true },
  DLH: { name: 'Lufthansa', iata: 'LH', call: 'Lufthansa', body: W, wing: '#9aa3ad', tail: '#05164d', tail2: '#ffad00', eng: '#05164d', intl: true },
  SWR: { name: 'Swiss', iata: 'LX', call: 'Swiss', body: W, wing: '#9aa3ad', tail: '#e30613', eng: '#d0d5da', intl: true },
  AUA: { name: 'Austrian', iata: 'OS', call: 'Austrian', body: W, wing: '#9aa3ad', tail: '#e30613', eng: '#d0d5da', intl: true },
  EIN: { name: 'Aer Lingus', iata: 'EI', call: 'Shamrock', body: W, wing: '#9aa3ad', tail: '#00856f', tail2: '#6dc5b5', eng: '#00856f', intl: true },
  IBE: { name: 'Iberia', iata: 'IB', call: 'Iberia', body: W, wing: '#9aa3ad', tail: '#d7192d', tail2: '#ffc72c', eng: '#d0d5da', intl: true },
  TAP: { name: 'TAP Air Portugal', iata: 'TP', call: 'Air Portugal', body: W, wing: '#9aa3ad', tail: '#00a650', tail2: '#e2001a', eng: '#d0d5da', intl: true },
  SAS: { name: 'SAS', iata: 'SK', call: 'Scandinavian', body: W, wing: '#9aa3ad', tail: '#000b5f', eng: '#000b5f', intl: true },
  FIN: { name: 'Finnair', iata: 'AY', call: 'Finnair', body: W, wing: '#9aa3ad', tail: '#0b1560', eng: '#d0d5da', intl: true },
  ICE: { name: 'Icelandair', iata: 'FI', call: 'Iceair', body: W, wing: '#9aa3ad', tail: '#1b3b7a', tail2: '#f3c300', eng: '#1b3b7a', intl: true },
  LOT: { name: 'LOT Polish Airlines', iata: 'LO', call: 'Pollot', body: W, wing: '#9aa3ad', tail: '#11387f', eng: '#11387f', intl: true },
  THY: { name: 'Turkish Airlines', iata: 'TK', call: 'Turkish', body: W, wing: '#9aa3ad', tail: '#c70a0c', eng: '#d0d5da', intl: true },
  UAE: { name: 'Emirates', iata: 'EK', call: 'Emirates', body: W, wing: '#9aa3ad', tail: '#d71921', tail2: '#0b8a3e', eng: '#c9b37a', intl: true },
  QTR: { name: 'Qatar Airways', iata: 'QR', call: 'Qatari', body: W, wing: '#9aa3ad', tail: '#5c0632', eng: '#5c0632', intl: true },
  ETD: { name: 'Etihad', iata: 'EY', call: 'Etihad', body: '#eee3cf', wing: '#9aa3ad', tail: '#a07a3c', eng: '#bfa16a', intl: true },
  RJA: { name: 'Royal Jordanian', iata: 'RJ', call: 'Jordanian', body: W, wing: '#9aa3ad', tail: '#2b1e18', tail2: '#b8925a', eng: '#2b1e18', intl: true },
  ELY: { name: 'El Al', iata: 'LY', call: 'Elal', body: W, wing: '#9aa3ad', tail: '#0b2c6b', eng: '#d0d5da', intl: true },
  AIC: { name: 'Air India', iata: 'AI', call: 'Air India', body: W, wing: '#9aa3ad', tail: '#da0e29', tail2: '#7a1426', eng: '#d0d5da', intl: true },
  JAL: { name: 'Japan Airlines', iata: 'JL', call: 'Japan Air', body: W, wing: '#9aa3ad', tail: W, tail2: '#cc0000', eng: '#d0d5da', intl: true },
  ANA: { name: 'All Nippon Airways', iata: 'NH', call: 'All Nippon', body: W, wing: '#9aa3ad', tail: '#13448f', tail2: '#00a1e4', eng: '#13448f', intl: true },
  KAL: { name: 'Korean Air', iata: 'KE', call: 'Korean Air', body: '#8fc9ec', wing: '#8d96a3', tail: W, tail2: '#00256c', eng: '#d0d5da', intl: true },
  AAR: { name: 'Asiana', iata: 'OZ', call: 'Asiana', body: W, wing: '#9aa3ad', tail: '#c0272d', tail2: '#f2b31b', eng: '#d0d5da', intl: true },
  CPA: { name: 'Cathay Pacific', iata: 'CX', call: 'Cathay', body: W, wing: '#9aa3ad', tail: '#005d63', eng: '#9aa3ad', intl: true },
  EVA: { name: 'EVA Air', iata: 'BR', call: 'Eva', body: W, wing: '#9aa3ad', tail: '#00703c', tail2: '#f39200', eng: '#00703c', intl: true },
  CCA: { name: 'Air China', iata: 'CA', call: 'Air China', body: W, wing: '#9aa3ad', tail: '#d1131a', eng: '#d0d5da', intl: true },
  CES: { name: 'China Eastern', iata: 'MU', call: 'China Eastern', body: W, wing: '#9aa3ad', tail: '#d6001c', tail2: '#0b2c6b', eng: '#d0d5da', intl: true },
  FDX: { name: 'FedEx', iata: 'FX', call: 'FedEx', body: '#4d148c', wing: '#9aa3ad', tail: '#4d148c', tail2: '#ff6600', eng: '#d0d5da', cargo: true },
  UPS: { name: 'UPS Airlines', iata: '5X', call: 'UPS', body: '#5b3a1e', wing: '#8d8a83', tail: '#3b2314', tail2: '#ffb500', eng: '#3b2314', cargo: true },
  GTI: { name: 'Atlas Air', iata: '5Y', call: 'Giant', body: W, wing: '#9aa3ad', tail: '#003b71', eng: '#d0d5da', cargo: true },
  ABX: { name: 'ABX Air', iata: 'GB', call: 'Abex', body: W, wing: '#9aa3ad', tail: '#1b2f5b', eng: '#d0d5da', cargo: true },
  ATN: { name: 'Air Transport Intl', iata: '8C', call: 'Air Transport', body: W, wing: '#9aa3ad', tail: '#1b2f5b', eng: '#d0d5da', cargo: true },
  CLX: { name: 'Cargolux', iata: 'CV', call: 'Cargolux', body: W, wing: '#9aa3ad', tail: '#e30613', tail2: '#0b2c6b', eng: '#d0d5da', cargo: true, intl: true },
  CKS: { name: 'Kalitta Air', iata: 'K4', call: 'Connie', body: W, wing: '#9aa3ad', tail: '#a4262c', eng: '#d0d5da', cargo: true },
  ABW: { name: 'AirBridgeCargo', iata: 'RU', call: 'Airbridge Cargo', body: W, wing: '#9aa3ad', tail: '#0d3d8b', eng: '#d0d5da', cargo: true, intl: true },
  CAL: { name: 'China Airlines', iata: 'CI', call: 'Dynasty', body: W, wing: '#9aa3ad', tail: '#e8a3b8', tail2: '#16315f', eng: '#16315f', intl: true },
  QXE: { name: 'Horizon Air', iata: 'QX', call: 'Horizon', body: W, wing: '#9aa3ad', tail: '#01426a', eng: '#d0d5da', regional: true },
  EJA: { name: 'NetJets', iata: '1I', call: 'Execjet', body: W, wing: '#9aa3ad', tail: '#2b2b2b', eng: '#2b2b2b', bizjet: true },
  LXJ: { name: 'Flexjet', iata: '', call: 'Flexjet', body: W, wing: '#9aa3ad', tail: '#1d1d1d', eng: '#d0d5da', bizjet: true },
}
export const GENERIC = { name: 'Private / other', iata: '', call: '', body: '#eef0f2', wing: '#a6adb4', tail: '#7b8590', eng: '#b5bcc3' }
const BY_IATA = Object.fromEntries(Object.entries(AIRLINES).map(([k, v]) => [v.iata, k]))

export function airlineOf(callsign) {
  const m = /^([A-Z]{3})\d/.exec(callsign || '')
  return m && AIRLINES[m[1]] ? m[1] : null
}
export function liveryOf(callsign) { const k = airlineOf(callsign); return k ? AIRLINES[k] : GENERIC }
// "UA 210" / "ua210" → "UAL210"
export function iataToIcao(q) {
  const m = /^([A-Z0-9]{2})\s*(\d{1,4}[A-Z]?)$/.exec(q.toUpperCase().trim())
  return m && BY_IATA[m[1]] ? BY_IATA[m[1]] + m[2] : null
}
export function spoken(callsign) {
  const k = airlineOf(callsign)
  if (!k) return callsign || 'Unknown'
  return AIRLINES[k].call + ' ' + callsign.slice(3)
}
export function flightNumber(callsign) {
  const k = airlineOf(callsign)
  return k && AIRLINES[k].iata ? AIRLINES[k].iata + ' ' + callsign.slice(3) : callsign
}

// ---- Aircraft shapes by ICAO type ----
// len/span in metres; eng: number of engines; mount: 'wing' | 'tail' | 'prop'; sweep: wing sweep factor.
const SHAPES = {
  quad: { len: 70, span: 66, eng: 4, mount: 'wing', sweep: 1, body: 6.4 },
  wide: { len: 64, span: 61, eng: 2, mount: 'wing', sweep: 1, body: 6 },
  mid: { len: 55, span: 50, eng: 2, mount: 'wing', sweep: .95, body: 5.2 },
  narrow: { len: 38, span: 35, eng: 2, mount: 'wing', sweep: .9, body: 3.9 },
  long: { len: 45, span: 36, eng: 2, mount: 'wing', sweep: .9, body: 3.9 },
  a220: { len: 36, span: 35, eng: 2, mount: 'wing', sweep: .85, body: 3.5 },
  regional: { len: 31, span: 26, eng: 2, mount: 'wing', sweep: .8, body: 3 },
  crj: { len: 33, span: 24, eng: 2, mount: 'tail', sweep: .8, body: 2.8 },
  erj: { len: 29, span: 20, eng: 2, mount: 'tail', sweep: .7, body: 2.4 },
  turboprop: { len: 32, span: 28, eng: 2, mount: 'prop', sweep: 0, body: 2.8 },
  bizjet: { len: 20, span: 19, eng: 2, mount: 'tail', sweep: .8, body: 2.2 },
  ga: { len: 8.5, span: 11, eng: 1, mount: 'nose', sweep: 0, body: 1.3 },
  heli: { len: 13, span: 12, eng: 0, mount: 'rotor', sweep: 0, body: 2 },
}
const TYPE_CLASS = {
  A388: 'quad', B744: 'quad', B748: 'quad', B74F: 'quad', A346: 'quad', A343: 'quad', AN12: 'quad', C17: 'wide',
  B77W: 'wide', B77L: 'wide', B772: 'wide', B773: 'wide', B779: 'wide', A35K: 'wide', A359: 'wide', B78X: 'wide', B789: 'wide',
  A333: 'wide', A332: 'wide', A339: 'wide', A338: 'wide', MD11: 'wide', B788: 'mid', B763: 'mid', B764: 'mid', B762: 'mid', A306: 'mid', A30B: 'mid', A310: 'mid',
  B752: 'long', B753: 'long', A321: 'long', A21N: 'long', B739: 'long', B39M: 'long', B3XM: 'long',
  A319: 'narrow', A320: 'narrow', A20N: 'narrow', A19N: 'narrow', B737: 'narrow', B738: 'narrow', B38M: 'narrow', B37M: 'narrow', B736: 'narrow', B712: 'narrow', MD88: 'narrow', MD90: 'narrow',
  BCS1: 'a220', BCS3: 'a220', E190: 'regional', E195: 'regional', E290: 'regional', E295: 'regional', E170: 'regional', E75L: 'regional', E75S: 'regional',
  CRJ2: 'crj', CRJ7: 'crj', CRJ9: 'crj', CRJX: 'crj', E145: 'erj', E45X: 'erj', E135: 'erj',
  DH8D: 'turboprop', DH8C: 'turboprop', AT76: 'turboprop', AT75: 'turboprop', AT72: 'turboprop', SF34: 'turboprop', B190: 'ga', PC12: 'ga', C208: 'ga',
  GLF4: 'bizjet', GLF5: 'bizjet', GLF6: 'bizjet', GL5T: 'bizjet', GL7T: 'bizjet', GLEX: 'bizjet', CL35: 'bizjet', CL30: 'bizjet', CL60: 'bizjet', C68A: 'bizjet', C700: 'bizjet',
  C56X: 'bizjet', C560: 'bizjet', C680: 'bizjet', C750: 'bizjet', C25A: 'bizjet', C25B: 'bizjet', C25C: 'bizjet', E55P: 'bizjet', E545: 'bizjet', E550: 'bizjet', LJ45: 'bizjet',
  LJ60: 'bizjet', LJ75: 'bizjet', F2TH: 'bizjet', FA50: 'bizjet', FA7X: 'bizjet', FA8X: 'bizjet', F900: 'bizjet', H25B: 'bizjet', PC24: 'bizjet', HDJT: 'bizjet', E50P: 'bizjet', BE40: 'bizjet',
  C172: 'ga', C182: 'ga', C152: 'ga', P28A: 'ga', SR22: 'ga', SR20: 'ga', BE36: 'ga', BE58: 'ga', DA40: 'ga', DA42: 'ga', C210: 'ga', M20P: 'ga', PA46: 'ga', TBM9: 'ga', TBM7: 'ga', BE20: 'ga',
  EC35: 'heli', EC45: 'heli', A109: 'heli', B407: 'heli', AS50: 'heli', R44: 'heli', S76: 'heli', EC30: 'heli', B06: 'heli',
}
export const RARE_TYPES = new Set(['A388', 'B744', 'B748', 'B74F', 'A346', 'A343', 'AN12', 'C17', 'MD11', 'B779', 'A35K', 'B762', 'A306', 'A310', 'B712', 'MD88', 'C5M', 'AN24'])
// Real dimensions per type: [length m, span m, fuselage diameter m, engine fan-case diameter m, features]
// tip: wingtip style; hump/deck2: 747 upper deck / A380 double deck; bogie: wheels per main gear leg;
// tailEngine: MD-11 centre engine; nose: 'pointed' (737/757 family) or 'smooth' (787)
const B737 = { tip: 'blended', nose: 'pointed', bogie: 2 }, MAX = { tip: 'split', nose: 'pointed', bogie: 2 }
const NEO = { tip: 'sharklet', bogie: 2 }, CEO = { tip: 'fence', bogie: 2 }
const TYPE_DIMS = {
  A319: [33.8, 35.8, 3.95, 2.0, CEO], A320: [37.6, 35.8, 3.95, 2.0, CEO], A321: [44.5, 35.8, 3.95, 2.0, NEO],
  A19N: [33.8, 35.8, 3.95, 2.3, NEO], A20N: [37.6, 35.8, 3.95, 2.3, NEO], A21N: [44.5, 35.8, 3.95, 2.3, NEO],
  BCS1: [35.0, 35.1, 3.7, 2.05, { tip: 'raked', bogie: 2 }], BCS3: [38.7, 35.1, 3.7, 2.05, { tip: 'raked', bogie: 2 }],
  B736: [31.2, 35.8, 3.76, 1.85, B737], B737: [33.6, 35.8, 3.76, 1.85, B737], B738: [39.5, 35.8, 3.76, 1.85, B737], B739: [42.1, 35.8, 3.76, 1.85, B737],
  B37M: [35.6, 35.9, 3.76, 2.05, MAX], B38M: [39.5, 35.9, 3.76, 2.05, MAX], B39M: [42.2, 35.9, 3.76, 2.05, MAX], B3XM: [43.8, 35.9, 3.76, 2.05, MAX],
  B752: [47.3, 38.1, 3.76, 2.3, { tip: 'blended', nose: 'pointed', bogie: 4 }], B753: [54.4, 38.1, 3.76, 2.3, { tip: 'blended', nose: 'pointed', bogie: 4 }],
  B762: [48.5, 47.6, 5.03, 2.7, { tip: 'none', bogie: 4 }], B763: [54.9, 47.6, 5.03, 2.7, { tip: 'blended', bogie: 4 }], B764: [61.4, 51.9, 5.03, 2.7, { tip: 'raked', bogie: 4 }],
  B772: [63.7, 60.9, 6.2, 3.2, { tip: 'none', bogie: 6 }], B77L: [63.7, 64.8, 6.2, 3.45, { tip: 'raked', bogie: 6 }], B77W: [73.9, 64.8, 6.2, 3.45, { tip: 'raked', bogie: 6 }],
  B779: [76.7, 71.8, 6.2, 3.6, { tip: 'folding', bogie: 6 }],
  B788: [56.7, 60.1, 5.77, 2.9, { tip: 'raked', nose: 'smooth', bogie: 4 }], B789: [62.8, 60.1, 5.77, 2.9, { tip: 'raked', nose: 'smooth', bogie: 4 }], B78X: [68.3, 60.1, 5.77, 2.9, { tip: 'raked', nose: 'smooth', bogie: 4 }],
  A332: [58.8, 60.3, 5.64, 2.7, { tip: 'airbus', bogie: 4 }], A333: [63.7, 60.3, 5.64, 2.7, { tip: 'airbus', bogie: 4 }], A339: [63.7, 64.0, 5.64, 3.0, { tip: 'sharklet', bogie: 4 }],
  A359: [66.8, 64.75, 5.96, 3.0, { tip: 'curved', nose: 'smooth', bogie: 4 }], A35K: [73.8, 64.75, 5.96, 3.0, { tip: 'curved', nose: 'smooth', bogie: 6 }],
  A388: [72.7, 79.8, 7.14, 3.0, { tip: 'fence', deck2: true, bogie: 6 }],
  B744: [70.7, 64.4, 6.5, 2.7, { tip: 'blended', hump: .25, bogie: 4 }], B74F: [70.7, 64.4, 6.5, 2.7, { tip: 'blended', hump: .22, bogie: 4 }], B748: [76.3, 68.4, 6.5, 2.9, { tip: 'raked', hump: .3, bogie: 4 }],
  MD11: [61.6, 51.7, 6.0, 2.7, { tip: 'blended', tailEngine: true, bogie: 4 }],
  E170: [29.9, 26.0, 3.0, 1.45, { tip: 'blended', bogie: 2 }], E75L: [31.7, 26.0, 3.0, 1.45, { tip: 'blended', bogie: 2 }], E75S: [31.7, 26.0, 3.0, 1.45, { tip: 'blended', bogie: 2 }],
  E190: [36.2, 28.7, 3.0, 1.6, { tip: 'blended', bogie: 2 }], E195: [38.7, 28.7, 3.0, 1.6, { tip: 'blended', bogie: 2 }],
  E290: [36.2, 33.7, 3.0, 2.0, { tip: 'raked', bogie: 2 }], E295: [41.5, 35.1, 3.0, 2.0, { tip: 'raked', bogie: 2 }],
  CRJ2: [26.8, 21.2, 2.7, 1.3, { tip: 'blended', bogie: 2 }], CRJ7: [32.5, 23.2, 2.7, 1.4, { tip: 'blended', bogie: 2 }], CRJ9: [36.2, 24.9, 2.7, 1.4, { tip: 'blended', bogie: 2 }], CRJX: [39.1, 26.2, 2.7, 1.4, { tip: 'blended', bogie: 2 }],
  E135: [26.3, 20.0, 2.28, 1.2, { tip: 'none', bogie: 2 }], E145: [29.9, 20.0, 2.28, 1.2, { tip: 'none', bogie: 2 }], E45X: [29.9, 21.0, 2.28, 1.2, { tip: 'none', bogie: 2 }],
  DH8D: [32.8, 28.4, 2.7, 1.3, { tip: 'none', bogie: 2 }], AT76: [27.2, 27.1, 2.6, 1.2, { tip: 'none', bogie: 2 }], AT72: [27.2, 27.1, 2.6, 1.2, { tip: 'none', bogie: 2 }],
}
export function shapeOf(type, cat) {
  const c = TYPE_CLASS[type]
  let base
  if (c) base = { cls: c, ...SHAPES[c] }
  else if (cat === 'A7') base = { cls: 'heli', ...SHAPES.heli }
  else if (cat === 'A5') base = { cls: 'wide', ...SHAPES.wide }
  else if (cat === 'A4') base = { cls: 'long', ...SHAPES.long }
  else if (cat === 'A1') base = { cls: 'ga', ...SHAPES.ga }
  else if (cat === 'A2') base = { cls: 'bizjet', ...SHAPES.bizjet }
  else base = { cls: 'narrow', ...SHAPES.narrow }
  const d = TYPE_DIMS[type]
  if (!d) return { ...base, key: base.cls, feat: {} }
  const [len, span, body, engD, feat] = d
  return { ...base, key: type, len, span, body, engD, feat, eng: ['A388', 'B744', 'B74F', 'B748'].includes(type) ? 4 : feat.tailEngine ? 3 : base.eng }
}

// Draws a top-down aircraft centred at 0,0 pointing up (-y), in metres. `ctx` already scaled.
export function drawAircraft(ctx, shape, liv, opts = {}) {
  const { len, span, body: bw, eng, mount, sweep } = shape
  const L = len / 2, S = span / 2
  const rotor = opts.rotor || 0
  ctx.lineJoin = 'round'
  if (mount === 'rotor') {
    ctx.fillStyle = liv.body; ctx.beginPath(); ctx.ellipse(0, -1, bw / 2 + .6, L * .32, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = liv.tail; ctx.fillRect(-.35, 0, .7, L * .55)
    ctx.strokeStyle = 'rgb(40 45 50 / .55)'; ctx.lineWidth = .5
    for (let i = 0; i < 2; i++) { const a = rotor + i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * S, Math.sin(a) * S - 1); ctx.lineTo(-Math.cos(a) * S, -Math.sin(a) * S - 1); ctx.stroke() }
    return
  }
  const wingRoot = -L * .02, sw = sweep * S * .45, chord = Math.max(bw * 1.25, len * .13)
  // wings
  ctx.fillStyle = liv.wing
  ctx.beginPath()
  ctx.moveTo(-bw * .45, wingRoot - chord * .55)
  ctx.lineTo(-S, wingRoot + sw - chord * .12)
  ctx.lineTo(-S, wingRoot + sw + chord * .1)
  ctx.lineTo(-bw * .45, wingRoot + chord * .45)
  ctx.lineTo(bw * .45, wingRoot + chord * .45)
  ctx.lineTo(S, wingRoot + sw + chord * .1)
  ctx.lineTo(S, wingRoot + sw - chord * .12)
  ctx.lineTo(bw * .45, wingRoot - chord * .55)
  ctx.closePath(); if (opts.line) { ctx.strokeStyle = opts.lineColor; ctx.lineWidth = opts.line; ctx.stroke() } ctx.fill()
  // tailplane
  const ht = S * (mount === 'tail' ? .36 : .34), tailY = L * .82
  ctx.beginPath()
  ctx.moveTo(-bw * .3, tailY - chord * .32); ctx.lineTo(-ht, tailY + sweep * ht * .35); ctx.lineTo(-ht, tailY + sweep * ht * .35 + chord * .18)
  ctx.lineTo(0, L * .98); ctx.lineTo(ht, tailY + sweep * ht * .35 + chord * .18); ctx.lineTo(ht, tailY + sweep * ht * .35); ctx.lineTo(bw * .3, tailY - chord * .32)
  ctx.closePath(); ctx.fill()
  // engines
  ctx.fillStyle = liv.eng
  const engW = Math.max(bw * .42, 1.1), engL = Math.max(len * .1, 2.2)
  if (mount === 'wing') {
    const spots = eng === 4 ? [.36, .66] : [.36]
    for (const f of spots) for (const s of [-1, 1]) {
      const x = s * S * f, y = wingRoot + sw * f - chord * .55 - engL * .25
      ctx.beginPath(); ctx.roundRect(x - engW / 2, y, engW, engL, engW / 2); ctx.fill()
    }
  } else if (mount === 'prop') {
    for (const s of [-1, 1]) {
      const x = s * S * .33; ctx.beginPath(); ctx.roundRect(x - engW / 2, wingRoot - chord * .9, engW, chord * 1.5, engW / 2); ctx.fill()
      ctx.strokeStyle = 'rgb(30 30 30 / .35)'; ctx.lineWidth = .35; ctx.beginPath(); ctx.moveTo(x - S * .14, wingRoot - chord * .95); ctx.lineTo(x + S * .14, wingRoot - chord * .95); ctx.stroke()
    }
  } else if (mount === 'tail') {
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(s * (bw * .5 + engW * .55) - engW / 2, L * .42, engW, engL * 1.1, engW / 2); ctx.fill() }
  }
  // fuselage
  ctx.fillStyle = liv.body
  ctx.beginPath()
  ctx.moveTo(0, -L)
  ctx.bezierCurveTo(bw * .5, -L, bw * .5, -L + bw * 1.2, bw * .5, -L + bw * 1.9)
  ctx.lineTo(bw * .5, L * .6)
  ctx.quadraticCurveTo(bw * .42, L * .98, 0, L)
  ctx.quadraticCurveTo(-bw * .42, L * .98, -bw * .5, L * .6)
  ctx.lineTo(-bw * .5, -L + bw * 1.9)
  ctx.bezierCurveTo(-bw * .5, -L + bw * 1.2, -bw * .5, -L, 0, -L)
  if (opts.line) { ctx.strokeStyle = opts.lineColor; ctx.lineWidth = opts.line; ctx.stroke() }
  ctx.fill()
  if (liv.stripe) { ctx.fillStyle = liv.stripe; ctx.fillRect(-bw * .08, -L + bw * 2, bw * .16, L * 1.4) }
  // tail fin seen from above (thin strip) + livery colour block towards the tail
  ctx.fillStyle = liv.tail
  ctx.beginPath(); ctx.moveTo(-bw * .17, L * .5); ctx.lineTo(bw * .17, L * .5); ctx.lineTo(bw * .1, L * .99); ctx.lineTo(-bw * .1, L * .99); ctx.closePath(); ctx.fill()
  if (liv.tail2) { ctx.fillStyle = liv.tail2; ctx.fillRect(-bw * .12, L * .72, bw * .24, L * .12) }
  // cockpit windows
  ctx.fillStyle = 'rgb(20 30 45 / .75)'
  ctx.beginPath(); ctx.ellipse(0, -L + bw * .75, bw * .3, bw * .18, 0, 0, Math.PI * 2); ctx.fill()
}

// Friendly names for common ICAO type codes
export const TYPE_NAMES = {
  A319: 'Airbus A319', A320: 'Airbus A320', A20N: 'Airbus A320neo', A321: 'Airbus A321', A21N: 'Airbus A321neo', BCS3: 'Airbus A220-300', BCS1: 'Airbus A220-100',
  A332: 'Airbus A330-200', A333: 'Airbus A330-300', A339: 'Airbus A330-900neo', A359: 'Airbus A350-900', A35K: 'Airbus A350-1000', A388: 'Airbus A380',
  B737: 'Boeing 737-700', B738: 'Boeing 737-800', B739: 'Boeing 737-900', B38M: 'Boeing 737 MAX 8', B39M: 'Boeing 737 MAX 9', B752: 'Boeing 757-200', B753: 'Boeing 757-300',
  B763: 'Boeing 767-300', B764: 'Boeing 767-400', B772: 'Boeing 777-200', B77L: 'Boeing 777-200LR/F', B77W: 'Boeing 777-300ER', B788: 'Boeing 787-8', B789: 'Boeing 787-9', B78X: 'Boeing 787-10',
  B744: 'Boeing 747-400', B748: 'Boeing 747-8', MD11: 'McDonnell Douglas MD-11', E75L: 'Embraer 175', E170: 'Embraer 170', E145: 'Embraer 145', E190: 'Embraer 190',
  CRJ2: 'Bombardier CRJ200', CRJ7: 'Bombardier CRJ700', CRJ9: 'Bombardier CRJ900', DH8D: 'De Havilland Dash 8-400',
}
export const icaoOfIata = iata => BY_IATA[iata] || null
// regional operators that fly under a mainline brand's flight numbers
export const PARENTS = { SKW: ['UA', 'AA', 'DL'], ENY: ['AA'], RPA: ['UA', 'AA', 'DL'], ASH: ['UA'], GJS: ['UA'], JIA: ['AA'], PDT: ['AA'], EDV: ['DL'], AWI: ['UA'], JZA: ['AC'], QXE: ['AS'] }
