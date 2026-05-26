import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { DataTypes, Op, Sequelize } from 'sequelize';
import PDFDocument from 'pdfkit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, process.env.UPLOAD_PATH?.replace(/^src[\\/]/, '') || 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 3306,
  dialect: 'mysql',
  logging: false,
});

const User = sequelize.define('User', {
  nom: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  mot_de_passe: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.ENUM('admin', 'partenaire', 'livreur'), allowNull: false },
  statut: { type: DataTypes.ENUM('en_attente', 'actif', 'suspendu', 'rejete'), defaultValue: 'en_attente' },
  date_validation: DataTypes.DATE,
  valide_par: DataTypes.INTEGER,
}, { tableName: 'users', underscored: true });

const Partenaire = sequelize.define('Partenaire', {
  raison_sociale: DataTypes.STRING,
  telephone: DataTypes.STRING,
  adresse: DataTypes.TEXT,
  ville: DataTypes.STRING,
  type_activite: DataTypes.STRING,
  description_activite: DataTypes.TEXT,
  document_path: DataTypes.STRING,
}, { tableName: 'partenaires', underscored: true });

const Livreur = sequelize.define('Livreur', {
  telephone: DataTypes.STRING,
  adresse: DataTypes.TEXT,
  type_vehicule: DataTypes.STRING,
  numero_permis: DataTypes.STRING,
  permis_path: DataTypes.STRING,
  zones_couverture: DataTypes.TEXT,
  disponible: { type: DataTypes.BOOLEAN, defaultValue: false },
  note_moyenne: { type: DataTypes.FLOAT, defaultValue: 0 },
}, { tableName: 'livreurs', underscored: true });

const Stock = sequelize.define('Stock', {
  nom_produit: { type: DataTypes.STRING, allowNull: false },
  description: DataTypes.TEXT,
  quantite_initiale: { type: DataTypes.INTEGER, allowNull: false },
  quantite_disponible: { type: DataTypes.INTEGER, allowNull: false },
  prix_unitaire: { type: DataTypes.INTEGER, allowNull: false },
  valeur_totale: { type: DataTypes.INTEGER, allowNull: false },
  photo_path: DataTypes.STRING,
  verrouille: { type: DataTypes.BOOLEAN, defaultValue: true },
  date_entree: { type: DataTypes.DATE, defaultValue: Sequelize.NOW },
}, { tableName: 'stocks', underscored: true });

