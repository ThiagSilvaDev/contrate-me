function computeTargetHeight(node: HTMLTextAreaElement): number | null {
  if (node.clientWidth === 0) return null;

  node.style.height = 'auto';
  const scrollHeight = node.scrollHeight;
  if (scrollHeight === 0) return null;

  if (typeof getComputedStyle === 'undefined') {
    return Math.ceil(scrollHeight);
  }

  const style = getComputedStyle(node);
  if (style.boxSizing === 'border-box') {
    const borderTop = parseFloat(style.borderTopWidth) || 0;
    const borderBottom = parseFloat(style.borderBottomWidth) || 0;
    return Math.ceil(scrollHeight + borderTop + borderBottom);
  }

  const paddingTop = parseFloat(style.paddingTop) || 0;
  const paddingBottom = parseFloat(style.paddingBottom) || 0;
  return Math.ceil(Math.max(0, scrollHeight - paddingTop - paddingBottom));
}

export function autosize(node: HTMLTextAreaElement, _value?: string) {
  let destroyed = false;
  let frame = 0;
  let lastWidth = node.clientWidth;

  const resize = () => {
    if (destroyed) return;
    const targetHeight = computeTargetHeight(node);
    if (targetHeight === null) {
      node.style.height = '';
      return;
    }
    node.style.height = `${targetHeight}px`;
  };

  const scheduleResize = () => {
    if (typeof requestAnimationFrame === 'undefined') {
      resize();
      return;
    }
    if (frame) {
      cancelAnimationFrame(frame);
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      resize();
    });
  };

  resize();
  scheduleResize();
  node.addEventListener('input', resize);

  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const nextWidth = node.clientWidth;
          if (nextWidth > 0 && nextWidth !== lastWidth) {
            lastWidth = nextWidth;
            resize();
          } else if (nextWidth === 0) {
            lastWidth = 0;
          }
        })
      : null;
  resizeObserver?.observe(node);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (!destroyed) resize();
    });
  }

  return {
    update(_nextValue?: string) {
      // Svelte can run this before `bind:value` writes the new text to the node, so measure on the
      // next frame, when the DOM is up to date.
      scheduleResize();
    },
    destroy() {
      destroyed = true;
      if (frame && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(frame);
      }
      node.removeEventListener('input', resize);
      resizeObserver?.disconnect();
    }
  };
}
