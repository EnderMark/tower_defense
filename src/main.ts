import { TOOLBAR_TOOLS, VICTORY_WAVE } from './game/constants';
import { GameEngine } from './game/engine';
import { HudSnapshot, ToolType, TutorialStep } from './game/types';

type DockCategory = 'dig' | 'power' | 'defense' | 'demolish';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudMetal = document.getElementById('hud-metal')!;
const hudPower = document.getElementById('hud-power')!;
const hudPowerBar = document.getElementById('hud-power-bar')!;
const hudCoreBar = document.getElementById('hud-core-bar')!;
const hudCoreText = document.getElementById('hud-core-text')!;
const hudWave = document.getElementById('hud-wave')!;
const btnWave = document.getElementById('btn-wave') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
const btnSpeed = document.getElementById('btn-speed') as HTMLButtonElement;
const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
const btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
const alertBanner = document.getElementById('alert-banner')!;

const mainDockEl = document.getElementById('main-dock')!;
const subBarEl = document.getElementById('sub-bar')!;
const toolDescEl = document.getElementById('tool-desc')!;

const btnZoomIn = document.getElementById('btn-zoom-in')!;
const btnZoomOut = document.getElementById('btn-zoom-out')!;
const btnZoomReset = document.getElementById('btn-zoom-reset')!;

const tutorialCard = document.getElementById('tutorial-card')!;
const tutStepNum = document.getElementById('tut-step-num')!;
const tutStepsEl = document.getElementById('tut-steps')!;
const tutTitle = document.getElementById('tut-title')!;
const tutDesc = document.getElementById('tut-desc')!;
const btnSkipTut = document.getElementById('btn-skip-tut')!;

const endModal = document.getElementById('end-modal')!;
const modalCard = endModal.querySelector('.modal-card')!;
const endTitle = document.getElementById('end-title')!;
const endSubtitle = document.getElementById('end-subtitle')!;
const endWave = document.getElementById('end-wave')!;
const endKills = document.getElementById('end-kills')!;
const btnRestart = document.getElementById('btn-restart')!;
const btnEndless = document.getElementById('btn-endless')!;

const ICONS: Record<string, string> = {
  dig: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffab00" stroke-width="2.1"><path d="M14 4l6 6-9 9-6-6z"/><path d="M4 20l5-5"/></svg>`,
  power: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#00e5ff" stroke-width="2.1"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" fill="rgba(0,229,255,0.2)"/></svg>`,
  defense: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#38f6ff" stroke-width="2.1"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z"/></svg>`,
  demolish: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ff3d5a" stroke-width="2.1"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`,
  cable: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#00e5ff" stroke-width="2.4"><path d="M2 12h20M12 2v20"/><circle cx="12" cy="12" r="3" fill="#00e5ff"/></svg>`,
  relay: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#ffab00" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M7 13h4l4-5" stroke="#00e5ff" stroke-width="2.2"/></svg>`,
  generator: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#22c55e" stroke-width="2"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" fill="rgba(34,197,94,0.2)"/></svg>`,
  laser: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#38f6ff" stroke-width="2"><circle cx="9" cy="12" r="5"/><path d="M14 10h8M14 14h8" stroke-width="2.2"/></svg>`,
  tesla: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#38bdf8" stroke-width="2"><circle cx="12" cy="8" r="4" fill="rgba(0,229,255,0.25)"/><path d="M8 14h8M7 18h10M12 12v8"/></svg>`,
  bulkhead: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#94a3b8" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 14h18" stroke="#ffab00"/></svg>`,
};

const TUTORIAL_CONTENT: Record<
  Exclude<TutorialStep, 'done'>,
  { title: string; desc: string; highlightTool?: ToolType; highlightWave?: boolean }
> = {
  dig: {
    title: '1. Scava una Vena di Metallo',
    desc: 'Clicca sulle rocce dorate lampeggianti con <strong>Scava</strong>: i tuoi 3 droni operai estrarranno subito +55 Metallo!',
    highlightTool: 'dig',
  },
  cable: {
    title: '2. Estendi la Rete Elettrica',
    desc: 'Apri <strong>Energia → Cavo</strong> e posa almeno 2 cavi verso il tunnel ovest per portare corrente alle difese.',
    highlightTool: 'cable',
  },
  laser: {
    title: '3. Costruisci una Torretta Laser',
    desc: 'Apri <strong>Difese → Laser</strong> e piazzala accanto a un cavo azzurro attivo: si illuminerà subito!',
    highlightTool: 'laser',
  },
  launch: {
    title: '4. Tutto pronto per l\'Ondata 1!',
    desc: 'La linea rossa mostra il percorso dei nemici. Aggiungi altre difese con calma e clicca <strong>AVVIA ONDATA 1</strong>.',
    highlightWave: true,
  },
};

