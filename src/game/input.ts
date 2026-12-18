export type ControllerKind = 'none' | 'ps5' | 'xbox' | 'generic';

export interface Player2Input {
  moveX: number;
  moveY: number;
  aimStickX: number;
  aimStickY: number;
  usingStickAim: boolean;
  firing: boolean;
  dashPressed: boolean;
  bombPressed: boolean;
}

export interface InputState {
  moveX: number;
  moveY: number;
  aimWorldX: number;
  aimWorldY: number;
  aimScreenX: number;
  aimScreenY: number;
  aimStickX: number;
  aimStickY: number;
  usingStickAim: boolean;
  firing: boolean;
  bombPressed: boolean;
  dashPressed: boolean;
  perkChoice: number | null; // 0, 1, or 2
  pausePressed: boolean;
  confirmPressed: boolean;
  autoFire: boolean;
  controllerKind: ControllerKind;
  controllerName: string;
  p2: Player2Input;
}

interface TouchStick {
  id: number | null;
  originX: number;
  originY: number;
  curX: number;
  curY: number;
}

function applyRadialDeadzone(x: number, y: number, deadzone: number): { x: number; y: number; mag: number } {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0, mag: 0 };
  const rescaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  // Subtle quadratic curve for Geometry Wars-style precision micro-dodging
  const curved = rescaled * (0.65 + 0.35 * rescaled);
  return { x: (x / mag) * curved, y: (y / mag) * curved, mag: curved };
}

function detectControllerKind(id: string): ControllerKind {
  const lower = id.toLowerCase();
  if (
    lower.includes('dualsense') ||
    lower.includes('054c') ||
    lower.includes('playstation') ||
    lower.includes('ps5') ||
    lower.includes('ps4') ||
    lower.includes('dualshock') ||
    lower.includes('wireless controller')
  ) {
    return 'ps5';
  }
  if (lower.includes('xbox') || lower.includes('045e') || lower.includes('xinput')) {
    return 'xbox';
  }
  return 'generic';
}

export class InputManager {
  private keys = new Set<string>();
  private mouseScreenX = window.innerWidth * 0.5;
  private mouseScreenY = window.innerHeight * 0.5;
  private mouseDown = false;
  private activePointerId: number | null = null;

  private bombQueued = false;
  private dashQueued = false;
  private pauseQueued = false;
  private confirmQueued = false;
  private perkQueued: number | null = null;

  private prevGp = {
    bomb: false,
    dash: false,
    pause: false,
    confirm: false,
    autoFire: false,
    dpadLeft: false,
    dpadUp: false,
    dpadRight: false,
  };

  autoFire = true;
  autoAim = false;
  isTouchDevice = false;
  controllerKind: ControllerKind = 'none';
  controllerName = '';
  private activeGamepadIndex: number | null = null;

