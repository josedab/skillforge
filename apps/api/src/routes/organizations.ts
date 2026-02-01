import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { authenticate } from '../middleware/auth';

// Validation schemas
const createOrgSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  displayName: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  website: z.string().url().optional(),
});

const updateOrgSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  website: z.string().url().optional().or(z.literal('')),
  avatarUrl: z.string().url().optional().or(z.literal('')),
});

const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
});

const approveSkillSchema = z.object({
  skillId: z.string(),
  note: z.string().max(500).optional(),
});

export async function organizationRoutes(app: FastifyInstance): Promise<void> {
  // Create organization
  app.post('/', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new organization',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['name', 'slug', 'displayName'],
        properties: {
          name: { type: 'string' },
          slug: { type: 'string' },
          displayName: { type: 'string' },
          description: { type: 'string' },
          website: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const body = createOrgSchema.parse(request.body);
    const user = request.user!;

    // Check if slug is available
    const existing = await prisma.organization.findUnique({
      where: { slug: body.slug },
    });

    if (existing) {
      throw Errors.validation('Organization slug is already taken');
    }

    // Create org with user as owner
    const org = await prisma.organization.create({
      data: {
        name: body.name,
        slug: body.slug,
        displayName: body.displayName,
        description: body.description,
        website: body.website,
        members: {
          create: {
            userId: user.id,
            role: 'OWNER',
          },
        },
      },
      include: {
        members: {
          include: { user: { select: { username: true, displayName: true } } },
        },
      },
    });

    return reply.status(201).send({
      message: 'Organization created',
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        displayName: org.displayName,
        description: org.description,
        website: org.website,
      },
    });
  });

  // Get organization by slug
  app.get('/:slug', {
    preHandler: authenticate,
    schema: {
      description: 'Get organization details',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
    },
  }, async (request) => {
    const { slug } = request.params as { slug: string };
    const user = request.user!;

    const org = await prisma.organization.findUnique({
      where: { slug },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, username: true, displayName: true, avatarUrl: true },
            },
          },
        },
        _count: { select: { skills: true, approvedSkills: true } },
      },
    });

    if (!org) {
      throw Errors.notFound('Organization not found');
    }

    // Check if user is a member
    const membership = org.members.find(m => m.userId === user.id);
    if (!membership) {
      throw Errors.forbidden('You are not a member of this organization');
    }

    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      displayName: org.displayName,
      description: org.description,
      website: org.website,
      avatarUrl: org.avatarUrl,
      billingPlan: org.billingPlan,
      ssoEnabled: org.ssoEnabled,
      createdAt: org.createdAt.toISOString(),
      members: org.members.map(m => ({
        userId: m.user.id,
        username: m.user.username,
        displayName: m.user.displayName,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
      })),
      stats: {
        skillCount: org._count.skills,
        approvedSkillCount: org._count.approvedSkills,
      },
      userRole: membership.role,
    };
  });

  // Update organization
  app.patch('/:slug', {
    preHandler: authenticate,
    schema: {
      description: 'Update organization details',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
      body: {
        type: 'object',
        properties: {
          displayName: { type: 'string' },
          description: { type: 'string' },
          website: { type: 'string' },
          avatarUrl: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { slug } = request.params as { slug: string };
    const body = updateOrgSchema.parse(request.body);
    const user = request.user!;

    // Check membership and permission
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
        role: { in: ['OWNER', 'ADMIN'] },
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('Only owners and admins can update organization settings');
    }

    const updated = await prisma.organization.update({
      where: { id: membership.organization.id },
      data: {
        displayName: body.displayName,
        description: body.description,
        website: body.website || null,
        avatarUrl: body.avatarUrl || null,
      },
    });

    return {
      message: 'Organization updated',
      organization: {
        displayName: updated.displayName,
        description: updated.description,
        website: updated.website,
        avatarUrl: updated.avatarUrl,
      },
    };
  });

  // Invite member
  app.post('/:slug/members', {
    preHandler: authenticate,
    schema: {
      description: 'Invite a member to the organization',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
      body: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string' },
          role: { type: 'string', enum: ['ADMIN', 'MEMBER', 'VIEWER'] },
        },
      },
    },
  }, async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const body = inviteMemberSchema.parse(request.body);
    const user = request.user!;

    // Check admin permission
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
        role: { in: ['OWNER', 'ADMIN'] },
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('Only owners and admins can invite members');
    }

    // Find user by email
    const invitedUser = await prisma.user.findUnique({
      where: { email: body.email },
    });

    if (!invitedUser) {
      throw Errors.notFound('User not found with that email');
    }

    // Check if already a member
    const existingMembership = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: membership.organization.id,
          userId: invitedUser.id,
        },
      },
    });

    if (existingMembership) {
      throw Errors.validation('User is already a member of this organization');
    }

    // Add member
    await prisma.organizationMember.create({
      data: {
        organizationId: membership.organization.id,
        userId: invitedUser.id,
        role: body.role,
      },
    });

    return reply.status(201).send({
      message: 'Member added successfully',
    });
  });

  // Remove member
  app.delete('/:slug/members/:userId', {
    preHandler: authenticate,
    schema: {
      description: 'Remove a member from the organization',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          slug: { type: 'string' },
          userId: { type: 'string' },
        },
        required: ['slug', 'userId'],
      },
    },
  }, async (request, reply) => {
    const { slug, userId } = request.params as { slug: string; userId: string };
    const user = request.user!;

    // Check admin permission
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
        role: { in: ['OWNER', 'ADMIN'] },
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('Only owners and admins can remove members');
    }

    // Can't remove yourself if you're the owner
    if (userId === user.id && membership.role === 'OWNER') {
      throw Errors.validation('Owners cannot remove themselves. Transfer ownership first.');
    }

    // Remove member
    await prisma.organizationMember.delete({
      where: {
        organizationId_userId: {
          organizationId: membership.organization.id,
          userId,
        },
      },
    });

    return reply.status(204).send();
  });

  // List organization's private skills
  app.get('/:slug/skills', {
    preHandler: authenticate,
    schema: {
      description: 'List organization private skills',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
    },
  }, async (request) => {
    const { slug } = request.params as { slug: string };
    const user = request.user!;

    // Check membership
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('You are not a member of this organization');
    }

    const skills = await prisma.skill.findMany({
      where: {
        organizationId: membership.organization.id,
        isPrivate: true,
      },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
          select: { version: true },
        },
        author: {
          select: { displayName: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return {
      skills: skills.map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        version: s.versions[0]?.version || '0.0.0',
        author: s.author.displayName,
        downloads: s.downloadCount,
        updatedAt: s.updatedAt.toISOString(),
      })),
    };
  });

  // Approve a public skill for org use
  app.post('/:slug/approved-skills', {
    preHandler: authenticate,
    schema: {
      description: 'Approve a public skill for organization use',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
      body: {
        type: 'object',
        required: ['skillId'],
        properties: {
          skillId: { type: 'string' },
          note: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const body = approveSkillSchema.parse(request.body);
    const user = request.user!;

    // Check admin permission
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
        role: { in: ['OWNER', 'ADMIN'] },
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('Only owners and admins can approve skills');
    }

    // Check skill exists
    const skill = await prisma.skill.findUnique({
      where: { id: body.skillId },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Add to approved list
    await prisma.approvedSkill.create({
      data: {
        organizationId: membership.organization.id,
        skillId: body.skillId,
        approvedById: user.id,
        note: body.note,
      },
    });

    return reply.status(201).send({
      message: 'Skill approved for organization use',
    });
  });

  // List approved skills
  app.get('/:slug/approved-skills', {
    preHandler: authenticate,
    schema: {
      description: 'List skills approved for organization use',
      tags: ['Organizations'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        required: ['slug'],
      },
    },
  }, async (request) => {
    const { slug } = request.params as { slug: string };
    const user = request.user!;

    // Check membership
    const membership = await prisma.organizationMember.findFirst({
      where: {
        organization: { slug },
        userId: user.id,
      },
      include: { organization: true },
    });

    if (!membership) {
      throw Errors.forbidden('You are not a member of this organization');
    }

    const approvedSkills = await prisma.approvedSkill.findMany({
      where: { organizationId: membership.organization.id },
      include: {
        skill: {
          include: {
            versions: {
              orderBy: { publishedAt: 'desc' },
              take: 1,
              select: { version: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      approvedSkills: approvedSkills.map(a => ({
        id: a.skill.id,
        name: a.skill.name,
        description: a.skill.description,
        version: a.skill.versions[0]?.version || '0.0.0',
        approvedAt: a.createdAt.toISOString(),
        note: a.note,
      })),
    };
  });
}
