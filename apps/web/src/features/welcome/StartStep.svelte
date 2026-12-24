<script lang="ts">
  import { ChevronRight, ClipboardPaste, FileUp, PencilLine } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { WelcomeStep } from '$lib/router.svelte.js';
  import type { AiAccess } from './ai-access.js';

  interface Props {
    /** Reading a CV needs the AI. */
    ai: AiAccess;
    /** The profile already has something, which none of the choices erases. */
    hasProfile: boolean;
    onChoose: (step: WelcomeStep) => void;
    onChooseModel: () => void;
    onBack: () => void;
  }

  let { ai, hasProfile, onChoose, onChooseModel, onBack }: Props = $props();

  const byHand = $derived(hasProfile ? 'Preencher à mão' : 'Começar do zero');
  const choices = $derived([
    {
      step: 'import' as const,
      icon: FileUp,
      title: 'Importar um currículo',
      description: 'Escolha um PDF ou DOCX. Nós organizamos as informações e você confere.'
    },
    {
      step: 'paste' as const,
      icon: ClipboardPaste,
      title: 'Colar um texto',
      description: 'Copie de um currículo ou do seu perfil no LinkedIn e cole aqui.'
    },
    {
      step: 'profile' as const,
      icon: PencilLine,
      title: byHand,
      description: hasProfile
        ? 'Confira seu nome e o cargo que você procura. O resto continua como está.'
        : 'Por enquanto, só o seu nome. O resto você conta aos poucos.'
    }
  ]);
</script>

{#if ai === 'ready'}
  <ul class="space-y-3">
    {#each choices as { step, icon: Icon, title, description }, index (step)}
      {@const suggested = index === 0}
      <li>
        <Button
          variant="outline"
          class={[
            'bg-card h-auto w-full justify-start gap-4 rounded-xl p-4 text-left whitespace-normal',
            suggested && 'border-primary dark:border-primary'
          ]}
          onclick={() => onChoose(step)}
        >
          <Icon
            class={['size-5 self-start', suggested ? 'text-primary' : 'text-muted-foreground']}
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1">
            <span class="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
              {title}
              {#if suggested}
                <span class="text-primary text-xs font-medium">Sugerido</span>
              {/if}
            </span>
            <span class="text-muted-foreground mt-0.5 block text-sm font-normal text-pretty">
              {description}
            </span>
          </span>
          <ChevronRight class="text-muted-foreground size-4" aria-hidden="true" />
        </Button>
      </li>
    {/each}
  </ul>
  <p class="text-muted-foreground text-sm leading-relaxed text-pretty">
    O arquivo não sai do seu dispositivo: só o texto dele é enviado. E nada entra no perfil antes de
    você revisar.
    {#if hasProfile}O que já está lá continua como está.{/if}
  </p>
{:else}
  <p class="text-foreground text-sm leading-relaxed text-pretty">
    {#if ai === 'other-model'}
      Quem lê um currículo pronto é uma IA, e o modelo escolhido não está disponível. Dá para
      escolher outro ou começar com o seu nome agora e importar o currículo depois.
    {:else}
      Quem lê um currículo pronto é uma IA, e ela ainda não está ligada por aqui. Dá para começar
      com o seu nome agora e importar o currículo depois, pelo Perfil mestre.
    {/if}
  </p>
  <div class="flex flex-wrap items-center gap-2">
    <Button size="lg" class="h-10 px-5" onclick={() => onChoose('profile')}>{byHand}</Button>
    {#if ai === 'other-model'}
      <Button variant="outline" size="lg" class="h-10 px-4" onclick={onChooseModel}>
        Escolher outro modelo
      </Button>
    {/if}
  </div>
{/if}
<Button variant="ghost" class="-ml-2.5" onclick={onBack}>Voltar</Button>
