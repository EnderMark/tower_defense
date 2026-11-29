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

export type TutorialStep =
  | 'dig'
  | 'cable'
  | 'laser'
  | 'launch'
  | 'done';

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
  broken: boolean;
  relayClosed: boolean;
  powerState: PowerState;
  powerDist: number;
  powerParent: GridPos | null;
  angle: number;
  cooldown: number;
  hitFlash: number;
  spinAngle: number;
}

export interface Tile {
  x: number;
  y: number;
  type: TileType;
  digHp: number;
  maxDigHp: number;
  markedForDig: boolean;
  seed: number;
  building: Building | null;
  isPoweredNode: boolean;
}

export type EnemyType = 'infiltrator' | 'saboteur' | 'driller';

export interface Enemy {
  id: number;
  type: EnemyType;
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
  targetTile: GridPos | null;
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
  waitingFirstWave: boolean;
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
  tutorialStep: TutorialStep;
  tutorialProgress: string;
  tutorialCompletedCount: number;
  hoverInfo: string;
  zoomPercent: number;
  markedDigCount: number;
}
