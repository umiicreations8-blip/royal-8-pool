import http from "node:http";
import { Server, Room } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";

const PORT = Number(process.env.PORT || 2567);
const httpServer = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
  res.end(JSON.stringify({ name: "Royal 8 Pool Multiplayer", status: "online" }));
});

class PoolRoom extends Room {
  onCreate(options) {
    this.maxClients = 2;
    this.autoDispose = true;
    this.roomCode = String(options.roomCode || makeCode()).toUpperCase();
    this.setMetadata({ roomCode: this.roomCode });
    this.players = [];
    this.turn = 0;
    this.started = false;
    this.onMessage("ready", (client, payload = {}) => {
      const player = this.players.find(p => p.sessionId === client.sessionId);
      if (!player) return;
      player.name = safeName(payload.name, player.name);
      client.send("lobby", this.lobbyState());
      this.broadcast("lobby", this.lobbyState());
    });
    this.onMessage("shot", (client, shot) => {
      if (!this.started || this.players[this.turn]?.sessionId !== client.sessionId) return;
      if (!validShot(shot)) return;
      this.broadcast("shot", { ...shot, by: client.sessionId, at: Date.now() }, { except: client });
    });
    this.onMessage("sync", (client, snapshot) => {
      if (!this.started || this.players[this.turn]?.sessionId !== client.sessionId) return;
      if (!validSnapshot(snapshot)) return;
      this.broadcast("sync", { snapshot, by: client.sessionId, at: Date.now() }, { except: client });
    });
    this.onMessage("turn", (client, payload) => {
      if (!this.started || this.players[this.turn]?.sessionId !== client.sessionId) return;
      const nextTurn = Number(payload?.turn ?? payload);
      this.turn = nextTurn === 1 ? 1 : 0;
      const snapshot = validSnapshot(payload?.snapshot) ? payload.snapshot : null;
      this.broadcast("turn", { turn: this.turn, snapshot, players: this.players.map(p => p.sessionId) });
    });
    this.onMessage("game-over", (client, result) => {
      if (!this.started || this.players[this.turn]?.sessionId !== client.sessionId) return;
      this.broadcast("game-over", { winner: client.sessionId, result: String(result || "finished").slice(0, 80) });
      this.started = false;
    });
  }

  onJoin(client, options = {}) {
    if (this.players.length >= 2) {
      client.leave(4001);
      return;
    }
    this.players.push({ sessionId: client.sessionId, name: safeName(options.name, this.players.length ? "Player 2" : "Player 1") });
    if (this.players.length === 2) this.started = true;
    this.broadcast("lobby", this.lobbyState());
  }

  onLeave(client) {
    this.players = this.players.filter(p => p.sessionId !== client.sessionId);
    this.started = false;
    this.broadcast("opponent-left", { message: "Opponent disconnected" });
    this.broadcast("lobby", this.lobbyState());
  }

  lobbyState() {
    return { roomCode: this.roomCode, players: this.players, turn: this.turn, started: this.started };
  }
}

function makeCode() {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}
function safeName(value, fallback) {
  const name = String(value || fallback || "Player").trim().replace(/[<>]/g, "").slice(0, 18);
  return name || "Player";
}
function validShot(s) {
  return s && Number.isFinite(s.angle) && Number.isFinite(s.power) &&
    s.power >= 0 && s.power <= 100 &&
    (!s.spin || (Number.isFinite(s.spin.x) && Number.isFinite(s.spin.y)));
}
function validSnapshot(s) {
  return s && Array.isArray(s.balls) && s.balls.length <= 16 &&
    s.balls.every(b => Number.isFinite(b.x) && Number.isFinite(b.y) &&
      Number.isFinite(b.vx) && Number.isFinite(b.vy));
}

const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define("pool", PoolRoom).filterBy(["roomCode"]);
gameServer.listen(PORT).then(() => console.log(`Royal 8 Pool server listening on ${PORT}`));
