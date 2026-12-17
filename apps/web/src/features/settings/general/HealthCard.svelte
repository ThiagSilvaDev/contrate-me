<script lang="ts">
  import { CircleCheck, RefreshCw, TriangleExclamationPoint } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  const health = $derived(appState.health);
  let checkingHealth = $state(false);

  async function refreshHealth() {
    checkingHealth = true;
    try {
      const h = await appState.loadHealth();
      toast.success(
        h.pdfExport.ok
          ? 'LibreOffice Writer detectado.'
          : 'Word disponível. O PDF precisa do LibreOffice Writer.'
      );
    } catch {
      toast.error('Não foi possível verificar o ambiente.');
    } finally {
      checkingHealth = false;
    }
  }
</script>

<Card.Root class="rounded-2xl py-6">
  <Card.Content class="px-6">
    <div class="flex items-center justify-between">
      <div>
        <h3 class="text-card-foreground text-base font-semibold">Status da Infraestrutura Local</h3>
        <p class="text-muted-foreground text-xs">Armazenamento local e exportação de arquivos</p>
      </div>
      <Button variant="outline" size="sm" onclick={refreshHealth} disabled={checkingHealth}>
        <RefreshCw class={`size-3.5 ${checkingHealth ? 'animate-spin' : ''}`} aria-hidden="true" />
        Verificar agora
      </Button>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div class="border-border bg-muted/50 rounded-xl border p-4">
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground text-xs font-medium">Banco SQLite</span>
          <span class="text-success inline-flex items-center gap-1 text-xs font-semibold">
            <CircleCheck class="h-4 w-4" aria-hidden="true" />
            Conectado
          </span>
        </div>
        <p class="text-muted-foreground mt-2 font-mono text-xs">WAL Mode + Foreign Keys</p>
      </div>

      <div class="border-border bg-muted/50 rounded-xl border p-4">
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground text-xs font-medium">LibreOffice Writer</span>
          {#if health?.pdfExport.ok}
            <span class="text-success inline-flex items-center gap-1 text-xs font-semibold">
              <CircleCheck class="h-4 w-4" aria-hidden="true" />
              Detectado
            </span>
          {:else}
            <span class="text-warning inline-flex items-center gap-1 text-xs font-semibold">
              <TriangleExclamationPoint class="h-4 w-4" aria-hidden="true" />
              Indisponível
            </span>
          {/if}
        </div>
        {#if health?.pdfExport.ok}
          <p class="text-muted-foreground mt-2 truncate font-mono text-xs">
            {health.pdfExport.version}
          </p>
        {:else}
          <p class="text-warning mt-2 text-xs">
            Instale o LibreOffice Writer para gerar a prévia e baixar em PDF.
          </p>
        {/if}
      </div>
    </div>
  </Card.Content>
</Card.Root>
