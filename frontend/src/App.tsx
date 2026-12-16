import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useAuth } from './context/AuthContext';
import { useDemo } from './context/DemoContext';
import { Nav } from './components/Nav';
import { DemoBanner } from './components/DemoBanner';
import { Toast } from './components/Toast';

import { BrowseView } from './views/BrowseView';
import { MySongsView } from './views/MySongsView';
import { SongView } from './views/SongView';
import { SongEditView } from './views/SongEditView';
import { SongRequestsView } from './views/SongRequestsView';
import { CorrectionView } from './views/CorrectionView';
import { AuthView } from './views/AuthView';
import { SetlistsView } from './views/SetlistsView';
import { PublicSetlistsView } from './views/PublicSetlistsView';
import { SharedSetlistView } from './views/SharedSetlistView';
import { SetlistEditView } from './views/SetlistEditView';
import { SetlistPlayView } from './views/SetlistPlayView';
import { AdminView } from './views/AdminView';
import { SettingsView } from './views/SettingsView';
import { SourceView } from './views/SourceView';
import { ToolsView } from './views/ToolsView';
import { KeyFinderView } from './views/KeyFinderView';
import { CapoCalculatorView } from './views/CapoCalculatorView';
import { TransposeView } from './views/TransposeView';
import { NashvilleView } from './views/NashvilleView';
import { RelativeKeyView } from './views/RelativeKeyView';
import { DiatonicChordsView } from './views/DiatonicChordsView';
import { api } from './lib/api';
import type { AuthConfig, Setlist } from './types';

interface Route {
  view: string;
  params: Record<string, string>;
}

// Stable hash slug <-> view name for every tool page
export const TOOL_ROUTES: Record<string, string> = {
  'key-finder': 'tools-key-finder',
  capo: 'tools-capo',
  transpose: 'tools-transpose',
  nashville: 'tools-nashville',
  'relative-keys': 'tools-relative',
  diatonic: 'tools-diatonic',
};

const TOOL_HASHES: Record<string, string> = Object.fromEntries(
  Object.entries(TOOL_ROUTES).map(([slug, view]) => [view, `#tools/${slug}`]),
);

export function parseHash(): Route {
  const hash = location.hash.slice(1); // remove #
  if (!hash) return { view: 'browse', params: {} };

  if (hash === 'my-songs') return { view: 'my-songs', params: {} };
  if (hash === 'song-requests') return { view: 'song-requests', params: {} };
  if (hash === 'source' || hash === 'about') return { view: 'source', params: {} };
  const sharedMatch = hash.match(/^setlist\/(\d+)\/shared$/);
  if (sharedMatch) return { view: 'setlist-shared', params: { id: sharedMatch[1] } };

  // #tools and #tools/<slug>; unknown tool slugs fall back to the launcher
  if (hash === 'tools') return { view: 'tools', params: {} };
  if (hash.startsWith('tools/')) {
    const view = TOOL_ROUTES[hash.slice('tools/'.length)];
    return { view: view || 'tools', params: {} };
  }

  // #song/42
  const songMatch = hash.match(/^song\/(\d+)$/);
  if (songMatch) return { view: 'song-view', params: { id: songMatch[1] } };

  // #setlist/42/play or #setlist/local_123/play
  const playMatch = hash.match(/^setlist\/(local_\w+|\d+)\/play(?:\/(\d+))?$/);
  if (playMatch) {
    return {
      view: 'setlist-play',
      params: {
        id: playMatch[1],
        ...(playMatch[1].startsWith('local_') ? { local: '1' } : {}),
        ...(playMatch[2] ? { index: playMatch[2] } : {}),
      },
    };
  }

  // #setlist/42 or #setlist/local_123
  const setlistMatch = hash.match(/^setlist\/(local_\w+|\d+)$/);
  if (setlistMatch) {
    return {
      view: 'setlist-edit',
      params: {
        id: setlistMatch[1],
      },
    };
  }

  return { view: 'browse', params: {} };
}

export function getSongLibraryPreviewVariant(search: string, development: boolean): 'clean' | 'premium' | null {
  if (!development) return null;
  const requestedPreview = new URLSearchParams(search).get('preview');
  if (requestedPreview === 'song-library-premium') return 'premium';
  if (requestedPreview === 'song-library') return 'clean';
  return null;
}

export function getAuthSuccessView(
  previewVariant: ReturnType<typeof getSongLibraryPreviewVariant>,
  routeView?: string,
): 'browse' | 'my-songs' | 'song-requests' {
  if (routeView === 'song-requests') return 'song-requests';
  return previewVariant || routeView === 'my-songs' ? 'my-songs' : 'browse';
}

