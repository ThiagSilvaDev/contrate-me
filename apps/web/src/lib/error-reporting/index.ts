/**
 * Reports uncaught errors when the build has a collector address (`VITE_FARO_URL`).
 * Without one, nothing is downloaded or sent.
 */
export async function startErrorReporting(
  url: string | undefined = import.meta.env.VITE_FARO_URL
): Promise<void> {
  if (!url) return;
  try {
    const { startFaro } = await import('./faro.js');
    startFaro(url, import.meta.env.MODE);
  } catch {
    // The app works the same without error reports.
  }
}
