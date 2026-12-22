import { mount } from 'svelte';
import '@fontsource-variable/inter';
import './app.css';
import Root from './Root.svelte';

mount(Root, {
  target: document.getElementById('app')!
});
