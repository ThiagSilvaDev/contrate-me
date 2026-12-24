import { normalizeSearchText } from './formatting.js';

/** A heading that starts a part of the CV without contacts. */
const SECTION_HEADING =
  /^(?:(?:meu|minha|principais|outr[oa]s|main|top|key|hard|soft|technical|professional|work|career) )?(?:resumo|sobre(?: mim)?|objetivos?|perfil|summary|about(?: me)?|profile|objective|experiencias?|historico|trajetoria|atuacao|experience|employment(?: history)?|history|projetos?|projects?|habilidades|competencias|qualificacoes|qualifications|skills|conhecimentos|tecnologias|technologies|ferramentas|tools|formacao|educacao|escolaridade|education|academic background|certificacoes|certificados|licencas|licenses|certifications?|cursos|courses|idiomas|linguas|languages|publicacoes|publications|premios|awards|voluntariado|volunteering|referencias|references|interesses|interests|atividades)(?: (?:profissional|profissionais|professional|academic[ao]s?|tecnic[ao]s?|pessoa(?:l|is)|complementar(?:es)?|relevantes?|de carreira|extracurriculares))?(?: (?:e|and|&|\/) .+)?$/;
const CONTACT_HEADING =
  /^(?:contatos?|contact(?: info(?:rmation)?)?|informacoes(?: de contato| pessoais)?|dados(?: pessoais| de contato)?|links|redes(?: sociais)?|personal (?:info(?:rmation)?|details)|social)$/;
/** The people it names are not the owner of the CV. */
const REFERENCES_HEADING = /^(?:referencias|references)(?: |$)/;

/** Lines of the header, and of a contact section, that can hold contacts. */
const HEADER_LINES = 20;
const HEADER_LINES_WITHOUT_HEADINGS = 8;
const CONTACT_SECTION_LINES = 12;
/** Lines after the name that belong to it, in a CV whose sidebar was read first. */
const LINES_AFTER_NAME = 4;

/** A longer line is text, whatever word it starts with. */
const MAX_HEADING_LENGTH = 80;

const headingKey = (line: string) =>
  line.length > MAX_HEADING_LENGTH
    ? ''
    : normalizeSearchText(line).replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');

export const isSectionHeading = (line: string) => SECTION_HEADING.test(headingKey(line));
export const isContactHeading = (line: string) => CONTACT_HEADING.test(headingKey(line));
export const isReferencesHeading = (line: string) =>
  isSectionHeading(line) && REFERENCES_HEADING.test(headingKey(line));

/** Which lines can hold contacts: the top of the CV, its contact sections and near the name. */
export function contactLines(lines: readonly string[], nameLine: number): boolean[] {
  const firstSection = lines.findIndex(isSectionHeading);
  const headerEnd =
    firstSection < 0 ? HEADER_LINES_WITHOUT_HEADINGS : Math.min(firstSection, HEADER_LINES);
  const flags = lines.map((_, index) => index < headerEnd);
  const extend = (from: number, count: number) => {
    for (let index = from; index < Math.min(lines.length, from + count); index++) {
      if (isSectionHeading(lines[index]!)) return;
      flags[index] = true;
    }
  };
  lines.forEach((line, index) => {
    if (isContactHeading(line)) extend(index + 1, CONTACT_SECTION_LINES);
  });
  if (nameLine >= 0) extend(nameLine, LINES_AFTER_NAME + 1);
  return flags;
}
