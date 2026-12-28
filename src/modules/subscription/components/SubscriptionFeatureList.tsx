import { Check, X } from 'lucide-react'
import type { PlanFeature } from '@/types/subscription'

const featureLabel = (feature: PlanFeature) => {
  if (feature.displayName || feature.name || feature.key) return feature.displayName || feature.name || feature.key
  if (typeof feature.feature === 'string') return feature.feature
  if (feature.feature && typeof feature.feature === 'object') return feature.feature.displayName || feature.feature.name || feature.feature.key
  return feature.description || 'Included feature'
}

export function SubscriptionFeatureList({ features = [] }: { features?: PlanFeature[] }) {
  if (features.length === 0) return <p className="text-sm text-muted-foreground">No feature details provided.</p>
  return <div className="space-y-2">{features.map((feature, index) => { const enabled = feature.enabled !== false; return <div key={`${feature.id || feature.featureId || feature.key || featureLabel(feature)}-${index}`} className={`flex items-start gap-2 text-sm ${enabled ? '' : 'text-muted-foreground'}`}><span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${enabled ? 'text-emerald-600' : 'text-muted-foreground'}`}>{enabled ? <Check className="h-4 w-4" aria-hidden="true" /> : <X className="h-4 w-4" aria-hidden="true" />}</span><span>{featureLabel(feature)}</span>{feature.description && feature.description !== featureLabel(feature) && <span className="text-muted-foreground">{feature.description}</span>}</div> })}</div>
}
