import { SITE_CONFIG } from '../config/site';

export type AllowedAdPlacement = 'tool-below-content' | 'between-sections' | 'blog-in-article';

export type DisallowedAdPlacement =
  | 'upload'
  | 'processing'
  | 'result'
  | 'error'
  | '404'
  | 'contact'
  | 'legal'
  | 'about';

export type AdPlacement = AllowedAdPlacement | DisallowedAdPlacement;

const ALLOWED_PLACEMENTS: readonly string[] = [
  'tool-below-content',
  'between-sections',
  'blog-in-article',
];

interface AdSlotProps {
  id: string;
  placement: AdPlacement;
}

/**
 * AdSense slot scaffold.
 *
 * Placement & safety rules:
 * - Renders nothing unless `SITE_CONFIG.adsEnabled` is true AND
 *   `SITE_CONFIG.adsensePublisherId` is non-empty AND `placement` is in ALLOWED_PLACEMENTS.
 * - Allowed placements: 'tool-below-content', 'between-sections', 'blog-in-article'.
 * - Disallowed placements: upload, processing, result, error, 404, contact, legal, about.
 * - Maximum 2 slots per page.
 * - Never placed adjacent to Download or Start over buttons (minimum 200px vertical separation).
 */
export function AdSlot({ id, placement }: AdSlotProps) {
  const publisherId = SITE_CONFIG.adsensePublisherId.trim();
  const isAllowed = ALLOWED_PLACEMENTS.includes(placement);

  if (!SITE_CONFIG.adsEnabled || !publisherId || !isAllowed) {
    return null;
  }

  return (
    <aside
      id={id}
      aria-label="Advertisement"
      data-ad-placement={placement}
      className="my-12 pt-6"
    >
      <div className="min-h-[250px] w-full rounded-2xl border border-gray-200 bg-gray-50 p-4 flex flex-col items-center justify-center">
        <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400 mb-2">
          Advertisement
        </span>
        <ins
          className="adsbygoogle block w-full min-h-[200px]"
          data-ad-client={publisherId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
