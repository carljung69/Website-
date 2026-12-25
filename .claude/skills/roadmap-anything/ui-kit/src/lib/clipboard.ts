/**
 * Copies text for the person to take somewhere the page cannot reach (Claude, a teammate). The
 * page is local first and has no server to send things to, so "copy" is how a request leaves it.
 * Falls back to selecting a field when the clipboard is blocked (some file:// pages and iframes).
 */
export async function copyText(
  text: string,
  field?: HTMLTextAreaElement | HTMLInputElement,
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!field) return false;
    field.focus();
    field.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}
