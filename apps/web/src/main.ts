import { mount } from 'svelte';
import '@fontsource-variable/inter';
import './app.css';
import Root from './Root.svelte';
import { startErrorReporting } from './lib/error-reporting/index.js';

void startErrorReporting();

mount(Root, {
  target: document.getElementById('app')!
});
