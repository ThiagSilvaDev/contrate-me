<script lang="ts">
  import { Eye, EyeOff, KeyRound, Trash2 } from '@lucide/svelte';
  import { PROVIDER_LABELS, type AiProvider, type SettingsResponse } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { API_KEY_ENV } from './api-keys.js';

  interface Props {
    provider: AiProvider;
    /** Where the key in use comes from; absent until the settings load. */
    status: SettingsResponse['apiKeys'][AiProvider] | undefined;
    /** A new key being typed; empty keeps the current one. */
    value: string;
    /** The typed key is shown in clear text. */
    shown: boolean;
    disabled: boolean;
    onClear: () => void;
  }

  let {
    provider,
    status,
    value = $bindable(),
    shown = $bindable(),
    disabled,
    onClear
  }: Props = $props();
</script>

<div class="space-y-2">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Label for={`apiKey-${provider}`} class="flex items-center gap-2 text-sm font-medium">
      <KeyRound class="text-muted-foreground size-3.5" aria-hidden="true" />
      <span>{PROVIDER_LABELS[provider]}</span>
      <code class="text-muted-foreground font-mono text-xs font-normal">
        {API_KEY_ENV[provider]}
      </code>
    </Label>
    {#if status}
      <span class="text-muted-foreground text-[0.8125rem]">
        {#if status.source === 'database'}
          Salva localmente: <code class="text-foreground font-mono text-xs">{status.masked}</code>
        {:else if status.source === 'env'}
          Via <code class="font-mono text-xs">.env</code>:
          <code class="text-foreground font-mono text-xs">{status.masked}</code>
        {:else}
          <span class="text-warning font-medium">Não configurada</span>
        {/if}
      </span>
    {/if}
  </div>

  <div class="flex items-center gap-2">
    <div class="relative flex-1">
      <Input
        id={`apiKey-${provider}`}
        type={shown ? 'text' : 'password'}
        bind:value
        autocomplete="off"
        placeholder="sk-... (opcional se já definida no .env)"
        class="h-9 rounded-lg pr-9 text-sm"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onclick={() => (shown = !shown)}
        aria-label={shown
          ? `Ocultar chave da ${PROVIDER_LABELS[provider]}`
          : `Mostrar chave da ${PROVIDER_LABELS[provider]}`}
        class="text-muted-foreground hover:text-foreground absolute top-1/2 right-1.5 -translate-y-1/2"
      >
        {#if shown}
          <EyeOff class="size-3.5" aria-hidden="true" />
        {:else}
          <Eye class="size-3.5" aria-hidden="true" />
        {/if}
      </Button>
    </div>

    {#if status?.source === 'database'}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onclick={onClear}
        {disabled}
        class="border-danger/25 text-danger hover:bg-danger/10 h-9 rounded-lg text-[0.8125rem]"
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        Limpar
      </Button>
    {/if}
  </div>
</div>
