import { useEffect, useState } from "react";
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, type User } from "firebase/auth";
import { doc, runTransaction, onSnapshot } from "firebase/firestore";
import { auth, db } from "./lib/firebase";

type Player = { playerId: string; displayName: string; coins: number; createdAt: number };
const makePlayerId = (uid: string) => "R8P-" + uid.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Player | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"home" | "friends" | "rooms" | "wallet">("home");

  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    const frame = document.querySelector<HTMLIFrameElement>("#game-frame iframe");
    frame?.contentWindow?.postMessage({
      type: "royal8:player-profile",
      player: {
        name: profile?.displayName || user?.displayName || "Player",
        id: profile?.playerId || (user ? makePlayerId(user.uid) : ""),
        coins: profile?.coins ?? 0
      }
    }, "*");
  }, [profile, user]);

  useEffect(() => {
    const onGameMessage = (event: MessageEvent) => {
      if (event.source !== document.querySelector<HTMLIFrameElement>("#game-frame iframe")?.contentWindow) return;
      if (event.data?.type === "royal8:match-started") document.body.classList.add("royal-game-fullscreen");
      if (event.data?.type === "royal8:lobby") document.body.classList.remove("royal-game-fullscreen");
    };
    window.addEventListener("message", onGameMessage);
    return () => window.removeEventListener("message", onGameMessage);
  }, []);
  useEffect(() => {
    if (!user) { setProfile(null); return; }
    const ref = doc(db, "players", user.uid);
    return onSnapshot(ref, snap => { if (snap.exists()) setProfile(snap.data() as Player); }, e => setError(e.message));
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
        await updateProfile(cred.user, { displayName: name.trim() || "Player" });
        await ensureProfile(cred.user, name);
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await ensureProfile(cred.user, cred.user.displayName || "Player");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Login failed"); }
    finally { setBusy(false); }
  }

  if (!user) return <main className="account-screen"><form className="account-card" onSubmit={submit}>
    <div className="brand-ball">🎱</div><div className="eyebrow">ROYAL 8 POOL</div>
    <h1>{register ? "Create your account" : "Welcome back"}</h1>
    <p>Your player identity, coins and private matches in one place.</p>
    {register && <input aria-label="Player name" placeholder="Player name" value={name} onChange={e=>setName(e.target.value)} maxLength={18} required />}
    <input aria-label="Email" type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required />
    <input aria-label="Password" type="password" placeholder="Password (6+ characters)" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required />
    {error && <div className="account-error">{error}</div>}
    <button className="gold-button" disabled={busy}>{busy ? "Please wait…" : register ? "CREATE ACCOUNT" : "LOGIN"}</button>
    <button type="button" className="text-button" onClick={()=>{setRegister(!register);setError("");}}>{register ? "Already registered? Login" : "New player? Create account"}</button>
  </form></main>;

  return <main className={`game-shell ${tab === "home" ? "play-lobby" : ""}`}>
    <header className="player-bar"><div><small>ROYAL 8 POOL</small><strong>{profile?.displayName || user.displayName || "Player"}</strong><span className="player-id">{profile?.playerId || makePlayerId(user.uid)}</span></div><div className="coin-pill">🪙 {profile?.coins ?? "…"}</div><button className="logout" onClick={()=>signOut(auth)}>Logout</button></header>
    <nav className="hub-nav">{(["home","friends","rooms","wallet"] as const).map(t=><button className={tab===t?"selected":""} key={t} onClick={()=>setTab(t)}>{({home:"Play",friends:"Find Player",rooms:"Rooms",wallet:"Wallet"})[t]}</button>)}</nav>

    {tab==="friends" && <section className="hub-panel"><h2>Find a player</h2><p>Search by the exact Royal 8 Pool ID. Friend challenges will be connected to the live room service in the next integration step.</p><input placeholder="Enter player ID e.g. R8P-12345678" /><button className="gold-button" disabled>SEARCH PLAYER</button></section>}
    {tab==="rooms" && <section className="hub-panel"><h2>Public rooms</h2><p>Public room discovery is being connected to the Cloudflare room registry. Private room codes continue to work in the game lobby.</p></section>}
    {tab==="wallet" && <section className="hub-panel"><h2>Coin wallet</h2><div className="wallet-total">🪙 {profile?.coins ?? "…"}</div><p>Welcome bonus · 1,000 coins</p><small>Coins are stored in your player profile. Match stakes and rewards will be processed by the game server.</small></section>}
    <div id="game-frame" className="game-frame"><iframe title="Royal 8 Pool game" src="./neela-table-8-ball.html" allow="fullscreen" onLoad={e=>e.currentTarget.contentWindow?.postMessage({type:"royal8:player-profile",player:{name:profile?.displayName||user.displayName||"Player",id:profile?.playerId||makePlayerId(user.uid),coins:profile?.coins??0}},"*")} /></div>
  </main>;
}
