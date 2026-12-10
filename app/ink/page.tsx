'use client';

import dynamic from 'next/dynamic';

const InkPage = dynamic(() => import('../../src/ui/InkPage').then((m) => m.InkPage), { ssr: false });

export default function Page() {
  return <InkPage />;
}
