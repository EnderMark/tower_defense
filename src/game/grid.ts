import {
  BUILDING_SPECS,
  CORE_POS,
  GRID_COLS,
  GRID_ROWS,
  ROCK_DIG_HP,
  VEIN_DIG_HP,
} from './constants';
import { Building, BuildingType, GridPos, Tile, TileType } from './types';

export const BREACH_POSITIONS: GridPos[] = [
  { x: 0, y: 9 },   // West tunnel
  { x: 18, y: 0 },  // North-East tunnel
  { x: 25, y: 12 }, // East-South tunnel
];

export const ORTHO_DIRS: GridPos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRID_COLS && y >= 0 && y < GRID_ROWS;
}

/** Simple deterministic hash for procedural tile textures */
function hashSeed(x: number, y: number, salt: number): number {
  let n = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export class GameGrid {
  public readonly cols = GRID_COLS;
  public readonly rows = GRID_ROWS;
  public tiles: Tile[][] = [];
  public breaches: GridPos[] = [];
  private nextBuildingId = 1;

  constructor(mapSeed = Date.now() & 0xffff) {
    this.generateMap(mapSeed);
  }

  public generateMap(mapSeed: number): void {
    this.tiles = [];
    this.breaches = BREACH_POSITIONS.map((b) => ({ ...b }));
    this.nextBuildingId = 1;

    for (let y = 0; y < this.rows; y++) {
      const row: Tile[] = [];
      for (let x = 0; x < this.cols; x++) {
        const seed = hashSeed(x, y, mapSeed);
        row.push({
          x,
          y,
          type: 'rock',
          digHp: ROCK_DIG_HP,
          maxDigHp: ROCK_DIG_HP,
          markedForDig: false,
          seed,
          building: null,
          isPoweredNode: false,
        });
      }
      this.tiles.push(row);
    }

    // 1. Carve central bunker chamber around the Core (5x5)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = CORE_POS.x + dx;
        const ty = CORE_POS.y + dy;
        if (inBounds(tx, ty)) {
          this.setTileType(tx, ty, 'floor');
        }
      }
    }

    // Place Core at center
    this.setTileType(CORE_POS.x, CORE_POS.y, 'core');

    // 2. Carve narrow initial tunnels from each Breach to the Core chamber
    // West tunnel: (0,9) -> (6,9) -> (6,7) -> (11,7) -> (11,9)
    this.carvePolyline([
      { x: 0, y: 9 },
      { x: 5, y: 9 },
      { x: 5, y: 7 },
      { x: 11, y: 7 },
      { x: 11, y: 9 },
    ]);

    // North-East tunnel: (18,0) -> (18,4) -> (15,4) -> (15,7)
    this.carvePolyline([
      { x: 18, y: 0 },
      { x: 18, y: 4 },
      { x: 15, y: 4 },
      { x: 15, y: 7 },
    ]);

    // East-South tunnel: (25,12) -> (20,12) -> (20,10) -> (15,10)
    this.carvePolyline([
      { x: 25, y: 12 },
      { x: 20, y: 12 },
      { x: 20, y: 10 },
      { x: 15, y: 10 },
    ]);

    // Mark the 3 breaches
    for (const b of this.breaches) {
      this.setTileType(b.x, b.y, 'breach');
    }

    // 3. Place rich Metal Vein clusters in strategic pockets around the bunker
    const veinCenters: GridPos[] = [
      { x: 9, y: 4 },
      { x: 14, y: 14 },
      { x: 8, y: 13 },
      { x: 22, y: 5 },
      { x: 4, y: 3 },
      { x: 22, y: 15 },
      { x: 4, y: 15 },
      { x: 13, y: 2 },
    ];

    for (const center of veinCenters) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tx = center.x + dx;
          const ty = center.y + dy;
          if (!inBounds(tx, ty)) continue;
          const tile = this.tiles[ty][tx];
          if (tile.type !== 'rock') continue;
          const dist = Math.abs(dx) + Math.abs(dy);
          const chance = dist === 0 ? 1 : dist === 1 ? 0.55 : 0.2;
          if (hashSeed(tx, ty, mapSeed + 77) < chance) {
            this.setTileType(tx, ty, 'metal_vein');
          }
        }
      }
    }

    // 4. Starter infrastructure: 2 cables from Core to give immediate visual clarity of the power grid
    this.placeBuilding(CORE_POS.x - 1, CORE_POS.y, 'cable');
    this.placeBuilding(CORE_POS.x + 1, CORE_POS.y, 'cable');
  }

  private carvePolyline(points: GridPos[]): void {
    for (let i = 0; i < points.length - 1; i++) {
      let { x, y } = points[i];
      const target = points[i + 1];
      this.setTileType(x, y, 'floor');
      while (x !== target.x || y !== target.y) {
        if (x < target.x) x++;
        else if (x > target.x) x--;
        else if (y < target.y) y++;
        else if (y > target.y) y--;
        if (inBounds(x, y)) {
          this.setTileType(x, y, 'floor');
        }
      }
    }
  }

  public setTileType(x: number, y: number, type: TileType): void {
    const t = this.tiles[y][x];
    t.type = type;
    t.markedForDig = false;
    if (type === 'rock') {
      t.digHp = ROCK_DIG_HP;
      t.maxDigHp = ROCK_DIG_HP;
    } else if (type === 'metal_vein') {
      t.digHp = VEIN_DIG_HP;
      t.maxDigHp = VEIN_DIG_HP;
    } else {
      t.digHp = 0;
      t.maxDigHp = 0;
    }
  }

  public getTile(x: number, y: number): Tile | null {
    if (!inBounds(x, y)) return null;
    return this.tiles[y][x];
  }

  public isSolidRock(x: number, y: number): boolean {
    const t = this.getTile(x, y);
    if (!t) return true;
    return t.type === 'rock' || t.type === 'metal_vein';
  }

  public isWalkableForDrone(x: number, y: number): boolean {
    const t = this.getTile(x, y);
    if (!t) return false;
    if (t.type === 'rock' || t.type === 'metal_vein') return false;
    if (t.building && !BUILDING_SPECS[t.building.type].walkable) {
      // Drones can still pass around bulkheads/towers, but not through solid structures
      return false;
    }
    return true;
  }

  public canPlaceBuilding(x: number, y: number, type: BuildingType): boolean {
    const t = this.getTile(x, y);
    if (!t) return false;
    if (t.type !== 'floor') return false;
    if (t.building) {
      // Allow replacing a cable with a relay directly for convenience
      if (t.building.type === 'cable' && type === 'relay') {
        return true;
      }
      return false;
    }
    // Prevent placing directly on breach neighbors? No, allow tactical defense, just not on breach/core
    return true;
  }

  public placeBuilding(x: number, y: number, type: BuildingType): Building | null {
    if (!this.canPlaceBuilding(x, y, type)) return null;
    const spec = BUILDING_SPECS[type];
    const b: Building = {
      id: this.nextBuildingId++,
      type,
      x,
      y,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      broken: false,
      relayClosed: true,
      powerState: 'unpowered',
      powerDist: Infinity,
      powerParent: null,
      angle: 0,
      cooldown: 0,
      hitFlash: 0,
      spinAngle: 0,
    };
    this.tiles[y][x].building = b;
    return b;
  }

  public removeBuilding(x: number, y: number): Building | null {
    const t = this.getTile(x, y);
    if (!t || !t.building) return null;
    const removed = t.building;
    t.building = null;
    return removed;
  }

  public getAllBuildings(): Building[] {
    const list: Building[] = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const b = this.tiles[y][x].building;
        if (b) list.push(b);
      }
    }
    return list;
  }
}
