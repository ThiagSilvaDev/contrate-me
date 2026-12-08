export interface EducationDegreeOption {
  value: string;
  label: string;
  description: string;
}

export interface EducationDegreeGroup {
  group: string;
  options: readonly EducationDegreeOption[];
}

export const EDUCATION_DEGREE_GROUPS: readonly EducationDegreeGroup[] = [
  {
    group: 'Educação Básica e Técnica',
    options: [
      {
        value: 'Ensino Médio',
        label: 'Ensino Médio',
        description:
          'Comprova a conclusão da educação básica regular ou EJA (Educação de Jovens e Adultos).'
      },
      {
        value: 'Curso Técnico',
        label: 'Curso Técnico',
        description:
          'Voltado para a capacitação profissional prática (pode ser feito junto ou após o ensino médio).'
      }
    ]
  },
  {
    group: 'Ensino Superior (Graduação)',
    options: [
      {
        value: 'Bacharelado',
        label: 'Bacharelado',
        description:
          'Formação generalista e ampla (4 a 6 anos), preparando para diversas áreas de atuação no mercado.'
      },
      {
        value: 'Licenciatura',
        label: 'Licenciatura',
        description: 'Focado na formação de professores para atuar na educação básica.'
      },
      {
        value: 'Tecnólogo',
        label: 'Tecnólogo (Curso Superior de Tecnologia)',
        description:
          'Formação mais curta (2 a 3 anos) e focada em demandas específicas do mercado de trabalho.'
      }
    ]
  },
  {
    group: 'Pós-Graduação (Stricto Sensu)',
    options: [
      {
        value: 'Mestrado',
        label: 'Mestrado',
        description:
          'Focado no aprofundamento acadêmico (pesquisa e docência) ou profissionalizante.'
      },
      {
        value: 'Doutorado',
        label: 'Doutorado',
        description:
          'O grau acadêmico mais alto, voltado para o desenvolvimento de pesquisas inéditas e avanço científico.'
      }
    ]
  }
] as const;

export const EDUCATION_DEGREE_OPTIONS: readonly EducationDegreeOption[] =
  EDUCATION_DEGREE_GROUPS.flatMap((group) => group.options);

export function findEducationDegreeOption(value: string): EducationDegreeOption | undefined {
  return EDUCATION_DEGREE_OPTIONS.find((option) => option.value === value);
}
