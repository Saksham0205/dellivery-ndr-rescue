'use client';
import { useEffect, useRef, useState } from 'react';
import { type DemoLang, TALKS } from './talks';

const HUB = 9; // where the van waits, as % of the road, clear of the icons
const HOME = 89;

export interface Scene {
  step: 'out' | 'missed' | 'chat' | 'done';
  /** Position of the van on the road, and how long it takes to get there. */
  at: number;
  trip: number;
  caption: string;
  messages: string[];
  typing: boolean;
}
const START: Scene = { step: 'out', at: HUB, trip: 0, caption: 'Out for delivery', messages: [], typing: false };
const LANGS = Object.keys(TALKS) as DemoLang[];

/** Plays the story: a delivery fails, the agent chats, the van comes back. */
export function useStory() {
  const [calm, setCalm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [lang, setLang] = useState<DemoLang>('en');
  const [chosen, setChosen] = useState(0); // counts clicks on a language: stay on it, and start again
  const [paused, setPaused] = useState(false);
  const [scene, setScene] = useState(START);
  const pausedNow = useRef(false);
  pausedNow.current = paused;

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setCalm(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const { turns } = TALKS[lang];
    if (calm) {
      setScene({ step: 'done', at: HOME, trip: 0, caption: 'Delivered on the second attempt', messages: turns, typing: false });
      return;
    }
    let stopped = false;
    const wait = async (ms: number) => {
      for (let left = ms; left > 0; left -= pausedNow.current ? 0 : 100) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (stopped) throw new Error('stopped');
      }
    };
    const show = (change: Partial<Scene>) => setScene((now) => ({ ...now, ...change }));
    const play = async () => {
      for (;;) {
        setScene(START);
        await wait(400);
        show({ at: HOME, trip: 1800 });
        await wait(1900);
        show({ step: 'missed', trip: 0, caption: 'Nobody answered the door' });
        await wait(1300);
        show({ step: 'chat', at: HUB, trip: 1500, caption: 'Asking the customer for a better time' });
        for (const [i, text] of turns.entries()) {
          const customer = i % 2 === 1;
          show({ typing: !customer });
          await wait(customer ? 1900 : 900);
          setScene((now) => ({ ...now, typing: false, messages: [...now.messages, text] }));
        }
        await wait(1200);
        show({ step: 'out', at: HOME, trip: 2200, caption: 'Next evening, second attempt' });
        await wait(2300);
        show({ step: 'done', trip: 0, caption: 'Delivered on the second attempt' });
        await wait(4500);
        if (!chosen) return setLang(LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]);
      }
    };
    play().catch(() => {}); // the only error is "stopped"
    return () => { stopped = true; };
  }, [lang, chosen, calm]);

  const choose = (next: DemoLang) => {
    setLang(next);
    setChosen((n) => n + 1);
    setPaused(false);
  };
  return { scene, lang, choose, calm, paused, setPaused };
}
