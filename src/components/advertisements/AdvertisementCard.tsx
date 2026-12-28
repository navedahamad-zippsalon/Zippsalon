import { useNavigate } from 'react-router-dom'
import { ExternalLink, Play, Volume2, VolumeX } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { Advertisement } from '@/services/advertisement.service'

const mediaUrl = (url?: string | null) => {
  if (!url) return ''
  if (/^(https?:|data:|blob:)/i.test(url)) return url
  const base = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/api\/v1\/?$/, '')
  return `${base}${url.startsWith('/') ? url : `/${url}`}`
}

export function AdvertisementCard({ advertisement }: { advertisement: Advertisement }) {
  const navigate = useNavigate()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [mediaBroken, setMediaBroken] = useState(false)

  const activate = () => {
    const target = advertisement.actionUrl?.trim()
    if (advertisement.actionType === 'URL') {
      if (target && /^https?:\/\//i.test(target)) window.open(target, '_blank', 'noopener,noreferrer')
      else if (target) navigate(target)
      return
    }
    if (advertisement.actionType === 'DEEP_LINK' && target) { navigate(target); return }
    if (advertisement.actionType === 'SERVICE') { navigate(target?.startsWith('/') ? target : target ? `/customer/services/${target}` : '/customer/services'); return }
    if (advertisement.actionType === 'SALON') { navigate(target?.startsWith('/') ? target : target ? `/customer/salons/${target}` : '/customer/salons'); return }
    if (advertisement.actionType === 'BOOKING') { navigate(target?.startsWith('/') ? target : '/customer/bookings'); return }
    if (target) navigate(target)
  }

  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) { void video.play(); setPlaying(true) } else { video.pause(); setPlaying(false) }
  }

  return <Card className="overflow-hidden border-border/70 bg-card shadow-sm">
    <CardContent className="p-0">
      {advertisement.mediaType === 'IMAGE' && advertisement.mediaUrl && !mediaBroken ? <img src={mediaUrl(advertisement.mediaUrl)} alt={advertisement.title} className="max-h-72 w-full object-cover" onError={() => setMediaBroken(true)} /> : null}
      {advertisement.mediaType === 'VIDEO' && advertisement.mediaUrl && !mediaBroken ? <div className="relative bg-black"><video ref={videoRef} src={mediaUrl(advertisement.mediaUrl)} className="aspect-video w-full object-contain" muted={muted} playsInline onError={() => setMediaBroken(true)} onEnded={() => setPlaying(false)} /><div className="absolute bottom-3 left-3 flex gap-2"><Button type="button" size="icon" variant="secondary" aria-label={playing ? 'Pause advertisement' : 'Play advertisement'} onClick={togglePlayback}>{playing ? <span className="text-xs font-bold">||</span> : <Play className="h-4 w-4" />}</Button><Button type="button" size="icon" variant="secondary" aria-label={muted ? 'Unmute advertisement' : 'Mute advertisement'} onClick={() => setMuted(value => !value)}>{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</Button></div></div> : null}
      {advertisement.mediaType === 'TEXT' ? <div className="flex min-h-36 items-center justify-center bg-primary/5 p-6 text-center"><p className="text-lg font-semibold leading-relaxed">{advertisement.textContent || advertisement.description || 'Advertisement'}</p></div> : null}
      {((advertisement.mediaType !== 'TEXT' && (!advertisement.mediaUrl || mediaBroken))) && <div className="flex min-h-36 items-center justify-center bg-muted p-6 text-center text-sm text-muted-foreground">Advertisement media is unavailable.</div>}
      <div className="space-y-3 p-4"><div><h3 className="font-semibold">{advertisement.title}</h3>{advertisement.description && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{advertisement.description}</p>}</div>{advertisement.actionButtonEnabled && advertisement.actionButtonName && <Button type="button" onClick={activate} className="w-full sm:w-auto">{advertisement.actionButtonName}{advertisement.actionType === 'URL' && <ExternalLink className="ml-2 h-4 w-4" />}</Button>}</div>
    </CardContent>
  </Card>
}

export { mediaUrl }
