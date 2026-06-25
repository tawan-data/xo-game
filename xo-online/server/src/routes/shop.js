import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Get all skins
router.get('/skins', async (req, res) => {
  try {
    const skins = await prisma.skin.findMany({
      orderBy: { tier: 'asc' },
    });
    res.json(skins);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch skins' });
  }
});

// Get user's skins
router.get('/skins/my-skins', authMiddleware, async (req, res) => {
  try {
    const userSkins = await prisma.userSkin.findMany({
      where: { userId: req.user.userId },
      include: { skin: true },
    });
    res.json(userSkins);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user skins' });
  }
});

// Purchase skin
router.post('/skins/:id/purchase', authMiddleware, async (req, res) => {
  try {
    const skinId = parseInt(req.params.id);
    const skin = await prisma.skin.findUnique({ where: { id: skinId } });

    if (!skin) {
      return res.status(404).json({ error: 'Skin not found' });
    }

    // Check if already owned
    const existing = await prisma.userSkin.findUnique({
      where: { userId_skinId: { userId: req.user.userId, skinId } },
    });

    if (existing) {
      return res.status(400).json({ error: 'Already own this skin' });
    }

    // Check tier requirement
    const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
    const tierOrder = ['FREE', 'VIP', 'VIP_PLUS', 'ADMIN', 'OWNER'];
    const userTierIndex = tierOrder.indexOf(user.role === 'VIP_PLUS' ? 'VIP_PLUS' : user.role === 'VIP' ? 'VIP' : 'FREE');
    const requiredTierIndex = tierOrder.indexOf(skin.tier);

    if (requiredTierIndex > userTierIndex && skin.price > 0) {
      return res.status(403).json({ error: 'Insufficient tier. Upgrade to unlock.' });
    }

    // Deduct coins if has price
    if (skin.price > 0 && user.coins < skin.price) {
      return res.status(400).json({ error: 'Insufficient coins' });
    }

    await prisma.$transaction([
      prisma.userSkin.create({
        data: { userId: req.user.userId, skinId },
      }),
      ...(skin.price > 0 ? [
        prisma.user.update({
          where: { id: req.user.userId },
          data: { coins: { decrement: skin.price } },
        }),
        prisma.transaction.create({
          data: {
            userId: req.user.userId,
            amount: -skin.price,
            type: 'BET',
            description: `Purchased skin: ${skin.name}`,
          },
        }),
      ] : []),
    ]);

    res.json({ message: 'Skin purchased successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to purchase skin' });
  }
});

// Equip skin
router.post('/skins/:id/equip', authMiddleware, async (req, res) => {
  try {
    const { type } = req.body; // 'X' or 'O'
    const skinId = parseInt(req.params.id);

    const userSkin = await prisma.userSkin.findUnique({
      where: { userId_skinId: { userId: req.user.userId, skinId } },
    });

    if (!userSkin) {
      return res.status(404).json({ error: 'Skin not owned' });
    }

    // Unequip other skins of same type
    await prisma.userSkin.updateMany({
      where: { userId: req.user.userId },
      data: { [type === 'X' ? 'equippedX' : 'equippedO']: false },
    });

    // Equip selected skin
    await prisma.userSkin.update({
      where: { id: userSkin.id },
      data: { [type === 'X' ? 'equippedX' : 'equippedO']: true },
    });

    res.json({ message: 'Skin equipped' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to equip skin' });
  }
});

export default router;
