/**
 * A GET to one of this app's JSON routes, for the assistant's readers.
 *
 * Never throws: a network failure is status 0, and a body that is not JSON is
 * null data. Callers decide what a status means for them.
 */
export async function fetchJson<T>(url: string): Promise<{ status: number; data: T | null }> {
  try {
    const response = await fetch(url, { headers: { accept: "application/json" } });
    const data = (await response.json().catch(() => null)) as T | null;
    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  }
}
