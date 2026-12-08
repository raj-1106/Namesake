// CoinGecko OnchainNewToken channel: https://docs.coingecko.com/websocket/onchainnewtoken.md
const URL_BASE = 'wss://stream.coingecko.com/v1';
const IDENTIFIER = JSON.stringify({ channel: 'OnchainNewToken' });
const MAX_BACKOFF_MS = 30_000;
const STALL_MS = 90_000;

export interface TokenEvent {
  type: 'launchpad_new' | 'launchpad_graduated' | 'dex_new';
  mint: string;
  name: string | null;
  symbol: string | null;
  pool: string | null;
  timestamp: number; // unix seconds
}

/** Returns the Solana token event in a socket message, or null for anything else. */
export function parseEvent(message: any): TokenEvent | null {
  if (message?.n !== 'solana' || typeof message.ta !== 'string' || typeof message.ty !== 'string') return null;
  return {
    type: message.ty,
    mint: message.ta,
    name: message.tn ?? null,
    symbol: message.tsy ?? null,
    pool: message.pa ?? null,
    timestamp: message.t,
  };
}

export interface ListenOptions {
  WebSocketImpl?: typeof WebSocket;
  /** Silence after which the socket is replaced. */
  stallMs?: number;
  now?: () => number; // milliseconds
  setInterval?: (fn: () => void, ms: number) => any;
  clearInterval?: (timer: any) => void;
  setTimeout?: (fn: () => void, ms: number) => unknown;
}

export interface StreamStatus {
  subscribed: boolean;
  lastMessageAt: number | null; // milliseconds; the last frame received while subscribed
}

/** Streams new Solana tokens until stop() is called, reconnecting with exponential backoff. */
export function listen(apiKey: string, onEvent: (event: TokenEvent) => void, opts: ListenOptions = {}): { stop: () => void; status: () => StreamStatus } {
  const {
    WebSocketImpl = WebSocket,
    stallMs = STALL_MS,
    now = Date.now,
    setInterval: every = setInterval,
    clearInterval: cancel = clearInterval,
    setTimeout: later = setTimeout,
  } = opts;
  let backoff = 1000;
  let stopped = false;
  let disconnect = () => {};
  let subscribed = false;
  let lastMessageAt: number | null = null;

  const connect = () => {
    if (stopped) return; // a retry scheduled before stop()
    // Node's WebSocket answers the server's pings itself.
    const socket = new WebSocketImpl(`${URL_BASE}?x_cg_pro_api_key=${encodeURIComponent(apiKey)}`);
    const listeners = new AbortController();
    const { signal } = listeners;
    let lastMessage = now();
    subscribed = false;
    lastMessageAt = null;

    // Runs once per socket: it detaches the listeners and the stall check before scheduling the next one.
    const reconnect = (reason: string) => {
      subscribed = false;
      listeners.abort();
      cancel(stallCheck);
      console.error(`${reason}, retrying in ${backoff / 1000}s`);
      later(connect, backoff);
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    };

    // A dead connection can stay open without ever emitting 'close'.
    const stallCheck = every(() => {
      if (now() - lastMessage <= stallMs) return;
      console.error('Stream stalled, reconnecting');
      reconnect('Stream stalled');
      socket.close();
    }, stallMs / 3);

    disconnect = () => {
      listeners.abort();
      cancel(stallCheck);
      socket.close();
    };

    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ command: 'subscribe', identifier: IDENTIFIER }));
    }, { signal });

    socket.addEventListener('message', ({ data }) => {
      lastMessage = now();
      let message: any;
      try {
        message = JSON.parse(String(data));
      } catch {
        return console.error('Unreadable message from stream');
      }

      if (subscribed) lastMessageAt = now();
      if (message.type === 'confirm_subscription') {
        subscribed = true;
        const filter = { network_ids: ['solana'], action: 'set_filter' };
        socket.send(JSON.stringify({ command: 'message', identifier: IDENTIFIER, data: JSON.stringify(filter) }));
        return;
      }

      const event = parseEvent(message);
      if (event) {
        backoff = 1000;
        onEvent(event);
      } else if (message.type !== 'ping') {
        console.log('Stream:', JSON.stringify(message));
      }
    }, { signal });

    // 'close' always follows an error, so reconnecting is handled there only.
    socket.addEventListener('error', () => {
      subscribed = false;
      console.error('Stream error');
    }, { signal });
    socket.addEventListener('close', ({ code }) => reconnect(`Stream closed (${code})`), { signal });
  };

  connect();
  return {
    stop: () => {
      stopped = true;
      disconnect();
    },
    status: () => ({ subscribed, lastMessageAt }),
  };
}
