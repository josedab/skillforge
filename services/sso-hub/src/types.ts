import { z } from 'zod';

// ============================================================================
// SSO Protocol Types
// ============================================================================

export const SSOProtocolSchema = z.enum(['SAML', 'OIDC', 'LDAP']);
export const SSOConnectionStatusSchema = z.enum(['PENDING', 'TESTING', 'ACTIVE', 'FAILED', 'DISABLED']);
export const SSOEventTypeSchema = z.enum([
  'LOGIN_ATTEMPT',
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'LOGOUT',
  'TOKEN_REFRESH',
  'PROVISION_USER',
]);

export type SSOProtocol = z.infer<typeof SSOProtocolSchema>;
export type SSOConnectionStatus = z.infer<typeof SSOConnectionStatusSchema>;
export type SSOEventType = z.infer<typeof SSOEventTypeSchema>;

// ============================================================================
// Provider Templates
// ============================================================================

export interface SSOProviderTemplate {
  id: string;
  slug: string;
  name: string;
  displayName: string;
  protocol: SSOProtocol;
  logoUrl?: string;
  configTemplate: SSOConfigTemplate;
  setupGuide: string;
  features: string[];
}

export interface SSOConfigTemplate {
  required: SSOConfigField[];
  optional: SSOConfigField[];
}

export interface SSOConfigField {
  name: string;
  type: 'string' | 'url' | 'secret' | 'boolean' | 'select';
  label: string;
  description: string;
  placeholder?: string;
  options?: string[];
  validation?: {
    pattern?: string;
    minLength?: number;
    maxLength?: number;
  };
}

// ============================================================================
// Connection Types
// ============================================================================

