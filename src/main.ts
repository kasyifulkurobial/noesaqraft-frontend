import { createApp } from 'vue';
import App from './App.vue';
import vuetify from './plugins/vuetify';
import pinia from './plugins/pinia';
import router from './router';
import './styles/tokens.css';
import './styles/workspace-pages.css';
import { installDraggableDialogs } from './utils/draggableDialogs';

const app = createApp(App);

app.use(pinia);
app.use(vuetify);
app.use(router);

installDraggableDialogs();

app.mount('#app');
