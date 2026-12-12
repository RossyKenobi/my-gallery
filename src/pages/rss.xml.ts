import type { APIRoute } from 'astro';
import { sql } from '../lib/db';
import { cleanCategory } from '../lib/validate';
import { buildRssXml, escapeXml, type RssFeedItem } from '../lib/rss';

export const prerender = false;

export const GET: APIRoute = async ({ url, site }) => {
  const origin = (site ? site.origin : url.origin).replace(/\/+$/, '');

  const [settingsRows, stackRows] = await Promise.all([
    sql`
      SELECT key, value FROM site_settings
      WHERE key IN ('site_title', 'site_subtitle')
    `.catch(() => [] as any[]),
    sql`
      SELECT
        s.id, s.caption, s.author, s.category, s.created_at,
        u.username AS owner_username,
        p.image_url,
        COUNT(*) OVER (PARTITION BY s.id) AS total_rows,
        ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY p.sort_order ASC, p.id ASC) AS rn
      FROM stacks s
      JOIN photos p ON p.stack_id = s.id
      LEFT JOIN users u ON u.clerk_id = s.owner_clerk_id
      WHERE NOT COALESCE(s.hidden, false)
        AND NOT COALESCE(s.is_hidden_from_global, false)
        AND s.unlisted_token IS NULL
      ORDER BY s.created_at DESC, s.sort_order ASC
    `,
  ]);

  let siteTitle = 'Silent Flânerie';
  let siteSubtitle = 'Unscripted drifts through the quotidian.';
  for (const r of settingsRows) {
    if (r.key === 'site_title' && r.value) siteTitle = r.value;
    if (r.key === 'site_subtitle' && r.value) siteSubtitle = r.value;
  }

  const coverRows = stackRows.filter((r: any) => Number(r.rn) === 1).slice(0, 30);

  const items: RssFeedItem[] = coverRows.map((row: any) => {
    const authorDisplay = String(row.author || row.owner_username || 'The Gallery').trim();
    const category = cleanCategory(row.category);
    const cleanCap = String(row.caption || '').replace(/\s+/g, ' ').trim();
    const frameCount = Number(row.total_rows) || 1;
    const title = cleanCap
      ? `${cleanCap.slice(0, 72)}${cleanCap.length > 72 ? '…' : ''} — ${authorDisplay}`
      : `${category || 'Selected Work'} (${frameCount} ${frameCount === 1 ? 'frame' : 'frames'}) — ${authorDisplay}`;

    const ownerSlug = row.owner_username ? String(row.owner_username).trim().toLowerCase() : '';
    const link = ownerSlug
      ? `${origin}/u/${encodeURIComponent(ownerSlug)}?p=${encodeURIComponent(row.id)}`
      : `${origin}/?p=${encodeURIComponent(row.id)}`;
    const absImage = row.image_url ? new URL(row.image_url, origin).href : '';

    const parts: string[] = [];
    if (absImage) {
      parts.push(`<p><img src="${escapeXml(absImage)}" alt="${escapeXml(cleanCap || title)}" /></p>`);
    }
    if (cleanCap) {
      parts.push(`<p>${escapeXml(cleanCap)}</p>`);
    }
    parts.push(`<p>By ${escapeXml(authorDisplay.toUpperCase())}${frameCount > 1 ? ` · ${frameCount} frames` : ''}</p>`);

    return {
      id: row.id,
      title,
      link,
      descriptionHtml: parts.join(''),
      imageUrl: absImage || undefined,
      authorName: authorDisplay,
      category: category || undefined,
      pubDate: row.created_at ? new Date(row.created_at) : new Date(),
    };
  });

  const xml = buildRssXml({
    title: `${siteTitle} | The Gallery`,
    description: siteSubtitle,
    siteUrl: `${origin}/`,
    feedUrl: `${origin}/rss.xml`,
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
