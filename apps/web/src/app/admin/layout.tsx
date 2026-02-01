import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin - Trust Score Certification | SkillForge',
  description: 'Administer and certify skill trust scores',
};

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Admin Navigation */}
      <nav className="bg-gray-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14">
            <div className="flex items-center gap-8">
              <a href="/" className="font-bold text-lg">
                SkillForge <span className="text-xs bg-yellow-500 text-gray-900 px-2 py-0.5 rounded ml-2">Admin</span>
              </a>
              <div className="flex gap-6 text-sm">
                <a href="/admin/trust-scores" className="text-white hover:text-gray-300">
                  Trust Scores
                </a>
                <a href="/admin/skills" className="text-gray-400 hover:text-gray-300">
                  Skills
                </a>
                <a href="/admin/users" className="text-gray-400 hover:text-gray-300">
                  Users
                </a>
                <a href="/admin/governance" className="text-gray-400 hover:text-gray-300">
                  Governance
                </a>
                <a href="/admin/analytics" className="text-gray-400 hover:text-gray-300">
                  Analytics
                </a>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <button className="text-gray-400 hover:text-white">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </button>
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-sm font-medium">
                A
              </div>
            </div>
          </div>
        </div>
      </nav>
      
      {/* Page Content */}
      {children}
    </div>
  );
}
