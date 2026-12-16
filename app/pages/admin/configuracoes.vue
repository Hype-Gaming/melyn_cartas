<template>
  <AdminSettingsEditor />
</template>

<script setup lang="ts">
import AdminSettingsEditor from './visual.vue'

definePageMeta({ middleware: 'admin', layout: 'admin' })
</script>
