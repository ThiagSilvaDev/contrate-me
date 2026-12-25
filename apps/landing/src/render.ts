import { render } from 'svelte/server';
import Page from './Page.svelte';

/** The page as HTML, without the comments Svelte leaves for its own runtime. */
export function renderPage(): string {
  return render(Page).body.replace(/<!--.*?-->/gs, '');
}
