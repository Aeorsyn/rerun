import './style.css';
import {
  HALOS,
  KILL_FX,
  TRAILS,
  loadLifetimeStats,
  type CosmeticItem,
  type HaloId,
  type KillFxId,
  type TrailId,
} from './game/cosmetics';
import { RerunEngine } from './game/engine';
import { fetchLeaderboard, loadCallsign, submitScore, type LeaderboardEntry } from './game/leaderboard';
import { ARCADE_MODES, type ArcadeModeId } from './game/modes';
import { MATRIX_COLOR_PRESETS, ZOOM_PRESETS, type FxQuality, type MatrixColorMode, type ZoomPreset } from './game/settings';
import type { RunSummary } from './game/types';

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function renderPips(container: HTMLElement, active: number, total: number, cls: string): void {
  const key = `${active}/${total}/${cls}`;
  if (container.dataset.pipKey === key) return;
  container.dataset.pipKey = key;
  let html = '';
  for (let i = 0; i < total; i++) {
    html += `<span class="pip ${i < active ? cls : ''}"></span>`;
  }
  container.innerHTML = html;
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudEl = document.getElementById('hud')!;
const overlayTitle = document.getElementById('overlay-title')!;
const overlayArmory = document.getElementById('overlay-armory')!;
const overlayBoard = document.getElementById('overlay-board')!;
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
const hudObjective = document.getElementById('hud-objective')!;
const modeGrid = document.getElementById('mode-grid')!;
const modeDesc = document.getElementById('mode-desc')!;
const hudHp = document.getElementById('hud-hp')!;
const hudShield = document.getElementById('hud-shield')!;
const hudBombs = document.getElementById('hud-bombs')!;
const hudP2Row = document.getElementById('hud-p2-row')!;
const hudP2Hp = document.getElementById('hud-p2-hp')!;
const hudP2Lv = document.getElementById('hud-p2-lv')!;
const hudDashBar = document.getElementById('hud-dash-bar') as HTMLElement;
const hudGunLevel = document.getElementById('hud-gun-level')!;
const hudGunName = document.getElementById('hud-gun-name')!;
const hudXpFill = document.getElementById('hud-xp-fill') as HTMLElement;
const hudFeverFill = document.getElementById('hud-fever-fill') as HTMLElement;
const hudFeverLabel = document.getElementById('hud-fever-label')!;
const buffRow = document.getElementById('buff-row')!;

const levelBanner = document.getElementById('level-banner')!;
const levelBannerTitle = document.getElementById('level-banner-title')!;
const levelBannerSub = document.getElementById('level-banner-sub')!;

const perkBar = document.getElementById('perk-bar')!;
const perkTimerFill = document.getElementById('perk-timer-fill') as HTMLElement;
const perkOptions = document.getElementById('perk-options')!;
const touchActions = document.getElementById('touch-actions')!;

const btnAutoAim = document.getElementById('btn-autoaim')!;
const btnAutoFire = document.getElementById('btn-autofire')!;
const btnZoom = document.getElementById('btn-zoom')!;
const btnBgm = document.getElementById('btn-bgm')!;
const btnMute = document.getElementById('btn-mute')!;
const hudTrack = document.getElementById('hud-track')!;
const hudController = document.getElementById('hud-controller')!;
const titleController = document.getElementById('title-controller')!;
const perkBarHeader = document.getElementById('perk-bar-header')!;
const titleBest = document.getElementById('title-best')!;

const inputCallsign = document.getElementById('input-callsign') as HTMLInputElement;
const submitFeedback = document.getElementById('submit-feedback')!;
const btnSubmitScore = document.getElementById('btn-submit-score') as HTMLButtonElement;
inputCallsign.value = loadCallsign();

let lastPerkKey = '';
let lastSummary: RunSummary | null = null;
let scoreSubmittedForRun = false;

const engine = new RerunEngine(canvas, (hud) => {
  overlayTitle.classList.toggle('hidden', hud.phase !== 'title');
  overlayPause.classList.toggle('hidden', hud.phase !== 'paused');
  overlayGameOver.classList.toggle('hidden', hud.phase !== 'gameover');
  hudEl.classList.toggle('hidden', hud.phase === 'title');
  canvas.classList.toggle('playing-cursor', hud.phase === 'playing' && !engine.input.isTouchDevice && !hud.autoAim);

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
  titleController.textContent = `${padLabel}`;

  titleBest.textContent = hud.bestScore > 0 ? `PERSONAL BEST: ${hud.bestScore.toLocaleString()}` : '';

  hudScore.textContent = hud.score.toLocaleString();
  hudBest.textContent = hud.bestScore.toLocaleString();
  hudMult.textContent = `x${hud.multiplier}`;
  hudMultBar.style.width = `${Math.round(hud.multiplierProgress * 100)}%`;

  hudSector.textContent = `SECTOR ${String(hud.sector).padStart(2, '0')}`;
  hudThreat.textContent = hud.arcadeMode === 'endless' ? hud.threatLabel : hud.skinName;
  hudTimer.textContent = formatTime(hud.blitzTimer !== null ? hud.blitzTimer : hud.survivalTime);
  hudTimer.style.color = hud.blitzTimer !== null && hud.blitzTimer <= 10 ? '#f43f5e' : '';
  hudKills.textContent = hud.kills.toLocaleString();
  if (hud.objectiveText) {
    hudObjective.textContent = hud.objectiveText;
    hudObjective.style.color = hud.objectiveAccent;
    hudObjective.classList.remove('hidden');
  } else {
    hudObjective.classList.add('hidden');
  }

  renderPips(hudHp, hud.hp, hud.maxHp, 'hp-on');
  renderPips(hudShield, hud.shield, hud.maxShield, 'shield-on');
  renderPips(hudBombs, hud.bombs, hud.maxBombs, 'bomb-on');
  hudDashBar.style.width = `${Math.round(hud.dashReadyRatio * 100)}%`;

  hudP2Row.classList.toggle('hidden', !hud.coopMode);
  if (hud.coopMode) {
    renderPips(hudP2Hp, hud.p2Hp, hud.p2MaxHp, 'p2-hp-on');
    hudP2Lv.textContent = hud.p2Downed ? 'DOWNED!' : `LV.${String(hud.p2GunLevel).padStart(2, '0')}`;
  }

  hudGunLevel.textContent = `LV.${String(hud.gunLevel).padStart(2, '0')}`;
  hudGunName.textContent = hud.gunName;
  hudXpFill.style.width = `${Math.round(hud.xpRatio * 100)}%`;
  hudFeverFill.style.width = `${Math.round(hud.feverRatio * 100)}%`;
  hudFeverFill.classList.toggle('active', hud.feverActive);
  hudFeverLabel.textContent = hud.feverActive ? 'HYPER-FEVER 2X!' : `FEVER ${Math.round(hud.feverRatio * 100)}%`;
  hudFeverLabel.classList.toggle('fever-hot', hud.feverActive);

  btnAutoAim.textContent = hud.autoAim ? 'AIM: AUTO' : 'AIM: MAN';
  btnAutoAim.classList.toggle('active', hud.autoAim);
  btnAutoFire.textContent = hud.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
  btnAutoFire.classList.toggle('active', hud.autoFire);
  btnBgm.textContent = hud.musicEnabled && !hud.muted ? 'BGM: ON' : 'BGM: OFF';
  btnBgm.classList.toggle('active', hud.musicEnabled && !hud.muted);
  hudTrack.textContent = hud.musicEnabled && !hud.muted ? `♪ ${hud.trackLabel} — ${hud.musicSection}` : '♪ MUSIC MUTED';
  btnMute.textContent = hud.muted ? 'SFX: OFF' : 'SFX: ON';
  btnMute.classList.toggle('active', !hud.muted);

  const buffs: string[] = [];
  if (hud.overclockRatio > 0) buffs.push(`<span class="buff-tag" style="color:#f97316">OC ${Math.ceil(hud.overclockRatio * 10)}s</span>`);
  if (hud.dronesRatio > 0) buffs.push(`<span class="buff-tag" style="color:#ec4899">DRN ${Math.ceil(hud.dronesRatio * 14)}s</span>`);
  if (hud.magnetRatio > 0) buffs.push(`<span class="buff-tag" style="color:#eab308">MAG ${Math.ceil(hud.magnetRatio * 7)}s</span>`);
  const buffHtml = buffs.join('');
  if (buffRow.dataset.buffKey !== buffHtml) {
    buffRow.dataset.buffKey = buffHtml;
    buffRow.innerHTML = buffHtml;
  }

  if (hud.levelUpBanner) {
    levelBanner.classList.remove('hidden');
    levelBanner.style.opacity = String(hud.levelUpBanner.alpha);
    levelBannerTitle.textContent = hud.levelUpBanner.title;
    levelBannerSub.textContent = hud.levelUpBanner.subtitle;
  } else {
    levelBanner.classList.add('hidden');
  }

  if (hud.pendingPerks && hud.phase === 'playing') {
    perkTimerFill.style.width = `${Math.round(hud.perkTimeRatio * 100)}%`;
    perkBarHeader.textContent =
      hud.controllerKind === 'ps5' ? 'PERK READY — D-PAD [←] [↑] [→]' : 'PERK READY — [1] [2] [3]';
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

  if (hud.phase === 'gameover' && hud.summary && hud.summary !== lastSummary) {
    lastSummary = hud.summary;
    scoreSubmittedForRun = false;
    btnSubmitScore.disabled = false;
    submitFeedback.textContent = '';

    const s = hud.summary;
    document.getElementById('go-badge')!.textContent = s.isNewBest
      ? `NEW PERSONAL RECORD (${s.mode}) // SIGNAL LOST`
      : `SIGNAL LOST (${s.mode}) // SURVIVOR DESTROYED`;
    document.getElementById('go-score')!.textContent = s.score.toLocaleString();
    document.getElementById('go-time')!.textContent = formatTime(s.survivalTime);
    document.getElementById('go-sector')!.textContent = String(s.sector).padStart(2, '0');
    document.getElementById('go-weapon')!.textContent = `LV.${s.gunLevel} ${s.gunName}`;
    document.getElementById('go-kills')!.textContent = s.kills.toLocaleString();
    document.getElementById('go-mult')!.textContent = `x${s.maxMultiplier}`;
    document.getElementById('go-best')!.textContent = s.bestScore.toLocaleString();

    const unlocksEl = document.getElementById('go-unlocks')!;
    if (s.newlyUnlocked.length > 0) {
      unlocksEl.textContent = `ARMORY UNLOCKED: ${s.newlyUnlocked.join(' • ')}`;
      unlocksEl.classList.remove('hidden');
    } else {
      unlocksEl.classList.add('hidden');
    }
  }
});

// ================= ARMORY MODAL =================
function renderCosmeticList<T extends string>(
  container: HTMLElement,
  items: CosmeticItem<T>[],
  equippedId: T,
  onSelect: (id: T) => void
): void {
  const stats = loadLifetimeStats();
  container.innerHTML = items
    .map((item) => {
      const unlocked = item.isUnlocked(stats);
      const equipped = item.id === equippedId;
      const cls = `cosmetic-card ${equipped ? 'equipped' : ''} ${!unlocked ? 'locked' : ''}`;
      const status = equipped ? 'EQUIPPED' : unlocked ? 'SELECT' : `LOCKED: ${item.unlockLabel}`;
      return `
        <button type="button" class="${cls}" data-id="${item.id}" ${!unlocked ? 'disabled' : ''}>
          <div class="cosmetic-top">
            <span class="swatch" style="background:${item.previewColor};box-shadow:0 0 8px ${item.previewColor}"></span>
            <span class="cosmetic-name">${item.name}</span>
          </div>
          <div class="cosmetic-desc">${item.desc}</div>
          <div class="cosmetic-status">${status}</div>
        </button>`;
    })
    .join('');

  container.onclick = (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-id]');
    if (!btn || btn.disabled) return;
    onSelect(btn.dataset.id as T);
    renderArmory();
  };
}

function renderArmory(): void {
  const stats = loadLifetimeStats();
  const loadout = engine.getLoadout();
  document.getElementById('armory-stats')!.innerHTML = `
    <div class="armory-stat-box"><div class="stat-label">TOTAL KILLS</div><strong class="tabular">${stats.totalKills.toLocaleString()}</strong></div>
    <div class="armory-stat-box"><div class="stat-label">BEST SCORE</div><strong class="tabular">${stats.bestScore.toLocaleString()}</strong></div>
    <div class="armory-stat-box"><div class="stat-label">PEAK GUN</div><strong class="tabular">LV.${stats.bestGunLevel}</strong></div>
    <div class="armory-stat-box"><div class="stat-label">BEST SECTOR</div><strong class="tabular">SEC ${stats.bestSector}</strong></div>
  `;

  renderCosmeticList<TrailId>(document.getElementById('armory-trails')!, TRAILS, loadout.trail, (id) => {
    engine.setLoadout({ ...engine.getLoadout(), trail: id });
  });
  renderCosmeticList<KillFxId>(document.getElementById('armory-killfx')!, KILL_FX, loadout.killFx, (id) => {
    engine.setLoadout({ ...engine.getLoadout(), killFx: id });
  });
  renderCosmeticList<HaloId>(document.getElementById('armory-halos')!, HALOS, loadout.halo, (id) => {
    engine.setLoadout({ ...engine.getLoadout(), halo: id });
  });
}

// ================= LEADERBOARD MODAL =================
function renderBoardRows(entries: LeaderboardEntry[], online: boolean): void {
  document.getElementById('board-status')!.textContent = online
    ? 'GLOBAL ONLINE RANKINGS // LIVE SYNC'
    : 'GLOBAL & LOCAL RANKINGS // OFFLINE CACHE';
  document.getElementById('board-rows')!.innerHTML = entries
    .map(
      (e, idx) => `
      <tr class="${e.isLocal ? 'is-local' : ''}">
        <td>#${idx + 1}</td>
        <td>${e.callsign}</td>
        <td>${e.mode}</td>
        <td>${String(e.sector).padStart(2, '0')}</td>
        <td>LV.${e.gunLevel}</td>
        <td>${formatTime(e.survivalTime)}</td>
        <td class="score-col">${e.score.toLocaleString()}</td>
      </tr>`
    )
    .join('');
}

async function openLeaderboard(): Promise<void> {
  overlayBoard.classList.remove('hidden');
  document.getElementById('board-rows')!.innerHTML = '<tr><td colspan="7">LOADING RANKINGS...</td></tr>';
  const { entries, online } = await fetchLeaderboard();
  renderBoardRows(entries, online);
}

// ================= BUTTON BINDINGS =================
function bindHudButton(id: string, handler: () => void): void {
  const el = document.getElementById(id)!;
  el.addEventListener('click', () => {
    el.blur();
    handler();
  });
}

const overlayVisuals = document.getElementById('overlay-visuals')!;
const overlayMultiplayer = document.getElementById('overlay-multiplayer')!;
const sliderMatrixLines = document.getElementById('slider-matrix-lines') as HTMLInputElement;
const sliderMatrixSpeed = document.getElementById('slider-matrix-speed') as HTMLInputElement;
const sliderSpaceIntensity = document.getElementById('slider-space-intensity') as HTMLInputElement;
const valMatrixLines = document.getElementById('val-matrix-lines')!;
const valMatrixSpeed = document.getElementById('val-matrix-speed')!;
const valSpaceIntensity = document.getElementById('val-space-intensity')!;
const matrixColorGrid = document.getElementById('matrix-color-grid')!;
const fxQualityRow = document.getElementById('fx-quality-row')!;
const zoomPresetRow = document.getElementById('zoom-preset-row')!;

function syncZoomButton(): void {
  const cur = engine.getVisualSettings().zoomPreset;
  const def = ZOOM_PRESETS.find((z) => z.id === cur) ?? ZOOM_PRESETS[1];
  btnZoom.textContent = `VIEW: ${def.short}`;
  btnZoom.classList.toggle('active', cur !== 'normal');
}

function renderVisualsMenu(): void {
  const s = engine.getVisualSettings();
  sliderMatrixLines.value = String(s.matrixLines);
  valMatrixLines.textContent = s.matrixLines === 0 ? 'OFF' : String(s.matrixLines);
  sliderMatrixSpeed.value = s.matrixSpeed.toFixed(1);
  valMatrixSpeed.textContent = `${s.matrixSpeed.toFixed(1)}x`;
  sliderSpaceIntensity.value = String(Math.round(s.spaceIntensity * 100));
  valSpaceIntensity.textContent = `${Math.round(s.spaceIntensity * 100)}%`;

  matrixColorGrid.innerHTML = MATRIX_COLOR_PRESETS.map(
    (p) => `
      <button type="button" class="color-chip ${p.id === s.matrixColor ? 'active' : ''}" data-mcolor="${p.id}">
        <span class="swatch" style="background:${p.hex}"></span>
        <span>${p.label}</span>
      </button>`
  ).join('');

  fxQualityRow.querySelectorAll<HTMLButtonElement>('[data-fx]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fx === s.fxQuality);
  });

  zoomPresetRow.innerHTML = ZOOM_PRESETS.map(
    (z) => `<button type="button" class="quality-btn ${z.id === s.zoomPreset ? 'active' : ''}" data-zoom="${z.id}">${z.label} ${z.short}</button>`
  ).join('');
  syncZoomButton();
}

