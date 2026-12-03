import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { StageMark } from '../../src/components/StageMark';
import { formatIntegerScore } from '../../src/lib/format';
import { normalizeConfidence, type SurfaceTheme } from '../../src/lib/score';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadSubjects,
  requestSubjectsRefresh,
  saveSettings,
  subscribeStorageChanges,
} from '../../src/lib/storage';
import { BUNDLED_SUBJECTS } from '../../src/lib/subjects';
import type { ExtensionSettings, Platform, Subject } from '../../src/lib/types';

const MAX_RESULTS = 5;
const MAX_ON_PAGE = 4;

interface ActivePageState {
  tabId: number;
  platform: Platform;
  slugs: string[];
}

function matchRank(subject: Subject, rawQuery: string): number {
  const q = rawQuery.toLowerCase();
  const handleQuery = q.startsWith('@') ? q.slice(1) : q;
  const name = subject.name.toLowerCase();
  const handle = subject.x_handle?.toLowerCase() ?? '';
  const bskyHandle = subject.bluesky_handle?.toLowerCase() ?? '';
  const slug = subject.slug.toLowerCase();
  const role = subject.role.toLowerCase();

  if (handleQuery && (handle === handleQuery || bskyHandle === handleQuery)) return 1;
  if (name.startsWith(q)) return 2;
  if (
    handleQuery &&
    ((handle && handle.startsWith(handleQuery)) || (bskyHandle && bskyHandle.startsWith(handleQuery)))
  ) {
    return 3;
  }
  if (name.includes(q)) return 4;
  if (
    handleQuery &&
    ((handle && handle.includes(handleQuery)) || (bskyHandle && bskyHandle.includes(handleQuery)))
  ) {
    return 5;
  }
  if (slug.includes(handleQuery)) return 6;
  if (role.includes(q)) return 7;
  return 0;
}

function platformLabel(platform: Platform): string {
  if (platform === 'x') return 'Active on x.com';
  if (platform === 'linkedin') return 'Active on linkedin.com';
  return 'Active on bsky.app';
}

function detectSystemSurface(): SurfaceTheme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

async function queryActivePageSubjects(): Promise<ActivePageState | null> {
  try {
    const g = globalThis as unknown as {
      browser?: {
        tabs?: {
          query: (q: { active: boolean; currentWindow: boolean }) => Promise<Array<{ id?: number }>>;
          sendMessage: (tabId: number, message: unknown) => Promise<unknown>;
        };
      };
      chrome?: {
        tabs?: {
          query: (q: { active: boolean; currentWindow: boolean }) => Promise<Array<{ id?: number }>>;
          sendMessage: (tabId: number, message: unknown) => Promise<unknown>;
        };
      };
    };
    const tabsApi = g.browser?.tabs ?? g.chrome?.tabs;
    if (!tabsApi?.query || !tabsApi?.sendMessage) return null;

    const tabs = await tabsApi.query({ active: true, currentWindow: true });
    const tabId = tabs?.[0]?.id;
    if (typeof tabId !== 'number') return null;

    const response = (await tabsApi.sendMessage(tabId, {
      type: 'OPENCRED_GET_PAGE_SUBJECTS',
    })) as { platform?: Platform; slugs?: unknown } | undefined;

    if (
      response &&
      (response.platform === 'x' || response.platform === 'linkedin' || response.platform === 'bluesky') &&
      Array.isArray(response.slugs)
    ) {
      const slugs = response.slugs.filter((s): s is string => typeof s === 'string');
      return { tabId, platform: response.platform, slugs };
    }
  } catch {
    // Active tab is not a matched site or content script isn't loaded there.
  }
  return null;
}

