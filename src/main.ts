import './style.css';
import { RerunEngine } from './game/engine';

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function renderPips(container: HTMLElement, active: number, total: number, cls: string): void {
  let html = '';
  for (let i = 0; i < total; i++) {
    html += `<span class="pip ${i < active ? cls : ''}"></span>`;
  }
  container.innerHTML = html;
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudEl = document.getElementById('hud')!;
const overlayTitle = document.getElementById('overlay-title')!;
const overlayPause = document.getElementById('overlay-pause')!;
const overlayGameOver = document.getElementById('overlay-gameover')!;

const hudScore = document.getElementById('hud-score')!;
const hudBest = document.getElementById('hud-best')!;
const hudMult = document.getElementById('hud-mult')!;
const hudMultBar = document.getElementById('hud-mult-bar') as HTMLElement;
const hudSector = document.getElementById('hud-sector')!;
const hudThreat = document.getElementById('hud-threat')!;
const hudTimer = document.getElementById('hud-timer')!;
const hudKills = document.getElementById('hud-kills')!;
const hudHp = document.getElementById('hud-hp')!;
const hudShield = document.getElementById('hud-shield')!;
const hudBombs = document.getElementById('hud-bombs')!;
const hudDashBar = document.getElementById('hud-dash-bar') as HTMLElement;
const hudGunLevel = document.getElementById('hud-gun-level')!;
const hudGunName = document.getElementById('hud-gun-name')!;
const hudXpFill = document.getElementById('hud-xp-fill') as HTMLElement;
const buffRow = document.getElementById('buff-row')!;

const levelBanner = document.getElementById('level-banner')!;
const levelBannerTitle = document.getElementById('level-banner-title')!;
const levelBannerSub = document.getElementById('level-banner-sub')!;

const perkBar = document.getElementById('perk-bar')!;
const perkOptions = document.getElementById('perk-options')!;
const touchActions = document.getElementById('touch-actions')!;

const btnAutoAim = document.getElementById('btn-autoaim')!;
const btnAutoFire = document.getElementById('btn-autofire')!;
const btnMute = document.getElementById('btn-mute')!;
const hudController = document.getElementById('hud-controller')!;
const titleController = document.getElementById('title-controller')!;
const perkBarHeader = document.getElementById('perk-bar-header')!;
const titleBest = document.getElementById('title-best')!;

let lastPerkKey = '';

const engine = new RerunEngine(canvas, (hud) => {
  overlayTitle.classList.toggle('hidden', hud.phase !== 'title');
  overlayPause.classList.toggle('hidden', hud.phase !== 'paused');
  overlayGameOver.classList.toggle('hidden', hud.phase !== 'gameover');
  hudEl.classList.toggle('hidden', hud.phase === 'title');
  canvas.classList.toggle('playing-cursor', hud.phase === 'playing' && !engine.input.isTouchDevice);

  // PS5 DualSense / Gamepad connection badge
  const hasPad = hud.controllerKind !== 'none';
  const padLabel =
    hud.controllerKind === 'ps5'
      ? 'PS5 DUALSENSE CONNECTED'
      : hud.controllerKind === 'xbox'
        ? 'XBOX CONTROLLER CONNECTED'
        : 'GAMEPAD CONNECTED';

  hudController.classList.toggle('hidden', !hasPad);
  hudController.textContent = hud.controllerKind === 'ps5' ? 'PS5 DUALSENSE' : 'GAMEPAD';
  titleController.classList.toggle('hidden', !hasPad);
  titleController.textContent = `${padLabel} — PRESS ✕ TO DEPLOY`;

  if (hud.bestScore > 0) {
    titleBest.textContent = `PERSONAL BEST: ${hud.bestScore.toLocaleString()}`;
  } else {
    titleBest.textContent = '';
  }

  hudScore.textContent = hud.score.toLocaleString();
  hudBest.textContent = hud.bestScore.toLocaleString();
  hudMult.textContent = `x${hud.multiplier}`;
  hudMultBar.style.width = `${Math.round(hud.multiplierProgress * 100)}%`;

  hudSector.textContent = `SECTOR ${String(hud.sector).padStart(2, '0')}`;
  hudThreat.textContent = hud.threatLabel;
  hudTimer.textContent = formatTime(hud.survivalTime);
  hudKills.textContent = hud.kills.toLocaleString();

  renderPips(hudHp, hud.hp, hud.maxHp, 'hp-on');
  renderPips(hudShield, hud.shield, hud.maxShield, 'shield-on');
  renderPips(hudBombs, hud.bombs, hud.maxBombs, 'bomb-on');
  hudDashBar.style.width = `${Math.round(hud.dashReadyRatio * 100)}%`;

  hudGunLevel.textContent = `LV.${String(hud.gunLevel).padStart(2, '0')}`;
  hudGunName.textContent = hud.gunName;
  hudXpFill.style.width = `${Math.round(hud.xpRatio * 100)}%`;

  btnAutoAim.textContent = hud.autoAim ? 'AIM: AUTO' : 'AIM: MAN';
  btnAutoAim.classList.toggle('active', hud.autoAim);
  btnAutoFire.textContent = hud.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
  btnAutoFire.classList.toggle('active', hud.autoFire);
  btnMute.textContent = hud.muted ? 'SFX: OFF' : 'SFX: ON';
  btnMute.classList.toggle('active', !hud.muted);

  const buffs: string[] = [];
  if (hud.overclockRatio > 0) buffs.push(`<span class="buff-tag" style="color:#f97316">OVERCLOCK ${Math.ceil(hud.overclockRatio * 10)}s</span>`);
  if (hud.dronesRatio > 0) buffs.push(`<span class="buff-tag" style="color:#ec4899">DRONES ${Math.ceil(hud.dronesRatio * 14)}s</span>`);
  if (hud.magnetRatio > 0) buffs.push(`<span class="buff-tag" style="color:#eab308">MAGNET ${Math.ceil(hud.magnetRatio * 7)}s</span>`);
  buffRow.innerHTML = buffs.join('');

  if (hud.levelUpBanner) {
    levelBanner.classList.remove('hidden');
    levelBanner.style.opacity = String(hud.levelUpBanner.alpha);
    levelBannerTitle.textContent = hud.levelUpBanner.title;
    levelBannerSub.textContent = hud.levelUpBanner.subtitle;
  } else {
    levelBanner.classList.add('hidden');
  }

  // Non-blocking Milestone Perk bar (with PS5 D-Pad hints when DualSense is connected)
  if (hud.pendingPerks && hud.phase === 'playing') {
    perkBarHeader.textContent =
      hud.controllerKind === 'ps5'
        ? 'MILESTONE PERK READY — D-PAD [←] [↑] [→] OR CLICK'
        : 'MILESTONE PERK READY — PRESS [1] [2] [3] OR CLICK';
    const key = `${hud.controllerKind}|${hud.pendingPerks.map((p) => p.id).join('|')}`;
    if (key !== lastPerkKey) {
      lastPerkKey = key;
      const labels = hud.controllerKind === 'ps5' ? ['←', '↑', '→'] : ['1', '2', '3'];
      perkOptions.innerHTML = hud.pendingPerks
        .map(
          (p, i) => `
          <button type="button" class="perk-card" data-perk="${i}">
            <div><span class="perk-key">[${labels[i]}]</span><span class="perk-title" style="color:${p.accent}">${p.title}</span></div>
            <div class="perk-sub">${p.subtitle}</div>
          </button>`
        )
        .join('');
    }
    perkBar.classList.remove('hidden');
  } else {
    lastPerkKey = '';
    perkBar.classList.add('hidden');
  }

  touchActions.classList.toggle('hidden', !engine.input.isTouchDevice || hud.phase !== 'playing');

  if (hud.phase === 'gameover' && hud.summary) {
    const s = hud.summary;
    document.getElementById('go-badge')!.textContent = s.isNewBest
      ? 'NEW PERSONAL RECORD // SIGNAL LOST'
      : 'SIGNAL LOST // SURVIVOR DESTROYED';
    document.getElementById('go-score')!.textContent = s.score.toLocaleString();
    document.getElementById('go-time')!.textContent = formatTime(s.survivalTime);
    document.getElementById('go-sector')!.textContent = String(s.sector).padStart(2, '0');
    document.getElementById('go-weapon')!.textContent = `LV.${s.gunLevel} ${s.gunName}`;
    document.getElementById('go-kills')!.textContent = s.kills.toLocaleString();
    document.getElementById('go-mult')!.textContent = `x${s.maxMultiplier}`;
    document.getElementById('go-best')!.textContent = s.bestScore.toLocaleString();
  }
});

// Helper to prevent clicked buttons from stealing keyboard focus (e.g. Space key)
function bindHudButton(id: string, handler: () => void): void {
  const el = document.getElementById(id)!;
  el.addEventListener('click', () => {
    el.blur();
    handler();
  });
}

bindHudButton('btn-deploy', () => engine.startNewRun());
bindHudButton('btn-resume', () => engine.togglePause());
bindHudButton('btn-restart-pause', () => engine.startNewRun());
bindHudButton('btn-rerun', () => engine.startNewRun());
bindHudButton('btn-autoaim', () => engine.input.toggleAutoAim());
bindHudButton('btn-autofire', () => engine.input.toggleAutoFire());
bindHudButton('btn-mute', () => {
  engine.sound.unlock();
  engine.sound.toggleMute();
});
bindHudButton('btn-pause', () => engine.togglePause());

document.getElementById('btn-touch-dash')!.addEventListener('touchstart', (e) => {
  e.preventDefault();
  engine.input.triggerDash();
});
document.getElementById('btn-touch-bomb')!.addEventListener('touchstart', (e) => {
  e.preventDefault();
  engine.input.triggerBomb();
});

perkOptions.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-perk]');
  if (!btn) return;
  btn.blur();
  const idx = Number(btn.dataset.perk);
  if (Number.isInteger(idx)) engine.choosePerk(idx);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    engine.sound.unlock();
    engine.sound.toggleMute();
  }
});

engine.startLoop();
