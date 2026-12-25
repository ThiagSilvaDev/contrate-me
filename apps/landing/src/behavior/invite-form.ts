const INVALID = 'Digite um e-mail válido, como voce@exemplo.com.';
const FAILED = 'Não foi possível enviar o pedido. Confira a sua conexão e tente de novo.';

/** What the API answers when it refuses a request; anything else gets the general message. */
async function refusalOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : FAILED;
}

interface InviteForm {
  showDone: (address: string, focus: boolean) => void;
}

function setUp(form: HTMLFormElement, onSent: (address: string, sender: InviteForm) => void) {
  const find = <T extends HTMLElement>(selector: string) => form.querySelector<T>(selector)!;
  const email = find<HTMLInputElement>('[name="email"]');
  const website = find<HTMLInputElement>('[name="website"]');
  const button = find<HTMLButtonElement>('[type="submit"]');
  const error = find('[data-invite-error]');
  const done = find('[data-invite-done]');
  const label = button.textContent;

  function showError(message: string) {
    error.textContent = message;
    error.hidden = !message;
  }

  const self: InviteForm = {
    showDone(address, focus) {
      find('[data-invite-address]').textContent = address;
      find('[data-invite-fields]').hidden = true;
      done.hidden = false;
      // The button that had the focus is gone; this also reads the answer aloud.
      if (focus) done.focus();
    }
  };

  // The messages below replace the browser's own.
  form.noValidate = true;
  email.addEventListener('input', () => {
    email.removeAttribute('aria-invalid');
    showError('');
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    showError('');
    const address = email.value.trim();
    if (!address || !email.validity.valid) {
      email.setAttribute('aria-invalid', 'true');
      showError(INVALID);
      email.focus();
      return;
    }
    button.disabled = true;
    button.textContent = 'Enviando…';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, website: website.value })
      });
      if (response.ok) onSent(address, self);
      else showError(await refusalOf(response));
    } catch {
      showError(FAILED);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
  return self;
}

/** Sends the requests of every form of the page. One request answers all of them. */
export function handleInviteForms(forms: Iterable<HTMLFormElement>): void {
  const all: InviteForm[] = [...forms].map((form) =>
    setUp(form, (address, sender) => {
      for (const one of all) one.showDone(address, one === sender);
    })
  );
}
