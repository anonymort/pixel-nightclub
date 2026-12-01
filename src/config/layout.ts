export const PLAYER_EYE_HEIGHT = 1.68;
export const PLAYER_RADIUS = 0.38;
export const MEZZANINE_Y = 3.2;

export const PLAYER_SPAWN = { x: 0, y: 1.68, z: 14.8 } as const;

export const WORLD_BOUNDS = {
  minX: -25.4,
  maxX: 25.4,
  minZ: -17.0,
  maxZ: 28.4,
} as const;

export const LAYOUT = {
  street: {
    minX: -18,
    maxX: 18,
    minZ: 10,
    maxZ: 28.2,
    sidewalkMinZ: 10,
    sidewalkMaxZ: 16,
    asphaltMinZ: 16,
    asphaltMaxZ: 25.6,
    oppositeSidewalkMinZ: 25.6,
    oppositeSidewalkMaxZ: 28.4,
  },
  facade: {
    z: 10,
    minX: -14,
    maxX: 14,
    height: 7.5,
  },
  exteriorDoor: {
    minX: -1.2,
    maxX: 1.2,
    z: 10,
    height: 2.6,
    center: { x: 0, y: 0, z: 10 },
  },
  vestibule: {
    minX: -4,
    maxX: 4,
    minZ: 6,
    maxZ: 10,
    ceiling: 3.5,
  },
  vestibuleDoor: {
    minX: -1.2,
    maxX: 1.2,
    z: 6,
    height: 2.6,
    center: { x: 0, y: 0, z: 6 },
  },
  club: {
    minX: -14,
    maxX: 14,
    minZ: -16,
    maxZ: 6,
    ceiling: 6.5,
  },
  danceFloor: {
    minX: -5.5,
    maxX: 5.5,
    minZ: -8,
    maxZ: 2,
    center: { x: 0, y: 0, z: -3 },
  },
  djStage: {
    minX: -5.5,
    maxX: 5.5,
    minZ: -15.5,
    maxZ: -9.5,
    elevation: 1.1,
    deskZ: -11.4,
    center: { x: 0, y: 1.1, z: -12.5 },
  },
  djStairsLeft: {
    minX: -5.5,
    maxX: -3.5,
    minZ: -9.5,
    maxZ: -7.7,
  },
  djStairsRight: {
    minX: 3.5,
    maxX: 5.5,
    minZ: -9.5,
    maxZ: -7.7,
  },
  bar: {
    minX: -13.5,
    maxX: -7.5,
    minZ: -6,
    maxZ: 1.25,
    counterFrontX: -8.8,
  },
  vip: {
    minX: 7.5,
    maxX: 13.5,
    minZ: -6,
    maxZ: 1.25,
    elevation: 0.35,
    gate: { x: 7.5, y: 0, z: 0.5 },
  },
  arcadeDoor: {
    x: -14.0,
    minZ: 1.85,
    maxZ: 3.55,
    width: 1.7,
    height: 2.6,
    center: { x: -14.0, y: 0, z: 2.7 },
  },
  rubyDoor: {
    x: 14.0,
    minZ: 1.85,
    maxZ: 3.55,
    width: 1.7,
    height: 2.6,
    center: { x: 14.0, y: 0, z: 2.7 },
  },
  mezzanine: {
    y: MEZZANINE_Y,
    westStairs: {
      minX: -11.2,
      maxX: -5.2,
      minZ: 4.1,
      maxZ: 5.82,
    },
    eastStairs: {
      minX: 5.2,
      maxX: 11.2,
      minZ: 4.1,
      maxZ: 5.82,
    },
    southOverlook: {
      minX: -13.8,
      maxX: 13.8,
      minZ: 1.8,
      maxZ: 5.9,
    },
    westCutout: {
      minX: -11.1,
      maxX: -4.9,
      minZ: 4.05,
      maxZ: 5.9,
    },
    eastCutout: {
      minX: 4.9,
      maxX: 11.1,
      minZ: 4.05,
      maxZ: 5.9,
    },
    westGallery: {
      minX: -13.8,
      maxX: -8.4,
      minZ: -7.5,
      maxZ: 1.8,
    },
    eastSkyDeck: {
      minX: 8.4,
      maxX: 13.8,
      minZ: -7.5,
      maxZ: 1.8,
    },
  },
  backstage: {
    minX: 14.0,
    maxX: 22.0,
    minZ: -16.5,
    maxZ: -7.5,
    ceiling: 3.5,
  },
  restrooms: {
    minX: -21.0,
    maxX: -14.0,
    minZ: -14.5,
    maxZ: -7.0,
    ceiling: 3.4,
  },
  arcade: {
    minX: -25.0,
    maxX: -14.0,
    minZ: -6.8,
    maxZ: 5.6,
    ceiling: 3.5,
  },
  ruby: {
    minX: 14.0,
    maxX: 25.0,
    minZ: -6.8,
    maxZ: 5.6,
    ceiling: 3.5,
  },
} as const;

export function isOnMezzanineDeck(x: number, z: number): boolean {
  const m = LAYOUT.mezzanine;
  const inWestCutout =
    x >= m.westCutout.minX &&
    x <= m.westCutout.maxX &&
    z >= m.westCutout.minZ &&
    z <= m.westCutout.maxZ;
  const inEastCutout =
    x >= m.eastCutout.minX &&
    x <= m.eastCutout.maxX &&
    z >= m.eastCutout.minZ &&
    z <= m.eastCutout.maxZ;

  if (inWestCutout || inEastCutout) return false;

  const inSouth =
    x >= m.southOverlook.minX &&
    x <= m.southOverlook.maxX &&
    z >= m.southOverlook.minZ &&
    z <= m.southOverlook.maxZ;
  const inWest =
    x >= m.westGallery.minX &&
    x <= m.westGallery.maxX &&
    z >= m.westGallery.minZ &&
    z <= m.westGallery.maxZ;
  const inEast =
    x >= m.eastSkyDeck.minX &&
    x <= m.eastSkyDeck.maxX &&
    z >= m.eastSkyDeck.minZ &&
    z <= m.eastSkyDeck.maxZ;

  return inSouth || inWest || inEast;
}

export function getAcousticZone(
  x: number,
  z: number,
  y = 0
): 'exterior' | 'vestibule' | 'interior' | 'backrooms' | 'mezzanine' | 'arcade' | 'ruby' {
  if (x < LAYOUT.club.minX) {
    return z > -7.0 ? 'arcade' : 'backrooms';
  }
  if (x > LAYOUT.club.maxX) {
    return z > -7.0 ? 'ruby' : 'backrooms';
  }
  if (z >= LAYOUT.facade.z) {
    return 'exterior';
  }
  if (z >= LAYOUT.vestibule.minZ && x >= LAYOUT.vestibule.minX && x <= LAYOUT.vestibule.maxX) {
    return 'vestibule';
  }
  if (y > 2.2) {
    return 'mezzanine';
  }
  return 'interior';
}

export function isOnDanceFloor(x: number, z: number): boolean {
  return (
    x >= LAYOUT.danceFloor.minX &&
    x <= LAYOUT.danceFloor.maxX &&
    z >= LAYOUT.danceFloor.minZ &&
    z <= LAYOUT.danceFloor.maxZ
  );
}
