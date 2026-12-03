<script setup lang="ts">
import { computed } from 'vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { dayKey, dayLabel } from '@/lib/day'

// Choix du jour d'une saisie : deux gros boutons pour aujourd'hui et hier (oubli de la veille), et le calendrier pour un autre jour.
const props = defineProps<{ modelValue: string; label: string; accent: 'red' | 'slate' }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const today = computed(() => dayKey(0))
const yesterday = computed(() => dayKey(-1))
const choices = computed(() => [
  { key: today.value, title: "Aujourd'hui" },
  { key: yesterday.value, title: 'Hier' },
])
const on = computed(() => (props.accent === 'red' ? 'bg-red-600 border-red-600 text-white shadow-md' : 'bg-slate-900 border-slate-900 text-white shadow-md'))
const future = computed(() => props.modelValue > today.value)
</script>

<template>
  <div class="space-y-2.5">
    <Label for="date" class="text-slate-600">{{ label }}</Label>
    <div class="grid grid-cols-2 gap-2">
      <button
        v-for="choice in choices"
        :key="choice.key"
        type="button"
        :data-jour="choice.title"
        :aria-pressed="modelValue === choice.key"
        class="h-14 rounded-lg border text-left px-3 transition-all"
        :class="modelValue === choice.key ? on : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'"
        @click="emit('update:modelValue', choice.key)"
      >
        <div class="text-sm font-semibold leading-tight">{{ choice.title }}</div>
        <div class="text-[11px] leading-tight opacity-80 capitalize truncate">{{ dayLabel(choice.key) }}</div>
      </button>
    </div>
    <div class="flex items-center gap-2">
      <span class="text-xs text-slate-500 shrink-0">Autre jour :</span>
      <Input
        id="date"
        type="date"
        :model-value="modelValue"
        :max="today"
        class="h-11 shadow-sm transition-all"
        required
        @update:model-value="(value) => emit('update:modelValue', String(value ?? ''))"
      />
    </div>
    <p v-if="future" class="text-xs font-medium text-red-600">Cette date est dans le futur : choisissez aujourd'hui ou un jour passé.</p>
    <p v-else-if="modelValue && modelValue !== today" class="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
      Cette saisie sera comptée <span class="font-bold">{{ modelValue === yesterday ? 'hier' : 'le' }} {{ modelValue === yesterday ? `(${dayLabel(modelValue)})` : dayLabel(modelValue) }}</span>, pas aujourd'hui.
    </p>
  </div>
</template>