function toolToCategory(tool: ToolType): DockCategory {
  if (tool === 'cable' || tool === 'relay' || tool === 'generator') return 'power';
  if (tool === 'laser' || tool === 'tesla' || tool === 'bulkhead') return 'defense';
  if (tool === 'demolish') return 'demolish';
  return 'dig';
}

let lastPowerTool: ToolType = 'cable';
let lastDefenseTool: ToolType = 'laser';
let subBarOpen = false;
let currentActiveCat: DockCategory = 'dig';
let lastRenderedSubKey = '';
let lastTutCompletedCount = 0;

const mainButtons = new Map<DockCategory, HTMLButtonElement>();

function buildMainDock(onPickCategory: (cat: DockCategory) => void): void {
  mainDockEl.innerHTML = '';
  const items: Array<{ cat: DockCategory; label: string }> = [
    { cat: 'dig', label: 'Scava' },
    { cat: 'power', label: 'Energia' },
    { cat: 'defense', label: 'Difese' },
    { cat: 'demolish', label: 'Demolisci' },
  ];

  for (const item of items) {
    const btn = document.createElement('button');
    btn.className = 'dock-btn';
    btn.innerHTML = `${ICONS[item.cat]}<span>${item.label}</span>`;
    btn.addEventListener('click', () => onPickCategory(item.cat));
    mainDockEl.appendChild(btn);
    mainButtons.set(item.cat, btn);
  }
}

function renderSubBar(
  cat: DockCategory,
  activeTool: ToolType,
  metal: number,
  markedDigCount: number,
  tutTool: ToolType | undefined,
  onSelectTool: (t: ToolType) => void,
  onClearDig: () => void
): void {
  const key = `${cat}|${subBarOpen}|${activeTool}|${markedDigCount}|${tutTool ?? ''}|${Math.floor(metal / 5)}`;
  if (key === lastRenderedSubKey) return;
  lastRenderedSubKey = key;

  if (cat === 'dig') {
    if (markedDigCount > 0) {
      subBarEl.classList.remove('hidden');
      subBarEl.innerHTML = '';
      const clearBtn = document.createElement('button');
      clearBtn.className = 'btn-clear-dig';
      clearBtn.textContent = `✕ Annulla scavi marcati (${markedDigCount})`;
      clearBtn.addEventListener('click', onClearDig);
      subBarEl.appendChild(clearBtn);
    } else {
      subBarEl.classList.add('hidden');
    }
    return;
  }

  if (cat === 'demolish' || !subBarOpen) {
    subBarEl.classList.add('hidden');
    return;
  }

  const tools = TOOLBAR_TOOLS.filter((t) => t.group === cat);
  subBarEl.classList.remove('hidden');
  subBarEl.innerHTML = '';

  for (const t of tools) {
    const btn = document.createElement('button');
    btn.className = 'sub-btn';
    if (t.id === activeTool) btn.classList.add('active');
    if (t.cost !== undefined && metal < t.cost) btn.classList.add('unaffordable');
    if (t.id === tutTool) btn.classList.add('tut-pulse');

    const costHtml = t.cost !== undefined ? `<span class="tool-cost">${t.cost}M</span>` : '';
    const pwrHtml =
      t.powerDelta && t.powerDelta > 0
        ? `<span class="tool-power-pos">+${t.powerDelta}MW</span>`
        : t.powerDelta && t.powerDelta < 0
        ? `<span class="tool-power-neg">${t.powerDelta}MW</span>`
        : '';

    btn.innerHTML = `
      <div class="sub-top">${ICONS[t.id]}<span>${t.label}</span></div>
      <div class="sub-meta">${costHtml}${pwrHtml}</div>
    `;
    btn.addEventListener('click', () => onSelectTool(t.id));
    subBarEl.appendChild(btn);
  }
}

function updateTutorialSegments(step: TutorialStep): void {
  const order: TutorialStep[] = ['dig', 'cable', 'laser', 'launch'];
  const idx = order.indexOf(step);
  const segs = tutStepsEl.querySelectorAll('.tut-seg');
  segs.forEach((seg, i) => {
    seg.classList.toggle('done', idx === -1 || i < idx);
    seg.classList.toggle('active', i === idx);
  });
}

