import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import { io } from 'socket.io-client';
import {
  Bell, Bike, Boxes, ClipboardList, Clock3, Eye, EyeOff, FileText, Home,
  Lock, LogOut, MapPin, Menu, Navigation, Package, Send, ShieldCheck, Star, Truck, Users
} from 'lucide-react';
import './styles.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const MEDIA = [
  'affiche.png', 'weekTOP.png', 'flyer1.png', 'flyers2.png', 'flyers3.png', 'flyers4.png', 'fleyrs5.png'
];

const api = axios.create({ baseURL: API_URL });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('danni_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function money(n) {
  return `${Number(n || 0).toLocaleString('fr-FR')} FCFA`;
}

function Badge({ children, tone = 'gray' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function Stat({ icon: Icon, label, value }) {
  return <div className="stat"><Icon size={20} /><strong>{value}</strong><span>{label}</span></div>;
}

function useAuth() {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('danni_user') || 'null'));
  const login = async (email, mot_de_passe) => {
    const { data } = await api.post('/auth/login', { email, mot_de_passe });
    localStorage.setItem('danni_token', data.token);
    localStorage.setItem('danni_user', JSON.stringify(data.user));
    setUser(data.user);
  };
  const logout = () => {
    localStorage.removeItem('danni_token');
    localStorage.removeItem('danni_user');
    setUser(null);
  };
  return { user, setUser, login, logout };
}

function App() {
  const auth = useAuth();
  const [route, setRoute] = useState(location.hash.replace('#', '') || '/');
  useEffect(() => {
    const onHash = () => setRoute(location.hash.replace('#', '') || '/');
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!auth.user) return;
    const socket = io(API_URL.replace('/api', ''));
    socket.emit('rejoindre_room', { userId: auth.user.id, role: auth.user.role });
    socket.on('notification_generale', () => window.dispatchEvent(new Event('danni-refresh')));
    socket.on('nouvelle_livraison_disponible', () => window.dispatchEvent(new Event('danni-refresh')));
    socket.on('statut_livraison_change', () => window.dispatchEvent(new Event('danni-refresh')));
    return () => socket.disconnect();
  }, [auth.user]);

  const go = (path) => { location.hash = path; setRoute(path); };
  if (route === '/login') return <Login auth={auth} go={go} />;
  if (route === '/inscription') return <Inscription go={go} />;
  if (route === '/suivi') return <Suivi go={go} />;
  if (auth.user?.role === 'admin' && route.startsWith('/admin')) return <Admin auth={auth} go={go} />;
  if (auth.user?.role === 'partenaire' && route.startsWith('/partenaire')) return <Partenaire auth={auth} go={go} />;
  if (auth.user?.role === 'livreur' && route.startsWith('/livreur')) return <Livreur auth={auth} go={go} />;
  return <Accueil user={auth.user} go={go} logout={auth.logout} />;
}