  // Dual-stick mobile touch state
  leftStick: TouchStick = { id: null, originX: 0, originY: 0, curX: 0, curY: 0 };
  rightStick: TouchStick = { id: null, originX: 0, originY: 0, curX: 0, curY: 0 };

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.bindEvents();
  }

  private updateMousePos(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = clientX - rect.left;
    this.mouseScreenY = clientY - rect.top;
  }

  private isInteractiveUiTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('button, a, input, [data-perk]'));
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        if (code === 'Space' || code === 'KeyE') this.bombQueued = true;
        if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ') this.dashQueued = true;
        if (code === 'Escape' || code === 'KeyP') this.pauseQueued = true;
        if (code === 'KeyF' || code === 'Tab') this.autoFire = !this.autoFire;
        if (code === 'KeyC') this.autoAim = !this.autoAim;
        if (code === 'Digit1') this.perkQueued = 0;
        if (code === 'Digit2') this.perkQueued = 1;
        if (code === 'Digit3') this.perkQueued = 2;
        if (code === 'Enter') this.confirmQueued = true;
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.activePointerId = null;
    });

    // Global Pointer + Mouse listeners on window (never clobber mouseDown=false on move)
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        this.updateMousePos(e.clientX, e.clientY);
        if ((e.buttons & 1) !== 0 && !this.isInteractiveUiTarget(e.target)) {
          this.mouseDown = true;
        }
      },
      { passive: true }
    );

    window.addEventListener(
      'mousemove',
      (e) => {
        this.updateMousePos(e.clientX, e.clientY);
      },
      { passive: true }
    );

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.updateMousePos(e.clientX, e.clientY);
      if (this.isInteractiveUiTarget(e.target)) return;
      window.focus();

      if (e.button === 0) {
        this.mouseDown = true;
        this.activePointerId = e.pointerId;
      } else if (e.button === 2) {
        this.bombQueued = true;
      } else if (e.button === 1) {
        e.preventDefault();
        this.dashQueued = true;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.isInteractiveUiTarget(e.target) && e.pointerId !== this.activePointerId) return;
      if (e.button === 0 || e.pointerId === this.activePointerId) {
        this.mouseDown = false;
        this.activePointerId = null;
      }
    });

    window.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.activePointerId) {
        this.mouseDown = false;
        this.activePointerId = null;
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.isInteractiveUiTarget(e.target)) return;
      this.updateMousePos(e.clientX, e.clientY);
      window.focus();
      if (e.button === 0) this.mouseDown = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (this.isInteractiveUiTarget(e.target)) return;
      if (e.button === 0) this.mouseDown = false;
    });

    window.addEventListener('contextmenu', (e) => {
      if (!this.isInteractiveUiTarget(e.target)) {
        e.preventDefault();
      }
    });

    // Gamepad connect / disconnect events (PS5 DualSense, Xbox, etc.)
    window.addEventListener('gamepadconnected', (e) => {
      const gp = e.gamepad;
      this.activeGamepadIndex = gp.index;
      this.controllerKind = detectControllerKind(gp.id);
      this.controllerName = gp.id;
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.controllerKind = 'none';
        this.controllerName = '';
      }
    });

    // Mobile dual-stick touch controls
    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        this.isTouchDevice = true;
        const rect = this.canvas.getBoundingClientRect();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const x = t.clientX - rect.left;
          const y = t.clientY - rect.top;
          if (x < rect.width * 0.5 && this.leftStick.id === null) {
            this.leftStick = { id: t.identifier, originX: x, originY: y, curX: x, curY: y };
          } else if (x >= rect.width * 0.5 && this.rightStick.id === null) {
            this.rightStick = { id: t.identifier, originX: x, originY: y, curX: x, curY: y };
          }
        }
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        const rect = this.canvas.getBoundingClientRect();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const x = t.clientX - rect.left;
          const y = t.clientY - rect.top;
          if (t.identifier === this.leftStick.id) {
            this.leftStick.curX = x;
            this.leftStick.curY = y;
          } else if (t.identifier === this.rightStick.id) {
            this.rightStick.curX = x;
            this.rightStick.curY = y;
          }
        }
      },
      { passive: true }
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.leftStick.id) this.leftStick.id = null;
        if (t.identifier === this.rightStick.id) this.rightStick.id = null;
      }
    };
    this.canvas.addEventListener('touchend', endTouch, { passive: true });
    this.canvas.addEventListener('touchcancel', endTouch, { passive: true });
  }

  /**
   * PS5 DualSense & standard Gamepad haptic feedback (dual-rumble).
   */
  rumble(durationMs: number, weakMagnitude: number, strongMagnitude: number): void {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const gp = this.activeGamepadIndex !== null ? pads[this.activeGamepadIndex] : pads.find(Boolean);
    if (!gp) return;
    const actuator = (gp as Gamepad & {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: {
            startDelay: number;
            duration: number;
            weakMagnitude: number;
            strongMagnitude: number;
          }
        ) => Promise<void>;
      };
    }).vibrationActuator;
    if (actuator?.playEffect) {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
          strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
        })
        .catch(() => {});
    }
  }

  triggerBomb(): void {
    this.bombQueued = true;
  }

  triggerDash(): void {
    this.dashQueued = true;
  }

  toggleAutoFire(): void {
    this.autoFire = !this.autoFire;
  }

  toggleAutoAim(): void {
    this.autoAim = !this.autoAim;
  }

  private readGamepadAxes(gp: Gamepad): { lx: number; ly: number; rx: number; ry: number } {
    // Standard mapping (Chrome/Edge/Safari/Firefox on Windows/macOS/Linux for DualSense & Xbox)
    if (gp.mapping === 'standard' || gp.axes.length <= 4) {
      return {
        lx: gp.axes[0] ?? 0,
        ly: gp.axes[1] ?? 0,
        rx: gp.axes[2] ?? 0,
        ry: gp.axes[3] ?? 0,
      };
    }
    // Non-standard raw Linux HID DualSense layout: axes 0/1 = L stick, axes 2/5 or 3/4 = R stick
    const kind = detectControllerKind(gp.id);
    if (kind === 'ps5' && gp.axes.length >= 6) {
      return {
        lx: gp.axes[0] ?? 0,
        ly: gp.axes[1] ?? 0,
        rx: gp.axes[3] ?? gp.axes[2] ?? 0,
        ry: gp.axes[4] ?? gp.axes[5] ?? 0,
      };
    }
    return {
      lx: gp.axes[0] ?? 0,
      ly: gp.axes[1] ?? 0,
      rx: gp.axes[2] ?? 0,
      ry: gp.axes[3] ?? 0,
    };
  }

  private prevGp2 = { bomb: false, dash: false };
  private prevP2KbDash = false;
  private prevP2KbBomb = false;

  poll(camX: number, camY: number, viewW: number, viewH: number, coopMode = false, camZoom = 1): InputState {
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has('KeyW')) moveY -= 1;
    if (this.keys.has('KeyS')) moveY += 1;
    if (this.keys.has('KeyA')) moveX -= 1;
    if (this.keys.has('KeyD')) moveX += 1;

    let arrowX = 0;
    let arrowY = 0;
    if (this.keys.has('ArrowUp')) arrowY -= 1;
    if (this.keys.has('ArrowDown')) arrowY += 1;
    if (this.keys.has('ArrowLeft')) arrowX -= 1;
    if (this.keys.has('ArrowRight')) arrowX += 1;

    // P2 shared-keyboard movement in Co-op mode
    let p2MoveX = 0;
    let p2MoveY = 0;
    let p2AimStickX = 0;
    let p2AimStickY = 0;
    let p2UsingStickAim = false;
    let p2Firing = this.autoFire;
    let p2DashPressed = false;
    let p2BombPressed = false;

    let aimStickX = 0;
    let aimStickY = 0;
    let usingStickAim = false;
    let firing = this.mouseDown || this.autoFire || this.keys.has('KeyJ');

    if (coopMode) {
      if (arrowX !== 0 || arrowY !== 0) {
        const inv = arrowX !== 0 && arrowY !== 0 ? 1 / Math.SQRT2 : 1;
        p2MoveX = arrowX * inv;
        p2MoveY = arrowY * inv;
      }
      const p2KbDash = this.keys.has('ShiftRight') || this.keys.has('Numpad0');
      const p2KbBomb = this.keys.has('Slash') || this.keys.has('NumpadEnter');
      if (p2KbDash && !this.prevP2KbDash) p2DashPressed = true;
      if (p2KbBomb && !this.prevP2KbBomb) p2BombPressed = true;
      this.prevP2KbDash = p2KbDash;
      this.prevP2KbBomb = p2KbBomb;
    } else {
      // Solo mode: Arrows move if WASD isn't held, OR act as 8-way twin-stick aim while WASD is held!
      const usingWasd = moveX !== 0 || moveY !== 0;
      if (!usingWasd && (arrowX !== 0 || arrowY !== 0)) {
        moveX = arrowX;
        moveY = arrowY;
      } else if (usingWasd && (arrowX !== 0 || arrowY !== 0)) {
        const len = Math.hypot(arrowX, arrowY) || 1;
        aimStickX = arrowX / len;
        aimStickY = arrowY / len;
        usingStickAim = true;
        firing = true;
      }
    }

    // IJKL twin-stick aim works in both Solo and Co-op for P1 (great for laptop trackpads!)
    let ijklX = 0;
    let ijklY = 0;
    if (this.keys.has('KeyI')) ijklY -= 1;
    if (this.keys.has('KeyK')) ijklY += 1;
    if (this.keys.has('KeyJ')) ijklX -= 1;
    if (this.keys.has('KeyL')) ijklX += 1;
    if (ijklX !== 0 || ijklY !== 0) {
      const len = Math.hypot(ijklX, ijklY) || 1;
      aimStickX = ijklX / len;
      aimStickY = ijklY / len;
      usingStickAim = true;
      firing = true;
    }

    if (moveX !== 0 && moveY !== 0) {
      const inv = 1 / Math.SQRT2;
      moveX *= inv;
      moveY *= inv;
    }

    // Touch dual-stick (P1)
    const maxTouchRadius = 56;
    if (this.leftStick.id !== null) {
      const dx = this.leftStick.curX - this.leftStick.originX;
      const dy = this.leftStick.curY - this.leftStick.originY;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        const clamped = Math.min(d, maxTouchRadius) / maxTouchRadius;
        moveX = (dx / d) * clamped;
        moveY = (dy / d) * clamped;
      }
    }
    if (this.rightStick.id !== null) {
      const dx = this.rightStick.curX - this.rightStick.originX;
      const dy = this.rightStick.curY - this.rightStick.originY;
      const d = Math.hypot(dx, dy);
      if (d > 10) {
        aimStickX = dx / d;
        aimStickY = dy / d;
        usingStickAim = true;
        firing = true;
      }
    }

    // PS5 DualSense / Xbox / Standard Gamepad routing (supports 1 or 2 controllers!)
    const connectedPads: Gamepad[] = [];
    const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of rawPads) {
      if (gp && gp.connected) connectedPads.push(gp);
    }

    // In Co-op with 1 controller: P1 = Keyboard+Mouse, P2 = Controller!
    // In Co-op with 2+ controllers: P1 = Pad 0, P2 = Pad 1!
    // In Solo: P1 = Pad 0!
    const p1Pad: Gamepad | null =
      !coopMode ? connectedPads[0] ?? null : connectedPads.length >= 2 ? connectedPads[0] : null;
    const p2Pad: Gamepad | null =
      coopMode ? (connectedPads.length >= 2 ? connectedPads[1] : connectedPads[0] ?? null) : null;

    const primaryDisplayPad = p1Pad ?? p2Pad;
    if (primaryDisplayPad) {
      this.activeGamepadIndex = primaryDisplayPad.index;
      this.controllerKind = detectControllerKind(primaryDisplayPad.id);
      this.controllerName = primaryDisplayPad.id;
    } else if (this.controllerKind !== 'none') {
      this.controllerKind = 'none';
      this.controllerName = '';
      this.activeGamepadIndex = null;
    }

    const readBtn = (gp: Gamepad, idx: number): boolean =>
      Boolean(gp.buttons[idx]?.pressed || (gp.buttons[idx]?.value ?? 0) > 0.35);

    if (p1Pad) {
      const { lx, ly, rx, ry } = this.readGamepadAxes(p1Pad);
      const left = applyRadialDeadzone(lx, ly, 0.14);
      if (left.mag > 0) {
        moveX = left.x;
        moveY = left.y;
      }
      const right = applyRadialDeadzone(rx, ry, 0.18);
      if (right.mag > 0) {
        aimStickX = right.x / right.mag;
        aimStickY = right.y / right.mag;
        usingStickAim = true;
        firing = true;
      }
      if (readBtn(p1Pad, 7)) firing = true;

      const gpDash = readBtn(p1Pad, 4) || readBtn(p1Pad, 6) || readBtn(p1Pad, 0);
      const gpBomb = readBtn(p1Pad, 5) || readBtn(p1Pad, 1) || readBtn(p1Pad, 3);
      const gpPause = readBtn(p1Pad, 9);
      const gpConfirm = readBtn(p1Pad, 0) || readBtn(p1Pad, 9);
      const gpAutoFire = readBtn(p1Pad, 2);
      const gpDpadLeft = readBtn(p1Pad, 14);
      const gpDpadUp = readBtn(p1Pad, 12);
      const gpDpadRight = readBtn(p1Pad, 15);

      if (gpDash && !this.prevGp.dash) this.dashQueued = true;
      if (gpBomb && !this.prevGp.bomb) this.bombQueued = true;
      if (gpPause && !this.prevGp.pause) this.pauseQueued = true;
      if (gpConfirm && !this.prevGp.confirm) this.confirmQueued = true;
      if (gpAutoFire && !this.prevGp.autoFire) this.autoFire = !this.autoFire;
      if (gpDpadLeft && !this.prevGp.dpadLeft) this.perkQueued = 0;
      if (gpDpadUp && !this.prevGp.dpadUp) this.perkQueued = 1;
      if (gpDpadRight && !this.prevGp.dpadRight) this.perkQueued = 2;

      this.prevGp = {
        bomb: gpBomb,
        dash: gpDash,
        pause: gpPause,
        confirm: gpConfirm,
        autoFire: gpAutoFire,
        dpadLeft: gpDpadLeft,
        dpadUp: gpDpadUp,
        dpadRight: gpDpadRight,
      };
    }

    if (p2Pad) {
      const { lx, ly, rx, ry } = this.readGamepadAxes(p2Pad);
      const left = applyRadialDeadzone(lx, ly, 0.14);
      if (left.mag > 0) {
        p2MoveX = left.x;
        p2MoveY = left.y;
      }
      const right = applyRadialDeadzone(rx, ry, 0.18);
      if (right.mag > 0) {
        p2AimStickX = right.x / right.mag;
        p2AimStickY = right.y / right.mag;
        p2UsingStickAim = true;
        p2Firing = true;
      }
      if (readBtn(p2Pad, 7)) p2Firing = true;

      const gp2Dash = readBtn(p2Pad, 4) || readBtn(p2Pad, 6) || readBtn(p2Pad, 0);
      const gp2Bomb = readBtn(p2Pad, 5) || readBtn(p2Pad, 1) || readBtn(p2Pad, 3);
      if (gp2Dash && !this.prevGp2.dash) p2DashPressed = true;
      if (gp2Bomb && !this.prevGp2.bomb) p2BombPressed = true;
      this.prevGp2 = { bomb: gp2Bomb, dash: gp2Dash };
    }

    const z = Math.max(0.35, camZoom);
    const aimWorldX = camX + (this.mouseScreenX - viewW * 0.5) / z;
    const aimWorldY = camY + (this.mouseScreenY - viewH * 0.5) / z;

    const state: InputState = {
      moveX,
      moveY,
      aimWorldX,
      aimWorldY,
      aimScreenX: this.mouseScreenX,
      aimScreenY: this.mouseScreenY,
      aimStickX,
      aimStickY,
      usingStickAim,
      firing,
      bombPressed: this.bombQueued,
      dashPressed: this.dashQueued,
      perkChoice: this.perkQueued,
      pausePressed: this.pauseQueued,
      confirmPressed: this.confirmQueued,
      autoFire: this.autoFire,
      controllerKind: this.controllerKind,
      controllerName: this.controllerName,
      p2: {
        moveX: p2MoveX,
        moveY: p2MoveY,
        aimStickX: p2AimStickX,
        aimStickY: p2AimStickY,
        usingStickAim: p2UsingStickAim,
        firing: p2Firing,
        dashPressed: p2DashPressed,
        bombPressed: p2BombPressed,
      },
    };

    this.bombQueued = false;
    this.dashQueued = false;
    this.pauseQueued = false;
    this.confirmQueued = false;
    this.perkQueued = null;

    return state;
  }

  renderTouchSticks(ctx: CanvasRenderingContext2D): void {
    const drawStick = (stick: TouchStick, color: string) => {
      if (stick.id === null) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(stick.originX, stick.originY, 52, 0, Math.PI * 2);
      ctx.stroke();

      const dx = stick.curX - stick.originX;
      const dy = stick.curY - stick.originY;
      const d = Math.hypot(dx, dy);
      const clamp = Math.min(d, 52);
      const kx = stick.originX + (d > 0 ? (dx / d) * clamp : 0);
      const ky = stick.originY + (d > 0 ? (dy / d) * clamp : 0);

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(kx, ky, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawStick(this.leftStick, '#38bdf8');
    drawStick(this.rightStick, '#f97316');
  }
}