sliderMatrixLines.addEventListener('input', () => {
  const lines = Number(sliderMatrixLines.value);
  valMatrixLines.textContent = lines === 0 ? 'OFF' : String(lines);
  engine.setVisualSettings({ ...engine.getVisualSettings(), matrixLines: lines });
});

sliderMatrixSpeed.addEventListener('input', () => {
  const speed = Number(sliderMatrixSpeed.value);
  valMatrixSpeed.textContent = `${speed.toFixed(1)}x`;
  engine.setVisualSettings({ ...engine.getVisualSettings(), matrixSpeed: speed });
});

sliderSpaceIntensity.addEventListener('input', () => {
  const pct = Number(sliderSpaceIntensity.value);
  valSpaceIntensity.textContent = `${pct}%`;
  engine.setVisualSettings({ ...engine.getVisualSettings(), spaceIntensity: pct / 100 });
});

matrixColorGrid.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-mcolor]');
  if (!btn) return;
  engine.setVisualSettings({ ...engine.getVisualSettings(), matrixColor: btn.dataset.mcolor as MatrixColorMode });
  renderVisualsMenu();
});

fxQualityRow.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-fx]');
  if (!btn) return;
  engine.setVisualSettings({ ...engine.getVisualSettings(), fxQuality: btn.dataset.fx as FxQuality });
  renderVisualsMenu();
});

