import React from 'react';
import type { Kind } from './types';

export type Route =
  | { name: 'title'; kind: Kind; id: number }
  | {
      name: 'watch';
      kind: Kind;
      id: number;
      title: string;
      poster: string | null;
      backdrop?: string | null;
      season?: number;
      episode?: number;
      episodeName?: string;
    };

export type TabId = 'home' | 'browse' | 'movies' | 'shows' | 'anime' | 'search' | 'list' | 'settings';

type Nav = {
  open: (r: Route) => void;
  /** Swap the top screen (e.g. next episode) without growing the back stack. */
  replace: (r: Route) => void;
  back: () => void;
  /** Bumps whenever a screen is closed, so lists that show saved data can refresh. */
  refreshToken: number;
};

export const NavContext = React.createContext<Nav>({
  open: () => {},
  replace: () => {},
  back: () => {},
  refreshToken: 0,
});
export const useNav = () => React.useContext(NavContext);

// ---- Back button: screens register a handler; priority ones (like the cursor) run first, then the newest screen.
type Handler = () => boolean;
const interceptors: Handler[] = [];
const priority: Handler[] = [];

export function useBackHandler(handler: Handler, isPriority = false) {
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    const fn: Handler = () => ref.current();
    const list = isPriority ? priority : interceptors;
    list.push(fn);
    return () => {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }, [isPriority]);
}

/** Used by the app shell: true if some screen handled the Back press. */
export function runBackInterceptors(): boolean {
  for (let i = priority.length - 1; i >= 0; i--) if (priority[i]()) return true;
  for (let i = interceptors.length - 1; i >= 0; i--) if (interceptors[i]()) return true;
  return false;
}
