import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ScoreSegments } from '../../src/components/ScoreSegments';
import { StageMark } from '../../src/components/StageMark';
import { formatScore, normalizeConfidence } from '../../src/lib/score';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadSubjects,
  requestSubjectsRefresh,
  saveSettings,
  subscribeStorageChanges,
} from '../../src/lib/storage';
import { BUNDLED_SUBJECTS } from '../../src/lib/subjects';
import type { ExtensionSettings, Subject } from '../../src/lib/types';

const MAX_RESULTS = 5;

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

export default function App() {
  const [subjects, setSubjects] = useState<Subject[]>(BUNDLED_SUBJECTS);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();

    let active = true;
    void Promise.all([loadSubjects(), loadSettings()]).then(([loadedSubjects, loadedSettings]) => {
      if (!active) return;
      setSubjects(loadedSubjects);
      setSettings(loadedSettings);
    });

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
      unsubscribe();
    };
  }, []);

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

  const openSubject = (subject: Subject) => {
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
        openSubject(target);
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
    <div className="popup-shell">
      <header className="popup-header">
        <div className="popup-brand">
          <StageMark score={75} size={16} surface="dark" colorOverride="#F4F4F6" />
          <span className="popup-wordmark">opencred</span>
        </div>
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
            placeholder="Search any person or @handle..."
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
                <a
                  key={subject.slug}
                  id={`popup-result-${subject.slug}`}
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive ? 'true' : 'false'}
                  className="popup-row"
                  href={`https://opencred.ai/${encodeURIComponent(subject.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <span className="popup-row-left">
                    <span className="popup-row-name">{subject.name}</span>
                    {subject.role ? <span className="popup-row-role">{subject.role}</span> : null}
                  </span>
                  <span className="popup-row-right">
                    {confidence === 'low' ? (
                      <span className="popup-row-low-confidence">Low confidence</span>
                    ) : (
                      <>
                        <ScoreSegments score={subject.score} confidence={confidence} />
                        <span className="popup-row-score">{formatScore(subject.score)}</span>
                      </>
                    )}
                  </span>
                </a>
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
      ) : null}

      <section className="popup-controls" aria-label="Site controls">
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabledX}
          className="popup-toggle"
          onClick={() => void toggleSetting('enabledX')}
        >
          <span className="popup-toggle-label">Show on X</span>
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
          <span className="popup-toggle-label">Show on LinkedIn</span>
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
          <span className="popup-toggle-label">Show on Bluesky</span>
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
          Open index
        </a>
        <a
          className="popup-footer-link"
          href="https://opencred.ai/#connect"
          target="_blank"
          rel="noopener noreferrer"
        >
          Connect an agent
        </a>
      </footer>
    </div>
  );
}
