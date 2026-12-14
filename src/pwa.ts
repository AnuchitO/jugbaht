import { ref, shallowRef } from 'vue';

interface InstallEvent extends Event { prompt(): Promise<void> }

/** Set when the browser says the app can be installed. */
export const installPrompt = shallowRef<InstallEvent | null>(null);
export const online = ref(navigator.onLine);

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt.value = event as InstallEvent;
});
window.addEventListener('appinstalled', () => { installPrompt.value = null; });
window.addEventListener('online', () => { online.value = true; });
window.addEventListener('offline', () => { online.value = false; });

export async function install() {
  const event = installPrompt.value;
  installPrompt.value = null;
  await event?.prompt();
}
