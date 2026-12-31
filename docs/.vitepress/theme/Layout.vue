<script setup lang="ts">
import DefaultTheme from 'vitepress/theme';
import { useData } from 'vitepress';
import HomeLayout from './layouts/HomeLayout.vue';
import PlaygroundLayout from './layouts/PlaygroundLayout.vue';

const { frontmatter } = useData();
</script>

<template>
  <!-- 产品首页：自定义炫酷暗色布局 -->
  <HomeLayout v-if="frontmatter.layout === 'home'" />
  <!-- 在线体验：自定义 playground 布局 -->
  <PlaygroundLayout v-else-if="frontmatter.layout === 'playground'" />
  <!-- 其余页面：VitePress 默认文档布局 -->
  <component :is="DefaultTheme.Layout" v-else />
</template>