function Navbar({ go, user, logout }) {
  const [open, setOpen] = useState(false);
  return <header className="nav">
    <button className="brand" onClick={() => go('/')}><img src="/LOGO_DANNI-removebg-preview.png" /> <span>Danni <b>Express</b></span></button>
    <button className="icon mobile" onClick={() => setOpen(!open)}><Menu /></button>
    <nav className={open ? 'open' : ''}>
      <a href="#services">Services</a><a href="#fonctionnement">Fonctionnement</a><a href="#contact">Contact</a>
      {user ? <><button className="btn ghost" onClick={() => go(`/${user.role}/dashboard`)}>Dashboard</button><button className="btn danger" onClick={logout}><LogOut size={16} /> Sortir</button></> :
      <><button className="btn ghost" onClick={() => go('/login')}>Se connecter</button><button className="btn primary" onClick={() => go('/inscription')}>S'inscrire</button></>}
    </nav>
  </header>;
}

function Accueil({ user, go, logout }) {
  return <>
    <Navbar user={user} go={go} logout={logout} />
    <div className="ticker"><span>Livraison express • Stockage securise • Suivi temps reel • Vous confiez, nous livrons • </span></div>
    <main className="home">
      <section className="hero">
        <div>
          <p className="eyebrow">Plateforme logistique complete</p>
          <h1>Vous confiez, nous livrons.</h1>
          <p>Danni Express centralise les demandes clients, les stocks partenaires, les missions livreurs et le suivi des colis en temps reel.</p>
          <div className="actions"><button className="btn primary" onClick={() => document.getElementById('demande').scrollIntoView()}>Faire une expedition</button><button className="btn ghost" onClick={() => go('/inscription')}>Devenir partenaire</button></div>
          <div className="stats-row"><Stat icon={Truck} value="2000+" label="livraisons" /><Stat icon={Users} value="150+" label="partenaires" /><Stat icon={Star} value="98%" label="satisfaction" /><Stat icon={Clock3} value="<1h" label="delai moyen" /></div>
        </div>
        <HeroMap />
      </section>
      <Feed />
      <DemandeClient />
      <section id="services" className="section">
        <h2>Services</h2>
        <div className="grid four">{[
          [Boxes, 'Stockage securise', 'Inventaire verrouille et suivi par partenaire.'],
          [Package, 'Destockage rapide', 'Preparation et sortie de stock controlees.'],
          [Truck, 'Livraison express', 'Attribution directe ou diffusion aux livreurs libres.'],
          [ClipboardList, 'Suivi temps reel', 'Numero DNX, statuts et chronometre.']
        ].map(([Icon, title, text]) => <article className="card service" key={title}><Icon /><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>
      <section className="band"><Stat icon={ShieldCheck} value="24/7" label="operations" /><Stat icon={Bike} value="Libre" label="livreurs connectes" /><Stat icon={Lock} value="Verrou" label="stock protege" /><Stat icon={Bell} value="Live" label="notifications" /></section>
      <section id="fonctionnement" className="section steps"><h2>Fonctionnement</h2>{['Vous deposez ou commandez', 'Nous traitons et verifions', 'La livraison est lancee', 'Vous recevez et evaluez'].map((s, i) => <div className="step" key={s}><b>{i + 1}</b><span>{s}</span></div>)}</section>
      <section className="cta"><h2>Rejoignez le reseau Danni Express</h2><p>Partenaires et livreurs disposent chacun d'un espace metier complet.</p><button className="btn primary" onClick={() => go('/inscription')}>S'inscrire maintenant</button></section>
      <section id="contact" className="section"><h2>Contact</h2><div className="grid three"><div className="card">Telephone<br /><b>+237 6 00 00 00 00</b></div><div className="card">Email<br /><b>contact@danniexpress.cm</b></div><div className="card">Adresse<br /><b>Douala, Cameroun</b></div></div></section>
    </main>
    <footer>Danni Express - Vous confiez, nous livrons.</footer>
  </>;
}

function Feed() {
  const slides = [...MEDIA, ...MEDIA];
  return <section className="feed" aria-label="Actualites Danni Express"><div className="feed-track">{slides.map((m, index) => <img key={`${m}-${index}`} src={`/${m}`} alt={m} />)}</div></section>;
}

function HeroMap() {
  return <div className="map-card" aria-label="Carte de livraison a Douala">
    <div className="map-top"><span>Douala live map</span><Badge tone="green">3 livreurs libres</Badge></div>
    <svg viewBox="0 0 620 520" role="img" aria-label="Carte stylisee de Douala">
      <defs>
        <linearGradient id="river" x1="0" x2="1"><stop stopColor="#9bd8ff" /><stop offset="1" stopColor="#d7f0ff" /></linearGradient>
        <filter id="pinShadow"><feDropShadow dx="0" dy="8" stdDeviation="7" floodOpacity=".25" /></filter>
      </defs>
      <rect width="620" height="520" rx="28" fill="#fff8f8" />
      <path d="M-30 360 C80 305 170 386 264 330 C374 264 408 144 650 118 L650 548 L-30 548 Z" fill="url(#river)" opacity=".9" />
      <path d="M42 90 C130 122 190 158 260 210 S430 310 565 348" className="road main" />
      <path d="M70 392 C142 320 218 282 310 250 C418 212 488 162 582 72" className="road" />
      <path d="M210 58 C238 154 252 236 244 338 C238 408 220 454 194 500" className="road" />
      <path d="M410 38 C364 126 330 206 316 296 C304 374 310 436 342 500" className="road" />
      <path d="M80 236 L190 198 L318 208 L462 242 L566 214" className="road light" />
      {[
        ['Bonaberi', 132, 152], ['Akwa', 296, 220], ['Bonapriso', 374, 314],
        ['Deido', 226, 286], ['Bali', 454, 206], ['Makepe', 488, 384]
      ].map(([name, x, y]) => <g key={name}><circle cx={x} cy={y} r="6" className="zone-dot" /><text x={x + 12} y={y + 5}>{name}</text></g>)}
      <g filter="url(#pinShadow)" className="pin pickup"><path d="M166 112c-22 0-40 18-40 40 0 31 40 72 40 72s40-41 40-72c0-22-18-40-40-40z" /><circle cx="166" cy="152" r="15" /></g>
      <g filter="url(#pinShadow)" className="pin drop"><path d="M456 264c-22 0-40 18-40 40 0 31 40 72 40 72s40-41 40-72c0-22-18-40-40-40z" /><circle cx="456" cy="304" r="15" /></g>
      <path d="M174 182 C236 208 304 232 362 266 C398 288 424 296 456 304" className="route" />
    </svg>
    <div className="map-panel">
      <div><MapPin size={18} /><span>Akwa vers Bonapriso</span></div>
      <div><Navigation size={18} /><span>Mission DNX en cours</span></div>
      <div><Clock3 size={18} /><strong>00:42:18</strong></div>
    </div>
  </div>;
}

function DemandeClient() {
  const [type, setType] = useState('expedition');
  const [form, setForm] = useState({});
  const [result, setResult] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const { data } = await api.post('/public/demandes', { ...form, type });
    setResult(data.numero_suivi);
    e.currentTarget.reset();
  };
  return <section id="demande" className="section request">
    <h2>Expedition ou ramassage</h2>
    <div className="tabs"><button className={type === 'expedition' ? 'active' : ''} onClick={() => setType('expedition')}>Ville a ville</button><button className={type === 'ramassage' ? 'active' : ''} onClick={() => setType('ramassage')}>Point a point</button></div>
    <form className="form card" onSubmit={submit}>
      {type === 'expedition' ? <><input required placeholder="Ville depart" onChange={e => setForm({ ...form, ville_depart: e.target.value })} /><input required placeholder="Ville arrivee" onChange={e => setForm({ ...form, ville_arrivee: e.target.value })} /></> :
      <><input required placeholder="Adresse point A" onChange={e => setForm({ ...form, point_a: e.target.value })} /><input required placeholder="Adresse point B" onChange={e => setForm({ ...form, point_b: e.target.value })} /></>}
      <input required placeholder="Nom expediteur" onChange={e => setForm({ ...form, nom_expediteur: e.target.value })} />
      <input required placeholder="Telephone expediteur" onChange={e => setForm({ ...form, telephone_expediteur: e.target.value })} />
      <input required placeholder="Nom destinataire" onChange={e => setForm({ ...form, destinataire_nom: e.target.value })} />
      <input required placeholder="Telephone destinataire" onChange={e => setForm({ ...form, destinataire_telephone: e.target.value })} />
      <textarea required placeholder="Description du colis" onChange={e => setForm({ ...form, description_colis: e.target.value })} />
      <button className="btn primary"><Send size={16} /> Envoyer la demande</button>
      {result && <p className="success">Demande recue. Numero de suivi: <b>{result}</b></p>}
    </form>
  </section>;
}

function Login({ auth, go }) {
  const [email, setEmail] = useState('admin@danniexpress.cm');
  const [pwd, setPwd] = useState('AdminDanni2024!');
  const [showPwd, setShowPwd] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try {
      await auth.login(email, pwd);
      const user = JSON.parse(localStorage.getItem('danni_user'));
      go(`/${user.role}/dashboard`);
    } catch (error) { setErr(error.response?.data?.message || 'Connexion impossible'); }
  };
  return <main className="auth-page"><form className="card auth" onSubmit={submit}><img src="/LOGO_DANNI-removebg-preview.png" /><h1>Connexion</h1><input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" /><label className="password-field"><input value={pwd} onChange={e => setPwd(e.target.value)} type={showPwd ? 'text' : 'password'} placeholder="Mot de passe" /><button type="button" aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={() => setShowPwd(!showPwd)}>{showPwd ? <EyeOff size={20} /> : <Eye size={20} />}</button></label><button className="btn primary">Se connecter</button>{err && <p className="error">{err}</p>}<button type="button" className="link" onClick={() => go('/')}>Retour accueil</button></form></main>;
}

function Inscription({ go }) {
  const [role, setRole] = useState('partenaire');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({});
  const submit = async (e) => {
    e.preventDefault();
    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, v));
    body.append('nom', form.nom || form.raison_sociale);
    await api.post(`/auth/inscription-${role}`, body);
    setMsg('Votre demande a bien ete prise en compte. Veuillez patienter entre 30 minutes et 1 heure.');
  };
  const field = (name, placeholder, type = 'text') => <input required={type !== 'file'} type={type} placeholder={placeholder} onChange={e => setForm({ ...form, [name]: type === 'file' ? e.target.files[0] : e.target.value })} />;
  return <main className="auth-page wide"><form className="card auth" onSubmit={submit}><h1>Inscription</h1><div className="tabs"><button type="button" className={role === 'partenaire' ? 'active' : ''} onClick={() => setRole('partenaire')}>Partenaire</button><button type="button" className={role === 'livreur' ? 'active' : ''} onClick={() => setRole('livreur')}>Livreur</button></div>
    {role === 'partenaire' ? <>{field('raison_sociale', 'Nom complet / Raison sociale')}{field('email', 'Email professionnel', 'email')}{field('telephone', 'Telephone')}{field('adresse', 'Adresse complete')}{field('ville', 'Ville')}{field('type_activite', 'Type activite')}{field('description_activite', 'Produits a stocker')}{field('document', 'Piece ou registre', 'file')}</> :
    <>{field('nom', 'Nom complet')}{field('email', 'Email', 'email')}{field('telephone', 'Telephone')}{field('adresse', 'Adresse')}{field('type_vehicule', 'Type vehicule')}{field('numero_permis', 'Numero permis')}{field('zones_couverture', 'Zones de couverture')}{field('permis', 'Photo permis', 'file')}</>}
    {field('mot_de_passe', 'Mot de passe', 'password')}<button className="btn primary">Envoyer</button>{msg && <p className="success">{msg}</p>}<button type="button" className="link" onClick={() => go('/login')}>Aller a la connexion</button></form></main>;
}

