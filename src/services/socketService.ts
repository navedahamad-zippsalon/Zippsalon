import { io, type Socket } from 'socket.io-client'
import { useAuthStore } from '@/store/useAuthStore'

export type SlotSocketStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export type SlotSocketScope = {
  salonId: string
  branchId?: string
  date?: string
  allowGuest?: boolean
}

export const SLOT_SOCKET_EVENTS = [
  'slot:availability',
  'slot:reserved',
  'slot:booked',
  'slot:confirmed',
  'slot:released',
  'slot:completed',
  'slot:cancelled',
  'slot:updated',
  'slot:availability:updated',
  'slot:staff:status:updated',
  'slot:booking:confirmed',
  'slot:booking:cancelled',
  'slot:booking:completed',
  'slot:staff:activated',
  'slot:staff:deactivated',
  'slot:configuration:updated',
] as const

type SlotSocketEvent = typeof SLOT_SOCKET_EVENTS[number]
type SocketListener = (event: SlotSocketEvent) => void
type StatusListener = () => void

const scopes = new Map<string, { scope: SlotSocketScope; subscribers: Set<SocketListener> }>()
const statusListeners = new Set<StatusListener>()
let socket: Socket | null = null
let status: SlotSocketStatus = 'disconnected'
let errorMessage: string | undefined
let hadConnection = false
let connectedToken: string | null = null

const scopeKey = ({ salonId, branchId, date }: SlotSocketScope) => `${salonId}:${branchId || ''}:${date || ''}`
const hasGuestScope = () => Array.from(scopes.values()).some(({ scope }) => scope.allowGuest)

const subscriptionPayload = (scope: SlotSocketScope) => ({
  ...scope,
  room: `salon:${scope.salonId}:branch:${scope.branchId || 'all'}:date:${scope.date || 'all'}`,
})

const setStatus = (next: SlotSocketStatus, message?: string) => {
  status = next
  errorMessage = message
  statusListeners.forEach((listener) => listener())
}

const socketOrigin = () => {
  const env = import.meta.env as ImportMetaEnv & { VITE_SOCKET_URL?: string }
  const url = env.VITE_SOCKET_URL || env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1'
  return new URL(url).origin
}

const stopSocket = () => {
  if (!socket) return
  socket.removeAllListeners()
  socket.io.removeAllListeners()
  socket.disconnect()
  socket = null
  hadConnection = false
  connectedToken = null
  setStatus('disconnected')
}

const emitSubscriptions = (event: 'slot:subscribe' | 'slot:unsubscribe') => {
  if (!socket?.connected) return
  for (const { scope } of scopes.values()) socket.emit(event, subscriptionPayload(scope))
}

const ensureSocket = () => {
  if (socket || scopes.size === 0) return
  if (!useAuthStore.getState().token && !hasGuestScope()) {
    setStatus('error', 'Sign in to receive live slot updates.')
    return
  }

  setStatus('connecting')
  let origin: string
  try {
    origin = socketOrigin()
  } catch (error) {
    setStatus('error', error instanceof Error ? error.message : 'The live update URL is invalid.')
    return
  }
  const nextSocket = io(origin, {
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 6,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 15_000,
    auth: (callback) => callback({ token: useAuthStore.getState().token || undefined }),
  })
  socket = nextSocket

  nextSocket.on('connect', () => {
    const reconnect = hadConnection
    hadConnection = true
    connectedToken = useAuthStore.getState().token
    setStatus('connected')
    emitSubscriptions('slot:subscribe')
    if (reconnect) {
      scopes.forEach(({ subscribers }) => subscribers.forEach((listener) => listener('slot:availability:updated')))
    }
  })
  nextSocket.on('disconnect', (reason) => {
    if (reason === 'io client disconnect') {
      setStatus('disconnected')
    } else {
      setStatus('reconnecting', 'Live updates disconnected. Reconnecting…')
    }
  })
  nextSocket.on('connect_error', (error: Error & { data?: { status?: number; code?: string } }) => {
    const hasAuthenticatedSession = Boolean(useAuthStore.getState().token)
    const expired = hasAuthenticatedSession && (error.data?.status === 401
      || error.data?.code === 'TOKEN_EXPIRED'
      || /token expired/i.test(error.message))
    if (expired) {
      useAuthStore.getState().logout()
      stopSocket()
      setStatus('error', 'Your session expired. Sign in again to receive live slot updates.')
      return
    }
    setStatus('error', error.message || 'Unable to connect to live slot updates.')
  })
  nextSocket.io.on('reconnect_attempt', () => setStatus('reconnecting', 'Reconnecting to live slot updates…'))
  nextSocket.io.on('reconnect', () => setStatus('connected'))
  nextSocket.io.on('reconnect_failed', () => setStatus('error', 'Live updates are unavailable. Availability will continue to refresh through the API.'))

  for (const event of SLOT_SOCKET_EVENTS) {
    nextSocket.on(event, () => {
      scopes.forEach(({ subscribers }) => subscribers.forEach((listener) => listener(event)))
    })
  }
  nextSocket.connect()
}

export const socketService = {
  subscribeToSlotEvents(scope: SlotSocketScope, listener: SocketListener) {
    const key = scopeKey(scope)
    const existing = scopes.get(key)
    if (existing) {
      existing.subscribers.add(listener)
    } else {
      scopes.set(key, { scope, subscribers: new Set([listener]) })
    }
    if (socket?.connected && !existing) socket.emit('slot:subscribe', subscriptionPayload(scope))
    ensureSocket()

    return () => {
      const current = scopes.get(key)
      if (!current) return
      current.subscribers.delete(listener)
      if (current.subscribers.size === 0) {
        if (socket?.connected) socket.emit('slot:unsubscribe', subscriptionPayload(current.scope))
        scopes.delete(key)
      }
      if (scopes.size === 0) stopSocket()
    }
  },
  subscribeToStatus(listener: StatusListener) {
    statusListeners.add(listener)
    return () => {
      statusListeners.delete(listener)
    }
  },
  requestAvailability(payload: Record<string, unknown>) {
    if (!socket?.connected) throw new Error('Live slot updates are not connected.')
    socket.emit('slot:availability:request', payload)
  },
  getStatus: () => status,
  getErrorMessage: () => errorMessage,
}

useAuthStore.subscribe((state, previousState) => {
  if (state.token === previousState.token) return
  if (!state.token) {
    connectedToken = null
    if (hasGuestScope()) {
      socket?.disconnect()
      socket?.connect()
    } else {
      socket?.disconnect()
      setStatus('disconnected')
    }
    return
  }
  if (socket && scopes.size > 0) {
    if (connectedToken !== state.token) {
      socket.disconnect()
      socket.connect()
    }
    return
  }
  ensureSocket()
})
