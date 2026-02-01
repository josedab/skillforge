import Link from 'next/link';
import { ArrowLeft, Book, Code } from 'lucide-react';

const API_REFERENCE = [
  {
    name: 'defineSkill',
    description: 'Creates a skill factory function that can be instantiated with configuration.',
    signature: 'defineSkill<TConfig>(options: SkillOptions<TConfig>): SkillFactory<TConfig>',
    params: [
      { name: 'name', type: 'string', desc: 'Skill name in format @namespace/package' },
      { name: 'version', type: 'string', desc: 'Semantic version string' },
      { name: 'tools', type: 'ToolDefinition[]', desc: 'Array of tool definitions' },
      { name: 'initialize?', type: '(config) => Promise<void>', desc: 'Optional initialization hook' },
      { name: 'shutdown?', type: '() => Promise<void>', desc: 'Optional cleanup hook' },
    ],
    example: `import { defineSkill } from '@skillforge/sdk';

export const mySkill = defineSkill<{ apiKey: string }>({
  name: '@myname/my-skill',
  version: '1.0.0',
  tools: [/* ... */],
  initialize: async (config) => {
    // Setup resources
  },
});`,
  },
  {
    name: 'defineTool',
    description: 'Creates a tool definition with type-safe parameters and execution logic.',
    signature: 'defineTool(options: ToolOptions): ToolDefinition',
    params: [
      { name: 'name', type: 'string', desc: 'Tool name (snake_case recommended)' },
      { name: 'description', type: 'string', desc: 'Description shown to the AI model' },
      { name: 'parameters', type: 'JSONSchema', desc: 'JSON Schema for tool parameters' },
      { name: 'execute', type: '(params, context) => Promise<any>', desc: 'Tool implementation' },
    ],
    example: `import { defineTool } from '@skillforge/sdk';

const myTool = defineTool({
  name: 'get_user',
  description: 'Retrieve user information by ID',
  parameters: {
    type: 'object',
    properties: {
      userId: { type: 'string', description: 'User ID' },
    },
    required: ['userId'],
  },
  execute: async (params, context) => {
    const { userId } = params as { userId: string };
    return await fetchUser(userId);
  },
});`,
  },
];

const TYPES = [
  {
    name: 'SkillInstance<TConfig>',
    description: 'The instantiated skill returned by calling a skill factory.',
    properties: [
      { name: 'name', type: 'string', desc: 'Skill name' },
      { name: 'version', type: 'string', desc: 'Skill version' },
      { name: 'config', type: 'TConfig', desc: 'User-provided configuration' },
      { name: 'getTools()', type: 'ToolDefinition[]', desc: 'Returns tool definitions' },
      { name: 'executeTool(name, params)', type: 'Promise<any>', desc: 'Executes a tool' },
      { name: 'initialize()', type: 'Promise<void>', desc: 'Initializes the skill' },
      { name: 'shutdown()', type: 'Promise<void>', desc: 'Cleans up resources' },
    ],
  },
  {
    name: 'ToolContext<TConfig>',
    description: 'Context passed to tool execute functions.',
    properties: [
      { name: 'config', type: 'TConfig', desc: 'Skill configuration' },
      { name: 'skillName', type: 'string', desc: 'Name of the skill' },
      { name: 'skillVersion', type: 'string', desc: 'Version of the skill' },
    ],
  },
];

export default function SDKReferencePage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      {/* Breadcrumb */}
      <nav className="mb-8">
        <Link href="/docs" className="text-primary-600 hover:text-primary-700 flex items-center gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Documentation
        </Link>
      </nav>

      <h1 className="text-4xl font-bold text-gray-900 mb-4 flex items-center gap-3">
        <Book className="h-10 w-10" />
        SDK Reference
      </h1>
      <p className="text-xl text-gray-600 mb-8">
        API documentation for the SkillForge SDK.
      </p>

      {/* Installation */}
      <div className="bg-gray-50 rounded-lg p-6 mb-8">
        <h2 className="font-semibold text-gray-900 mb-4">Installation</h2>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm">
          <span className="text-gray-400">$ </span>npm install @skillforge/sdk
        </div>
      </div>

      {/* API Reference */}
      <h2 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
        <Code className="h-6 w-6" />
        Functions
      </h2>

      <div className="space-y-8 mb-12">
        {API_REFERENCE.map((api) => (
          <div key={api.name} id={api.name} className="bg-white border border-gray-200 rounded-lg p-6">
            <h3 className="text-xl font-bold text-gray-900 mb-2 font-mono text-primary-600">
              {api.name}
            </h3>
            <p className="text-gray-600 mb-4">{api.description}</p>
            
            <h4 className="text-sm font-semibold text-gray-500 uppercase mb-2">Signature</h4>
            <div className="bg-gray-100 p-3 rounded-lg font-mono text-sm mb-4 overflow-x-auto">
              {api.signature}
            </div>

            <h4 className="text-sm font-semibold text-gray-500 uppercase mb-2">Parameters</h4>
            <table className="w-full text-sm mb-4">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 pr-4">Name</th>
                  <th className="text-left py-2 pr-4">Type</th>
                  <th className="text-left py-2">Description</th>
                </tr>
              </thead>
              <tbody>
                {api.params.map((param, i) => (
                  <tr key={i} className="border-b border-gray-100">
                    <td className="py-2 pr-4 font-mono text-primary-600">{param.name}</td>
                    <td className="py-2 pr-4 font-mono text-gray-500">{param.type}</td>
                    <td className="py-2 text-gray-600">{param.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h4 className="text-sm font-semibold text-gray-500 uppercase mb-2">Example</h4>
            <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm overflow-x-auto">
              <pre>{api.example}</pre>
            </div>
          </div>
        ))}
      </div>

      {/* Types */}
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Types</h2>

      <div className="space-y-8">
        {TYPES.map((type) => (
          <div key={type.name} id={type.name} className="bg-white border border-gray-200 rounded-lg p-6">
            <h3 className="text-xl font-bold text-gray-900 mb-2 font-mono text-blue-600">
              {type.name}
            </h3>
            <p className="text-gray-600 mb-4">{type.description}</p>
            
            <h4 className="text-sm font-semibold text-gray-500 uppercase mb-2">Properties</h4>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 pr-4">Name</th>
                  <th className="text-left py-2 pr-4">Type</th>
                  <th className="text-left py-2">Description</th>
                </tr>
              </thead>
              <tbody>
                {type.properties.map((prop, i) => (
                  <tr key={i} className="border-b border-gray-100">
                    <td className="py-2 pr-4 font-mono text-primary-600">{prop.name}</td>
                    <td className="py-2 pr-4 font-mono text-gray-500">{prop.type}</td>
                    <td className="py-2 text-gray-600">{prop.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
