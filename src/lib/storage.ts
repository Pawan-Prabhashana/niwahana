/**
 * Storage on this device. Some browsers and privacy settings block it, or it can be full.
 * Then values are kept in memory, so the site still works for this visit.
 */
const memory = new Map<string, string>();
export const storage = {
  getItem(k: string): string | null {
    try {
      return localStorage.getItem(k) ?? memory.get(k) ?? null;
    } catch {
      return memory.get(k) ?? null;
    }
  },
  setItem(k: string, v: string) {
    memory.set(k, v);
    try {
      localStorage.setItem(k, v);
    } catch { /* kept in memory above */ }
  },
  removeItem(k: string) {
    memory.delete(k);
    try {
      localStorage.removeItem(k);
    } catch { /* nothing was stored */ }
  },
};
