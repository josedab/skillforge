import Link from 'next/link';
import { ArrowLeft, Terminal } from 'lucide-react';

const COMMANDS = [
  {
    name: 'login',
    description: 'Authenticate with your SkillForge account',
    usage: 'skillforge login',
    options: [
      { flag: '--token <token>', desc: 'Use API token instead of browser login' },
    ],
  },
  {
    name: 'search',
    description: 'Search for skills in the marketplace',
    usage: 'skillforge search <query>',
    options: [
      { flag: '-c, --category <cat>', desc: 'Filter by category' },
      { flag: '--free', desc: 'Show only free skills' },
      { flag: '--paid', desc: 'Show only paid skills' },
      { flag: '-l, --limit <n>', desc: 'Number of results (default: 10)' },
    ],
  },
  {
    name: 'install',
    description: 'Install a skill to your project',
    usage: 'skillforge install <skill-name>',
    options: [
      { flag: '-v, --version <ver>', desc: 'Install specific version' },
      { flag: '--save-dev', desc: 'Save as dev dependency' },
    ],
  },
  {
    name: 'info',
    description: 'Get detailed information about a skill',
    usage: 'skillforge info <skill-name>',
    options: [],
  },
  {
    name: 'init',
    description: 'Initialize a new skill project',
    usage: 'skillforge init <name>',
    options: [
      { flag: '--template <tpl>', desc: 'Use a starter template' },
    ],
  },
  {
    name: 'publish',
    description: 'Publish your skill to the marketplace',
    usage: 'skillforge publish',
    options: [
      { flag: '--dry-run', desc: 'Simulate publishing without uploading' },
      { flag: '--tag <tag>', desc: 'Publish with a specific tag (e.g., beta)' },
    ],
  },
  {
    name: 'list',
    description: 'List installed skills in current project',
    usage: 'skillforge list',
    options: [
      { flag: '--outdated', desc: 'Show skills with available updates' },
    ],
  },
  {
    name: 'config',
    description: 'Manage CLI configuration',
    usage: 'skillforge config <key> [value]',
    options: [
      { flag: '--global', desc: 'Set global configuration' },
      { flag: '--list', desc: 'List all configuration values' },
    ],
  },
];

export default function CLIReferencePage() {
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
        <Terminal className="h-10 w-10" />
        CLI Reference
      </h1>
      <p className="text-xl text-gray-600 mb-8">
        Complete reference for the SkillForge command-line interface.
      </p>

      {/* Installation */}
      <div className="bg-gray-50 rounded-lg p-6 mb-8">
        <h2 className="font-semibold text-gray-900 mb-4">Installation</h2>
        <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm">
          <span className="text-gray-400">$ </span>npm install -g skillforge
        </div>
      </div>

      {/* Commands */}
      <div className="space-y-8">
        {COMMANDS.map((cmd) => (
          <div key={cmd.name} id={cmd.name} className="bg-white border border-gray-200 rounded-lg p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-2 font-mono">
              skillforge {cmd.name}
            </h2>
            <p className="text-gray-600 mb-4">{cmd.description}</p>
            
            <h3 className="text-sm font-semibold text-gray-500 uppercase mb-2">Usage</h3>
            <div className="bg-gray-900 text-white p-3 rounded-lg font-mono text-sm mb-4">
              <span className="text-gray-400">$ </span>{cmd.usage}
            </div>

            {cmd.options.length > 0 && (
              <>
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-2">Options</h3>
                <table className="w-full text-sm">
                  <tbody>
                    {cmd.options.map((opt, i) => (
                      <tr key={i} className="border-b border-gray-100 last:border-0">
                        <td className="py-2 pr-4 font-mono text-primary-600 whitespace-nowrap">
                          {opt.flag}
                        </td>
                        <td className="py-2 text-gray-600">{opt.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Global Options */}
      <div className="mt-8 bg-gray-50 rounded-lg p-6">
        <h2 className="font-semibold text-gray-900 mb-4">Global Options</h2>
        <p className="text-gray-600 mb-4">These options are available for all commands:</p>
        <table className="w-full text-sm">
          <tbody>
            <tr className="border-b border-gray-200">
              <td className="py-2 pr-4 font-mono text-primary-600">--help, -h</td>
              <td className="py-2 text-gray-600">Show help information</td>
            </tr>
            <tr className="border-b border-gray-200">
              <td className="py-2 pr-4 font-mono text-primary-600">--version, -V</td>
              <td className="py-2 text-gray-600">Show version number</td>
            </tr>
            <tr className="border-b border-gray-200">
              <td className="py-2 pr-4 font-mono text-primary-600">--verbose</td>
              <td className="py-2 text-gray-600">Enable verbose output</td>
            </tr>
            <tr>
              <td className="py-2 pr-4 font-mono text-primary-600">--json</td>
              <td className="py-2 text-gray-600">Output in JSON format</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
