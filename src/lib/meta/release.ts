import publicIds from './anemosoft.public.json';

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
    // Public identifiers only. Secrets must always come from the server.
    appId: production ? publicIds.appId : undefined,
    facebookConfigId: production ? publicIds.facebookConfigId : undefined,
  };
}
