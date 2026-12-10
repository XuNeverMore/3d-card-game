'use client';

import { useParams } from 'next/navigation';
import { Simulator } from '../../../src/simulator/Simulator';

export default function SavedSimulatorPage() {
  const { id } = useParams<{ id: string }>();
  return <main style={{ height: '100dvh', overflow: 'hidden' }}>
    <Simulator key={id} saveId={id} />
  </main>;
}