async function openDeepViewOnTab(tabId: number, slug: string): Promise<boolean> {
  try {
    const g = globalThis as unknown as {
      browser?: { tabs?: { sendMessage: (id: number, msg: unknown) => Promise<unknown> } };
      chrome?: { tabs?: { sendMessage: (id: number, msg: unknown) => Promise<unknown> } };
    };
    const tabsApi = g.browser?.tabs ?? g.chrome?.tabs;
    if (!tabsApi?.sendMessage) return false;
    const res = (await tabsApi.sendMessage(tabId, {
      type: 'OPENCRED_OPEN_DEEP_VIEW',
      slug,
    })) as { ok?: boolean } | undefined;
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export default function App() {
  const [subjects, setSubjects] = useState<Subject[]>(BUNDLED_SUBJECTS);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [surface, setSurface] = useState<SurfaceTheme>(detectSystemSurface);
  const [activePage, setActivePage] = useState<ActivePageState | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onScheme = () => setSurface(detectSystemSurface());
    mq?.addEventListener?.('change', onScheme);

    let active = true;
    void Promise.all([loadSubjects(), loadSettings(), queryActivePageSubjects()]).then(
      ([loadedSubjects, loadedSettings, pageInfo]) => {
        if (!active) return;
        setSubjects(loadedSubjects);
        setSettings(loadedSettings);
        setActivePage(pageInfo);
      },
    );

    requestSubjectsRefresh();

    const unsubscribe = subscribeStorageChanges(
      (nextSettings) => {
        if (active) setSettings(nextSettings);
      },
      (nextSubjects) => {
        if (active) setSubjects(nextSubjects);
      },
    );

    return () => {
      active = false;
      mq?.removeEventListener?.('change', onScheme);
      unsubscribe();
    };
  }, []);

  const subjectBySlug = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.slug, s);
    return map;
  }, [subjects]);

  const onPageSubjects = useMemo(() => {
    if (!activePage || activePage.slugs.length === 0) return [];
    const found: Subject[] = [];
    for (const slug of activePage.slugs) {
      const s = subjectBySlug.get(slug);
      if (s) found.push(s);
      if (found.length >= MAX_ON_PAGE) break;
    }
    return found;
  }, [activePage, subjectBySlug]);

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;

  const results = useMemo(() => {
    if (!trimmedQuery) return [];
    const ranked: Array<{ subject: Subject; rank: number }> = [];
    for (const subject of subjects) {
      const rank = matchRank(subject, trimmedQuery);
      if (rank > 0) {
        ranked.push({ subject, rank });
      }
    }
    ranked.sort((a, b) => a.rank - b.rank || b.subject.score - a.subject.score);
    return ranked.slice(0, MAX_RESULTS).map((entry) => entry.subject);
  }, [subjects, trimmedQuery]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmedQuery]);

  const clampedActiveIndex =
    results.length > 0 ? Math.min(activeIndex, results.length - 1) : -1;
  const activeSubject = clampedActiveIndex >= 0 ? results[clampedActiveIndex] : undefined;

  const openSubject = async (subject: Subject, preferInPage = false) => {
    if (preferInPage && activePage) {
      const opened = await openDeepViewOnTab(activePage.tabId, subject.slug);
      if (opened) {
        window.close();
        return;
      }
    }
    const url = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (query.length > 0) {
        event.preventDefault();
        setQuery('');
      }
      return;
    }

    if (!isSearching || results.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[clampedActiveIndex];
      if (target) {
        void openSubject(target, Boolean(activePage));
      }
    }
  };

  const toggleSetting = async (key: keyof ExtensionSettings) => {
    const nextValue = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: nextValue }));
    const saved = await saveSettings({ [key]: nextValue });
    setSettings(saved);
  };

  return (
    <div className="popup-shell" data-theme={surface}>
      <header className="popup-header">
        <div className="popup-brand">
          <StageMark
            score={75}
            size={15}
            surface={surface}
            colorOverride={surface === 'dark' ? '#F2F2F2' : '#1C1C1C'}
          />
          <span className="popup-wordmark">opencred</span>
        </div>
        {activePage ? (
          <span className="popup-status">
            <span className="popup-status-dot" aria-hidden="true" />
            <span>{platformLabel(activePage.platform)}</span>
          </span>
        ) : (
          <a
            className="popup-site-link"
            href="https://opencred.ai"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>opencred.ai</span>
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
              <path
                d="M3.5 8.5L8.5 3.5M4.5 3.5H8.5V7.5"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        )}
      </header>

      <div className="popup-search-wrap">
        <div className="popup-search-box">
          <svg className="popup-search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="popup-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Search ${subjects.length} records`}
            aria-label="Search any person or handle"
            aria-autocomplete="list"
            aria-controls={isSearching ? 'popup-search-results' : undefined}
            aria-activedescendant={
              isSearching && activeSubject ? `popup-result-${activeSubject.slug}` : undefined
            }
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="popup-search-clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
                <path
                  d="M3 3l6 6M9 3l-6 6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ) : null}
        </div>
      </div>

      {isSearching ? (
        <section
          id="popup-search-results"
          className="popup-results"
          role="listbox"
          aria-label="Search results"
        >
          {results.length > 0 ? (
            results.map((subject, index) => {
              const isActive = index === clampedActiveIndex;
              const confidence = normalizeConfidence(subject.confidence);
              return (
                <button
                  key={subject.slug}
                  id={`popup-result-${subject.slug}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive ? 'true' : 'false'}
                  className="popup-row"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => void openSubject(subject, Boolean(activePage))}
                >
                  <span className="popup-row-left">
                    <span className="popup-row-name">{subject.name}</span>
                    {subject.role ? <span className="popup-row-role">{subject.role}</span> : null}
                  </span>
                  <span className="popup-row-right">
                    {confidence === 'low' ? (
                      <span className="popup-row-low">Low confidence</span>
                    ) : (
                      <>
                        <StageMark score={subject.score} size={14} surface={surface} confidence={confidence} />
                        <span className="popup-row-score">{formatIntegerScore(subject.score)}</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="popup-empty">
              <span className="popup-empty-text">No matching record</span>
              <a
                className="popup-empty-link"
                href="https://opencred.ai"
                target="_blank"
                rel="noopener noreferrer"
              >
                View index
              </a>
            </div>
          )}
        </section>
      ) : onPageSubjects.length > 0 ? (
        <section className="popup-onpage" aria-label="On this page">
          <div className="popup-sec-label">On this page</div>
          {onPageSubjects.map((subject) => {
            const confidence = normalizeConfidence(subject.confidence);
            return (
              <button
                key={subject.slug}
                type="button"
                className="popup-row popup-row--compact"
                onClick={() => void openSubject(subject, true)}
              >
                <span className="popup-row-name">{subject.name}</span>
                <span className="popup-row-right">
                  <StageMark score={subject.score} size={14} surface={surface} confidence={confidence} />
                  <span className="popup-row-score">{formatIntegerScore(subject.score)}</span>
                </span>
              </button>
            );
          })}
        </section>
      ) : null}

      <section className="popup-controls" aria-label="Site controls">
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabledX}
          className="popup-toggle"
          onClick={() => void toggleSetting('enabledX')}
        >
          <span className="popup-toggle-label">Show rings on X</span>
          <span className="popup-switch" aria-hidden="true">
            <span className="popup-switch-thumb" />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabledLinkedIn}
          className="popup-toggle"
          onClick={() => void toggleSetting('enabledLinkedIn')}
        >
          <span className="popup-toggle-label">Show rings on LinkedIn</span>
          <span className="popup-switch" aria-hidden="true">
            <span className="popup-switch-thumb" />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabledBluesky}
          className="popup-toggle"
          onClick={() => void toggleSetting('enabledBluesky')}
        >
          <span className="popup-toggle-label">Show rings on Bluesky</span>
          <span className="popup-switch" aria-hidden="true">
            <span className="popup-switch-thumb" />
          </span>
        </button>
      </section>

      <footer className="popup-footer">
        <a
          className="popup-footer-link"
          href="https://opencred.ai"
          target="_blank"
          rel="noopener noreferrer"
        >
          opencred.ai
        </a>
        <a
          className="popup-footer-link"
          href="https://opencred.ai/#connect"
          target="_blank"
          rel="noopener noreferrer"
        >
          Send your agent
        </a>
      </footer>
    </div>
  );
}
