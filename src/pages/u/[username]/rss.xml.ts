import type { APIRoute } from 'astro';
import { sql } from '../../../lib/db';
import { getRedirect, getUserByUsername } from '../../../lib/auth';
import { cleanCategory } from '../../../lib/validate';
import { buildRssXml, escapeXml, type RssFeedItem } from '../../../lib/rss';

export const prerender = false;

export const GET: APIRoute = async ({ params, url, site, redirect }) => {
  const username = params.username;
  if (!username) {
    return new Response('Not found', { status: 404 });
  }

  const pageOwner = await getUserByUsername(username);
  if (!pageOwner) {
    const newUsername = await getRedirect(username);
    if (newUsername) {
      return redirect(`/u/${encodeURIComponent(newUsername)}/rss.xml`, 301);
    }
    return new Response('Not found', { status: 404 });
  }

  const origin = (site ? site.origin : url.origin).replace(/\/+$/, '');
  const pageTitle = pageOwner.profile_title || `${username.toUpperCase()}'s Page`;
  const pageSubtitle = pageOwner.profile_subtitle || 'Selected Works';

  const stackRows = await sql`
    SELECT
      s.id, s.caption, s.author, s.category, s.created_at,
      p.image_url,
      COUNT(*) OVER (PARTITION BY s.id) AS total_rows,
      ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY p.sort_order ASC, p.id ASC) AS rn
    FROM stacks s
    JOIN photos p ON p.stack_id = s.id
    WHERE s.owner_clerk_id = ${pageOwner.clerk_id}
      AND NOT COALESCE(s.hidden, false)
      AND s.unlisted_token IS NULL
    ORDER BY s.created_at DESC, s.personal_sort_order ASC
  `;

  const coverRows = stackRows.filter((r: any) => Number(r.rn) === 1).slice(0, 30);

  const items: RssFeedItem[] = coverRows.map((row: any) => {
    const category = cleanCategory(row.category);
    const cleanCap = String(row.caption || '').replace(/\s+/g, ' ').trim();
    const frameCount = Number(row.total_rows) || 1;
    const title = cleanCap
      ? `${cleanCap.slice(0, 72)}${cleanCap.length > 72 ? '…' : ''}`
      : `${category || 'Selected Work'} (${frameCount} ${frameCount === 1 ? 'frame' : 'frames'})`;

    const link = `${origin}/u/${encodeURIComponent(pageOwner.username)}?p=${encodeURIComponent(row.id)}`;
    const absImage = row.image_url ? new URL(row.image_url, origin).href : '';

    const parts: string[] = [];
    if (absImage) {
      parts.push(`<p><img src="${escapeXml(absImage)}" alt="${escapeXml(cleanCap || title)}" /></p>`);
    }
    if (cleanCap) {
      parts.push(`<p>${escapeXml(cleanCap)}</p>`);
    }
    if (category || frameCount > 1) {
      parts.push(
        `<p>${escapeXml([category, frameCount > 1 ? `${frameCount} frames` : ''].filter(Boolean).join(' · '))}</p>`
      );
    }

    return {
      id: row.id,
      title,
      link,
      descriptionHtml: parts.join(''),
      imageUrl: absImage || undefined,
      authorName: pageOwner.username,
      category: category || undefined,
      pubDate: row.created_at ? new Date(row.created_at) : new Date(),
    };
  });

  const xml = buildRssXml({
    title: `${pageTitle} | The Gallery`,
    description: pageSubtitle,
    siteUrl: `${origin}/u/${encodeURIComponent(pageOwner.username)}`,
    feedUrl: `${origin}/u/${encodeURIComponent(pageOwner.username)}/rss.xml`,
    items,
  });

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
};
