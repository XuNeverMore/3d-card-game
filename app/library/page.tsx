'use client';

import dynamic from 'next/dynamic';

const LibraryPage = dynamic(() => import('../../src/ui/LibraryPage').then((module) => module.LibraryPage), { ssr: false });

export default function Page() {
  return <LibraryPage />;
}
