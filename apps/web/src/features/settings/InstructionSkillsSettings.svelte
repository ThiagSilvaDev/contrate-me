<script lang="ts">
  import { formatNumber } from '$lib/format.js';
  import { onMount } from 'svelte';
  import { Eye, FileUp, Trash2, TriangleAlert } from '@lucide/svelte';
  import {
    MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
    MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
    MAX_SAVED_INSTRUCTION_SKILLS,
    type ImportInstructionSkillInput,
    type InstructionSkill
  } from '@contrate-me/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import {
    readInstructionSkillFile,
    instructionSkillErrorMessage,
    validateInstructionSkillContent
  } from './instruction-skill-import.js';
  import * as Alert from '$lib/components/ui/alert/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Switch } from '$lib/components/ui/switch/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { api } from '$lib/api/index.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  const PASTE_PLACEHOLDER =
    '---\nname: Tom direto\ndescription: Frases curtas e objetivas\n---\n\nEscreva com frases curtas…';

  let skills = $state<InstructionSkill[]>([]);
  let loading = $state(true);
  let loadError = $state('');

  let pasted = $state('');
  let importing = $state(false);
  let importError = $state('');
  let lastImported = $state<InstructionSkill | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);

  let busyIds = $state<string[]>([]);
  let viewing = $state<InstructionSkill | null>(null);
  let viewOpen = $state(false);

  const enabledCount = $derived(skills.filter((skill) => skill.enabled).length);
  const full = $derived(skills.length >= MAX_SAVED_INSTRUCTION_SKILLS);

  async function load() {
    loading = true;
    loadError = '';
    try {
      skills = await api.listInstructionSkills();
    } catch (err) {
      loadError = instructionSkillErrorMessage(err, 'Não foi possível carregar suas skills.');
    } finally {
      loading = false;
    }
  }

  async function importPayload(payload: ImportInstructionSkillInput): Promise<boolean> {
    importing = true;
    importError = '';
    try {
      const skill = await api.importInstructionSkill(payload);
      skills = [...skills.filter((item) => item.id !== skill.id), skill];
      lastImported = skill;
      toast.success(`Skill “${skill.name}” importada.`);
      return true;
    } catch (err) {
      importError = instructionSkillErrorMessage(err, 'Não foi possível importar a skill.');
      return false;
    } finally {
      importing = false;
    }
  }

  async function importPasted() {
    const problem = validateInstructionSkillContent(pasted);
    if (problem) {
      importError = problem;
      return;
    }
    if (await importPayload({ content: pasted })) pasted = '';
  }

  async function onFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    importError = '';
    try {
      await importPayload(await readInstructionSkillFile(file));
    } catch (err) {
      importError = instructionSkillErrorMessage(err, 'Não foi possível ler o arquivo.');
    }
  }

  function setBusy(id: string, busy: boolean) {
    busyIds = busy ? [...busyIds, id] : busyIds.filter((item) => item !== id);
  }

  function replaceInstructionSkill(next: InstructionSkill) {
    skills = skills.map((item) => (item.id === next.id ? next : item));
    if (lastImported?.id === next.id) lastImported = next;
  }

  async function toggle(skill: InstructionSkill, enabled: boolean) {
    const previous = skill.enabled;
    replaceInstructionSkill({ ...skill, enabled });
    setBusy(skill.id, true);
    try {
      replaceInstructionSkill(await api.updateInstructionSkill(skill.id, { enabled }));
    } catch (err) {
      replaceInstructionSkill({ ...skill, enabled: previous });
      toast.error(instructionSkillErrorMessage(err, 'Não foi possível atualizar a skill.'));
    } finally {
      setBusy(skill.id, false);
    }
  }

  async function remove(skill: InstructionSkill) {
    const confirmed = await confirmDialog.ask({
      title: 'Excluir skill',
      message: `A skill “${skill.name}” será excluída. Candidaturas já geradas não mudam.`
    });
    if (!confirmed) return;
    setBusy(skill.id, true);
    try {
      await api.deleteInstructionSkill(skill.id);
      skills = skills.filter((item) => item.id !== skill.id);
      if (lastImported?.id === skill.id) lastImported = null;
      toast.success('Skill excluída.');
    } catch (err) {
      toast.error(instructionSkillErrorMessage(err, 'Não foi possível excluir a skill.'));
    } finally {
      setBusy(skill.id, false);
    }
  }

  function openView(skill: InstructionSkill) {
    viewing = skill;
    viewOpen = true;
  }

  onMount(() => {
    void load();
  });
</script>

