// Only the existing production deployment has opted in by default.
// Preview environments and other installations must opt in separately.
export function marketingRelease(settings: Record<string, string | undefined>) {
  const production =
    settings.VERCEL_ENV === 'production' &&
    settings.VERCEL_PROJECT_PRODUCTION_URL === 'anemosoftcrm.vercel.app';
  const flag = settings.NEXT_PUBLIC_META_ENABLED?.trim().toLowerCase();
  return {
    enabled: flag === undefined ? production : flag === 'true',
    defaultOrigin: production ? 'https://anemosoftcrm.vercel.app' : undefined,
    defaultVersion: production ? 'v25.0' : undefined,
    // Public Facebook Login for Business identifier for Page publishing.
    facebookConfigId: production ? '2141600226471267' : undefined,
  };
}
