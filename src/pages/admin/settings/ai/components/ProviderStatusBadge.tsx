import { Badge } from '@/components/ui/badge';
import { PROVIDER_STATUS_LABELS } from '@/features/ai-providers/constants';
import type { AiProviderStatus } from '@/features/ai-providers/types';

export function ProviderStatusBadge({ status }: { status: AiProviderStatus }) {
  const cfg = PROVIDER_STATUS_LABELS[status];
  return <Badge variant={cfg.tone} className={cfg.className}>{cfg.label}</Badge>;
}
