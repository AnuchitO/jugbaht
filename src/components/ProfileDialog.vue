<script setup lang="ts">
import { computed, ref } from 'vue';
import { NAME_LIMITS } from '../domain/ops';
import type { Store } from '../store/trips';
import Modal from './Modal.vue';

const props = defineProps<{ store: Store }>();
const emit = defineEmits<{ close: []; saved: [name: string] }>();

const name = ref(props.store.state.myName);
const error = ref('');
const choices = computed(() => (name.value.trim() ? props.store.renameChoices(name.value) : []));
const kept = computed(() => choices.value.filter((c) => !c.usual && !c.taken));
const clash = computed(() => choices.value.filter((c) => c.taken));

function submit() {
  error.value = props.store.setProfile(name.value, []);
  if (!error.value) emit('saved', name.value.trim());
}
</script>

<template>
  <Modal title="Your username" @close="emit('close')">
    <form @submit.prevent="submit">
      <label>
        <span>Username</span>
        <input v-model="name" class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" autofocus />
      </label>
      <p class="muted">Everyone on your trips sees @{{ name.trim() || 'username' }} next to you. It is also your name on each trip until you set a different display name there, in that trip's people list.</p>
      <p v-if="kept.length" class="muted">Keeps its own name for you: {{ kept.map((c) => `${c.trip} (${c.current})`).join(', ') }}</p>
      <p v-if="clash.length" class="error">Someone is already called {{ name.trim() }} on {{ clash.map((c) => c.trip).join(', ') }}, so you keep your name there.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn--pop">Save</button>
    </form>
  </Modal>
</template>

<style scoped>
form { display: flex; flex-direction: column; gap: 12px; }
label > span, legend { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
fieldset { margin: 0; padding: 0; border: 0; max-height: 40vh; overflow: auto; }
.choice { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
.choice input { width: 18px; height: 18px; accent-color: var(--good); }
.choice span { display: flex; flex-direction: column; margin: 0; }
small { font-size: 11px; font-weight: 400; }
</style>