function Suivi({ go }) {
  const [numero, setNumero] = useState('');
  const [data, setData] = useState(null);
  const submit = async (e) => { e.preventDefault(); const res = await api.get(`/public/suivi/${numero}`); setData(res.data); };
  return <main className="auth-page"><form className="card auth" onSubmit={submit}><h1>Suivi colis</h1><input value={numero} onChange={e => setNumero(e.target.value)} placeholder="DNX-AAAAMMJJ-XXXXX" /><button className="btn primary">Rechercher</button>{data && <pre>{JSON.stringify(data, null, 2)}</pre>}<button type="button" className="link" onClick={() => go('/')}>Retour</button></form></main>;
}

function Shell({ auth, go, title, children, nav }) {
  return <div className="app-shell"><aside><img src="/LOGO_DANNI-removebg-preview.png" /><h2>{title}</h2>{nav.map(([label, path, Icon]) => <button key={path} onClick={() => go(path)}><Icon size={18} /> {label}</button>)}<button onClick={auth.logout}><LogOut size={18} /> Deconnexion</button></aside><main>{children}</main></div>;
}

function useLoad(path, fallback) {
  const [data, setData] = useState(fallback);
  const load = async () => setData((await api.get(path)).data);
  useEffect(() => { load(); addEventListener('danni-refresh', load); return () => removeEventListener('danni-refresh', load); }, [path]);
  return [data, load];
}

