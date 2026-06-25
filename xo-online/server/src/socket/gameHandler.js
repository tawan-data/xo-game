import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

const rooms = new Map(); // roomId -> { players: [], board: [], currentPlayer: null, bet: 0 }
const matchmakingQueue = []; // [{ userId, socketId, bet }]

export function initializeSocket(io, prisma) {
  io.on('connection', (socket) => {
    console.log(`🔌 User connected: ${socket.id}`);

    // Authenticate socket connection
    socket.on('authenticate', async (data) => {
      try {
        const token = data.token;
        if (!token) return;

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        socket.userId = decoded.userId;
        socket.username = decoded.username;
        socket.role = decoded.role;

        socket.emit('authenticated', { success: true });
      } catch (error) {
        socket.emit('authenticated', { success: false, error: 'Invalid token' });
      }
    });

    // Join matchmaking queue
    socket.on('match:join', async (data) => {
      const { bet = 0, mode = 'ONLINE' } = data;

      if (!socket.userId) {
        return socket.emit('error', { message: 'Must be authenticated' });
      }

      // Check user coins
      const user = await prisma.user.findUnique({ where: { id: socket.userId } });
      if (!user || user.coins < bet) {
        return socket.emit('error', { message: 'Insufficient coins' });
      }

      matchmakingQueue.push({
        userId: socket.userId,
        username: socket.username,
        socketId: socket.id,
        bet,
        mode,
      });

      socket.emit('match:queue', { position: matchmakingQueue.length });

      // Try to find a match
      if (matchmakingQueue.length >= 2) {
        const player1 = matchmakingQueue.shift();
        const player2 = matchmakingQueue.shift();

        const roomId = `room_${Date.now()}`;
        
        // Create game session in database
        const game = await prisma.game.create({
          data: {
            player1Id: player1.userId,
            player2Id: player2.userId,
            mode: mode,
            bet: player1.bet + player2.bet,
          },
        });

        rooms.set(roomId, {
          gameId: game.id,
          players: [
            { userId: player1.userId, username: player1.username, socketId: player1.socketId, symbol: 'X' },
            { userId: player2.userId, username: player2.username, socketId: player2.socketId, symbol: 'O' },
          ],
          board: Array(9).fill(null),
          currentPlayer: player1.userId,
          bet: player1.bet + player2.bet,
        });

        // Join room
        socket.join(roomId);
        io.sockets.sockets.get(player1.socketId)?.join(roomId);

        // Notify both players
        io.to(player1.socketId).emit('match:found', {
          roomId,
          opponent: player2.username,
          symbol: 'X',
          bet: player1.bet + player2.bet,
        });

        io.to(player2.socketId).emit('match:found', {
          roomId,
          opponent: player1.username,
          symbol: 'O',
          bet: player1.bet + player2.bet,
        });
      }
    });

    // Make a move
    socket.on('match:move', async (data) => {
      const { roomId, index } = data;

      if (!rooms.has(roomId)) {
        return socket.emit('error', { message: 'Room not found' });
      }

      const room = rooms.get(roomId);
      
      if (room.currentPlayer !== socket.userId) {
        return socket.emit('error', { message: 'Not your turn' });
      }

      if (room.board[index] !== null) {
        return socket.emit('error', { message: 'Cell already occupied' });
      }

      // Update board
      const player = room.players.find(p => p.userId === socket.userId);
      room.board[index] = player.symbol;
      room.currentPlayer = room.players.find(p => p.userId !== socket.userId).userId;

      // Save to database
      await prisma.game.update({
        where: { id: room.gameId },
        data: { board: room.board },
      });

      // Broadcast move
      io.to(roomId).emit('match:move', {
        index,
        symbol: player.symbol,
        nextPlayer: room.currentPlayer,
      });

      // Check for winner
      const winner = checkWinner(room.board);
      if (winner) {
        await handleGameEnd(roomId, winner, prisma, io);
      } else if (!room.board.includes(null)) {
        await handleGameEnd(roomId, 'DRAW', prisma, io);
      }
    });

    // Chat message
    socket.on('chat:message', async (data) => {
      const { roomId, content } = data;

      if (!socket.userId || !content.trim()) return;

      // Basic profanity filter
      const filteredContent = filterProfanity(content);

      await prisma.chatMessage.create({
        data: {
          roomId,
          userId: socket.userId,
          content: filteredContent,
        },
      });

      io.to(roomId).emit('chat:message', {
        username: socket.username,
        content: filteredContent,
        timestamp: new Date().toISOString(),
      });
    });

    // Leave room
    socket.on('room:leave', (data) => {
      const { roomId } = data;
      if (rooms.has(roomId)) {
        socket.leave(roomId);
        io.to(roomId).emit('opponent:left');
        rooms.delete(roomId);
      }
    });

    // Disconnect
    socket.on('disconnect', () => {
      console.log(`🔌 User disconnected: ${socket.id}`);

      // Remove from matchmaking queue
      const queueIndex = matchmakingQueue.findIndex(q => q.socketId === socket.id);
      if (queueIndex > -1) {
        matchmakingQueue.splice(queueIndex, 1);
      }

      // Handle active games
      rooms.forEach((room, roomId) => {
        if (room.players.some(p => p.socketId === socket.id)) {
          io.to(roomId).emit('opponent:left');
          rooms.delete(roomId);
        }
      });
    });
  });
}

