import {
  BUILDING_SPECS,
  COLORS,
  CORE_POS,
  ENEMY_SPECS,
  ROCK_METAL_YIELD,
  VEIN_METAL_YIELD,
} from './constants';
import { SoundEngine } from './audio';
import { GameGrid, tileKey } from './grid';
import { findBestWorkTile, findDronePath, findEnemyPath } from './pathfinding';
import {
  Building,
  Drone,
  Enemy,
  EnemyType,
  FloatingTextFX,
  GridPos,
  LaserBeamFX,
  LightningArcFX,
  ParticleFX,
  WaveSpawnEntry,
} from './types';

export interface EntityContext {
  grid: GameGrid;
  enemies: Enemy[];
  drones: Drone[];
  lasers: LaserBeamFX[];
  arcs: LightningArcFX[];
  particles: ParticleFX[];
  floatingTexts: FloatingTextFX[];
  sound: SoundEngine;
  addMetal: (amount: number, x?: number, y?: number, label?: string) => void;
  damageCore: (amount: number) => void;
  markPowerDirty: () => void;
  onEnemyKilled: () => void;
  triggerShake: (amount: number) => void;
}

export function spawnParticles(
  list: ParticleFX[],
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 2.2,
  size = 2.4,
  life = 0.45
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.35 + Math.random() * 0.85);
    list.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      size: size * (0.6 + Math.random() * 0.7),
      color,
      life: life * (0.6 + Math.random() * 0.6),
      maxLife: life,
    });
  }
}

export function createJaggedArc(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments = 6
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const jitter = (Math.random() - 0.5) * Math.min(0.45, len * 0.22);
    pts.push({
      x: x1 + dx * t + nx * jitter,
      y: y1 + dy * t + ny * jitter,
    });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}

/**
 * 100% deterministic progressive wave schedule across the 3 breaches.
 * Every run has identical enemy compositions, breach assignments, and timings.
 */
export function buildWaveSchedule(wave: number, breachCount: number): WaveSpawnEntry[] {
  const entries: WaveSpawnEntry[] = [];
  const curated: Record<number, { enemies: EnemyType[]; breaches: number; interval: number }> = {
    1: { enemies: ['infiltrator', 'infiltrator', 'infiltrator', 'infiltrator'], breaches: 1, interval: 1.75 },
    2: { enemies: ['infiltrator', 'infiltrator', 'saboteur', 'infiltrator', 'infiltrator', 'saboteur'], breaches: 2, interval: 1.45 },
    3: { enemies: ['infiltrator', 'saboteur', 'driller', 'infiltrator', 'infiltrator', 'saboteur', 'infiltrator'], breaches: 2, interval: 1.3 },
    4: { enemies: ['infiltrator', 'infiltrator', 'saboteur', 'driller', 'infiltrator', 'saboteur', 'infiltrator', 'driller', 'infiltrator'], breaches: 3, interval: 1.2 },
    5: { enemies: ['saboteur', 'infiltrator', 'driller', 'infiltrator', 'saboteur', 'infiltrator', 'driller', 'saboteur', 'infiltrator', 'infiltrator'], breaches: 3, interval: 1.1 },
    6: { enemies: ['driller', 'infiltrator', 'saboteur', 'infiltrator', 'driller', 'saboteur', 'infiltrator', 'infiltrator', 'driller', 'saboteur', 'infiltrator', 'infiltrator'], breaches: 3, interval: 1.0 },
  };

  if (curated[wave]) {
    const def = curated[wave];
    const activeBreaches = Math.min(def.breaches, breachCount);
    def.enemies.forEach((type, i) => {
      entries.push({
        type,
        breachIndex: i % activeBreaches,
        delay: 0.5 + i * def.interval,
      });
    });
    return entries;
  }

  // Deterministic formula for Waves 7..12 and Endless (13+)
  const totalCount = 10 + Math.floor(wave * 1.8);
  const interval = Math.max(0.48, 1.15 - wave * 0.045);
  const pattern: EnemyType[] = [
    'infiltrator',
    'saboteur',
    'infiltrator',
    'driller',
    'saboteur',
    'infiltrator',
    'driller',
  ];

  for (let i = 0; i < totalCount; i++) {
    const type = pattern[(i + wave) % pattern.length];
    entries.push({
      type,
      breachIndex: i % breachCount,
      delay: 0.5 + i * interval,
    });
  }

  return entries;
}

