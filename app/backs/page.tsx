'use client';

import dynamic from 'next/dynamic';

const BacksPage = dynamic(() => import('../../src/ui/BacksPage').then((m) => m.BacksPage), { ssr: false });

export default function Page() {
  return <BacksPage />;
}
