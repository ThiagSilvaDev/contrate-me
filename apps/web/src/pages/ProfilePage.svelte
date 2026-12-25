<script lang="ts">
  import { FileUp } from '@lucide/svelte';
  import PageHeader from '../layout/PageHeader.svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { onMount } from 'svelte';
  import { normalizeLookupKey, type FullProfile } from '@vitfolio/shared';
  import AddProfileItemModal from '../features/profile/modals/AddProfileItemModal.svelte';
  import EditBasicProfileModal from '../features/profile/modals/EditBasicProfileModal.svelte';
  // TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup).
  import ProfileBackupControls from '../features/profile/backup/ProfileBackupControls.svelte';
  import ProfileGoal from '../features/profile/ProfileGoal.svelte';
  import ProfileSectionNav from '../features/profile/ProfileSectionNav.svelte';
  import BasicProfileSection from '../features/profile/sections/BasicProfileSection.svelte';
  import CertificationsSection from '../features/profile/sections/CertificationsSection.svelte';
  import EducationsSection from '../features/profile/sections/EducationsSection.svelte';
  import ExperiencesSection from '../features/profile/sections/ExperiencesSection.svelte';
  import ProjectsSection from '../features/profile/sections/ProjectsSection.svelte';
  import SkillsAndLanguagesSection from '../features/profile/sections/SkillsAndLanguagesSection.svelte';
  import {
    buildCreateItemSpec,
    buildUpdateItemSpec,
    createItemEditor,
    editItem,
    type ItemEditor,
    profileItemDeletes,
    type EditItemTarget,
    type ProfileDeleteSpec,
    type ProfileMutationSpec
  } from '../features/profile/state/actions.js';
  import {
    createEmptyBasicProfile,
    toBasicProfileForm
  } from '../features/profile/state/mappers.js';
  import { profilePath, sectionFromSlug } from '../features/profile/state/section-slugs.js';
  import type { AddModalType, ProfileSectionId } from '../features/profile/state/sections.js';
  import { trackTypedText } from '../features/profile/writing/state/typed-text.js';
  import { aiAccess } from '../features/welcome/ai-access.js';
  import { api } from '../lib/api/index.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { confirmDialog } from '../lib/confirm.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../lib/unsaved-guard.svelte.js';

  import { router } from '../lib/router.svelte.js';

  const requirement = $derived(
    router.current.name === 'profile' ? router.current.requirement : undefined
  );
  let saved = $state(false);
  /** Until the first application, the page also says what the profile is for and what is missing. */
  const hasGoal = $derived(
    !appState.profileReadiness.isReadyForApplications ||
      (appState.applicationsLoaded && !appState.applications.length && aiAccess() !== 'none')
  );

  let data = $derived(appState.profile);
  let loading = $state(true);
  let loadError = $state('');
  // The section lives in the URL so the sidebar shortcuts and the tabs stay in sync.
  const activeSection = $derived<ProfileSectionId>(
    router.current.name === 'profile'
      ? sectionFromSlug(router.current.section ?? null)
      : 'section-basic'
  );

  let editingBasic = $state(false);
  let mutating = $derived(appState.profileMutating);
  let basicDraft = $state(createEmptyBasicProfile());

  let editor = $state<ItemEditor | null>(null);
  let initialDraft = $state('');
  let initialBasic = $state('');
  const helperHasText = trackTypedText();
  const isDirty = () =>
    (editingBasic && JSON.stringify(basicDraft) !== initialBasic) ||
    (editor !== null && (JSON.stringify(editor.draft) !== initialDraft || helperHasText()));
  const discardOptions = {
    title: 'Descartar alterações?',
    message: 'As alterações não salvas serão perdidas.'
  };

  const basic = $derived(data ? toBasicProfileForm(data.basics) : createEmptyBasicProfile());
  const otherSkillCategories = $derived(
    data?.skillCategories.filter(
      (category) => editor?.type !== 'skillCategory' || category.id !== editor.item?.id
    ) ?? []
  );

  /** Nothing filled in yet: importing a CV is the quickest way to start. */
  const isEmpty = $derived(
    data !== null &&
      Object.values(basic).every((value) => !value.trim()) &&
      [
        data.experiences,
        data.projects,
        data.skillCategories,
        data.educations,
        data.certifications,
        data.languages
      ].every((items) => !items.length)
  );
  const openImport = () => void router.navigate('/profile/import');

  function syncFromProfile(profileData: FullProfile) {
    appState.setProfile(profileData);
  }

  async function loadProfile() {
    loading = true;
    loadError = '';
    try {
      await appState.loadProfile();
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Confira a conexão e tente de novo.';
      // The page still shows the profile it had: say that it may be out of date.
      if (appState.profile) toast.error('Não foi possível atualizar o Perfil mestre.');
    } finally {
      loading = false;
    }
  }

  async function runMutation(spec: ProfileMutationSpec): Promise<boolean> {
    if (spec.error) {
      toast.error(spec.error);
      return false;
    }
    if (mutating) return false;
    appState.profileMutating = true;
    try {
      syncFromProfile(await spec.action());
      saved = true;
      toast.success(spec.success);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : spec.fallback);
      return false;
    } finally {
      appState.profileMutating = false;
    }
  }

  async function confirmAndDelete(spec: ProfileDeleteSpec) {
    if (await confirmDialog.ask({ title: spec.title, message: spec.message })) {
      await runMutation(spec);
    }
  }

  function openEditBasicModal() {
    basicDraft = toBasicProfileForm(data ? data.basics : { ...basic, id: '', updatedAt: '' });
    initialBasic = JSON.stringify(basicDraft);
    editingBasic = true;
  }

  async function closeEditBasicModal() {
    if (mutating) return;
    if (isDirty() && !(await confirmDialog.ask(discardOptions))) return;
    editingBasic = false;
  }

  async function handleSaveBasic() {
    const saved = await runMutation({
      action: () => api.updateProfile(basicDraft),
      success: 'Dados pessoais salvos!',
      fallback: 'Erro ao salvar perfil'
    });
    if (saved) editingBasic = false;
  }

  function openAddModal(type: AddModalType) {
    editor = createItemEditor(type);
    initialDraft = JSON.stringify(editor.draft);
  }

  function openEditItemModal(target: EditItemTarget) {
    editor = editItem(target);
    initialDraft = JSON.stringify(editor.draft);
  }

  async function closeItemModal() {
    if (mutating) return;
    if (isDirty() && !(await confirmDialog.ask(discardOptions))) return;
    editor = null;
  }

  async function handleItemSubmit() {
    if (!editor || mutating) return;
    if (editor.type === 'skillCategory') {
      const { skillDraft, skills } = editor.draft;
      const key = normalizeLookupKey(skillDraft);
      if (
        key &&
        !skills.some((skill) => normalizeLookupKey(skill) === key) &&
        otherSkillCategories.some((category) =>
          category.skills.some((skill) => normalizeLookupKey(skill) === key)
        )
      ) {
        toast.error('A habilidade digitada já está em outra categoria.');
        return;
      }
    }
    const spec = editor.item ? buildUpdateItemSpec(editor) : buildCreateItemSpec(editor, data);
    if (await runMutation(spec)) editor = null;
  }

  async function handleReorderSkillCategories(nextOrder: FullProfile['skillCategories']) {
    if (!data) return;
    await runMutation({
      action: () => api.reorderSkillCategories({ categoryIds: nextOrder.map(({ id }) => id) }),
      success: 'Ordem das categorias atualizada!',
      fallback: 'Erro ao reordenar categorias'
    });
  }

  function selectSection(id: ProfileSectionId) {
    // Replace instead of push: switching tabs should not fill the back button.
    void router.navigate(profilePath(id, requirement), true);
  }

  onMount(() => {
    void loadProfile();
    return registerUnsavedGuard({ isDirty, confirm: () => discardOptions });
  });
