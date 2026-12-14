const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { corsOrigin } = require('./auth');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      credentials: true,
    },
  });

  // Middleware JWT pour Socket.io
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) {
        return next(new Error('Authentication error: Token missing'));
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'danni_express_jwt_secret_tres_long_2024');
      socket.user = decoded;
      next();
    } catch (err) {
      next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join('user_' + socket.user.id); // Room privée
    if (socket.user.role === 'admin') socket.join('admin');
    if (socket.user.role === 'dispatch') socket.join('dispatch');
    if (socket.user.role === 'magasinier') socket.join('magasinier');
    if (socket.user.role === 'livreur') {
      socket.join('livreurs');
      socket.join('livreurs_libres');
    }
    if (socket.user.role === 'partenaire') socket.join('partenaires');

    socket.on('rejoindre_livraison', (id) => socket.join('livraison_' + id));
  });

  return io;
}

function getIO() {
  return io;
}

module.exports = { initSocket, getIO };
