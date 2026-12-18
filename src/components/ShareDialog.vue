<script setup lang="ts">
import { computed, ref } from 'vue';
import { Copy, Send } from '@lucide/vue';
import Modal from './Modal.vue';

/** Shows exactly what will be sent before it goes anywhere. */
const props = defineProps<{ title: string; text: string; detail?: string; note?: string; revokable?: boolean }>();
const emit = defineEmits<{ close: []; done: [message: string]; sent: []; revoke: [] }>();
const full = ref(false);
const body = computed(() => (full.value && props.detail ? props.detail : props.text));

const canShare = typeof navigator.share === 'function';
const failed = ref('');

async function share() {
  try {
    await navigator.share({ text: body.value });
    emit('sent');
    emit('close');
  } catch (e) {
    // Closing the share sheet is not a failure.
    if ((e as Error).name !== 'AbortError') failed.value = 'Sharing did not work here. Copy it instead.';
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(body.value);
    emit('sent');
    emit('done', 'Copied');
  } catch {
    failed.value = 'Copying is blocked. Select the text above and copy it by hand.';
  }
}
</script>

<template>
  <Modal :title="title" @close="emit('close')">
    <p v-if="note" class="muted">{{ note }}</p>
    <label v-if="detail" class="detail"><input v-model="full" type="checkbox" />Include how each number adds up</label>
    <textarea class="field" readonly rows="10" :value="body" aria-label="What will be sent" @focus="($event.target as HTMLTextAreaElement).select()" />
    <p v-if="failed" class="error" role="alert">{{ failed }}</p>
    <div class="actions">
      <button type="button" class="btn" :class="{ 'btn--pop': !canShare }" @click="copy"><Copy :size="15" aria-hidden="true" />Copy</button>
      <button v-if="canShare" type="button" class="btn btn--pop" @click="share"><Send :size="15" aria-hidden="true" />Share to app</button>
    </div>
    <button v-if="revokable" type="button" class="off" @click="emit('revoke')">Turn this link off</button>
  </Modal>
</template>

<style scoped>
textarea { height: auto; min-height: 120px; padding: 10px; resize: vertical; font: 12px/1.5 var(--font); overflow-wrap: anywhere; }
.detail { display: flex; align-items: center; gap: 8px; min-height: 32px; cursor: pointer; }
.off { align-self: flex-start; padding: 6px 0; border: 0; background: none; color: var(--bad); font: inherit; font-size: 13px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.actions { display: flex; gap: 8px; }
.actions .btn { flex: 1; }
</style>
