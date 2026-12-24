import { idleInput, type FlipName, type GrabName, type SkateInput } from './skater';

const flipKeys: Record<string, FlipName> = { KeyJ: 'Kickflip', KeyL: 'Heelflip', KeyK: 'Pop Shove-it' };
const flipButtons: Record<number, FlipName> = { 2: 'Kickflip', 1: 'Heelflip', 3: 'Pop Shove-it' };
const grabKeys: Record<string, GrabName> = { KeyU: 'Indy', KeyO: 'Melon' };

/** Keyboard and gamepad, merged into one SkateInput. */
export class Input {
  onKey: Record<string, () => void> = {};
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
  }

  read(): SkateInput {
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
