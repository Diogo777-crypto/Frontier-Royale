import {
  ClientNetMessage,
  LobbyPlayerInfo,
  RoomSummary,
  ServerNetMessage,
} from './protocol';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface OnlineLobbySnapshot {
  connectionState: ConnectionState;
  playerId: string | null;
  pingMs: number;
  room: RoomSummary | null;
  players: LobbyPlayerInfo[];
  error: string | null;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private manualDisconnect = false;

  public connectionState: ConnectionState = 'disconnected';
  public playerId: string | null = null;
  public pingMs = 0;
  public room: RoomSummary | null = null;
  public players: LobbyPlayerInfo[] = [];
  public error: string | null = null;

  private lobbyListeners = new Set<(snap: OnlineLobbySnapshot) => void>();
  private messageListeners = new Set<(msg: ServerNetMessage) => void>();

  public subscribeLobby(cb: (snap: OnlineLobbySnapshot) => void): () => void {
    this.lobbyListeners.add(cb);
    cb(this.getLobbySnapshot());
    return () => this.lobbyListeners.delete(cb);
  }

  public onMessage(cb: (msg: ServerNetMessage) => void): () => void {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  public getLobbySnapshot(): OnlineLobbySnapshot {
    return {
      connectionState: this.connectionState,
      playerId: this.playerId,
      pingMs: this.pingMs,
      room: this.room ? { ...this.room } : null,
      players: this.players.map((p) => ({ ...p })),
      error: this.error,
    };
  }

  private emitLobby(): void {
    const snap = this.getLobbySnapshot();
    this.lobbyListeners.forEach((cb) => cb(snap));
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manualDisconnect = false;
    this.connectionState = 'connecting';
    this.error = null;
    this.emitLobby();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connectionState = 'connected';
      this.error = null;
      this.emitLobby();
      this.startPingLoop();
    };

    ws.onmessage = (ev) => {
      let msg: ServerNetMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerNetMessage;
      } catch (err) {
        console.warn('Invalid server message:', err);
        return;
      }

      if (msg.type === 'welcome') {
        this.playerId = msg.playerId;
        this.emitLobby();
      } else if (msg.type === 'pong') {
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
        this.emitLobby();
      } else if (msg.type === 'error') {
        this.error = msg.message;
        this.emitLobby();
      } else if (msg.type === 'lobby:state') {
        this.room = msg.room;
        this.players = msg.players;
        this.error = null;
        this.emitLobby();
      } else if (msg.type === 'lobby:left') {
        this.room = null;
        this.players = [];
        this.emitLobby();
      }

      this.messageListeners.forEach((cb) => cb(msg));
    };

    ws.onerror = () => {
      this.connectionState = 'error';
      this.error = 'Unable to reach online game server.';
      this.emitLobby();
    };

    ws.onclose = () => {
      this.stopPingLoop();
      this.ws = null;
      this.connectionState = 'disconnected';
      this.room = null;
      this.players = [];
      this.emitLobby();

      if (!this.manualDisconnect && this.reconnectTimer === null) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 2500);
      }
    };
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connectionState = 'disconnected';
    this.room = null;
    this.players = [];
    this.emitLobby();
  }

  public send(msg: ClientNetMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  public clearError(): void {
    this.error = null;
    this.emitLobby();
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', ts: performance.now() });
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
