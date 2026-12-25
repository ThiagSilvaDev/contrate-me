// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleInviteForms } from '../behavior/invite-form.js';
import { renderPage } from '../render.js';

describe('the invite forms', () => {
  const send = vi.fn<typeof fetch>();
  let forms: HTMLFormElement[];

  beforeEach(() => {
    vi.stubGlobal('fetch', send);
    document.body.innerHTML = renderPage();
    forms = [...document.querySelectorAll<HTMLFormElement>('[data-invite-form]')];
    handleInviteForms(forms);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    send.mockReset();
  });

  const part = (form: HTMLFormElement, selector: string) =>
    form.querySelector<HTMLElement>(selector)!;
  const email = (form: HTMLFormElement) => part(form, '[name="email"]') as HTMLInputElement;
  const button = (form: HTMLFormElement) => part(form, '[type="submit"]') as HTMLButtonElement;
  const error = (form: HTMLFormElement) => part(form, '[data-invite-error]');

  function submit(form: HTMLFormElement, address: string) {
    email(form).value = address;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('asks for a valid email without sending anything', () => {
    const [form] = forms;
    for (const address of ['', '  ', 'ana', 'ana@']) {
      submit(form!, address);
      expect(error(form!).textContent).toBe('Digite um e-mail válido, como voce@exemplo.com.');
    }
    expect(send).not.toHaveBeenCalled();
    expect(error(form!).hidden).toBe(false);
    expect(document.activeElement).toBe(email(form!));
    expect(email(form!).getAttribute('aria-invalid')).toBe('true');

    email(form!).dispatchEvent(new Event('input'));
    expect(error(form!).hidden).toBe(true);
    expect(email(form!).hasAttribute('aria-invalid')).toBe(false);
  });

  it('sends the request once and answers in every form', async () => {
    send.mockResolvedValue(new Response(null, { status: 204 }));
    const [first, last] = forms;
    submit(last!, ' ana@exemplo.com ');
    expect([button(last!).disabled, button(last!).textContent]).toEqual([true, 'Enviando…']);
    submit(last!, 'ana@exemplo.com');

    await vi.waitFor(() => expect(part(last!, '[data-invite-done]').hidden).toBe(false));
    expect(send).toHaveBeenCalledOnce();
    const [url, options] = send.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe('/api/invite-requests');
    expect(JSON.parse(String(options!.body))).toEqual({ email: 'ana@exemplo.com', website: '' });

    for (const form of forms) {
      expect(part(form, '[data-invite-address]').textContent).toBe('ana@exemplo.com');
      expect(part(form, '[data-invite-fields]').hidden).toBe(true);
    }
    expect(document.activeElement).toBe(part(last!, '[data-invite-done]'));
    expect(first).not.toBe(last);
  });

  it('shows why a request was refused, and lets the person try again', async () => {
    const [form] = forms;
    const refusal = { error: 'Muitos pedidos agora. Tente de novo mais tarde.' };
    send.mockResolvedValueOnce(Response.json(refusal, { status: 429 }));
    submit(form!, 'ana@exemplo.com');
    await vi.waitFor(() => expect(error(form!).textContent).toBe(refusal.error));
    expect([button(form!).disabled, email(form!).value]).toEqual([false, 'ana@exemplo.com']);
    expect(button(form!).textContent?.trim()).toBe('Pedir convite');

    // Without a connection, or with an answer that does not come from the API.
    send.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    send.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    for (let i = 0; i < 2; i += 1) {
      submit(form!, 'ana@exemplo.com');
      await vi.waitFor(() =>
        expect(error(form!).textContent).toMatch(/^Não foi possível enviar o pedido/)
      );
    }
    expect(send).toHaveBeenCalledTimes(3);
  });
});
