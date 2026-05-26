# Danni Express

Application React + Node/Express + MySQL pour la gestion de stockage, destockage et livraison.

## Prerequis

- XAMPP lance avec MySQL actif
- Base MySQL existante: `danni_express`
- Node.js installe

## Installation

```powershell
cd "C:\xampp\htdocs\danni express"
npm.cmd install
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
```

## Configuration

Modifier `backend/.env` si besoin:

```env
DB_NAME=danni_express
DB_USER=root
DB_PASSWORD=
ADMIN_EMAIL=admin@danniexpress.cm
ADMIN_PASSWORD=AdminDanni2024!
```

Au premier lancement, Sequelize cree ou ajuste les tables et cree l'admin.

## Lancement

Terminal 1:

```powershell
cd "C:\xampp\htdocs\danni express\backend"
npm.cmd run dev
```

Terminal 2:

```powershell
cd "C:\xampp\htdocs\danni express\frontend"
npm.cmd run dev
```

Frontend: http://localhost:5173
Backend: http://localhost:5050/api/health

## Acces admin par defaut

- Email: `admin@danniexpress.cm`
- Mot de passe: `AdminDanni2024!`

## Notes

- Les fichiers uploades sont stockes dans `backend/src/uploads`.
- Les images d'accueil sont servies depuis `frontend/public`.
- Le systeme d'acceptation livreur utilise une transaction Sequelize avec verrou de ligne MySQL.
