import { PrismaClient, SkillCategory, PricingType, BillingPeriod } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create test users
  const user1 = await prisma.user.upsert({
    where: { email: 'alice@example.com' },
    update: {},
    create: {
      email: 'alice@example.com',
      username: 'alice',
      displayName: 'Alice Developer',
      bio: 'Full-stack developer passionate about AI agents',
      githubId: 'github-alice-123',
      githubUsername: 'alice-dev',
    },
  });

  const user2 = await prisma.user.upsert({
    where: { email: 'bob@example.com' },
    update: {},
    create: {
      email: 'bob@example.com',
      username: 'bob',
      displayName: 'Bob Builder',
      bio: 'Building the future of developer tools',
      githubId: 'github-bob-456',
      githubUsername: 'bob-builder',
    },
  });

  console.log('✅ Created users:', user1.username, user2.username);

  // Create test organization
  const org = await prisma.organization.upsert({
    where: { slug: 'acme-corp' },
    update: {},
    create: {
      name: 'Acme Corp',
      slug: 'acme-corp',
      displayName: 'Acme Corporation',
      description: 'Leading provider of developer tools',
      website: 'https://acme.example.com',
    },
  });

  // Add user to organization
  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: org.id,
        userId: user1.id,
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      userId: user1.id,
      role: 'OWNER',
    },
  });

  console.log('✅ Created organization:', org.name);

  // Create sample skills
  const skills = [
    {
      name: '@skillforge/github',
      namespace: 'skillforge',
      packageName: 'github',
      description: 'GitHub integration for Copilot agents - access repositories, issues, PRs, and more',
      category: SkillCategory.INTEGRATIONS,
      keywords: ['github', 'git', 'repositories', 'issues', 'pull-requests'],
      capabilities: ['github:read', 'github:write'],
      pricingType: PricingType.FREE,
      license: 'MIT',
      repository: 'https://github.com/skillforge/github-skill',
    },
    {
      name: '@skillforge/slack',
      namespace: 'skillforge',
      packageName: 'slack',
      description: 'Slack integration for sending messages, reading channels, and managing workflows',
      category: SkillCategory.INTEGRATIONS,
      keywords: ['slack', 'messaging', 'notifications', 'channels'],
      capabilities: ['slack:read', 'slack:write'],
      pricingType: PricingType.FREE,
      license: 'MIT',
      repository: 'https://github.com/skillforge/slack-skill',
    },
    {
      name: '@acme/jira-integration',
      namespace: 'acme',
      packageName: 'jira-integration',
      description: 'Complete Jira integration with JQL search, issue management, and sprint tracking',
      category: SkillCategory.INTEGRATIONS,
      keywords: ['jira', 'atlassian', 'issues', 'project-management', 'agile'],
      capabilities: ['jira:read', 'jira:write', 'jira:admin'],
      pricingType: PricingType.SUBSCRIPTION,
      price: 29.99,
      currency: 'USD',
      billingPeriod: BillingPeriod.MONTHLY,
      license: 'Commercial',
      repository: 'https://github.com/acme/jira-skill',
    },
    {
      name: '@skillforge/code-review',
      namespace: 'skillforge',
      packageName: 'code-review',
      description: 'AI-powered code review assistant - analyze PRs, suggest improvements, check best practices',
      category: SkillCategory.ANALYSIS,
      keywords: ['code-review', 'quality', 'best-practices', 'linting'],
      capabilities: ['code:analyze'],
      pricingType: PricingType.FREEMIUM,
      license: 'MIT',
    },
    {
      name: '@skillforge/test-generator',
      namespace: 'skillforge',
      packageName: 'test-generator',
      description: 'Generate unit tests automatically for your codebase',
      category: SkillCategory.TESTING,
      keywords: ['testing', 'unit-tests', 'jest', 'vitest', 'pytest'],
      capabilities: ['code:generate'],
      pricingType: PricingType.FREE,
      license: 'MIT',
    },
  ];

  for (const skillData of skills) {
    const existingSkill = await prisma.skill.findUnique({
      where: { name: skillData.name },
    });

    if (!existingSkill) {
      const skill = await prisma.skill.create({
        data: {
          ...skillData,
          authorId: skillData.namespace === 'acme' ? user1.id : user2.id,
          organizationId: skillData.namespace === 'acme' ? org.id : null,
          downloadCount: Math.floor(Math.random() * 10000),
          starCount: Math.floor(Math.random() * 500),
          reviewCount: Math.floor(Math.random() * 50),
          avgRating: Number((3.5 + Math.random() * 1.5).toFixed(1)),
          publishedAt: new Date(),
          securityStatus: 'PASSED',
          verificationStatus: 'VERIFIED',
        },
      });

      // Create a version for each skill
      await prisma.skillVersion.create({
        data: {
          skillId: skill.id,
          version: '1.0.0',
          manifest: {
            name: skill.name,
            version: '1.0.0',
            description: skill.description,
            author: { name: user2.displayName },
            license: skill.license,
            copilot: {
              sdkVersion: '>=1.0.0',
              mcpVersion: '>=0.9.0',
            },
            capabilities: skill.capabilities,
            tools: [
              {
                name: `${skill.packageName}_example`,
                description: `Example tool for ${skill.name}`,
              },
            ],
          },
          packageUrl: `https://s3.example.com/packages/${skill.namespace}/${skill.packageName}/1.0.0/package.tgz`,
          packageSize: Math.floor(Math.random() * 1000000) + 50000,
          checksum: 'sha256:' + Array.from({ length: 64 }, () => 
            Math.floor(Math.random() * 16).toString(16)
          ).join(''),
          sdkVersion: '>=1.0.0',
          mcpVersion: '>=0.9.0',
          tools: [
            {
              name: `${skill.packageName}_example`,
              description: `Example tool for ${skill.name}`,
            },
          ],
          changelog: 'Initial release',
        },
      });

      console.log('✅ Created skill:', skill.name);
    } else {
      console.log('⏭️  Skill already exists:', skillData.name);
    }
  }

  // Create sample reviews
  const sampleSkill = await prisma.skill.findFirst({
    where: { name: '@acme/jira-integration' },
  });

  if (sampleSkill) {
    await prisma.review.upsert({
      where: {
        skillId_userId: {
          skillId: sampleSkill.id,
          userId: user2.id,
        },
      },
      update: {},
      create: {
        skillId: sampleSkill.id,
        userId: user2.id,
        rating: 5,
        title: 'Excellent Jira integration!',
        content: 'This skill saved me hours of work. The JQL search is incredibly powerful and the documentation is excellent.',
        isVerifiedPurchase: true,
      },
    });
    console.log('✅ Created sample review');
  }

  console.log('\n🎉 Database seeding completed!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
