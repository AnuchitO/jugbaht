<script setup lang="ts">
defineProps<{ color: string; variant: number }>();
const hair = ['#3b2a20', '#1d1b18', '#6b4126', '#2c2a35'];
</script>

<template>
  <svg class="figure" viewBox="0 0 60 86" aria-hidden="true">
    <g stroke="var(--figure-line, #1d1b18)" stroke-width="1.8" stroke-linejoin="round">
      <!-- pedestal -->
      <path d="M6 68v6c0 6 11 10 24 10s24-4 24-10v-6" :fill="color" />
      <ellipse cx="30" cy="68" rx="24" ry="10" :fill="color" />
      <ellipse cx="30" cy="68" rx="15" ry="6" fill="#ffffff55" stroke="none" />
      <!-- body -->
      <path d="M16 66V48c0-9 6-14 14-14s14 5 14 14v18c-4 4-24 4-28 0z" :fill="color" />
      <path d="M22 50v13M38 50v13" fill="none" />
      <!-- head -->
      <circle cx="30" cy="22" r="14" fill="#f2c9a0" />
      <path v-if="variant % 3 === 0" d="M16 22c-1-12 7-17 15-16 9 1 14 7 13 17-6-1-11-4-13-8-3 5-9 7-15 7z" :fill="hair[variant % 4]" />
      <path v-else-if="variant % 3 === 1" d="M15 36c-3-18 3-30 15-30s18 12 15 30c-4-2-5-8-4-16-8 0-15-2-18-6-2 4-5 6-6 7 0 6 0 13-2 15z" :fill="hair[variant % 4]" />
      <path v-else d="M16 20c0-9 6-13 14-13s14 4 14 13c-4 1-7-2-9-4-5 3-13 4-19 4z M26 7a5 4 0 1 1 8 0" :fill="hair[variant % 4]" />
    </g>
    <circle cx="25" cy="25" r="1.9" fill="#1d1b18" />
    <circle cx="35" cy="25" r="1.9" fill="#1d1b18" />
    <path d="M27 30q3 2.500 6 0" fill="none" stroke="#1d1b18" stroke-width="1.6" stroke-linecap="round" />
  </svg>
</template>