zoomPresetRow.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-zoom]');
  if (!btn?.dataset.zoom) return;
  engine.setZoomPreset(btn.dataset.zoom as ZoomPreset);
  renderVisualsMenu();
});

// ================= MULTIPLAYER ROOM HUB =================
const mpRoomCode = document.getElementById('mp-room-code')!;
const mpRoomStatus = document.getElementById('mp-room-status')!;
const btnCopyRoom = document.getElementById('btn-copy-room')!;
const inputRoomCode = document.getElementById('input-room-code') as HTMLInputElement;
let activeRoomCode = '';

bindHudButton('btn-open-visuals', () => {
  renderVisualsMenu();
  overlayVisuals.classList.remove('hidden');
});
bindHudButton('btn-pause-visuals', () => {
  renderVisualsMenu();
  overlayVisuals.classList.remove('hidden');
});
bindHudButton('btn-close-visuals', () => overlayVisuals.classList.add('hidden'));

bindHudButton('btn-open-multiplayer', () => overlayMultiplayer.classList.remove('hidden'));
bindHudButton('btn-close-multiplayer', () => overlayMultiplayer.classList.add('hidden'));

bindHudButton('btn-create-room', () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'RRN-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  activeRoomCode = code;
  mpRoomCode.textContent = code;
  btnCopyRoom.classList.remove('hidden');
  mpRoomStatus.textContent = `SQUAD ROOM ${code} READY — SHARE CODE OR LAUNCH CO-OP`;
});

