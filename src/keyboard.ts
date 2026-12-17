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
