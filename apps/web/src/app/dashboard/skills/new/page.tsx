'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Package, 
  Code, 
  FileText, 
  Loader2,
  AlertCircle,
  CheckCircle
} from 'lucide-react';

const CATEGORIES = [
  { value: 'INTEGRATIONS', label: 'Integrations', icon: '🔌' },
  { value: 'ANALYSIS', label: 'Analysis', icon: '🔍' },
  { value: 'CODE_GENERATION', label: 'Code Generation', icon: '⚡' },
  { value: 'DOCUMENTATION', label: 'Documentation', icon: '📝' },
  { value: 'TESTING', label: 'Testing', icon: '🧪' },
  { value: 'DEVOPS', label: 'DevOps', icon: '🚀' },
  { value: 'DATA', label: 'Data', icon: '📊' },
  { value: 'SECURITY', label: 'Security', icon: '🔒' },
  { value: 'OTHER', label: 'Other', icon: '📦' },
];

const LICENSES = ['MIT', 'Apache-2.0', 'GPL-3.0', 'BSD-3-Clause', 'ISC', 'Proprietary'];

export default function NewSkillPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const [formData, setFormData] = useState({
    namespace: '',
    packageName: '',
    description: '',
    longDescription: '',
    category: '',
    keywords: '',
    repository: '',
    documentation: '',
    license: 'MIT',
    isPrivate: false,
  });

  const updateField = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value;
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const skillName = formData.namespace && formData.packageName 
    ? `@${formData.namespace}/${formData.packageName}` 
    : '';

  const validateStep1 = () => {
    if (!formData.namespace) return 'Namespace is required';
    if (!/^[a-z0-9-]+$/.test(formData.namespace)) return 'Namespace must be lowercase letters, numbers, and hyphens only';
    if (!formData.packageName) return 'Package name is required';
    if (!/^[a-z0-9-]+$/.test(formData.packageName)) return 'Package name must be lowercase letters, numbers, and hyphens only';
    if (!formData.description || formData.description.length < 10) return 'Description must be at least 10 characters';
    if (!formData.category) return 'Category is required';
    return null;
  };

  const handleNext = () => {
    const validationError = validateStep1();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    const token = localStorage.getItem('sf_token');
    if (!token) {
      router.push('/login');
      return;
    }

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const response = await fetch(`${API_URL}/api/v1/skills`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: skillName,
          description: formData.description,
          longDescription: formData.longDescription,
          category: formData.category,
          keywords: formData.keywords.split(',').map(k => k.trim()).filter(Boolean),
          repository: formData.repository || undefined,
          documentation: formData.documentation || undefined,
          license: formData.license,
          isPrivate: formData.isPrivate,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.message || 'Failed to create skill');
        setIsLoading(false);
        return;
      }

      setSuccess(true);
      setTimeout(() => {
        router.push('/dashboard/skills');
      }, 2000);
    } catch (err) {
      setError('Network error. Please try again.');
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="bg-green-50 rounded-full w-16 h-16 flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="h-8 w-8 text-green-500" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Skill Created!</h1>
        <p className="text-gray-600 mb-4">
          Your skill <code className="bg-gray-100 px-2 py-1 rounded">{skillName}</code> has been created.
        </p>
        <p className="text-gray-500 text-sm">Redirecting to your skills...</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <Link
        href="/dashboard/skills"
        className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-8"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My Skills
      </Link>

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Create a New Skill</h1>
        <p className="text-gray-600 mt-1">
          Register your skill to start publishing versions
        </p>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center gap-4 mb-8">
        <div className={`flex items-center gap-2 ${step >= 1 ? 'text-primary-600' : 'text-gray-400'}`}>
          <div className={`w-8 h-8 rounded-full flex items-center justify-center ${step >= 1 ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>
            1
          </div>
          <span className="font-medium">Basic Info</span>
        </div>
        <div className="flex-1 h-px bg-gray-200" />
        <div className={`flex items-center gap-2 ${step >= 2 ? 'text-primary-600' : 'text-gray-400'}`}>
          <div className={`w-8 h-8 rounded-full flex items-center justify-center ${step >= 2 ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>
            2
          </div>
          <span className="font-medium">Details</span>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3 mb-6">
          <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" />
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {step === 1 && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Package className="h-5 w-5" />
                Skill Identity
              </h2>
              
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Namespace
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">@</span>
                    <input
                      type="text"
                      value={formData.namespace}
                      onChange={updateField('namespace')}
                      placeholder="yourname"
                      className="w-full pl-7 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Your username or organization</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Package Name
                  </label>
                  <input
                    type="text"
                    value={formData.packageName}
                    onChange={updateField('packageName')}
                    placeholder="my-skill"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                  <p className="text-xs text-gray-500 mt-1">Lowercase, hyphens allowed</p>
                </div>
              </div>

              {skillName && (
                <div className="bg-gray-50 rounded-lg p-3 mb-4">
                  <p className="text-sm text-gray-600">
                    Your skill will be: <code className="font-mono text-primary-600">{skillName}</code>
                  </p>
                </div>
              )}

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={updateField('description')}
                  placeholder="A brief description of what your skill does"
                  maxLength={200}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
                <p className="text-xs text-gray-500 mt-1">{formData.description.length}/200 characters</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Category
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIES.map(cat => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, category: cat.value }))}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        formData.category === cat.value
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <span className="text-lg mr-2">{cat.icon}</span>
                      <span className="text-sm font-medium">{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="bg-primary-600 text-white px-6 py-3 rounded-lg hover:bg-primary-700 transition-colors"
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Additional Details
              </h2>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Long Description (Optional)
                </label>
                <textarea
                  value={formData.longDescription}
                  onChange={updateField('longDescription')}
                  placeholder="Detailed description of your skill, its features, and use cases..."
                  rows={4}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Keywords (Optional)
                </label>
                <input
                  type="text"
                  value={formData.keywords}
                  onChange={updateField('keywords')}
                  placeholder="api, rest, graphql, connector"
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
                <p className="text-xs text-gray-500 mt-1">Comma-separated keywords for search</p>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Repository URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={formData.repository}
                    onChange={updateField('repository')}
                    placeholder="https://github.com/..."
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Documentation URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={formData.documentation}
                    onChange={updateField('documentation')}
                    placeholder="https://docs.example.com"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    License
                  </label>
                  <select
                    value={formData.license}
                    onChange={updateField('license')}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  >
                    {LICENSES.map(lic => (
                      <option key={lic} value={lic}>{lic}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.isPrivate}
                      onChange={updateField('isPrivate')}
                      className="w-5 h-5 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
                    />
                    <div>
                      <span className="font-medium text-gray-700">Private Skill</span>
                      <p className="text-xs text-gray-500">Only visible to your organization</p>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-6 py-3 text-gray-600 hover:text-gray-900 transition-colors"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="flex items-center gap-2 bg-primary-600 text-white px-6 py-3 rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Creating...
                  </>
                ) : (
                  'Create Skill'
                )}
              </button>
            </div>
          </div>
        )}
      </form>

      {/* CLI Hint */}
      <div className="mt-8 bg-gray-900 rounded-xl p-6 text-white">
        <h3 className="font-semibold mb-2 flex items-center gap-2">
          <Code className="h-5 w-5" />
          Prefer the CLI?
        </h3>
        <p className="text-gray-400 text-sm mb-3">
          You can also create and publish skills using the SkillForge CLI:
        </p>
        <code className="block bg-black/50 rounded-lg p-3 text-sm">
          skillforge init my-skill && cd my-skill && skillforge publish
        </code>
      </div>
    </div>
  );
}
