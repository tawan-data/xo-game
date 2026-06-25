import express from 'express';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Get game history for user
router.get('/history', async (req, res) => {
  try {
    const { userId, page = 1, limit = 20 } = req.query;
    
    if (!userId) {
      return res.status(400).json({ error: 'User ID required' });
    }

    const games = await prisma.game.findMany({
      where: {
        OR: [
          { player1Id: parseInt(userId) },
          { player2Id: parseInt(userId) },
        ],
      },
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit),
      orderBy: { createdAt: 'desc' },
      include: {
        player1: { select: { username: true } },
        player2: { select: { username: true } },
        winner: { select: { username: true } },
      },
    });

    const total = await prisma.game.count({
      where: {
        OR: [
          { player1Id: parseInt(userId) },
          { player2Id: parseInt(userId) },
        ],
      },
    });

    res.json({ games, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch game history' });
  }
});

// Get active games count
router.get('/stats', async (req, res) => {
  try {
    const [activeGames, todayGames, totalGames] = await Promise.all([
      prisma.game.count({ where: { status: 'ACTIVE' } }),
      prisma.game.count({
        where: {
          createdAt: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
          },
        },
      }),
      prisma.game.count(),
    ]);

    res.json({
      activeGames,
      todayGames,
      totalGames,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

export default router;
