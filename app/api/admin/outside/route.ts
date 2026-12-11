import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { importOutside } from '@/app/lib/outsideImport';
import { getSavedOutside, saveOutside } from '@/app/lib/outsideStore';

export const maxDuration = 60;
// leaves time to save what was read
const READING_MS = 45_000;
// between two requests
const PAUSE_MS = 700;

// Reads the European matches not saved yet and the international pages, then
// saves once. What does not fit the time limit waits for the next press.
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { outside, read, left, failed } = await importOutside({
      saved: await getSavedOutside(),
      getPage,
      until: Date.now() + READING_MS,
    });
    await saveOutside(outside);
    return NextResponse.json({
      read,
      left,
      failed,
      europe: Object.keys(outside.europe).length,
      tests: Object.values(outside.tests).flat().length,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'fetch_failed' },
      { status: 502 },
    );
  }
}

const getPage = async (url: string): Promise<string | null> => {
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  const response = await fetch(url, {
    headers: { 'User-Agent': 'personal-rugby-app' },
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.text();
};
