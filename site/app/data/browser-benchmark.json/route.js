export const dynamic = 'force-static';

import { toJSON } from '../../../content/bench';
import { siteUrl } from '../../../content/site';

// The measurements of content/compare.js as JSON, for the benchmark post's download
export function GET() {
  return new Response(toJSON(`${siteUrl}/blog/browser-memory-startup-measured`), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
