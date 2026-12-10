'use client';

import dynamic from 'next/dynamic';

const TemplatesPage = dynamic(() => import('../../src/ui/TemplatesPage').then((module) => module.TemplatesPage), { ssr: false });

export default function Page() {
  return <TemplatesPage />;
}