function syncHud(snap: HudSnapshot): void {
  hudMetal.textContent = `${snap.metal}`;

  hudPower.textContent = `${snap.powerDemand} / ${snap.powerSupply} MW`;
  const isOverload = snap.overloadedCount > 0 || snap.powerDemand > snap.powerSupply;
  hudPower.classList.toggle('overload', isOverload);
  const pwrPct = snap.powerSupply > 0 ? Math.min(100, (snap.powerDemand / snap.powerSupply) * 100) : 100;
  hudPowerBar.style.width = `${pwrPct}%`;
  hudPowerBar.classList.toggle('overload', isOverload);

  const hpPct = Math.max(0, Math.min(100, (snap.coreHp / snap.coreMaxHp) * 100));
  hudCoreBar.style.width = `${hpPct}%`;
  hudCoreBar.classList.toggle('danger', hpPct < 35);
  hudCoreText.textContent = `${snap.coreHp}`;

  hudWave.textContent =
    snap.wave <= VICTORY_WAVE ? `${snap.wave} / ${VICTORY_WAVE}` : `${snap.wave} ∞`;

  const nextWaveLabel = snap.waveActive
    ? `ONDATA ${snap.wave} (${snap.enemiesRemaining})`
    : snap.waitingFirstWave
    ? `AVVIA ONDATA 1`
    : `AVVIA ONDATA ${snap.wave + 1} (${snap.prepTimer}s)`;
  btnWave.disabled = snap.waveActive;
  if (btnWave.textContent !== nextWaveLabel) {
    btnWave.textContent = nextWaveLabel;
  }

  btnPause.textContent = snap.paused ? '▶' : '⏸';
  btnPause.classList.toggle('active', snap.paused);
  btnSpeed.textContent = `${snap.speed}x`;
  btnSpeed.classList.toggle('active', snap.speed === 2);
  btnAudio.textContent = snap.muted ? '🔇' : '🔊';
  btnAudio.classList.toggle('active', !snap.muted);

  if (snap.activeTool === 'cable' || snap.activeTool === 'generator') {
    lastPowerTool = snap.activeTool;
  } else if (snap.activeTool === 'laser' || snap.activeTool === 'tesla' || snap.activeTool === 'bulkhead') {
    lastDefenseTool = snap.activeTool;
  }

  // Trigger celebratory green flash on tutorial card when advancing a step
  if (snap.tutorialCompletedCount > lastTutCompletedCount) {
    lastTutCompletedCount = snap.tutorialCompletedCount;
    tutorialCard.classList.remove('tut-flash');
    void tutorialCard.offsetWidth;
    tutorialCard.classList.add('tut-flash');
    window.setTimeout(() => tutorialCard.classList.remove('tut-flash'), 650);
  } else if (snap.tutorialCompletedCount < lastTutCompletedCount) {
    lastTutCompletedCount = snap.tutorialCompletedCount;
  }

  let tutHighlightTool: ToolType | undefined;
  let tutHighlightWave = false;
  if (snap.tutorialStep !== 'done') {
    const info = TUTORIAL_CONTENT[snap.tutorialStep];
    tutorialCard.classList.remove('hidden');
    tutStepNum.textContent = snap.tutorialProgress;
    tutTitle.textContent = info.title;
    tutDesc.innerHTML = info.desc;
    updateTutorialSegments(snap.tutorialStep);
    tutHighlightTool = info.highlightTool;
    tutHighlightWave = Boolean(info.highlightWave);
  } else {
    tutorialCard.classList.add('hidden');
  }
  btnWave.classList.toggle('tut-pulse', tutHighlightWave && !snap.waveActive);

  // Alert banner
  const alerts: string[] = [];
  if (snap.overloadedCount > 0) {
    alerts.push(`⚠ SOVRACCARICO: ${snap.overloadedCount} TORR${snap.overloadedCount === 1 ? 'E' : 'I'} IN BLACKOUT — COSTRUISCI UN GENERATORE`);
  }
  if (snap.brokenCableCount > 0) {
    alerts.push(`⚡ ${snap.brokenCableCount} CAV${snap.brokenCableCount === 1 ? 'O' : 'I'} TAGLIAT${snap.brokenCableCount === 1 ? 'O' : 'I'} — DRONI IN RIPARAZIONE`);
  }
  if (alerts.length > 0) {
    alertBanner.textContent = alerts.join('  |  ');
    alertBanner.classList.remove('hidden');
  } else {
    alertBanner.classList.add('hidden');
  }

  const activeCat = toolToCategory(snap.activeTool);
  if (activeCat !== currentActiveCat) {
    currentActiveCat = activeCat;
    subBarOpen = activeCat === 'power' || activeCat === 'defense';
  }
  const tutCat = tutHighlightTool ? toolToCategory(tutHighlightTool) : undefined;

  for (const [cat, btn] of mainButtons.entries()) {
    btn.classList.toggle('active', cat === activeCat && (cat === 'power' || cat === 'defense'));
    btn.classList.toggle('dig-active', cat === 'dig' && activeCat === 'dig');
    btn.classList.toggle('demolish-active', cat === 'demolish' && activeCat === 'demolish');
    btn.classList.toggle('tut-pulse', cat === tutCat && cat !== activeCat);
  }

  renderSubBar(
    activeCat,
    snap.activeTool,
    snap.metal,
    snap.markedDigCount,
    tutHighlightTool,
    (t) => engine.setTool(t),
    () => engine.clearDigMarks()
  );

  toolDescEl.textContent = snap.hoverInfo;

  if (snap.gameOver || snap.victory) {
    endModal.classList.remove('hidden');
    modalCard.classList.toggle('victory', snap.victory);
    endTitle.textContent = snap.victory ? 'BUNKER AL SICURO!' : 'NUCLEO DISTRUTTO';
    endSubtitle.textContent = snap.victory
      ? 'Hai resistito a tutte le 12 ondate mantenendo attiva la rete elettrica.'
      : 'Il Nucleo Centrale è stato violato. La rete è caduta.';
    endWave.textContent = `${snap.wave}`;
    endKills.textContent = `${snap.kills}`;
    btnEndless.classList.toggle('hidden', !snap.victory);
  } else {
    endModal.classList.add('hidden');
  }
}

