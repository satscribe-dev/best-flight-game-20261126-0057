// Nusantara Sky Courier — game configuration.
// One clear job: every tunable number, mission definition and palette lives here,
// so the rest of the game reads constants instead of magic numbers.

export const GAME_NAME = 'Nusantara Sky Courier';
export const GAME_TAGLINE = 'Kurir udara antar pulau — terbang, antar, mendarat.';

export const WORLD = {
  seed: 20261126,
  size: 4200, // world spans -2100..2100 m on x and z
  seaLevel: 0,
  gravity: 9.81,
  maxSpeed: 92, // m/s at full throttle, clean
  cruiseSpeed: 55,
  stallSpeedClean: 30,
  stallSpeedFlaps: 23,
  maxLandingSpeed: 38,
  fuelCapacity: 100,
  fuelBurnPerSecond: 0.55, // at full throttle
  hullMax: 100,
};

export const CAMERA = {
  chaseDistance: 20,
  chaseHeight: 6,
  chaseLookAhead: 30,
  cockpitEyeForward: 2.2,
  cockpitEyeUp: 1.1,
  fovDegrees: 62,
  smoothing: 0.12,
};

export const COLORS = {
  skyTop: '#1d4e89',
  skyMid: '#7fb2dd',
  skyHorizon: '#ffd9a0',
  sunCore: '#fff3c4',
  seaDeep: '#0b4d6e',
  seaShallow: '#2fa08c',
  sand: '#e8d29a',
  grassLow: '#5da24a',
  grassHigh: '#3e7d3a',
  rock: '#8a7f74',
  snow: '#f4f7fa',
  runwayDark: '#2e3138',
  runwayMark: '#f5f2e8',
  ringGold: '#ffc93c',
  ringPassed: '#7ee081',
  hudAmber: '#ffb703',
  hudGreen: '#8affc1',
  hudRed: '#ff5d5d',
  hudWhite: '#f8fafc',
  panelBg: 'rgba(8, 20, 36, 0.78)',
};

// Islands: gaussian hills on a flat sea floor. The home island (index 0) holds
// the main runway; the other islands hold short airstrips or drop zones.
export const ISLANDS = [
  { x: 0, z: 0, radius: 620, height: 46, name: 'Pulau Landasan' },
  { x: -1150, z: -750, radius: 520, height: 150, peak: 70, name: 'Pulau Merapi' },
  { x: 1250, z: -620, radius: 470, height: 95, name: 'Pulau Kelapa' },
  { x: 1050, z: 1050, radius: 560, height: 120, name: 'Pulau Karang' },
  { x: -1250, z: 950, radius: 430, height: 70, name: 'Pulau Pasir' },
  { x: 220, z: -1450, radius: 380, height: 88, name: 'Pulau Kabut' },
  { x: -1500, z: 250, radius: 300, height: 60, name: 'Pulau Kecil' },
  { x: 1500, z: -1500, radius: 320, height: 110, name: 'Pulau Batu' },
];

// The main runway: a flat strip on the home island, heading east (90 deg).
export const RUNWAY = {
  centerX: 40,
  centerZ: 0,
  headingDegrees: 90,
  length: 420,
  width: 26,
  name: 'Landasan Utama — Pulau Landasan',
};

// Short airstrips on other islands (for the Island Hop mission).
export const STRIPS = [
  { island: 2, headingDegrees: 30, length: 260, width: 20, name: 'Kelapa Strip' },
  { island: 3, headingDegrees: 140, length: 280, width: 20, name: 'Karang Strip' },
  { island: 4, headingDegrees: 200, length: 240, width: 20, name: 'Pasir Strip' },
];

// Golden rings for the Ring Run mission (x, y altitude, z).
export const RINGS = [
  { x: 320, y: 90, z: -80, r: 26 },
  { x: 700, y: 130, z: -260, r: 26 },
  { x: 950, y: 170, z: -520, r: 24 },
  { x: 1150, y: 150, z: -620, r: 26 },
  { x: 900, y: 110, z: 250, r: 26 },
  { x: 1050, y: 160, z: 800, r: 24 },
  { x: 600, y: 120, z: 1050, r: 26 },
  { x: 180, y: 90, z: 700, r: 26 },
];

// Parcel drop zones for the Parcel Drop mission (fly low through the zone).
export const DROP_ZONES = [
  { x: 1250, y: 45, z: -620, r: 55, island: 'Pulau Kelapa' },
  { x: 1050, y: 45, z: 1050, r: 55, island: 'Pulau Karang' },
  { x: -1250, y: 45, z: 950, r: 55, island: 'Pulau Pasir' },
];

export const MISSIONS = [
  {
    id: 'ring-run',
    key: '1',
    name: 'Ring Run',
    goal: 'Terbang melewati 8 ring emas berurutan secepat mungkin.',
    briefing: 'Lepas landas dari Landasan Utama, kejar ring emas satu per satu. Tiap ring +100 poin. Bonus waktu kalau finis cepat. Jaga bahan bakar.',
    pointsPerRing: 100,
  },
  {
    id: 'parcel-drop',
    key: '2',
    name: 'Parcel Drop',
    goal: 'Antar 3 paket ke tiga pulau, lalu mendarat kembali di rumah.',
    briefing: 'Bawa 3 paket ke Pulau Kelapa, Pulau Karang, dan Pulau Pasir. Terbang rendah menembus zona kirim (di bawah 60 m) untuk menjatuhkan paket. +250 per paket. Pulang dan mendarat untuk bonus.',
    pointsPerParcel: 250,
  },
  {
    id: 'island-hop',
    key: '3',
    name: 'Island Hop',
    goal: 'Mendarat di 3 landasan pulau, lalu pulang ke Landasan Utama.',
    briefing: 'Mendarat mulus di Kelapa Strip, Karang Strip, lalu Pasir Strip. Pendaratan dinilai: pelan, lurus, dan roda menyentuh duluan. +300 per pendaratan sempurna.',
    pointsPerLanding: 300,
  },
];

export const SCORING = {
  ring: 100,
  parcel: 250,
  landingPerfect: 300,
  landingGood: 150,
  landingRough: 50,
  returnHomeBonus: 200,
  timeBonusPerSecond: 5,
  ringRunParSeconds: 150,
};
