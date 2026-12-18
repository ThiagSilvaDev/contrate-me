<script lang="ts">
  import PageHeader from '../layout/PageHeader.svelte';
  import { onMount } from 'svelte';
  import { normalizeLookupKey, type FullProfile } from '@contrate-me/shared';
  import AddProfileItemModal from '../features/profile/modals/AddProfileItemModal.svelte';
  import EditBasicProfileModal from '../features/profile/modals/EditBasicProfileModal.svelte';
  // TEMPORARY scaffolding for the SQLite -> Postgres migration (profile backup).
  import ProfileBackupControls from '../features/profile/backup/ProfileBackupControls.svelte';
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
  import { api } from '../lib/api/index.js';
  import { appState } from '../lib/app-state.svelte.js';
  import { confirmDialog } from '../lib/confirm.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
  import { registerUnsavedGuard } from '../lib/unsaved-guard.svelte.js';

  import { router } from '../lib/router.svelte.js';

  const requirement = $derived(
    router.current.name === 'profile' ? router.current.requirement : undefined
  );

  let data = $derived(appState.profile);
  let loading = $state(true);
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
  const isDirty = () =>
    (editingBasic && JSON.stringify(basicDraft) !== initialBasic) ||
    (editor !== null && JSON.stringify(editor.draft) !== initialDraft);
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

  function syncFromProfile(profileData: FullProfile) {
    appState.setProfile(profileData);
  }

  async function loadProfile() {
    loading = true;
    try {
      await appState.loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar perfil');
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
    void router.navigate(profilePath(id), true);
  }

  onMount(() => {
    void loadProfile();
    return registerUnsavedGuard({ isDirty, confirm: () => discardOptions });
  });
</script>

<div class="mx-auto max-w-5xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="mb-6">
    <PageHeader
      title="Meu currículo base"
      description="Seu Perfil mestre: cadastre todas as suas experiências, projetos e habilidades. A IA selecionará e moldará apenas o que existe aqui."
    />
    <!-- TEMPORARY: profile backup for the SQLite -> Postgres migration. -->
    <ProfileBackupControls />
  </div>

  {#if requirement}
    <aside class="border-primary/25 bg-primary/5 mb-4 rounded-xl border p-4 text-sm">
      <p class="text-muted-foreground">Requisito da vaga</p>
      <p class="font-semibold wrap-break-word">{requirement}</p>
      <p class="text-muted-foreground mt-1">
        Se você tem essa experiência, escolha a seção correspondente e registre como aplicou esse
        requisito.
      </p>
    </aside>
  {/if}

  {#if loading || !data}
    <div class="border-border bg-card text-muted-foreground border p-12 text-center text-sm">
      Carregando banco de perfil...
    </div>
  {:else}
    <ProfileSectionNav profile={data} {activeSection} onSelectSection={selectSection} />

    <fieldset disabled={mutating} class="min-w-0">
      {#if activeSection === 'section-basic'}
        <BasicProfileSection {basic} onEdit={openEditBasicModal} />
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
