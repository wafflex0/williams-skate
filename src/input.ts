import { idleInput, type FlipName, type GrabName, type SkateInput } from './skater';

const flipKeys: Record<string, FlipName> = { KeyJ: 'Kickflip', KeyL: 'Heelflip', KeyK: 'Pop Shove-it' };
const flipButtons: Record<number, FlipName> = { 2: 'Kickflip', 1: 'Heelflip', 3: 'Pop Shove-it' };
const grabKeys: Record<string, GrabName> = { KeyU: 'Indy', KeyO: 'Melon' };

type Wheel = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'timeStamp'> & { wheelDeltaY?: number };

/**
 * Two fingers on a trackpad arrive as wheel events, a pinch as wheel events with ctrlKey. The view follows the fingers one
 * to one; the glide after letting go comes from the system, so nothing is added to it here.
 */
export class LookPad {
  private left = 0; private higher = 0; private zoom = 1;
  private last = -1e9;
  private far = 0;       // how far this swipe has gone
  private ignored = false; // it began in a menu

  /** `ours` is false while a menu, the map or a panel should get the event. True if the browser must not act on it. */
  wheel(e: Wheel, ours: boolean): boolean {
    const fresh = e.timeStamp - this.last > 160;
    this.last = e.timeStamp;
    if (fresh) { this.far = 0; this.ignored = !ours; }
    if (!ours) { this.ignored = true; return false; }
    if (this.ignored) return true; // still gliding on from the menu
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    let x = e.deltaX * px, y = e.deltaY * px;
    // A mouse wheel turns in notches. A trackpad reports exactly three times its movement as wheelDelta.
    const notch = e.deltaMode !== 0 || (!!e.wheelDeltaY && e.wheelDeltaY % 120 === 0 && Math.abs(e.wheelDeltaY + 3 * e.deltaY) > 1);
    if (notch) { this.zoom *= Math.exp(clamp(y || x, -100, 100) * 0.0009); return true; }
    if (e.ctrlKey) { this.zoom *= Math.exp(clamp(y, -40, 40) * 0.01); return true; }
    this.far += Math.hypot(x, y);
    if (this.far < 5) return true; // a resting finger
    // Fingers never move quite straight: a small part across the main direction does not count.
    if (Math.abs(y) < 0.3 * Math.abs(x)) y = 0; else if (Math.abs(x) < 0.3 * Math.abs(y)) x = 0;
    this.left -= x * 0.0045;
    this.higher += y * 0.0032;
    return true;
  }
  /** Safari reports a pinch as a growing scale instead. */
  pinch(factor: number) { if (factor > 0) this.zoom /= clamp(factor, 0.5, 2); }

  take() {
    const t = { left: this.left, higher: this.higher, zoom: this.zoom };
    this.left = this.higher = 0; this.zoom = 1;
    return t;
  }
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Keyboard and gamepad, merged into one SkateInput. */
export class Input {
  onKey: Record<string, () => void> = {};
  /** False while a menu is open: scrolling is then left alone. */
  playing: () => boolean = () => true;
  private readonly fingers = new LookPad();
  private stick = 0;
  private down = new Set<string>();
  private flip: FlipName | null = null;
  private padWas: boolean[] = [];

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !(e.target instanceof HTMLButtonElement && e.code !== 'Tab')) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      if (flipKeys[e.code]) this.flip = flipKeys[e.code];
      this.onKey[e.code]?.();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    const ours = (e: Event) => this.playing() && !(e.target as Element | null)?.closest?.('.lil-gui, #help');
    // Not passive: a sideways swipe would otherwise take the browser back a page.
    addEventListener('wheel', (e) => { if (this.fingers.wheel(e, ours(e))) e.preventDefault(); }, { passive: false });
    let scale = 1;
    for (const type of ['gesturestart', 'gesturechange'] as const) addEventListener(type, (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      const now = (e as Event & { scale: number }).scale || 1;
      if (type === 'gesturechange') this.fingers.pinch(now / scale);
      scale = now;
    }, { passive: false });
  }

  /** How far the player has turned the view since the last picture: radians left and up, factor for the distance. */
  look(dt: number) {
    const t = this.fingers.take();
    t.left -= this.stick * 2.6 * dt;
    return t;
  }

  read(): SkateInput {
    this.stick = 0;
    const k = (...c: string[]) => c.some((x) => this.down.has(x));
    const i = idleInput();
    i.push = k('KeyW', 'ArrowUp');
    i.brake = k('KeyS', 'ArrowDown');
    i.steer = (k('KeyA', 'ArrowLeft') ? 1 : 0) - (k('KeyD', 'ArrowRight') ? 1 : 0);
    i.lean = (i.push ? 1 : 0) - (i.brake ? 1 : 0);
    i.pop = k('Space');
    i.grind = k('ShiftLeft', 'ShiftRight');
    i.manual = k('KeyQ');
    for (const c in grabKeys) if (k(c)) i.grab = grabKeys[c];

    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const on = pad.buttons.map((b) => b.pressed);
      const axis = (n: number) => (Math.abs(pad.axes[n]) > 0.18 ? pad.axes[n] : 0);
      if (axis(0)) i.steer = -axis(0);
      if (axis(1)) i.lean = -axis(1);
      i.push ||= pad.buttons[7].value > 0.3;
      i.brake ||= pad.buttons[6].value > 0.3;
      i.pop ||= on[0];
      i.grind ||= on[5];
      i.manual ||= axis(3) > 0.5;
      if (axis(3) <= 0.5 && axis(2)) this.stick = (axis(2) - Math.sign(axis(2)) * 0.18) / 0.82;
      if (on[4]) i.grab = 'Indy';
      for (const b in flipButtons) if (on[b] && !this.padWas[b]) this.flip = flipButtons[b];
      if (on[8] && !this.padWas[8]) this.onKey.KeyR?.();
      if (on[9] && !this.padWas[9]) this.onKey.KeyH?.();
      this.padWas = on;
    }
    i.boost = i.grind; // one button: boost on the ground, grind in the air
    i.flip = this.flip;
    return i;
  }

  /** Called once a physics step has seen the button press. */
  consumeFlip() { this.flip = null; }
}
