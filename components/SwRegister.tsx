'use client';

import { useEffect } from 'react';
import { BASE } from '@/lib/base';

/** Registers the offline service worker in production builds only. */
export default function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => {});
  }, []);
  return null;
}