let nextEnemyId = 1;

export function createEnemy(
  type: EnemyType,
  spawnTile: GridPos,
  wave: number
): Enemy {
  const spec = ENEMY_SPECS[type];
  // Scale HP moderately with wave number
  const hpScale = 1 + (wave - 1) * 0.14;
  const maxHp = Math.round(spec.maxHp * hpScale);
  return {
    id: nextEnemyId++,
    type,
    x: spawnTile.x + 0.5,
    y: spawnTile.y + 0.5,
    hp: maxHp,
    maxHp,
    speed: spec.speed,
    damage: spec.damage,
    attackRate: spec.attackRate,
    attackCooldown: 0,
    reward: spec.reward,
    radius: spec.radius,
    angle: 0,
    path: [],
    pathIndex: 0,
    repathTimer: 0,
    slowTimer: 0,
    slowFactor: 1,
    hitFlash: 0,
    targetBuildingKey: null,
    spinPhase: Math.random() * Math.PI * 2,
  };
}

export function createInitialDrones(count: number): Drone[] {
  const drones: Drone[] = [];
  const offsets: GridPos[] = [
    { x: -1, y: -1 },
    { x: 1, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 1 },
    { x: 1, y: 1 },
  ];
  for (let i = 0; i < count; i++) {
    const off = offsets[i % offsets.length];
    drones.push({
      id: i + 1,
      x: CORE_POS.x + off.x + 0.5,
      y: CORE_POS.y + off.y + 0.5,
      angle: 0,
      speed: 3.4,
      task: 'idle',
      targetTile: null,
      workTile: null,
      path: [],
      pathIndex: 0,
      workTimer: 0,
      beamActive: false,
      bobPhase: i * 2.1,
    });
  }
  return drones;
}

/**
 * Updates autonomous Worker Drones:
 * Priority 1: Repair broken or damaged cables, relays, generators, towers, bulkheads.
 * Priority 2: Excavate rock / metal veins marked by the player.
 * Priority 3: Return to standby orbit near Core.
 */
