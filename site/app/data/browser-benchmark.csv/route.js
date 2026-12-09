export const dynamic = 'force-static';

import { toCSV } from '../../../content/bench';

// The measurements of content/compare.js as CSV, one row per value, for the benchmark post's download
export function GET() {
  return new Response(toCSV(), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
