import { FastifyPluginAsync } from 'fastify';
import { prisma } from '@skillforge/database';
import { optionalAuth } from '../middleware/auth';

const recommendationRoutes: FastifyPluginAsync = async (fastify) => {
  // Get personalized recommendations
  fastify.get<{
    Querystring: { limit?: string };
  }>('/recommendations', {
    preHandler: optionalAuth,
  }, async (request, reply) => {
    const limit = Math.min(parseInt(request.query.limit || '10'), 20);
    const userId = request.user?.id;

    let recommendedSkills;

    if (userId) {
      // Personalized recommendations based on user's installed skills and preferences
      recommendedSkills = await getPersonalizedRecommendations(userId, limit);
    } else {
      // For anonymous users, show popular skills
      recommendedSkills = await getPopularSkills(limit);
    }

    return reply.send({
      recommendations: recommendedSkills,
      personalized: !!userId,
    });
  });

  // Get similar skills to a given skill
  fastify.get<{
    Params: { skillName: string };
    Querystring: { limit?: string };
  }>('/recommendations/similar/:skillName', async (request, reply) => {
    const { skillName } = request.params;
    const limit = Math.min(parseInt(request.query.limit || '5'), 10);
    const decodedName = decodeURIComponent(skillName);

    const skill = await prisma.skill.findFirst({
      where: { name: decodedName },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    const similarSkills = await findSimilarSkills(skill, limit);

    return reply.send({
      skill: { name: skill.name },
      similar: similarSkills,
    });
  });

  // Get trending skills
  fastify.get<{
    Querystring: { period?: string; limit?: string; category?: string };
  }>('/recommendations/trending', async (request, reply) => {
    const { period = '7d', category } = request.query;
    const limit = Math.min(parseInt(request.query.limit || '10'), 20);

    const trendingSkills = await getTrendingSkills(period, limit, category);

    return reply.send({
      trending: trendingSkills,
      period,
    });
  });

  // Get popular skills by category
  fastify.get<{
    Params: { category: string };
    Querystring: { limit?: string };
  }>('/recommendations/category/:category', async (request, reply) => {
    const { category } = request.params;
    const limit = Math.min(parseInt(request.query.limit || '10'), 20);

    const skills = await prisma.skill.findMany({
      where: {
        category: category.toUpperCase() as any,
        isPrivate: false,
        isDeprecated: false,
        publishedAt: { not: null },
      },
      orderBy: [
        { downloadCount: 'desc' },
        { avgRating: 'desc' },
      ],
      take: limit,
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        downloadCount: true,
        avgRating: true,
        reviewCount: true,
        pricingType: true,
        author: {
          select: { displayName: true, avatarUrl: true },
        },
      },
    });

    return reply.send({
      category,
      skills: skills.map(s => ({
        ...s,
        avgRating: s.avgRating ? Number(s.avgRating) : null,
      })),
    });
  });

  // Get new and notable skills
  fastify.get<{
    Querystring: { limit?: string };
  }>('/recommendations/new', async (request, reply) => {
    const limit = Math.min(parseInt(request.query.limit || '10'), 20);

    const skills = await prisma.skill.findMany({
      where: {
        isPrivate: false,
        isDeprecated: false,
        publishedAt: { not: null },
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        downloadCount: true,
        avgRating: true,
        reviewCount: true,
        pricingType: true,
        publishedAt: true,
        author: {
          select: { displayName: true, avatarUrl: true },
        },
      },
    });

    return reply.send({
      newSkills: skills.map(s => ({
        ...s,
        avgRating: s.avgRating ? Number(s.avgRating) : null,
      })),
    });
  });

  // Get "Because you installed X" recommendations
  fastify.get<{
    Querystring: { limit?: string };
  }>('/recommendations/because-you-installed', {
    preHandler: optionalAuth,
  }, async (request, reply) => {
    const userId = request.user?.id;
    const limit = Math.min(parseInt(request.query.limit || '5'), 10);

    if (!userId) {
      return reply.send({ recommendations: [], reason: 'Login required for personalized recommendations' });
    }

    // Get user's recent downloads
    const recentDownloads = await prisma.skillDownload.findMany({
      where: { userId },
      orderBy: { timestamp: 'desc' },
      take: 3,
    });

    if (recentDownloads.length === 0) {
      return reply.send({ recommendations: [], reason: 'Install some skills to get recommendations' });
    }

    // Get skill details for recent downloads
    const skillIds = recentDownloads.map(d => d.skillId);
    const skills = await prisma.skill.findMany({
      where: { id: { in: skillIds } },
      select: { id: true, name: true, category: true, keywords: true },
    });

    if (skills.length === 0) {
      return reply.send({ recommendations: [], reason: 'No skills found' });
    }

    // Get the most recent skill
    const baseSkill = skills[0];

    // Find similar skills
    const recommendations = await findSimilarSkills({
      id: baseSkill.id,
      name: baseSkill.name,
      category: baseSkill.category,
      keywords: baseSkill.keywords,
    }, limit);

    return reply.send({
      recommendations,
      because: {
        skillName: baseSkill.name,
      },
    });
  });

  // Get skills that work well together
  fastify.get<{
    Params: { skillName: string };
    Querystring: { limit?: string };
  }>('/recommendations/pairs-with/:skillName', async (request, reply) => {
    const { skillName } = request.params;
    const limit = Math.min(parseInt(request.query.limit || '5'), 10);
    const decodedName = decodeURIComponent(skillName);

    const skill = await prisma.skill.findFirst({
      where: { name: decodedName },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    // Find skills that are commonly downloaded together
    const pairsWell = await getSkillsThatPairWell(skill.id, limit);

    return reply.send({
      skill: { name: skill.name },
      pairsWith: pairsWell,
    });
  });
};

async function getPersonalizedRecommendations(userId: string, limit: number) {
  // Get user's download history
  const downloads = await prisma.skillDownload.findMany({
    where: { userId },
    orderBy: { timestamp: 'desc' },
    take: 20,
  });

  if (downloads.length === 0) {
    return [];
  }

  // Get skill details for downloads
  const skillIds = downloads.map(d => d.skillId);
  const downloadedSkills = await prisma.skill.findMany({
    where: { id: { in: skillIds } },
    select: { id: true, category: true, keywords: true },
  });

  const downloadedSkillIds = downloadedSkills.map(s => s.id);
  
  // Extract categories and keywords from downloaded skills
  const categories = [...new Set(downloadedSkills.map(s => s.category))];
  const keywords = [...new Set(downloadedSkills.flatMap(s => s.keywords))].slice(0, 20);

  // Find skills that match user's interests but haven't been downloaded
  const recommendations = await prisma.skill.findMany({
    where: {
      AND: [
        { id: { notIn: downloadedSkillIds } },
        { isPrivate: false },
        { isDeprecated: false },
        { publishedAt: { not: null } },
        {
          OR: [
            { category: { in: categories } },
            { keywords: { hasSome: keywords } },
          ],
        },
      ],
    },
    orderBy: [
      { downloadCount: 'desc' },
      { avgRating: 'desc' },
    ],
    take: limit,
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      downloadCount: true,
      avgRating: true,
      reviewCount: true,
      pricingType: true,
      author: {
        select: { displayName: true, avatarUrl: true },
      },
    },
  });

  return recommendations.map(s => ({
    ...s,
    avgRating: s.avgRating ? Number(s.avgRating) : null,
    reason: categories.includes(s.category) ? 'Based on your category preferences' : 'Based on similar skills',
  }));
}

async function getPopularSkills(limit: number) {
  const skills = await prisma.skill.findMany({
    where: {
      isPrivate: false,
      isDeprecated: false,
      publishedAt: { not: null },
    },
    orderBy: [
      { downloadCount: 'desc' },
      { avgRating: 'desc' },
    ],
    take: limit,
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      downloadCount: true,
      avgRating: true,
      reviewCount: true,
      pricingType: true,
      author: {
        select: { displayName: true, avatarUrl: true },
      },
    },
  });

  return skills.map(s => ({
    ...s,
    avgRating: s.avgRating ? Number(s.avgRating) : null,
    reason: 'Popular in the community',
  }));
}

async function findSimilarSkills(
  skill: { id: string; name: string; category: any; keywords: string[] },
  limit: number
) {
  const similar = await prisma.skill.findMany({
    where: {
      AND: [
        { id: { not: skill.id } },
        { isPrivate: false },
        { isDeprecated: false },
        { publishedAt: { not: null } },
        {
          OR: [
            { category: skill.category },
            { keywords: { hasSome: skill.keywords } },
          ],
        },
      ],
    },
    orderBy: [
      { downloadCount: 'desc' },
      { avgRating: 'desc' },
    ],
    take: limit,
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      downloadCount: true,
      avgRating: true,
      reviewCount: true,
      pricingType: true,
      author: {
        select: { displayName: true, avatarUrl: true },
      },
    },
  });

  return similar.map(s => ({
    ...s,
    avgRating: s.avgRating ? Number(s.avgRating) : null,
    similarity: s.category === skill.category ? 'Same category' : 'Similar keywords',
  }));
}