export function updateDrones(ctx: EntityContext, dt: number): void {
  const { grid, drones } = ctx;

  // Collect tiles currently reserved by active drones
  const reserved = new Set<string>();
  for (const d of drones) {
    if (d.targetTile && (d.task === 'repair' || d.task === 'dig')) {
      reserved.add(tileKey(d.targetTile.x, d.targetTile.y));
    }
  }

  for (const drone of drones) {
    drone.bobPhase += dt * 4.5;
    drone.beamActive = false;

    // Validate current task
    if (drone.task === 'repair' && drone.targetTile) {
      const t = grid.getTile(drone.targetTile.x, drone.targetTile.y);
      if (!t || !t.building || (!t.building.broken && t.building.hp >= t.building.maxHp)) {
        reserved.delete(tileKey(drone.targetTile.x, drone.targetTile.y));
        drone.task = 'idle';
        drone.targetTile = null;
        drone.workTile = null;
        drone.path = [];
      }
    } else if (drone.task === 'dig' && drone.targetTile) {
      const t = grid.getTile(drone.targetTile.x, drone.targetTile.y);
      if (!t || !t.markedForDig || (t.type !== 'rock' && t.type !== 'metal_vein')) {
        reserved.delete(tileKey(drone.targetTile.x, drone.targetTile.y));
        drone.task = 'idle';
        drone.targetTile = null;
        drone.workTile = null;
        drone.path = [];
      }
    }

    // Interrupt 'dig' or 'return' or 'idle' if an urgent repair exists (Priority 1)
    if (drone.task !== 'repair') {
      const repairTarget = findNearestRepairTarget(grid, drone, reserved);
      if (repairTarget) {
        if (drone.targetTile) {
          reserved.delete(tileKey(drone.targetTile.x, drone.targetTile.y));
        }
        drone.task = 'repair';
        drone.targetTile = repairTarget.target;
        drone.workTile = repairTarget.workTile;
        drone.path = repairTarget.path;
        drone.pathIndex = 0;
        reserved.add(tileKey(repairTarget.target.x, repairTarget.target.y));
      }
    }

    // If idle or returning, check for marked dig tasks (Priority 2)
    if (drone.task === 'idle' || drone.task === 'return') {
      const digTarget = findNearestDigTarget(grid, drone, reserved);
      if (digTarget) {
        drone.task = 'dig';
        drone.targetTile = digTarget.target;
        drone.workTile = digTarget.workTile;
        drone.path = digTarget.path;
        drone.pathIndex = 0;
        reserved.add(tileKey(digTarget.target.x, digTarget.target.y));
      }
    }

    // Priority 3: Return near Core if idle and far away
    if (drone.task === 'idle') {
      const distCore = Math.hypot(drone.x - (CORE_POS.x + 0.5), drone.y - (CORE_POS.y + 0.5));
      if (distCore > 2.3) {
        const standby = pickCoreStandbyTile(grid, drone.id);
        const start = { x: Math.floor(drone.x), y: Math.floor(drone.y) };
        const path = findDronePath(grid, start, standby);
        if (path.length > 0) {
          drone.task = 'return';
          drone.workTile = standby;
          drone.path = path;
          drone.pathIndex = 0;
        }
      }
    }

    // Follow path if not yet at workTile
    if (drone.pathIndex < drone.path.length) {
      const wp = drone.path[drone.pathIndex];
      const wx = wp.x + 0.5;
      const wy = wp.y + 0.5;
      const dx = wx - drone.x;
      const dy = wy - drone.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.08) {
        drone.x = wx;
        drone.y = wy;
        drone.pathIndex++;
      } else {
        const step = Math.min(dist, drone.speed * dt);
        drone.x += (dx / dist) * step;
        drone.y += (dy / dist) * step;
        drone.angle = Math.atan2(dy, dx);
      }
      continue;
    }

    // Reached destination
    if (drone.task === 'return') {
      drone.task = 'idle';
      drone.workTile = null;
      drone.path = [];
      continue;
    }

    if (drone.task === 'repair' && drone.targetTile) {
      const tile = grid.getTile(drone.targetTile.x, drone.targetTile.y);
      const b = tile?.building;
      if (!b) {
        drone.task = 'idle';
        continue;
      }
      drone.angle = Math.atan2(
        drone.targetTile.y + 0.5 - drone.y,
        drone.targetTile.x + 0.5 - drone.x
      );
      drone.beamActive = true;
      const repairRate = 42; // HP per second
      b.hp = Math.min(b.maxHp, b.hp + repairRate * dt);

      if (Math.random() < dt * 10) {
        spawnParticles(
          ctx.particles,
          b.x + 0.5,
          b.y + 0.5,
          COLORS.powerActive,
          1,
          1.4,
          2,
          0.25
        );
      }

      if (b.hp >= b.maxHp) {
        const wasBroken = b.broken;
        b.broken = false;
        b.hp = b.maxHp;
        ctx.sound.playRepair();
        if (wasBroken) {
          ctx.markPowerDirty();
          ctx.floatingTexts.push({
            x: b.x + 0.5,
            y: b.y + 0.2,
            text: 'RIPARATO',
            color: COLORS.powerActive,
            life: 0.9,
            maxLife: 0.9,
          });
        }
        reserved.delete(tileKey(drone.targetTile.x, drone.targetTile.y));
        drone.task = 'idle';
        drone.targetTile = null;
        drone.workTile = null;
      }
    } else if (drone.task === 'dig' && drone.targetTile) {
      const tile = grid.getTile(drone.targetTile.x, drone.targetTile.y);
      if (!tile || (tile.type !== 'rock' && tile.type !== 'metal_vein')) {
        drone.task = 'idle';
        continue;
      }
      drone.angle = Math.atan2(
        drone.targetTile.y + 0.5 - drone.y,
        drone.targetTile.x + 0.5 - drone.x
      );
      drone.beamActive = true;
      tile.digHp -= dt * 1.45;

      if (Math.random() < dt * 12) {
        spawnParticles(
          ctx.particles,
          tile.x + 0.5,
          tile.y + 0.5,
          tile.type === 'metal_vein' ? COLORS.veinGold : '#94a3b8',
          1,
          1.6,
          2.2,
          0.3
        );
      }

      if (tile.digHp <= 0) {
        const isVein = tile.type === 'metal_vein';
        const reward = isVein ? VEIN_METAL_YIELD : ROCK_METAL_YIELD;
        grid.setTileType(tile.x, tile.y, 'floor');
        ctx.sound.playDig();
        spawnParticles(
          ctx.particles,
          tile.x + 0.5,
          tile.y + 0.5,
          isVein ? COLORS.veinGold : '#64748b',
          10,
          2.4,
          2.6,
          0.45
        );
        ctx.addMetal(reward, tile.x + 0.5, tile.y + 0.3, `+${reward} M`);
        reserved.delete(tileKey(drone.targetTile.x, drone.targetTile.y));
        drone.task = 'idle';
        drone.targetTile = null;
        drone.workTile = null;
      }
    }
  }
}