const Livraison = sequelize.define('Livraison', {
  reference: { type: DataTypes.STRING, unique: true },
  type: { type: DataTypes.ENUM('partenaire', 'client'), defaultValue: 'partenaire' },
  client_nom: DataTypes.STRING,
  client_telephone: DataTypes.STRING,
  produit_nom: DataTypes.STRING,
  quantite: { type: DataTypes.INTEGER, defaultValue: 1 },
  adresse_collecte: DataTypes.TEXT,
  ville_collecte: DataTypes.STRING,
  adresse_livraison: DataTypes.TEXT,
  ville_livraison: DataTypes.STRING,
  destinataire_nom: DataTypes.STRING,
  destinataire_telephone: DataTypes.STRING,
  frais_expedition: { type: DataTypes.INTEGER, defaultValue: 0 },
  description_colis: DataTypes.TEXT,
  statut: { type: DataTypes.ENUM('en_attente', 'attribuee', 'en_cours', 'livre', 'annule', 'en_litige'), defaultValue: 'en_attente' },
  heure_debut: DataTypes.DATE,
  heure_fin: DataTypes.DATE,
  duree_livraison: DataTypes.INTEGER,
  numero_suivi: { type: DataTypes.STRING, unique: true },
  diffusee: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { tableName: 'livraisons', underscored: true });

const DemandeClient = sequelize.define('DemandeClient', {
  numero_suivi: { type: DataTypes.STRING, unique: true },
  type: { type: DataTypes.ENUM('expedition', 'ramassage'), allowNull: false },
  nom_expediteur: DataTypes.STRING,
  telephone_expediteur: DataTypes.STRING,
  ville_depart: DataTypes.STRING,
  ville_arrivee: DataTypes.STRING,
  point_a: DataTypes.TEXT,
  point_b: DataTypes.TEXT,
  destinataire_nom: DataTypes.STRING,
  destinataire_telephone: DataTypes.STRING,
  description_colis: DataTypes.TEXT,
  statut: { type: DataTypes.ENUM('nouveau', 'en_traitement', 'traite'), defaultValue: 'nouveau' },
}, { tableName: 'demandes_clients', underscored: true });

const Commentaire = sequelize.define('Commentaire', {
  auteur_type: DataTypes.STRING,
  auteur_id: DataTypes.INTEGER,
  note: DataTypes.INTEGER,
  etat_colis: DataTypes.STRING,
  commentaire: DataTypes.TEXT,
  photo_path: DataTypes.STRING,
  litige_ouvert: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { tableName: 'commentaires_livraisons', underscored: true });

const Litige = sequelize.define('Litige', {
  statut: { type: DataTypes.ENUM('ouvert', 'en_cours', 'resolu', 'rejete'), defaultValue: 'ouvert' },
  resolution: DataTypes.STRING,
  motif_resolution: DataTypes.TEXT,
  traite_par: DataTypes.INTEGER,
}, { tableName: 'litiges', underscored: true });

const Notification = sequelize.define('Notification', {
  destinataire_id: DataTypes.INTEGER,
  destinataire_role: DataTypes.STRING,
  type: DataTypes.STRING,
  titre: DataTypes.STRING,
  message: DataTypes.TEXT,
  lu: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { tableName: 'notifications', underscored: true });

const Facture = sequelize.define('Facture', {
  montant: DataTypes.INTEGER,
  pdf_path: DataTypes.STRING,
}, { tableName: 'factures', underscored: true });

User.hasOne(Partenaire, { foreignKey: 'user_id' });
Partenaire.belongsTo(User, { foreignKey: 'user_id' });
User.hasOne(Livreur, { foreignKey: 'user_id' });
Livreur.belongsTo(User, { foreignKey: 'user_id' });
Partenaire.hasMany(Stock, { foreignKey: 'partenaire_id' });
Stock.belongsTo(Partenaire, { foreignKey: 'partenaire_id' });
Partenaire.hasMany(Livraison, { foreignKey: 'partenaire_id' });
Livraison.belongsTo(Partenaire, { foreignKey: 'partenaire_id' });
Stock.hasMany(Livraison, { foreignKey: 'stock_id' });
Livraison.belongsTo(Stock, { foreignKey: 'stock_id' });
Livreur.hasMany(Livraison, { foreignKey: 'livreur_id' });
Livraison.belongsTo(Livreur, { foreignKey: 'livreur_id' });
Livraison.hasMany(Commentaire, { foreignKey: 'livraison_id' });
Commentaire.belongsTo(Livraison, { foreignKey: 'livraison_id' });
Livraison.hasMany(Litige, { foreignKey: 'livraison_id' });
Litige.belongsTo(Livraison, { foreignKey: 'livraison_id' });
Commentaire.hasOne(Litige, { foreignKey: 'commentaire_id' });
Facture.belongsTo(Livraison, { foreignKey: 'livraison_id' });
Facture.belongsTo(Partenaire, { foreignKey: 'partenaire_id' });
Notification.belongsTo(Livraison, { foreignKey: 'livraison_id' });

const app = express();
const httpServer = createServer(app);
const allowedOrigins = new Set([
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
].filter(Boolean));
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
};
const io = new Server(httpServer, { cors: corsOptions });
app.set('io', io);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(uploadDir));
app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: 8 }));

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: Number(process.env.MAX_FILE_SIZE || 5_242_880) },
  fileFilter: (_req, file, cb) => cb(null, /image|pdf/.test(file.mimetype)),
});