bindHudButton('btn-copy-room', () => {
  if (!activeRoomCode) return;
  void navigator.clipboard?.writeText(activeRoomCode).catch(() => {});
  mpRoomStatus.textContent = `COPIED ${activeRoomCode} TO CLIPBOARD`;
});

bindHudButton('btn-join-room', () => {
  const clean = inputRoomCode.value.toUpperCase().trim();
  if (clean.length < 4) {
    mpRoomStatus.textContent = 'ENTER A VALID ROOM CODE (E.G. RRN-7X4K)';
    return;
  }
  activeRoomCode = clean;
  mpRoomCode.textContent = clean;
  btnCopyRoom.classList.remove('hidden');
  mpRoomStatus.textContent = `SYNCED TO SQUAD ${clean} — READY TO DEPLOY`;
});

bindHudButton('btn-launch-squad', () => {
  overlayMultiplayer.classList.add('hidden');
  engine.startNewRun(true);
});

function closeAllModals(): void {
  overlayArmory.classList.add('hidden');
  overlayBoard.classList.add('hidden');
  overlayVisuals.classList.add('hidden');
  overlayMultiplayer.classList.add('hidden');
}

function openArmoryModal(): void {
  engine.pauseIfPlaying();
  closeAllModals();
  renderArmory();
  overlayArmory.classList.remove('hidden');
}

