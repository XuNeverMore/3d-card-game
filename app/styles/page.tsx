'use client';

import dynamic from 'next/dynamic';

const StylesPage = dynamic(() => import('../../src/ui/StylesPage').then((m) => m.StylesPage), { ssr: false });

export default function Page() {
  return <StylesPage />;
}
