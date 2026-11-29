import { SoundEngine } from './audio';
import {
  BUILDING_SPECS,
  COLORS,
  CORE_MAX_HP,
  CORE_POS,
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
import { findEnemyPath } from './pathfinding';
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
  TutorialStep,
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
  private previewPaths: GridPos[][] = [];

  private metal = STARTING_METAL;
  private coreHp = CORE_MAX_HP;
  private wave = 0;
  private waveActive = false;
  private waitingFirstWave = true;
  private waveSchedule: WaveSpawnEntry[] = [];
  private waveElapsed = 0;
  private prepTimer = PREP_TIME_SECONDS;
  private kills = 0;

  private paused = false;
  private speed: 1 | 2 = 1;
  private gameOver = false;
  private victory = false;
  private endlessMode = false;

  // Interactive tutorial state
  private tutorialStep: TutorialStep = 'dig';
  private tutCablesPlaced = 0;
  private tutorialCompletedCount = 0;

  private activeTool: ToolType = 'dig';
  private hoverTile: GridPos | null = null;
  private pointerDown = false;
  private isPanning = false;
  private panLastX = 0;
  private panLastY = 0;
  private lastDragKey = '';
  private digDragAction: 'mark' | 'unmark' | null = null;

  // Keyboard camera panning
  private keysHeld = new Set<string>();

  private simTime = 0;
  private lastFrameTs = 0;
  private rafId = 0;
  private hudThrottle = 0;
  private shakeIntensity = 0;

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
    this.recomputePreviewPaths();

    this.bindCanvasEvents(canvas);
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('keydown', (e) => this.keysHeld.add(e.key.toLowerCase()));
    window.addEventListener('keyup', (e) => this.keysHeld.delete(e.key.toLowerCase()));
    this.emitHud();
  }

  public start(): void {
    this.lastFrameTs = performance.now();
    const loop = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (ts - this.lastFrameTs) / 1000));
      this.lastFrameTs = ts;
      this.handleCameraKeys(rawDt);
      this.tick(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  public resetGame(keepTutorialDone = false): void {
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
    this.waitingFirstWave = true;
    this.waveSchedule = [];
    this.waveElapsed = 0;
    this.prepTimer = PREP_TIME_SECONDS;
    this.kills = 0;
    this.paused = false;
    this.speed = 1;
    this.gameOver = false;
    this.victory = false;
    this.endlessMode = false;
    this.tutorialStep = keepTutorialDone ? 'done' : 'dig';
    this.tutCablesPlaced = 0;
    this.activeTool = 'dig';
    this.renderer.resetCamera();
    this.powerSummary = recalculatePowerGrid(this.grid);
    this.recomputePreviewPaths();
    this.emitHud();
  }

  public continueEndless(): void {
    this.victory = false;
    this.endlessMode = true;
    this.paused = false;
    this.prepTimer = 25;
    this.emitHud();
  }

  public skipTutorial(): void {
    this.tutorialStep = 'done';
    if (this.wave === 0) {
      this.waitingFirstWave = false;
      this.prepTimer = PREP_TIME_SECONDS;
    }
    this.emitHud();
  }

  public restartTutorial(): void {
    this.tutorialStep = 'dig';
    this.tutCablesPlaced = 0;
    this.tutorialCompletedCount = 0;
    this.activeTool = 'dig';
    this.emitHud();
  }

  private advanceTutorial(next: TutorialStep, fx?: number, fy?: number): void {
    this.tutorialStep = next;
    this.tutorialCompletedCount++;
    this.sound.playTutorialStep();
    if (next === 'launch' && this.wave === 0) {
      this.waitingFirstWave = false;
      this.prepTimer = PREP_TIME_SECONDS;
    }
    if (fx !== undefined && fy !== undefined) {
      this.floatingTexts.push({
        x: fx,
        y: fy - 0.35,
        text: '✓ STEP COMPLETATO!',
        color: '#22c55e',
        life: 1.15,
        maxLife: 1.15,
      });
    }
  }

  public zoomIn(): void {
    this.renderer.setZoom(this.renderer.zoom + 0.2);
    this.emitHud();
  }

  public zoomOut(): void {
    this.renderer.setZoom(this.renderer.zoom - 0.2);
    this.emitHud();
  }

  public resetCamera(): void {
    this.renderer.resetCamera();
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

  public toggleSpeed(): void {
    this.speed = this.speed === 1 ? 2 : 1;
    this.emitHud();
  }

  public clearDigMarks(): void {
    let cleared = 0;
    for (let y = 0; y < this.grid.rows; y++) {
      for (let x = 0; x < this.grid.cols; x++) {
        if (this.grid.tiles[y][x].markedForDig) {
          this.grid.tiles[y][x].markedForDig = false;
          cleared++;
        }
      }
    }
    if (cleared > 0) {
      this.sound.playSwitch(false);
      this.emitHud();
    }
  }

  public toggleMute(): void {
    this.sound.toggleMute();
    this.emitHud();
  }

  public launchWaveNow(): void {
    if (this.gameOver || this.victory || this.waveActive) return;
    if (this.paused) {
      this.paused = false;
    }
    if (!this.waitingFirstWave && this.wave > 0) {
      const bonus = Math.floor(this.prepTimer * 1.1);
      if (bonus > 0) this.addMetal(bonus);
    }
    this.waitingFirstWave = false;
    if (this.tutorialStep !== 'done') {
      this.tutorialStep = 'done';
      this.tutorialCompletedCount++;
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

  private recomputePreviewPaths(): void {
    const nextWave = this.wave + 1;
    const activeBreaches = nextWave === 1 ? 1 : nextWave === 2 ? 2 : this.grid.breaches.length;
    const paths: GridPos[][] = [];
    for (let i = 0; i < Math.min(activeBreaches, this.grid.breaches.length); i++) {
      const b = this.grid.breaches[i];
      const p = findEnemyPath(this.grid, b, CORE_POS, 'infiltrator');
      if (p.length > 0) {
        paths.push([b, ...p]);
      }
    }
    this.previewPaths = paths;
  }

  private getTutorialTargets(): GridPos[] {
    if (this.tutorialStep === 'dig') {
      // Point to the guaranteed Metal Vein next to the central chamber
      const t1 = this.grid.getTile(CORE_POS.x - 3, CORE_POS.y - 2);
      const t2 = this.grid.getTile(CORE_POS.x - 3, CORE_POS.y - 1);
      const res: GridPos[] = [];
      if (t1 && (t1.type === 'metal_vein' || t1.type === 'rock')) res.push({ x: t1.x, y: t1.y });
      if (t2 && (t2.type === 'metal_vein' || t2.type === 'rock')) res.push({ x: t2.x, y: t2.y });
      return res;
    }
    if (this.tutorialStep === 'cable') {
      return [
        { x: CORE_POS.x - 2, y: CORE_POS.y },
        { x: CORE_POS.x - 2, y: CORE_POS.y - 1 },
      ];
    }
    if (this.tutorialStep === 'laser') {
      return [{ x: CORE_POS.x - 1, y: CORE_POS.y - 1 }];
    }
    return [];
  }

  private addMetal(amount: number, x?: number, y?: number, label?: string): void {
    this.metal += amount;
    if (x !== undefined && y !== undefined) {
      this.floatingTexts.push({
        x,
        y,
        text: label ?? `+${amount}`,
        color: COLORS.veinGold,
        life: 0.95,
        maxLife: 0.95,
      });
    }
  }

  private triggerShake(amount: number): void {
    this.shakeIntensity = Math.min(10, Math.max(this.shakeIntensity, amount));
  }

  private damageCore(amount: number): void {
    if (this.gameOver) return;
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.sound.playCoreHit();
    this.triggerShake(4.2);
    if (this.coreHp <= 0) {
      this.gameOver = true;
      this.paused = true;
    }
    this.emitHud();
  }

  private handleCameraKeys(dt: number): void {
    const panSpeed = 360 * dt;
    let moved = false;
    if (this.keysHeld.has('arrowleft') || this.keysHeld.has('a')) {
      this.renderer.panBy(panSpeed, 0);
      moved = true;
    }
    if (this.keysHeld.has('arrowright') || this.keysHeld.has('d')) {
      this.renderer.panBy(-panSpeed, 0);
      moved = true;
    }
    if (this.keysHeld.has('arrowup') || this.keysHeld.has('w')) {
      this.renderer.panBy(0, panSpeed);
      moved = true;
    }
    if (this.keysHeld.has('arrowdown') || this.keysHeld.has('s')) {
      this.renderer.panBy(0, -panSpeed);
      moved = true;
    }
    if (moved) {
      this.hoverTile = null;
    }
  }

  private tick(rawDt: number): void {
    if (!this.paused && !this.gameOver && !this.victory) {
      const dt = rawDt * this.speed;
      this.simTime += dt;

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
          const clearBonus = 30 + this.wave * 10;
          this.addMetal(clearBonus);
          if (!this.endlessMode && this.wave >= VICTORY_WAVE) {
            this.victory = true;
            this.paused = true;
          } else {
            this.prepTimer = PREP_TIME_SECONDS;
            this.recomputePreviewPaths();
          }
          this.emitHud();
        }
      } else if (!this.waitingFirstWave) {
        // Countdown only runs AFTER Wave 1 has started; before Wave 1, player has unlimited prep time!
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
        triggerShake: (amt) => this.triggerShake(amt),
      };

      updateDrones(entityCtx, dt);
      updateBuildings(entityCtx, dt);
      updateEnemies(entityCtx, dt);
      updateEffects(entityCtx, dt);

      if (this.powerDirty) {
        this.powerDirty = false;
        this.powerSummary = recalculatePowerGrid(this.grid);
        this.recomputePreviewPaths();
      }
    }

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 24);
    }

    this.hudThrottle += rawDt;
    if (this.hudThrottle >= 0.12) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private render(): void {
    const shakeX =
      this.shakeIntensity > 0.1
        ? (Math.random() * 2 - 1) * this.shakeIntensity
        : 0;
    const shakeY =
      this.shakeIntensity > 0.1
        ? (Math.random() * 2 - 1) * this.shakeIntensity
        : 0;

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
      tutorialStep: this.tutorialStep,
      tutorialTargets: this.getTutorialTargets(),
      previewPaths: this.previewPaths,
      showPreviewPaths: !this.waveActive,
      shakeX,
      shakeY,
    });
  }

  private bindCanvasEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mouse wheel zoom
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.14 : -0.14;
        this.renderer.setZoom(this.renderer.zoom + delta);
        this.emitHud();
      },
      { passive: false }
    );

    canvas.addEventListener('pointerdown', (e) => {
      // Middle-click or Shift+left-click pans the camera
      if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
        this.isPanning = true;
        this.panLastX = e.clientX;
        this.panLastY = e.clientY;
        return;
      }

      const pos = this.renderer.screenToTile(e.clientX, e.clientY);
      this.hoverTile = pos;
      if (!pos) return;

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
      if (this.activeTool === 'dig') {
        const t = this.grid.getTile(pos.x, pos.y);
        if (t && (t.type === 'rock' || t.type === 'metal_vein')) {
          this.digDragAction = t.markedForDig ? 'unmark' : 'mark';
        } else {
          this.digDragAction = null;
        }
      } else {
        this.digDragAction = null;
      }
      this.applyToolAt(pos.x, pos.y, false);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (this.isPanning) {
        this.renderer.panBy(e.clientX - this.panLastX, e.clientY - this.panLastY);
        this.panLastX = e.clientX;
        this.panLastY = e.clientY;
        return;
      }

      const hoverPos = this.renderer.screenToTile(e.clientX, e.clientY);
      this.hoverTile = hoverPos;
      if (!this.pointerDown) return;

      // Require cursor to enter the inner 64% of a tile while dragging so grazing corners never misclicks!
      const dragPos = this.renderer.screenToTile(e.clientX, e.clientY, 0.18);
      if (!dragPos) return;

      const key = `${dragPos.x},${dragPos.y}`;
      if (key === this.lastDragKey) return;
      this.lastDragKey = key;
      if (
        this.activeTool === 'dig' ||
        this.activeTool === 'cable' ||
        this.activeTool === 'bulkhead' ||
        this.activeTool === 'demolish'
      ) {
        this.applyToolAt(dragPos.x, dragPos.y, true);
      }
    });

    window.addEventListener('pointerup', () => {
      this.pointerDown = false;
      this.isPanning = false;
      this.lastDragKey = '';
      this.digDragAction = null;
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

    // Clicking an existing Relay toggles it immediately from any non-demolish tool!
    if (
      !isDrag &&
      tile.building?.type === 'relay' &&
      !tile.building.broken &&
      this.activeTool !== 'demolish'
    ) {
      this.toggleRelayAt(x, y);
      return;
    }

    if (this.activeTool === 'select') return;

    if (this.activeTool === 'dig') {
      if (tile.type === 'rock' || tile.type === 'metal_vein') {
        const wantMark = this.digDragAction
          ? this.digDragAction === 'mark'
          : !tile.markedForDig;
        if (wantMark && !tile.markedForDig) {
          tile.markedForDig = true;
          this.sound.playSwitch(true);
          if (this.tutorialStep === 'dig') {
            this.activeTool = 'cable';
            this.advanceTutorial('cable', x + 0.5, y + 0.5);
          }
          this.emitHud();
        } else if (!wantMark && tile.markedForDig) {
          tile.markedForDig = false;
          this.sound.playSwitch(false);
          this.emitHud();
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
        this.recomputePreviewPaths();
        this.emitHud();
      }
      return;
    }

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

    if (tile.building?.type === 'cable' && bType === 'relay') {
      this.metal += Math.floor(BUILDING_SPECS.cable.cost * 0.5);
    }

    const placed = this.grid.placeBuilding(x, y, bType);
    if (placed) {
      this.metal -= spec.cost;
      this.sound.playBuild();
      spawnParticles(this.particles, x + 0.5, y + 0.5, COLORS.powerActive, 6, 1.8, 2, 0.3);
      this.powerSummary = recalculatePowerGrid(this.grid);
      this.recomputePreviewPaths();

      // Advance interactive tutorial naturally with celebratory feedback
      if (this.tutorialStep === 'cable' && bType === 'cable') {
        this.tutCablesPlaced++;
        if (this.tutCablesPlaced >= 2) {
          this.activeTool = 'laser';
          this.advanceTutorial('laser', x + 0.5, y + 0.5);
        }
      } else if (this.tutorialStep === 'laser' && (bType === 'laser' || bType === 'tesla')) {
        this.advanceTutorial('launch', x + 0.5, y + 0.5);
      }

      this.emitHud();
    }
  }

  private getHoverInfo(): string {
    if (!this.hoverTile) return 'Muovi il cursore sulla mappa · Rotella per Zoom · WASD/Shift+Trascina per spostare';
    const tile = this.grid.getTile(this.hoverTile.x, this.hoverTile.y);
    if (!tile) return '';

    if (tile.type === 'core') {
      return `Nucleo Centrale — ${Math.ceil(this.coreHp)}/${CORE_MAX_HP} HP · Genera 60 MW`;
    }
    if (tile.type === 'breach') {
      return 'Breccia Nemica — Da qui arrivano le ondate!';
    }
    if (tile.type === 'metal_vein') {
      return tile.markedForDig
        ? 'Vena di Metallo (+55 M) — Marcata: un Drone la scaverà a breve'
        : 'Vena di Metallo (+55 M) — Usa Scava per estrarre molto Metallo';
    }
    if (tile.type === 'rock') {
      return tile.markedForDig
        ? 'Roccia (+16 M) — Marcata per scavo'
        : 'Roccia (+16 M) — Usa Scava per aprire nuovi corridoi';
    }
    if (tile.building) {
      const b = tile.building;
      const spec = BUILDING_SPECS[b.type];
      if (b.broken) return `${spec.name} — GUASTO! I Droni lo ripareranno automaticamente`;
      if (b.type === 'laser' || b.type === 'tesla') {
        const st =
          b.powerState === 'powered'
            ? 'ALIMENTATA'
            : b.powerState === 'overload'
            ? 'SOVRACCARICO (costruisci un Generatore!)'
            : 'SENZA CORRENTE (collega un cavo)';
        return `${spec.name} — ${st} · ${Math.ceil(b.hp)}/${b.maxHp} HP`;
      }
      return `${spec.name} — ${Math.ceil(b.hp)}/${b.maxHp} HP`;
    }
    return 'Pavimento Bunker — Costruibile';
  }

  private getTutorialProgressLabel(): string {
    switch (this.tutorialStep) {
      case 'dig':
        return '1/4';
      case 'cable':
        return `2/4 (${this.tutCablesPlaced}/2)`;
      case 'laser':
        return '3/4';
      case 'launch':
        return '4/4';
      default:
        return '';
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
    if (idle > 0) parts.push(`${idle} pronti`);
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
      waitingFirstWave: this.waitingFirstWave,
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
      tutorialStep: this.tutorialStep,
      tutorialProgress: this.getTutorialProgressLabel(),
      tutorialCompletedCount: this.tutorialCompletedCount,
      hoverInfo: this.getHoverInfo(),
      zoomPercent: Math.round(this.renderer.zoom * 100),
      markedDigCount: this.countMarkedDigTiles(),
    });
  }

  private countMarkedDigTiles(): number {
    let count = 0;
    for (let y = 0; y < this.grid.rows; y++) {
      for (let x = 0; x < this.grid.cols; x++) {
        if (this.grid.tiles[y][x].markedForDig) count++;
      }
    }
    return count;
  }
}
