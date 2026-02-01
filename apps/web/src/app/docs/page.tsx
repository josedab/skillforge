import Link from 'next/link';
import { Book, Terminal, Code, Rocket, Shield, Zap } from 'lucide-react';

const DOCS_SECTIONS = [
  {
    title: 'Getting Started',
    description: 'Learn the basics of SkillForge and get up and running quickly',
    href: '/docs/getting-started',
    icon: Rocket,
  },
  {
    title: 'Creating Skills',
    description: 'Build and publish your own skills for the marketplace',
    href: '/docs/creating-skills',
    icon: Code,
  },
  {
    title: 'CLI Reference',
    description: 'Complete reference for the SkillForge command-line interface',
    href: '/docs/cli',
    icon: Terminal,
  },
  {
    title: 'SDK Reference',
    description: 'API documentation for the SkillForge SDK',
    href: '/docs/sdk',
    icon: Book,
  },
];

const QUICK_LINKS = [
  { title: 'Install a skill', code: 'skillforge install @skillforge/github' },
  { title: 'Search for skills', code: 'skillforge search api' },
  { title: 'Create a new skill', code: 'skillforge init my-skill' },
  { title: 'Publish your skill', code: 'skillforge publish' },
];

export default function DocsPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="text-center mb-16">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">Documentation</h1>
        <p className="text-xl text-gray-600 max-w-2xl mx-auto">
          Everything you need to discover, install, create, and publish skills for GitHub Copilot agents.
        </p>
      </div>

      {/* Quick Start */}
      <div className="bg-gradient-to-r from-primary-600 to-primary-800 rounded-2xl p-8 mb-12 text-white">
        <div className="flex items-center gap-3 mb-4">
          <Zap className="h-6 w-6" />
          <h2 className="text-2xl font-bold">Quick Start</h2>
        </div>
        <p className="text-primary-100 mb-6">Get started with SkillForge in under a minute.</p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {QUICK_LINKS.map((link, i) => (
            <div key={i} className="bg-black/20 rounded-lg p-4">
              <p className="text-sm text-primary-200 mb-2">{link.title}</p>
              <code className="text-white font-mono text-sm">{link.code}</code>
            </div>
          ))}
        </div>

        <div className="mt-6">
          <Link
            href="/docs/getting-started"
            className="inline-block bg-white text-primary-600 px-6 py-2 rounded-lg font-semibold hover:bg-primary-50 transition-colors"
          >
            Read the full guide →
          </Link>
        </div>
      </div>

      {/* Documentation Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
        {DOCS_SECTIONS.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="bg-white border border-gray-200 rounded-xl p-6 hover:shadow-lg hover:border-primary-300 transition-all group"
          >
            <div className="flex items-start gap-4">
              <div className="p-3 bg-primary-100 rounded-lg group-hover:bg-primary-200 transition-colors">
                <section.icon className="h-6 w-6 text-primary-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900 group-hover:text-primary-600 transition-colors">
                  {section.title}
                </h3>
                <p className="text-gray-600 mt-1">{section.description}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Additional Resources */}
      <div className="bg-gray-50 rounded-xl p-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Additional Resources</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-lg p-6 border border-gray-200">
            <Shield className="h-8 w-8 text-green-600 mb-4" />
            <h3 className="font-semibold text-gray-900 mb-2">Security Guidelines</h3>
            <p className="text-gray-600 text-sm mb-4">
              Best practices for securing your skills and protecting user data.
            </p>
            <Link href="/docs/security" className="text-primary-600 hover:text-primary-700 text-sm font-medium">
              Learn more →
            </Link>
          </div>
          
          <div className="bg-white rounded-lg p-6 border border-gray-200">
            <Code className="h-8 w-8 text-blue-600 mb-4" />
            <h3 className="font-semibold text-gray-900 mb-2">Example Skills</h3>
            <p className="text-gray-600 text-sm mb-4">
              Browse open-source skills to learn patterns and best practices.
            </p>
            <a 
              href="https://github.com/skillforge/examples" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-primary-600 hover:text-primary-700 text-sm font-medium"
            >
              View on GitHub →
            </a>
          </div>
          
          <div className="bg-white rounded-lg p-6 border border-gray-200">
            <Book className="h-8 w-8 text-purple-600 mb-4" />
            <h3 className="font-semibold text-gray-900 mb-2">API Reference</h3>
            <p className="text-gray-600 text-sm mb-4">
              Complete REST API documentation for advanced integrations.
            </p>
            <Link href="/docs/api" className="text-primary-600 hover:text-primary-700 text-sm font-medium">
              Explore API →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
