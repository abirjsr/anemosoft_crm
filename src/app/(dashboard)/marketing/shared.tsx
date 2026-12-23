import { toast } from 'sonner';
export type Asset = {
  id: string;
  name: string;
  kind: string;
  remote: string;
  info: { page?: string; name?: string; currency?: string; cap?: string };
};
export type Post = {
  id: string;
  body: string;
  link: string;
  asset: string;
  media: string[];
  due: string;
  status: string;
  error: string;
  attempts: number;
  zone: string;
};
type Grant = {
  module: string;
  expires_at: string;
  asset: string;
  ai_since?: string | null;
};
export type Data = {
  now: number;
  role: string;
  assets: Asset[];
  posts: Post[];
  permissions: Grant[];
  connections: Grant[];
  library: { id: string; name: string; mime: string }[];
  threads: {
    id: string;
    asset: string;
    peer: string;
    human: boolean;
    ai_count?: number;
    inbound: string;
  }[];
  rules: {
    id: string;
    asset: string;
    keyword: string;
    response: string;
    exact: boolean;
  }[];
};
export const format = (s: string) => new Date(s).toLocaleString();
export function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-5 shadow-sm">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}
export async function api(action: string, body: object = {}) {
  try {
    const res = await fetch('/api/meta', {
      method: 'POST',
      ...(body instanceof FormData
        ? { body }
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, action }),
          }),
    });
    const r = await res.json();
    if (!res.ok) throw Error(r.error || 'Please try again later');
    if (
      ![
        'history',
        'overview',
        'commentRules',
        'commentMedia',
        'commentDraft',
        'discover',
        'preview',
        'assist',
        'authorize',
      ].includes(action)
    )
      toast.success('Request completed');
    return r;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Request failed');
    throw e;
  }
}
