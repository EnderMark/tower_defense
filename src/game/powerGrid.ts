import { BUILDING_SPECS, CORE_POS, CORE_POWER_OUTPUT } from './constants';
import { GameGrid, ORTHO_DIRS, inBounds, tileKey } from './grid';
import { Building, GridPos, PowerNetworkSummary } from './types';

interface QueueItem {
  x: number;
  y: number;
  dist: number;
}

/**
 * Recalculates the entire physical electrical network via BFS.
 *
 * Rules:
 * - Power sources: Core (+60 MW) and intact Generators (+40 MW).
 * - Conductors: Core, intact Generators, intact Cables, intact Relays with relayClosed === true.
 * - Consumers (Laser 15 MW, Tesla 35 MW) receive power when orthogonally adjacent to any powered conductor.
 * - Power Budget per connected component:
 *   If total demand > total supply in a connected sub-grid, towers closest to a power source are
 *   powered first, while the farthest towers enter 'overload' (blackout) with flashing alerts.
 */
export function recalculatePowerGrid(grid: GameGrid): PowerNetworkSummary {
  // Reset all tile & building power states
  let brokenCableCount = 0;
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const t = grid.tiles[y][x];
      t.isPoweredNode = false;
      if (t.building) {
        const b = t.building;
        b.powerDist = Infinity;
        b.powerParent = null;
        if (b.broken) {
          b.powerState = 'broken';
          if (b.type === 'cable' || b.type === 'relay') {
            brokenCableCount++;
          }
        } else {
          b.powerState = 'unpowered';
        }
      }
    }
  }

  const visited = new Set<string>();
  const flowEdges: Array<{ from: GridPos; to: GridPos; dist: number }> = [];

  let totalSupply = 0;
  let totalDemand = 0;
  let usedPower = 0;
  let overloadedCount = 0;
  let unpoweredCount = 0;

  const isSource = (x: number, y: number): boolean => {
    const t = grid.getTile(x, y);
    if (!t) return false;
    if (t.type === 'core') return true;
    if (t.building && t.building.type === 'generator' && !t.building.broken) {
      return true;
    }
    return false;
  };

  const isConductor = (x: number, y: number): boolean => {
    const t = grid.getTile(x, y);
    if (!t) return false;
    if (t.type === 'core') return true;
    const b = t.building;
    if (!b || b.broken) return false;
    if (b.type === 'cable' || b.type === 'generator') return true;
    if (b.type === 'relay') return b.relayClosed;
    return false;
  };

  const isConsumer = (x: number, y: number): boolean => {
    const t = grid.getTile(x, y);
    if (!t || !t.building || t.building.broken) return false;
    return BUILDING_SPECS[t.building.type].powerDelta < 0;
  };

  // Find all power sources
  const allSources: GridPos[] = [{ ...CORE_POS }];
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const b = grid.tiles[y][x].building;
      if (b && b.type === 'generator' && !b.broken) {
        allSources.push({ x, y });
      }
    }
  }

  // Explore each connected powered component via multi-source BFS
  for (const seedSource of allSources) {
    const seedKey = tileKey(seedSource.x, seedSource.y);
    if (visited.has(seedKey)) continue;

    // 1. Discover all conductors and sources in this connected component
    const compVisited = new Set<string>([seedKey]);
    const discoverQueue: GridPos[] = [seedSource];
    const compSources: GridPos[] = [];
    const compConductors: GridPos[] = [];

    while (discoverQueue.length > 0) {
      const cur = discoverQueue.shift()!;
      visited.add(tileKey(cur.x, cur.y));
      compConductors.push(cur);
      if (isSource(cur.x, cur.y)) {
        compSources.push(cur);
      }

      for (const d of ORTHO_DIRS) {
        const nx = cur.x + d.x;
        const ny = cur.y + d.y;
        if (!inBounds(nx, ny)) continue;
        const nk = tileKey(nx, ny);
        if (compVisited.has(nk)) continue;
        if (isConductor(nx, ny)) {
          compVisited.add(nk);
          discoverQueue.push({ x: nx, y: ny });
        }
      }
    }

    // 2. Multi-source BFS from all sources in this component to compute shortest hop distances & flow edges
    const bfsQueue: QueueItem[] = [];
    const distMap = new Map<string, number>();

    let compSupply = 0;
    for (const s of compSources) {
      const sk = tileKey(s.x, s.y);
      distMap.set(sk, 0);
      bfsQueue.push({ x: s.x, y: s.y, dist: 0 });
      const tile = grid.tiles[s.y][s.x];
      tile.isPoweredNode = true;
      if (tile.type === 'core') {
        compSupply += CORE_POWER_OUTPUT;
      } else if (tile.building && tile.building.type === 'generator') {
        compSupply += BUILDING_SPECS.generator.powerDelta;
        tile.building.powerState = 'powered';
        tile.building.powerDist = 0;
      }
    }

    const compConsumers = new Map<string, Building>();

    while (bfsQueue.length > 0) {
      const cur = bfsQueue.shift()!;

      for (const d of ORTHO_DIRS) {
        const nx = cur.x + d.x;
        const ny = cur.y + d.y;
        if (!inBounds(nx, ny)) continue;
        const nk = tileKey(nx, ny);
        const nTile = grid.tiles[ny][nx];

        if (isConductor(nx, ny) && !distMap.has(nk)) {
          const nd = cur.dist + 1;
          distMap.set(nk, nd);
          nTile.isPoweredNode = true;
          if (nTile.building) {
            nTile.building.powerState = 'powered';
            nTile.building.powerDist = nd;
            nTile.building.powerParent = { x: cur.x, y: cur.y };
          }
          flowEdges.push({ from: { x: cur.x, y: cur.y }, to: { x: nx, y: ny }, dist: nd });
          bfsQueue.push({ x: nx, y: ny, dist: nd });
        } else if (isConsumer(nx, ny) && !compConsumers.has(nk)) {
          const b = nTile.building!;
          b.powerDist = cur.dist + 1;
          b.powerParent = { x: cur.x, y: cur.y };
          compConsumers.set(nk, b);
          flowEdges.push({ from: { x: cur.x, y: cur.y }, to: { x: nx, y: ny }, dist: cur.dist + 1 });
        }
      }
    }

    // 3. Allocate MW budget to consumers sorted by distance from source (closest powered first)
    const consumersList = Array.from(compConsumers.values()).sort(
      (a, b) => a.powerDist - b.powerDist || a.id - b.id
    );

    let compUsed = 0;
    let compDemand = 0;
    for (const c of consumersList) {
      const req = -BUILDING_SPECS[c.type].powerDelta;
      compDemand += req;
      if (compUsed + req <= compSupply) {
        compUsed += req;
        c.powerState = 'powered';
      } else {
        c.powerState = 'overload';
        overloadedCount++;
      }
    }

    totalSupply += compSupply;
    totalDemand += compDemand;
    usedPower += compUsed;
  }

  // Count disconnected (unpowered) consumers for HUD awareness
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const b = grid.tiles[y][x].building;
      if (!b || b.broken) continue;
      if (BUILDING_SPECS[b.type].powerDelta < 0 && b.powerState === 'unpowered') {
        unpoweredCount++;
      }
    }
  }

  return {
    totalSupply,
    totalDemand,
    usedPower,
    overloadedCount,
    unpoweredCount,
    brokenCableCount,
    flowEdges,
  };
}
