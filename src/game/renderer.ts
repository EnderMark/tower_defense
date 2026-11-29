import {
  BUILDING_SPECS,
  COLORS,
  CORE_MAX_HP,
  CORE_POS,
  ENEMY_SPECS,
  GRID_COLS,
  GRID_ROWS,
} from './constants';
import { GameGrid, ORTHO_DIRS } from './grid';
import {
  Building,
  Drone,
  Enemy,
  FloatingTextFX,
  GridPos,
  LaserBeamFX,
  LightningArcFX,
  ParticleFX,
  PowerNetworkSummary,
  ToolType,
  TutorialStep,
} from './types';

export interface RenderState {
  grid: GameGrid;
  powerSummary: PowerNetworkSummary;
  enemies: Enemy[];
  drones: Drone[];
  lasers: LaserBeamFX[];
  arcs: LightningArcFX[];
  particles: ParticleFX[];
  floatingTexts: FloatingTextFX[];
  coreHp: number;
  time: number;
  hoverTile: GridPos | null;
  activeTool: ToolType;
  metal: number;
  tutorialStep: TutorialStep;
  tutorialTargets: GridPos[];
  previewPaths: GridPos[][];
  showPreviewPaths: boolean;
  shakeX: number;
  shakeY: number;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private baseTileSize = 48;
  public zoom = 1.0;
  public panX = 0;
  public panY = 0;
  private viewW = 800;
  private viewH = 600;

  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;
    this.resize();
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement);
    }
  }

  public get tileSize(): number {
    // Snap to integer pixels to eliminate 1px subpixel seams on 1x/1.25x/1.5x desktop displays
    return Math.max(14, Math.floor(this.baseTileSize * this.zoom));
  }

  public get offsetX(): number {
    const boardW = this.tileSize * GRID_COLS;
    return Math.floor((this.viewW - boardW) / 2 + this.panX);
  }

  public get offsetY(): number {
    const boardH = this.tileSize * GRID_ROWS;
    return Math.floor((this.viewH - boardH) / 2 + this.panY);
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.viewW = Math.floor(rect.width);
    this.viewH = Math.floor(rect.height);

    this.canvas.width = Math.max(1, Math.floor(this.viewW * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.viewH * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;

    const padX = this.viewH < 420 ? 8 : 16;
    const padY = this.viewH < 420 ? 6 : 14;
    const availW = Math.max(100, this.viewW - padX * 2);
    const availH = Math.max(100, this.viewH - padY * 2);
    this.baseTileSize = Math.max(14, Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS)));
    this.clampPan();
  }

  public setZoom(nextZoom: number): void {
    this.zoom = Math.max(0.85, Math.min(2.2, nextZoom));
    this.clampPan();
  }

  public panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.clampPan();
  }

  public resetCamera(): void {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
  }

  private clampPan(): void {
    const boardW = this.tileSize * GRID_COLS;
    const boardH = this.tileSize * GRID_ROWS;
    const maxPanX = Math.max(80, (boardW - this.viewW) / 2 + 120);
    const maxPanY = Math.max(80, (boardH - this.viewH) / 2 + 120);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
  }

  public screenToTile(
    clientX: number,
    clientY: number,
    innerMargin = 0
  ): GridPos | null {
    const rect = this.canvas.getBoundingClientRect();
    const fx = (clientX - rect.left - this.offsetX) / this.tileSize;
    const fy = (clientY - rect.top - this.offsetY) / this.tileSize;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    if (x < 0 || x >= GRID_COLS || y < 0 || y >= GRID_ROWS) return null;
    if (innerMargin > 0) {
      const localX = fx - x;
      const localY = fy - y;
      if (
        localX < innerMargin ||
        localX > 1 - innerMargin ||
        localY < innerMargin ||
        localY > 1 - innerMargin
      ) {
        return null;
      }
    }
    return { x, y };
  }

  public render(state: RenderState): void {
    const { ctx } = this;
    const ts = this.tileSize;
    const ox = this.offsetX;
    const oy = this.offsetY;

    // Deep slate vignette backdrop
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.translate(ox + state.shakeX, oy + state.shakeY);

    // Outer metallic bunker frame
    ctx.fillStyle = '#090e14';
    ctx.fillRect(-4, -4, GRID_COLS * ts + 8, GRID_ROWS * ts + 8);
    ctx.strokeStyle = '#243447';
    ctx.lineWidth = 2;
    ctx.strokeRect(-4, -4, GRID_COLS * ts + 8, GRID_ROWS * ts + 8);

    // 1. Floor & Rock Terrain with Depth Shadows
    this.drawTiles(state, ts);

    // 2. Enemy Threat Path Preview (during prep phase)
    if (state.showPreviewPaths && state.previewPaths.length > 0) {
      this.drawThreatPaths(state, ts);
    }

    // 3. Power Cables & Relays + Dynamic Ambient Glow
    this.drawCablesAndRelays(state, ts);
    this.drawDynamicCableGlow(state, ts);

    // 4. Animated Cyan Energy Packets along BFS edges
    this.drawPowerFlowParticles(state, ts);

    // 5. Core & Solid Structures
    this.drawCore(state, ts);
    this.drawStructures(state, ts);

    // 6. Worker Drones & Enemies
    this.drawDrones(state, ts);
    this.drawEnemies(state, ts);

    // 7. Combat FX
    this.drawFX(state, ts);

    // 8. Tutorial Beacons on Map
    if (state.tutorialTargets.length > 0 && state.tutorialStep !== 'done') {
      this.drawTutorialBeacons(state, ts);
    }

    // 9. Hover & Range Preview
    this.drawHoverPreview(state, ts);

    ctx.restore();
  }

  private drawTiles(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { grid, time } = state;

    // Pass 1: Floor tiles first
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const tile = grid.tiles[y][x];
        if (tile.type === 'rock' || tile.type === 'metal_vein') continue;

        const px = x * ts;
        const py = y * ts;

        // Subtle checkerboard tonal variation on bunker steel floor
        const alt = (x + y) % 2 === 0;
        ctx.fillStyle = alt ? '#17222d' : '#151f29';
        ctx.fillRect(px, py, ts, ts);

        // Steel plate seam
        ctx.strokeStyle = '#203040';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

        // Corner bolts + subtle inner floor grate
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        const bolt = Math.max(2, ts * 0.045);
        ctx.fillRect(px + 4, py + 4, bolt, bolt);
        ctx.fillRect(px + ts - 4 - bolt, py + 4, bolt, bolt);
        ctx.fillRect(px + 4, py + ts - 4 - bolt, bolt, bolt);
        ctx.fillRect(px + ts - 4 - bolt, py + ts - 4 - bolt, bolt, bolt);

        // Ambient occlusion shadow cast by rock walls above or left of floor
        if (grid.isSolidRock(x, y - 1)) {
          const grad = ctx.createLinearGradient(px, py, px, py + ts * 0.28);
          grad.addColorStop(0, 'rgba(4, 8, 13, 0.65)');
          grad.addColorStop(1, 'rgba(4, 8, 13, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(px, py, ts, ts * 0.28);
        }
        if (grid.isSolidRock(x - 1, y)) {
          const grad = ctx.createLinearGradient(px, py, px + ts * 0.22, py);
          grad.addColorStop(0, 'rgba(4, 8, 13, 0.5)');
          grad.addColorStop(1, 'rgba(4, 8, 13, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(px, py, ts * 0.22, ts);
        }

        if (tile.type === 'breach') {
          this.drawBreachTile(px, py, ts, time);
        }
      }
    }

    // Pass 2: Rock & Metal Vein tiles with 3D-like bevels
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const tile = grid.tiles[y][x];
        if (tile.type !== 'rock' && tile.type !== 'metal_vein') continue;

        const px = x * ts;
        const py = y * ts;
        const shade = Math.floor(tile.seed * 14);

        // Base rock body
        ctx.fillStyle = `rgb(${34 + shade}, ${44 + shade}, ${55 + shade})`;
        ctx.fillRect(px, py, ts, ts);

        // Raised inner plateau
        const inset = Math.max(3, ts * 0.08);
        ctx.fillStyle = `rgb(${42 + shade}, ${54 + shade}, ${67 + shade})`;
        ctx.fillRect(px + inset, py + inset, ts - inset * 2, ts - inset * 2);

        // Top/left sunlit highlight & bottom/right deep shadow
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(px, py, ts, 2.5);
        ctx.fillRect(px, py, 2.5, ts);
        ctx.fillStyle = 'rgba(5, 9, 14, 0.55)';
        ctx.fillRect(px, py + ts - 3, ts, 3);
        ctx.fillRect(px + ts - 3, py, 3, ts);

        // Procedural rock fissure line
        ctx.strokeStyle = 'rgba(10, 15, 22, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const fx = px + ts * (0.2 + tile.seed * 0.3);
        const fy = py + ts * (0.25 + ((tile.seed * 5.7) % 1) * 0.35);
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + ts * 0.22, fy + ts * 0.12);
        ctx.lineTo(fx + ts * 0.34, fy + ts * 0.04);
        ctx.stroke();

        if (tile.type === 'metal_vein') {
          const pulse = 0.78 + Math.sin(time * 2.8 + tile.seed * 12) * 0.22;
          ctx.save();
          // Subtle amber glow inside the rock
          const g = ctx.createRadialGradient(
            px + ts * 0.5,
            py + ts * 0.5,
            ts * 0.05,
            px + ts * 0.5,
            py + ts * 0.5,
            ts * 0.48
          );
          g.addColorStop(0, `rgba(255, 171, 0, ${0.28 * pulse})`);
          g.addColorStop(1, 'rgba(255, 171, 0, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(px, py, ts, ts);

          // Golden ore veins
          ctx.strokeStyle = `rgba(255, 185, 25, ${pulse})`;
          ctx.lineWidth = Math.max(2.2, ts * 0.075);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px + ts * 0.18, py + ts * 0.26);
          ctx.lineTo(px + ts * 0.52, py + ts * 0.5);
          ctx.lineTo(px + ts * 0.82, py + ts * 0.3);
          ctx.moveTo(px + ts * 0.52, py + ts * 0.5);
          ctx.lineTo(px + ts * 0.34, py + ts * 0.8);
          ctx.stroke();

          // Bright crystalline ore clusters
          ctx.fillStyle = '#ffe082';
          ctx.shadowColor = COLORS.veinGold;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(px + ts * 0.52, py + ts * 0.5, ts * 0.1, 0, Math.PI * 2);
          ctx.arc(px + ts * 0.74, py + ts * 0.7, ts * 0.07, 0, Math.PI * 2);
          ctx.arc(px + ts * 0.28, py + ts * 0.64, ts * 0.06, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Digging progress bar
        if (tile.digHp < tile.maxDigHp) {
          const pct = 1 - tile.digHp / tile.maxDigHp;
          ctx.fillStyle = `rgba(255, 171, 0, ${0.14 + pct * 0.26})`;
          ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
          ctx.fillStyle = 'rgba(0,0,0,0.75)';
          ctx.fillRect(px + 4, py + ts - 8, ts - 8, 4);
          ctx.fillStyle = COLORS.veinGold;
          ctx.fillRect(px + 4, py + ts - 8, (ts - 8) * pct, 4);
        }

        // Marked for dig tactical bracket
        if (tile.markedForDig) {
          const blink = 0.65 + Math.sin(time * 6.5) * 0.35;
          ctx.strokeStyle = `rgba(255, 190, 30, ${blink})`;
          ctx.lineWidth = 2.2;
          const m = 5;
          const b = ts * 0.24;
          ctx.beginPath();
          ctx.moveTo(px + m, py + m + b);
          ctx.lineTo(px + m, py + m);
          ctx.lineTo(px + m + b, py + m);
          ctx.moveTo(px + ts - m - b, py + m);
          ctx.lineTo(px + ts - m, py + m);
          ctx.lineTo(px + ts - m, py + m + b);
          ctx.moveTo(px + m, py + ts - m - b);
          ctx.lineTo(px + m, py + ts - m);
          ctx.lineTo(px + m + b, py + ts - m);
          ctx.moveTo(px + ts - m - b, py + ts - m);
          ctx.lineTo(px + ts - m, py + ts - m);
          ctx.lineTo(px + ts - m, py + ts - m - b);
          ctx.stroke();
        }
      }
    }
  }

  private drawThreatPaths(state: RenderState, ts: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 61, 90, 0.34)';
    ctx.lineWidth = Math.max(2.5, ts * 0.08);
    ctx.setLineDash([ts * 0.22, ts * 0.22]);
    ctx.lineDashOffset = -state.time * ts * 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const path of state.previewPaths) {
      if (path.length < 2) continue;
      ctx.beginPath();
      path.forEach((p, idx) => {
        const x = (p.x + 0.5) * ts;
        const y = (p.y + 0.5) * ts;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBreachTile(px: number, py: number, ts: number, time: number): void {
    const { ctx } = this;
    const cx = px + ts / 2;
    const cy = py + ts / 2;
    const pulse = 0.5 + Math.sin(time * 4.2) * 0.5;

    const grad = ctx.createRadialGradient(cx, cy, ts * 0.08, cx, cy, ts * 0.54);
    grad.addColorStop(0, `rgba(255, 61, 90, ${0.65 + pulse * 0.28})`);
    grad.addColorStop(0.65, `rgba(255, 109, 0, ${0.22 + pulse * 0.15})`);
    grad.addColorStop(1, 'rgba(15, 20, 25, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, ts, ts);

    ctx.strokeStyle = COLORS.breach;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * (0.26 + pulse * 0.08), 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#090d12';
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fecdd3';
    ctx.font = `bold ${Math.max(8, Math.floor(ts * 0.18))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('SPAWN', cx, py + ts - 4);
  }

  private drawCablesAndRelays(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { grid, time } = state;

    const connectsToCable = (x: number, y: number): boolean => {
      const t = grid.getTile(x, y);
      if (!t) return false;
      if (t.type === 'core') return true;
      if (!t.building) return false;
      return t.building.type !== 'bulkhead';
    };

    const pulse = 0.8 + Math.sin(time * 5.2) * 0.2;

    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const b = grid.tiles[y][x].building;
        if (!b || (b.type !== 'cable' && b.type !== 'relay')) continue;

        const cx = (x + 0.5) * ts;
        const cy = (y + 0.5) * ts;
        const isPowered = b.powerState === 'powered';
        const isBroken = b.broken;

        ctx.save();
        ctx.lineCap = 'round';

        const drawArm = (dx: number, dy: number) => {
          const ex = cx + dx * (ts * 0.5);
          const ey = cy + dy * (ts * 0.5);

          // Armored cable trough
          ctx.strokeStyle = '#0b1016';
          ctx.lineWidth = Math.max(7, ts * 0.22);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          if (isBroken) {
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = Math.max(3, ts * 0.1);
            ctx.beginPath();
            ctx.moveTo(cx + dx * ts * 0.24, cy + dy * ts * 0.24);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          } else {
            ctx.strokeStyle = isPowered
              ? `rgba(0, 229, 255, ${pulse})`
              : COLORS.powerOff;
            ctx.lineWidth = Math.max(3.2, ts * 0.11);
            if (isPowered) {
              ctx.shadowColor = COLORS.powerActive;
              ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.shadowBlur = 0;
          }
        };

        let anyNeighbor = false;
        for (const d of ORTHO_DIRS) {
          if (connectsToCable(x + d.x, y + d.y)) {
            drawArm(d.x, d.y);
            anyNeighbor = true;
          }
        }

        if (b.type === 'cable') {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(cx, cy, ts * 0.17, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isBroken
            ? COLORS.overload
            : isPowered
            ? COLORS.powerActive
            : anyNeighbor
            ? '#64748b'
            : '#475569';
          ctx.beginPath();
          ctx.arc(cx, cy, ts * 0.11, 0, Math.PI * 2);
          ctx.fill();

          if (isBroken) {
            ctx.strokeStyle = COLORS.warning;
            ctx.lineWidth = 2.2;
            const r = ts * 0.2;
            ctx.beginPath();
            ctx.moveTo(cx - r, cy - r);
            ctx.lineTo(cx + r, cy + r);
            ctx.moveTo(cx + r, cy - r);
            ctx.lineTo(cx - r, cy + r);
            ctx.stroke();
          }
        } else if (b.type === 'relay') {
          const box = ts * 0.64;
          ctx.fillStyle = '#16202c';
          ctx.strokeStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? isPowered
              ? COLORS.powerActive
              : '#94a3b8'
            : COLORS.warning;
          ctx.lineWidth = 2.4;
          ctx.fillRect(cx - box / 2, cy - box / 2, box, box);
          ctx.strokeRect(cx - box / 2, cy - box / 2, box, box);

          // Breaker switch lever
          ctx.strokeStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? '#38f6ff'
            : COLORS.warning;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx - box * 0.28, cy - box * 0.06);
          if (b.relayClosed && !isBroken) {
            ctx.lineTo(cx + box * 0.28, cy - box * 0.06);
          } else {
            ctx.lineTo(cx + box * 0.16, cy - box * 0.34);
          }
          ctx.stroke();

          // Clear ON/OFF label inside relay
          ctx.fillStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? '#38f6ff'
            : COLORS.warning;
          ctx.font = `bold ${Math.max(8, Math.floor(ts * 0.19))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(isBroken ? 'ERR' : b.relayClosed ? 'ON' : 'OFF', cx, cy + box * 0.24);
        }

        ctx.restore();

        if (!b.broken && b.hp < b.maxHp) {
          this.drawHpBar(cx, cy - ts * 0.44, ts * 0.74, b.hp / b.maxHp);
        }
      }
    }
  }

  private drawDynamicCableGlow(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { grid, time } = state;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const b = grid.tiles[y][x].building;
        if (!b || b.broken || b.powerState !== 'powered') continue;
        if (b.type !== 'cable' && b.type !== 'relay' && b.type !== 'generator') continue;

        const cx = (x + 0.5) * ts;
        const cy = (y + 0.5) * ts;
        const wave = 0.78 + Math.sin(time * 4.2 - b.powerDist * 0.65) * 0.22;
        const radius = b.type === 'generator' ? ts * 1.15 : ts * 0.85;
        const alpha = (b.type === 'generator' ? 0.22 : 0.15) * wave;

        const grad = ctx.createRadialGradient(cx, cy, ts * 0.05, cx, cy, radius);
        grad.addColorStop(0, `rgba(0, 229, 255, ${alpha})`);
        grad.addColorStop(0.5, `rgba(14, 165, 233, ${alpha * 0.45})`);
        grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawPowerFlowParticles(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { powerSummary, time } = state;

    ctx.save();
    ctx.fillStyle = '#ccfbf1';
    ctx.shadowColor = COLORS.powerActive;
    ctx.shadowBlur = 10;

    const speed = 1.65;
    for (const edge of powerSummary.flowEdges) {
      const phase = (time * speed - edge.dist * 0.28) % 1;
      const t = phase < 0 ? phase + 1 : phase;
      const x = (edge.from.x + 0.5 + (edge.to.x - edge.from.x) * t) * ts;
      const y = (edge.from.y + 0.5 + (edge.to.y - edge.from.y) * t) * ts;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.4, ts * 0.072), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCore(state: RenderState, ts: number): void {
    const { ctx } = this;
    const cx = (CORE_POS.x + 0.5) * ts;
    const cy = (CORE_POS.y + 0.5) * ts;
    const hpRatio = Math.max(0, state.coreHp / CORE_MAX_HP);
    const pulse = 0.75 + Math.sin(state.time * 3.4) * 0.25;

    ctx.save();
    // Glowing reactor aura
    const grad = ctx.createRadialGradient(cx, cy, ts * 0.12, cx, cy, ts * 0.95);
    grad.addColorStop(0, `rgba(0, 229, 255, ${0.42 * pulse})`);
    grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Armored octagon reactor casing
    ctx.fillStyle = '#111b26';
    ctx.strokeStyle = hpRatio > 0.35 ? COLORS.powerActive : COLORS.overload;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    const r = ts * 0.45;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dual counter-rotating energy rings
    ctx.strokeStyle = '#38f6ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.29, state.time * 1.4, state.time * 1.4 + Math.PI * 1.3);
    ctx.stroke();
    ctx.strokeStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.21, -state.time * 2.1, -state.time * 2.1 + Math.PI * 1.1);
    ctx.stroke();

    // Bright reactor core
    ctx.fillStyle = '#e0faff';
    ctx.shadowColor = COLORS.powerActive;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * (0.14 + pulse * 0.03), 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#e0faff';
    ctx.font = `bold ${Math.max(8, Math.floor(ts * 0.17))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('CORE', cx, cy + ts * 0.44);
    ctx.restore();

    if (hpRatio < 1) {
      this.drawHpBar(cx, cy - ts * 0.56, ts * 0.96, hpRatio, true);
    }
  }

  private drawStructures(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { grid, time } = state;

    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const b = grid.tiles[y][x].building;
        if (!b || b.type === 'cable' || b.type === 'relay') continue;

        const cx = (x + 0.5) * ts;
        const cy = (y + 0.5) * ts;

        if (b.type === 'bulkhead') {
          this.drawBulkhead(b, cx, cy, ts);
        } else if (b.type === 'generator') {
          this.drawGenerator(b, cx, cy, ts);
        } else if (b.type === 'laser') {
          this.drawLaserTurret(b, cx, cy, ts, time);
        } else if (b.type === 'tesla') {
          this.drawTeslaCoil(b, cx, cy, ts, time);
        }

        if (b.hitFlash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${b.hitFlash * 0.45})`;
          ctx.fillRect(x * ts + 2, y * ts + 2, ts - 4, ts - 4);
        }

        // Clear pulsing power alert badge on unpowered/overloaded towers
        if ((b.type === 'laser' || b.type === 'tesla') && b.powerState !== 'powered') {
          const flash = Math.sin(time * 8) > -0.2;
          if (flash) {
            ctx.save();
            ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
            ctx.beginPath();
            ctx.arc(cx, cy - ts * 0.32, ts * 0.18, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = b.powerState === 'overload' ? COLORS.overload : COLORS.warning;
            ctx.font = `bold ${Math.max(10, Math.floor(ts * 0.28))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('⚡', cx, cy - ts * 0.31);
            ctx.restore();
          }
        }

        if (b.hp < b.maxHp) {
          this.drawHpBar(cx, cy - ts * 0.47, ts * 0.8, b.hp / b.maxHp);
        }
      }
    }
  }

  private drawBulkhead(b: Building, cx: number, cy: number, ts: number): void {
    const { ctx } = this;
    const s = ts * 0.88;
    const x0 = cx - s / 2;
    const y0 = cy - s / 2;

    ctx.fillStyle = '#334155';
    ctx.fillRect(x0, y0, s, s);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 1, y0 + 1, s - 2, s - 2);

    // Armored inner steel plate
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x0 + s * 0.16, y0 + s * 0.16, s * 0.68, s * 0.68);

    // Industrial yellow/dark hazard stripe bar
    ctx.fillStyle = b.hp < b.maxHp * 0.4 ? COLORS.overload : COLORS.warning;
    ctx.fillRect(x0 + s * 0.18, cy - ts * 0.08, s * 0.64, ts * 0.16);
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x0 + s * (0.24 + i * 0.2), cy - ts * 0.08, s * 0.08, ts * 0.16);
    }
  }

  private drawGenerator(b: Building, cx: number, cy: number, ts: number): void {
    const { ctx } = this;
    const r = ts * 0.4;

    ctx.save();
    ctx.fillStyle = '#13202d';
    ctx.strokeStyle = b.broken ? COLORS.overload : '#22c55e';
    ctx.lineWidth = 2.4;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);

    // Spinning fusion turbine
    ctx.translate(cx, cy);
    ctx.rotate(b.spinAngle);
    ctx.strokeStyle = b.broken ? '#64748b' : '#38f6ff';
    ctx.lineWidth = 2.8;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
      ctx.stroke();
    }
    ctx.fillStyle = b.broken ? COLORS.overload : '#bbf7d0';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = b.broken ? COLORS.overload : '#86efac';
    ctx.font = `bold ${Math.max(8, Math.floor(ts * 0.17))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('+40MW', cx, cy + ts * 0.44);
    ctx.restore();
  }

  private drawLaserTurret(
    b: Building,
    cx: number,
    cy: number,
    ts: number,
    time: number
  ): void {
    const { ctx } = this;
    const powered = b.powerState === 'powered';
    const overload = b.powerState === 'overload';

    ctx.save();
    // Base pedestal
    ctx.fillStyle = '#182432';
    ctx.strokeStyle = powered
      ? COLORS.powerActive
      : overload && Math.sin(time * 10) > 0
      ? COLORS.overload
      : '#475569';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.39, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Dual-rail rotating turret
    ctx.translate(cx, cy);
    ctx.rotate(b.angle);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-ts * 0.06, -ts * 0.13, ts * 0.44, ts * 0.09);
    ctx.fillRect(-ts * 0.06, ts * 0.04, ts * 0.44, ts * 0.09);

    ctx.fillStyle = powered ? '#38f6ff' : '#64748b';
    ctx.fillRect(ts * 0.24, -ts * 0.11, ts * 0.18, ts * 0.05);
    ctx.fillRect(ts * 0.24, ts * 0.06, ts * 0.18, ts * 0.05);

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = powered ? '#00e5ff' : overload ? COLORS.overload : '#475569';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTeslaCoil(
    b: Building,
    cx: number,
    cy: number,
    ts: number,
    time: number
  ): void {
    const { ctx } = this;
    const powered = b.powerState === 'powered';
    const overload = b.powerState === 'overload';

    ctx.save();
    const s = ts * 0.78;
    ctx.fillStyle = '#17212e';
    ctx.strokeStyle = powered
      ? '#38bdf8'
      : overload && Math.sin(time * 10) > 0
      ? COLORS.overload
      : '#475569';
    ctx.lineWidth = 2.4;
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.strokeRect(cx - s / 2, cy - s / 2, s, s);

    // Copper insulator coils
    ctx.strokeStyle = powered ? '#fbbf24' : '#64748b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = powered ? '#38f6ff' : '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.21, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = powered ? '#e0faff' : '#475569';
    if (powered) {
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 12 + Math.sin(time * 12) * 4;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDrones(state: RenderState, ts: number): void {
    const { ctx } = this;

    for (const d of state.drones) {
      const x = d.x * ts;
      const y = d.y * ts + Math.sin(d.bobPhase) * 2;

      if (d.beamActive && d.targetTile) {
        const tx = (d.targetTile.x + 0.5) * ts;
        const ty = (d.targetTile.y + 0.5) * ts;
        ctx.save();
        ctx.strokeStyle = d.task === 'repair' ? COLORS.powerActive : COLORS.veinGold;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(d.angle);

      // Thruster glow
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(-ts * 0.18, 0, ts * 0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = d.task === 'repair' ? COLORS.powerActive : '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = d.task === 'dig' ? COLORS.veinGold : '#38f6ff';
      ctx.beginPath();
      ctx.arc(ts * 0.12, 0, ts * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawEnemies(state: RenderState, ts: number): void {
    const { ctx } = this;

    for (const e of state.enemies) {
      const x = e.x * ts;
      const y = e.y * ts;
      const spec = ENEMY_SPECS[e.type];
      const r = e.radius * ts;

      ctx.save();
      ctx.translate(x, y);

      if (e.slowTimer > 0) {
        ctx.strokeStyle = 'rgba(56, 246, 255, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(e.angle);
      const fill = e.hitFlash > 0 ? '#ffffff' : spec.color;

      if (e.type === 'infiltrator') {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(r * 1.18, 0);
        ctx.lineTo(-r * 0.85, -r * 0.85);
        ctx.lineTo(-r * 0.35, 0);
        ctx.lineTo(-r * 0.85, r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (e.type === 'saboteur') {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(r * 0.4, -r * 0.58);
        ctx.lineTo(r * 1.2, -r * 0.22);
        ctx.moveTo(r * 0.4, r * 0.58);
        ctx.lineTo(r * 1.2, r * 0.22);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#3b0764';
        ctx.strokeStyle = fill;
        ctx.lineWidth = 2.6;
        ctx.fillRect(-r * 0.9, -r * 0.8, r * 1.45, r * 1.6);
        ctx.strokeRect(-r * 0.9, -r * 0.8, r * 1.45, r * 1.6);
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(r * 1.28, 0);
        ctx.lineTo(r * 0.52, -r * 0.58);
        ctx.lineTo(r * 0.52, r * 0.58);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (e.hp < e.maxHp) {
        this.drawHpBar(x, y - r - 7, ts * 0.76, e.hp / e.maxHp);
      }
    }
  }

  private drawFX(state: RenderState, ts: number): void {
    const { ctx } = this;

    for (const l of state.lasers) {
      const alpha = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(l.x1 * ts, l.y1 * ts);
      ctx.lineTo(l.x2 * ts, l.y2 * ts);
      ctx.stroke();
      ctx.restore();
    }

    for (const arc of state.arcs) {
      const alpha = Math.max(0, arc.life / arc.maxLife);
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      arc.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x * ts, p.y * ts);
        else ctx.lineTo(p.x * ts, p.y * ts);
      });
      ctx.stroke();
      ctx.restore();
    }

    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * ts - p.size / 2, p.y * ts - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    ctx.save();
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x * ts, ft.y * ts);
    }
    ctx.restore();
  }

  private drawTutorialBeacons(state: RenderState, ts: number): void {
    const { ctx } = this;
    const pulse = 0.5 + Math.sin(state.time * 6) * 0.5;
    const color = state.tutorialStep === 'dig' ? COLORS.veinGold : COLORS.powerActive;

    ctx.save();
    for (const pos of state.tutorialTargets) {
      const px = pos.x * ts;
      const py = pos.y * ts;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.8;
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);

      // Pulsing outer ring
      const expand = pulse * 6;
      ctx.globalAlpha = (1 - pulse) * 0.65;
      ctx.strokeRect(px - expand, py - expand, ts + expand * 2, ts + expand * 2);
    }
    ctx.restore();
  }

  private drawHoverPreview(state: RenderState, ts: number): void {
    const { ctx } = this;
    const { hoverTile, activeTool, grid, metal } = state;
    if (!hoverTile) return;

    const tile = grid.getTile(hoverTile.x, hoverTile.y);
    if (!tile) return;

    const px = hoverTile.x * ts;
    const py = hoverTile.y * ts;
    const cx = px + ts / 2;
    const cy = py + ts / 2;

    let valid = false;
    let previewColor = COLORS.powerActive;

    if (activeTool === 'dig') {
      valid = tile.type === 'rock' || tile.type === 'metal_vein';
      previewColor = COLORS.veinGold;
    } else if (activeTool === 'demolish') {
      valid = tile.building !== null;
      previewColor = COLORS.overload;
    } else if (activeTool === 'select') {
      valid = tile.building?.type === 'relay';
      previewColor = COLORS.powerActive;
    } else {
      const spec = BUILDING_SPECS[activeTool];
      const canPlace = grid.canPlaceBuilding(hoverTile.x, hoverTile.y, activeTool);
      const canAfford = metal >= spec.cost;
      valid = canPlace && canAfford;
      previewColor = valid ? COLORS.powerActive : COLORS.overload;

      if (spec.range > 0) {
        ctx.save();
        ctx.fillStyle = valid
          ? 'rgba(0, 229, 255, 0.1)'
          : 'rgba(255, 61, 90, 0.08)';
        ctx.strokeStyle = valid
          ? 'rgba(0, 229, 255, 0.65)'
          : 'rgba(255, 61, 90, 0.6)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(cx, cy, spec.range * ts, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.fillStyle = valid
      ? 'rgba(0, 229, 255, 0.14)'
      : 'rgba(255, 61, 90, 0.16)';
    ctx.strokeStyle = previewColor;
    ctx.lineWidth = 2.6;
    ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
    ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);

    // Clear visual action cue on hovered tile to prevent misclicks
    if (activeTool === 'dig' && valid) {
      ctx.fillStyle = tile.markedForDig ? COLORS.overload : COLORS.veinGold;
      ctx.font = `bold ${Math.max(12, Math.floor(ts * 0.34))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tile.markedForDig ? '✕' : '⛏', cx, cy);
    } else if (tile.building?.type === 'relay' && activeTool !== 'demolish') {
      ctx.strokeStyle = COLORS.powerActive;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);
    }
    ctx.restore();
  }

  private drawHpBar(
    cx: number,
    y: number,
    width: number,
    ratio: number,
    thick = false
  ): void {
    const { ctx } = this;
    const h = thick ? 6 : 4;
    const x = cx - width / 2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(x, y, width, h);
    ctx.fillStyle =
      ratio > 0.55 ? '#22c55e' : ratio > 0.25 ? COLORS.warning : COLORS.overload;
    ctx.fillRect(x, y, width * Math.max(0, Math.min(1, ratio)), h);
  }
}
