import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create skins
  const skins = await Promise.all([
    prisma.skin.upsert({
      where: { name: 'Classic' },
      update: {},
      create: { name: 'Classic', tier: 'FREE', cssClass: 'skin-classic', isAnimated: false, price: 0 },
    }),
    prisma.skin.upsert({
      where: { name: 'Neon' },
      update: {},
      create: { name: 'Neon', tier: 'FREE', cssClass: 'skin-neon', isAnimated: true, price: 0 },
    }),
    prisma.skin.upsert({
      where: { name: 'Fire' },
      update: {},
      create: { name: 'Fire', tier: 'VIP', cssClass: 'skin-fire', isAnimated: true, price: 500 },
    }),
    prisma.skin.upsert({
      where: { name: 'Galaxy' },
      update: {},
      create: { name: 'Galaxy', tier: 'VIP', cssClass: 'skin-galaxy', isAnimated: true, price: 500 },
    }),
    prisma.skin.upsert({
      where: { name: 'Gold' },
      update: {},
      create: { name: 'Gold', tier: 'VIP', cssClass: 'skin-gold', isAnimated: true, price: 500 },
    }),
    prisma.skin.upsert({
      where: { name: 'Dragon' },
      update: {},
      create: { name: 'Dragon', tier: 'VIP_PLUS', cssClass: 'skin-dragon', isAnimated: true, price: 1000 },
    }),
    prisma.skin.upsert({
      where: { name: 'Cyberpunk' },
      update: {},
      create: { name: 'Cyberpunk', tier: 'VIP_PLUS', cssClass: 'skin-cyberpunk', isAnimated: true, price: 1000 },
    }),
    prisma.skin.upsert({
      where: { name: 'Rainbow' },
      update: {},
      create: { name: 'Rainbow', tier: 'VIP_PLUS', cssClass: 'skin-rainbow', isAnimated: true, price: 1000 },
    }),
    prisma.skin.upsert({
      where: { name: 'Void' },
      update: {},
      create: { name: 'Void', tier: 'OWNER', cssClass: 'skin-void', isAnimated: true, price: 0 },
    }),
    prisma.skin.upsert({
      where: { name: 'Crown' },
      update: {},
      create: { name: 'Crown', tier: 'OWNER', cssClass: 'skin-crown', isAnimated: true, price: 0 },
    }),
  ]);

  console.log('✅ Skins created');

  // Create achievements
  const achievements = await Promise.all([
    prisma.achievement.upsert({
      where: { name: 'First Win' },
      update: {},
      create: { name: 'First Win', description: 'Win your first game', icon: '🏆' },
    }),
    prisma.achievement.upsert({
      where: { name: '10 Win Streak' },
      update: {},
      create: { name: '10 Win Streak', description: 'Win 10 games in a row', icon: '🔥' },
    }),
    prisma.achievement.upsert({
      where: { name: 'Rich Player' },
      update: {},
      create: { name: 'Rich Player', description: 'Accumulate 1000+ coins', icon: '💰' },
    }),
    prisma.achievement.upsert({
      where: { name: 'Centurion' },
      update: {},
      create: { name: 'Centurion', description: 'Play 100 games', icon: '⚔️' },
    }),
  ]);

  console.log('✅ Achievements created');

  // Hash passwords
  const ownerHash = await bcrypt.hash('owner1234', 10);
  const adminHash = await bcrypt.hash('admin1234', 10);
  const vipHash = await bcrypt.hash('vip1234', 10);
  const playerHash = await bcrypt.hash('player1234', 10);

  // Create users
  const owner = await prisma.user.upsert({
    where: { username: 'owner' },
    update: {},
    create: {
      username: 'owner',
      email: 'owner@tawan.shop',
      passwordHash: ownerHash,
      role: 'OWNER',
      coins: 10000,
      eloRating: 2000,
    },
  });

  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@tawan.shop',
      passwordHash: adminHash,
      role: 'ADMIN',
      coins: 5000,
      eloRating: 1800,
    },
  });

  const viptest = await prisma.user.upsert({
    where: { username: 'viptest' },
    update: {},
    create: {
      username: 'viptest',
      email: 'vip@tawan.shop',
      passwordHash: vipHash,
      role: 'VIP_PLUS',
      coins: 1000,
      eloRating: 1500,
    },
  });

  const player1 = await prisma.user.upsert({
    where: { username: 'player1' },
    update: {},
    create: {
      username: 'player1',
      email: 'player@tawan.shop',
      passwordHash: playerHash,
      role: 'MEMBER',
      coins: 100,
      eloRating: 1000,
    },
  });

  console.log('✅ Users created');

  // Give default skins to users
  const classicSkin = skins.find(s => s.name === 'Classic');
  const neonSkin = skins.find(s => s.name === 'Neon');

  if (classicSkin) {
    await prisma.userSkin.create({
      data: { userId: player1.id, skinId: classicSkin.id, equippedX: true },
    });
  }

  if (neonSkin) {
    await prisma.userSkin.create({
      data: { userId: viptest.id, skinId: neonSkin.id, equippedX: true },
    });
  }

  // Create fake leaderboard data
  const fakeNames = ['Shadow', 'Phoenix', 'Dragon', 'Storm', 'Blaze', 'Frost', 'Thunder', 'Viper', 'Nova', 'Titan'];
  
  for (let i = 0; i < fakeNames.length; i++) {
    const name = fakeNames[i];
    await prisma.user.create({
      data: {
        username: name.toLowerCase(),
        email: `${name.toLowerCase()}@fake.com`,
        passwordHash: await bcrypt.hash('password123', 10),
        role: i < 2 ? 'VIP' : i < 5 ? 'VIP_PLUS' : 'MEMBER',
        coins: Math.floor(Math.random() * 2000) + 100,
        eloRating: Math.floor(Math.random() * 800) + 1000,
        wins: Math.floor(Math.random() * 100),
        losses: Math.floor(Math.random() * 50),
        draws: Math.floor(Math.random() * 20),
      },
    });
  }

  console.log('✅ Fake leaderboard data created');
  console.log('🎉 Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
