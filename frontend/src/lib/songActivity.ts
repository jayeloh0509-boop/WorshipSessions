type Activity = 'favorites' | 'recent_songs';

const keyFor = (activity: Activity, scope: string) => `cv_${activity}:${scope}`;

export function readSongActivity(activity: Activity, scope: string): number[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyFor(activity, scope)) ?? '[]');
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((id): id is number => Number.isSafeInteger(id) && id > 0))]
      : [];
  } catch {
    return [];
  }
}

export function writeSongActivity(activity: Activity, scope: string, ids: number[]) {
  try {
    localStorage.setItem(keyFor(activity, scope), JSON.stringify(ids));
  } catch {
    // Browsers may disable persistent storage.
  }
}

export function recordSongOpened(scope: string, id: number): number[] {
  const next = [id, ...readSongActivity('recent_songs', scope).filter((value) => value !== id)].slice(0, 12);
  writeSongActivity('recent_songs', scope, next);
  return next;
}
