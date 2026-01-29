import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SkillForge - Copilot Agent Skills Marketplace',
  description: 'Discover, install, and publish skills for GitHub Copilot agents',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gray-50">
        <header className="bg-white border-b border-gray-200">
          <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16">
              <div className="flex items-center">
                <a href="/" className="flex items-center">
                  <span className="text-2xl font-bold text-primary-600">SkillForge</span>
                </a>
                <div className="hidden md:flex ml-10 space-x-8">
                  <a href="/skills" className="text-gray-600 hover:text-gray-900">Browse</a>
                  <a href="/categories" className="text-gray-600 hover:text-gray-900">Categories</a>
                  <a href="/docs" className="text-gray-600 hover:text-gray-900">Docs</a>
                </div>
              </div>
              <div className="flex items-center space-x-4">
                <div className="relative">
                  <input
                    type="search"
                    placeholder="Search skills..."
                    className="w-64 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>
                <a href="/login" className="text-gray-600 hover:text-gray-900">Log in</a>
                <a href="/signup" className="bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700">
                  Sign up
                </a>
              </div>
            </div>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="bg-gray-900 text-gray-400 mt-20">
          <div className="max-w-7xl mx-auto px-4 py-12">
            <div className="grid grid-cols-4 gap-8">
              <div>
                <h3 className="text-white font-semibold mb-4">SkillForge</h3>
                <p className="text-sm">The marketplace for GitHub Copilot Agent Skills</p>
              </div>
              <div>
                <h4 className="text-white font-semibold mb-4">Resources</h4>
                <ul className="space-y-2 text-sm">
                  <li><a href="/docs" className="hover:text-white">Documentation</a></li>
                  <li><a href="/docs/sdk" className="hover:text-white">SDK Reference</a></li>
                  <li><a href="/docs/cli" className="hover:text-white">CLI Guide</a></li>
                </ul>
              </div>
              <div>
                <h4 className="text-white font-semibold mb-4">Creators</h4>
                <ul className="space-y-2 text-sm">
                  <li><a href="/publish" className="hover:text-white">Publish a Skill</a></li>
                  <li><a href="/docs/creating-skills" className="hover:text-white">Creating Skills</a></li>
                  <li><a href="/dashboard" className="hover:text-white">Creator Dashboard</a></li>
                </ul>
              </div>
              <div>
                <h4 className="text-white font-semibold mb-4">Company</h4>
                <ul className="space-y-2 text-sm">
                  <li><a href="/about" className="hover:text-white">About</a></li>
                  <li><a href="/blog" className="hover:text-white">Blog</a></li>
                  <li><a href="/contact" className="hover:text-white">Contact</a></li>
                </ul>
              </div>
            </div>
            <div className="border-t border-gray-800 mt-8 pt-8 text-sm">
              <p>&copy; 2026 SkillForge. All rights reserved.</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