function Admin({ auth, go }) {
  const [stats] = useLoad('/admin/dashboard/stats', {});
  const [inscriptions, reloadInscriptions] = useLoad('/admin/inscriptions', []);
  const [livraisons, reloadLivraisons] = useLoad('/admin/livraisons', []);
  const [demandes, reloadDemandes] = useLoad('/admin/demandes-clients', []);
  const [livreurs] = useLoad('/admin/livreurs', []);
  const [litiges] = useLoad('/admin/litiges', []);
  const approve = async (id) => { await api.put(`/admin/inscriptions/${id}/approuver`); reloadInscriptions(); };
  const assign = async (livraison, livreur) => { await api.put(`/admin/livraisons/${livraison.id}/attribuer`, { livreur_id: livreur.id, livreur_user_id: livreur.user_id }); reloadLivraisons(); };
  return <Shell auth={auth} go={go} title="Admin" nav={[['Accueil', '/', Home], ['Suivi public', '/suivi', FileText]]}>
    <h1>Tableau de bord admin</h1><div className="grid six">{Object.entries(stats).map(([k, v]) => <Stat key={k} icon={ClipboardList} label={k} value={v ?? 0} />)}</div>
    <Panel title="Inscriptions a valider">{inscriptions.map(u => <Row key={u.id} title={`${u.nom} (${u.role})`} meta={u.email} badge={u.statut}><button className="btn small primary" onClick={() => approve(u.id)}>Approuver</button></Row>)}</Panel>
    <Panel title="Demandes clients">{demandes.map(d => <Row key={d.id} title={d.numero_suivi} meta={`${d.type} - ${d.nom_expediteur}`} badge={d.statut}><button className="btn small" onClick={async () => { await api.put(`/admin/demandes-clients/${d.id}/traiter`); reloadDemandes(); }}>Traiter</button></Row>)}</Panel>
    <Panel title="Livraisons">{livraisons.map(l => <Row key={l.id} title={l.reference || l.numero_suivi} meta={`${l.produit_nom || 'Colis'} - ${l.destinataire_nom || ''}`} badge={l.statut}><select onChange={e => assign(l, livreurs.find(x => String(x.id) === e.target.value))}><option>Assigner</option>{livreurs.map(x => <option key={x.id} value={x.id}>{x.User?.nom} {x.disponible ? '(libre)' : ''}</option>)}</select><button className="btn small" onClick={async () => { await api.post(`/admin/livraisons/${l.id}/diffuser`); reloadLivraisons(); }}>Diffuser</button></Row>)}</Panel>
    <Panel title="Litiges">{litiges.map(l => <Row key={l.id} title={`Litige #${l.id}`} meta={l.motif_resolution || 'En attente'} badge={l.statut} />)}</Panel>
  </Shell>;
}