async function getTrendingSkills(period: string, limit: number, category?: string) {
  // Calculate start date based on period
  const periodMap: Record<string, number> = {
    '1d': 1,
    '7d': 7,
    '30d': 30,
  };
  const days = periodMap[period] || 7;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  // Get skills with most downloads in the period
  const downloads = await prisma.skillDownload.groupBy({
    by: ['skillId'],
    where: {
      timestamp: { gte: startDate },
    },
    _count: { skillId: true },
    orderBy: { _count: { skillId: 'desc' } },
    take: limit * 2, // Get extra to filter out deprecated/private
  });

  const skillIds = downloads.map(d => d.skillId);
  const downloadCounts = new Map(downloads.map(d => [d.skillId, d._count?.skillId || 0]));

  // Filter skills by visibility
  const whereClause: any = {
    id: { in: skillIds },
    isPrivate: false,
    isDeprecated: false,
  };
  if (category) {
    whereClause.category = category.toUpperCase() as any;
  }

  const skills = await prisma.skill.findMany({
    where: whereClause,
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      downloadCount: true,
      avgRating: true,
      reviewCount: true,
      pricingType: true,
      author: {
        select: { displayName: true, avatarUrl: true },
      },
    },
  });

  // Sort by download count in the period
  return skills
    .map(s => ({
      ...s,
      avgRating: s.avgRating ? Number(s.avgRating) : null,
      periodDownloads: downloadCounts.get(s.id) || 0,
    }))
    .sort((a, b) => b.periodDownloads - a.periodDownloads);
}

