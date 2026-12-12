export interface RssFeedItem {
  id: string;
  title: string;
  link: string;
  descriptionHtml: string;
  imageUrl?: string;
  authorName?: string;
  category?: string;
  pubDate: Date;
}

export interface RssChannelInput {
  title: string;
  description: string;
  siteUrl: string;
  feedUrl: string;
  items: RssFeedItem[];
}

export function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inferImageMime(url: string): string {
  const lower = url.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

export function buildRssXml(channel: RssChannelInput): string {
  const lastBuild =
    channel.items.length > 0
      ? channel.items[0].pubDate.toUTCString()
      : new Date().toUTCString();

  const itemsXml = channel.items
    .map((item) => {
      const catTag = item.category
        ? `\n      <category>${escapeXml(item.category)}</category>`
        : '';
      const enclosureTag = item.imageUrl
        ? `\n      <enclosure url="${escapeXml(item.imageUrl)}" length="0" type="${inferImageMime(item.imageUrl)}" />`
        : '';
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${escapeXml(item.pubDate.toUTCString())}</pubDate>${catTag}${enclosureTag}
      <description>${escapeXml(item.descriptionHtml)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <link>${escapeXml(channel.siteUrl)}</link>
    <description>${escapeXml(channel.description)}</description>
    <language>en</language>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
    <atom:link href="${escapeXml(channel.feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;
}