const engine = new GameEngine(canvas, syncHud);

buildMainDock((cat) => {
  if (cat === 'power' || cat === 'defense') {
    if (currentActiveCat === cat) {
      // Second click on the same menu toggles it closed/open!
      subBarOpen = !subBarOpen;
      lastRenderedSubKey = '';
      engine.setTool(cat === 'power' ? lastPowerTool : lastDefenseTool);
      return;
    }
    subBarOpen = true;
    engine.setTool(cat === 'power' ? lastPowerTool : lastDefenseTool);
  } else if (cat === 'dig') {
    subBarOpen = false;
    engine.setTool('dig');
  } else if (cat === 'demolish') {
    subBarOpen = false;
    engine.setTool('demolish');
  }
});

// 2-tap Reset Game button to avoid accidental resets
let resetArmed = false;
let resetTimer = 0;
btnReset.addEventListener('click', () => {
  if (!resetArmed) {
    resetArmed = true;
    btnReset.textContent = '↻?';
    btnReset.classList.add('confirm');
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      resetArmed = false;
      btnReset.textContent = '↻';
      btnReset.classList.remove('confirm');
    }, 3000);
  } else {
    resetArmed = false;
    window.clearTimeout(resetTimer);
    btnReset.textContent = '↻';
    btnReset.classList.remove('confirm');
    subBarOpen = false;
    engine.resetGame(false);
  }
});

btnWave.addEventListener('click', () => engine.launchWaveNow());
btnPause.addEventListener('click', () => engine.togglePause());
btnSpeed.addEventListener('click', () => engine.toggleSpeed());
btnAudio.addEventListener('click', () => engine.toggleMute());
if (!document.documentElement.requestFullscreen) {
  btnFullscreen.classList.add('hidden');
} else {
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });
}
btnHelp.addEventListener('click', () => engine.restartTutorial());
btnSkipTut.addEventListener('click', () => engine.skipTutorial());
btnZoomIn.addEventListener('click', () => engine.zoomIn());
btnZoomOut.addEventListener('click', () => engine.zoomOut());
btnZoomReset.addEventListener('click', () => engine.resetCamera());
btnRestart.addEventListener('click', () => engine.resetGame(true));
btnEndless.addEventListener('click', () => engine.continueEndless());

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const key = e.key;
  if (key === ' ') {
    e.preventDefault();
    engine.togglePause();
  } else if (key === '1') {
    engine.setTool('dig');
  } else if (key === '2') {
    engine.setTool('cable');
  } else if (key === '3') {
    engine.setTool('generator');
  } else if (key === '4') {
    engine.setTool('laser');
  } else if (key === '5') {
    engine.setTool('tesla');
  } else if (key === '6') {
    engine.setTool('bulkhead');
  } else if (key === '7' || key === '8') {
    engine.setTool('demolish');
  } else if (key === '+' || key === '=') {
    engine.zoomIn();
  } else if (key === '-') {
    engine.zoomOut();
  }
});

engine.start();