function pickCoreStandbyTile(grid: GameGrid, droneId: number): GridPos {
  const spots: GridPos[] = [
    { x: CORE_POS.x - 1, y: CORE_POS.y - 1 },
    { x: CORE_POS.x + 1, y: CORE_POS.y - 1 },
    { x: CORE_POS.x - 1, y: CORE_POS.y + 1 },
    { x: CORE_POS.x + 1, y: CORE_POS.y + 1 },
  ];
  const preferred = spots[droneId % spots.length];
  if (grid.isWalkableForDrone(preferred.x, preferred.y)) return preferred;
  for (const s of spots) {
    if (grid.isWalkableForDrone(s.x, s.y)) return s;
  }
  return { x: CORE_POS.x, y: CORE_POS.y };
}

function findNearestRepairTarget(
  grid: GameGrid,
  drone: Drone,
  reserved: Set<string>
): { target: GridPos; workTile: GridPos; path: GridPos[] } | null {
  const from = { x: Math.floor(drone.x), y: Math.floor(drone.y) };
  const candidates: Array<{ b: Building; priority: number; distSq: number }> = [];

  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const b = grid.tiles[y][x].building;
      if (!b) continue;
      if (!b.broken && b.hp >= b.maxHp) continue;
      if (reserved.has(tileKey(x, y))) continue;
      // Highest priority: broken cables/relays & generators
      let priority = 3;
      if (b.broken && (b.type === 'cable' || b.type === 'relay')) priority = 0;
      else if (b.type === 'generator') priority = 1;
      else if (b.broken) priority = 1;
      else priority = 2;
      const distSq = (x - from.x) ** 2 + (y - from.y) ** 2;
      candidates.push({ b, priority, distSq });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || a.distSq - b.distSq);

  for (const c of candidates) {
    const res = findBestWorkTile(grid, from, { x: c.b.x, y: c.b.y });
    if (res) {
      return { target: { x: c.b.x, y: c.b.y }, workTile: res.workTile, path: res.path };
    }
  }
  return null;
}