async function getSkillsThatPairWell(skillId: string, limit: number) {
  // Find users who downloaded this skill
  const userIds = await prisma.skillDownload.findMany({
    where: { skillId },
    select: { userId: true },
    distinct: ['userId'],
    take: 100,
  }).then(results => results.map(r => r.userId).filter(Boolean) as string[]);

  if (userIds.length === 0) {
    return [];
  }

  // Find other skills these users downloaded
  const otherDownloads = await prisma.skillDownload.groupBy({
    by: ['skillId'],
    where: {
      userId: { in: userIds },
      skillId: { not: skillId },
    },
    _count: { skillId: true },
    orderBy: { _count: { skillId: 'desc' } },
    take: limit * 2,
  });

  const pairedSkillIds = otherDownloads.map(d => d.skillId);
  const pairCounts = new Map(otherDownloads.map(d => [d.skillId, d._count?.skillId || 0]));

  const skills = await prisma.skill.findMany({
    where: {
      id: { in: pairedSkillIds },
      isPrivate: false,
      isDeprecated: false,
    },
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      downloadCount: true,
      avgRating: true,
      author: {
        select: { displayName: true },
      },
    },
  });

  return skills
    .map(s => ({
      ...s,
      avgRating: s.avgRating ? Number(s.avgRating) : null,
      coInstallCount: pairCounts.get(s.id) || 0,
    }))
    .sort((a, b) => b.coInstallCount - a.coInstallCount);
}

export default recommendationRoutes;
