/** Only alive during the browser's synchronous clipboard command. */
export function copyRichChatAnswer(entries: readonly (readonly [string, string])[]): boolean {
  let handled = false;
  const onCopy = (event: ClipboardEvent) => {
    const clipboard = event.clipboardData;

    if (!clipboard) return;
    try {
      for (const [type, value] of entries) clipboard.setData(type, value);
      event.preventDefault();
      handled = true;
    } catch {
      handled = false;
    }
  };

  document.addEventListener('copy', onCopy, { once: true });
  try {
    return document.execCommand('copy') && handled;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', onCopy);
  }
}

export async function copyPlainChatAnswer(answer: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(answer);
    return true;
  } catch {
    return false;
  }
}