function Partenaire({ auth, go }) {
  const [stats] = useLoad('/partenaire/dashboard/stats', {});
  const [stocks, reloadStocks] = useLoad('/partenaire/stocks', []);
  const [livraisons, reloadLivraisons] = useLoad('/partenaire/livraisons', []);
  const [stockForm, setStockForm] = useState({});
  const [livForm, setLivForm] = useState({});
  const addStock = async (e) => { e.preventDefault(); await api.post('/partenaire/stocks', stockForm); reloadStocks(); e.currentTarget.reset(); };
  const addLivraison = async (e) => { e.preventDefault(); await api.post('/partenaire/livraisons', livForm); reloadLivraisons(); reloadStocks(); e.currentTarget.reset(); };
  return <Shell auth={auth} go={go} title="Partenaire" nav={[['Accueil', '/', Home], ['Suivi public', '/suivi', FileText]]}>
    <h1>Espace partenaire</h1><div className="grid five">{Object.entries(stats).map(([k, v]) => <Stat key={k} icon={Boxes} label={k} value={typeof v === 'number' && k.includes('valeur') ? money(v) : v ?? 0} />)}</div>
    <Panel title="Nouveau stock"><form className="form inline" onSubmit={addStock}><input required placeholder="Produit" onChange={e => setStockForm({ ...stockForm, nom_produit: e.target.value })} /><input required type="number" placeholder="Quantite" onChange={e => setStockForm({ ...stockForm, quantite_initiale: e.target.value })} /><input required type="number" placeholder="Prix unitaire" onChange={e => setStockForm({ ...stockForm, prix_unitaire: e.target.value })} /><button className="btn primary">Ajouter</button></form></Panel>
    <Panel title="Stocks">{stocks.map(s => <Row key={s.id} title={s.nom_produit} meta={`${s.quantite_disponible}/${s.quantite_initiale} - ${money(s.valeur_totale)}`} badge={s.verrouille ? 'Verrouille' : 'Actif'} />)}</Panel>
    <Panel title="Nouvelle livraison"><form className="form inline" onSubmit={addLivraison}><select required onChange={e => setLivForm({ ...livForm, stock_id: e.target.value })}><option>Produit</option>{stocks.map(s => <option key={s.id} value={s.id}>{s.nom_produit}</option>)}</select><input required type="number" placeholder="Quantite" onChange={e => setLivForm({ ...livForm, quantite: e.target.value })} /><input required placeholder="Destinataire" onChange={e => setLivForm({ ...livForm, destinataire_nom: e.target.value })} /><input required placeholder="Telephone" onChange={e => setLivForm({ ...livForm, destinataire_telephone: e.target.value })} /><input required placeholder="Adresse livraison" onChange={e => setLivForm({ ...livForm, adresse_livraison: e.target.value })} /><input type="number" placeholder="Frais" onChange={e => setLivForm({ ...livForm, frais_expedition: e.target.value })} /><button className="btn primary">Demander</button></form></Panel>
    <Panel title="Mes livraisons">{livraisons.map(l => <Row key={l.id} title={l.reference} meta={`${l.produit_nom} vers ${l.destinataire_nom}`} badge={l.statut}>{l.statut === 'en_attente' && <button className="btn small danger" onClick={async () => { await api.put(`/partenaire/livraisons/${l.id}/annuler`); reloadLivraisons(); }}>Annuler</button>}</Row>)}</Panel>
  </Shell>;
}

