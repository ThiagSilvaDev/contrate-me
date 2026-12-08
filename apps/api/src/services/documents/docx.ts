import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { load } from 'cheerio';
import {
  formatPeriod,
  normalizeSectionOrder,
  RESUME_SECTION_LABELS,
  type DensityPreset,
  type ResumeSectionKey,
  type TailoredResumeData
} from '@contrate-me/shared';

const wordNamespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationshipNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

type ParagraphStyle =
  | 'Normal'
  | 'ResumeName'
  | 'Contact'
  | 'Heading1'
  | 'Heading2'
  | 'ExperienceSubtitle'
  | 'Bullet';

function escapeText(value: string): string {
  return Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0)!;
      return (
        char === '\n' ||
        char === '\t' ||
        (code >= 0x20 && code <= 0xd7ff) ||
        (code >= 0xe000 && code <= 0xfffd) ||
        code >= 0x10000
      );
    })
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function paragraph(value: string, style: ParagraphStyle = 'Normal'): string {
  const text = value.trim();
  if (!text) return '';
  const content = text
    .split(/\r?\n/)
    .map((line) => `<w:t xml:space="preserve">${escapeText(line.replaceAll('\t', ' '))}</w:t>`)
    .join('<w:br/>');
  const numbering =
    style === 'Bullet' ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '';
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${numbering}</w:pPr><w:r>${content}</w:r></w:p>`;
}

function join(values: string[], separator = ' | '): string {
  return values
    .map((value) => value.trim())
    .filter(Boolean)
    .join(separator);
}

function sectionContent(data: TailoredResumeData): Record<ResumeSectionKey, string> {
  const period = (entry: { startDate: string; endDate: string; isCurrent?: boolean }) =>
    formatPeriod(entry.startDate, entry.endDate, { isCurrent: entry.isCurrent });
  const bullets = (items: string[]) => items.map((item) => paragraph(item, 'Bullet')).join('');
  return {
    summary: paragraph(data.profile.summary),
    experiences: data.experiences
      .map(
        (entry) =>
          paragraph(join([entry.role, entry.company]), 'Heading2') +
          paragraph(entry.subtitle ?? '', 'ExperienceSubtitle') +
          paragraph(join([period(entry), entry.location])) +
          bullets(entry.bullets)
      )
      .join(''),
    projects: data.projects
      .map(
        (entry) =>
          paragraph(entry.name, 'Heading2') +
          paragraph(join([entry.roleOrContext, period(entry)])) +
          paragraph(entry.techStack.join(', ')) +
          paragraph(join([...new Set([entry.url, entry.repoUrl])])) +
          bullets(entry.bullets)
      )
      .join(''),
    skills: [
      ...data.skillCategories.map((entry) => join([entry.name, entry.skills.join(', ')], ': ')),
      data.languages.length
        ? `Idiomas: ${data.languages.map((entry) => join([entry.name, entry.proficiency], ' – ')).join(', ')}`
        : ''
    ]
      .map((line) => paragraph(line))
      .join(''),
    educations: data.educations
      .map(
        (entry) =>
          paragraph(join([entry.degree, entry.fieldOfStudy], ' – '), 'Heading2') +
          paragraph(join([entry.institution, period(entry)]))
      )
      .join(''),
    certifications: data.certifications
      .map(
        (entry) =>
          paragraph(entry.name, 'Heading2') +
          paragraph(join([entry.issuer, entry.issueDate, entry.url]))
      )
      .join('')
  };
}

function stylesXml(compact: boolean): string {
  const style = (
    id: ParagraphStyle,
    name: string,
    size: number,
    options: {
      before?: number;
      after?: number;
      bold?: boolean;
      italic?: boolean;
      heading?: number;
    } = {}
  ) => {
    const heading = options.heading;
    const paragraphs = `<w:spacing w:before="${options.before ?? 0}" w:after="${options.after ?? (compact ? 24 : 48)}" w:line="240" w:lineRule="auto"/>`;
    return `<w:style w:type="paragraph" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:pPr>${options.bold ? '<w:keepNext/>' : ''}${paragraphs}${heading === undefined ? '' : `<w:outlineLvl w:val="${heading}"/>`}</w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${options.bold ? '<w:b/>' : ''}${options.italic ? '<w:i/>' : ''}<w:color w:val="17212B"/><w:sz w:val="${size}"/><w:lang w:val="pt-BR"/></w:rPr></w:style>`;
  };
  const bodySize = compact ? 20 : 22;
  return `<w:styles xmlns:w="${wordNamespace}">${[
    style('Normal', 'Normal', bodySize),
    style('ResumeName', 'Resume Name', compact ? 34 : 38, { bold: true }),
    style('Contact', 'Contact', bodySize - 2),
    style('Heading1', 'heading 1', bodySize + 4, {
      bold: true,
      heading: 0,
      before: compact ? 100 : 160
    }),
    style('Heading2', 'heading 2', bodySize, { bold: true, heading: 1, before: compact ? 50 : 90 }),
    style('ExperienceSubtitle', 'Experience Subtitle', bodySize, { italic: true }),
    style('Bullet', 'Resume Bullet', bodySize)
  ].join('')}</w:styles>`;
}

const numberingXml = `<w:numbering xmlns:w="${wordNamespace}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="240"/></w:tabs><w:ind w:left="240" w:hanging="220"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

function relationships(entries: Record<string, string>): string {
  return `<Relationships xmlns="${packageRelationshipNamespace}">${Object.entries(entries)
    .map(
      ([type, target], index) =>
        `<Relationship Id="rId${index + 1}" Type="${relationshipNamespace}/${type}" Target="${target}"/>`
    )
    .join('')}</Relationships>`;
}

const contentTypes = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`;

export function renderResumeDocx(
  data: TailoredResumeData,
  density: DensityPreset,
  order: ResumeSectionKey[]
): Buffer {
  const { profile } = data;
  const compact = density === 'compact';
  const margin = compact ? 810 : 1080;
  const section = sectionContent(data);
  const contacts = join([profile.email, profile.phone, profile.location]);
  const links = join([profile.linkedinUrl, profile.githubUrl, profile.portfolioUrl]);
  const body =
    paragraph(profile.fullName, 'ResumeName') +
    paragraph(profile.headline) +
    paragraph(contacts, 'Contact') +
    paragraph(links, 'Contact') +
    normalizeSectionOrder(order)
      .map((key) =>
        section[key] ? paragraph(RESUME_SECTION_LABELS[key], 'Heading1') + section[key] : ''
      )
      .join('');
  const document = `<w:document xmlns:w="${wordNamespace}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const parts = {
    '[Content_Types].xml': contentTypes,
    '_rels/.rels': relationships({ officeDocument: 'word/document.xml' }),
    'word/_rels/document.xml.rels': relationships({
      styles: 'styles.xml',
      numbering: 'numbering.xml'
    }),
    'word/document.xml': document,
    'word/styles.xml': stylesXml(compact),
    'word/numbering.xml': numberingXml
  };
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(parts).map(([name, content]) => [name, strToU8(xmlHeader + content)])
      )
    )
  );
}

export function extractResumeDocxText(docx: Buffer): string {
  const parts = unzipSync(docx, { filter: ({ name }) => name === 'word/document.xml' });
  const $ = load(strFromU8(parts['word/document.xml']), { xml: true });
  return $('w\\:body > w\\:p')
    .toArray()
    .map((block) =>
      $(block)
        .find('w\\:t, w\\:br')
        .toArray()
        .map((node) => (node.tagName === 'w:br' ? '\n' : $(node).text()))
        .join('')
    )
    .filter(Boolean)
    .join('\n');
}
