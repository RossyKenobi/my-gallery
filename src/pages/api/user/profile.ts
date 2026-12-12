import type { APIRoute } from 'astro';
import { sql } from '../../../lib/db';
import { requireRegisteredUser } from '../../../lib/auth';

export const prerender = false;

const ALLOWED_VEIL_TONES = new Set(['light', 'default', 'deep']);
const ALLOWED_FOCAL_POINTS = new Set(['top', 'center', 'bottom']);
const ALLOWED_LINK_TYPES = new Set(['instagram', 'x', 'website', 'glass', 'rednote', 'other']);

export interface SocialLinkItem {
  type: 'instagram' | 'x' | 'website' | 'glass' | 'rednote' | 'other';
  label: string;
  url: string;
}

export interface ProfileConfig {
  metaLine?: string;
  about?: string;
  apparatus?: string;
  veilTone?: 'light' | 'default' | 'deep';
  bgFocal?: 'top' | 'center' | 'bottom';
  showEmail?: boolean;
  showRss?: boolean;
  links?: SocialLinkItem[];
}

function cleanText(val: unknown, maxLen: number, allowNewlines = false): string {
  if (typeof val !== 'string') return '';
  const stripped = allowNewlines
    ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : val.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return stripped.trim().slice(0, maxLen);
}

function detectLinkType(hostname: string, rawType: unknown): SocialLinkItem['type'] {
  if (typeof rawType === 'string' && ALLOWED_LINK_TYPES.has(rawType)) {
    return rawType as SocialLinkItem['type'];
  }
  const h = hostname.toLowerCase();
  if (h.includes('instagram.com')) return 'instagram';
  if (h === 'x.com' || h.endsWith('.x.com') || h.includes('twitter.com')) return 'x';
  if (h.includes('glass.photo')) return 'glass';
  if (h.includes('xiaohongshu.com') || h.includes('xhslink.com')) return 'rednote';
  return 'website';
}

function sanitizeLinks(rawLinks: unknown): SocialLinkItem[] {
  if (!Array.isArray(rawLinks)) return [];
  const out: SocialLinkItem[] = [];
  for (const entry of rawLinks) {
    if (!entry || typeof entry !== 'object') continue;
    let rawUrl = typeof (entry as any).url === 'string' ? (entry as any).url.trim() : '';
    if (!rawUrl) continue;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      continue;
    }
    const safeUrl = parsed.toString().slice(0, 300);
    const type = detectLinkType(parsed.hostname, (entry as any).type);
    let label = cleanText((entry as any).label, 60);
    if (!label) {
      const pathClean = parsed.pathname.replace(/^\/+|\/+$/g, '');
      if ((type === 'instagram' || type === 'x' || type === 'glass') && pathClean && !pathClean.includes('/')) {
        label = `@${pathClean.replace(/^@/, '').toUpperCase()}`;
      } else {
        label = parsed.hostname.replace(/^www\./i, '').toUpperCase();
      }
      label = label.slice(0, 60);
    }
    out.push({ type, label, url: safeUrl });
    if (out.length >= 6) break;
  }
  return out;
}

export const PUT: APIRoute = async ({ request, locals }) => {
  const auth = locals.auth();
  if (!auth?.userId) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  const regUser = await requireRegisteredUser(auth.userId);
  if (!regUser) {
    return new Response(JSON.stringify({ error: 'Forbidden: registration not finalized' }), { status: 403 });
  }

  try {
    const body = await request.json();
    const hasTitle = typeof body.title === 'string';
    const hasSubtitle = typeof body.subtitle === 'string';
    const hasConfig = body.profileConfig && typeof body.profileConfig === 'object';

    if (!hasTitle && !hasSubtitle && !hasConfig) {
      return new Response(JSON.stringify({ error: 'No valid profile fields supplied' }), { status: 400 });
    }

    const nextTitle = hasTitle
      ? cleanText(body.title, 255)
      : (regUser.profile_title ?? '');
    const nextSubtitle = hasSubtitle
      ? cleanText(body.subtitle, 255)
      : (regUser.profile_subtitle ?? '');

    const existingConfig: ProfileConfig =
      regUser.profile_config && typeof regUser.profile_config === 'object'
        ? { ...regUser.profile_config }
        : {};

    if (hasConfig) {
      const incoming = body.profileConfig;
      if ('metaLine' in incoming) {
        existingConfig.metaLine = cleanText(incoming.metaLine, 120);
      }
      if ('about' in incoming) {
        existingConfig.about = cleanText(incoming.about, 2500, true);
      }
      if ('apparatus' in incoming) {
        existingConfig.apparatus = cleanText(incoming.apparatus, 300);
      }
      if ('veilTone' in incoming && ALLOWED_VEIL_TONES.has(incoming.veilTone)) {
        existingConfig.veilTone = incoming.veilTone;
      }
      if ('bgFocal' in incoming && ALLOWED_FOCAL_POINTS.has(incoming.bgFocal)) {
        existingConfig.bgFocal = incoming.bgFocal;
      }
      if ('showEmail' in incoming && typeof incoming.showEmail === 'boolean') {
        existingConfig.showEmail = incoming.showEmail;
      }
      if ('showRss' in incoming && typeof incoming.showRss === 'boolean') {
        existingConfig.showRss = incoming.showRss;
      }
      if ('links' in incoming) {
        existingConfig.links = sanitizeLinks(incoming.links);
      }
    }

    await sql`
      UPDATE users
      SET profile_title = ${nextTitle},
          profile_subtitle = ${nextSubtitle},
          profile_config = ${JSON.stringify(existingConfig)}::jsonb
      WHERE clerk_id = ${auth.userId}
    `;

    return new Response(JSON.stringify({ success: true, profileConfig: existingConfig }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    console.error('Update profile error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
};
