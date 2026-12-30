export class PoolRoom {
  constructor(ctx) {
    this.ctx = ctx;
    this.sessions = new Map();
    this.players = [];
    this.started = false;
    this.turn = 0;
    this.roomCode = "";
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/connect" || request.headers.get("Upgrade") !== "websocket") {
      return new Response("Royal 8 Pool room is ready", { status: 200 });
    }
    const mode = url.searchParams.get("mode");
    this.roomCode = url.searchParams.get("room") || this.roomCode;
    const name = safeName(url.searchParams.get("name"), "Player");
    if (mode === "create" && this.players.length) return new Response("Room already exists", { status: 409 });
    if (mode === "join" && !this.players.length) return new Response("Room not found. Check room code.", { status: 404 });
    if (this.players.length >= 2) return new Response("Room is full", { status: 409 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const player = { id: crypto.randomUUID(), name, socket: server };
    this.players.push(player);
    this.sessions.set(server, player);
    server.addEventListener("message", event => this.message(server, event.data));
    server.addEventListener("close", () => this.remove(server));
    server.addEventListener("error", () => this.remove(server));
    if (this.players.length === 2) this.started = true;
    this.send(server, "welcome", { playerId: player.id, roomCode: this.roomCode });
    this.broadcast("lobby", this.lobby());
    return new Response(null, { status: 101, webSocket: client });
  }

  message(socket, raw) {
    let packet;
    try { packet = JSON.parse(raw); } catch { return; }
    const player = this.sessions.get(socket);
    if (!player || !packet || typeof packet.type !== "string") return;
    const data = packet.data || {};
    if (packet.type === "ready") {
      player.name = safeName(data.name, player.name);
      this.broadcast("lobby", this.lobby());
    } else if (packet.type === "shot") {
      if (!this.started || this.players[this.turn] !== player || !validShot(data)) return;
      this.broadcast("shot", { ...data, by: player.id }, socket);
    } else if (packet.type === "turn") {
      if (!this.started || this.players[this.turn] !== player) return;
      this.turn = Number(data.turn) === 1 ? 1 : 0;
      this.broadcast("turn", { turn: this.turn, snapshot: validSnapshot(data.snapshot) ? data.snapshot : null, players: this.players.map(p => p.id) });
    } else if (packet.type === "game-over") {
      if (!this.started || this.players[this.turn] !== player) return;
      this.broadcast("game-over", { winner: player.id, result: String(data.result || "finished").slice(0, 80) });
      this.started = false;
    }
  }

  remove(socket) {
    const player = this.sessions.get(socket);
    if (!player) return;
    this.sessions.delete(socket);
    this.players = this.players.filter(p => p !== player);
    this.started = false;
    this.broadcast("opponent-left", { message: "Opponent disconnected" });
    this.broadcast("lobby", this.lobby());
  }

  lobby() {
    return { roomCode: this.roomCode, players: this.players.map(p => ({ sessionId: p.id, name: p.name })), turn: this.turn, started: this.started };
  }
  send(socket, type, data) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, data }));
  }
  broadcast(type, data, except) {
    for (const socket of this.sessions.keys()) if (socket !== except) this.send(socket, type, data);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Z0-9]{4,8})$/i);
    if (!match) return Response.json({ name: "Royal 8 Pool Multiplayer", status: "online" });
    const code = match[1].toUpperCase();
    const room = env.POOL_ROOMS.get(env.POOL_ROOMS.idFromName(code));
    const target = new URL(request.url);
    target.pathname = "/connect";
    target.searchParams.set("room", code);
    return room.fetch(new Request(target, request));
  }
};

function safeName(value, fallback) {
  return String(value || fallback || "Player").trim().replace(/[<>]/g, "").slice(0, 18) || "Player";
}
function validShot(s) {
  return s && Number.isFinite(s.angle) && Number.isFinite(s.power) && s.power >= 0 && s.power <= 100 &&
    (!s.spin || (Number.isFinite(s.spin.x) && Number.isFinite(s.spin.y)));
}
function validSnapshot(s) {
  return s && Array.isArray(s.balls) && s.balls.length <= 16 &&
    s.balls.every(b => Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.vx) && Number.isFinite(b.vy));
}
