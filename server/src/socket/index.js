const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer);

  io.use((socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token, process.env.ACCESS_TOKEN_SECRET);
      socket.data.id_user = Number(payload.UserInfo?.id_user);
      if (!socket.data.id_user) throw new Error('id manquant');
      next();
    } catch (error) {
      console.log('[socket] refus', error.message);
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', socket => {
    socket.join(`user:${socket.data.id_user}`);

    // Les rooms open:* servent seulement à éviter un push, aucun message n'y est diffusé
    const leaveOpen = () => [...socket.rooms]
      .filter(r => r.startsWith('open:'))
      .forEach(r => socket.leave(r));

    socket.on('conversation:open', id => {
      leaveOpen();
      if (Number.isInteger(id) && id > 0) socket.join(`open:${id}`);
    });
    socket.on('conversation:close', leaveOpen);
  });

  return io;
}

function getIO() {
  if (!io) throw new Error('Socket non initialisé');
  return io;
}

module.exports = { initSocket, getIO };