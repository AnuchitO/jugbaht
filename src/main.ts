import { createApp } from 'vue';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/ibm-plex-sans-thai-looped/400.css';
import '@fontsource/ibm-plex-sans-thai-looped/700.css';
import './styles/theme.css';
import App from './App.vue';
import { boot } from './store/boot';
import { keepFocusVisible, watchKeyboard } from './keyboard';

watchKeyboard();
keepFocusVisible();

boot().then((app) => createApp(App, { app }).mount('#app'));
