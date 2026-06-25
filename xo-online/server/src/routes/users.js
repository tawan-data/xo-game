import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Get user profile
router.get('/:username', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { username: req.params.username },
      include: {
        userSkins: { include: { skin: true } },
        achievements: { include: { achievement: true } },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      id: user.id,
      username: user.username,
      role: user.role,
      coins: user.coins,
      eloRating: user.eloRating,
      wins: user.wins,
      losses: user.losses,
      draws: user.draws,
      userSkins: user.userSkins,
      achievements: user.achievements,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Get leaderboard
router.get('/leaderboard', async (req, res) => {
  try {
    const { sortBy = 'eloRating', limit = 50 } = req.query;
    
    const users = await prisma.user.findMany({
      where: { isBanned: false },
      orderBy: { [sortBy]: 'desc' },
      take: parseInt(limit),
      select: {
        id: true,
        username: true,
        role: true,
        coins: true,
        eloRating: true,
        wins: true,
        losses: true,
        draws: true,
      },
    });

    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

// Get transaction history
router.get('/transactions', authMiddleware, async (req, res) => {
  try {
    const transactions = await prisma.transaction.findMany({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

export default router;
