const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const Board = require('../models/Board');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function getBoardRoom(boardId) {
  return `board:${boardId}`;
}

function getRoomUsers(io, room, excludeSocketId = null) {
  const socketIds = io.sockets.adapter.rooms.get(room);
  if (!socketIds) return [];

  const uniqueUsers = new Map();
  for (const id of socketIds) {
    if (excludeSocketId && id === excludeSocketId) continue;
    const clientSocket = io.sockets.sockets.get(id);
    if (clientSocket?.user) {
      uniqueUsers.set(clientSocket.user.id, clientSocket.user);
    }
  }

  return Array.from(uniqueUsers.values());
}

function broadcastPresence(io, boardId, excludeSocketId = null) {
  const room = getBoardRoom(boardId);
  const users = getRoomUsers(io, room, excludeSocketId);
  io.to(room).emit('board:presence', { boardId, users });
}

/**
 * Initializes Socket.IO on the HTTP server with JWT authentication
 * and board-level room authorization.
 */
function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const bearerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.split(' ')[1]
          : null;
      const token = socket.handshake.auth?.token || bearerToken;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const secret = process.env.JWT_SECRET || env.jwtSecret;
      const decoded = jwt.verify(token, secret);
      const user = await User.findById(decoded.userId);

      if (!user) {
        return next(new Error('Invalid user token'));
      }

      socket.user = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      };

      return next();
    } catch {
      return next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('board:join', async (boardId, callback) => {
      try {
        if (typeof boardId !== 'string' || !OBJECT_ID_REGEX.test(boardId)) {
          return callback?.({ ok: false, error: 'Invalid board ID' });
        }

        const board = await Board.findById(boardId);
        if (!board) {
          return callback?.({ ok: false, error: 'Board not found' });
        }

        const userId = socket.user.id;
        const isOwner = board.ownerId.toString() === userId;
        const isMember = board.members.some((m) => m.toString() === userId);

        if (!isOwner && !isMember) {
          return callback?.({ ok: false, error: 'Access denied to this board' });
        }

        await socket.join(getBoardRoom(boardId));
        broadcastPresence(io, boardId);
        return callback?.({ ok: true });
      } catch {
        return callback?.({ ok: false, error: 'Failed to join board room' });
      }
    });

    socket.on('board:leave', async (boardId, callback) => {
      if (typeof boardId === 'string' && OBJECT_ID_REGEX.test(boardId)) {
        await socket.leave(getBoardRoom(boardId));
        broadcastPresence(io, boardId);
      }
      callback?.({ ok: true });
    });

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith('board:')) {
          const boardId = room.slice('board:'.length);
          broadcastPresence(io, boardId, socket.id);
        }
      }
    });
  });

  return io;
}

/**
 * Emits a real-time event to all connected clients in a board room,
 * excluding the originating client socket when x-socket-id is provided.
 */
function emitBoardEvent(req, boardId, eventName, payload) {
  const io = req.app.get('io');
  if (!io || !boardId) return;

  const room = getBoardRoom(boardId.toString());
  const senderSocketId = req.headers['x-socket-id'];

  if (typeof senderSocketId === 'string' && senderSocketId.length > 0) {
    io.to(room).except(senderSocketId).emit(eventName, payload);
  } else {
    io.to(room).emit(eventName, payload);
  }
}

module.exports = {
  initSocket,
  emitBoardEvent,
};
