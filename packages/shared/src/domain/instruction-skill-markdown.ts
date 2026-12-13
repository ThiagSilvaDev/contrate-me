import type {
  InstructionSkillWarning,
  InstructionSkillWarningCode
} from '../schemas/instruction-skills.js';
import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH,
  MAX_INSTRUCTION_SKILL_NAME_LENGTH
} from './constants.js';

export interface ParsedInstructionSkillMarkdown {
  name: string;
  description: string;
  /** Markdown after the frontmatter, unchanged apart from line endings and outer blank lines. */
  body: string;
  warnings: InstructionSkillWarning[];
}

export type InstructionSkillMarkdownParseResult =
  | { ok: true; skill: ParsedInstructionSkillMarkdown }
  | { ok: false; error: string };

export const INSTRUCTION_SKILL_WARNING_MESSAGES: Record<InstructionSkillWarningCode, string> = {
  tools:
    'O cabeçalho define ferramentas (allowed-tools/tools). O Contrate-me não executa ferramentas, então essa parte será ignorada.',
  'relative-links':
    'A skill tem links para arquivos locais. Só o texto é importado, então esses arquivos não serão lidos.',
  'bundled-files':
    'A skill cita as pastas scripts/, references/ ou assets/. Arquivos anexos não são importados e serão ignorados.',
  'code-blocks':
    'A skill tem blocos de código bash, sh ou python. O Contrate-me não executa código, então eles valem só como texto.',
  'name-truncated': `O nome foi cortado para ${MAX_INSTRUCTION_SKILL_NAME_LENGTH} caracteres.`,
  'description-truncated': `A descrição foi cortada para ${MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH} caracteres.`
};

const FENCE_LINE = /^---[ \t]*$/;
const KEY_LINE = /^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/;
const CODE_FENCE = /^[ \t]*(?:`{3,}|~{3,})/;
const RELATIVE_LINK = /\]\((?![a-z][a-z0-9+.-]*:|#)[^)\s]+\)/i;
const BUNDLED_FOLDER = /(?<![\w/-])(?:\.{1,2}\/)?(?:scripts|references|assets)\//i;
const EXECUTABLE_CODE_BLOCK = /^[ \t]*(?:`{3,}|~{3,})[ \t]*(?:bash|sh|python3?)(?![\w-])/im;

/**
 * Parses a SKILL.md file without a YAML dependency. Only flat `key: value` frontmatter is read
 * (plus quoted values and `|`/`>` blocks); `name` and `description` are kept, `allowed-tools`
 * and `tools` only raise warnings. Pure, so the web preview and the API validation agree.
 */
export function parseInstructionSkillMarkdown(
  content: string,
  fileName?: string
): InstructionSkillMarkdownParseResult {
  if (content.length > MAX_INSTRUCTION_SKILL_CONTENT_LENGTH) {
    return {
      ok: false,
      error: `A skill tem ${content.length.toLocaleString('pt-BR')} caracteres. O limite é ${MAX_INSTRUCTION_SKILL_CONTENT_LENGTH.toLocaleString('pt-BR')}.`
    };
  }

  const lines = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  let fields = new Map<string, string>();
  let bodyLines = lines;

  if (FENCE_LINE.test(lines[0] ?? '')) {
    const end = lines.findIndex((line, index) => index > 0 && FENCE_LINE.test(line));
    if (end === -1) {
      return {
        ok: false,
        error: 'O cabeçalho (frontmatter) começa com "---", mas não tem a linha "---" que o fecha.'
      };
    }
    fields = parseFrontmatter(lines.slice(1, end));
    bodyLines = lines.slice(end + 1);
  }

  const body = bodyLines
    .join('\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();
  if (body.trim() === '') {
    return { ok: false, error: 'A skill está vazia: escreva as instruções abaixo do cabeçalho.' };
  }

  const warnings: InstructionSkillWarningCode[] = [];
  let name = fields.get('name') || nameFromFileName(fileName) || firstHeading(bodyLines);
  if (!name) {
    return {
      ok: false,
      error:
        'Informe um nome para a skill: use "name" no cabeçalho, um título "# ..." ou o nome do arquivo.'
    };
  }
  if (name.length > MAX_INSTRUCTION_SKILL_NAME_LENGTH) {
    name = name.slice(0, MAX_INSTRUCTION_SKILL_NAME_LENGTH).trimEnd();
    warnings.push('name-truncated');
  }

  let description = fields.get('description') ?? '';
  if (description.length > MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH) {
    description = description.slice(0, MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH).trimEnd();
    warnings.push('description-truncated');
  }

  if (fields.has('allowed-tools') || fields.has('tools')) warnings.push('tools');
  if (RELATIVE_LINK.test(body)) warnings.push('relative-links');
  if (BUNDLED_FOLDER.test(body)) warnings.push('bundled-files');
  if (EXECUTABLE_CODE_BLOCK.test(body)) warnings.push('code-blocks');

  return {
    ok: true,
    skill: {
      name,
      description,
      body,
      warnings: warnings.map((code) => ({
        code,
        message: INSTRUCTION_SKILL_WARNING_MESSAGES[code]
      }))
    }
  };
}

function parseFrontmatter(lines: string[]): Map<string, string> {
  const fields = new Map<string, string>();
  let index = 0;
  while (index < lines.length) {
    const match = KEY_LINE.exec(lines[index]!);
    index += 1;
    if (!match) continue;

    // Indented or blank lines after a key belong to it (block scalars, folded text, lists).
    const continuation: string[] = [];
    while (index < lines.length && /^(?:[ \t]+.*|[ \t]*)$/.test(lines[index]!)) {
      continuation.push(lines[index]!.trim());
      index += 1;
    }

    const raw = match[2]!.trim();
    let value: string;
    if (/^\|[+-]?$/.test(raw)) value = continuation.join('\n');
    else if (/^>[+-]?$/.test(raw) || raw === '') value = continuation.filter(Boolean).join(' ');
    else value = [unquote(raw), ...continuation.filter(Boolean)].join(' ');
    fields.set(match[1]!.toLowerCase(), value.trim());
  }
  return fields;
}

function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function nameFromFileName(fileName: string | undefined): string {
  const stem = (fileName ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.(?:md|markdown)$/i, '')
    .trim();
  // Every skill file is called SKILL.md, so that stem says nothing; fall back to the heading.
  return /^skill$/i.test(stem) ? '' : stem;
}

function firstHeading(lines: string[]): string {
  let inCode = false;
  for (const line of lines) {
    if (CODE_FENCE.test(line)) inCode = !inCode;
    else if (!inCode) {
      const match = /^#[ \t]+(.+?)[ \t#]*$/.exec(line);
      if (match) return match[1]!.trim();
    }
  }
  return '';
}
