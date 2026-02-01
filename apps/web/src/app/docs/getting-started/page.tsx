import Link from 'next/link';
import { ArrowLeft, ArrowRight, Terminal, Package, CheckCircle } from 'lucide-react';

export default function GettingStartedPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      {/* Breadcrumb */}
      <nav className="mb-8">
        <Link href="/docs" className="text-primary-600 hover:text-primary-700 flex items-center gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Documentation
        </Link>
      </nav>

      <h1 className="text-4xl font-bold text-gray-900 mb-4">Getting Started</h1>
      <p className="text-xl text-gray-600 mb-8">
        Learn how to install and use skills in your Copilot agents.
      </p>

      {/* Table of Contents */}
      <div className="bg-gray-50 rounded-lg p-6 mb-8">
        <h2 className="font-semibold text-gray-900 mb-4">On this page</h2>
        <ul className="space-y-2 text-sm">
          <li><a href="#prerequisites" className="text-primary-600 hover:text-primary-700">Prerequisites</a></li>
          <li><a href="#install-cli" className="text-primary-600 hover:text-primary-700">Install the CLI</a></li>
          <li><a href="#your-first-skill" className="text-primary-600 hover:text-primary-700">Install your first skill</a></li>
          <li><a href="#using-skills" className="text-primary-600 hover:text-primary-700">Using skills in your agent</a></li>
          <li><a href="#next-steps" className="text-primary-600 hover:text-primary-700">Next steps</a></li>
        </ul>
      </div>

      {/* Content */}
      <div className="prose prose-lg max-w-none">
        <h2 id="prerequisites" className="flex items-center gap-3">
          <CheckCircle className="h-6 w-6 text-green-500" />
          Prerequisites
        </h2>
        <p>Before you begin, make sure you have:</p>
        <ul>
          <li><strong>Node.js 20+</strong> installed on your machine</li>
          <li><strong>npm 10+</strong> or another package manager</li>
          <li>A <strong>SkillForge account</strong> (free to create)</li>
        </ul>

        <h2 id="install-cli" className="flex items-center gap-3">
          <Terminal className="h-6 w-6 text-primary-600" />
          Install the CLI
        </h2>
        <p>Install the SkillForge CLI globally:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>npm install -g skillforge
        </div>

        <p>Verify the installation:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge --version
          <br />
          <span className="text-green-400">skillforge/1.0.0</span>
        </div>

        <p>Log in to your account:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge login
        </div>

        <h2 id="your-first-skill" className="flex items-center gap-3">
          <Package className="h-6 w-6 text-blue-600" />
          Install your first skill
        </h2>
        <p>Search for available skills:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge search github
          <br /><br />
          <span className="text-cyan-400">@skillforge/github</span>@1.0.0
          <br />
          GitHub integration for Copilot agents
          <br />
          <span className="text-green-400">Free</span> · ★ 4.9 · ↓ 12.4K
        </div>

        <p>Install a skill:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose">
          <span className="text-gray-400">$ </span>skillforge install @skillforge/github
          <br /><br />
          <span className="text-green-400">✓</span> Installed @skillforge/github@1.0.0
        </div>

        <h2 id="using-skills">Using skills in your agent</h2>
        <p>Once installed, import and use the skill in your Copilot SDK project:</p>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm not-prose overflow-x-auto">
          <pre>{`import { createCopilotSession } from '@github/copilot-sdk';
import { githubSkill } from '@skillforge/github';

const session = await createCopilotSession({
  skills: [
    githubSkill({
      token: process.env.GITHUB_TOKEN,
    }),
  ],
});

// Your agent now has access to GitHub tools!
// - github_get_repo
// - github_list_issues
// - github_create_issue
// - ... and more`}</pre>
        </div>

        <h2 id="next-steps">Next steps</h2>
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/docs/creating-skills"
            className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-lg hover:border-primary-300 hover:shadow transition-all"
          >
            <div>
              <p className="font-semibold text-gray-900">Create your own skill</p>
              <p className="text-sm text-gray-600">Learn to build and publish skills</p>
            </div>
            <ArrowRight className="h-5 w-5 text-gray-400" />
          </Link>
          <Link
            href="/docs/cli"
            className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-lg hover:border-primary-300 hover:shadow transition-all"
          >
            <div>
              <p className="font-semibold text-gray-900">CLI Reference</p>
              <p className="text-sm text-gray-600">Explore all CLI commands</p>
            </div>
            <ArrowRight className="h-5 w-5 text-gray-400" />
          </Link>
        </div>
      </div>
    </div>
  );
}