<div class="divide-border/75 divide-y">
  <!-- Import skill section -->
  <div class="space-y-4 pb-6">
    <div>
      <h3 class="text-foreground text-sm font-medium">Importar skill</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem] leading-relaxed">
        Use o mesmo SKILL.md que você já usa em outros chatbots. A IA segue essas instruções ao
        propor e refinar o currículo, mudando só tom, ênfase e formato, sem inventar experiências.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-3">
      <input
        bind:this={fileInput}
        type="file"
        accept=".md,text/markdown"
        class="hidden"
        aria-label="Arquivo .md da skill"
        onchange={onFileChange}
      />
      <Button
        variant="outline"
        size="sm"
        class="rounded-lg"
        disabled={importing || full || loading}
        onclick={() => fileInput?.click()}
      >
        <FileUp class="size-3.5" aria-hidden="true" />
        Enviar arquivo .md
      </Button>
      <span class="text-muted-foreground text-[0.8125rem]">ou cole o texto abaixo</span>
    </div>

    <div class="space-y-2">
      <Label for="skill-paste" class="text-[0.8125rem] font-medium">Texto da skill</Label>
      <Textarea
        id="skill-paste"
        rows={6}
        bind:value={pasted}
        placeholder={PASTE_PLACEHOLDER}
        disabled={importing || full}
        class="min-h-36 rounded-lg text-sm"
      />
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-muted-foreground text-xs tabular-nums">
          {formatNumber(pasted.length)} / {formatNumber(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH)} caracteres
        </span>
        <Button
          size="sm"
          class="rounded-lg px-4"
          onclick={importPasted}
          disabled={importing || full || loading || !pasted.trim()}
        >
          {importing ? 'Importando…' : 'Importar'}
        </Button>
      </div>
    </div>

    {#if full}
      <p class="text-muted-foreground text-sm">
        Você já tem {MAX_SAVED_INSTRUCTION_SKILLS} skills salvas. Exclua uma antes de importar outra.
      </p>
    {/if}

    {#if importError}
      <ErrorAlert title="Não foi possível importar" message={importError} />
    {/if}

    {#if lastImported && lastImported.warnings.length > 0}
      <Alert.Root class="border-warning/40">
        <TriangleAlert aria-hidden="true" class="text-warning" />
        <Alert.Title>“{lastImported.name}” foi importada com avisos</Alert.Title>
        <Alert.Description>
          <ul class="list-disc space-y-1 pl-4">
            {#each lastImported.warnings as warning (warning.code)}
              <li>{warning.message}</li>
            {/each}
          </ul>
        </Alert.Description>
      </Alert.Root>
    {/if}
  </div>

  <!-- Saved skills list -->
  <div class="space-y-3 pt-6">
    <div>
      <h3 class="text-foreground text-sm font-medium">Suas skills</h3>
      <p class="text-muted-foreground mt-0.5 text-[0.8125rem] tabular-nums">
        {skills.length} de {MAX_SAVED_INSTRUCTION_SKILLS} salvas · {enabledCount} ativa{enabledCount ===
        1
          ? ''
          : 's'}. Novas candidaturas usam as skills ativas por padrão (até {MAX_INSTRUCTION_SKILLS_PER_APPLICATION}).
      </p>
    </div>

    {#if loading}
      <p role="status" class="text-muted-foreground text-sm">Carregando suas skills…</p>
    {:else if loadError}
      <ErrorAlert title={loadError} onRetry={load} />
    {:else if skills.length === 0}
      <p class="text-muted-foreground text-sm">
        Nenhuma skill importada ainda. Envie um arquivo .md ou cole o texto acima.
      </p>
    {:else}
      <ul class="divide-border/75 border-border/75 divide-y border-t">
        {#each skills as skill (skill.id)}
          {@const busy = busyIds.includes(skill.id)}
          <li class="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-start">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span class="text-foreground text-sm font-medium break-words">{skill.name}</span>
                <span
                  class={[
                    'text-xs font-medium',
                    skill.enabled ? 'text-primary' : 'text-muted-foreground'
                  ]}
                >
                  {skill.enabled ? 'Ativa' : 'Inativa'}
                </span>
                {#if skill.warnings.length > 0}
                  <span class="text-warning text-xs font-medium">
                    · {skill.warnings.length}
                    {skill.warnings.length === 1 ? 'aviso' : 'avisos'}
                  </span>
                {/if}
              </div>
              {#if skill.description}
                <p class="text-muted-foreground text-[0.8125rem] break-words">
                  {skill.description}
                </p>
              {/if}
              {#if skill.warnings.length > 0}
                <ul class="text-warning list-disc space-y-0.5 pl-4 text-xs">
                  {#each skill.warnings as warning (warning.code)}
                    <li>{warning.message}</li>
                  {/each}
                </ul>
              {/if}
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <Switch
                checked={skill.enabled}
                disabled={busy}
                aria-label={skill.enabled
                  ? `Desativar a skill ${skill.name}`
                  : `Ativar a skill ${skill.name}`}
                onCheckedChange={(checked) => toggle(skill, checked)}
              />
              <Button
                variant="ghost"
                size="sm"
                class="text-muted-foreground hover:text-foreground h-8 rounded-lg px-2.5 text-xs"
                onclick={() => openView(skill)}
              >
                <Eye class="size-3.5" aria-hidden="true" />
                Ver texto
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground hover:text-danger rounded-lg"
                disabled={busy}
                aria-label={`Excluir a skill ${skill.name}`}
                onclick={() => remove(skill)}
              >
                <Trash2 class="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<Dialog.Root bind:open={viewOpen}>
  <Dialog.Content class="sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>{viewing?.name ?? 'Skill'}</Dialog.Title>
      {#if viewing?.description}
        <Dialog.Description>{viewing.description}</Dialog.Description>
      {/if}
    </Dialog.Header>
    <pre
      class="bg-muted max-h-[60vh] overflow-auto rounded-md p-3 text-xs break-words whitespace-pre-wrap">{viewing?.body ??
        ''}</pre>
  </Dialog.Content>
</Dialog.Root>
