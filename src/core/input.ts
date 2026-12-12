// Unified input: keyboard, gamepad (standard mapping: DualSense / Xbox), TV remote (D-pad + OK + Back)
// and on-screen touch controls all feed the same per-frame action state.
import { platform } from './platform';

export type Action =
  | 'left' | 'right' | 'up' | 'down'
  | 'fire' | 'jump' | 'backflip' | 'weapons' | 'pause'
  | 'ok' | 'back'
  | 'zoomIn' | 'zoomOut';

const KEYMAP: Record<string, Action[]> = {
  ArrowLeft: ['left'], ArrowRight: ['right'], ArrowUp: ['up'], ArrowDown: ['down'],
  KeyA: ['left'], KeyD: ['right'], KeyW: ['up'], KeyS: ['down'],
  Space: ['fire', 'ok'],
  Enter: ['jump', 'ok'], NumpadEnter: ['jump', 'ok'],
  Backspace: ['backflip', 'back'],
  KeyQ: ['weapons'], Tab: ['weapons'], ContextMenu: ['weapons'], KeyM: ['weapons'],
  Escape: ['pause', 'back'], GoBack: ['back', 'pause'], BrowserBack: ['back', 'pause'],
  Equal: ['zoomIn'], NumpadAdd: ['zoomIn'], Minus: ['zoomOut'], NumpadSubtract: ['zoomOut'],
};

// On Android (phones with remotes / TV boxes) the OK button arrives as Enter: there it means fire/select.
function codeOf(e: KeyboardEvent): string {
  if (e.code) return e.code;
  const k = e.key;
  if (k === 'Enter') return 'Enter';
  if (k === ' ') return 'Space';
  if (k.startsWith('Arrow')) return k;
  if (k === 'Escape' || k === 'GoBack' || k === 'Backspace' || k === 'BrowserBack') return k;
  if (k === 'ContextMenu') return 'ContextMenu';
  if (e.keyCode === 23) return 'Enter'; // DPAD_CENTER
  if (e.keyCode === 4) return 'GoBack';
  return k;
}

