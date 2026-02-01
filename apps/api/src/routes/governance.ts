import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { governanceService, PolicyTypeSchema, EnforcementLevelSchema } from '@skillforge/governance-service';
import { authenticate } from '../middleware/auth';

const createPolicySchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(500).optional(),
  policyType: PolicyTypeSchema,
  rules: z.array(z.object({
    type: z.string(),
    condition: z.string(),
    value: z.unknown().default(null),
  })).transform(rules => rules.map(r => ({ ...r, value: r.value ?? null }))),
  enforcementLevel: EnforcementLevelSchema.optional(),
});

export async function governanceRoutes(app: FastifyInstance): Promise<void> {
  // Create a policy
  app.post('/organizations/:orgId/policies', {
    preHandler: authenticate,
    schema: {
      description: 'Create a governance policy',
      tags: ['Governance'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const body = createPolicySchema.parse(request.body);

    const result = await governanceService.createPolicy(orgId, body);
    return reply.status(201).send(result);
  });

  // List policies
  app.get('/organizations/:orgId/policies', {
    preHandler: authenticate,
    schema: {
      description: 'List governance policies',
      tags: ['Governance'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request) => {
    const { orgId } = request.params as { orgId: string };
    return governanceService.listPolicies(orgId);
  });

  // Check skill compliance
  app.get('/organizations/:orgId/skills/:skillId/compliance', {
    preHandler: authenticate,
    schema: {
      description: 'Check skill compliance with organization policies',
      tags: ['Governance'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request) => {
    const { orgId, skillId } = request.params as { orgId: string; skillId: string };
    return governanceService.checkSkillCompliance(orgId, skillId);
  });

  // Request skill approval
  app.post('/organizations/:orgId/skills/:skillId/approval', {
    preHandler: authenticate,
    schema: {
      description: 'Request approval for a skill',
      tags: ['Governance'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { orgId, skillId } = request.params as { orgId: string; skillId: string };
    const { reason } = (request.body || {}) as { reason?: string };
    const userId = request.user!.id;

    const result = await governanceService.requestApproval(orgId, skillId, userId, reason);
    return reply.status(201).send(result);
  });

  // Review approval request
  app.post('/approval-requests/:requestId/review', {
    preHandler: authenticate,
    schema: {
      description: 'Review an approval request',
      tags: ['Governance'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request) => {
    const { requestId } = request.params as { requestId: string };
    const { approved, note } = request.body as { approved: boolean; note?: string };
    const reviewerId = request.user!.id;

    await governanceService.reviewApprovalRequest(requestId, reviewerId, approved, note);
    return { message: approved ? 'Request approved' : 'Request rejected' };
  });
}