export function App() {
  const reducedMotion = useReducedMotion();
  const { user, isAdmin } = useAuth();
  const { setDemoMode } = useDemo();
  const songLibraryPreviewVariant = getSongLibraryPreviewVariant(window.location.search, import.meta.env.DEV);
  const isSongLibraryPreview = songLibraryPreviewVariant !== null;
  const [route, setRoute] = useState<Route>(() =>
    isSongLibraryPreview ? { view: 'my-songs', params: {} } : parseHash(),
  );
  const authSuccessView = getAuthSuccessView(songLibraryPreviewVariant, route.view);
  const [animClass, setAnimClass] = useState('');
  const editorLeaveGuard = useRef<(() => boolean) | null>(null);
  const registerEditorLeaveGuard = useCallback((guard: (() => boolean) | null) => {
    editorLeaveGuard.current = guard;
  }, []);

  useEffect(() => {
    if (songLibraryPreviewVariant !== 'premium') return;
    // Keep the old preview link as a compatibility entry, then normalize it to
    // the ordinary My Songs route so it no longer behaves like a preview gate.
    const search = new URLSearchParams(window.location.search);
    search.delete('preview');
    const query = search.toString();
    history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}#my-songs`);
  }, [songLibraryPreviewVariant]);

  useEffect(() => {
    api<AuthConfig>('GET', '/api/auth/config')
      .then((cfg) => {
        if (cfg.demoMode) setDemoMode(true);
      })
      .catch(() => {});
  }, [setDemoMode]);

  // Auto-scroll to top when any overlay appears
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node instanceof HTMLElement && node.hasAttribute('data-overlay')) {
            window.scrollTo(0, 0);
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // Listen for hash changes
  useEffect(() => {
    const onHashChange = (event: HashChangeEvent) => {
      if (editorLeaveGuard.current && !editorLeaveGuard.current()) {
        // Keep the rejected destination intact for the next Back.
        history.pushState(null, '', event.oldURL);
        return;
      }
      const newRoute = parseHash();
      // A legacy preview URL keeps an empty hash on the library until navigation
      // removes that query; the normal root remains Browse.
      const resolved = isSongLibraryPreview && newRoute.view === 'browse' ? { view: 'my-songs', params: {} } : newRoute;
      setRoute((prev) => {
        const isSameView = prev.view === resolved.view;
        const isSameParams =
          Object.keys(prev.params).length === Object.keys(resolved.params).length &&
          Object.keys(prev.params).every((k) => prev.params[k] === resolved.params[k]);

        return isSameView && isSameParams ? prev : resolved;
      });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isSongLibraryPreview]);

  const navigate = useCallback(
    (view: string, params: Record<string, string> = {}) => {
      if (editorLeaveGuard.current && !editorLeaveGuard.current()) return;
      // A programmatic transition is already approved; its hashchange must not prompt again.
      editorLeaveGuard.current = null;
      const currentSearch = new URLSearchParams(location.search);
      const requestedPreview = currentSearch.get('preview');
      if (requestedPreview === 'song-library' || requestedPreview === 'song-library-premium') {
        currentSearch.delete('preview');
        const query = currentSearch.toString();
        history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
      }

      // Trigger animation
      setAnimClass('');
      requestAnimationFrame(() => {
        setRoute({ view, params });
        setAnimClass('view-enter');
      });

      // Update hash for deep-linkable views
      if (view === 'song-view' && params.id) location.hash = `#song/${params.id}`;
      else if (view === 'tools') location.hash = '#tools';
      else if (TOOL_HASHES[view]) location.hash = TOOL_HASHES[view];
      else if (view === 'setlist-shared' && params.id) {
        location.hash = `#setlist/${params.id}/shared`;
      } else if (view === 'setlist-edit' && params.id) {
        location.hash = `#setlist/${params.id}`;
      } else if (view === 'setlist-play' && params.id) {
        let h = `#setlist/${params.id}/play`;
        if (params.index !== undefined) h += `/${params.index}`;
        location.hash = h;
      } else if (view === 'my-songs' || view === 'song-requests' || view === 'source') {
        history.replaceState(null, '', `${location.pathname}${location.search}#${view}`);
      } else if (['browse', 'setlists', 'admin', 'settings', 'auth', 'public-setlists'].includes(view)) {
        // Use replaceState to clear hash without triggering hashchange (which would race with the rAF setRoute above)
        history.replaceState(null, '', location.pathname + location.search);
      }
    },
    [setAnimClass, setRoute],
  );

  if (!user) {
    return (
      <>
        <main id="app">
          {route.view === 'source' ? (
            <SourceView navigate={navigate} />
          ) : (
            <AuthView
              navigate={route.view === 'setlist-shared' ? () => navigate(route.view, route.params) : navigate}
              successView={authSuccessView}
            />
          )}
        </main>
        <Toast />
      </>
    );
  }

  const renderView = () => {
    const { view, params } = route;

    switch (view) {
      case 'browse':
        return <BrowseView navigate={navigate} />;
      case 'my-songs':
        return user ? (
          <MySongsView
            navigate={navigate}
            compactPreview={songLibraryPreviewVariant === 'clean'}
            previewVariant={songLibraryPreviewVariant || 'premium'}
          />
        ) : (
          <BrowseView navigate={navigate} />
        );
      case 'song-view':
        return params.id ? (
          <SongView songId={parseInt(params.id)} navigate={navigate} />
        ) : (
          <BrowseView navigate={navigate} />
        );
      case 'song-edit':
        if (!params.id && !isAdmin) return <SongRequestsView navigate={navigate} />;
        return (
          <SongEditView
            key={params.id || 'new'}
            songId={params.id ? parseInt(params.id) : undefined}
            navigate={navigate}
            registerLeaveGuard={registerEditorLeaveGuard}
          />
        );
      case 'song-requests':
        return <SongRequestsView key={user.id} navigate={navigate} />;
      case 'correction':
        return params.id ? (
          <CorrectionView songId={parseInt(params.id)} navigate={navigate} />
        ) : (
          <BrowseView navigate={navigate} />
        );
      case 'auth':
        return <AuthView navigate={navigate} successView={authSuccessView} />;
      case 'setlists':
        return <SetlistsView navigate={navigate} />;
      case 'public-setlists':
        return <PublicSetlistsView navigate={navigate} />;
      case 'setlist-shared':
        return (
          <SharedSetlistView
            key={params.id}
            setlistId={params.id}
            onBack={() => navigate('public-setlists')}
            onOpenPlayer={(index) => navigate('setlist-play', { id: params.id, index: String(index) })}
          />
        );
      case 'setlist-edit':
        return params.id ? (
          <SetlistEditView
            setlistId={params.id.startsWith('local_') ? params.id : parseInt(params.id)}
            navigate={navigate}
          />
        ) : (
          <SetlistsView navigate={navigate} />
        );
      case 'setlist-play': {
        if (params._setlist) {
          // Local setlist play with pre-loaded data
          try {
            const sl = JSON.parse(params._setlist) as Setlist;
            const initialIdx = params.index ? parseInt(params.index) : undefined;
            return (
              <SetlistPlayView
                setlistId={sl.id}
                isLocal
                initialSetlist={sl}
                initialIndex={initialIdx}
                navigate={navigate}
              />
            );
          } catch {
            /* fall through */
          }
        }
        const initialIdx = params.index ? parseInt(params.index) : undefined;
        return params.id ? (
          <SetlistPlayView
            setlistId={params.id.startsWith('local_') ? params.id : parseInt(params.id)}
            isLocal={!!params.local || params.id.startsWith('local_')}
            initialIndex={initialIdx}
            navigate={navigate}
          />
        ) : (
          <SetlistsView navigate={navigate} />
        );
      }
      case 'admin':
        return <AdminView navigate={navigate} />;
      case 'settings':
        if (isAdmin) return <SettingsView />;
        return user ? <MySongsView navigate={navigate} /> : <BrowseView navigate={navigate} />;
      case 'source':
        return <SourceView navigate={navigate} />;
      case 'tools':
        return <ToolsView navigate={navigate} />;
      case 'tools-key-finder':
        return <KeyFinderView navigate={navigate} />;
      case 'tools-capo':
        return <CapoCalculatorView navigate={navigate} />;
      case 'tools-transpose':
        return <TransposeView navigate={navigate} />;
      case 'tools-nashville':
        return <NashvilleView navigate={navigate} />;
      case 'tools-relative':
        return <RelativeKeyView navigate={navigate} />;
      case 'tools-diatonic':
        return <DiatonicChordsView navigate={navigate} />;
      default:
        return <BrowseView navigate={navigate} />;
    }
  };

  return (
    <>
      <a
        className="studio-skip-link"
        href="#app"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('app')?.focus();
        }}
      >
        Skip to content
      </a>
      <DemoBanner />
      {route.view !== 'setlist-play' && (
        <Nav view={route.view} navigate={navigate} canSignOut={() => editorLeaveGuard.current?.() ?? true} />
      )}
      <motion.main
        key={`${route.view}:${route.params.id ?? ''}`}
        id="app"
        tabIndex={-1}
        data-design="studio"
        className={`${animClass}${route.view !== 'setlist-play' ? ' app-with-nav' : ''}`.trim()}
        initial={
          reducedMotion ||
          route.view === 'setlist-play' ||
          route.view === 'song-view' ||
          (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 959px)').matches)
            ? false
            : { opacity: 0, y: 8 }
        }
        animate={route.view === 'song-view' ? { opacity: 1 } : { opacity: 1, y: 0 }}
        transition={
          reducedMotion || route.view === 'setlist-play' ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }
        }
      >
        {renderView()}
      </motion.main>
      <Toast />
    </>
  );
}
