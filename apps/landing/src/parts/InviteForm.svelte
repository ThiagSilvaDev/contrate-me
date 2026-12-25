<script lang="ts">
  import CircleCheck from '@lucide/svelte/icons/circle-check';

  interface Props {
    /** Tells the two forms of the page apart. */
    id: string;
  }

  let { id }: Props = $props();
</script>

<!-- `src/behavior/invite-form.ts` sends it and shows the answer. -->
<form method="post" action="/api/invite-requests" data-invite-form>
  <div data-invite-fields>
    <label for={`${id}-email`} class="text-[0.9375rem] font-semibold text-white">Seu e-mail</label>
    <div
      class="sm:focus-within:ring-bright sm:has-aria-invalid:ring-refused-soft mt-2 flex flex-col gap-2 sm:flex-row sm:gap-1.5 sm:rounded-2xl sm:bg-white sm:p-1.5 sm:focus-within:ring-4 sm:has-aria-invalid:ring-4"
    >
      <input
        id={`${id}-email`}
        name="email"
        type="email"
        required
        maxlength="254"
        autocomplete="email"
        placeholder="voce@exemplo.com"
        aria-describedby={`${id}-error ${id}-note`}
        class="placeholder:text-soft text-ink max-sm:focus-visible:ring-bright max-sm:aria-invalid:ring-refused-soft h-13 min-w-0 rounded-xl bg-white px-4 text-base outline-none max-sm:focus-visible:ring-4 max-sm:aria-invalid:ring-4 sm:h-12 sm:flex-1"
      />
      <button
        type="submit"
        class="bg-bright text-deep hover:bg-deep sm:focus-visible:outline-ink h-13 shrink-0 cursor-pointer rounded-xl px-6 text-base font-semibold transition-colors hover:text-white focus-visible:outline-white disabled:cursor-default sm:h-12"
      >
        Pedir convite
      </button>
    </div>
    <p
      id={`${id}-error`}
      data-invite-error
      role="alert"
      hidden
      class="text-refused-soft mt-3 text-[0.9375rem] leading-snug font-medium"
    ></p>
    <!-- Only bots fill it, and the API ignores what comes with it filled. -->
    <div class="trap" aria-hidden="true">
      <label for={`${id}-website`}>Deixe este campo vazio</label>
      <input id={`${id}-website`} name="website" type="text" tabindex="-1" autocomplete="off" />
    </div>
    <p id={`${id}-note`} class="mt-3 text-[0.9375rem] leading-snug text-white/80">
      O acesso é por convite. Usamos o seu e-mail só para isso.
    </p>
    <noscript>
      <p class="text-refused-soft mt-3 text-[0.9375rem] leading-snug font-medium">
        Para enviar o pedido, ative o JavaScript do navegador.
      </p>
    </noscript>
  </div>

  <div
    data-invite-done
    hidden
    tabindex="-1"
    class="flex gap-3.5 rounded-2xl bg-white/12 p-5 leading-relaxed text-white outline-none [&[hidden]]:hidden"
  >
    <CircleCheck class="text-bright mt-0.5 size-6 shrink-0" aria-hidden="true" />
    <p class="min-w-0">
      <strong class="font-semibold">Pedido recebido.</strong>
      Quando o convite for liberado, ele chega em
      <span data-invite-address class="font-semibold wrap-anywhere"></span>.
    </p>
  </div>
</form>
