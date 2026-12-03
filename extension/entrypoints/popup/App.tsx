import { useEffect, useMemo, useState } from 'react';
import { ScoreSegments } from '../../src/components/ScoreSegments';
import { StageMark } from '../../src/components/StageMark';
import { formatScore } from '../../src/lib/score';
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

export default function App() {
  const [subjects, setSubjects] = useState<Subject[]>(BUNDLED_SUBJECTS);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [query, setQuery] = useState('');

  useEffect(() => {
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...subjects].sort((a, b) => b.score - a.score);
    if (!q) return sorted;
    return sorted.filter((subject) => {
      if (subject.name.toLowerCase().includes(q)) return true;
      if (subject.role.toLowerCase().includes(q)) return true;
      if (subject.x_handle && subject.x_handle.toLowerCase().includes(q)) return true;
      if (subject.slug.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [subjects, query]);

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
          <StageMark score={75} size={15} surface="dark" colorOverride="#F4F4F6" />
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
            type="text"
            className="popup-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search people, handles, roles..."
            aria-label="Search people, handles, or roles"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="popup-search-clear"
              onClick={() => setQuery('')}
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

      <div className="popup-list-wrap">
        <main className="popup-list" aria-label="Tracked records">
          {filtered.length > 0 ? (
            filtered.map((subject) => (
              <a
                key={subject.slug}
                className="popup-row"
                href={`https://opencred.ai/${encodeURIComponent(subject.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="popup-row-left">
                  <span className="popup-row-name">{subject.name}</span>
                  {subject.role ? <span className="popup-row-role">{subject.role}</span> : null}
                </span>
                <span className="popup-row-right">
                  <ScoreSegments score={subject.score} />
                  <span className="popup-row-score">{formatScore(subject.score)}</span>
                </span>
              </a>
            ))
          ) : (
            <div className="popup-empty">No matching records</div>
          )}
        </main>
        <div className="popup-list-fade" aria-hidden="true" />
      </div>

      <footer className="popup-footer">
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabledX}
          className="popup-toggle"
          onClick={() => void toggleSetting('enabledX')}
        >
          <span className="popup-toggle-label">X</span>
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
          <span className="popup-toggle-label">LinkedIn</span>
          <span className="popup-switch" aria-hidden="true">
            <span className="popup-switch-thumb" />
          </span>
        </button>
      </footer>
    </div>
  );
}
