import { BuildingType, EnemyType, ToolType } from './types';

// Larger, more readable tactical grid (20x13 makes tiles ~40% bigger on screen)
export const GRID_COLS = 20;
export const GRID_ROWS = 13;

export const CORE_POS = { x: 10, y: 6 };
export const CORE_MAX_HP = 500;
export const CORE_POWER_OUTPUT = 60;

export const STARTING_METAL = 200;
export const STARTING_DRONES = 3;

export const ROCK_DIG_HP = 1.6;
export const VEIN_DIG_HP = 2.6;
export const ROCK_METAL_YIELD = 16;
export const VEIN_METAL_YIELD = 55;

export const PREP_TIME_SECONDS = 35;
export const VICTORY_WAVE = 12;

export interface BuildingSpec {
  type: BuildingType;
  name: string;
  shortName: string;
  hotkey: string;
  cost: number;
  maxHp: number;
  powerDelta: number;
  range: number;
  damage: number;
  fireRate: number;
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
    description: 'Porta energia nelle 4 direzioni. I Sabotatori possono tagliarlo.',
  },
  relay: {
    type: 'relay',
    name: 'Interruttore (Relay)',
    shortName: 'Relay',
    hotkey: '3',
    cost: 15,
    maxHp: 55,
    powerDelta: 0,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: true,
    conducts: true,
    description: 'Interruttore di corrente: cliccalo per accendere o spegnere un settore.',
  },
  generator: {
    type: 'generator',
    name: 'Generatore',
    shortName: 'Generatore',
    hotkey: '4',
    cost: 70,
    maxHp: 70,
    powerDelta: 40,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: false,
    conducts: true,
    description: 'Produce +40 MW extra. Fragile: tienilo al sicuro dietro le difese.',
  },
  laser: {
    type: 'laser',
    name: 'Torretta Laser',
    shortName: 'Laser',
    hotkey: '5',
    cost: 50,
    maxHp: 115,
    powerDelta: -15,
    range: 4.1,
    damage: 18,
    fireRate: 2.8,
    walkable: false,
    conducts: false,
    description: '15 MW. Fuoco rapido a bersaglio singolo. Collegala a un cavo attivo.',
  },
  tesla: {
    type: 'tesla',
    name: 'Bobina Tesla',
    shortName: 'Tesla',
    hotkey: '6',
    cost: 85,
    maxHp: 135,
    powerDelta: -35,
    range: 3.1,
    damage: 22,
    fireRate: 1.05,
    slowFactor: 0.45,
    slowDuration: 2.1,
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
    maxHp: 280,
    powerDelta: 0,
    range: 0,
    damage: 0,
    fireRate: 0,
    walkable: false,
    conducts: false,
    description: 'Blocca i nemici per creare labirinti e corridoi della morte.',
  },
};

export interface EnemySpec {
  type: EnemyType;
  name: string;
  maxHp: number;
  speed: number;
  damage: number;
  attackRate: number;
  reward: number;
  radius: number;
  color: string;
  accent: string;
}

export const ENEMY_SPECS: Record<EnemyType, EnemySpec> = {
  infiltrator: {
    type: 'infiltrator',
    name: 'Drone Infiltratore',
    maxHp: 52,
    speed: 1.85,
    damage: 11,
    attackRate: 1.15,
    reward: 14,
    radius: 0.29,
    color: '#ff4d6d',
    accent: '#ffb3c1',
  },
  saboteur: {
    type: 'saboteur',
    name: 'Sabotatore',
    maxHp: 80,
    speed: 1.55,
    damage: 20,
    attackRate: 1.3,
    reward: 22,
    radius: 0.32,
    color: '#ff9f1c',
    accent: '#ffe066',
  },
  driller: {
    type: 'driller',
    name: 'Trivellatore',
    maxHp: 260,
    speed: 0.88,
    damage: 32,
    attackRate: 0.85,
    reward: 38,
    radius: 0.39,
    color: '#d946ef',
    accent: '#f5d0fe',
  },
};

export interface ToolInfo {
  id: ToolType;
  label: string;
  hotkey: string;
  group: 'action' | 'power' | 'defense';
  cost?: number;
  powerDelta?: number;
  description: string;
}

export const TOOLBAR_TOOLS: ToolInfo[] = [
  {
    id: 'dig',
    label: 'Scava',
    hotkey: '1',
    group: 'action',
    description: 'Clicca o trascina su roccia e vene dorate per farle scavare ai droni.',
  },
  {
    id: 'cable',
    label: 'Cavo',
    hotkey: '2',
    group: 'power',
    cost: BUILDING_SPECS.cable.cost,
    description: BUILDING_SPECS.cable.description,
  },
  {
    id: 'relay',
    label: 'Relay',
    hotkey: '3',
    group: 'power',
    cost: BUILDING_SPECS.relay.cost,
    description: BUILDING_SPECS.relay.description,
  },
  {
    id: 'generator',
    label: 'Generatore',
    hotkey: '4',
    group: 'power',
    cost: BUILDING_SPECS.generator.cost,
    powerDelta: BUILDING_SPECS.generator.powerDelta,
    description: BUILDING_SPECS.generator.description,
  },
  {
    id: 'laser',
    label: 'Laser',
    hotkey: '5',
    group: 'defense',
    cost: BUILDING_SPECS.laser.cost,
    powerDelta: BUILDING_SPECS.laser.powerDelta,
    description: BUILDING_SPECS.laser.description,
  },
  {
    id: 'tesla',
    label: 'Tesla',
    hotkey: '6',
    group: 'defense',
    cost: BUILDING_SPECS.tesla.cost,
    powerDelta: BUILDING_SPECS.tesla.powerDelta,
    description: BUILDING_SPECS.tesla.description,
  },
  {
    id: 'bulkhead',
    label: 'Paratia',
    hotkey: '7',
    group: 'defense',
    cost: BUILDING_SPECS.bulkhead.cost,
    description: BUILDING_SPECS.bulkhead.description,
  },
  {
    id: 'demolish',
    label: 'Demolisci',
    hotkey: '8',
    group: 'action',
    description: 'Rimuove una struttura rimborsando il 50% del Metallo.',
  },
];

export const COLORS = {
  bg: '#0d131a',
  floorBase: '#17212c',
  floorSeam: '#213040',
  rockBase: '#25313e',
  rockHighlight: '#354556',
  rockShadow: '#10161d',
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
