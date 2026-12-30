export const DOCUMENTS_TUTORIAL_VERSION = 'v1';

export function getTutorialStorageKey(userId: string): string {
  return `zona_docs_tutorial_${DOCUMENTS_TUTORIAL_VERSION}_${userId || 'anon'}`;
}

export function hasCompletedDocumentsTutorial(userId: string): boolean {
  try {
    return localStorage.getItem(getTutorialStorageKey(userId)) === 'done';
  } catch {
    return false;
  }
}

export function markDocumentsTutorialCompleted(userId: string): void {
  try {
    localStorage.setItem(getTutorialStorageKey(userId), 'done');
  } catch {
    // ignore storage errors
  }
}
