import { TOOLBAR_TOOLS, VICTORY_WAVE } from './game/constants';
import { GameEngine } from './game/engine';
import { HudSnapshot, ToolType, TutorialStep } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudMetal = document.getElementById('hud-metal')!;
const hudPower = document.getElementById('hud-power')!;
const hudPowerBar = document.getElementById('hud-power-bar')!;
const hudCoreBar = document.getElementById('hud-core-bar')!;
const hudCoreText = document.getElementById('hud-core-text')!;
const hudWave = document.getElementById('hud-wave')!;
const hudDrones = document.getElementById('hud-drones')!;
const btnWave = document.getElementById('btn-wave') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
const btnSpeed1 = document.getElementById('btn-speed-1') as HTMLButtonElement;
const btnSpeed2 = document.getElementById('btn-speed-2') as HTMLButtonElement;
const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
const btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
const alertBanner = document.getElementById('alert-banner')!;
const toolbarEl = document.getElementById('toolbar')!;
const toolDescEl = document.getElementById('tool-desc')!;
const hoverPill = document.getElementById('hover-pill')!;

const btnZoomIn = document.getElementById('btn-zoom-in')!;
const btnZoomOut = document.getElementById('btn-zoom-out')!;
const btnZoomReset = document.getElementById('btn-zoom-reset')!;
const hudZoom = document.getElementById('hud-zoom')!;

const tutorialCard = document.getElementById('tutorial-card')!;
const tutStepNum = document.getElementById('tut-step-num')!;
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

const toolButtons = new Map<ToolType, HTMLButtonElement>();

const TOOL_ICONS: Record<ToolType, string> = {
  select: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#38bdf8" stroke-width="2"><path d="M5 3l14 9-7 1-3 7z"/></svg>`,
  dig: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffab00" stroke-width="2"><path d="M14 4l6 6-9 9-6-6z"/><path d="M4 20l5-5"/></svg>`,
  cable: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#00e5ff" stroke-width="2.4"><path d="M2 12h20M12 2v20"/><circle cx="12" cy="12" r="3" fill="#00e5ff"/></svg>`,
  relay: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffab00" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M7 13h4l4-5" stroke="#00e5ff" stroke-width="2.2"/></svg>`,
  generator: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#22c55e" stroke-width="2"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" fill="rgba(34,197,94,0.2)"/></svg>`,
  laser: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#38f6ff" stroke-width="2"><circle cx="9" cy="12" r="5"/><path d="M14 10h8M14 14h8" stroke-width="2.2"/></svg>`,
  tesla: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#38bdf8" stroke-width="2"><circle cx="12" cy="8" r="4" fill="rgba(0,229,255,0.25)"/><path d="M8 14h8M7 18h10M12 12v8"/></svg>`,
  bulkhead: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#94a3b8" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 14h18" stroke="#ffab00"/></svg>`,
  demolish: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ff3d5a" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`,
};

const TUTORIAL_CONTENT: Record<
  Exclude<TutorialStep, 'done'>,
  { title: string; desc: string; highlightTool?: ToolType; highlightWave?: boolean }
> = {
  dig: {
    title: '1. Scava una Vena di Metallo',
    desc: 'Clicca sulle rocce dorate lampeggianti con <strong>[1] Scava</strong>. I tuoi 3 droni operai estrarranno subito +55 Metallo per costruire!',
    highlightTool: 'dig',
  },
  cable: {
    title: '2. Estendi la Rete Elettrica',
    desc: 'Le torri funzionano solo se collegate fisicamente al Core. Usa <strong>[2] Cavo</strong> e posa almeno 2 cavi verso il tunnel ovest.',
    highlightTool: 'cable',
  },
  laser: {
    title: '3. Costruisci una Torretta Laser',
    desc: 'Seleziona <strong>[5] Laser</strong> e piazzala accanto a un cavo azzurro attivo: si illuminerà subito per difendere il corridoio!',
    highlightTool: 'laser',
  },
  relay: {
    title: '4. Prova un Interruttore (Relay)',
    desc: 'Con <strong>[3] Relay</strong> puoi sostituire un cavo o posarne uno nuovo: cliccandolo spegni un settore tranquillo per deviare energia durante i blackout.',
    highlightTool: 'relay',
  },
  launch: {
    title: '5. Tutto pronto per l\'Ondata 1!',
    desc: 'La linea rossa tratteggiata mostra da dove arriveranno i nemici. Aggiungi altre difese con calma e clicca <strong>AVVIA ONDATA 1</strong> quando sei pronto.',
    highlightWave: true,
  },
};

