'use client';

import { useEffect } from 'react';
import { keepScreenAwake, type ScreenWakeLock } from './wake-lock';

export function useBoothScreen() {
  useEffect(() => {
    const preventDefault = (event: Event) => event.preventDefault();
    document.addEventListener('contextmenu', preventDefault);
    document.addEventListener('selectstart', preventDefault);
    document.addEventListener('dragstart', preventDefault);

    const wakeLock = (navigator as Navigator & { wakeLock?: ScreenWakeLock }).wakeLock;
    const stopWakeLock = keepScreenAwake({ doc: document, wakeLock });
    return () => {
      document.removeEventListener('contextmenu', preventDefault);
      document.removeEventListener('selectstart', preventDefault);
      document.removeEventListener('dragstart', preventDefault);
      stopWakeLock();
    };
  }, []);
}