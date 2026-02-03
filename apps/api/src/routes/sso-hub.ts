import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { ssoHubService } from '@skillforge/sso-hub';
import { authenticate, requireAdmin } from '../middleware/auth';

// Validation schemas
const createConnectionSchema = z.object({
  organizationId: z.string(),
  providerId: z.string(),
  name: z.string().min(3).max(100),
  config: z.union([
    z.object({
      entityId: z.string(),
      ssoUrl: z.string().url(),
      certificate: z.string(),
      sloUrl: z.string().url().optional(),
      signRequest: z.boolean().optional(),
      wantAssertionsSigned: z.boolean().optional(),
      attributeMapping: z.record(z.string()).optional(),
    }),
    z.object({
      clientId: z.string(),
      clientSecret: z.string(),
      discoveryUrl: z.string().url().optional(),
      authorizationUrl: z.string().url().optional(),
      tokenUrl: z.string().url().optional(),
      userInfoUrl: z.string().url().optional(),
      scopes: z.array(z.string()).optional(),
    }),
    z.object({
      serverUrl: z.string(),
      bindDn: z.string(),
      bindPassword: z.string(),
      baseDn: z.string(),
      userFilter: z.string().optional(),
      groupFilter: z.string().optional(),
      useSsl: z.boolean().optional(),
      attributeMapping: z.record(z.string()).optional(),
    }),
  ]),
  emailDomains: z.array(z.string()).optional(),
  jitProvisioning: z.boolean().default(true),
  defaultRole: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
});

const updateConnectionSchema = z.object({
  name: z.string().min(3).max(100).optional(),
  config: z.record(z.unknown()).optional(),
  emailDomains: z.array(z.string()).optional(),
  jitProvisioning: z.boolean().optional(),
  defaultRole: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']).optional(),
});

const loginRequestSchema = z.object({
  connectionId: z.string(),
  email: z.string().email().optional(),
  returnUrl: z.string().url().optional(),
});

const callbackSchema = z.object({
  connectionId: z.string(),
  state: z.string(),
  code: z.string().optional(),
  samlResponse: z.string().optional(),
  error: z.string().optional(),
  errorDescription: z.string().optional(),
});

export async function ssoHubRoutes(app: FastifyInstance): Promise<void> {
  // List available providers
  app.get('/providers', {
    preHandler: authenticate,
    schema: {
      description: 'List available SSO providers',
      tags: ['SSO Hub'],
    },
  }, async () => {
    return ssoHubService.listProviders();
  });

  // Get provider details
  app.get('/providers/:providerId', {
    preHandler: authenticate,
    schema: {
      description: 'Get SSO provider details',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { providerId } = request.params as { providerId: string };

    return ssoHubService.getProvider(providerId);
  });

  // Create connection
  app.post('/connections', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Create a new SSO connection',
      tags: ['SSO Hub'],
    },
  }, async (request, reply) => {
    const body = createConnectionSchema.parse(request.body);

    const connection = await ssoHubService.createConnection(body);

    reply.code(201);
    return connection;
  });

  // List connections for organization
  app.get('/organizations/:organizationId/connections', {
    preHandler: authenticate,
    schema: {
      description: 'List SSO connections for an organization',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { organizationId } = request.params as { organizationId: string };

    return ssoHubService.listConnections(organizationId);
  });

  // Get connection details
  app.get('/connections/:connectionId', {
    preHandler: authenticate,
    schema: {
      description: 'Get SSO connection details',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      organizationId: z.string(),
    }).parse(request.query);

    return ssoHubService.getConnection(connectionId, query.organizationId);
  });

  // Update connection
  app.patch('/connections/:connectionId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Update an SSO connection',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      organizationId: z.string(),
    }).parse(request.query);
    const body = updateConnectionSchema.parse(request.body);

    return ssoHubService.updateConnection(connectionId, query.organizationId, body);
  });

  // Delete connection
  app.delete('/connections/:connectionId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Delete an SSO connection',
      tags: ['SSO Hub'],
    },
  }, async (request, reply) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      organizationId: z.string(),
    }).parse(request.query);

    await ssoHubService.deleteConnection(connectionId, query.organizationId);
    reply.code(204);
  });

  // Toggle connection
  app.post('/connections/:connectionId/toggle', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Enable or disable an SSO connection',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const body = z.object({
      organizationId: z.string(),
      enabled: z.boolean(),
    }).parse(request.body);

    return ssoHubService.toggleConnection(connectionId, body.organizationId, body.enabled);
  });

  // Test connection
  app.post('/connections/:connectionId/test', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Test an SSO connection',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      organizationId: z.string(),
    }).parse(request.query);

    return ssoHubService.testConnection(connectionId, query.organizationId);
  });

  // Initiate SSO login
  app.post('/login', {
    schema: {
      description: 'Initiate SSO login flow',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const body = loginRequestSchema.parse(request.body);

    return ssoHubService.initiateLogin(body);
  });

  // SSO callback handler
  app.post('/callback', {
    schema: {
      description: 'Handle SSO callback from identity provider',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const body = callbackSchema.parse(request.body);

    return ssoHubService.handleCallback(body);
  });

  // Get login events
  app.get('/connections/:connectionId/events', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Get SSO login events for a connection',
      tags: ['SSO Hub'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      organizationId: z.string(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      success: z.coerce.boolean().optional(),
    }).parse(request.query);

    return ssoHubService.getLoginEvents(connectionId, query.organizationId, {
      limit: query.limit,
      success: query.success,
    });
  });

  // Get SAML metadata
  app.get('/connections/:connectionId/metadata', {
    preHandler: authenticate,
    schema: {
      description: 'Get SAML service provider metadata',
      tags: ['SSO Hub'],
    },
  }, async (request, reply) => {
    const { connectionId } = request.params as { connectionId: string };

    // Generate SP metadata XML
    const metadata = `<?xml version="1.0" encoding="UTF-8"?>
<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="https://skillforge.dev/api/v1/sso/connections/${connectionId}">
  <SPSSODescriptor AuthnRequestsSigned="true" WantAssertionsSigned="true" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="https://skillforge.dev/api/v1/sso/callback" index="0" isDefault="true"/>
  </SPSSODescriptor>
</EntityDescriptor>`;

    reply.type('application/xml');
    return metadata;
  });
}
