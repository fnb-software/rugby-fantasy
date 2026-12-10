import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getFixtures } from '@/app/lib/resultsStore';
import { fetchPageHtml } from '@/app/lib/teamsheetsExtract';
import {
  findProbableArticles,
  isRugbyramaUrl,
  parseProbableLineups,
} from '@/app/2027/top14/admin/probableLineups';

const NEWS_PAGE = 'https://www.rugbyrama.fr/rugby-a-xv/top-14/';
// older ones are not this round's
const MAX_ARTICLES = 3;

// `{ round, url? }`: reads a "compositions probables" article, the given one or
// the round's, found on the Top 14 news page. Nothing is saved: the editor shows
// the result for checking.
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { url, round } = await req.json().catch(() => ({}));
  const matches = (await getFixtures())[round];
  if (!matches) {
    return NextResponse.json({ error: 'invalid_round' }, { status: 400 });
  }
  if (url !== undefined && (typeof url !== 'string' || !isRugbyramaUrl(url))) {
    return NextResponse.json({ error: 'not_a_rugbyrama_url' }, { status: 400 });
  }
  const clubs = matches.flatMap((m) => [m.clubdom, m.clubext]);
  const read = async (address: string) => ({
    ...parseProbableLineups(await fetchPageHtml(address), clubs),
    url: address,
  });
  try {
    if (url) return NextResponse.json(await read(url));
    const articles = findProbableArticles(await fetchPageHtml(NEWS_PAGE));
    for (const address of articles.slice(0, MAX_ARTICLES)) {
      const result = await read(address);
      if (result.round === 'same') return NextResponse.json(result);
    }
    return NextResponse.json(
      {
        error: articles.length
          ? `No probable line-ups for round ${round} yet`
          : 'No "compositions probables" article on the news page',
      },
      { status: 404 },
    );
  } catch (e) {
    console.error('/api/admin/teamsheets/rugbyrama failed', e);
    const message = e instanceof Error ? e.message : 'fetch_failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