export interface SSOConnection {
  id: string;
  organizationId: string;
  providerId: string;
  providerName: string;
  name: string;
  protocol: SSOProtocol;
  status: SSOConnectionStatus;
  emailDomains: string[];
  jitProvisioning: boolean;
  defaultRole: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
  loginCount: number;
  lastLoginAt?: Date;
  lastTestedAt?: Date;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SAMLConfig {
  entityId: string;
  ssoUrl: string;
  certificate: string;
  signatureAlgorithm?: string;
  digestAlgorithm?: string;
  nameIdFormat?: string;
  attributeMapping?: {
    email?: string;
    firstName?: string;
    lastName?: string;
    displayName?: string;
    groups?: string;
  };
}

export interface OIDCConfig {
  clientId: string;
  clientSecret: string;
  discoveryUrl?: string;
  authorizationUrl?: string;
  tokenUrl?: string;
  userInfoUrl?: string;
  scopes: string[];
  claimMapping?: {
    email?: string;
    name?: string;
    groups?: string;
  };
}

export interface LDAPConfig {
  serverUrl: string;
  bindDn: string;
  bindPassword: string;
  baseDn: string;
  userFilter: string;
  groupFilter?: string;
  attributeMapping: {
    username: string;
    email: string;
    displayName: string;
    groups?: string;
  };
  tlsEnabled: boolean;
}

// ============================================================================
// Service Input Types
// ============================================================================

export interface CreateConnectionInput {
  organizationId: string;
  providerId: string;
  name: string;
  config: SAMLConfig | OIDCConfig | LDAPConfig;
  emailDomains?: string[];
  jitProvisioning?: boolean;
  defaultRole?: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
}

export interface UpdateConnectionInput {
  name?: string;
  config?: Partial<SAMLConfig | OIDCConfig | LDAPConfig>;
  emailDomains?: string[];
  jitProvisioning?: boolean;
  defaultRole?: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
}

export interface TestConnectionResult {
  success: boolean;
  latencyMs: number;
  error?: string;
  details?: {
    serverReachable: boolean;
    certificateValid?: boolean;
    authenticationSuccessful?: boolean;
    userAttributesRetrieved?: boolean;
  };
}

export interface SSOLoginRequest {
  connectionId: string;
  email?: string;
  returnUrl?: string;
}

export interface SSOLoginResponse {
  redirectUrl: string;
  state: string;
}

export interface SSOCallbackData {
  connectionId: string;
  state: string;
  code?: string; // OIDC
  samlResponse?: string; // SAML
}

export interface SSOUserProfile {
  email: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  groups?: string[];
  rawAttributes: Record<string, unknown>;
}

export interface SSOLoginResult {
  success: boolean;
  user?: {
    id: string;
    email: string;
    displayName: string;
    isNewUser: boolean;
  };
  error?: string;
  errorCode?: string;
}

export interface SSOLoginEvent {
  id: string;
  connectionId: string;
  email: string;
  eventType: SSOEventType;
  success: boolean;
  errorCode?: string;
  errorMessage?: string;
  ipAddress?: string;
  userAgent?: string;
  timestamp: Date;
}

// ============================================================================
// Built-in Provider Definitions
// ============================================================================

export const BUILTIN_PROVIDERS: SSOProviderTemplate[] = [
  {
    id: 'okta',
    slug: 'okta',
    name: 'Okta',
    displayName: 'Okta',
    protocol: 'SAML',
    logoUrl: 'https://www.okta.com/sites/default/files/Okta_Logo_BrightBlue_Medium.png',
    configTemplate: {
      required: [
        {
          name: 'entityId',
          type: 'string',
          label: 'Identity Provider Entity ID',
          description: 'Find this in your Okta application settings under "Identity Provider Issuer"',
          placeholder: 'http://www.okta.com/exk...',
        },
        {
          name: 'ssoUrl',
          type: 'url',
          label: 'Single Sign-On URL',
          description: 'The Okta SAML SSO endpoint URL',
          placeholder: 'https://your-domain.okta.com/app/.../sso/saml',
        },
        {
          name: 'certificate',
          type: 'secret',
          label: 'X.509 Certificate',
          description: 'Download from Okta and paste the certificate content',
        },
      ],
      optional: [
        {
          name: 'nameIdFormat',
          type: 'select',
          label: 'Name ID Format',
          description: 'The format of the user identifier',
          options: ['emailAddress', 'unspecified', 'persistent'],
        },
      ],
    },
    setupGuide: `# Okta SAML Setup Guide

## Step 1: Create a new Application in Okta
1. Log in to your Okta Admin Console
2. Go to Applications → Applications
3. Click "Create App Integration"
4. Select "SAML 2.0" and click Next

## Step 2: Configure SAML Settings
- **Single sign on URL**: \`https://skillforge.dev/api/v1/sso/callback\`
- **Audience URI (SP Entity ID)**: \`https://skillforge.dev/sso/sp\`
- **Name ID format**: EmailAddress
- **Application username**: Email

## Step 3: Download Certificate
1. Go to your application's "Sign On" tab
2. Click "View SAML setup instructions"
3. Copy the X.509 Certificate

## Step 4: Enter Configuration
Copy the values from Okta into the form above.`,
    features: ['SAML 2.0', 'Just-in-time provisioning', 'Group sync'],
  },
  {
    id: 'azure-ad',
    slug: 'azure-ad',
    name: 'Azure AD',
    displayName: 'Microsoft Entra ID (Azure AD)',
    protocol: 'OIDC',
    logoUrl: 'https://azure.microsoft.com/svghandler/active-directory/',
    configTemplate: {
      required: [
        {
          name: 'clientId',
          type: 'string',
          label: 'Application (client) ID',
          description: 'Found on the Azure AD app registration overview page',
          placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
        },
        {
          name: 'clientSecret',
          type: 'secret',
          label: 'Client Secret',
          description: 'Create a new client secret in Certificates & secrets',
        },
        {
          name: 'discoveryUrl',
          type: 'url',
          label: 'OpenID Connect metadata document',
          description: 'Usually: https://login.microsoftonline.com/{tenant-id}/v2.0/.well-known/openid-configuration',
          placeholder: 'https://login.microsoftonline.com/.../v2.0/.well-known/openid-configuration',
        },
      ],
      optional: [
        {
          name: 'scopes',
          type: 'string',
          label: 'Additional Scopes',
          description: 'Space-separated list of additional OAuth scopes',
          placeholder: 'profile email',
        },
      ],
    },
    setupGuide: `# Azure AD (Microsoft Entra ID) Setup Guide

## Step 1: Register an Application
1. Go to Azure Portal → Microsoft Entra ID → App registrations
2. Click "New registration"
3. Name: "SkillForge SSO"
4. Supported account types: Single tenant (or multi-tenant if needed)
5. Redirect URI: \`https://skillforge.dev/api/v1/sso/callback\`

## Step 2: Configure API Permissions
1. Go to API permissions
2. Add permissions: Microsoft Graph → openid, profile, email

## Step 3: Create Client Secret
1. Go to Certificates & secrets
2. Click "New client secret"
3. Copy the secret value immediately (shown only once)

## Step 4: Get Configuration Values
- Client ID: Overview → Application (client) ID
- Discovery URL: Overview → Endpoints → OpenID Connect metadata document`,
    features: ['OpenID Connect', 'Just-in-time provisioning', 'Group sync', 'Conditional access'],
  },
  {
    id: 'google-workspace',
    slug: 'google-workspace',
    name: 'Google Workspace',
    displayName: 'Google Workspace',
    protocol: 'OIDC',
    logoUrl: 'https://www.gstatic.com/images/branding/product/1x/googleg_48dp.png',
    configTemplate: {
      required: [
        {
          name: 'clientId',
          type: 'string',
          label: 'Client ID',
          description: 'OAuth 2.0 Client ID from Google Cloud Console',
          placeholder: 'xxxxx.apps.googleusercontent.com',
        },
        {
          name: 'clientSecret',
          type: 'secret',
          label: 'Client Secret',
          description: 'OAuth 2.0 Client Secret',
        },
      ],
      optional: [],
    },
    setupGuide: `# Google Workspace Setup Guide

## Step 1: Create OAuth Credentials
1. Go to Google Cloud Console → APIs & Services → Credentials
2. Click "Create Credentials" → "OAuth client ID"
3. Application type: Web application
4. Authorized redirect URI: \`https://skillforge.dev/api/v1/sso/callback\`

## Step 2: Enable APIs
Go to APIs & Services → Library and enable:
- Google People API
- Google Workspace Admin SDK (optional, for group sync)

## Step 3: Configure Consent Screen
1. Go to OAuth consent screen
2. User type: Internal (for Workspace) or External
3. Add scopes: email, profile, openid`,
    features: ['OpenID Connect', 'Just-in-time provisioning', 'Google Groups sync'],
  },
  {
    id: 'onelogin',
    slug: 'onelogin',
    name: 'OneLogin',
    displayName: 'OneLogin',
    protocol: 'SAML',
    configTemplate: {
      required: [
        {
          name: 'entityId',
          type: 'string',
          label: 'Issuer URL',
          description: 'OneLogin Issuer URL for your application',
        },
        {
          name: 'ssoUrl',
          type: 'url',
          label: 'SAML 2.0 Endpoint (HTTP)',
          description: 'The SSO URL from OneLogin',
        },
        {
          name: 'certificate',
          type: 'secret',
          label: 'X.509 Certificate',
          description: 'Download from OneLogin SSO settings',
        },
      ],
      optional: [],
    },
    setupGuide: `# OneLogin SAML Setup Guide

## Step 1: Add Application
1. Go to OneLogin Admin → Applications → Add App
2. Search for "SAML Custom Connector"
3. Configure the connector

## Step 2: Configuration
- Audience: \`https://skillforge.dev/sso/sp\`
- ACS URL: \`https://skillforge.dev/api/v1/sso/callback\`
- SAML nameID format: Email`,
    features: ['SAML 2.0', 'Just-in-time provisioning'],
  },
  {
    id: 'ping-identity',
    slug: 'ping-identity',
    name: 'PingIdentity',
    displayName: 'Ping Identity',
    protocol: 'OIDC',
    configTemplate: {
      required: [
        {
          name: 'clientId',
          type: 'string',
          label: 'Client ID',
          description: 'Application Client ID from PingOne',
        },
        {
          name: 'clientSecret',
          type: 'secret',
          label: 'Client Secret',
          description: 'Application Client Secret',
        },
        {
          name: 'discoveryUrl',
          type: 'url',
          label: 'OIDC Discovery URL',
          description: 'PingOne OpenID Connect discovery endpoint',
        },
      ],
      optional: [],
    },
    setupGuide: `# Ping Identity Setup Guide

## Step 1: Create Application
1. Go to PingOne Admin Console
2. Applications → Applications → Add Application
3. Select "Web App" and "OIDC"

## Step 2: Configure
- Redirect URI: \`https://skillforge.dev/api/v1/sso/callback\`
- Grant types: Authorization Code
- Token endpoint auth: Client Secret Post`,
    features: ['OpenID Connect', 'MFA integration'],
  },
];
