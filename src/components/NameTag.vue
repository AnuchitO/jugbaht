<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue';

/** A person's name that turns into a text field when tapped. */
const props = defineProps<{ name: string; editing: boolean }>();
const emit = defineEmits<{ edit: []; save: [name: string, viaEnter: boolean]; cancel: [] }>();

const draft = ref('');
const input = useTemplateRef<HTMLInputElement>('input');
// Removing a focused field also fires blur, so only the first outcome counts.
let open = false;

watch(() => props.editing, async (editing) => {
  open = editing;
  if (!editing) return;
  draft.value = props.name;
  await nextTick();
  input.value?.select();
}, { immediate: true });

function save(viaEnter: boolean) {
  if (!open) return;
  open = false;
  emit('save', draft.value, viaEnter);
}
function cancel() {
  open = false;
  emit('cancel');
}
</script>

<template>
  <input
    v-if="editing" ref="input" v-model="draft" class="field" maxlength="24" :aria-label="`New name for ${name}`"
    enterkeyhint="next" @blur="save(false)"
    @keydown.enter.prevent="!$event.isComposing && save(true)" @keydown.esc.stop="cancel"
  />
  <button v-else type="button" :title="`Rename ${name}`" :aria-label="`Rename ${name}`" @click="emit('edit')">{{ name }}</button>
</template>

<style scoped>
button { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 0; background: none; padding: 0; font: inherit; text-align: left; cursor: text; }
button:hover { text-decoration: underline dashed; text-underline-offset: 3px; }
.field { height: 28px; padding: 0 7px; font-weight: 500; }
</style>
