'use client';

import dynamic from 'next/dynamic';

const SavesPage = dynamic(() => import('../../src/ui/SavesPage').then((module) => module.SavesPage), { ssr: false });

export default function Page() {
  return <SavesPage />;
}
