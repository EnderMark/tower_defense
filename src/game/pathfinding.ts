import { BUILDING_SPECS } from './constants';
import { GameGrid, ORTHO_DIRS, inBounds } from './grid';
import { EnemyType, GridPos } from './types';

interface AStarNode {
  x: number;
  y: number;
  g: number;
  f: number;
}

function heuristic(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/**
 * Computes A* path from start to goal using a custom tile traversal cost function.
 * Returning Infinity from getCost marks a tile as impassable.
 */
function aStar(
  grid: GameGrid,
  start: GridPos,
  goal: GridPos,
  getCost: (x: number, y: number) => number,
  allowGoalBlocked = false
): GridPos[] {
  if (!inBounds(start.x, start.y) || !inBounds(goal.x, goal.y)) return [];
  if (start.x === goal.x && start.y === goal.y) return [{ ...goal }];

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  const idx = (x: number, y: number) => y * grid.cols + x;
  const startIdx = idx(start.x, start.y);
  const goalIdx = idx(goal.x, goal.y);

  gScore[startIdx] = 0;
  const open: AStarNode[] = [
    { x: start.x, y: start.y, g: 0, f: heuristic(start.x, start.y, goal.x, goal.y) },
  ];

  while (open.length > 0) {
    // Pop lowest f-score node
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestI].f) bestI = i;
    }
    const current = open[bestI];
    open[bestI] = open[open.length - 1];
    open.pop();

    const cIdx = idx(current.x, current.y);
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (cIdx === goalIdx) {
      // Reconstruct path
      const path: GridPos[] = [];
      let cur = goalIdx;
      while (cur !== -1 && cur !== startIdx) {
        const px = cur % grid.cols;
        const py = Math.floor(cur / grid.cols);
        path.push({ x: px, y: py });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    for (const dir of ORTHO_DIRS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;
      if (!inBounds(nx, ny)) continue;
      const nIdx = idx(nx, ny);
      if (closed[nIdx]) continue;

      let stepCost = getCost(nx, ny);
      if (nIdx === goalIdx && allowGoalBlocked && !Number.isFinite(stepCost)) {
        stepCost = 1;
      }
      if (!Number.isFinite(stepCost)) continue;

      const tentativeG = gScore[cIdx] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = cIdx;
        gScore[nIdx] = tentativeG;
        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + heuristic(nx, ny, goal.x, goal.y),
        });
      }
    }
  }

  return [];
}

/**
 * A* pathfinding for autonomous Worker Drones.
 */
export function findDronePath(
  grid: GameGrid,
  start: GridPos,
  goal: GridPos
): GridPos[] {
  return aStar(grid, start, goal, (x, y) => {
    return grid.isWalkableForDrone(x, y) ? 1 : Infinity;
  });
}

/**
 * Finds the nearest walkable tile orthogonally adjacent to a target tile (for digging rock or repairing non-walkable structures).
 * If the target tile itself is walkable, includes it as a candidate.
 */
export function findBestWorkTile(
  grid: GameGrid,
  from: GridPos,
  target: GridPos
): { workTile: GridPos; path: GridPos[] } | null {
  const candidates: GridPos[] = [];
  if (grid.isWalkableForDrone(target.x, target.y)) {
    candidates.push({ ...target });
  }
  for (const d of ORTHO_DIRS) {
    const nx = target.x + d.x;
    const ny = target.y + d.y;
    if (grid.isWalkableForDrone(nx, ny)) {
      candidates.push({ x: nx, y: ny });
    }
  }

  let best: { workTile: GridPos; path: GridPos[] } | null = null;
  for (const cand of candidates) {
    if (cand.x === from.x && cand.y === from.y) {
      return { workTile: cand, path: [] };
    }
    const path = findDronePath(grid, from, cand);
    if (path.length > 0 && (!best || path.length < best.path.length)) {
      best = { workTile: cand, path };
    }
  }
  return best;
}

/**
 * Weighted A* pathfinding for Enemies based on their tactical role:
 * - Infiltrator: avoids bulkheads & turrets heavily, only breaks through if maze is completely sealed.
 * - Saboteur: prefers routing through/near active cables & generators, avoids bulkheads.
 * - Driller: ignores cables, treats bulkheads as low-cost obstacles to smash straight through.
 */
export function findEnemyPath(
  grid: GameGrid,
  start: GridPos,
  goal: GridPos,
  enemyType: EnemyType
): GridPos[] {
  return aStar(
    grid,
    start,
    goal,
    (x, y) => {
      const tile = grid.getTile(x, y);
      if (!tile) return Infinity;
      if (tile.type === 'rock' || tile.type === 'metal_vein') return Infinity;

      const b = tile.building;
      if (!b) return 1;

      if (b.type === 'cable' || b.type === 'relay') {
        return 1;
      }

      if (b.type === 'bulkhead') {
        if (enemyType === 'driller') return 2.4; // Drillers gladly smash bulkheads
        return 18; // Others route around mazes unless completely blocked
      }

      // Towers and generators are solid obstacles; enemies can attack them if blocking
      if (!BUILDING_SPECS[b.type].walkable) {
        if (enemyType === 'saboteur' && b.type === 'generator') return 1.5;
        return 12;
      }

      return 1;
    },
    true
  );
}
