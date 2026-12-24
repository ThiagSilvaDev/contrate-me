import { normalizeSearchText } from '@vitfolio/shared';

/*
 * The fake AI's `importProfile` step. It reads CVs with the usual headings, one item under
 * another and bullets marked with "•", which is enough to see the whole import working.
 */

const SECTIONS = {
  summary: /^(?:resumo|sobre|perfil|objetivo|summary|about|profile)/,
  experiences: /^(?:experiencias?|historico|experience|work experience)/,
  projects: /^(?:projetos?|projects?)/,
  skills: /^(?:habilidades|competencias|principais competencias|skills|tecnologias)/,
  educations: /^(?:formacao|educacao|education)/,
  certifications: /^(?:certific|cursos)/,
  languages: /^(?:idiomas|linguas|languages)/
} as const;
type Section = keyof typeof SECTIONS;

const MONTH = '(?:\\p{L}{3,9}\\.?(?: de)? |\\d{1,2}\\/)?';
const YEAR = '(?:19|20)\\d{2}';
const ONGOING = '(?:o )?(?:atual|atualmente|presente|momento|present|current)';
const PERIOD = new RegExp(
  `(${MONTH}${YEAR})(?:\\s*(?:[-–—]|a|até|to)\\s*(${MONTH}${YEAR}|${ONGOING}))?`,
  'iu'
);
const ROLE =
  /analista|engenheir|desenvolvedor|gerente|coordenador|assistente|auxiliar|estagi|consultor|designer|t[eé]cnic|professor|l[ií]der|vendedor|developer|engineer|manager|analyst/i;
const DEGREE =
  /^(bacharelado|licenciatura|tecn[oó]logo|p[oó]s-gradua[cç][aã]o|especializa[cç][aã]o|mba|mestrado|doutorado|ensino m[eé]dio|curso t[eé]cnico|bachelor|master)(?: (?:em|in|of) (.+))?$/i;

const isBullet = (line: string) => /^[•*-]\s*/.test(line);
const listOf = (text: string) =>
  text
    .split(/[,;|•]|\s·\s/)
    .map((item) => item.trim().replace(/\.$/, ''))
    .filter(Boolean);

function readSections(cvText: string): Record<Section, string[]> & { header: string[] } {
  const sections: Record<Section | 'header', string[]> = {
    header: [],
    summary: [],
    experiences: [],
    projects: [],
    skills: [],
    educations: [],
    certifications: [],
    languages: []
  };
  let current: Section | 'header' = 'header';
  for (const line of cvText.split('\n').map((text) => text.trim())) {
    const heading = line.length <= 40 && !isBullet(line) && !/[.,:]/.test(line);
    const found = heading
      ? (Object.keys(SECTIONS) as Section[]).find((name) =>
          SECTIONS[name].test(normalizeSearchText(line))
        )
      : undefined;
    if (found) current = found;
    else if (line) sections[current].push(line);
  }
  return sections;
}

/** Lines without a bullet start an item; those after them, up to the last bullet, are its. */
function readItems(lines: string[]) {
  const items: { titles: string[]; bullets: string[] }[] = [];
  for (const line of lines) {
    const last = items.at(-1);
    if (isBullet(line)) last?.bullets.push(line.replace(/^[•*-]\s*/, ''));
    else if (last && !last.bullets.length) last.titles.push(line);
    else items.push({ titles: [line], bullets: [] });
  }
  return items.map(({ titles, bullets }) => {
    const title = titles.join(' | ');
    const [written = '', startDate = '', end = ''] = PERIOD.exec(title) ?? [];
    const isCurrent = new RegExp(`^${ONGOING}$`, 'i').test(end);
    const parts = title
      .replace(written, '')
      .split(/\s*\|\s*|\s+[-–—·•]\s+|\s*[()]\s*/)
      .filter((part) => /[\p{L}\d]/u.test(part));
    return { parts, bullets, startDate, endDate: isCurrent ? '' : end, isCurrent };
  });
}

/** Each education or certification takes one line. */
const readLines = (lines: string[]) =>
  lines.map((line) => readItems([line.replace(/^[•*-]\s*/, '')])[0]!);

export function fakeImportedProfile(cvText: string): object {
  const sections = readSections(cvText);
  const experiences = readItems(sections.experiences).map(({ parts, ...item }) => {
    const role = parts.find((part) => ROLE.test(part)) ?? parts[1] ?? '';
    const [company = '', location = ''] = parts.filter((part) => part !== role);
    return { ...item, company, role, location };
  });
  // Shows what the app does with an answer that is not in the CV.
  if (cvText.includes('/inventar')) {
    experiences[0]?.bullets.push('Aumentou as vendas em 87% com Blockchain.');
    sections.skills.push('Blockchain');
  }
  return {
    headline: sections.header.find((line) => ROLE.test(line)) ?? '',
    summary: sections.summary.join(' '),
    experiences,
    projects: readItems(sections.projects).map(({ parts, bullets, ...item }) => ({
      ...item,
      name: parts.find((part) => !/^\[LINK_/.test(part)) ?? '',
      links: parts.filter((part) => /^\[LINK_/.test(part)),
      techStack: bullets.flatMap((bullet) =>
        /^(?:tecnologias|stack):/i.test(bullet) ? listOf(bullet.replace(/^[^:]+:/, '')) : []
      ),
      bullets: bullets.filter((bullet) => !/^(?:tecnologias|stack):/i.test(bullet))
    })),
    educations: readLines(sections.educations).map(({ parts, startDate, endDate }) => {
      const course = parts.find((part) => DEGREE.test(part)) ?? parts[0] ?? '';
      const [, degree = '', fieldOfStudy = course] = DEGREE.exec(course) ?? [];
      const institution = parts.find((part) => part !== course) ?? '';
      return { institution, degree, fieldOfStudy, startDate, endDate };
    }),
    skillCategories: sections.skills.map((line) => {
      const [, name = '', skills = line] = /^[•*-]?\s*([^:,]{2,40}):\s*(.+)$/.exec(line) ?? [];
      return { name, skills: listOf(skills) };
    }),
    certifications: readLines(sections.certifications).map(({ parts, startDate }) => ({
      name: parts[0] ?? '',
      issuer: parts[1] ?? '',
      issueDate: startDate
    })),
    languages: sections.languages.flatMap(listOf).map((line) => {
      const [, name = line, proficiency = ''] =
        /^(\p{L}+)\s*(?:[-–—:(]\s*)?([^)]*)\)?$/u.exec(line) ?? [];
      return { name, proficiency };
    })
  };
}
