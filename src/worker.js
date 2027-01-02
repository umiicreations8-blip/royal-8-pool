export class PoolRoom {
  constructor(ctx) { this.ctx=ctx; this.sessions=new Map(); this.players=[]; this.started=false; this.turn=0; this.roomCode=""; this.autoRoom=false; this.stake=0; }
  async fetch(request) {
    const url=new URL(request.url);
    if(url.pathname!=="/connect"||request.headers.get("Upgrade")!=="websocket") return new Response("Royal 8 Pool room is ready");
    const mode=url.searchParams.get("mode"); const auto=url.searchParams.get("auto")==="1"; const requestedStake=Math.max(0,Math.min(1000000,Number(url.searchParams.get("stake"))||0)); const effectiveStake=mode==="join"&&this.players.length?this.stake:requestedStake; this.roomCode=url.searchParams.get("room")||this.roomCode;
    const name=safeName(url.searchParams.get("name"),"Player");
    if(!this.players.length){this.autoRoom=auto;this.stake=requestedStake;}
    const conflict=(mode==="create"&&this.players.length&&!this.autoRoom)||(mode==="join"&&!this.players.length&&!auto)||(this.players.length>0&&effectiveStake!==this.stake)||(this.players.length>=2);
    const pair=new WebSocketPair(); const client=pair[0],server=pair[1]; server.accept();
    if(conflict){server.send(JSON.stringify({type:"room-error",data:{message:mode==="create"?"This room code is already in use. Choose another code.":mode==="join"&&!this.players.length?"Room not found. Check the code.":effectiveStake!==this.stake?"This table has a different entry amount.":"Room is full."}}));server.close(4409,"Room unavailable");return new Response(null,{status:101,webSocket:client});}
    const player={id:crypto.randomUUID(),name,playerId:"",socket:server}; this.players.push(player); this.sessions.set(server,player);
    server.addEventListener("message",e=>this.message(server,e.data));
    server.addEventListener("close",()=>this.remove(server)); server.addEventListener("error",()=>this.remove(server));
    if(this.players.length===2){this.started=true;this.turnStart=Date.now();this.misses=[0,0]}
    this.send(server,"welcome",{playerId:player.id,roomCode:this.roomCode,stake:this.stake}); this.broadcast("lobby",this.lobby());
    return new Response(null,{status:101,webSocket:client});
  }
  message(socket,raw) {
    let packet;try{packet=JSON.parse(raw)}catch{return}
    const player=this.sessions.get(socket);if(!player||!packet||typeof packet.type!=="string")return;
    const data=packet.data||{};
    if(packet.type==="sync"){this.send(socket,"sync",{started:this.started})}
    else if(packet.type==="ready"){player.name=safeName(data.name,player.name);player.playerId=safePlayerId(data.playerId);this.broadcast("lobby",this.lobby())}
    else if(packet.type==="aim"){if(this.started&&this.players[this.turn]===player&&validAim(data))this.broadcast("aim",{...data,by:player.id},socket)}
    else if(packet.type==="shot"){if(!this.started||this.players[this.turn]!==player||!validShot(data))return;this.turnStart=null;if(this.misses)this.misses[this.turn]=0;this.broadcast("shot",{...data,by:player.id},socket)}
    else if(packet.type==="timeout"){if(!this.started||!this.turnStart)return;const mine=this.players[this.turn]===player;if(Date.now()-this.turnStart<(mine?13000:19000))return;const late=this.turn;this.misses=this.misses||[0,0];this.misses[late]++;if(this.misses[late]>=2){const w=this.players[1-late],l=this.players[late];if(!w||!l)return;this.broadcast("game-over",{winner:w.id,loser:l.id,result:"timeout"});this.started=false;this.broadcast("lobby",this.lobby())}else{this.turn=1-late;this.turnStart=Date.now();this.broadcast("timeout",{turn:this.turn})}}
    else if(packet.type==="turn"){if(!this.started||this.players[this.turn]!==player)return;this.turn=Number(data.turn)===1?1:0;this.turnStart=Date.now();this.broadcast("turn",{turn:this.turn,foul:data.foul===true,grp:Array.isArray(data.grp)&&data.grp.length===2?data.grp.map(Number):null,snapshot:validSnapshot(data.snapshot)?data.snapshot:null})}
    else if(packet.type==="game-over"){if(!this.started||this.players[this.turn]!==player)return;const opponent=this.players.find(p=>p!==player);if(!opponent)return;const legalEight=data.result==="legal-eight"&&data.legalEight===true&&data.foul===false&&data.scratch===false&&data.firstContact===8&&data.ownBallsLeft===0;const winnerId=legalEight?player.id:opponent.id;if(String(data.winner||"")!==winnerId||String(data.loser||"")!==(legalEight?opponent.id:player.id))return;this.broadcast("game-over",{winner:winnerId,loser:legalEight?opponent.id:player.id,result:legalEight?"legal-eight":"eight-ball-foul-or-early"});this.started=false;this.broadcast("lobby",this.lobby())}
  }
  remove(socket) {
    const player=this.sessions.get(socket);if(!player)return;this.sessions.delete(socket);
    this.players=this.players.filter(p=>p!==player);
    if(this.started&&this.players.length===1){const winner=this.players[0];this.send(winner.socket,"opponent-left",{winner:winner.id,message:"Opponent left. You win!"})}
    this.started=false;this.broadcast("lobby",this.lobby());
  }
  lobby(){return{roomCode:this.roomCode,players:this.players.map(p=>({sessionId:p.id,name:p.name,playerId:p.playerId})),turn:this.turn,started:this.started}}
  send(socket,type,data){if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type,data}))}
  broadcast(type,data,except){for(const socket of this.sessions.keys())if(socket!==except)this.send(socket,type,data)}
}
export class Matchmaker {
  constructor(ctx){this.ctx=ctx;this.queue=[]}
  async fetch(request){
    if(request.headers.get("Upgrade")!=="websocket")return Response.json({status:"matchmaking-ready"});
    const url=new URL(request.url),pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();
    const stake=Math.max(0,Math.min(1000000,Number(url.searchParams.get("stake"))||0));
    if(![10,50,100,500,1000].includes(stake))return new Response("Invalid bet",{status:400});
    const player={socket:server,name:safeName(url.searchParams.get("name"),"Player"),stake};
    this.queue=this.queue.filter(p=>p.socket.readyState===WebSocket.OPEN);
    const matchIndex=this.queue.findIndex(p=>p.stake===stake);
    if(matchIndex>=0){const other=this.queue.splice(matchIndex,1)[0],code=roomCode();this.send(other.socket,"match-found",{roomCode:code,mode:"create",opponent:player.name,stake});this.send(server,"match-found",{roomCode:code,mode:"join",opponent:other.name,stake})}
    else{this.queue.push(player);this.send(server,"queued",{message:"Same bet wala opponent dhoond rahe hain…"})}
    server.addEventListener("close",()=>{this.queue=this.queue.filter(p=>p.socket!==server)});
    server.addEventListener("error",()=>{this.queue=this.queue.filter(p=>p.socket!==server)});
    return new Response(null,{status:101,webSocket:client});
  }
  send(socket,type,data){if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type,data}))}
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==="/matchmake"){const mm=env.MATCHMAKER.get(env.MATCHMAKER.idFromName("global-queue"));return mm.fetch(request)}
  const match=url.pathname.match(/^\/room\/([A-Z0-9]{4,8})$/i);
  if(!match)return Response.json({name:"Royal 8 Pool Multiplayer",status:"online"});
  const code=match[1].toUpperCase(),room=env.POOL_ROOMS.get(env.POOL_ROOMS.idFromName(code)),target=new URL(request.url);
  target.pathname="/connect";target.searchParams.set("room",code);return room.fetch(new Request(target,request));
}};
function roomCode(){return Math.random().toString(36).slice(2,7).toUpperCase()}
function safePlayerId(v){return String(v||"").replace(/[^A-Z0-9-]/gi,"").slice(0,24)}
function safeName(v,f){return String(v||f||"Player").trim().replace(/[<>]/g,"").slice(0,18)||"Player"}
function validAim(a){return a&&Number.isFinite(a.angle)&&Number.isFinite(a.power)&&a.power>=0&&a.power<=100}
function validShot(s){return s&&Number.isFinite(s.angle)&&Number.isFinite(s.power)&&s.power>=0&&s.power<=100&&(!s.spin||(Number.isFinite(s.spin.x)&&Number.isFinite(s.spin.y)))}
function validSnapshot(s){return s&&Array.isArray(s.balls)&&s.balls.length<=16&&s.balls.every(b=>Number.isFinite(b.x)&&Number.isFinite(b.y)&&Number.isFinite(b.vx)&&Number.isFinite(b.vy))}