const publicUser = (u) => u && ({ id: u.id, nom: u.nom, email: u.email, role: u.role, statut: u.statut });
const tokenFor = (u) => jwt.sign(publicUser(u), process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '24h' });
const ref = () => `DNX-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
const auth = (roles = []) => async (req, res, next) => {
  try {
    const raw = req.headers.authorization?.replace('Bearer ', '');
    if (!raw) return res.status(401).json({ message: 'Authentification requise' });
    const decoded = jwt.verify(raw, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.id, { include: [Partenaire, Livreur] });
    if (!user || user.statut !== 'actif') return res.status(403).json({ message: 'Compte inactif ou suspendu' });
    if (roles.length && !roles.includes(user.role)) return res.status(403).json({ message: 'Acces refuse' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Session invalide' });
  }
};

async function notify({ userId, role, type, titre, message, livraisonId }) {
  const notif = await Notification.create({ destinataire_id: userId, destinataire_role: role, type, titre, message, livraison_id: livraisonId || null });
  io.to(userId ? `user:${userId}` : `role:${role}`).emit('notification_generale', notif);
  return notif;
}

async function seedAdmin() {
  const [admin, created] = await User.findOrCreate({
    where: { email: process.env.ADMIN_EMAIL },
    defaults: {
      nom: process.env.ADMIN_NOM || 'Administrateur Danni Express',
      email: process.env.ADMIN_EMAIL,
      mot_de_passe: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
      role: 'admin',
      statut: 'actif',
      date_validation: new Date(),
    },
  });
  if (!created) {
    admin.statut = 'actif';
    admin.role = 'admin';
    admin.nom = process.env.ADMIN_NOM || admin.nom;
    admin.mot_de_passe = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await admin.save();
  }
}

io.on('connection', (socket) => {
  socket.on('rejoindre_room', ({ userId, role }) => {
    if (userId) socket.join(`user:${userId}`);
    if (role) socket.join(`role:${role}`);
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'Danni Express' }));
app.get('/api/auth/me', auth(), (req, res) => res.json({ user: publicUser(req.user), partenaire: req.user.Partenaire, livreur: req.user.Livreur }));
app.post('/api/auth/login', async (req, res) => {
  const user = await User.findOne({ where: { email: req.body.email } });
  if (!user || !(await bcrypt.compare(req.body.mot_de_passe || '', user.mot_de_passe))) return res.status(401).json({ message: 'Email ou mot de passe incorrect' });
  if (user.statut !== 'actif') return res.status(403).json({ message: `Compte ${user.statut}. Validation admin requise.` });
  res.json({ token: tokenFor(user), user: publicUser(user) });
});
app.post('/api/auth/inscription-partenaire', upload.single('document'), async (req, res) => {
  const { nom, email, mot_de_passe, raison_sociale, telephone, adresse, ville, type_activite, description_activite } = req.body;
  const user = await User.create({ nom, email, mot_de_passe: await bcrypt.hash(mot_de_passe, 12), role: 'partenaire' });
  await Partenaire.create({ user_id: user.id, raison_sociale, telephone, adresse, ville, type_activite, description_activite, document_path: req.file?.filename });
  io.to('role:admin').emit('nouvelle_inscription', publicUser(user));
  res.status(201).json({ message: 'Votre demande a bien ete prise en compte. Veuillez patienter entre 30 minutes et 1 heure.' });
});
app.post('/api/auth/inscription-livreur', upload.single('permis'), async (req, res) => {
  const { nom, email, mot_de_passe, telephone, adresse, type_vehicule, numero_permis, zones_couverture } = req.body;
  const user = await User.create({ nom, email, mot_de_passe: await bcrypt.hash(mot_de_passe, 12), role: 'livreur' });
  await Livreur.create({ user_id: user.id, telephone, adresse, type_vehicule, numero_permis, zones_couverture, permis_path: req.file?.filename });
  io.to('role:admin').emit('nouvelle_inscription', publicUser(user));
  res.status(201).json({ message: 'Votre demande a bien ete prise en compte. Veuillez patienter entre 30 minutes et 1 heure.' });
});

app.post('/api/public/demandes', async (req, res) => {
  const demande = await DemandeClient.create({ ...req.body, numero_suivi: ref() });
  io.to('role:admin').emit('notification_generale', { titre: 'Nouvelle demande client', message: demande.numero_suivi });
  res.status(201).json({ message: 'Demande recue', numero_suivi: demande.numero_suivi, demande });
});
app.get('/api/public/suivi/:numero', async (req, res) => {
  const demande = await DemandeClient.findOne({ where: { numero_suivi: req.params.numero } });
  const livraison = await Livraison.findOne({ where: { numero_suivi: req.params.numero }, include: [Livreur, Stock, Partenaire] });
  if (!demande && !livraison) return res.status(404).json({ message: 'Numero de suivi introuvable' });
  res.json({ demande, livraison });
});

app.get('/api/admin/dashboard/stats', auth(['admin']), async (_req, res) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  res.json({
    livraisonsJour: await Livraison.count({ where: { created_at: { [Op.gte]: today } } }),
    enCours: await Livraison.count({ where: { statut: 'en_cours' } }),
    partenairesActifs: await User.count({ where: { role: 'partenaire', statut: 'actif' } }),
    livreursDisponibles: await Livreur.count({ where: { disponible: true } }),
    demandesEnAttente: await DemandeClient.count({ where: { statut: 'nouveau' } }),
    litigesOuverts: await Litige.count({ where: { statut: ['ouvert', 'en_cours'] } }),
  });
});
app.get('/api/admin/inscriptions', auth(['admin']), async (req, res) => {
  const where = req.query.statut ? { statut: req.query.statut } : { role: ['partenaire', 'livreur'] };
  res.json(await User.findAll({ where, include: [Partenaire, Livreur], order: [['created_at', 'DESC']] }));
});
app.put('/api/admin/inscriptions/:id/approuver', auth(['admin']), async (req, res) => {
  const user = await User.findByPk(req.params.id);
  user.statut = 'actif'; user.date_validation = new Date(); user.valide_par = req.user.id; await user.save();
  await notify({ userId: user.id, role: user.role, type: 'validation', titre: 'Compte approuve', message: 'Votre compte Danni Express est actif.' });
  res.json({ user: publicUser(user) });
});
app.put('/api/admin/inscriptions/:id/rejeter', auth(['admin']), async (req, res) => {
  const user = await User.findByPk(req.params.id); user.statut = 'rejete'; await user.save();
  res.json({ user: publicUser(user), motif: req.body.motif || '' });
});
app.put('/api/admin/inscriptions/:id/suspendre', auth(['admin']), async (req, res) => {
  const user = await User.findByPk(req.params.id); user.statut = 'suspendu'; await user.save();
  res.json({ user: publicUser(user) });
});
app.get('/api/admin/partenaires', auth(['admin']), async (_req, res) => res.json(await Partenaire.findAll({ include: [User, Stock] })));
app.post('/api/admin/partenaires', auth(['admin']), async (req, res) => {
  const user = await User.create({ nom: req.body.nom, email: req.body.email, mot_de_passe: await bcrypt.hash(req.body.mot_de_passe, 12), role: 'partenaire', statut: 'actif', date_validation: new Date(), valide_par: req.user.id });
  const partenaire = await Partenaire.create({ ...req.body, user_id: user.id });
  res.status(201).json({ user: publicUser(user), partenaire });
});
app.get('/api/admin/livreurs', auth(['admin']), async (_req, res) => res.json(await Livreur.findAll({ include: [User] })));
app.get('/api/admin/livreurs/disponibles', auth(['admin']), async (_req, res) => res.json(await Livreur.findAll({ where: { disponible: true }, include: [User] })));
app.post('/api/admin/livreurs', auth(['admin']), async (req, res) => {
  const user = await User.create({ nom: req.body.nom, email: req.body.email, mot_de_passe: await bcrypt.hash(req.body.mot_de_passe, 12), role: 'livreur', statut: 'actif', date_validation: new Date(), valide_par: req.user.id });
  const livreur = await Livreur.create({ ...req.body, user_id: user.id });
  res.status(201).json({ user: publicUser(user), livreur });
});
app.get('/api/admin/demandes-clients', auth(['admin']), async (_req, res) => res.json(await DemandeClient.findAll({ order: [['created_at', 'DESC']] })));
app.put('/api/admin/demandes-clients/:id/traiter', auth(['admin']), async (req, res) => {
  const d = await DemandeClient.findByPk(req.params.id); d.statut = req.body.statut || 'traite'; await d.save(); res.json(d);
});
app.get('/api/admin/livraisons', auth(['admin']), async (_req, res) => res.json(await Livraison.findAll({ include: [Partenaire, Stock, Livreur], order: [['created_at', 'DESC']] })));
app.put('/api/admin/livraisons/:id/attribuer', auth(['admin']), async (req, res) => {
  const livraison = await Livraison.findByPk(req.params.id);
  livraison.livreur_id = req.body.livreur_id; livraison.statut = 'attribuee'; await livraison.save();
  io.to(`user:${req.body.livreur_user_id || req.body.livreur_id}`).emit('livraison_attribuee', livraison);
  res.json(livraison);
});
app.post('/api/admin/livraisons/:id/diffuser', auth(['admin']), async (req, res) => {
  const livraison = await Livraison.findByPk(req.params.id); livraison.diffusee = true; await livraison.save();
  io.to('role:livreur').emit('nouvelle_livraison_disponible', livraison);
  res.json(livraison);
});
app.get('/api/admin/litiges', auth(['admin']), async (_req, res) => res.json(await Litige.findAll({ include: [Livraison], order: [['created_at', 'DESC']] })));
app.put('/api/admin/litiges/:id/resoudre', auth(['admin']), async (req, res) => {
  const litige = await Litige.findByPk(req.params.id); Object.assign(litige, req.body, { traite_par: req.user.id }); await litige.save(); res.json(litige);
});
app.get('/api/admin/rapports', auth(['admin']), async (_req, res) => res.json({ livraisons: await Livraison.count(), stock: await Stock.sum('valeur_totale'), litiges: await Litige.count() }));
app.get('/api/admin/export/csv/:type', auth(['admin']), async (req, res) => {
  const rows = req.params.type === 'livreurs' ? await Livreur.findAll({ raw: true }) : await Livraison.findAll({ raw: true });
  const csv = rows.length ? [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v => JSON.stringify(v ?? '')).join(','))].join('\n') : '';
  res.header('Content-Type', 'text/csv').send(csv);
});

app.get('/api/partenaire/dashboard/stats', auth(['partenaire']), async (req, res) => {
  const partenaire = req.user.Partenaire;
  res.json({
    produitsStock: await Stock.sum('quantite_disponible', { where: { partenaire_id: partenaire.id } }) || 0,
    valeurStock: await Stock.sum('valeur_totale', { where: { partenaire_id: partenaire.id } }) || 0,
    enCours: await Livraison.count({ where: { partenaire_id: partenaire.id, statut: 'en_cours' } }),
    livrees: await Livraison.count({ where: { partenaire_id: partenaire.id, statut: 'livre' } }),
    annulees: await Livraison.count({ where: { partenaire_id: partenaire.id, statut: 'annule' } }),
  });
});
app.get('/api/partenaire/stocks', auth(['partenaire']), async (req, res) => res.json(await Stock.findAll({ where: { partenaire_id: req.user.Partenaire.id }, order: [['created_at', 'DESC']] })));
app.post('/api/partenaire/stocks', auth(['partenaire']), upload.single('photo'), async (req, res) => {
  const q = Number(req.body.quantite_initiale), p = Number(req.body.prix_unitaire);
  const stock = await Stock.create({ ...req.body, partenaire_id: req.user.Partenaire.id, quantite_initiale: q, quantite_disponible: q, prix_unitaire: p, valeur_totale: q * p, photo_path: req.file?.filename, verrouille: true });
  res.status(201).json(stock);
});
app.get('/api/partenaire/livraisons', auth(['partenaire']), async (req, res) => res.json(await Livraison.findAll({ where: { partenaire_id: req.user.Partenaire.id }, include: [Stock, Livreur], order: [['created_at', 'DESC']] })));
app.post('/api/partenaire/livraisons', auth(['partenaire']), async (req, res) => {
  const livraison = await sequelize.transaction(async (t) => {
    const stock = await Stock.findByPk(req.body.stock_id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!stock || stock.partenaire_id !== req.user.Partenaire.id) throw new Error('Stock introuvable');
    const qty = Number(req.body.quantite);
    if (stock.quantite_disponible < qty) throw new Error('Stock insuffisant');
    stock.quantite_disponible -= qty; await stock.save({ transaction: t });
    return Livraison.create({ ...req.body, reference: ref(), numero_suivi: ref(), type: 'partenaire', partenaire_id: req.user.Partenaire.id, produit_nom: stock.nom_produit }, { transaction: t });
  });
  io.to('role:admin').emit('notification_generale', { titre: 'Nouvelle livraison partenaire', message: livraison.reference });
  res.status(201).json(livraison);
});
app.put('/api/partenaire/livraisons/:id/annuler', auth(['partenaire']), async (req, res) => {
  const livraison = await Livraison.findOne({ where: { id: req.params.id, partenaire_id: req.user.Partenaire.id } });
  if (livraison.statut !== 'en_attente') return res.status(409).json({ message: 'Annulation impossible apres attribution' });
  await sequelize.transaction(async (t) => {
    livraison.statut = 'annule'; await livraison.save({ transaction: t });
    if (livraison.stock_id) await Stock.increment('quantite_disponible', { by: livraison.quantite, where: { id: livraison.stock_id }, transaction: t });
  });
  res.json(livraison);
});
app.post('/api/partenaire/livraisons/:id/commenter', auth(['partenaire']), upload.single('photo'), async (req, res) => {
  const livraison = await Livraison.findByPk(req.params.id);
  if (livraison.statut !== 'livre') return res.status(409).json({ message: 'Commentaire possible apres livraison uniquement' });
  const commentaire = await Commentaire.create({ ...req.body, livraison_id: livraison.id, auteur_type: 'partenaire', auteur_id: req.user.Partenaire.id, photo_path: req.file?.filename });
  if (String(req.body.litige_ouvert) === 'true') {
    livraison.statut = 'en_litige'; await livraison.save();
    await Litige.create({ livraison_id: livraison.id, commentaire_id: commentaire.id });
    io.to('role:admin').emit('nouveau_litige', livraison);
  }
  res.status(201).json(commentaire);
});
app.get('/api/partenaire/factures', auth(['partenaire']), async (req, res) => res.json(await Facture.findAll({ where: { partenaire_id: req.user.Partenaire.id }, include: [Livraison] })));

app.get('/api/livreur/dashboard/stats', auth(['livreur']), async (req, res) => res.json({
  disponibles: await Livraison.count({ where: { diffusee: true, statut: 'en_attente' } }),
  mesMissions: await Livraison.count({ where: { livreur_id: req.user.Livreur.id } }),
  livrees: await Livraison.count({ where: { livreur_id: req.user.Livreur.id, statut: 'livre' } }),
  note: req.user.Livreur.note_moyenne,
}));
app.get('/api/livreur/livraisons/disponibles', auth(['livreur']), async (_req, res) => res.json(await Livraison.findAll({ where: { diffusee: true, statut: 'en_attente' }, include: [Partenaire, Stock] })));
app.post('/api/livreur/livraisons/:id/accepter', auth(['livreur']), async (req, res) => {
  const livraison = await sequelize.transaction(async (t) => {
    const row = await Livraison.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || row.statut !== 'en_attente' || row.livreur_id) throw new Error('Mission deja prise');
    row.livreur_id = req.user.Livreur.id; row.statut = 'attribuee'; await row.save({ transaction: t });
    return row;
  });
  io.to('role:livreur').emit('statut_livraison_change', livraison);
  io.to('role:admin').emit('statut_livraison_change', livraison);
  res.json(livraison);
});
app.get('/api/livreur/livraisons/mes-missions', auth(['livreur']), async (req, res) => res.json(await Livraison.findAll({ where: { livreur_id: req.user.Livreur.id }, include: [Partenaire, Stock], order: [['created_at', 'DESC']] })));
app.put('/api/livreur/livraisons/:id/statut', auth(['livreur']), async (req, res) => {
  const livraison = await Livraison.findOne({ where: { id: req.params.id, livreur_id: req.user.Livreur.id } });
  if (!livraison) return res.status(404).json({ message: 'Mission introuvable' });
  if (req.body.statut === 'en_cours') livraison.heure_debut = new Date();
  if (req.body.statut === 'livre') {
    livraison.heure_fin = new Date();
    livraison.duree_livraison = livraison.heure_debut ? Math.ceil((livraison.heure_fin - livraison.heure_debut) / 60000) : null;
    if (livraison.partenaire_id) await Facture.findOrCreate({ where: { livraison_id: livraison.id }, defaults: { partenaire_id: livraison.partenaire_id, montant: livraison.frais_expedition } });
  }
  livraison.statut = req.body.statut; await livraison.save();
  io.to('role:admin').emit('statut_livraison_change', livraison);
  res.json(livraison);
});
app.get('/api/livreur/notifications', auth(['livreur']), async (req, res) => res.json(await Notification.findAll({ where: { [Op.or]: [{ destinataire_id: req.user.id }, { destinataire_role: 'livreur' }] }, order: [['created_at', 'DESC']] })));
app.put('/api/livreur/disponibilite', auth(['livreur']), async (req, res) => {
  req.user.Livreur.disponible = Boolean(req.body.disponible); await req.user.Livreur.save(); res.json(req.user.Livreur);
});

app.get('/api/partenaire/profil', auth(['partenaire']), (req, res) => res.json({ user: publicUser(req.user), partenaire: req.user.Partenaire }));
app.get('/api/livreur/profil', auth(['livreur']), (req, res) => res.json({ user: publicUser(req.user), livreur: req.user.Livreur }));
app.get('/api/admin/export/pdf/:type', auth(['admin']), async (_req, res) => {
  const doc = new PDFDocument();
  res.setHeader('Content-Type', 'application/pdf');
  doc.pipe(res);
  doc.fontSize(18).text('Rapport Danni Express');
  doc.moveDown().text(`Livraisons: ${await Livraison.count()}`);
  doc.text(`Partenaires: ${await User.count({ where: { role: 'partenaire' } })}`);
  doc.text(`Livreurs: ${await User.count({ where: { role: 'livreur' } })}`);
  doc.end();
});

async function boot() {
  await sequelize.authenticate();
  await sequelize.sync();
  await seedAdmin();
  if (process.argv.includes('--seed-only')) process.exit(0);
  const port = process.env.PORT || 5000;
  httpServer.listen(port, () => console.log(`Danni Express API: http://localhost:${port}`));
}

boot().catch((error) => {
  console.error('Erreur de demarrage:', error.message);
  process.exit(1);
});
