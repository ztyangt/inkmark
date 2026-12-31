import DefaultTheme from 'vitepress/theme';
import Layout from './Layout.vue';
import HeroEditorPreview from './components/HeroEditorPreview.vue';
import VersionBadge from './components/VersionBadge.vue';
import PlaygroundLayout from './layouts/PlaygroundLayout.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }: { app: any }) {
    app.component('HeroEditorPreview', HeroEditorPreview);
    app.component('VersionBadge', VersionBadge);
    // 注册名为 playground 的布局组件，可通过 frontmatter.layout: playground 使用
    app.component('playground', PlaygroundLayout);
  },
};