class InputHub {
  private held = new Set<Action>();
  private pressed = new Set<Action>();
  private released = new Set<Action>();
  private touchHeld = new Set<Action>();
  private padPrev: Record<number, boolean> = {};
  padAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
  lastDevice: 'mouse' | 'key' | 'pad' | 'touch' = 'mouse';
  tvMode = false; // a D-pad-only device was detected (OK held = charge)
  private lastTap: Record<string, number> = {};
  doubleTap: Action | null = null;
  textInputActive = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (this.textInputActive) return;
      let code = codeOf(e);
      if (platform() === 'android' && (code === 'Enter' || code === 'NumpadEnter')) { code = 'Space'; this.tvMode = true; }
      const acts = KEYMAP[code];
      if (!acts) return;
      e.preventDefault();
      this.lastDevice = 'key';
      if (e.repeat) return;
      for (const a of acts) { if (!this.held.has(a)) this.pressed.add(a); this.held.add(a); }
      // double tap left/right = jump (TV remotes have no jump button)
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        const now = performance.now();
        if (now - (this.lastTap[code] || 0) < 280) this.doubleTap = code === 'ArrowLeft' ? 'left' : 'right';
        this.lastTap[code] = now;
      }
    });
    window.addEventListener('keyup', (e) => {
      let code = codeOf(e);
      if (platform() === 'android' && (code === 'Enter' || code === 'NumpadEnter')) code = 'Space';
      const acts = KEYMAP[code];
      if (!acts) return;
      for (const a of acts) { this.held.delete(a); this.released.add(a); }
    });
    window.addEventListener('blur', () => { for (const a of this.held) this.released.add(a); this.held.clear(); });
    window.addEventListener('pointerdown', (e) => { this.lastDevice = e.pointerType === 'touch' ? 'touch' : 'mouse'; }, true);
    // Android: MainActivity forwards gamepad buttons/axes here (the WebView Gamepad API is unreliable on TV boxes)
    (window as any).__ibpad = (m: { dev: string; k?: number; down?: boolean; ax?: number[] }) => this.nativePad(m);
    // Android hardware Back (phones + TV remotes) via Capacitor App plugin
    const app = window.Capacitor?.Plugins?.App;
    if (app?.addListener) app.addListener('backButton', () => { this.pressed.add('back'); this.pressed.add('pause'); this.lastDevice = 'key'; });
  }

  // Call once per frame before reading.
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) { this.padAxes = { ...this.nativeAxes }; return; }
    const dz = (v: number) => (Math.abs(v) < 0.22 ? 0 : v);
    this.padAxes = { lx: dz(pad.axes[0] || 0), ly: dz(pad.axes[1] || 0), rx: dz(pad.axes[2] || 0), ry: dz(pad.axes[3] || 0) };
    const b = (i: number) => !!pad!.buttons[i] && (pad!.buttons[i].pressed || pad!.buttons[i].value > 0.5);
    const map: [number, Action[]][] = [
      [0, ['fire', 'ok']], [1, ['jump', 'back']], [2, ['backflip']], [3, ['weapons']],
      [6, ['zoomOut']], [7, ['zoomIn']], [9, ['pause']], [8, ['back']],
      [12, ['up']], [13, ['down']], [14, ['left']], [15, ['right']],
    ];
    for (const [i, acts] of map) {
      const now = b(i), was = !!this.padPrev[i];
      if (now && !was) { for (const a of acts) { this.pressed.add(a); this.held.add(a); } this.lastDevice = 'pad'; }
      if (!now && was) for (const a of acts) { this.held.delete(a); this.released.add(a); }
      this.padPrev[i] = now;
    }
    // left stick as digital directions for menus (edge detection)
    const dirs: [boolean, Action][] = [[this.padAxes.lx < -0.6, 'left'], [this.padAxes.lx > 0.6, 'right'], [this.padAxes.ly < -0.6, 'up'], [this.padAxes.ly > 0.6, 'down']];
    for (const [on, a] of dirs) {
      const key = 100 + ['left', 'right', 'up', 'down'].indexOf(a);
      if (on && !this.padPrev[key]) { this.pressed.add(a); this.lastDevice = 'pad'; }
      this.padPrev[key] = on;
    }
    if (Math.abs(this.padAxes.lx) + Math.abs(this.padAxes.ly) + Math.abs(this.padAxes.rx) + Math.abs(this.padAxes.ry) > 0) this.lastDevice = 'pad';
  }

  private nativeAxes = { lx: 0, ly: 0, rx: 0, ry: 0 };
  private nativePad(m: { dev: string; k?: number; down?: boolean; ax?: number[] }) {
    this.lastDevice = 'pad';
    if (m.k !== undefined) {
      const MAP: Record<number, Action[]> = {
        96: ['fire', 'ok'], 23: ['fire', 'ok'], 97: ['jump', 'back'], 99: ['backflip'], 100: ['weapons'],
        104: ['zoomOut'], 105: ['zoomIn'], 108: ['pause'], 109: ['back'], 4: ['back', 'pause'],
        19: ['up'], 20: ['down'], 21: ['left'], 22: ['right'],
      };
      const acts = MAP[m.k];
      if (!acts) return;
      for (const a of acts) {
        if (m.down) { if (!this.held.has(a)) this.pressed.add(a); this.held.add(a); }
        else { this.held.delete(a); this.released.add(a); }
      }
      return;
    }
    if (m.ax) {
      const [x, y, hx, hy, lt, rt, z, rz] = m.ax;
      const dz = (v: number) => (Math.abs(v || 0) < 0.22 ? 0 : v || 0);
      const prev = this.nativeAxes;
      this.nativeAxes = { lx: dz(x), ly: dz(y), rx: dz(z), ry: dz(rz) };
      const edge = (on: boolean, was: boolean, a: Action) => {
        if (on && !was) { this.pressed.add(a); this.held.add(a); }
        if (!on && was) { this.held.delete(a); this.released.add(a); }
      };
      edge(hx < -0.5 || this.nativeAxes.lx < -0.6, (this as any)._hl, 'left'); (this as any)._hl = hx < -0.5 || this.nativeAxes.lx < -0.6;
      edge(hx > 0.5 || this.nativeAxes.lx > 0.6, (this as any)._hr, 'right'); (this as any)._hr = hx > 0.5 || this.nativeAxes.lx > 0.6;
      edge(hy < -0.5 || this.nativeAxes.ly < -0.6, (this as any)._hu, 'up'); (this as any)._hu = hy < -0.5 || this.nativeAxes.ly < -0.6;
      edge(hy > 0.5 || this.nativeAxes.ly > 0.6, (this as any)._hd, 'down'); (this as any)._hd = hy > 0.5 || this.nativeAxes.ly > 0.6;
      edge(lt > 0.5, (this as any)._lt, 'zoomOut'); (this as any)._lt = lt > 0.5;
      edge(rt > 0.5, (this as any)._rt, 'zoomIn'); (this as any)._rt = rt > 0.5;
      void prev;
    }
  }

  setTouch(a: Action, on: boolean) {
    if (on && !this.touchHeld.has(a)) { this.touchHeld.add(a); this.pressed.add(a); this.lastDevice = 'touch'; }
    if (!on && this.touchHeld.has(a)) { this.touchHeld.delete(a); this.released.add(a); }
  }
  tap(a: Action) { this.pressed.add(a); }

  isDown(a: Action) { return this.held.has(a) || this.touchHeld.has(a); }
  justDown(a: Action) { return this.pressed.has(a); }
  justUp(a: Action) { return this.released.has(a); }
  consume(a: Action) { this.pressed.delete(a); }

  // Call at the end of each frame.
  endFrame() { this.pressed.clear(); this.released.clear(); this.doubleTap = null; }
  clearAll() { this.held.clear(); this.touchHeld.clear(); this.pressed.clear(); this.released.clear(); }
}

export const input = new InputHub();
