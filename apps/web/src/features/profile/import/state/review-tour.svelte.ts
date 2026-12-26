import { itemTitle, SECTION_TEXT } from '../review/review-sections.js';
import type { CvImport } from './cv-import.svelte.js';
import type { ImportReview, ReviewSection } from './import-review.js';

/** What the person checks at a time: the basic data, one job or project, or a whole section. */
export interface ReviewPart {
  /** Also the ID of the part on the page (`PreviewParts`). */
  id: string;
  label: string;
  section: 'basics' | ReviewSection;
  /** The item of the section, when the part is only one of them. */
  itemKey?: string;
}

/** Long enough to be a part each. */
const SPLIT_SECTIONS = ['experiences', 'projects'] as const;
const WHOLE_SECTIONS = ['skillCategories', 'educations', 'certifications', 'languages'] as const;

export function reviewParts(review: ImportReview): ReviewPart[] {
  return [
    ...(review.basics.length
      ? [{ id: 'basics', label: 'Seus dados', section: 'basics' } as const]
      : []),
    ...SPLIT_SECTIONS.flatMap((section) =>
      review[section].map((item) => ({
        id: item.key,
        label: ('company' in item && item.company.trim()) || itemTitle(section, item),
        section,
        itemKey: item.key
      }))
    ),
    ...WHOLE_SECTIONS.filter((section) => review[section].length).map((section) => ({
      id: section,
      label: SECTION_TEXT[section].title,
      section
    }))
  ];
}

/** Walks the review of an import one part at a time, in any order. */
export class ReviewTour {
  #currentId = $state<string | null>(null);
  #checked = $state.raw<readonly string[]>([]);

  readonly parts = $derived.by(() => (this.flow.review ? reviewParts(this.flow.review) : []));
  readonly current = $derived.by(
    () => this.parts.find(({ id }) => id === this.#currentId) ?? this.parts[0] ?? null
  );
  readonly checkedCount = $derived(
    this.parts.filter(({ id }) => this.#checked.includes(id)).length
  );
  /** Whether confirming the current part leaves nothing else to check. */
  readonly isLast = $derived(
    this.parts.every(({ id }) => id === this.current?.id || this.#checked.includes(id))
  );

  constructor(private readonly flow: CvImport) {}

  isChecked(id: string): boolean {
    return this.#checked.includes(id);
  }

  hasError(part: ReviewPart): boolean {
    return this.#errorKeys(part).length > 0;
  }

  /** Starts again, for another CV. */
  restart(): void {
    this.#currentId = null;
    this.#checked = [];
  }

  open(id: string): void {
    this.#currentId = id;
  }

  /** Opens the part that has the field an error is about. */
  openFor(errorKey: string): void {
    const part = this.parts.find((candidate) => this.#has(candidate, errorKey));
    if (part) this.open(part.id);
  }

  /** The current part is right: goes to the next one to check. False when it has an error. */
  confirm(): boolean {
    const { current } = this;
    if (!current) return true;
    if (!this.flow.check((key) => this.#has(current, key))) return false;
    this.#checked = [...this.#checked, current.id];
    const position = this.parts.indexOf(current);
    const next = [...this.parts.slice(position + 1), ...this.parts.slice(0, position)].find(
      ({ id }) => !this.#checked.includes(id)
    );
    if (next) this.open(next.id);
    return true;
  }

  #errorKeys(part: ReviewPart): string[] {
    return Object.keys(this.flow.errors).filter((key) => this.#has(part, key));
  }

  /** Error keys start with the key of an item: `experiences-0.role`, `basics-email.value`. */
  #has({ section, itemKey }: ReviewPart, errorKey: string): boolean {
    const item = errorKey.split('.')[0]!;
    return itemKey ? item === itemKey : item.startsWith(`${section}-`);
  }
}