bindHudButton('btn-deploy-solo', () => {
  closeAllModals();
  engine.startNewRun(false);
});
bindHudButton('btn-deploy-coop', () => {
  closeAllModals();
  engine.startNewRun(true);
});
bindHudButton('btn-open-armory', openArmoryModal);
bindHudButton('btn-pause-armory', openArmoryModal);
bindHudButton('btn-go-armory', openArmoryModal);
bindHudButton('btn-close-armory', () => overlayArmory.classList.add('hidden'));
bindHudButton('btn-open-board', () => {
  engine.pauseIfPlaying();
  closeAllModals();
  void openLeaderboard();
});
bindHudButton('btn-pause-board', () => {
  engine.pauseIfPlaying();
  closeAllModals();
  void openLeaderboard();
});
bindHudButton('btn-go-board', () => {
  closeAllModals();
  void openLeaderboard();
});
bindHudButton('btn-close-board', () => overlayBoard.classList.add('hidden'));

bindHudButton('btn-resume', () => {
  closeAllModals();
  engine.togglePause();
});
bindHudButton('btn-restart-pause', () => {
  closeAllModals();
  engine.startNewRun(engine.isCoopMode());
});
bindHudButton('btn-pause-menu', () => {
  closeAllModals();
  engine.returnToTitle();
});
bindHudButton('btn-go-menu', () => {
  closeAllModals();
  engine.returnToTitle();
});
bindHudButton('btn-rerun', () => {
  closeAllModals();
  engine.startNewRun(engine.isCoopMode());
});
bindHudButton('btn-autoaim', () => engine.input.toggleAutoAim());
bindHudButton('btn-autofire', () => engine.input.toggleAutoFire());
bindHudButton('btn-zoom', () => {
  engine.stepZoom(1, true);
  syncZoomButton();
});
bindHudButton('btn-bgm', () => {
  engine.sound.unlock();
  engine.sound.toggleMusic();
});
bindHudButton('btn-next-track', () => {
  engine.sound.unlock();
  engine.sound.nextMovement();
});
bindHudButton('btn-mute', () => {
  engine.sound.unlock();
  engine.sound.toggleMute();
});
bindHudButton('btn-pause', () => engine.togglePause());

