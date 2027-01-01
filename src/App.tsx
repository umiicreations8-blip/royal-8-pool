import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { collection, doc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import { auth, db } from "./lib/firebase";

type Player = { playerId: string; displayName: string; coins: number; createdAt: number; blocked?: boolean };
type WalletRequest = { id: string; uid: string; playerId: string; displayName: string; type: "topup" | "withdraw"; amount: number; status: "pending" | "approved" | "rejected"; proofUrl?: string; jazzCashNumber?: string };
const ADMIN_EMAIL = "umiicreations8@gmail.com";
const makePlayerId = (uid: string) => "R8P-" + uid.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();

async function compressPaymentProof(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Screenshot process nahi ho saka. Doosri image select karein.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.72, 0.58, 0.45, 0.34]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) continue;
    if (blob.size <= 700 * 1024) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Screenshot read nahi ho saka."));
        reader.readAsDataURL(blob);
      });
    }
  }
  throw new Error("Screenshot compress nahi ho saka. Chhoti image select karein.");
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const initialAuthCheck = useRef(false);
  const [profile, setProfile] = useState<Player | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"home" | "admin">("home");
  const [popup, setPopup] = useState<"friends" | "rooms" | "wallet" | "topup" | "withdraw" | null>(null);
  const isAdmin = user?.email?.trim().toLowerCase() === ADMIN_EMAIL;
  const [amount,setAmount]=useState(""); const [jazzNumber,setJazzNumber]=useState(""); const [proof,setProof]=useState<File|null>(null); const proofInputRef=useRef<HTMLInputElement|null>(null); const [walletBusy,setWalletBusy]=useState(false); const [walletMsg,setWalletMsg]=useState("");
  const [requests,setRequests]=useState<WalletRequest[]>([]); const [playerSearch,setPlayerSearch]=useState(""); const [adminPlayer,setAdminPlayer]=useState<{uid:string;player:Player}|null>(null); const [coinEdit,setCoinEdit]=useState("100"); const [adminBusy,setAdminBusy]=useState(false); const [roomCode,setRoomCode]=useState(""); const [roomBet,setRoomBet]=useState("50"); const [roomMessage,setRoomMessage]=useState("");

  useEffect(() => onAuthStateChanged(auth, async currentUser => {
    // Firebase may restore a previous session automatically. Require an explicit
    // LOGIN button press whenever the game page is opened or refreshed.
    if (!initialAuthCheck.current) {
      initialAuthCheck.current = true;
      if (currentUser) {
        try { await signOut(auth); } finally { setUser(null); }
        return;
      }
    }
    setUser(currentUser);
  }), []);
  useEffect(() => {
    const frame = document.querySelector<HTMLIFrameElement>("#game-frame iframe");
    frame?.contentWindow?.postMessage({
      type: "royal8:player-profile",
      player: {
        name: "Player",
        id: profile?.playerId || (user ? makePlayerId(user.uid) : ""),
        coins: profile?.coins ?? 0
      }
    }, "*");
  }, [profile, user]);

  useEffect(() => {
    const onGameMessage = (event: MessageEvent) => {
      if (event.source !== document.querySelector<HTMLIFrameElement>("#game-frame iframe")?.contentWindow) return;
      if (event.data?.type === "royal8:nav") { const target=event.data.tab; if(["friends","rooms","wallet"].includes(target)) setPopup(target); return; }
      if (event.data?.type === "royal8:match-started") {
        document.body.classList.add("royal-game-fullscreen");
        document.documentElement.classList.add("royal-game-fullscreen");
      }
      if (event.data?.type === "royal8:lobby") {
        document.body.classList.remove("royal-game-fullscreen");
        document.documentElement.classList.remove("royal-game-fullscreen");
      }
    };
    window.addEventListener("message", onGameMessage);
    return () => window.removeEventListener("message", onGameMessage);
  }, []);
  useEffect(() => {
    if (!user || !isAdmin) { setRequests([]); return; }
    return onSnapshot(collection(db, "walletRequests"), snap => { setRequests(snap.docs.map(d => ({ id: d.id, ...d.data() } as WalletRequest))); }, e => setWalletMsg("ADMIN REQUEST ERROR: " + e.code + " — " + e.message));
  }, [user, isAdmin]);
  useEffect(() => {
    if (!user) { setProfile(null); return; }
    const ref = doc(db, "players", user.uid);
    return onSnapshot(ref, snap => { if (snap.exists()) { const data = snap.data() as Player; setProfile(data); if (data.blocked && !isAdmin) { setError("Aapka account admin ne block kar diya hai."); void signOut(auth); } } }, e => setError(e.message));
  }, [user]);

  async function ensureProfile(u: User, displayName: string) {
    const ref = doc(db, "players", u.uid);
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists()) tx.set(ref, {
        playerId: makePlayerId(u.uid),
        displayName: displayName.trim() || u.displayName || "Player",
        email: u.email || "",
        coins: 1000,
        wins: 0,
        losses: 0,
        createdAt: Date.now()
      });
    });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (register) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await cred.user.getIdToken(true);
        await ensureProfile(cred.user, "Player");
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await cred.user.getIdToken(true);
        await ensureProfile(cred.user, cred.user.displayName || "Player");
        if (cred.user.email?.toLowerCase() === ADMIN_EMAIL) setTab("admin");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Login failed"); }
    finally { setBusy(false); }
  }

  async function submitWallet(type:"topup"|"withdraw") {
    if(!user) return;
    const n=Number(amount);
    if(!Number.isInteger(n)||n<10||n>1000000){setWalletMsg("10 se 1,000,000 coins tak amount enter karein.");return;}
    if(type==="topup"&&!proof){setWalletMsg("Payment screenshot select karein.");return;}
    if(type==="topup"&&proof&&proof.size>5*1024*1024){setWalletMsg("Screenshot 5 MB se chhota select karein.");return;}
    if(type==="withdraw"&&!/^03\d{9}$/.test(jazzNumber.replace(/[\s-]/g,""))){setWalletMsg("Valid JazzCash number enter karein.");return;}
    setWalletBusy(true);setWalletMsg(type==="topup"?"Screenshot upload ho raha hai…":"Withdrawal request submit ho rahi hai…");
    try {
      const requestRef=doc(collection(db,"walletRequests"));
      let proofUrl="";
      if(type==="topup"&&proof){
        setWalletMsg("Payment screenshot compress ho raha hai…");
        proofUrl=await compressPaymentProof(proof);
      }
      setWalletMsg("Request database mein save ho rahi hai…");
      await runTransaction(db,async tx=>{
        tx.set(requestRef,{uid:user.uid,playerId:profile?.playerId||makePlayerId(user.uid),displayName:profile?.displayName||user.displayName||"Player",type,amount:n,status:"pending",proofUrl,jazzCashNumber:type==="withdraw"?jazzNumber.replace(/[\s-]/g,""):"",createdAt:serverTimestamp()});
      });
      setAmount("");setJazzNumber("");setProof(null);
      if(proofInputRef.current) proofInputRef.current.value="";
      setWalletMsg((type==="topup"?"Top-up":"Withdrawal")+" request successfully submit ho gayi! Request ID: "+requestRef.id+". Admin approval ka intezar karein.");
    } catch(e) {
      const err=e as {code?:string;message?:string};
      setWalletMsg("REQUEST FAILED"+(err.code?" ("+err.code+")":"")+": "+(err.message||"Dobara try karein."));
    } finally { setWalletBusy(false); }
  }
  async function findPlayer(){setAdminBusy(true);try{const q=query(collection(db,"players"),where("playerId","==",playerSearch.trim().toUpperCase()));const snap=await getDocs(q);if(snap.empty){setAdminPlayer(null);setWalletMsg("Player ID nahi mili.");}else{const d=snap.docs[0];setAdminPlayer({uid:d.id,player:d.data() as Player});}}catch(e){setWalletMsg(e instanceof Error?e.message:"Search failed");}finally{setAdminBusy(false)}}
  async function changeCoins(delta:number){if(!adminPlayer)return;setAdminBusy(true);try{await runTransaction(db,async tx=>{const r=doc(db,"players",adminPlayer.uid);const snap=await tx.get(r);if(!snap.exists())throw new Error("Player missing");const next=(Number(snap.data().coins)||0)+delta;if(next<0)throw new Error("Coins zero se kam nahi ho sakte");tx.update(r,{coins:next});});setAdminPlayer(v=>v?{...v,player:{...v.player,coins:v.player.coins+delta}}:v);setWalletMsg("Coins update ho gaye.");}catch(e){setWalletMsg(e instanceof Error?e.message:"Coin update failed");}finally{setAdminBusy(false)}}
  async function reviewRequest(r:WalletRequest,approve:boolean){setAdminBusy(true);try{await runTransaction(db,async tx=>{const rr=doc(db,"walletRequests",r.id);const rs=await tx.get(rr);if(!rs.exists()||rs.data().status!=="pending")throw new Error("Request pehle process ho chuki hai.");const pr=doc(db,"players",r.uid);const ps=await tx.get(pr);if(!ps.exists())throw new Error("Player nahi mila.");const coins=Number(ps.data().coins)||0;if(approve&&r.type==="topup")tx.update(pr,{coins:coins+r.amount});if(approve&&r.type==="withdraw"){if(coins<r.amount)throw new Error("Player ke coins kam hain.");tx.update(pr,{coins:coins-r.amount});}tx.update(rr,{status:approve?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:user?.email});});setWalletMsg(approve?"Request approved.":"Request rejected.");}catch(e){setWalletMsg(e instanceof Error?e.message:"Review failed");}finally{setAdminBusy(false)}}

  if (!user) return <main className="account-screen"><form className="account-card" onSubmit={submit}>
    <div className="brand-ball">🎱</div><div className="eyebrow">ROYAL 8 POOL</div>
    <h1>{register ? "Create your account" : "Welcome back"}</h1>
    <p>Your player identity, coins and private matches in one place.</p>
    <input aria-label="Email" type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required />
    <input aria-label="Password" type="password" placeholder="Password (6+ characters)" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required />
    {error && <div className="account-error">{error}</div>}
    <button className="gold-button" disabled={busy}>{busy ? "Please wait…" : register ? "CREATE ACCOUNT" : "LOGIN"}</button>
    <button type="button" className="text-button" onClick={()=>{setRegister(!register);setError("");}}>{register ? "Already registered? Login" : "New player? Create account"}</button>
  </form></main>;

  return <main className={`game-shell ${tab === "home" ? "play-lobby" : ""}`}>
    <style>{`
      .royal-popup-backdrop{position:fixed;inset:0;z-index:100050;display:grid;place-items:center;padding:18px;background:rgba(3,10,24,.68);backdrop-filter:blur(14px)}
      .royal-popup{position:relative;box-sizing:border-box;width:min(560px,100%);max-width:100%;max-height:calc(100dvh - 36px - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;margin:0!important;padding:26px!important;border:1px solid rgba(255,255,255,.2);border-radius:24px;background:linear-gradient(145deg,rgba(25,45,76,.97),rgba(9,20,39,.98));box-shadow:0 24px 90px #0009}
      .royal-popup-close{position:absolute;right:14px;top:12px;width:38px;height:38px;border:1px solid #ffffff30;border-radius:50%;background:#ffffff16;color:white;font-size:18px}
      .royal-popup .wallet-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .royal-popup input{max-width:100%;box-sizing:border-box}
      .royal-popup-backdrop{box-sizing:border-box;padding:calc(12px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom));overflow-y:auto}
      @media(max-width:600px){.royal-popup{width:100%;padding:22px 16px!important;border-radius:20px}.royal-popup h2{padding-right:38px}.royal-popup .wallet-grid{grid-template-columns:1fr}}

      body.royal-game-fullscreen .player-bar,
      body.royal-game-fullscreen .hub-nav,
      body.royal-game-fullscreen .floating-game-nav,
      html.royal-game-fullscreen .player-bar,
      html.royal-game-fullscreen .hub-nav,
      html.royal-game-fullscreen .floating-game-nav { display:none!important; visibility:hidden!important; pointer-events:none!important; }
      body.royal-game-fullscreen .game-shell { position:fixed!important; z-index:99999!important; inset:0!important; width:100vw!important; height:100dvh!important; min-height:0!important; margin:0!important; padding:0!important; overflow:hidden!important; background:#101c34!important; }
      body.royal-game-fullscreen #game-frame { display:block!important; position:fixed!important; z-index:100000!important; inset:0!important; width:100vw!important; height:100dvh!important; margin:0!important; padding:0!important; border:0!important; border-radius:0!important; overflow:hidden!important; }
      body.royal-game-fullscreen #game-frame iframe { display:block!important; position:absolute!important; inset:0!important; width:100%!important; height:100%!important; min-height:100%!important; border:0!important; }
      body.royal-game-fullscreen .hub-panel { display:none!important; }
      #game-frame { position:fixed!important; inset:0!important; z-index:100000!important; width:100vw!important; height:100dvh!important; margin:0!important; }
      #game-frame iframe { position:absolute!important; top:0!important; left:0!important; width:100%!important; height:100%!important; min-height:0!important; border:0!important; }
      @media (orientation:portrait) { html body #game-frame iframe { inset:auto!important; top:0!important; left:0!important; width:100dvh!important; height:100vw!important; transform-origin:0 0; transform:translateX(100vw) rotate(90deg); } }
    `}</style>
    <header className="player-bar"><div><small>ROYAL 8 POOL</small><span className="player-id">{profile?.playerId || makePlayerId(user.uid)}</span></div><div className="coin-pill">🪙 {profile?.coins ?? "…"}</div><button type="button" className="wallet-nav-button" onClick={()=>setPopup("wallet")}>WALLET</button>{isAdmin&&<button type="button" className="wallet-nav-button" onClick={()=>setTab("admin")}>ADMIN</button>}<button className="logout" onClick={()=>signOut(auth)}>Logout</button></header>
    <nav className="hub-nav">{([...(["home","friends","rooms","wallet"] as const), ...(isAdmin ? ["admin" as const] : [])]).map(t=><button className={(t==="home"&&tab==="home"&&!popup)||(t==="admin"&&tab==="admin")?"selected":""} key={t} onClick={()=>{if(t==="home"){setPopup(null);setTab("home");}else if(t==="admin")setTab("admin");else {setTab("home");setPopup(t);}}}>{({home:"Play",friends:"Find Player",rooms:"Rooms",wallet:"Wallet",admin:"Admin"})[t]}</button>)}</nav>

    {popup && <div className="royal-popup-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setPopup(null);}}><section className="hub-panel royal-popup" role="dialog" aria-modal="true" aria-label="Lobby options"><button className="royal-popup-close" onClick={()=>setPopup(null)} aria-label="Close">✕</button>
      {popup==="friends" && <><h2>Find a player</h2><p>Search by the exact Royal 8 Pool ID.</p><input placeholder="Enter player ID e.g. R8P-12345678" value={playerSearch} onChange={e=>setPlayerSearch(e.target.value)}/><button className="gold-button" disabled={adminBusy} onClick={async()=>{setAdminBusy(true);try{const q=query(collection(db,"players"),where("playerId","==",playerSearch.trim().toUpperCase()));const snap=await getDocs(q);setWalletMsg(snap.empty?"Player ID nahi mili.":("Player found: "+(snap.docs[0].data() as Player).displayName+" · "+(snap.docs[0].data() as Player).playerId));}catch(e){setWalletMsg(e instanceof Error?e.message:"Search failed");}finally{setAdminBusy(false)}}}>FIND PLAYER</button>{walletMsg&&<p className="hub-note">{walletMsg}</p>}</>}
      {popup==="rooms" && <div className="room-panel"><h2>Private rooms</h2><p>Create a room or join your friend's room. No separate page.</p><article className="request-card"><h3>Create a room</h3><label>Entry bet · coins</label><input type="number" min="1" max="1000000" value={roomBet} onChange={e=>setRoomBet(e.target.value)}/><label>Room code (4–8 letters/numbers)</label><input maxLength={8} placeholder="E.G. 482731" value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))}/><button className="gold-button" onClick={()=>{const bet=Number(roomBet);if(!Number.isInteger(bet)||bet<1||bet>1000000){setRoomMessage("Room bet 1 se 1,000,000 coins tak enter karein.");return;}if(bet>(profile?.coins??0)){setRoomMessage("Aapke wallet mein itne coins nahi hain.");return;}if(roomCode.trim().length<4){setRoomMessage("Room code 4–8 characters ka hona chahiye.");return;}document.querySelector<HTMLIFrameElement>("#game-frame iframe")?.contentWindow?.postMessage({type:"royal8:room-action",action:"create",code:roomCode,bet},"*");setRoomMessage("Room create ho raha hai…");setPopup(null);}}>CREATE ROOM</button></article><article className="request-card"><h3>Join a room</h3><label>Friend's room code</label><input maxLength={8} placeholder="ENTER ROOM CODE" value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))}/><button className="gold-button" onClick={()=>{if(roomCode.trim().length<4){setRoomMessage("Room code 4–8 characters ka hona chahiye.");return;}document.querySelector<HTMLIFrameElement>("#game-frame iframe")?.contentWindow?.postMessage({type:"royal8:room-action",action:"join",code:roomCode},"*");setRoomMessage("Room join ho raha hai…");setPopup(null);}}>JOIN ROOM</button></article>{roomMessage&&<p className="hub-note">{roomMessage}</p>}</div>}
      {popup==="wallet" && <><h2>Coin wallet</h2><div className="wallet-total">🪙 {profile?.coins ?? "…"}</div><p>Choose an action. Both open here as popups.</p><div className="wallet-grid"><button className="gold-button" onClick={()=>{setAmount("");setWalletMsg("");setPopup("topup");}}>TOP UP</button><button className="gold-button" onClick={()=>{setAmount("");setWalletMsg("");setPopup("withdraw");}}>WITHDRAW</button></div></>}
      {(popup==="topup"||popup==="withdraw") && <><h2>{popup==="topup"?"Top Up Coins":"Withdraw Coins"}</h2><button className="text-button" onClick={()=>setPopup("wallet")}>← Wallet</button><label>Coins amount</label><input type="number" min="10" max="1000000" value={amount} onChange={e=>setAmount(e.target.value)}/>
        {popup==="topup" ? <><div className="jazz-info"><strong>JazzCash payment details</strong><br/><span>Account name: <b>Muhammad UMAIR</b></span><br/><span>JazzCash number: <b>03099988810</b></span><button type="button" className="copy-jazz" onClick={()=>{if(navigator.clipboard?.writeText)navigator.clipboard.writeText("03099988810").then(()=>setWalletMsg("JazzCash number copy ho gaya.")).catch(()=>setWalletMsg("Number: 03099988810"));else setWalletMsg("JazzCash number: 03099988810");}}>COPY NUMBER</button><small>Payment bhej kar screenshot upload karein.</small></div><label>Payment screenshot</label><input ref={proofInputRef} type="file" accept="image/*" onChange={e=>setProof(e.target.files?.[0]||null)}/>{proof&&<p>{proof.name}</p>}<button className="gold-button" disabled={walletBusy} onClick={()=>submitWallet("topup")}>SUBMIT TOP-UP</button></> : <><label>JazzCash number</label><input inputMode="numeric" placeholder="03XXXXXXXXX" value={jazzNumber} onChange={e=>setJazzNumber(e.target.value)}/><button className="gold-button" disabled={walletBusy} onClick={()=>submitWallet("withdraw")}>REQUEST WITHDRAWAL</button></>}
        {walletMsg&&<p className="hub-note">{walletMsg}</p>}</>}
    </section></div>}
    {tab==="admin"&&isAdmin&&<section className="hub-panel admin-panel"><h2>Admin control centre</h2><p>Wallet approvals aur player coin management.</p><h3>Player coins edit karein</h3><div className="admin-search"><input placeholder="Player ID" value={playerSearch} onChange={e=>setPlayerSearch(e.target.value)}/><button className="gold-button" disabled={adminBusy} onClick={findPlayer}>SEARCH</button></div>{adminPlayer&&<article className="request-card"><b>{adminPlayer.player.displayName} · {adminPlayer.player.playerId}</b><p>Balance: {adminPlayer.player.coins} coins</p><input type="number" value={coinEdit} onChange={e=>setCoinEdit(e.target.value)}/><button disabled={adminBusy} onClick={()=>changeCoins(Math.abs(Number(coinEdit)||0))}>ADD COINS</button><button disabled={adminBusy} onClick={()=>changeCoins(-Math.abs(Number(coinEdit)||0))}>DEDUCT COINS</button></article>}<h3>Wallet requests</h3>{requests.filter(r=>r.status==="pending").length===0&&<p className="hub-note">Abhi koi pending top-up ya withdrawal request nahi hai.</p>}{requests.filter(r=>r.status==="pending").map(r=><article className="request-card" key={r.id}><b>{r.type==="topup"?"TOP-UP":"WITHDRAW"} · {r.amount} coins</b><span>Player ID: {r.playerId}</span>{r.jazzCashNumber&&<span>JazzCash: {r.jazzCashNumber}</span>}{r.type==="topup"&&<div className="admin-proof"><strong>Player payment screenshot</strong>{r.proofUrl?<a href={r.proofUrl} target="_blank" rel="noreferrer"><img src={r.proofUrl} alt={`Payment proof uploaded by ${r.displayName}`} /><span>OPEN FULL SCREEN</span></a>:<span>Screenshot link available nahi hai.</span>}</div>}<button disabled={adminBusy} onClick={()=>reviewRequest(r,true)}>APPROVE</button><button disabled={adminBusy} onClick={()=>reviewRequest(r,false)}>REJECT</button></article>)}{walletMsg&&<p className="hub-note">{walletMsg}</p>}</section>}
    <div id="game-frame" className="game-frame" style={{display:tab==="home"?"":"none"}}><iframe title="Royal 8 Pool game" src="./neela-table-8-ball.html?v=layout-20270101f" allow="fullscreen" onLoad={e=>e.currentTarget.contentWindow?.postMessage({type:"royal8:player-profile",player:{name:"Player",id:profile?.playerId||makePlayerId(user.uid),coins:profile?.coins??0}},"*")} /></div>
    <nav className="hub-nav floating-game-nav" aria-label="Main navigation">{([...(["home","friends","rooms","wallet"] as const), ...(isAdmin ? ["admin" as const] : [])]).map(t=><button className={tab===t?"selected":""} key={t} onClick={()=>{if(t==="home"){setTab("home");setPopup(null);}else if(t==="admin")setTab("admin");else{setTab("home");setPopup(t);}}} aria-label={({home:"Play",friends:"Find Player",rooms:"Rooms",wallet:"Wallet",admin:"Admin"})[t]}><span className="nav-icon">{({home:"🎱",friends:"👥",rooms:"🏛️",wallet:"👛",admin:"⚙️"})[t]}</span><span className="nav-label">{({home:"Play",friends:"Players",rooms:"Rooms",wallet:"Wallet",admin:"Admin"})[t]}</span></button>)}</nav>
  </main>;
}
