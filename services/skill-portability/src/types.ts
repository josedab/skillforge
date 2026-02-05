import { z } from 'zod';

// ============================================================================
// Supported Platforms
// ============================================================================

export const PlatformSchema = z.enum([
  'SKILLFORGE',      // Native SkillForge format
  'GITHUB_COPILOT',  // GitHub Copilot Extensions
  'OPENAI_GPT',      // OpenAI GPT Actions / Function Calling
  'CLAUDE_MCP',      // Claude Model Context Protocol
  'GEMINI',          // Google Gemini Function Declarations
  'LANGCHAIN',       // LangChain Tools
  'SEMANTIC_KERNEL', // Microsoft Semantic Kernel
]);

export type Platform = z.infer<typeof PlatformSchema>;

export const PlatformVersionSchema = z.object({
  platform: PlatformSchema,
  version: z.string(),
  minVersion: z.string().optional(),
  maxVersion: z.string().optional(),
});

export type PlatformVersion = z.infer<typeof PlatformVersionSchema>;

// ============================================================================
// Universal Skill Format (USF)
// ============================================================================

export const USFParameterTypeSchema = z.enum([
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
  'null',
  'any',
]);

export type USFParameterType = z.infer<typeof USFParameterTypeSchema>;

export const USFParameterSchema = z.object({
  name: z.string(),
  type: USFParameterTypeSchema,
  description: z.string(),
  required: z.boolean().default(false),
  default: z.unknown().optional(),
  enum: z.array(z.unknown()).optional(),
  items: z.lazy(() => USFParameterSchema).optional(), // For arrays
  properties: z.record(z.lazy(() => USFParameterSchema)).optional(), // For objects
  format: z.string().optional(), // e.g., 'date-time', 'uri', 'email'
  pattern: z.string().optional(), // regex pattern
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  minItems: z.number().optional(),
  maxItems: z.number().optional(),
});

export type USFParameter = z.infer<typeof USFParameterSchema>;

export const USFToolSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]*$/),
  displayName: z.string().optional(),
  description: z.string(),
  parameters: z.array(USFParameterSchema),
  returns: z.object({
    type: USFParameterTypeSchema,
    description: z.string(),
    schema: z.record(z.unknown()).optional(),
  }),
  examples: z.array(z.object({
    description: z.string(),
    input: z.record(z.unknown()),
    output: z.unknown(),
  })).optional(),
  tags: z.array(z.string()).optional(),
  deprecated: z.boolean().optional(),
  deprecationMessage: z.string().optional(),
});

export type USFTool = z.infer<typeof USFToolSchema>;

export const USFAuthTypeSchema = z.enum([
  'none',
  'api_key',
  'oauth2',
  'bearer',
  'basic',
  'custom',
]);

export type USFAuthType = z.infer<typeof USFAuthTypeSchema>;

export const USFAuthConfigSchema = z.object({
  type: USFAuthTypeSchema,
  location: z.enum(['header', 'query', 'body']).optional(),
  name: z.string().optional(), // header/query parameter name
  scheme: z.string().optional(), // e.g., 'Bearer'
  oauth2: z.object({
    authorizationUrl: z.string().url(),
    tokenUrl: z.string().url(),
    scopes: z.record(z.string()),
    refreshUrl: z.string().url().optional(),
  }).optional(),
});

export type USFAuthConfig = z.infer<typeof USFAuthConfigSchema>;

export const USFSkillSchema = z.object({
  // Metadata
  usfVersion: z.string().default('1.0.0'),
  id: z.string().uuid(),
  name: z.string(),
  version: z.string(),
  description: z.string(),
  author: z.object({
    name: z.string(),
    email: z.string().email().optional(),
    url: z.string().url().optional(),
  }).optional(),
  license: z.string().optional(),
  repository: z.string().url().optional(),
  homepage: z.string().url().optional(),
  keywords: z.array(z.string()).optional(),

  // Source platform info
  sourcePlatform: PlatformSchema,
  sourceVersion: z.string(),

  // Tools
  tools: z.array(USFToolSchema),

  // Authentication
  authentication: USFAuthConfigSchema.optional(),

  // Runtime configuration
  runtime: z.object({
    timeout: z.number().optional(),
    maxRetries: z.number().optional(),
    rateLimit: z.object({
      requests: z.number(),
      period: z.number(), // in seconds
    }).optional(),
  }).optional(),

  // Environment variables required
  envVars: z.array(z.object({
    name: z.string(),
    description: z.string(),
    required: z.boolean().default(true),
    default: z.string().optional(),
  })).optional(),

  // Platform-specific extensions (preserved for round-trip)
  extensions: z.record(z.unknown()).optional(),
});

export type USFSkill = z.infer<typeof USFSkillSchema>;

// ============================================================================
// Transpilation Types
// ============================================================================

export const TranspilationOptionsSchema = z.object({
  targetPlatform: PlatformSchema,
  targetVersion: z.string().optional(),
  preserveComments: z.boolean().default(true),
  minify: z.boolean().default(false),
  includeExamples: z.boolean().default(true),
  customMappings: z.record(z.string()).optional(),
  strictMode: z.boolean().default(false), // Fail on incompatible features
});