document.getElementById('submit-score-form')!.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!lastSummary || scoreSubmittedForRun) return;
  scoreSubmittedForRun = true;
  btnSubmitScore.disabled = true;
  submitFeedback.textContent = 'SUBMITTING...';

  const res = await submitScore({
    callsign: inputCallsign.value,
    score: lastSummary.score,
    sector: lastSummary.sector,
    gunLevel: lastSummary.gunLevel,
    mode: lastSummary.mode,
    survivalTime: lastSummary.survivalTime,
  });
  submitFeedback.textContent = res.online
    ? `POSTED ONLINE — GLOBAL RANK #${res.rank}`
    : `SAVED TO LEADERBOARD — RANK #${res.rank}`;
  renderBoardRows(res.entries, res.online);
});

document.getElementById('btn-touch-dash')!.addEventListener(
  'touchstart',
  (e) => {
    e.preventDefault();
    e.stopPropagation();
    engine.input.triggerDash();
  },
  { passive: false }
);
document.getElementById('btn-touch-bomb')!.addEventListener(
  'touchstart',
  (e) => {
    e.preventDefault();
    e.stopPropagation();
    engine.input.triggerBomb();
  },
  { passive: false }
);

let lastPerkTapTs = 0;
function triggerPerkFromTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const btn = target.closest<HTMLElement>('[data-perk]');
  if (!btn) return false;
  const now = performance.now();
  if (now - lastPerkTapTs < 140) return true;
  lastPerkTapTs = now;
  btn.blur();
  const idx = Number(btn.dataset.perk);
  if (Number.isInteger(idx)) {
    engine.choosePerk(idx);
    return true;
  }
  return false;
}

