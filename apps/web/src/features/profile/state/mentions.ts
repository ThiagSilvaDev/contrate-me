import { normalizeLookupKey, type FullProfile } from '@vitfolio/shared';

/** Every text in the profile, whatever the record it belongs to. */
function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [normalizeLookupKey(value)];
  return value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [];
}

/**
 * Whether the profile names a job requirement in the same words. It says that the person wrote
 * about it, not that it is proven: that is for the diagnosis of each job.
 */
export function profileMentions(profile: FullProfile | null, requirement: string): boolean {
  const key = normalizeLookupKey(requirement);
  if (!profile || !key) return false;
  // A longer name is another thing: "Java" in "JavaScript", "C" in "C++" or "R" in "R$ 2 mil".
  const name = new RegExp(
    `(?<![\\p{L}\\p{N}])${key.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}(?![\\p{L}\\p{N}+#$])`,
    'u'
  );
  return textsIn(profile).some((text) => name.test(text));
}
