<script setup lang="ts">
import { ref } from 'vue';
import { Copy, Send } from '@lucide/vue';
import Modal from './Modal.vue';

/** Shows exactly what will be sent before it goes anywhere. */
const props = defineProps<{ title: string; text: string; note?: string }>();
const emit = defineEmits<{ close: []; done: [message: string] }>();

const canShare = typeof navigator.share === 'function';
const failed = ref('');

async function share() {
  try {
    await navigator.share({ text: props.text });
    emit('close');
  } catch (e) {
    // Closing the share sheet is not a failure.
    if ((e as Error).name !== 'AbortError') failed.value = 'Sharing did not work here. Copy it instead.';
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(props.text);
    emit('done', 'Copied');
  } catch {
    failed.value = 'Copying is blocked. Select the text above and copy it by hand.';
  }
}
</script>

<template>
  <Modal :title="title" @close="emit('close')">
    <p v-if="note" class="muted">{{ note }}</p>
    <textarea class="field" readonly rows="10" :value="text" aria-label="What will be sent" @focus="($event.target as HTMLTextAreaElement).select()" />
    <p v-if="failed" class="error" role="alert">{{ failed }}</p>
    <div class="actions">
      <button type="button" class="btn" :class="{ 'btn--pop': !canShare }" @click="copy"><Copy :size="15" aria-hidden="true" />Copy</button>
      <button v-if="canShare" type="button" class="btn btn--pop" @click="share"><Send :size="15" aria-hidden="true" />Share to app</button>
    </div>
  </Modal>
</template>

<style scoped>
textarea { height: auto; min-height: 120px; padding: 10px; resize: vertical; font: 12px/1.5 var(--font); overflow-wrap: anywhere; }
.actions { display: flex; gap: 8px; }
.actions .btn { flex: 1; }
</style>
