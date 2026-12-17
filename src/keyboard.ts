/**
 * Where the keyboard is. Chrome on Android can shrink the page itself (see the viewport tag in
 * index.html); Safari on iPhone cannot, so the visible area is measured and published as
 * `--kb` (the height the keyboard covers) and `--vv-top` / `--vv-height` (the area still visible).
 * Dialogs and full-screen sheets use them to stay inside that area.
 */
export function watchKeyboard(root = document.documentElement) {
  const v = window.visualViewport;
  if (!v) return;
  const update = () => {
    const covered = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop));
    // A few pixels is a browser bar moving, not a keyboard.
    const open = covered > 80;
    root.style.setProperty('--kb', open ? `${covered}px` : '0px');
    root.style.setProperty('--vv-top', open ? `${Math.round(v.offsetTop)}px` : '0px');
    root.style.setProperty('--vv-height', open ? `${Math.round(v.height)}px` : '100dvh');
    root.toggleAttribute('data-keyboard', open);
  };
  v.addEventListener('resize', update);
  v.addEventListener('scroll', update);
  update();
}

/**
 * What to bring into view when a field is focused: the whole form it belongs to if that fits
 * above the keyboard (so its Save and Cancel are never hidden), otherwise just the field.
 */
export function revealTarget(formHeight: number | undefined, visibleHeight: number): 'form' | 'field' {
  return formHeight !== undefined && formHeight <= visibleHeight - 24 ? 'form' : 'field';
}

const isField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

/**
 * Every field, everywhere: when one gets the keyboard, keep it (and its form's buttons) on screen.
 * The keyboard arrives a moment after focus and resizes the page, so look again as it settles.
 * One rule for the whole app, so a new form cannot forget it.
 */
export function keepFocusVisible() {
  const v = window.visualViewport;
  document.addEventListener('focusin', (event) => {
    const field = event.target;
    if (!isField(field) || field.closest('[data-no-reveal]')) return;
    const reveal = () => {
      if (!field.isConnected || document.activeElement !== field) return;
      const form = field.closest('form');
      const visible = Math.min(window.innerHeight, v?.height ?? window.innerHeight);
      const target = revealTarget(form?.getBoundingClientRect().height, visible) === 'form' ? form! : field;
      target.scrollIntoView({ block: target === field ? 'center' : 'nearest' });
    };
    const again = () => requestAnimationFrame(reveal);
    v?.addEventListener('resize', again);
    window.addEventListener('resize', again);
    for (const ms of [0, 150, 350, 700]) setTimeout(reveal, ms);
    setTimeout(() => { v?.removeEventListener('resize', again); window.removeEventListener('resize', again); }, 1200);
  });
}
