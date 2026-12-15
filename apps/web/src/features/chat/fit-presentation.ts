import { CircleCheck, CircleDotDashed, CircleX } from '@lucide/svelte';
import type { FitRequirement, RequirementFocus } from '@contrate-me/shared';

export const FIT_STATUS: Record<
  FitRequirement['status'],
  {
    label: string;
    icon: typeof CircleCheck;
    text: string;
    badge: string;
    accentBorder: string;
    headerSurface: string;
  }
> = {
  supported: {
    label: 'Comprovado',
    icon: CircleCheck,
    text: 'text-success',
    badge: 'bg-success/12 text-success',
    accentBorder: 'border-l-success',
    headerSurface: 'bg-success/[0.05]'
  },
  partial: {
    label: 'Evidência parcial',
    icon: CircleDotDashed,
    text: 'text-warning',
    badge: 'bg-warning/12 text-warning',
    accentBorder: 'border-l-warning',
    headerSurface: 'bg-warning/[0.05]'
  },
  missing: {
    label: 'Sem evidência',
    icon: CircleX,
    text: 'text-danger',
    badge: 'bg-danger/12 text-danger',
    accentBorder: 'border-l-danger',
    headerSurface: 'bg-danger/[0.05]'
  }
};

export const PRIORITY_LABEL: Record<FitRequirement['priority'], string> = {
  required: 'Obrigatório',
  preferred: 'Desejável'
};

export const FOCUS_OPTIONS: { value: RequirementFocus; label: string; hint: string }[] = [
  { value: 'highlight', label: 'Destacar', hint: 'A proposta prioriza este requisito' },
  { value: 'normal', label: 'Normal', hint: 'A IA decide pela relevância na vaga' },
  { value: 'ignore', label: 'Ignorar', hint: 'A proposta não tenta destacar este requisito' }
];
