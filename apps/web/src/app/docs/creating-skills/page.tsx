import Link from 'next/link';
import { ArrowLeft, ArrowRight, Code, Package, Upload, CheckCircle } from 'lucide-react';

export default function CreatingSkillsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      {/* Breadcrumb */}
      <nav className="mb-8">
        <Link href="/docs" className="text-primary-600 hover:text-primary-700 flex items-center gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Documentation
        </Link>
      </nav>

      <h1 className="text-4xl font-bold text-gray-900 mb-4">Creating Skills</h1>
      <p className="text-xl text-gray-600 mb-8">
        Learn how to build, test, and publish your own skills for the SkillForge marketplace.
      </p>

      {/* Table of Contents */}
      <div className="bg-gray-50 rounded-lg p-6 mb-8">
        <h2 className="font-semibold text-gray-900 mb-4">On this page</h2>
        <ul className="space-y-2 text-sm">
          <li><a href="#init" className="text-primary-600 hover:text-primary-700">Initialize a skill project</a></li>
          <li><a href="#manifest" className="text-primary-600 hover:text-primary-700">The skill manifest</a></li>
          <li><a href="#tools" className="text-primary-600 hover:text-primary-700">Defining tools</a></li>
          <li><a href="#testing" className="text-primary-600 hover:text-primary-700">Testing your skill</a></li>
          <li><a href="#publishing" className="text-primary-600 hover:text-primary-700">Publishing to the marketplace</a></li>
        </ul>
      </div>

      {/* Content */}
      <div className="prose prose-lg max-w-none">
        <h2 id="init" className="flex items-center gap-3">
          <Package className="h-6 w-6 text-primary-600" />
          Initialize a skill project
        </h2>
        <p>Create a new skill using the CLI:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge init my-awesome-skill
          <br />
          <span className="text-gray-400">$ </span>cd my-awesome-skill
        </div>

        <p>This creates the following structure:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <pre>{`my-awesome-skill/
├── src/
│   └── index.ts      # Main skill entry
├── skillforge.yaml   # Skill manifest
├── package.json
├── tsconfig.json
└── README.md`}</pre>
        </div>

        <h2 id="manifest" className="flex items-center gap-3">
          <Code className="h-6 w-6 text-blue-600" />
          The skill manifest
        </h2>
        <p>
          The <code>skillforge.yaml</code> file defines your skill&apos;s metadata, tools, and capabilities:
        </p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose overflow-x-auto">
          <pre>{`name: "@yourname/my-awesome-skill"
version: "1.0.0"
description: "A skill that does amazing things"

author:
  name: "Your Name"
  email: "you@example.com"

license: MIT

copilot:
  sdkVersion: ">=1.0.0"

capabilities:
  - my-skill:read
  - my-skill:write

tools:
  - name: my_tool
    description: "Does something useful"
    parameters:
      type: object
      properties:
        input:
          type: string
          description: "Input parameter"
      required:
        - input

keywords:
  - utility
  - automation`}</pre>
        </div>

        <h2 id="tools">Defining tools</h2>
        <p>Implement your tools in TypeScript using the SDK:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose overflow-x-auto">
          <pre>{`// src/index.ts
import { defineSkill, defineTool } from '@skillforge/sdk';

export interface MySkillConfig {
  apiKey: string;
}

export const mySkill = defineSkill<MySkillConfig>({
  name: '@yourname/my-awesome-skill',
  version: '1.0.0',
  
  tools: [
    defineTool({
      name: 'my_tool',
      description: 'Does something useful',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Input' },
        },
        required: ['input'],
      },
      execute: async (params, context) => {
        const { input } = params as { input: string };
        const { config } = context;
        
        // Your implementation here
        const result = await processInput(input, config.apiKey);
        
        return { result };
      },
    }),
  ],
});`}</pre>
        </div>

        <h2 id="testing" className="flex items-center gap-3">
          <CheckCircle className="h-6 w-6 text-green-600" />
          Testing your skill
        </h2>
        <p>Run local tests before publishing:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>npm run test
          <br /><br />
          <span className="text-green-400">✓</span> All tests passed
        </div>

        <p>Test your skill interactively:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge test
          <br /><br />
          Starting local skill server...
          <br />
          <span className="text-green-400">✓</span> Server running at http://localhost:3456
          <br />
          <span className="text-gray-400">Try: curl -X POST http://localhost:3456/tools/my_tool</span>
        </div>

        <h2 id="publishing" className="flex items-center gap-3">
          <Upload className="h-6 w-6 text-purple-600" />
          Publishing to the marketplace
        </h2>
        <p>When you&apos;re ready, publish your skill:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge publish
          <br /><br />
          <span className="text-cyan-400">→</span> Building package...
          <br />
          <span className="text-cyan-400">→</span> Running security scan...
          <br />
          <span className="text-cyan-400">→</span> Uploading to registry...
          <br /><br />
          <span className="text-green-400">✓</span> Published @yourname/my-awesome-skill@1.0.0
          <br />
          <span className="text-gray-400">View at: https://skillforge.dev/skills/@yourname/my-awesome-skill</span>
        </div>

        <div className="not-prose bg-blue-50 border border-blue-200 rounded-lg p-6 my-8">
          <h3 className="font-semibold text-blue-900 mb-2">💡 Pro tip</h3>
          <p className="text-blue-800">
            All published skills go through automated security scanning. Make sure to not include 
            any hardcoded credentials or secrets in your code.
          </p>
        </div>

        <h2>Next steps</h2>
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/docs/sdk"
            className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-lg hover:border-primary-300 hover:shadow transition-all"
          >
            <div>
              <p className="font-semibold text-gray-900">SDK Reference</p>
              <p className="text-sm text-gray-600">Complete API documentation</p>
            </div>
            <ArrowRight className="h-5 w-5 text-gray-400" />
          </Link>
          <Link
            href="/skills"
            className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-lg hover:border-primary-300 hover:shadow transition-all"
          >
            <div>
              <p className="font-semibold text-gray-900">Browse Skills</p>
              <p className="text-sm text-gray-600">See examples from other creators</p>
            </div>
            <ArrowRight className="h-5 w-5 text-gray-400" />
          </Link>
        </div>
      </div>
    </div>
  );
}
