export type TileType = 'rock' | 'metal_vein' | 'floor' | 'core' | 'breach';

export type BuildingType =
  | 'cable'
  | 'relay'
  | 'generator'
  | 'laser'
  | 'tesla'
  | 'bulkhead';

export type ToolType =
  | 'select'
  | 'dig'
  | 'cable'
  | 'relay'
  | 'generator'
  | 'laser'
  | 'tesla'
  | 'bulkhead'
  | 'demolish';

export type PowerState = 'powered' | 'unpowered' | 'overload' | 'broken';

export interface GridPos {
  x: number;
  y: number;
}

export interface Building {
  id: number;
  type: BuildingType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** True when cable/relay/building is destroyed to 0 HP (stays as damaged wreckage for drones to repair on cables/relays, or removed for others? Cables/relays stay cut at 0 HP so drones can repair them! Generators/towers stay disabled at 0 HP or destroyed - keeping cut cables/relays repairable makes the blackout/drone loop super satisfying!) */
  broken: boolean;
  /** For relays: true = closed (conducting), false = open (cut off) */
  relayClosed: boolean;
  /** Current power state computed by BFS */
  powerState: PowerState;
  /** Distance from power source in BFS hops */
  powerDist: number;
  /** Parent tile coordinates in BFS tree for animating energy pulses */
  powerParent: GridPos | null;
  /** Turret barrel angle in radians */
  angle: number;
  /** Fire cooldown timer in seconds */
  cooldown: number;
  /** Visual hit flash timer */
  hitFlash: number;
  /** Generator turbine rotation */
  spinAngle: number;
}

export interface Tile {
  x: number;
  y: number;
  type: TileType;
  /** Remaining dig health for rock / metal_vein */
  digHp: number;
  maxDigHp: number;
  /** Player marked this rock cell for autonomous drones to excavate */
  markedForDig: boolean;
  /** Deterministic visual seed for procedural rock texture */
  seed: number;
  /** Optional building placed on this floor tile */
  building: Building | null;
  /** Power BFS metadata for floor/core tiles */
  isPoweredNode: boolean;
}

export type EnemyType = 'infiltrator' | 'saboteur' | 'driller';

export interface Enemy {
  id: number;
  type: EnemyType;
  /** World position in tile units (e.g. 13.5, 9.5 is center of tile 13,9) */
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRate: number;
  attackCooldown: number;
  reward: number;
  radius: number;
  angle: number;
  path: GridPos[];
  pathIndex: number;
  repathTimer: number;
  slowTimer: number;
  slowFactor: number;
  hitFlash: number;
  targetBuildingKey: string | null;
  spinPhase: number;
}

export type DroneTaskType = 'idle' | 'repair' | 'dig' | 'return';

export interface Drone {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  task: DroneTaskType;
  /** The tile being repaired or dug */
  targetTile: GridPos | null;
  /** The walkable tile the drone moves to in order to work on targetTile */
  workTile: GridPos | null;
  path: GridPos[];
  pathIndex: number;
  workTimer: number;
  beamActive: boolean;
  bobPhase: number;
}

export interface LaserBeamFX {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface LightningArcFX {
  points: { x: number; y: number }[];
  life: number;
  maxLife: number;
}

export interface ParticleFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingTextFX {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface PowerNetworkSummary {
  totalSupply: number;
  totalDemand: number;
  usedPower: number;
  overloadedCount: number;
  unpoweredCount: number;
  brokenCableCount: number;
  /** Edges (parent -> child) along which cyan energy packets flow */
  flowEdges: Array<{ from: GridPos; to: GridPos; dist: number }>;
}

export interface WaveSpawnEntry {
  type: EnemyType;
  breachIndex: number;
  delay: number;
}

export interface HudSnapshot {
  metal: number;
  powerUsed: number;
  powerSupply: number;
  powerDemand: number;
  overloadedCount: number;
  brokenCableCount: number;
  coreHp: number;
  coreMaxHp: number;
  wave: number;
  waveActive: boolean;
  prepTimer: number;
  enemiesRemaining: number;
  paused: boolean;
  speed: 1 | 2;
  muted: boolean;
  activeTool: ToolType;
  dronesStatus: string;
  gameOver: boolean;
  victory: boolean;
  kills: number;
}