function findNearestDigTarget(
  grid: GameGrid,
  drone: Drone,
  reserved: Set<string>
): { target: GridPos; workTile: GridPos; path: GridPos[] } | null {
  const from = { x: Math.floor(drone.x), y: Math.floor(drone.y) };
  const candidates: Array<{ pos: GridPos; distSq: number }> = [];

  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const t = grid.tiles[y][x];
      if (!t.markedForDig) continue;
      if (t.type !== 'rock' && t.type !== 'metal_vein') continue;
      if (reserved.has(tileKey(x, y))) continue;
      candidates.push({
        pos: { x, y },
        distSq: (x - from.x) ** 2 + (y - from.y) ** 2,
      });
    }
  }

  candidates.sort((a, b) => a.distSq - b.distSq);

  for (const c of candidates) {
    const res = findBestWorkTile(grid, from, c.pos);
    if (res) {
      return { target: c.pos, workTile: res.workTile, path: res.path };
    }
  }
  return null;
}

/**
 * Updates buildings: Laser Turrets, Tesla Coils, Generator spin, hit flashes, broken cable sparks.
 */
export function updateBuildings(ctx: EntityContext, dt: number): void {
  const { grid, enemies } = ctx;

  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const b = grid.tiles[y][x].building;
      if (!b) continue;

      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 4);
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);

      if (b.broken) {
        // Emit periodic sparks on broken cables/structures
        if (Math.random() < dt * 3.5) {
          spawnParticles(ctx.particles, b.x + 0.5, b.y + 0.5, COLORS.warning, 2, 1.8, 2, 0.3);
        }
        continue;
      }

      if (b.type === 'generator') {
        b.spinAngle += dt * 3.2;
        continue;
      }

      if (b.type !== 'laser' && b.type !== 'tesla') continue;
      if (b.powerState !== 'powered') continue;

      const spec = BUILDING_SPECS[b.type];
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;

      if (b.type === 'laser') {
        // Pick enemy in range closest to Core
        let bestEnemy: Enemy | null = null;
        let bestCoreDist = Infinity;
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          const d = Math.hypot(e.x - cx, e.y - cy);
          if (d <= spec.range) {
            const cDist = Math.hypot(e.x - (CORE_POS.x + 0.5), e.y - (CORE_POS.y + 0.5));
            if (cDist < bestCoreDist) {
              bestCoreDist = cDist;
              bestEnemy = e;
            }
          }
        }

        if (bestEnemy) {
          b.angle = Math.atan2(bestEnemy.y - cy, bestEnemy.x - cx);
          if (b.cooldown <= 0) {
            b.cooldown = 1 / spec.fireRate;
            damageEnemy(ctx, bestEnemy, spec.damage);
            ctx.lasers.push({
              x1: cx + Math.cos(b.angle) * 0.28,
              y1: cy + Math.sin(b.angle) * 0.28,
              x2: bestEnemy.x,
              y2: bestEnemy.y,
              life: 0.11,
              maxLife: 0.11,
              color: '#38f6ff',
            });
            ctx.sound.playLaser();
          }
        }
      } else if (b.type === 'tesla') {
        if (b.cooldown > 0) continue;
        const inRange: Enemy[] = [];
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.x - cx, e.y - cy) <= spec.range) {
            inRange.push(e);
          }
        }

        if (inRange.length > 0) {
          inRange.sort(
            (a, b2) =>
              Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b2.x - cx, b2.y - cy)
          );
          const targets = inRange.slice(0, spec.maxTargets ?? 4);
          b.cooldown = 1 / spec.fireRate;
          ctx.sound.playTesla();

          for (const target of targets) {
            damageEnemy(ctx, target, spec.damage);
            target.slowTimer = Math.max(target.slowTimer, spec.slowDuration ?? 2.0);
            target.slowFactor = spec.slowFactor ?? 0.45;
            ctx.arcs.push({
              points: createJaggedArc(cx, cy, target.x, target.y, 7),
              life: 0.2,
              maxLife: 0.2,
            });
          }
        }
      }
    }
  }
}