function checkWinner(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // columns
    [0, 4, 8], [2, 4, 6], // diagonals
  ];

  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }

  return null;
}

async function handleGameEnd(roomId, result, prisma, io) {
  const room = rooms.get(roomId);
  if (!room) return;

  const game = await prisma.game.findUnique({ where: { id: room.gameId } });
  
  let winnerId = null;
  if (result !== 'DRAW') {
    const winner = room.players.find(p => p.symbol === result);
    winnerId = winner?.userId;
  }

  // Update game status
  await prisma.game.update({
    where: { id: room.gameId },
    data: {
      status: 'COMPLETED',
      winnerId,
    },
  });

  // Distribute coins
  if (result !== 'DRAW') {
    const winner = room.players.find(p => p.symbol === result);
    const loser = room.players.find(p => p.symbol !== result);

    if (winner && loser) {
      // Calculate house fee (5% for VIP+, 10% for others)
      const winnerUser = await prisma.user.findUnique({ where: { id: winner.userId } });
      const houseFeePercent = winnerUser?.role === 'VIP_PLUS' ? 0.05 : 0.10;
      const houseFee = Math.floor(room.bet * houseFeePercent);
      const prize = room.bet - houseFee;

      // Update winner coins
      await prisma.user.update({
        where: { id: winner.userId },
        data: {
          coins: { increment: prize },
          wins: { increment: 1 },
        },
      });

      // Update loser coins
      await prisma.user.update({
        where: { id: loser.userId },
        data: { losses: { increment: 1 } },
      });

      // Record transactions
      await prisma.transaction.createMany({
        data: [
          { userId: winner.userId, amount: prize, type: 'WIN', description: `Won match against ${loser.username}` },
          { userId: loser.userId, amount: -game.bet / 2, type: 'LOSS', description: `Lost match against ${winner.username}` },
          { userId: 1, amount: houseFee, type: 'HOUSE_FEE', description: 'House fee from match' }, // Assuming admin ID 1
        ],
      });

      io.to(roomId).emit('match:end', {
        result: 'WIN',
        winner: winner.username,
        prize,
        houseFee,
      });
    }
  } else {
    // Draw - refund bets minus small fee
    for (const player of room.players) {
      const refund = Math.floor(game.bet / 2 * 0.9);
      await prisma.user.update({
        where: { id: player.userId },
        data: {
          coins: { increment: refund },
          draws: { increment: 1 },
        },
      });

      await prisma.transaction.create({
        data: {
          userId: player.userId,
          amount: refund,
          type: 'DAILY',
          description: 'Draw refund',
        },
      });
    }

    io.to(roomId).emit('match:end', { result: 'DRAW' });
  }

  rooms.delete(roomId);
}

function filterProfanity(text) {
  const badWords = ['badword1', 'badword2']; // Replace with actual list
  let filtered = text;
  badWords.forEach(word => {
    const regex = new RegExp(word, 'gi');
    filtered = filtered.replace(regex, '*'.repeat(word.length));
  });
  return filtered;
}
