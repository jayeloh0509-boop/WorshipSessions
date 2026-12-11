import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from './useApi';
import { getSessionItem, setSessionItem } from '../lib/storage';

import type { SongListItem } from '../types';

export type SongCollection = 'all' | 'popular' | 'favorites' | 'recent';
type Request = { q: string; language: string; page: number; collection: SongCollection; saved?: number[] };
type Result = { songs: SongListItem[]; total: number; page: number; totalPages: number };
export const SONG_PAGE_SIZE = 20;

export function useSharedSongs() {
  const api = useApi();
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [applied, setApplied] = useState({ q: '', language: '' });
  const sequence = useRef(0);
  const latest = useRef<Request | null>(null);

  const load = useCallback(async (request: Request) => {
    const id = ++sequence.current;
    latest.current = request;
    setStatus('loading');
    const { q, language, page, collection } = request;
    const fetchPage = (target: number, limit: number) => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (language) params.set('language', language);
      params.set('page', String(target));
      params.set('limit', String(limit));
      return api<Result>('GET', `/api/songs/public?${params.toString()}`);
    };
    try {
      let next: Result;
      if (collection === 'popular') {
        const { songs } = await api<{ songs: SongListItem[] }>('GET', '/api/songs/popular');
        next = { songs, total: songs.length, page: 1, totalPages: 1 };
      } else if (collection === 'all') {
        next = await fetchPage(page, SONG_PAGE_SIZE);
      } else {
        const remaining = new Set(request.saved);
        const found: SongListItem[] = [];
        const collect = (data: Result) => {
          for (const song of data.songs) if (remaining.delete(song.id)) found.push(song);
        };
        if (remaining.size) {
          const first = await fetchPage(1, 100);
          collect(first);
          for (let p = 2; remaining.size && p <= first.totalPages; p += 4) {
            if (id !== sequence.current) return;
            const batch = await Promise.all(Array.from({ length: Math.min(4, first.totalPages - p + 1) }, (_, i) => fetchPage(p + i, 100)));
            batch.forEach(collect);
          }
        }
        next = { songs: found, total: found.length, page: 1, totalPages: 1 };
      }
      if (id !== sequence.current) return;
      setResult(next);
      setApplied({ q, language });
      setStatus('ready');
      if (collection !== 'popular') {
        setSessionItem('cv_browse_query', q);
        setSessionItem('cv_browse_lang', language);
      }
      if (collection === 'all') setSessionItem('cv_browse_page', String(next.page));
    } catch {
      if (id === sequence.current) setStatus('error');
    }
  }, [api]);

  useEffect(() => {
    const savedPage = Number(getSessionItem('cv_browse_page'));
    void load(latest.current ?? {
      q: getSessionItem('cv_browse_query') || '',
      language: getSessionItem('cv_browse_lang') || '',
      page: Number.isSafeInteger(savedPage) && savedPage > 0 ? savedPage : 1,
      collection: 'all',
    });
    return () => { sequence.current += 1; };
  }, [load]);

  const retry = () => {
    if (latest.current) void load(latest.current);
  };
  return { result, applied, status, load, retry };
}
