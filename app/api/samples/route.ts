import { NextResponse } from 'next/server';
import { samples } from '../../../lib/samples.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    samples.map((s) => ({
      id: s.id,
      title: s.project.title,
      blurb: s.blurb,
      cards: s.project.deck.cards.length,
      beats: s.project.script.beats.length,
    })),
  );
}
