/**
 * Small vibrations for swipes and XP gains.
 *
 * Android browsers have the Vibration API. iPhone Safari doesn't, but on
 * iOS 18+ toggling a native switch control (<input type="checkbox" switch>)
 * plays the system haptic, so we keep a hidden one and click its label.
 * Browsers may ignore either one outside a tap, and desktops ignore both.
 */
export type Haptic = 'tick' | 'swipe' | 'success' | 'levelUp';

const PATTERN: Record<Haptic, number | number[]> = {
  tick: 8,
  swipe: 18,
  success: [12, 60, 18],
  levelUp: [15, 50, 15, 50, 40],
};
const IOS_TAPS: Record<Haptic, number> = { tick: 1, swipe: 1, success: 2, levelUp: 3 };

let iosSwitch: HTMLLabelElement | undefined;
let lastAt = 0;

function tapIosSwitch() {
  if (!iosSwitch) {
    iosSwitch = document.createElement('label');
    iosSwitch.setAttribute('aria-hidden', 'true');
    iosSwitch.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    iosSwitch.appendChild(input);
    document.body.appendChild(iosSwitch);
  }
  iosSwitch.click();
}

/** `skipIfWithinMs`: stay quiet if another haptic just played (e.g. the check-in tap before its XP popup). */
export function haptic(kind: Haptic, { skipIfWithinMs = 0 } = {}) {
  const now = Date.now();
  if (skipIfWithinMs && now - lastAt < skipIfWithinMs) return;
  lastAt = now;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERN[kind]);
      return;
    }
    for (let i = 0; i < IOS_TAPS[kind]; i++) setTimeout(tapIosSwitch, i * 90);
  } catch {
    /* haptics are a nice-to-have */
  }
}
