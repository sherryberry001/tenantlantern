'use client';
import { type ReactNode, useEffect, useRef } from 'react';

/** Moves the bar sideways so that the chosen tab can be seen. The page itself never moves. */
export function TabBar({ current, children }: { current: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const bar = ref.current, tab = bar?.querySelector<HTMLElement>('[aria-current="page"]'); if (bar && tab) bar.scrollLeft += tab.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - tab.offsetWidth) / 2; }, [current]);
  return <nav ref={ref} aria-label="Views" className="no-print mb-4 flex gap-1 overflow-x-auto border-b">{children}</nav>;
}