function buildToolbar(onSelect: (t: ToolType) => void): void {
  toolbarEl.innerHTML = '';

  const ordered: Array<
    | { divider: true }
    | {
        id: ToolType;
        label: string;
        hotkey: string;
        cost?: number;
        powerDelta?: number;
        description: string;
      }
  > = [
    {
      id: 'select',
      label: 'Seleziona',
      hotkey: '0',
      description: 'Clicca un Relay per accenderlo/spegnerlo in tempo reale.',
    },
    TOOLBAR_TOOLS.find((t) => t.id === 'dig')!,
    TOOLBAR_TOOLS.find((t) => t.id === 'demolish')!,
    { divider: true },
    TOOLBAR_TOOLS.find((t) => t.id === 'cable')!,
    TOOLBAR_TOOLS.find((t) => t.id === 'relay')!,
    TOOLBAR_TOOLS.find((t) => t.id === 'generator')!,
    { divider: true },
    TOOLBAR_TOOLS.find((t) => t.id === 'laser')!,
    TOOLBAR_TOOLS.find((t) => t.id === 'tesla')!,
    TOOLBAR_TOOLS.find((t) => t.id === 'bulkhead')!,
  ];

  for (const item of ordered) {
    if ('divider' in item) {
      const div = document.createElement('div');
      div.className = 'tool-divider';
      toolbarEl.appendChild(div);
      continue;
    }

    const btn = document.createElement('button');
    btn.className = 'tool-btn';
    btn.dataset.tool = item.id;
    btn.title = item.description;

    const costHtml =
      item.cost !== undefined ? `<span class="tool-cost">${item.cost}M</span>` : `<span>—</span>`;
    let powerHtml = '';
    if (item.powerDelta && item.powerDelta > 0) {
      powerHtml = `<span class="tool-power-pos">+${item.powerDelta}MW</span>`;
    } else if (item.powerDelta && item.powerDelta < 0) {
      powerHtml = `<span class="tool-power-neg">${item.powerDelta}MW</span>`;
    }

    btn.innerHTML = `
      <div class="tool-head">
        <span class="tool-svg">${TOOL_ICONS[item.id]}</span>
        <span class="tool-key">${item.hotkey}</span>
      </div>
      <span class="tool-name">${item.label}</span>
      <div class="tool-meta">${costHtml}${powerHtml}</div>
    `;

    btn.addEventListener('click', () => onSelect(item.id));
    toolbarEl.appendChild(btn);
    toolButtons.set(item.id, btn);
  }
}