function damageEnemy(ctx: EntityContext, enemy: Enemy, amount: number): void {
  enemy.hp -= amount;
  enemy.hitFlash = 1;
  spawnParticles(ctx.particles, enemy.x, enemy.y, '#7dd3fc', 3, 1.8, 1.8, 0.22);
  if (enemy.hp <= 0) {
    ctx.sound.playEnemyDeath();
    spawnParticles(
      ctx.particles,
      enemy.x,
      enemy.y,
      ENEMY_SPECS[enemy.type].color,
      12,
      2.6,
      2.6,
      0.45
    );
    ctx.addMetal(enemy.reward, enemy.x, enemy.y - 0.2, `+${enemy.reward}`);
    ctx.onEnemyKilled();
  }
}

/**
 * Finds a high-value electrical target (live cable, relay, or generator) for a Saboteur.
 */
function findSaboteurTarget(grid: GameGrid, enemy: Enemy): GridPos | null {
  let best: GridPos | null = null;
  let bestScore = Infinity;

  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const b = grid.tiles[y][x].building;
      if (!b || b.broken) continue;
      if (b.type !== 'cable' && b.type !== 'relay' && b.type !== 'generator') continue;
      // Prefer powered cables & generators
      const dist = Math.hypot(x + 0.5 - enemy.x, y + 0.5 - enemy.y);
      if (dist > 9.5) continue;
      const priorityBonus = b.type === 'generator' ? -2.5 : b.powerState === 'powered' ? -1.5 : 1.0;
      const score = dist + priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * Updates all active enemies: A* pathing, attacking cables/generators/bulkheads/Core.
 */
export function updateEnemies(ctx: EntityContext, dt: number): void {
  const { grid, enemies } = ctx;

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.hp <= 0) {
      enemies.splice(i, 1);
      continue;
    }

    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    if (e.slowTimer > 0) {
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.slowTimer === 0) e.slowFactor = 1;
    }
    e.spinPhase += dt * 7;

    // 1. Check if already adjacent to / on the Core
    const distToCore = Math.hypot(CORE_POS.x + 0.5 - e.x, CORE_POS.y + 0.5 - e.y);
    if (distToCore < 0.85) {
      e.angle = Math.atan2(CORE_POS.y + 0.5 - e.y, CORE_POS.x + 0.5 - e.x);
      if (e.attackCooldown <= 0) {
        e.attackCooldown = 1 / e.attackRate;
        ctx.damageCore(e.damage);
        spawnParticles(ctx.particles, CORE_POS.x + 0.5, CORE_POS.y + 0.5, COLORS.overload, 6, 2.5, 2.5, 0.35);
      }
      continue;
    }

    // 2. Saboteur opportunistic attack if standing on/next to an intact cable, relay, or generator
    if (e.type === 'saboteur') {
      const curTile = grid.getTile(Math.floor(e.x), Math.floor(e.y));
      if (
        curTile?.building &&
        !curTile.building.broken &&
        (curTile.building.type === 'cable' || curTile.building.type === 'relay')
      ) {
        attackBuilding(ctx, e, curTile.building);
        continue;
      }
    }

    // 3. Recompute A* path periodically or if empty
    e.repathTimer -= dt;
    if (e.repathTimer <= 0 || e.path.length === 0 || e.pathIndex >= e.path.length) {
      e.repathTimer = 1.1 + Math.random() * 0.4;
      const start = { x: Math.floor(e.x), y: Math.floor(e.y) };
      let goal: GridPos = { ...CORE_POS };
      if (e.type === 'saboteur') {
        const sabTarget = findSaboteurTarget(grid, e);
        if (sabTarget) goal = sabTarget;
      }
      e.path = findEnemyPath(grid, start, goal, e.type);
      e.pathIndex = 0;
    }

    if (e.pathIndex >= e.path.length) continue;

    // 4. Inspect next waypoint: if blocked by a solid building (or Saboteur target generator), attack it!
    const nextWp = e.path[e.pathIndex];
    const nextTile = grid.getTile(nextWp.x, nextWp.y);
    if (nextTile?.building && !nextTile.building.broken) {
      const b = nextTile.building;
      const isBlocking = !BUILDING_SPECS[b.type].walkable;
      const isSabTarget =
        e.type === 'saboteur' &&
        (b.type === 'cable' || b.type === 'relay' || b.type === 'generator');

      if (isBlocking || isSabTarget) {
        const distToB = Math.hypot(b.x + 0.5 - e.x, b.y + 0.5 - e.y);
        if (distToB < 1.05) {
          attackBuilding(ctx, e, b);
          continue;
        }
      }
    }

    // 5. Move toward next waypoint
    const wx = nextWp.x + 0.5;
    const wy = nextWp.y + 0.5;
    const dx = wx - e.x;
    const dy = wy - e.y;
    const dist = Math.hypot(dx, dy);
    const moveSpeed = e.speed * (e.slowTimer > 0 ? e.slowFactor : 1);

    if (dist < 0.08) {
      e.x = wx;
      e.y = wy;
      e.pathIndex++;
    } else {
      const step = Math.min(dist, moveSpeed * dt);
      e.x += (dx / dist) * step;
      e.y += (dy / dist) * step;
      e.angle = Math.atan2(dy, dx);
    }
  }
}

