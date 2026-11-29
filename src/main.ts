import { TOOLBAR_TOOLS, VICTORY_WAVE } from './game/constants';
import { GameEngine } from './game/engine';
import { HudSnapshot, ToolType } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudMetal = document.getElementById('hud-metal')!;
const hudPower = document.getElementById('hud-power')!;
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

const briefingEl = document.getElementById('briefing-overlay')!;
const btnCloseBriefing = document.getElementById('btn-close-briefing')!;
const btnStartBriefing = document.getElementById('btn-start-briefing')!;

const endModal = document.getElementById('end-modal')!;
const modalCard = endModal.querySelector('.modal-card')!;
const endTitle = document.getElementById('end-title')!;
const endSubtitle = document.getElementById('end-subtitle')!;
const endWave = document.getElementById('end-wave')!;
const endKills = document.getElementById('end-kills')!;
const btnRestart = document.getElementById('btn-restart')!;
const btnEndless = document.getElementById('btn-endless')!;

const toolButtons = new Map<ToolType, HTMLButtonElement>();

// Build bottom toolbar (Select + 1-8 tools)
function buildToolbar(onSelect: (t: ToolType) => void): void {
  toolbarEl.innerHTML = '';

  const allTools = [
    {
      id: 'select' as ToolType,
      label: 'Relay / Sel',
      hotkey: '0',
      description: 'Clicca su un Interruttore (Relay) per accendere o spegnere il flusso elettrico.',
    },
    ...TOOLBAR_TOOLS,
  ];

  for (const t of allTools) {
    const btn = document.createElement('button');
    btn.className = 'tool-btn';
    btn.dataset.tool = t.id;
    btn.title = t.description;

    const costHtml =
      t.cost !== undefined ? `<span class="tool-cost">${t.cost} M</span>` : `<span>—</span>`;
    let powerHtml = '';
    if (t.powerDelta && t.powerDelta > 0) {
      powerHtml = `<span class="tool-power-pos">+${t.powerDelta}MW</span>`;
    } else if (t.powerDelta && t.powerDelta < 0) {
      powerHtml = `<span class="tool-power-neg">${t.powerDelta}MW</span>`;
    }

    btn.innerHTML = `
      <div class="tool-top">
        <span class="tool-name">${t.label}</span>
        <span class="tool-key">${t.hotkey}</span>
      </div>
      <div class="tool-meta">
        ${costHtml}
        ${powerHtml}
      </div>
    `;

    btn.addEventListener('click', () => onSelect(t.id));
    toolbarEl.appendChild(btn);
    toolButtons.set(t.id, btn);
  }
}

function getToolDescription(tool: ToolType): string {
  if (tool === 'select') {
    return 'Modalità Selezione: clicca su qualsiasi Interruttore (Relay) per deviare la corrente in tempo reale.';
  }
  const found = TOOLBAR_TOOLS.find((t) => t.id === tool);
  return found ? found.description : '';
}

function syncHud(snap: HudSnapshot): void {
  hudMetal.textContent = `${snap.metal}`;

  hudPower.textContent = `${snap.powerDemand} / ${snap.powerSupply} MW`;
  if (snap.overloadedCount > 0 || snap.powerDemand > snap.powerSupply) {
    hudPower.classList.add('overload');
  } else {
    hudPower.classList.remove('overload');
  }

  const hpPct = Math.max(0, Math.min(100, (snap.coreHp / snap.coreMaxHp) * 100));
  hudCoreBar.style.width = `${hpPct}%`;
  hudCoreBar.classList.toggle('danger', hpPct < 35);
  hudCoreText.textContent = `${snap.coreHp} / ${snap.coreMaxHp}`;

  hudWave.textContent =
    snap.wave <= VICTORY_WAVE ? `${snap.wave} / ${VICTORY_WAVE}` : `${snap.wave} ∞`;
  hudDrones.textContent = snap.dronesStatus;

  const nextWaveLabel = snap.waveActive
    ? `ONDATA IN CORSO <span>(${snap.enemiesRemaining})</span>`
    : `AVVIA ONDATA <span>(${snap.prepTimer}s)</span>`;
  btnWave.disabled = snap.waveActive;
  if (btnWave.innerHTML !== nextWaveLabel) {
    btnWave.innerHTML = nextWaveLabel;
  }

  btnPause.textContent = snap.paused ? '▶' : '⏸';
  btnPause.classList.toggle('active', snap.paused);
  btnSpeed1.classList.toggle('active', snap.speed === 1);
  btnSpeed2.classList.toggle('active', snap.speed === 2);
  btnAudio.textContent = snap.muted ? '🔇' : '🔊';
  btnAudio.classList.toggle('active', !snap.muted);

  // Alert banner for overload or severed cables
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

  // Update toolbar active & affordability states
  toolDescEl.textContent = getToolDescription(snap.activeTool);
  for (const [id, btn] of toolButtons.entries()) {
    btn.classList.toggle('active', id === snap.activeTool);
    const info = TOOLBAR_TOOLS.find((t) => t.id === id);
    if (info?.cost !== undefined) {
      btn.classList.toggle('unaffordable', snap.metal < info.cost);
    }
  }

  // Game Over / Victory modal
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

// HUD Button listeners
btnWave.addEventListener('click', () => engine.launchWaveNow());
btnPause.addEventListener('click', () => engine.togglePause());
btnSpeed1.addEventListener('click', () => engine.setSpeed(1));
btnSpeed2.addEventListener('click', () => engine.setSpeed(2));
btnAudio.addEventListener('click', () => engine.toggleMute());
btnHelp.addEventListener('click', () => briefingEl.classList.toggle('hidden'));
btnCloseBriefing.addEventListener('click', () => briefingEl.classList.add('hidden'));
btnStartBriefing.addEventListener('click', () => briefingEl.classList.add('hidden'));
btnRestart.addEventListener('click', () => engine.resetGame());
btnEndless.addEventListener('click', () => engine.continueEndless());

// Keyboard shortcuts (1-8, 0/Escape, Space)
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
  }
});

engine.start();