function getToolDescription(tool: ToolType): string {
  if (tool === 'select') {
    return 'Modalità Selezione: clicca qualsiasi Interruttore (Relay) per accendere o spegnere quel ramo elettrico.';
  }
  const found = TOOLBAR_TOOLS.find((t) => t.id === tool);
  return found ? found.description : '';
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
  hudCoreText.textContent = `${snap.coreHp} / ${snap.coreMaxHp}`;

  hudWave.textContent =
    snap.wave <= VICTORY_WAVE ? `${snap.wave} / ${VICTORY_WAVE}` : `${snap.wave} ∞`;
  hudDrones.textContent = snap.dronesStatus;
  hudZoom.textContent = `${snap.zoomPercent}%`;
  hoverPill.textContent = snap.hoverInfo;

  let nextWaveLabel = '';
  if (snap.waveActive) {
    nextWaveLabel = `ONDATA ${snap.wave} (${snap.enemiesRemaining} nemici)`;
  } else if (snap.waitingFirstWave) {
    nextWaveLabel = `AVVIA ONDATA 1`;
  } else {
    nextWaveLabel = `AVVIA ONDATA ${snap.wave + 1} (${snap.prepTimer}s)`;
  }
  btnWave.disabled = snap.waveActive;
  if (btnWave.textContent !== nextWaveLabel) {
    btnWave.textContent = nextWaveLabel;
  }

  btnPause.textContent = snap.paused ? '▶' : '⏸';
  btnPause.classList.toggle('active', snap.paused);
  btnSpeed1.classList.toggle('active', snap.speed === 1);
  btnSpeed2.classList.toggle('active', snap.speed === 2);
  btnAudio.textContent = snap.muted ? '🔇' : '🔊';
  btnAudio.classList.toggle('active', !snap.muted);

  // Interactive Tutorial Card
  let tutHighlightTool: ToolType | undefined;
  let tutHighlightWave = false;
  if (snap.tutorialStep !== 'done') {
    const info = TUTORIAL_CONTENT[snap.tutorialStep];
    tutorialCard.classList.remove('hidden');
    tutStepNum.textContent = snap.tutorialProgress;
    tutTitle.textContent = info.title;
    tutDesc.innerHTML = info.desc;
    tutHighlightTool = info.highlightTool;
    tutHighlightWave = Boolean(info.highlightWave);
  } else {
    tutorialCard.classList.add('hidden');
  }
  btnWave.classList.toggle('tut-pulse', tutHighlightWave && !snap.waveActive);

  // Alert banner
  const alerts: string[] = [];
  if (snap.overloadedCount > 0) {
    alerts.push(
      `⚠ SOVRACCARICO RETE: ${snap.overloadedCount} TORR${snap.overloadedCount === 1 ? 'E' : 'I'} IN BLACKOUT — SPEGNI UN RELAY O COSTRUISCI UN GENERATORE`
    );
  }
  if (snap.brokenCableCount > 0) {
    alerts.push(
      `⚡ SABOTAGGIO: ${snap.brokenCableCount} CAV${snap.brokenCableCount === 1 ? 'O' : 'I'} TAGLIAT${snap.brokenCableCount === 1 ? 'O' : 'I'} — DRONI IN RIPARAZIONE`
    );
  }
  if (alerts.length > 0) {
    alertBanner.textContent = alerts.join('   |   ');
    alertBanner.classList.remove('hidden');
  } else {
    alertBanner.classList.add('hidden');
  }

  toolDescEl.textContent = getToolDescription(snap.activeTool);
  for (const [id, btn] of toolButtons.entries()) {
    btn.classList.toggle('active', id === snap.activeTool);
    btn.classList.toggle('tut-pulse', id === tutHighlightTool);
    const info = TOOLBAR_TOOLS.find((t) => t.id === id);
    if (info?.cost !== undefined) {
      btn.classList.toggle('unaffordable', snap.metal < info.cost);
    }
  }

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
buildToolbar((tool) => engine.setTool(tool));

btnWave.addEventListener('click', () => engine.launchWaveNow());
btnPause.addEventListener('click', () => engine.togglePause());
btnSpeed1.addEventListener('click', () => engine.setSpeed(1));
btnSpeed2.addEventListener('click', () => engine.setSpeed(2));
btnAudio.addEventListener('click', () => engine.toggleMute());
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
  } else if (key === 'Escape' || key === '0') {
    engine.setTool('select');
  } else if (key === '1') {
    engine.setTool('dig');
  } else if (key === '2') {
    engine.setTool('cable');
  } else if (key === '3') {
    engine.setTool('relay');
  } else if (key === '4') {
    engine.setTool('generator');
  } else if (key === '5') {
    engine.setTool('laser');
  } else if (key === '6') {
    engine.setTool('tesla');
  } else if (key === '7') {
    engine.setTool('bulkhead');
  } else if (key === '8') {
    engine.setTool('demolish');
  } else if (key === '+' || key === '=') {
    engine.zoomIn();
  } else if (key === '-') {
    engine.zoomOut();
  }
});

engine.start();
