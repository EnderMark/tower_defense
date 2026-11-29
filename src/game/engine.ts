import { SoundEngine } from './audio';
import {
  BUILDING_SPECS,
  COLORS,
  CORE_MAX_HP,
  PREP_TIME_SECONDS,
  STARTING_DRONES,
  STARTING_METAL,
  VICTORY_WAVE,
} from './constants';
import {
  EntityContext,
  buildWaveSchedule,
  createEnemy,
  createInitialDrones,
  spawnParticles,
  updateBuildings,
  updateDrones,
  updateEffects,
  updateEnemies,
} from './entities';
import { GameGrid } from './grid';
import { recalculatePowerGrid } from './powerGrid';
import { GameRenderer } from './renderer';
import {
  Drone,
  Enemy,
  FloatingTextFX,
  GridPos,
  HudSnapshot,
  LaserBeamFX,
  LightningArcFX,
  ParticleFX,
  PowerNetworkSummary,
  ToolType,
  WaveSpawnEntry,
} from './types';

export class GameEngine {
  public grid: GameGrid;
  public renderer: GameRenderer;
  public sound: SoundEngine;

  private enemies: Enemy[] = [];
  private drones: Drone[] = [];
  private lasers: LaserBeamFX[] = [];
  private arcs: LightningArcFX[] = [];
  private particles: ParticleFX[] = [];
  private floatingTexts: FloatingTextFX[] = [];

  private powerSummary: PowerNetworkSummary;
  private powerDirty = false;

  private metal = STARTING_METAL;
  private coreHp = CORE_MAX_HP;
  private wave = 0;
  private waveActive = false;
  private waveSchedule: WaveSpawnEntry[] = [];
  private waveElapsed = 0;
  private prepTimer = PREP_TIME_SECONDS;
  private kills = 0;

  private paused = false;
  private speed: 1 | 2 = 1;
  private gameOver = false;
  private victory = false;
  private endlessMode = false;

  private activeTool: ToolType = 'dig';
  private hoverTile: GridPos | null = null;
  private pointerDown = false;
  private lastDragKey = '';

  private simTime = 0;
  private lastFrameTs = 0;
  private rafId = 0;
  private hudThrottle = 0;

