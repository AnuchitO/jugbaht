<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { X } from '@lucide/vue';

defineProps<{ title: string }>();
const emit = defineEmits<{ close: [] }>();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
let from: HTMLElement | null = null;
onMounted(() => {
  from = document.activeElement as HTMLElement | null;
  dialog.value!.showModal();
  dialog.value!.querySelector<HTMLElement>('[data-first]')?.focus();
});
/** A tap on the dimmed page behind the dialog closes it, like the close button. */
function outside(event: MouseEvent) {
  // Only a tap on the dialog itself can be on the backdrop. Pressing Enter in a form "clicks" its
  // submit button at 0,0, which would otherwise read as a tap outside and close the dialog.
  if (event.target !== dialog.value) return;
  const box = dialog.value?.getBoundingClientRect();
  if (!box) return;
  const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  if (!inside) emit('close');
}
onBeforeUnmount(() => {
  dialog.value?.close();
  if (from?.isConnected) from.focus();
});
</script>

<template>
  <dialog ref="dialog" class="card" aria-labelledby="modal-title" @cancel.prevent="emit('close')" @click="outside">
    <header>
      <h2 id="modal-title">{{ title }}</h2>
      <button type="button" class="icon-btn" aria-label="Close" @click="emit('close')"><X :size="16" /></button>
    </header>
    <slot />
  </dialog>
</template>

<style scoped>
/* While the keyboard is up the dialog sits inside what is still visible, and scrolls if it must. */
dialog { width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 40px); overflow-y: auto; overscroll-behavior: contain; padding: 16px; border: 1.5px solid var(--edge); color: var(--ink); background: var(--sheet); box-shadow: var(--pop-shadow); }
dialog[open] { display: flex; flex-direction: column; gap: 12px; }
/* The whole selector goes inside :global(): with only the first part inside, Vue drops the `dialog`. */
:global([data-keyboard] dialog) { position: fixed; inset: var(--vv-top) 0 auto; margin: 8px auto; max-height: calc(var(--vv-height) - 16px); }
dialog::backdrop { background: color-mix(in srgb, var(--paper) 82%, transparent); backdrop-filter: blur(3px); }
header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
h2 { font-size: 17px; font-weight: 800; overflow-wrap: break-word; }
</style>