function Livreur({ auth, go }) {
  const [stats] = useLoad('/livreur/dashboard/stats', {});
  const [dispos, reloadDispos] = useLoad('/livreur/livraisons/disponibles', []);
  const [missions, reloadMissions] = useLoad('/livreur/livraisons/mes-missions', []);
  const setStatus = async (id, statut) => { await api.put(`/livreur/livraisons/${id}/statut`, { statut }); reloadMissions(); };
  return <Shell auth={auth} go={go} title="Livreur" nav={[['Accueil', '/', Home], ['Suivi public', '/suivi', FileText]]}>
    <h1>Espace livreur</h1><button className="btn primary" onClick={async () => api.put('/livreur/disponibilite', { disponible: true })}>Je suis disponible</button><div className="grid four">{Object.entries(stats).map(([k, v]) => <Stat key={k} icon={Bike} label={k} value={v ?? 0} />)}</div>
    <Panel title="Missions disponibles">{dispos.map(l => <Row key={l.id} title={l.reference} meta={`${l.produit_nom} - ${l.adresse_livraison || ''}`} badge={l.statut}><button className="btn small primary" onClick={async () => { await api.post(`/livreur/livraisons/${l.id}/accepter`); reloadDispos(); reloadMissions(); }}>Accepter</button></Row>)}</Panel>
    <Panel title="Mes missions">{missions.map(l => <Row key={l.id} title={l.reference} meta={`${l.destinataire_nom || ''} ${l.destinataire_telephone || ''}`} badge={l.statut}>{l.statut === 'attribuee' && <button className="btn small" onClick={() => setStatus(l.id, 'en_cours')}>Demarrer</button>}{l.statut === 'en_cours' && <button className="btn small primary" onClick={() => setStatus(l.id, 'livre')}>Marquer livre</button>}</Row>)}</Panel>
  </Shell>;
}

function Panel({ title, children }) {
  return <section className="panel"><h2>{title}</h2><div className="panel-body">{children?.length === 0 ? <p className="muted">Aucune donnee.</p> : children}</div></section>;
}

function Row({ title, meta, badge, children }) {
  return <div className="row"><div><b>{title}</b><p>{meta}</p></div><Badge tone={badge === 'actif' || badge === 'livre' ? 'green' : badge === 'en_attente' || badge === 'nouveau' ? 'yellow' : 'gray'}>{badge}</Badge><div className="row-actions">{children}</div></div>;
}

createRoot(document.getElementById('root')).render(<App />);