  private onHudUpdate: (snap: HudSnapshot) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snap: HudSnapshot) => void
  ) {
    this.onHudUpdate = onHudUpdate;
    this.sound = new SoundEngine();
    this.renderer = new GameRenderer(canvas);
    this.grid = new GameGrid();
    this.drones = createInitialDrones(STARTING_DRONES);
    this.powerSummary = recalculatePowerGrid(this.grid);

    this.bindCanvasEvents(canvas);
    window.addEventListener('resize', () => this.renderer.resize());
    this.emitHud();
  }

  public start(): void {
    this.lastFrameTs = performance.now();
    const loop = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (ts - this.lastFrameTs) / 1000));
      this.lastFrameTs = ts;
      this.tick(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  public resetGame(): void {
    this.grid = new GameGrid(Date.now() & 0xffff);
    this.enemies = [];
    this.drones = createInitialDrones(STARTING_DRONES);
    this.lasers = [];
    this.arcs = [];
    this.particles = [];
    this.floatingTexts = [];
    this.metal = STARTING_METAL;
    this.coreHp = CORE_MAX_HP;
    this.wave = 0;
    this.waveActive = false;
    this.waveSchedule = [];
    this.waveElapsed = 0;
    this.prepTimer = PREP_TIME_SECONDS;
    this.kills = 0;
    this.paused = false;
    this.speed = 1;
    this.gameOver = false;
    this.victory = false;
    this.endlessMode = false;
    this.powerSummary = recalculatePowerGrid(this.grid);
    this.emitHud();
  }

  public continueEndless(): void {
    this.victory = false;
    this.endlessMode = true;
    this.paused = false;
    this.prepTimer = 15;
    this.emitHud();
  }

  public setTool(tool: ToolType): void {
    this.activeTool = tool;
    this.emitHud();
  }

  public togglePause(): void {
    if (this.gameOver || this.victory) return;
    this.paused = !this.paused;
    this.emitHud();
  }

  public setSpeed(s: 1 | 2): void {
    this.speed = s;
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.toggleMute();
    this.emitHud();
  }

  public launchWaveNow(): void {
    if (this.gameOver || this.victory || this.waveActive) return;
    // Small early-launch metal bonus
    const bonus = Math.floor(this.prepTimer * 1.2);
    if (bonus > 0 && this.wave > 0) {
      this.addMetal(bonus);
    }
    this.startNextWave();
  }

  private startNextWave(): void {
    this.wave++;
    this.waveActive = true;
    this.waveElapsed = 0;
    this.waveSchedule = buildWaveSchedule(this.wave, this.grid.breaches.length);
    this.sound.playWaveStart();
    this.emitHud();
  }

  private addMetal(amount: number, x?: number, y?: number, label?: string): void {
    this.metal += amount;
    if (x !== undefined && y !== undefined) {
      this.floatingTexts.push({
        x,
        y,
        text: label ?? `+${amount}`,
        color: COLORS.veinGold,
        life: 0.9,
        maxLife: 0.9,
      });
    }
  }

  private damageCore(amount: number): void {
    if (this.gameOver) return;
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.sound.playCoreHit();
    if (this.coreHp <= 0) {
      this.gameOver = true;
      this.paused = true;
    }
    this.emitHud();
  }

  private tick(rawDt: number): void {
    if (!this.paused && !this.gameOver && !this.victory) {
      const dt = rawDt * this.speed;
      this.simTime += dt;

      // Wave scheduling & prep timer
      if (this.waveActive) {
        this.waveElapsed += dt;
        while (
          this.waveSchedule.length > 0 &&
          this.waveSchedule[0].delay <= this.waveElapsed
        ) {
          const entry = this.waveSchedule.shift()!;
          const breach = this.grid.breaches[entry.breachIndex % this.grid.breaches.length];
          this.enemies.push(createEnemy(entry.type, breach, this.wave));
        }

        if (this.waveSchedule.length === 0 && this.enemies.length === 0) {
          this.waveActive = false;
          // Wave clear bonus
          const clearBonus = 25 + this.wave * 8;
          this.addMetal(clearBonus);
          if (!this.endlessMode && this.wave >= VICTORY_WAVE) {
            this.victory = true;
            this.paused = true;
          } else {
            this.prepTimer = PREP_TIME_SECONDS;
          }
          this.emitHud();
        }
      } else {
        this.prepTimer -= dt;
        if (this.prepTimer <= 0) {
          this.startNextWave();
        }
      }

      const entityCtx: EntityContext = {
        grid: this.grid,
        enemies: this.enemies,
        drones: this.drones,
        lasers: this.lasers,
        arcs: this.arcs,
        particles: this.particles,
        floatingTexts: this.floatingTexts,
        sound: this.sound,
        addMetal: (amt, x, y, lbl) => this.addMetal(amt, x, y, lbl),
        damageCore: (amt) => this.damageCore(amt),
        markPowerDirty: () => {
          this.powerDirty = true;
        },
        onEnemyKilled: () => {
          this.kills++;
        },
      };

      updateDrones(entityCtx, dt);
      updateBuildings(entityCtx, dt);
      updateEnemies(entityCtx, dt);
      updateEffects(entityCtx, dt);

      if (this.powerDirty) {
        this.powerDirty = false;
        this.powerSummary = recalculatePowerGrid(this.grid);
      }
    }

    this.hudThrottle += rawDt;
    if (this.hudThrottle >= 0.12) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private render(): void {
    this.renderer.render({
      grid: this.grid,
      powerSummary: this.powerSummary,
      enemies: this.enemies,
      drones: this.drones,
      lasers: this.lasers,
      arcs: this.arcs,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      coreHp: this.coreHp,
      time: this.simTime,
      hoverTile: this.hoverTile,
      activeTool: this.activeTool,
      metal: this.metal,
    });
  }

  private bindCanvasEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      const pos = this.renderer.screenToTile(e.clientX, e.clientY);
      this.hoverTile = pos;
      if (!pos) return;

      // Right-click: toggle relay if hovering one, unmark dig rock, or switch to select
      if (e.button === 2) {
        const tile = this.grid.getTile(pos.x, pos.y);
        if (tile?.building?.type === 'relay' && !tile.building.broken) {
          this.toggleRelayAt(pos.x, pos.y);
        } else if (tile?.markedForDig) {
          tile.markedForDig = false;
        } else {
          this.setTool('select');
        }
        return;
      }

      if (e.button !== 0) return;
      this.pointerDown = true;
      this.lastDragKey = `${pos.x},${pos.y}`;
      this.applyToolAt(pos.x, pos.y, false);
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = this.renderer.screenToTile(e.clientX, e.clientY);
      this.hoverTile = pos;
      if (!this.pointerDown || !pos) return;
      const key = `${pos.x},${pos.y}`;
      if (key === this.lastDragKey) return;
      this.lastDragKey = key;
      // Allow drag painting for dig, cable, bulkhead, demolish
      if (
        this.activeTool === 'dig' ||
        this.activeTool === 'cable' ||
        this.activeTool === 'bulkhead' ||
        this.activeTool === 'demolish'
      ) {
        this.applyToolAt(pos.x, pos.y, true);
      }
    });

    window.addEventListener('pointerup', () => {
      this.pointerDown = false;
      this.lastDragKey = '';
    });

    canvas.addEventListener('pointerleave', () => {
      this.hoverTile = null;
    });
  }

  private toggleRelayAt(x: number, y: number): void {
    const tile = this.grid.getTile(x, y);
    if (!tile?.building || tile.building.type !== 'relay' || tile.building.broken) return;
    tile.building.relayClosed = !tile.building.relayClosed;
    this.sound.playSwitch(tile.building.relayClosed);
    this.powerSummary = recalculatePowerGrid(this.grid);
    this.floatingTexts.push({
      x: x + 0.5,
      y: y + 0.2,
      text: tile.building.relayClosed ? 'RELAY ON' : 'RELAY OFF',
      color: tile.building.relayClosed ? COLORS.powerActive : COLORS.warning,
      life: 0.75,
      maxLife: 0.75,
    });
    this.emitHud();
  }

  private applyToolAt(x: number, y: number, isDrag: boolean): void {
    if (this.gameOver || this.victory) return;
    const tile = this.grid.getTile(x, y);
    if (!tile) return;

    // Clicking an existing Relay with Select or Relay tool toggles it immediately (even mid-wave!)
    if (
      !isDrag &&
      tile.building?.type === 'relay' &&
      !tile.building.broken &&
      (this.activeTool === 'select' || this.activeTool === 'relay')
    ) {
      this.toggleRelayAt(x, y);
      return;
    }

    if (this.activeTool === 'select') {
      return;
    }

    if (this.activeTool === 'dig') {
      if (tile.type === 'rock' || tile.type === 'metal_vein') {
        if (!tile.markedForDig) {
          tile.markedForDig = true;
          this.sound.playSwitch(true);
        } else if (!isDrag) {
          tile.markedForDig = false;
          this.sound.playSwitch(false);
        }
      }
      return;
    }

    if (this.activeTool === 'demolish') {
      if (tile.building) {
        const spec = BUILDING_SPECS[tile.building.type];
        const refund = Math.floor(spec.cost * 0.5);
        this.grid.removeBuilding(x, y);
        this.sound.playDemolish();
        this.addMetal(refund, x + 0.5, y + 0.3, `+${refund} M`);
        spawnParticles(this.particles, x + 0.5, y + 0.5, '#94a3b8', 8, 2.0, 2.2, 0.35);
        this.powerSummary = recalculatePowerGrid(this.grid);
        this.emitHud();
      }
      return;
    }

    // Building placement
    const bType = this.activeTool;
    const spec = BUILDING_SPECS[bType];
    if (!this.grid.canPlaceBuilding(x, y, bType)) return;
    if (this.metal < spec.cost) {
      if (!isDrag) {
        this.floatingTexts.push({
          x: x + 0.5,
          y: y + 0.2,
          text: 'METALLO INSUFF.',
          color: COLORS.overload,
          life: 0.85,
          maxLife: 0.85,
        });
      }
      return;
    }

    // If upgrading a cable directly into a relay, refund cable cost partially
    if (tile.building?.type === 'cable' && bType === 'relay') {
      this.metal += Math.floor(BUILDING_SPECS.cable.cost * 0.5);
    }

    const placed = this.grid.placeBuilding(x, y, bType);
    if (placed) {
      this.metal -= spec.cost;
      this.sound.playBuild();
      spawnParticles(this.particles, x + 0.5, y + 0.5, COLORS.powerActive, 6, 1.8, 2, 0.3);
      this.powerSummary = recalculatePowerGrid(this.grid);
      this.emitHud();
    }
  }

  private getDronesStatusSummary(): string {
    let repair = 0;
    let dig = 0;
    for (const d of this.drones) {
      if (d.task === 'repair') repair++;
      else if (d.task === 'dig') dig++;
    }
    const parts: string[] = [];
    if (repair > 0) parts.push(`${repair} rip`);
    if (dig > 0) parts.push(`${dig} scav`);
    const idle = this.drones.length - repair - dig;
    if (idle > 0) parts.push(`${idle} idle`);
    return parts.join(' · ');
  }

  private emitHud(): void {
    this.onHudUpdate({
      metal: this.metal,
      powerUsed: this.powerSummary.usedPower,
      powerSupply: this.powerSummary.totalSupply,
      powerDemand: this.powerSummary.totalDemand,
      overloadedCount: this.powerSummary.overloadedCount,
      brokenCableCount: this.powerSummary.brokenCableCount,
      coreHp: Math.ceil(this.coreHp),
      coreMaxHp: CORE_MAX_HP,
      wave: this.wave,
      waveActive: this.waveActive,
      prepTimer: Math.max(0, Math.ceil(this.prepTimer)),
      enemiesRemaining: this.enemies.length + this.waveSchedule.length,
      paused: this.paused,
      speed: this.speed,
      muted: this.sound.isMuted(),
      activeTool: this.activeTool,
      dronesStatus: this.getDronesStatusSummary(),
      gameOver: this.gameOver,
      victory: this.victory,
      kills: this.kills,
    });
  }
}
