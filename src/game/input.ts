export type ControllerKind = 'none' | 'ps5' | 'xbox' | 'generic';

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

  autoFire = false;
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

    // Global Pointer + Mouse listeners on window so WASD + mouse never lose sync
    // or get blocked by canvas focus / HUD overlays / drag gestures.
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        this.updateMousePos(e.clientX, e.clientY);
        // Continuously sync primary button state from hardware bitmask
        if (!this.isInteractiveUiTarget(e.target)) {
          this.mouseDown = (e.buttons & 1) !== 0;
        }
      },
      { passive: true }
    );

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.updateMousePos(e.clientX, e.clientY);
      if (this.isInteractiveUiTarget(e.target)) return;

      // Prevent browser drag/selection that can lock mouse while holding keys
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
      if (e.button === 0 || e.pointerId === this.activePointerId) {
        this.mouseDown = (e.buttons & 1) !== 0;
        if (!this.mouseDown) this.activePointerId = null;
      }
    });

    window.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.activePointerId) {
        this.mouseDown = false;
        this.activePointerId = null;
      }
    });

    // Fallback mousedown/mouseup in case an embedded webview fires mouse events without pointer bitmask
    window.addEventListener('mousedown', (e) => {
      if (this.isInteractiveUiTarget(e.target)) return;
      this.updateMousePos(e.clientX, e.clientY);
      if (e.button === 0) this.mouseDown = true;
    });

    window.addEventListener('mouseup', (e) => {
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

  poll(camX: number, camY: number, viewW: number, viewH: number): InputState {
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has('KeyW')) moveY -= 1;
    if (this.keys.has('KeyS')) moveY += 1;
    if (this.keys.has('KeyA')) moveX -= 1;
    if (this.keys.has('KeyD')) moveX += 1;

    // Arrow keys also move unless used as twin-stick aim when WASD is held!
    const usingWasd = moveX !== 0 || moveY !== 0;
    let arrowAimX = 0;
    let arrowAimY = 0;
    if (this.keys.has('ArrowUp')) arrowAimY -= 1;
    if (this.keys.has('ArrowDown')) arrowAimY += 1;
    if (this.keys.has('ArrowLeft')) arrowAimX -= 1;
    if (this.keys.has('ArrowRight')) arrowAimX += 1;

    if (!usingWasd && (arrowAimX !== 0 || arrowAimY !== 0)) {
      moveX = arrowAimX;
      moveY = arrowAimY;
      arrowAimX = 0;
      arrowAimY = 0;
    }

    if (moveX !== 0 && moveY !== 0) {
      const inv = 1 / Math.SQRT2;
      moveX *= inv;
      moveY *= inv;
    }

    let aimStickX = 0;
    let aimStickY = 0;
    let usingStickAim = false;
    // KeyJ or Left-Click or Auto-Fire can shoot (KeyJ/Arrow-aim guarantees zero palm-rejection issues on laptops!)
    let firing = this.mouseDown || this.autoFire || this.keys.has('KeyJ');

    if (usingWasd && (arrowAimX !== 0 || arrowAimY !== 0)) {
      const len = Math.hypot(arrowAimX, arrowAimY) || 1;
      aimStickX = arrowAimX / len;
      aimStickY = arrowAimY / len;
      usingStickAim = true;
      firing = true;
    }

    // Touch dual-stick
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

    // PS5 DualSense / Xbox / Standard Gamepad Twin-Stick Support
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    let foundPad: Gamepad | null = null;
    for (const gp of gamepads) {
      if (gp && gp.connected) {
        foundPad = gp;
        break;
      }
    }

    if (foundPad) {
      this.activeGamepadIndex = foundPad.index;
      this.controllerKind = detectControllerKind(foundPad.id);
      this.controllerName = foundPad.id;

      const { lx, ly, rx, ry } = this.readGamepadAxes(foundPad);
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

      const btn = (idx: number): boolean => Boolean(foundPad!.buttons[idx]?.pressed || (foundPad!.buttons[idx]?.value ?? 0) > 0.35);

      // PS5 DualSense standard button map:
      // 0: Cross (✕), 1: Circle (○), 2: Square (□), 3: Triangle (△)
      // 4: L1, 5: R1, 6: L2, 7: R2, 8: Create, 9: Options
      // 12: D-Pad Up, 13: D-Pad Down, 14: D-Pad Left, 15: D-Pad Right
      if (btn(7)) firing = true; // R2 analog trigger shoots even while using L stick

      const gpDash = btn(4) || btn(6) || btn(0); // L1 / L2 / Cross
      const gpBomb = btn(5) || btn(1) || btn(3); // R1 / Circle / Triangle
      const gpPause = btn(9); // Options / Start
      const gpConfirm = btn(0) || btn(9); // Cross / Options
      const gpAutoFire = btn(2); // Square toggles Auto-Fire
      const gpDpadLeft = btn(14);
      const gpDpadUp = btn(12);
      const gpDpadRight = btn(15);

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
    } else if (this.controllerKind !== 'none') {
      this.controllerKind = 'none';
      this.controllerName = '';
      this.activeGamepadIndex = null;
    }

    const aimWorldX = camX - viewW * 0.5 + this.mouseScreenX;
    const aimWorldY = camY - viewH * 0.5 + this.mouseScreenY;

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
