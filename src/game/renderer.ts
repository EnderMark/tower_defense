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
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public tileSize = 36;
  public offsetX = 0;
  public offsetY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 12;
    const availW = Math.max(100, rect.width - pad * 2);
    const availH = Math.max(100, rect.height - pad * 2);
    this.tileSize = Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS));
    const boardW = this.tileSize * GRID_COLS;
    const boardH = this.tileSize * GRID_ROWS;
    this.offsetX = Math.floor((rect.width - boardW) / 2);
    this.offsetY = Math.floor((rect.height - boardH) / 2);
  }

  public screenToTile(clientX: number, clientY: number): GridPos | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.floor((clientX - rect.left - this.offsetX) / this.tileSize);
    const y = Math.floor((clientY - rect.top - this.offsetY) / this.tileSize);
    if (x < 0 || x >= GRID_COLS || y < 0 || y >= GRID_ROWS) return null;
    return { x, y };
  }

  public render(state: RenderState): void {
    const { ctx, tileSize: ts, offsetX: ox, offsetY: oy } = this;
    const rect = this.canvas.getBoundingClientRect();

    // Clear full viewport
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.save();
    ctx.translate(ox, oy);

    // Subtle outer frame around bunker map
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(-1, -1, GRID_COLS * ts + 2, GRID_ROWS * ts + 2);

    // 1. Draw Terrain Tiles
    this.drawTiles(state);

    // 2. Draw Power Cables & Relays (below towers & units)
    this.drawCablesAndRelays(state);

    // 3. Draw Animated Energy Flow Particles along BFS edges
    this.drawPowerFlowParticles(state);

    // 4. Draw Core & Solid Buildings (Generators, Turrets, Bulkheads)
    this.drawCore(state);
    this.drawStructures(state);

    // 5. Draw Worker Drones
    this.drawDrones(state);

    // 6. Draw Enemies
    this.drawEnemies(state);

    // 7. Draw Combat FX (Lasers, Tesla Arcs, Sparks, Floating Texts)
    this.drawFX(state);

    // 8. Draw Hover / Placement Preview & Range Ring
    this.drawHoverPreview(state);

    ctx.restore();
  }

  private drawTiles(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
    const { grid, time } = state;

    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const tile = grid.tiles[y][x];
        const px = x * ts;
        const py = y * ts;

        if (tile.type === 'rock' || tile.type === 'metal_vein') {
          // Dark textured rock block
          const shade = Math.floor(tile.seed * 12);
          ctx.fillStyle = `rgb(${30 + shade}, ${38 + shade}, ${46 + shade})`;
          ctx.fillRect(px, py, ts, ts);

          // Top/left bevel highlight & bottom/right shadow
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fillRect(px, py, ts, 2);
          ctx.fillRect(px, py, 2, ts);
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          ctx.fillRect(px, py + ts - 2, ts, 2);
          ctx.fillRect(px + ts - 2, py, 2, ts);

          // Procedural rock facet lines
          ctx.fillStyle = 'rgba(15, 20, 25, 0.35)';
          const fx = px + ts * (0.2 + tile.seed * 0.4);
          const fy = py + ts * (0.25 + ((tile.seed * 7.3) % 1) * 0.4);
          ctx.fillRect(fx, fy, ts * 0.28, ts * 0.14);

          if (tile.type === 'metal_vein') {
            // Glowing orange/gold mineral veins
            const pulse = 0.72 + Math.sin(time * 2.5 + tile.seed * 10) * 0.22;
            ctx.save();
            ctx.strokeStyle = `rgba(255, 171, 0, ${pulse})`;
            ctx.lineWidth = Math.max(1.8, ts * 0.075);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(px + ts * 0.2, py + ts * 0.25);
            ctx.lineTo(px + ts * 0.52, py + ts * 0.48);
            ctx.lineTo(px + ts * 0.8, py + ts * 0.32);
            ctx.moveTo(px + ts * 0.52, py + ts * 0.48);
            ctx.lineTo(px + ts * 0.35, py + ts * 0.78);
            ctx.stroke();

            // Golden mineral nuggets
            ctx.fillStyle = '#ffd54f';
            ctx.beginPath();
            ctx.arc(px + ts * 0.52, py + ts * 0.48, ts * 0.085, 0, Math.PI * 2);
            ctx.arc(px + ts * 0.74, py + ts * 0.7, ts * 0.06, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Dig progress crack overlay
          if (tile.digHp < tile.maxDigHp) {
            const pct = 1 - tile.digHp / tile.maxDigHp;
            ctx.fillStyle = `rgba(255, 171, 0, ${0.15 + pct * 0.25})`;
            ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
            // Thin progress bar at bottom
            ctx.fillStyle = 'rgba(0,0,0,0.65)';
            ctx.fillRect(px + 3, py + ts - 6, ts - 6, 3);
            ctx.fillStyle = COLORS.veinGold;
            ctx.fillRect(px + 3, py + ts - 6, (ts - 6) * pct, 3);
          }

          // Marked for dig bracket indicator
          if (tile.markedForDig) {
            const blink = 0.55 + Math.sin(time * 6) * 0.35;
            ctx.strokeStyle = `rgba(255, 171, 0, ${blink})`;
            ctx.lineWidth = 1.6;
            const m = 4;
            const b = ts * 0.24;
            ctx.beginPath();
            // 4 corner brackets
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
        } else {
          // Bunker floor
          ctx.fillStyle = COLORS.floorBase;
          ctx.fillRect(px, py, ts, ts);
          ctx.strokeStyle = COLORS.floorSeam;
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

          // Subtle corner rivets on floor plates
          ctx.fillStyle = 'rgba(148, 163, 184, 0.1)';
          ctx.fillRect(px + 3, py + 3, 2, 2);
          ctx.fillRect(px + ts - 5, py + ts - 5, 2, 2);

          if (tile.type === 'breach') {
            this.drawBreachTile(px, py, ts, time);
          }
        }
      }
    }
  }

  private drawBreachTile(px: number, py: number, ts: number, time: number): void {
    const { ctx } = this;
    const cx = px + ts / 2;
    const cy = py + ts / 2;
    const pulse = 0.5 + Math.sin(time * 4.5) * 0.5;

    const grad = ctx.createRadialGradient(cx, cy, ts * 0.08, cx, cy, ts * 0.52);
    grad.addColorStop(0, `rgba(255, 61, 90, ${0.55 + pulse * 0.3})`);
    grad.addColorStop(0.6, `rgba(255, 109, 0, ${0.22 + pulse * 0.15})`);
    grad.addColorStop(1, 'rgba(15, 20, 25, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, ts, ts);

    ctx.strokeStyle = COLORS.breach;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * (0.24 + pulse * 0.08), 0, Math.PI * 2);
    ctx.stroke();

    // Inner dark rift
    ctx.fillStyle = '#090d12';
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawCablesAndRelays(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
    const { grid, time } = state;

    const connectsToCable = (x: number, y: number): boolean => {
      const t = grid.getTile(x, y);
      if (!t) return false;
      if (t.type === 'core') return true;
      if (!t.building) return false;
      return t.building.type !== 'bulkhead';
    };

    const pulse = 0.78 + Math.sin(time * 5.2) * 0.22;

    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        const b = grid.tiles[y][x].building;
        if (!b || (b.type !== 'cable' && b.type !== 'relay')) continue;

        const cx = (x + 0.5) * ts;
        const cy = (y + 0.5) * ts;
        const isPowered = b.powerState === 'powered';
        const isBroken = b.broken;

        // Draw orthogonal cable arms
        ctx.save();
        ctx.lineCap = 'round';

        const drawArm = (dx: number, dy: number) => {
          const ex = cx + dx * (ts * 0.5);
          const ey = cy + dy * (ts * 0.5);

          // Outer conduit casing
          ctx.strokeStyle = '#0c1117';
          ctx.lineWidth = Math.max(5, ts * 0.2);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          if (isBroken) {
            // Severed gap with red/amber ends
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = Math.max(2.5, ts * 0.1);
            ctx.beginPath();
            ctx.moveTo(cx + dx * ts * 0.24, cy + dy * ts * 0.24);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          } else {
            ctx.strokeStyle = isPowered
              ? `rgba(0, 229, 255, ${pulse})`
              : COLORS.powerOff;
            ctx.lineWidth = Math.max(2.5, ts * 0.1);
            if (isPowered) {
              ctx.shadowColor = COLORS.powerActive;
              ctx.shadowBlur = 7;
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

        // Center junction node
        if (b.type === 'cable') {
          ctx.fillStyle = isBroken
            ? COLORS.overload
            : isPowered
            ? COLORS.powerActive
            : anyNeighbor
            ? '#64748b'
            : '#475569';
          ctx.beginPath();
          ctx.arc(cx, cy, ts * (isBroken ? 0.13 : 0.11), 0, Math.PI * 2);
          ctx.fill();

          if (isBroken) {
            // Draw tiny X cut mark
            ctx.strokeStyle = COLORS.warning;
            ctx.lineWidth = 1.8;
            const r = ts * 0.18;
            ctx.beginPath();
            ctx.moveTo(cx - r, cy - r);
            ctx.lineTo(cx + r, cy + r);
            ctx.moveTo(cx + r, cy - r);
            ctx.lineTo(cx - r, cy + r);
            ctx.stroke();
          }
        } else if (b.type === 'relay') {
          // Industrial Switch / Relay housing
          const box = ts * 0.56;
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? isPowered
              ? COLORS.powerActive
              : '#94a3b8'
            : COLORS.warning;
          ctx.lineWidth = 2;
          ctx.fillRect(cx - box / 2, cy - box / 2, box, box);
          ctx.strokeRect(cx - box / 2, cy - box / 2, box, box);

          // Switch contact lever graphic
          ctx.strokeStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? '#38f6ff'
            : COLORS.warning;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(cx - box * 0.28, cy);
          if (b.relayClosed && !isBroken) {
            ctx.lineTo(cx + box * 0.28, cy);
          } else {
            ctx.lineTo(cx + box * 0.16, cy - box * 0.28);
          }
          ctx.stroke();

          // Status LED dot
          ctx.fillStyle = isBroken
            ? COLORS.overload
            : b.relayClosed
            ? '#00e5ff'
            : '#ffab00';
          ctx.beginPath();
          ctx.arc(cx, cy + box * 0.26, ts * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();

        if (!b.broken && b.hp < b.maxHp) {
          this.drawHpBar(cx, cy - ts * 0.42, ts * 0.72, b.hp / b.maxHp);
        }
      }
    }
  }

  private drawPowerFlowParticles(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
    const { powerSummary, time } = state;

    ctx.save();
    ctx.fillStyle = '#a5f3fc';
    ctx.shadowColor = COLORS.powerActive;
    ctx.shadowBlur = 8;

    const speed = 1.6; // tiles per second
    for (const edge of powerSummary.flowEdges) {
      const phase = (time * speed - edge.dist * 0.28) % 1;
      const t = phase < 0 ? phase + 1 : phase;
      const x = (edge.from.x + 0.5 + (edge.to.x - edge.from.x) * t) * ts;
      const y = (edge.from.y + 0.5 + (edge.to.y - edge.from.y) * t) * ts;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.8, ts * 0.065), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCore(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
    const cx = (CORE_POS.x + 0.5) * ts;
    const cy = (CORE_POS.y + 0.5) * ts;
    const hpRatio = Math.max(0, state.coreHp / CORE_MAX_HP);
    const pulse = 0.75 + Math.sin(state.time * 3.5) * 0.25;

    ctx.save();

    // Ambient reactor glow
    const grad = ctx.createRadialGradient(cx, cy, ts * 0.1, cx, cy, ts * 0.85);
    grad.addColorStop(0, `rgba(0, 229, 255, ${0.38 * pulse})`);
    grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Armored octagon housing
    ctx.fillStyle = '#131d28';
    ctx.strokeStyle = hpRatio > 0.35 ? COLORS.powerActive : COLORS.overload;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const r = ts * 0.44;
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

    // Rotating energy ring
    ctx.strokeStyle = '#38f6ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.27, state.time * 1.4, state.time * 1.4 + Math.PI * 1.35);
    ctx.stroke();

    // Inner bright core
    ctx.fillStyle = '#e0faff';
    ctx.shadowColor = COLORS.powerActive;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * (0.14 + pulse * 0.03), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (hpRatio < 1) {
      this.drawHpBar(cx, cy - ts * 0.56, ts * 0.95, hpRatio, true);
    }
  }

  private drawStructures(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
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

        // Overload / Unpowered warning badge on towers
        if ((b.type === 'laser' || b.type === 'tesla') && b.powerState !== 'powered') {
          const flash = Math.sin(time * 9) > 0;
          if (flash) {
            ctx.save();
            ctx.fillStyle = b.powerState === 'overload' ? COLORS.overload : COLORS.warning;
            ctx.font = `bold ${Math.max(10, Math.floor(ts * 0.34))}px monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('⚡', cx, cy - ts * 0.34);
            ctx.restore();
          }
        }

        if (b.hp < b.maxHp) {
          this.drawHpBar(cx, cy - ts * 0.46, ts * 0.78, b.hp / b.maxHp);
        }
      }
    }
  }

  private drawBulkhead(b: Building, cx: number, cy: number, ts: number): void {
    const { ctx } = this;
    const s = ts * 0.86;
    const x0 = cx - s / 2;
    const y0 = cy - s / 2;

    ctx.fillStyle = '#334155';
    ctx.fillRect(x0, y0, s, s);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 1, y0 + 1, s - 2, s - 2);

    // Armored X reinforcement
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0 + 4);
    ctx.lineTo(x0 + s - 4, y0 + s - 4);
    ctx.moveTo(x0 + s - 4, y0 + 4);
    ctx.lineTo(x0 + 4, y0 + s - 4);
    ctx.stroke();

    // Hazard stripe bar
    ctx.fillStyle = b.hp < b.maxHp * 0.4 ? COLORS.overload : '#94a3b8';
    ctx.fillRect(cx - s * 0.28, cy - 2, s * 0.56, 4);
  }

  private drawGenerator(b: Building, cx: number, cy: number, ts: number): void {
    const { ctx } = this;
    const r = ts * 0.38;

    ctx.save();
    ctx.fillStyle = '#16222f';
    ctx.strokeStyle = b.broken ? COLORS.overload : COLORS.powerActive;
    ctx.lineWidth = 2;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);

    // Spinning turbine blades
    ctx.translate(cx, cy);
    ctx.rotate(b.spinAngle);
    ctx.strokeStyle = b.broken ? '#64748b' : '#38f6ff';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
      ctx.stroke();
    }
    ctx.fillStyle = b.broken ? COLORS.overload : '#e0faff';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.1, 0, Math.PI * 2);
    ctx.fill();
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
    ctx.fillStyle = '#1b2633';
    ctx.strokeStyle = powered
      ? COLORS.powerActive
      : overload && Math.sin(time * 10) > 0
      ? COLORS.overload
      : '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating turret head + barrel
    ctx.translate(cx, cy);
    ctx.rotate(b.angle);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, -ts * 0.08, ts * 0.38, ts * 0.16);
    ctx.fillStyle = powered ? '#38f6ff' : '#64748b';
    ctx.fillRect(ts * 0.24, -ts * 0.04, ts * 0.16, ts * 0.08);

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = powered ? '#00e5ff' : overload ? COLORS.overload : '#475569';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.08, 0, Math.PI * 2);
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
    // Square heavy insulator base
    const s = ts * 0.72;
    ctx.fillStyle = '#1a2330';
    ctx.strokeStyle = powered
      ? '#38bdf8'
      : overload && Math.sin(time * 10) > 0
      ? COLORS.overload
      : '#475569';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.strokeRect(cx - s / 2, cy - s / 2, s, s);

    // Copper/steel coil rings
    ctx.strokeStyle = powered ? '#38f6ff' : '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.27, 0, Math.PI * 2);
    ctx.stroke();

    // Central emitter orb
    ctx.fillStyle = powered ? '#e0faff' : '#475569';
    if (powered) {
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 10 + Math.sin(time * 12) * 4;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDrones(state: RenderState): void {
    const { ctx, tileSize: ts } = this;

    for (const d of state.drones) {
      const x = d.x * ts;
      const y = d.y * ts + Math.sin(d.bobPhase) * 1.6;

      // Mining / welding beam
      if (d.beamActive && d.targetTile) {
        const tx = (d.targetTile.x + 0.5) * ts;
        const ty = (d.targetTile.y + 0.5) * ts;
        ctx.save();
        ctx.strokeStyle = d.task === 'repair' ? COLORS.powerActive : COLORS.veinGold;
        ctx.lineWidth = 2;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      }

      // Drone chassis
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(d.angle);

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = d.task === 'repair' ? COLORS.powerActive : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Forward visor / tool emitter
      ctx.fillStyle = d.task === 'dig' ? COLORS.veinGold : '#38f6ff';
      ctx.beginPath();
      ctx.arc(ts * 0.11, 0, ts * 0.065, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawEnemies(state: RenderState): void {
    const { ctx, tileSize: ts } = this;

    for (const e of state.enemies) {
      const x = e.x * ts;
      const y = e.y * ts;
      const spec = ENEMY_SPECS[e.type];
      const r = e.radius * ts;

      ctx.save();
      ctx.translate(x, y);

      // Slowed electric frost ring
      if (e.slowTimer > 0) {
        ctx.strokeStyle = 'rgba(56, 246, 255, 0.8)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(e.angle);
      const fill = e.hitFlash > 0 ? '#ffffff' : spec.color;

      if (e.type === 'infiltrator') {
        // Fast sleek chevron drone
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(r * 1.15, 0);
        ctx.lineTo(-r * 0.85, -r * 0.82);
        ctx.lineTo(-r * 0.35, 0);
        ctx.lineTo(-r * 0.85, r * 0.82);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'saboteur') {
        // Pincer cable-cutter drone
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.fill();
        // Cutter mandibles
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(r * 0.4, -r * 0.55);
        ctx.lineTo(r * 1.15, -r * 0.22);
        ctx.moveTo(r * 0.4, r * 0.55);
        ctx.lineTo(r * 1.15, r * 0.22);
        ctx.stroke();
      } else {
        // Driller Tank: heavy armored hull + spinning front auger
        ctx.fillStyle = '#3b0764';
        ctx.strokeStyle = fill;
        ctx.lineWidth = 2.2;
        ctx.fillRect(-r * 0.9, -r * 0.78, r * 1.45, r * 1.56);
        ctx.strokeRect(-r * 0.9, -r * 0.78, r * 1.45, r * 1.56);
        // Spinning drill cone
        ctx.fillStyle = spec.accent;
        ctx.beginPath();
        ctx.moveTo(r * 1.25, 0);
        ctx.lineTo(r * 0.52, -r * 0.55);
        ctx.lineTo(r * 0.52, r * 0.55);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (e.hp < e.maxHp) {
        this.drawHpBar(x, y - r - 6, ts * 0.72, e.hp / e.maxHp);
      }
    }
  }

  private drawFX(state: RenderState): void {
    const { ctx, tileSize: ts } = this;

    // Laser beams
    for (const l of state.lasers) {
      const alpha = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(l.x1 * ts, l.y1 * ts);
      ctx.lineTo(l.x2 * ts, l.y2 * ts);
      ctx.stroke();
      ctx.restore();
    }

    // Jagged Tesla lightning arcs
    for (const arc of state.arcs) {
      const alpha = Math.max(0, arc.life / arc.maxLife);
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      arc.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x * ts, p.y * ts);
        else ctx.lineTo(p.x * ts, p.y * ts);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Sparks & debris particles
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * ts - p.size / 2, p.y * ts - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    // Floating status / metal texts
    ctx.save();
    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x * ts, ft.y * ts);
    }
    ctx.restore();
  }

  private drawHoverPreview(state: RenderState): void {
    const { ctx, tileSize: ts } = this;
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

      // Transparent range circle when placing Laser or Tesla
      if (spec.range > 0) {
        ctx.save();
        ctx.fillStyle = valid
          ? 'rgba(0, 229, 255, 0.09)'
          : 'rgba(255, 61, 90, 0.08)';
        ctx.strokeStyle = valid
          ? 'rgba(0, 229, 255, 0.55)'
          : 'rgba(255, 61, 90, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, spec.range * ts, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Highlight cell border
    ctx.save();
    ctx.fillStyle = valid
      ? 'rgba(0, 229, 255, 0.14)'
      : 'rgba(255, 61, 90, 0.16)';
    ctx.strokeStyle = previewColor;
    ctx.lineWidth = 2;
    ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
    ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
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
    const h = thick ? 5 : 3;
    const x = cx - width / 2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(x, y, width, h);
    ctx.fillStyle =
      ratio > 0.55 ? '#22c55e' : ratio > 0.25 ? COLORS.warning : COLORS.overload;
    ctx.fillRect(x, y, width * Math.max(0, Math.min(1, ratio)), h);
  }
}