export type TranspilationOptions = z.infer<typeof TranspilationOptionsSchema>;

export const TranspilationWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  path: z.string().optional(), // JSON path to problematic element
  severity: z.enum(['info', 'warning', 'error']),
  suggestion: z.string().optional(),
});

export type TranspilationWarning = z.infer<typeof TranspilationWarningSchema>;

export const TranspilationResultSchema = z.object({
  success: z.boolean(),
  output: z.unknown(), // Platform-specific format
  outputFormat: z.enum(['json', 'yaml', 'typescript', 'python', 'openapi']),
  warnings: z.array(TranspilationWarningSchema),
  metadata: z.object({
    sourcePlatform: PlatformSchema,
    targetPlatform: PlatformSchema,
    transpilationTime: z.number(),
    toolsTranspiled: z.number(),
    toolsSkipped: z.number(),
    featuresLost: z.array(z.string()),
  }),
});

export type TranspilationResult = z.infer<typeof TranspilationResultSchema>;

// ============================================================================
// Platform-Specific Formats
// ============================================================================

// GitHub Copilot Extension Format
export const GitHubCopilotToolSchema = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    description: z.string(),
    parameters: z.object({
      type: z.literal('object'),
      properties: z.record(z.object({
        type: z.string(),
        description: z.string(),
        enum: z.array(z.unknown()).optional(),
        items: z.record(z.unknown()).optional(),
      })),
      required: z.array(z.string()).optional(),
    }),
  }),
});

export type GitHubCopilotTool = z.infer<typeof GitHubCopilotToolSchema>;

// OpenAI GPT Actions Format
export const OpenAIFunctionSchema = z.object({
  name: z.string(),
  description: z.string(),
  parameters: z.object({
    type: z.literal('object'),
    properties: z.record(z.object({
      type: z.string(),
      description: z.string(),
      enum: z.array(z.unknown()).optional(),
      items: z.record(z.unknown()).optional(),
      default: z.unknown().optional(),
    })),
    required: z.array(z.string()).optional(),
  }),
});

export type OpenAIFunction = z.infer<typeof OpenAIFunctionSchema>;

// Claude MCP Format
export const ClaudeMCPToolSchema = z.object({
  name: z.string(),
  description: z.string(),
  input_schema: z.object({
    type: z.literal('object'),
    properties: z.record(z.object({
      type: z.string(),
      description: z.string(),
      enum: z.array(z.unknown()).optional(),
      items: z.record(z.unknown()).optional(),
      default: z.unknown().optional(),
    })),
    required: z.array(z.string()).optional(),
  }),
});

export type ClaudeMCPTool = z.infer<typeof ClaudeMCPToolSchema>;

// Gemini Function Declaration Format
export const GeminiFunctionDeclarationSchema = z.object({
  name: z.string(),
  description: z.string(),
  parameters: z.object({
    type: z.literal('OBJECT'),
    properties: z.record(z.object({
      type: z.string(), // STRING, NUMBER, INTEGER, BOOLEAN, ARRAY, OBJECT
      description: z.string(),
      enum: z.array(z.string()).optional(),
      items: z.record(z.unknown()).optional(),
    })),
    required: z.array(z.string()).optional(),
  }),
});

export type GeminiFunctionDeclaration = z.infer<typeof GeminiFunctionDeclarationSchema>;

// ============================================================================
// Import/Export Types
// ============================================================================

export const ImportRequestSchema = z.object({
  source: z.union([
    z.string(), // Raw content
    z.object({ url: z.string().url() }), // URL to fetch
    z.object({ fileContent: z.string(), fileName: z.string() }), // File upload
  ]),
  sourcePlatform: PlatformSchema.optional(), // Auto-detect if not provided
  targetPlatform: PlatformSchema.default('SKILLFORGE'),
  options: TranspilationOptionsSchema.partial().optional(),
});

export type ImportRequest = z.infer<typeof ImportRequestSchema>;

export const ExportRequestSchema = z.object({
  skillId: z.string().uuid(),
  targetPlatforms: z.array(PlatformSchema),
  options: TranspilationOptionsSchema.partial().optional(),
});

export type ExportRequest = z.infer<typeof ExportRequestSchema>;

export const ExportResultSchema = z.object({
  skillId: z.string().uuid(),
  exports: z.record(PlatformSchema, TranspilationResultSchema),
  downloadUrls: z.record(PlatformSchema, z.string().url()).optional(),
});

export type ExportResult = z.infer<typeof ExportResultSchema>;

// ============================================================================
// Compatibility Types
// ============================================================================

export const FeatureCompatibilitySchema = z.object({
  feature: z.string(),
  supported: z.boolean(),
  workaround: z.string().optional(),
  alternatives: z.array(z.string()).optional(),
});

export type FeatureCompatibility = z.infer<typeof FeatureCompatibilitySchema>;

export const PlatformCompatibilitySchema = z.object({
  sourcePlatform: PlatformSchema,
  targetPlatform: PlatformSchema,
  overallCompatibility: z.number().min(0).max(100), // Percentage
  features: z.array(FeatureCompatibilitySchema),
  warnings: z.array(z.string()),
  recommendations: z.array(z.string()),
});

export type PlatformCompatibility = z.infer<typeof PlatformCompatibilitySchema>;
