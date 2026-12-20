import { useEffect } from 'react';
import { useUi } from './state/ui';
import { Header, PlanningBand } from './ui/Header';
import { SkillView } from './ui/SkillView';
import { AboutView } from './ui/AboutView';
import { RevealCard } from './ui/RevealCard';
import { GlobeView } from './ui/GlobeView';
import { ObjectsView } from './ui/ObjectsView';
import { SettingsView } from './ui/SettingsView';
import { ObservationDialog } from './ui/ObservationForm';
import { OrbitDialog } from './ui/OrbitForm';
import { OrbitRevealCard } from './ui/satellite';
import { SatellitesView } from './ui/SatellitesView';
import { RadioView } from './ui/RadioView';
import { ContactDialog, PickingBand } from './ui/ContactForm';
import { DownlinkDialog } from './ui/DownlinkForm';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement)
    return !['checkbox', 'radio', 'range', 'button'].includes(target.type);
  return target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Night-mode photo filter: luminance into the red channel only. */
function NightPhotoFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <filter id="night-photo" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="0.3 0.59 0.11 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" />
      </filter>
    </svg>
  );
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
      <NightPhotoFilter />
      <Header />
      <PlanningBand />
      <PickingBand />
      {view === 'globe' ? (
        <GlobeView />
      ) : view === 'objects' ? (
        <ObjectsView />
      ) : view === 'skill' ? (
        <SkillView />
      ) : view === 'satellites' ? (
        <SatellitesView />
      ) : view === 'radio' ? (
        <RadioView />
      ) : view === 'about' ? (
        <AboutView />
      ) : (
        <SettingsView />
      )}
      <ObservationDialog />
      <RevealCard />
      <OrbitDialog />
      <OrbitRevealCard />
      <ContactDialog />
      <DownlinkDialog />
    </div>
  );
}
