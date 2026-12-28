import { AlertCircle, LogOut, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/useAuthStore'

export function SubscriptionRequiredState() {
  const logout = useAuthStore((state) => state.logout)
  return <div className="flex min-h-screen items-center justify-center bg-background p-6"><div className="w-full max-w-lg rounded-xl border bg-card p-8 text-center shadow-sm"><AlertCircle className="mx-auto mb-4 h-10 w-10 text-primary" /><h1 className="text-2xl font-bold">Subscription Required</h1><p className="mt-3 text-muted-foreground">Your salon does not currently have an active subscription.</p><p className="mt-1 text-muted-foreground">Choose a subscription plan to unlock the ZippSalon portal.</p><div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row"><Button asChild><Link to="/subscriptions">View Plans</Link></Button><Button variant="outline" onClick={logout}><LogOut className="h-4 w-4" /> Logout</Button></div></div></div>
}

export function SubscriptionUnavailableState({ onRetry }: { onRetry: () => void }) {
  const logout = useAuthStore((state) => state.logout)
  return <div className="flex min-h-screen items-center justify-center bg-background p-6"><div className="w-full max-w-lg rounded-xl border bg-card p-8 text-center shadow-sm"><AlertCircle className="mx-auto mb-4 h-10 w-10 text-destructive" /><h1 className="text-2xl font-bold">Unable to verify your subscription</h1><p className="mt-3 text-muted-foreground">The subscription service is temporarily unavailable. Your access has not been changed.</p><div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row"><Button onClick={onRetry}><RefreshCw className="h-4 w-4" /> Try again</Button><Button variant="outline" onClick={logout}><LogOut className="h-4 w-4" /> Logout</Button></div></div></div>
}
