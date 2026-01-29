import { SkillCard } from '@/components/skill-card';

const FEATURED_SKILLS = [
  {
    name: '@skillforge/github',
    description: 'GitHub integration for Copilot agents - access repositories, issues, PRs, and more',
    version: '1.0.0',
    author: 'SkillForge',
    category: 'Integrations',
    downloads: 12453,
    rating: 4.9,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@skillforge/slack',
    description: 'Slack integration for sending messages, reading channels, and managing workflows',
    version: '1.0.0',
    author: 'SkillForge',
    category: 'Integrations',
    downloads: 8921,
    rating: 4.8,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@acme/jira-integration',
    description: 'Complete Jira integration with JQL search, issue management, and sprint tracking',
    version: '2.3.1',
    author: 'Acme Corp',
    category: 'Integrations',
    downloads: 5234,
    rating: 4.7,
    price: 29.99,
    isFree: false,
    isVerified: true,
  },
  {
    name: '@skillforge/code-review',
    description: 'AI-powered code review assistant - analyze PRs, suggest improvements',
    version: '1.2.0',
    author: 'SkillForge',
    category: 'Analysis',
    downloads: 7832,
    rating: 4.6,
    isFree: true,
    isVerified: true,
  },
];

const CATEGORIES = [
  { name: 'Integrations', count: 156, icon: '🔌' },
  { name: 'Analysis', count: 89, icon: '🔍' },
  { name: 'Code Generation', count: 67, icon: '⚡' },
  { name: 'Documentation', count: 45, icon: '📝' },
  { name: 'Testing', count: 78, icon: '🧪' },
  { name: 'DevOps', count: 92, icon: '🚀' },
  { name: 'Data', count: 54, icon: '📊' },
  { name: 'Security', count: 38, icon: '🔒' },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero Section */}
      <section className="bg-gradient-to-r from-primary-600 to-primary-800 text-white py-20">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <h1 className="text-5xl font-bold mb-6">
            The Marketplace for Copilot Agent Skills
          </h1>
          <p className="text-xl text-primary-100 mb-8 max-w-2xl mx-auto">
            Discover, install, and publish skills that extend what your GitHub Copilot agents can do. 
            Like npm, but for AI agent capabilities.
          </p>
          <div className="flex justify-center gap-4">
            <a
              href="/skills"
              className="bg-white text-primary-600 px-8 py-3 rounded-lg font-semibold hover:bg-gray-100"
            >
              Browse Skills
            </a>
            <a
              href="/docs/getting-started"
              className="border border-white text-white px-8 py-3 rounded-lg font-semibold hover:bg-white/10"
            >
              Get Started
            </a>
          </div>
          <div className="mt-12">
            <code className="bg-black/30 px-6 py-3 rounded-lg text-lg">
              skillforge install @skillforge/github @skillforge/slack
            </code>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="bg-white py-12 border-b">
        <div className="max-w-7xl mx-auto px-4">
          <div className="grid grid-cols-4 gap-8 text-center">
            <div>
              <div className="text-4xl font-bold text-gray-900">1,234</div>
              <div className="text-gray-600">Skills Published</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-gray-900">50K+</div>
              <div className="text-gray-600">Monthly Installs</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-gray-900">500+</div>
              <div className="text-gray-600">Skill Creators</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-gray-900">99.9%</div>
              <div className="text-gray-600">Uptime</div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Skills */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900">Featured Skills</h2>
            <a href="/skills" className="text-primary-600 hover:text-primary-700">
              View all →
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {FEATURED_SKILLS.map((skill) => (
              <SkillCard key={skill.name} skill={skill} />
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="py-16 bg-gray-100">
        <div className="max-w-7xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-gray-900 mb-8">Browse by Category</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {CATEGORIES.map((category) => (
              <a
                key={category.name}
                href={`/categories/${category.name.toLowerCase()}`}
                className="bg-white p-6 rounded-lg shadow-sm hover:shadow-md transition-shadow"
              >
                <span className="text-3xl mb-2 block">{category.icon}</span>
                <h3 className="font-semibold text-gray-900">{category.name}</h3>
                <p className="text-gray-500 text-sm">{category.count} skills</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-gray-900 text-white">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <h2 className="text-4xl font-bold mb-6">Ready to build your skill?</h2>
          <p className="text-xl text-gray-400 mb-8 max-w-2xl mx-auto">
            Join hundreds of creators earning revenue by publishing skills to SkillForge.
            70% revenue share, global distribution, zero hassle.
          </p>
          <div className="flex justify-center gap-4">
            <a
              href="/docs/creating-skills"
              className="bg-primary-600 text-white px-8 py-3 rounded-lg font-semibold hover:bg-primary-700"
            >
              Start Creating
            </a>
            <a
              href="/pricing"
              className="border border-gray-600 text-white px-8 py-3 rounded-lg font-semibold hover:bg-gray-800"
            >
              View Pricing
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
