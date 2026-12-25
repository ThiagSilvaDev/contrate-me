const MOVE: KeyframeAnimationOptions = {
  duration: 480,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
};
const HIGHLIGHT: KeyframeAnimationOptions = {
  duration: 420,
  delay: 240,
  easing: 'ease-out',
  fill: 'backwards'
};

const linesOf = (sheet: HTMLElement) =>
  new Map(
    [...sheet.querySelectorAll<HTMLElement>('[data-line]')].map((line) => [
      line.dataset.line!,
      line
    ])
  );

/**
 * Shows what changes from one job to the other: each line leaves from where it was, new text
 * fades in, and the marker goes over the words the job asks for. The choice itself needs no
 * script (see `.sheets` in page.css), and all résumés are laid out, so they can be measured.
 */
export function animateResumeSwitch(demo: HTMLElement): void {
  const sheetOf = (job: string) => demo.querySelector<HTMLElement>(`[data-job="${job}"]`);
  let shown = demo.querySelector<HTMLInputElement>('input:checked')?.value ?? '';

  demo.addEventListener('change', (event) => {
    const chosen = (event.target as HTMLInputElement).value;
    const from = sheetOf(shown);
    const to = sheetOf(chosen);
    shown = chosen;
    if (!from || !to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const before = linesOf(from);
    for (const [id, line] of linesOf(to)) {
      const old = before.get(id);
      if (!old) {
        line.animate({ opacity: [0, 1] }, MOVE);
        continue;
      }
      const distance = old.getBoundingClientRect().top - line.getBoundingClientRect().top;
      line.animate(
        {
          transform: [`translateY(${distance}px)`, 'none'],
          ...(old.textContent === line.textContent ? {} : { opacity: [0, 1] })
        },
        MOVE
      );
    }
    for (const mark of to.querySelectorAll('mark')) {
      mark.animate({ backgroundSize: ['0% 100%', '100% 100%'] }, HIGHLIGHT);
    }
  });
}
