'use client';

import dynamic from 'next/dynamic';

const EffectsPage = dynamic(() => import('../../src/ui/EffectsPage').then((m) => m.EffectsPage), { ssr: false });

export default function Page() {
  return <EffectsPage />;
}
