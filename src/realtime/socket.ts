export type SocketStatus = 'connecting' | 'online' | 'offline'
type Ticket = { ticket: string; connectionExpiresAt?: number }
type Socket = Pick<WebSocket, 'close' | 'send' | 'readyState' | 'addEventListener'>
type Options = {
  url: string
  ticket: () => Promise<Ticket>
  onStatus: (state: SocketStatus) => void
  onOpen: () => void
  onEvent: (packet: unknown) => void
  connect?: (url: string) => Socket
  wait?: typeof setTimeout
  clear?: typeof clearTimeout
  random?: () => number
}

export function createSocket(options: Options) {
  let closed = false
  let socket: Socket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let lease: ReturnType<typeof setTimeout> | undefined
  let connecting = false
  let failures = 0
  const wait = options.wait ?? setTimeout
  const clear = options.clear ?? clearTimeout
  const cancel = () => { if (timer !== undefined) clear(timer); timer = undefined }
  function retry() {
    if (closed || timer !== undefined) return
    options.onStatus('offline')
    const delay = Math.min(30_000, 500 * 2 ** Math.min(6, failures++))
    timer = wait(() => { timer = undefined; void open() }, Math.round(delay * (0.8 + (options.random ?? Math.random)() * 0.4)))
  }
  async function open() {
    if (closed || connecting || socket) return
    cancel()
    connecting = true
    options.onStatus('connecting')
    try {
      const url = new URL(options.url)
      if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Invalid WebSocket endpoint')
      const { ticket, connectionExpiresAt } = await options.ticket()
      if (closed) return
      url.searchParams.set('ticket', ticket)
      const active = (options.connect ?? (target => new WebSocket(target)))(url.toString())
      socket = active
      active.addEventListener('open', () => {
        if (closed || socket !== active) return
        failures = 0
        options.onStatus('online')
        options.onOpen()
        if (connectionExpiresAt) lease = wait(() => active.close(), Math.max(1000, connectionExpiresAt * 1000 - Date.now() - 5_000))
      })
      active.addEventListener('message', event => {
        if (closed || socket !== active || typeof event.data !== 'string') return
        try { options.onEvent(JSON.parse(event.data)) } catch { /* Ignore malformed transport events. */ }
      })
      active.addEventListener('error', () => { if (active.readyState < 2) active.close() })
      active.addEventListener('close', () => {
        if (socket !== active) return
        socket = undefined
        if (lease !== undefined) clear(lease)
        retry()
      })
    } catch { retry() }
    finally { connecting = false }
  }
  return {
    open,
    send(packet: object) {
      if (socket?.readyState !== 1) return false
      try { socket.send(JSON.stringify(packet)); return true } catch { return false }
    },
    close() {
      closed = true
      cancel()
      if (lease !== undefined) clear(lease)
      socket?.close()
      socket = undefined
    },
  }
}
