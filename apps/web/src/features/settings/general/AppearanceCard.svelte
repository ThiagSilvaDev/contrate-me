<script lang="ts">
  import { Monitor, Moon, Palette, Sun } from '@lucide/svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { themeStore, type ThemePreference } from '$lib/theme.svelte.js';

  const THEME_OPTIONS: readonly {
    value: ThemePreference;
    label: string;
    description: string;
    icon: typeof Sun;
  }[] = [
    {
      value: 'light',
      label: 'Claro',
      description: 'Interface clara tradicional com alto contraste.',
      icon: Sun
    },
    {
      value: 'dark',
      label: 'Escuro',
      description: 'Fundo escuro para conforto visual em ambientes com pouca luz.',
      icon: Moon
    },
    {
      value: 'system',
      label: 'Sistema',
      description: 'Acompanha automaticamente a preferência de tema do seu sistema.',
      icon: Monitor
    }
  ];
</script>

<Card.Root class="rounded-2xl py-6">
  <Card.Content class="px-6">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Palette class="text-primary h-5 w-5" aria-hidden="true" />
        <div>
          <h3 class="text-card-foreground text-base font-semibold">Aparência</h3>
          <p class="text-muted-foreground text-xs">
            Alteração aplicada imediatamente e salva neste navegador.
          </p>
        </div>
      </div>
      <Badge variant="secondary" class="text-[11px] font-medium">
        Ativo: {themeStore.isDark ? 'Modo escuro' : 'Modo claro'}
      </Badge>
    </div>

    <RadioGroup.Root
      value={themeStore.preference}
      onValueChange={(value) => themeStore.setPreference(value as ThemePreference)}
      aria-label="Tema da interface"
      class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
    >
      {#each THEME_OPTIONS as option (option.value)}
        {@const Icon = option.icon}
        {@const selected = themeStore.preference === option.value}
        <label
          for={`theme-${option.value}`}
          class={`cursor-pointer rounded-xl border p-4 text-left transition ${
            selected
              ? 'border-primary bg-primary/5 ring-primary/20 dark:bg-primary/15 ring-1'
              : 'border-border bg-card hover:bg-accent/60'
          }`}
        >
          <div class="flex items-center justify-between gap-2">
            <span
              class={`inline-flex items-center gap-2 text-sm font-semibold ${
                selected ? 'text-primary' : 'text-foreground'
              }`}
            >
              <Icon
                class={`h-4 w-4 ${selected ? 'text-primary' : 'text-muted-foreground'}`}
                aria-hidden="true"
              />
              {option.label}
            </span>
            <RadioGroup.Item id={`theme-${option.value}`} value={option.value} />
          </div>
          <p class="text-muted-foreground mt-1.5 text-xs">{option.description}</p>
        </label>
      {/each}
    </RadioGroup.Root>
  </Card.Content>
</Card.Root>