</script>

<div class="mx-auto max-w-5xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="mb-6">
    <PageHeader
      title="Perfil mestre"
      description="Cadastre todas as suas experiências, projetos e habilidades. A IA escolhe e adapta apenas o que está aqui."
    >
      {#snippet actions()}
        <!-- TEMPORARY: profile backup for the SQLite -> Postgres migration. -->
        <ProfileBackupControls />
        {#if !isEmpty || activeSection !== 'section-basic'}
          <Button variant="outline" size="sm" onclick={openImport}>
            <FileUp aria-hidden="true" />
            Importar currículo
          </Button>
        {/if}
      {/snippet}
    </PageHeader>
  </div>

  {#if requirement || (data && hasGoal)}
    <ProfileGoal profile={data} {requirement} {saved} />
  {/if}

  {#if !data && loadError}
    <ErrorAlert
      title="Não foi possível carregar o Perfil mestre."
      message={loadError}
      onRetry={loadProfile}
    />
  {:else if !data}
    <div aria-busy={loading}>
      <p role="status" class="sr-only">Carregando o Perfil mestre…</p>
      <div aria-hidden="true">
        <div class="border-border mb-6 flex gap-6 overflow-hidden border-b pb-3">
          {#each [1, 2, 3, 4, 5, 6] as tab (tab)}
            <Skeleton class="h-5 w-28 shrink-0" />
          {/each}
        </div>
        <div class="panel">
          <div class="border-border space-y-2 border-b px-6 py-4">
            <Skeleton class="h-5 w-48" />
            <Skeleton class="h-3 w-72 max-w-full" />
          </div>
          <div class="grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-3">
            {#each [1, 2, 3, 4, 5, 6] as field (field)}
              <div class="space-y-2">
                <Skeleton class="h-3 w-24" />
                <Skeleton class="h-4 w-44 max-w-full" />
              </div>
            {/each}
          </div>
        </div>
      </div>
    </div>
  {:else}
    <ProfileSectionNav profile={data} {activeSection} onSelectSection={selectSection} />

    <fieldset disabled={mutating} class="min-w-0">
      {#if activeSection === 'section-basic'}
        <BasicProfileSection
          {basic}
          onEdit={openEditBasicModal}
          onImport={isEmpty ? openImport : undefined}
        />
      {:else if activeSection === 'section-experiences'}
        <ExperiencesSection
          experiences={data.experiences}
          onAdd={() => openAddModal('experience')}
          onEdit={(item) => openEditItemModal({ type: 'experience', item })}
          onDelete={(exp) => confirmAndDelete(profileItemDeletes.experience(exp))}
        />
      {:else if activeSection === 'section-projects'}
        <ProjectsSection
          projects={data.projects}
          onAdd={() => openAddModal('project')}
          onEdit={(item) => openEditItemModal({ type: 'project', item })}
          onDelete={(proj) => confirmAndDelete(profileItemDeletes.project(proj))}
        />
      {:else if activeSection === 'section-skills'}
        <SkillsAndLanguagesSection
          skillCategories={data.skillCategories}
          languages={data.languages}
          reorderingCategories={mutating}
          onAddSkillCategory={() => openAddModal('skillCategory')}
          onEditSkillCategory={(item) => openEditItemModal({ type: 'skillCategory', item })}
          onDeleteSkillCategory={(cat) => confirmAndDelete(profileItemDeletes.skillCategory(cat))}
          onReorderSkillCategories={handleReorderSkillCategories}
          onAddLanguage={() => openAddModal('language')}
          onEditLanguage={(item) => openEditItemModal({ type: 'language', item })}
          onDeleteLanguage={(lang) => confirmAndDelete(profileItemDeletes.language(lang))}
        />
      {:else if activeSection === 'section-educations'}
        <EducationsSection
          educations={data.educations}
          onAdd={() => openAddModal('education')}
          onEdit={(item) => openEditItemModal({ type: 'education', item })}
          onDelete={(edu) => confirmAndDelete(profileItemDeletes.education(edu))}
        />
      {:else if activeSection === 'section-certifications'}
        <CertificationsSection
          certifications={data.certifications}
          onAdd={() => openAddModal('certification')}
          onEdit={(item) => openEditItemModal({ type: 'certification', item })}
          onDelete={(cert) => confirmAndDelete(profileItemDeletes.certification(cert))}
        />
      {/if}
    </fieldset>
  {/if}
</div>

<EditBasicProfileModal
  open={editingBasic}
  submitting={mutating}
  bind:draft={basicDraft}
  onClose={closeEditBasicModal}
  onSubmit={handleSaveBasic}
/>

<AddProfileItemModal
  bind:editor
  submitting={mutating}
  {otherSkillCategories}
  onClose={closeItemModal}
  onSubmit={handleItemSubmit}
/>
