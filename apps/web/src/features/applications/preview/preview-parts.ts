/** Parts of the page a person can point at: a record by its ID, or a section by its name. */
export interface PreviewParts {
  ids: ReadonlySet<string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}