function attackBuilding(ctx: EntityContext, e: Enemy, b: Building): void {
  e.angle = Math.atan2(b.y + 0.5 - e.y, b.x + 0.5 - e.x);
  if (e.attackCooldown > 0) return;

  e.attackCooldown = 1 / e.attackRate;
  let dmg = e.damage;
  if (e.type === 'driller' && b.type === 'bulkhead') {
    dmg *= 3.0; // Drillers rip through Armored Bulkheads
  } else if (e.type === 'saboteur' && (b.type === 'cable' || b.type === 'relay' || b.type === 'generator')) {
    dmg *= 1.6;
  }

  b.hp -= dmg;
  b.hitFlash = 1;
  spawnParticles(ctx.particles, b.x + 0.5, b.y + 0.5, COLORS.warning, 5, 2.2, 2.2, 0.3);

  if (b.hp <= 0) {
    b.hp = 0;
    if (b.type === 'cable' || b.type === 'relay' || b.type === 'generator') {
      // Mark as broken/cut so Drones automatically rush to repair it and blackout triggers!
      b.broken = true;
      ctx.sound.playCableCut();
      ctx.triggerShake(b.type === 'generator' ? 6.5 : 4.2);
      ctx.markPowerDirty();
      spawnParticles(ctx.particles, b.x + 0.5, b.y + 0.5, COLORS.overload, 12, 2.8, 2.6, 0.5);
      ctx.floatingTexts.push({
        x: b.x + 0.5,
        y: b.y + 0.2,
        text: b.type === 'generator' ? 'GEN. GUASTO!' : 'CAVO TAGLIATO!',
        color: COLORS.overload,
        life: 1.2,
        maxLife: 1.2,
      });
    } else {
      // Bulkhead or turret destroyed completely
      ctx.grid.removeBuilding(b.x, b.y);
      ctx.sound.playDemolish();
      ctx.triggerShake(6.5);
      ctx.markPowerDirty();
      spawnParticles(ctx.particles, b.x + 0.5, b.y + 0.5, '#94a3b8', 16, 3.2, 2.8, 0.55);
    }
    e.repathTimer = 0;
  }
}

export function updateEffects(ctx: EntityContext, dt: number): void {
  for (let i = ctx.lasers.length - 1; i >= 0; i--) {
    ctx.lasers[i].life -= dt;
    if (ctx.lasers[i].life <= 0) ctx.lasers.splice(i, 1);
  }
  for (let i = ctx.arcs.length - 1; i >= 0; i--) {
    ctx.arcs[i].life -= dt;
    if (ctx.arcs[i].life <= 0) ctx.arcs.splice(i, 1);
  }
  for (let i = ctx.particles.length - 1; i >= 0; i--) {
    const p = ctx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      ctx.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
  }
  for (let i = ctx.floatingTexts.length - 1; i >= 0; i--) {
    const ft = ctx.floatingTexts[i];
    ft.life -= dt;
    ft.y -= dt * 0.65;
    if (ft.life <= 0) ctx.floatingTexts.splice(i, 1);
  }
}
