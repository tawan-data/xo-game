import express from 'express';
import { authMiddleware, roleGuard } from '../middleware/authMiddleware.js';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Get dashboard stats (Admin+)
router.get('/stats', authMiddleware, roleGuard('ADMIN', 'CO_OWNER', 'OWNER'), async (req, res) => {
  try {
    const [totalUsers, activeGames, totalCoins, todayGames] = await Promise.all([
      prisma.user.count(),
      prisma.game.count({ where: { status: 'ACTIVE' } }),
      prisma.user.aggregate({ _sum: { coins: true } }),
      prisma.game.count({
        where: {
          createdAt: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
          },
        },
      }),
    ]);

    res.json({
      totalUsers,
      activeGames,
      totalCoins: totalCoins._sum.coins || 0,
      todayGames,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Get all users (Admin+)
router.get('/users', authMiddleware, roleGuard('ADMIN', 'CO_OWNER', 'OWNER'), async (req, res) => {
  try {
    const { search, role, page = 1, limit = 20 } = req.query;
    
    const where = {};
    if (search) {
      where.username = { contains: search, mode: 'insensitive' };
    }
    if (role) {
      where.role = role;
    }

    const users = await prisma.user.findMany({
      where,
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit),
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        coins: true,
        eloRating: true,
        isBanned: true,
        banReason: true,
        createdAt: true,
      },
    });

    const total = await prisma.user.count({ where });

    res.json({ users, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Update user role (Owner only)
router.patch('/users/:id/role', authMiddleware, roleGuard('OWNER'), async (req, res) => {
  try {
    const { role } = req.body;
    const userId = parseInt(req.params.id);

    const validRoles = ['GUEST', 'MEMBER', 'VIP', 'VIP_PLUS', 'MODERATOR', 'SR_MODERATOR', 'ADMIN', 'CO_OWNER', 'OWNER'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { role },
    });

    // Log action
    await prisma.auditLog.create({
      data: {
        adminId: req.user.userId,
        action: 'ROLE_CHANGE',
        targetUserId: userId,
        metadata: { newRole: role },
      },
    });

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update role' });
  }
});

// Ban/unban user (Admin+)
router.patch('/users/:id/ban', authMiddleware, roleGuard('ADMIN', 'CO_OWNER', 'OWNER'), async (req, res) => {
  try {
    const { isBanned, banReason } = req.body;
    const userId = parseInt(req.params.id);

    const user = await prisma.user.update({
      where: { id: userId },
      data: { isBanned, banReason: isBanned ? banReason : null },
    });

    // Log action
    await prisma.auditLog.create({
      data: {
        adminId: req.user.userId,
        action: isBanned ? 'BAN' : 'UNBAN',
        targetUserId: userId,
        metadata: { reason: banReason },
      },
    });

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update ban status' });
  }
});

// Adjust coins (Admin+)
router.patch('/users/:id/coins', authMiddleware, roleGuard('ADMIN', 'CO_OWNER', 'OWNER'), async (req, res) => {
  try {
    const { amount, type = 'ADMIN_GRANT', description } = req.body;
    const userId = parseInt(req.params.id);

    const user = await prisma.user.update({
      where: { id: userId },
      data: { coins: { increment: amount } },
    });

    await prisma.transaction.create({
      data: {
        userId,
        amount,
        type,
        description: description || `Admin adjustment by ${req.user.username}`,
      },
    });

    // Log action
    await prisma.auditLog.create({
      data: {
        adminId: req.user.userId,
        action: 'COIN_ADJUSTMENT',
        targetUserId: userId,
        metadata: { amount, type },
      },
    });

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to adjust coins' });
  }
});

// Get audit logs (Admin+)
router.get('/audit-logs', authMiddleware, roleGuard('ADMIN', 'CO_OWNER', 'OWNER'), async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    
    const logs = await prisma.auditLog.findMany({
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit),
      orderBy: { createdAt: 'desc' },
      include: {
        admin: {
          select: { username: true },
        },
      },
    });

    const total = await prisma.auditLog.count();

    res.json({ logs, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

export default router;
