import { useEffect } from 'react';
import { useUi } from './state/ui';
import { Header } from './ui/Header';
import { GlobeView } from './ui/GlobeView';
import { SettingsView } from './ui/SettingsView';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement)
    return !['checkbox', 'radio', 'range', 'button'].includes(target.type);
  return target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function App() {
  const view = useUi((s) => s.view);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'r') useUi.getState().toggleNight();
      else if (k === 'p') useUi.getState().togglePlanning();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex h-full flex-col font-sans">
      <Header />
      {view === 'globe' ? <GlobeView /> : <SettingsView />}
    </div>
  );
}
