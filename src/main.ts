import { createApp } from 'vue';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/ibm-plex-sans-thai-looped/400.css';
import '@fontsource/ibm-plex-sans-thai-looped/700.css';
import './styles/theme.css';
import App from './App.vue';
import { boot } from './store/boot';
import { watchKeyboard } from './keyboard';

watchKeyboard();

boot().then((app) => createApp(App, { app }).mount('#app'));
