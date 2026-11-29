import { BuildingType, EnemyType, ToolType } from './types';

export const GRID_COLS = 26;
export const GRID_ROWS = 18;

export const CORE_POS = { x: 13, y: 9 };
export const CORE_MAX_HP = 500;
export const CORE_POWER_OUTPUT = 60;

export const STARTING_METAL = 160;
export const STARTING_DRONES = 3;

export const ROCK_DIG_HP = 2.0;
export const VEIN_DIG_HP = 3.2;
export const ROCK_METAL_YIELD = 14;
export const VEIN_METAL_YIELD = 50;

export const PREP_TIME_SECONDS = 22;
export const VICTORY_WAVE = 12;

export interface BuildingSpec {
  type: BuildingType;
  name: string;
  shortName: string;
  hotkey: string;
  cost: number;
  maxHp: number;
  /** Positive = produces MW, Negative = consumes MW */
  powerDelta: number;
  range: number; // in tiles
  damage: number;
  fireRate: number; // shots per second
  slowFactor?: number;
  slowDuration?: number;
  maxTargets?: number;
  walkable: boolean;
  conducts: boolean;
  description: string;
}

export const BUILDING_SPECS: Record<BuildingType, BuildingSpec> = {
  cable: {
    type: 'cable',
    name: 'Cavo Elettrico',
    shortName: 'Cavo',
    hotkey: '2',
    cost: 5,
    maxHp: 35,
    powerDelta: 0,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: true,
    conducts: true,
    description: 'Trasporta energia (4 direzioni). Tagliabile dai Sabotatori.',
  },
  relay: {
    type: 'relay',
    name: 'Interruttore (Relay)',
    shortName: 'Relay',
    hotkey: '3',
    cost: 15,
    maxHp: 50,
    powerDelta: 0,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: true,
    conducts: true,
    description: 'Clicca per accendere/spegnere il flusso di corrente.',
  },
  generator: {
    type: 'generator',
    name: 'Generatore',
    shortName: 'Generatore',
    hotkey: '4',
    cost: 70,
    maxHp: 65,
    powerDelta: 40,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: false,
    conducts: true,
    description: 'Produce +40 MW extra. Fragile: proteggilo!',
  },
  laser: {
    type: 'laser',
    name: 'Torretta Laser',
    shortName: 'Laser',
    hotkey: '5',
    cost: 50,
    maxHp: 110,
    powerDelta: -15,
    range: 4.3,
    damage: 16,
    fireRate: 2.8,
    walkable: false,
    conducts: false,
    description: '15 MW. Fuoco rapido a bersaglio singolo, medio raggio.',
  },
  tesla: {
    type: 'tesla',
    name: 'Bobina Tesla',
    shortName: 'Tesla',
    hotkey: '6',
    cost: 85,
    maxHp: 130,
    powerDelta: -35,
    range: 3.2,
    damage: 20,
    fireRate: 1.05,
    slowFactor: 0.45,
    slowDuration: 2.0,
    maxTargets: 4,
    walkable: false,
    conducts: false,
    description: '35 MW. Scarica ad area (fino a 4 nemici) con rallentamento.',
  },
  bulkhead: {
    type: 'bulkhead',
    name: 'Paratia Corazzata',
    shortName: 'Paratia',
    hotkey: '7',
    cost: 20,
    maxHp: 260,
    powerDelta: 0,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: false,
    conducts: false,
    description: 'Blocca i nemici per creare labirinti. Vulnerabile ai Trivellatori.',
  },
};

export interface EnemySpec {
  type: EnemyType;
  name: string;
  maxHp: number;
  speed: number; // tiles per second
  damage: number;
  attackRate: number; // attacks per second
  reward: number;
  radius: number; // in tile units
  color: string;
  accent: string;
}

export const ENEMY_SPECS: Record<EnemyType, EnemySpec> = {
  infiltrator: {
    type: 'infiltrator',
    name: 'Drone Infiltratore',
    maxHp: 58,
    speed: 2.15,
    damage: 12,
    attackRate: 1.2,
    reward: 12,
    radius: 0.28,
    color: '#ff4d6d',
    accent: '#ffb3c1',
  },
  saboteur: {
    type: 'saboteur',
    name: 'Sabotatore',
    maxHp: 85,
    speed: 1.75,
    damage: 22,
    attackRate: 1.4,
    reward: 20,
    radius: 0.31,
    color: '#ff9f1c',
    accent: '#ffe066',
  },
  driller: {
    type: 'driller',
    name: 'Trivellatore',
    maxHp: 280,
    speed: 0.95,
    damage: 34,
    attackRate: 0.9,
    reward: 35,
    radius: 0.38,
    color: '#d946ef',
    accent: '#f5d0fe',
  },
};

export interface ToolInfo {
  id: ToolType;
  label: string;
  hotkey: string;
  cost?: number;
  powerDelta?: number;
  description: string;
}

export const TOOLBAR_TOOLS: ToolInfo[] = [
  {
    id: 'dig',
    label: 'Scava',
    hotkey: '1',
    description: 'Clicca/trascina sulla roccia per marcarla ai droni operai.',
  },
  {
    id: 'cable',
    label: 'Cavo',
    hotkey: '2',
    cost: BUILDING_SPECS.cable.cost,
    description: BUILDING_SPECS.cable.description,
  },
  {
    id: 'relay',
    label: 'Relay',
    hotkey: '3',
    cost: BUILDING_SPECS.relay.cost,
    description: BUILDING_SPECS.relay.description,
  },
  {
    id: 'generator',
    label: 'Generatore',
    hotkey: '4',
    cost: BUILDING_SPECS.generator.cost,
    powerDelta: BUILDING_SPECS.generator.powerDelta,
    description: BUILDING_SPECS.generator.description,
  },
  {
    id: 'laser',
    label: 'Laser',
    hotkey: '5',
    cost: BUILDING_SPECS.laser.cost,
    powerDelta: BUILDING_SPECS.laser.powerDelta,
    description: BUILDING_SPECS.laser.description,
  },
  {
    id: 'tesla',
    label: 'Tesla',
    hotkey: '6',
    cost: BUILDING_SPECS.tesla.cost,
    powerDelta: BUILDING_SPECS.tesla.powerDelta,
    description: BUILDING_SPECS.tesla.description,
  },
  {
    id: 'bulkhead',
    label: 'Paratia',
    hotkey: '7',
    cost: BUILDING_SPECS.bulkhead.cost,
    description: BUILDING_SPECS.bulkhead.description,
  },
  {
    id: 'demolish',
    label: 'Demolisci',
    hotkey: '8',
    description: 'Rimuove una struttura e rimborsa il 50% del Metallo.',
  },
];

export const COLORS = {
  bg: '#0f1419',
  floorBase: '#161e27',
  floorSeam: '#1e2936',
  rockBase: '#232c35',
  rockHighlight: '#2d3844',
  rockShadow: '#131920',
  veinGold: '#ffab00',
  veinGlow: '#ff6d00',
  powerActive: '#00e5ff',
  powerCore: '#38f6ff',
  powerOff: '#475569',
  overload: '#ff3d5a',
  warning: '#ffab00',
  breach: '#ff3d5a',
  drone: '#38bdf8',
  bulkhead: '#64748b',
};
