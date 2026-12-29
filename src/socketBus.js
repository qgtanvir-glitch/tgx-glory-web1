let io = null;
function setIO(server) {
  const { Server } = require('socket.io');
  io = new Server(server, { cors: { origin: true } });
  io.on('connection', (socket) => {
    socket.emit('hello', { ok: true, ts: Date.now() });
  });
  return io;
}
function emit(event, payload) {
  if (io) io.emit(event, { ...payload, ts: Date.now() });
}
module.exports = { setIO, emit };
