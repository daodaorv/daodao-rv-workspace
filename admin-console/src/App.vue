<template>
  <RouterView />
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<style>
:root {
  color-scheme: light;
  --dd-bg: #f7f4ea;
  --dd-card: rgba(255, 255, 255, 0.88);
  --dd-ink: #16212f;
  --dd-accent: #d96f32;
  --dd-accent-soft: #f4d4bf;
  --dd-line: rgba(22, 33, 47, 0.12);
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-width: 320px;
  color: var(--dd-ink);
  background:
    radial-gradient(circle at top left, rgba(217, 111, 50, 0.18), transparent 32%),
    linear-gradient(180deg, #fbf8f0 0%, var(--dd-bg) 100%);
  font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}

#app {
  min-height: 100vh;
}
</style>
