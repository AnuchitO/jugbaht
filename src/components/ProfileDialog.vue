<script setup lang="ts">
import { computed, ref } from 'vue';
import { NAME_LIMITS } from '../domain/ops';
import { normalizePhone } from '../domain/promptpay';
import type { Store } from '../store/trips';
import Modal from './Modal.vue';

const props = defineProps<{ store: Store }>();
const emit = defineEmits<{ close: []; saved: [name: string] }>();

const name = ref(props.store.state.myName);
const error = ref('');
const choices = computed(() => (name.value.trim() ? props.store.renameChoices(name.value) : []));
const kept = computed(() => choices.value.filter((c) => !c.usual && !c.taken));
const clash = computed(() => choices.value.filter((c) => c.taken));

/** The PromptPay number people pay you on. Editing it here is the same as in the payment dialog. */
const phone = ref(props.store.state.pay.phone);
const payError = ref('');
const shownPhone = computed(() => {
  const n = normalizePhone(phone.value);
  return n ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : '';
});

function submit() {
  payError.value = '';
  const typed = phone.value.trim();
  const number = typed ? normalizePhone(typed) : '';
  const image = props.store.state.pay.image;
  // Checked first, so a bad number never leaves the name half saved.
  if (number === null) { payError.value = 'Type a Thai phone number, like 081 234 5678.'; return; }
  const changed = number !== props.store.state.pay.phone;
  if (changed && !number && !image) { payError.value = 'Add a phone number or a QR picture.'; return; }

  error.value = props.store.setProfile(name.value, []);
  if (error.value) return;
  if (changed) {
    payError.value = props.store.setPay(number, image);
    if (payError.value) return;
  }
  emit('saved', name.value.trim());
}
</script>

<template>
  <Modal title="Your profile" @close="emit('close')">
    <form @submit.prevent="submit">
      <label>
        <span>Username</span>
        <input v-model="name" class="field" :maxlength="NAME_LIMITS.member" autocomplete="off" data-1p-ignore data-lpignore="true" autofocus />
      </label>
      <p class="muted">Everyone on your trips sees @{{ name.trim() || 'username' }} next to you. It is also your name on each trip until you set a different display name there, in that trip's people list.</p>
      <p v-if="kept.length" class="muted">Keeps its own name for you: {{ kept.map((c) => `${c.trip} (${c.current})`).join(', ') }}</p>
      <p v-if="clash.length" class="error">Someone is already called {{ name.trim() }} on {{ clash.map((c) => c.trip).join(', ') }}, so you keep your name there.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <label class="pay-phone">
        <span>PromptPay phone number</span>
        <input v-model="phone" class="field" inputmode="tel" autocomplete="off" placeholder="081 234 5678" />
        <small v-if="shownPhone" class="ok">{{ shownPhone }}</small>
        <small v-else class="muted">People pay you on this number. Leave it as it is if you do not use PromptPay.</small>
      </label>
      <p v-if="payError" class="error" role="alert">{{ payError }}</p>
      <button type="submit" class="btn btn--pop">Save</button>
    </form>
  </Modal>
</template>

<style scoped>
form { display: flex; flex-direction: column; gap: 12px; }
label > span, legend { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 700; }
.pay-phone { display: flex; flex-direction: column; gap: 4px; }
.pay-phone .field { min-height: 48px; font-size: 18px; font-weight: 700; letter-spacing: .02em; }
.ok { font-size: 12.5px; font-weight: 700; color: var(--good); }
fieldset { margin: 0; padding: 0; border: 0; max-height: 40vh; overflow: auto; }
.choice { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
.choice input { width: 18px; height: 18px; accent-color: var(--good); }
.choice span { display: flex; flex-direction: column; margin: 0; }
small { font-size: 11px; font-weight: 400; }
</style>