// Multi-touch safe: works on finger-down while holding movement/aim sticks on canvas
perkOptions.addEventListener(
  'touchstart',
  (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const el = document.elementFromPoint(t.clientX, t.clientY) ?? t.target;
      if (triggerPerkFromTarget(el)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
  },
  { passive: false }
);

// Desktop / stylus instant press: triggers on press without stealing focus or breaking WASD/firing
perkOptions.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') return;
  if (triggerPerkFromTarget(e.target)) {
    e.preventDefault();
    e.stopPropagation();
  }
});

// Fallback for keyboard / accessibility activation
perkOptions.addEventListener('click', (e) => {
  if (triggerPerkFromTarget(e.target)) {
    e.preventDefault();
    e.stopPropagation();
  }
});

window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
  if (e.code === 'Escape') {
    const anyModalOpen =
      !overlayArmory.classList.contains('hidden') ||
      !overlayBoard.classList.contains('hidden') ||
      !overlayVisuals.classList.contains('hidden') ||
      !overlayMultiplayer.classList.contains('hidden');
    if (anyModalOpen) {
      closeAllModals();
      e.stopImmediatePropagation();
      return;
    }
  }
  if (e.code === 'KeyM') {
    engine.sound.unlock();
    engine.sound.toggleMute();
  } else if (e.code === 'KeyB') {
    engine.sound.unlock();
    engine.sound.toggleMusic();
  } else if (e.code === 'KeyN') {
    engine.sound.unlock();
    engine.sound.nextMovement();
  } else if (e.code === 'KeyZ') {
    engine.stepZoom(1, true);
    syncZoomButton();
  } else if (e.code === 'Minus' || e.code === 'BracketLeft') {
    engine.stepZoom(1, false); // zoom out
    syncZoomButton();
  } else if (e.code === 'Equal' || e.code === 'BracketRight') {
    engine.stepZoom(-1, false); // zoom in
    syncZoomButton();
  }
});

let lastWheelZoomTs = 0;
window.addEventListener(
  'wheel',
  (e) => {
    const anyOverlay =
      !overlayTitle.classList.contains('hidden') ||
      !overlayPause.classList.contains('hidden') ||
      !overlayGameOver.classList.contains('hidden') ||
      !overlayArmory.classList.contains('hidden') ||
      !overlayBoard.classList.contains('hidden') ||
      !overlayVisuals.classList.contains('hidden') ||
      !overlayMultiplayer.classList.contains('hidden');
    if (anyOverlay || Math.abs(e.deltaY) < 8) return;
    const now = performance.now();
    if (now - lastWheelZoomTs < 140) return;
    lastWheelZoomTs = now;
    engine.stepZoom(e.deltaY > 0 ? 1 : -1, false);
    syncZoomButton();
  },
  { passive: true }
);

function renderModeGrid(): void {
  const active = engine.getArcadeMode();
  modeGrid.innerHTML = ARCADE_MODES.map(
    (m) => `
    <button type="button" class="mode-card ${m.id === active ? 'active' : ''}" data-mode="${m.id}" style="--mode-accent:${m.accent}">
      <div class="mode-tag">${m.tag}</div>
      <div class="mode-name">${m.name}</div>
      <div class="mode-skin">${m.skinName}</div>
    </button>`
  ).join('');
  const cur = ARCADE_MODES.find((m) => m.id === active) ?? ARCADE_MODES[0];
  modeDesc.textContent = cur.desc;
}

modeGrid.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
  if (!btn?.dataset.mode) return;
  engine.sound.unlock();
  engine.setArcadeMode(btn.dataset.mode as ArcadeModeId);
  renderModeGrid();
});

syncZoomButton();
renderModeGrid();
engine.startLoop();
