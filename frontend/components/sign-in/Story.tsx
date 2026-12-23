'use client';
import type { CSSProperties } from 'react';
import { RoadScene, Streets } from './RoadScene';
import { type DemoLang, TALKS } from './talks';
import { useStory } from './useStory';

const FACTS = [
  ['of cash-on-delivery parcels fail the first attempt', '18%'],
  ['of those customers are reached by phone today', '35%'],
  ['is what each return costs the brand', '₹150–200'],
];

/** The moving side of the sign-in page. */
export function Story() {
  const { scene, lang, choose, calm, paused, setPaused } = useStory();
  return (
    <aside className="story" aria-label="How NDR Rescue works">
      <Streets />
      <h2>A missed delivery, put right in one chat</h2>
      <div className="route" id="route" data-step={scene.step} style={{ '--at': scene.at, '--trip': `${scene.trip}ms` } as CSSProperties}>
        <RoadScene />
        <p id="route-text">{scene.caption}</p>
      </div>
      <div className="demo">
        <div className="demo-top">
          <div id="demo-langs" role="group" aria-label="Demo language">
            {(Object.keys(TALKS) as DemoLang[]).map((id) => (
              <button key={id} type="button" className="quiet" aria-pressed={id === lang} onClick={() => choose(id)}>{TALKS[id].label}</button>
            ))}
          </div>
          {!calm && <button type="button" id="demo-pause" className="quiet" onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>}
        </div>
        <div className="demo-log" id="demo-log">
          {scene.step !== 'chat' && !scene.messages.length && <p>The chat starts as soon as a delivery fails.</p>}
          {scene.messages.map((text, i) => <div key={i} className={i % 2 === 1 ? 'me' : ''}>{text}</div>)}
          {scene.typing && <div className="typing"><i /><i /><i /></div>}
        </div>
      </div>
      <dl className="known">
        {FACTS.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </aside>
  );
}
