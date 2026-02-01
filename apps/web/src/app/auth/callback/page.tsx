'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, AlertCircle } from 'lucide-react';

function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const storedState = localStorage.getItem('sf_oauth_state');

    // Validate state to prevent CSRF
    if (state !== storedState) {
      setError('Invalid OAuth state. Please try again.');
      return;
    }

    if (!code) {
      setError('No authorization code received.');
      return;
    }

    // Exchange code for token
    const exchangeCode = async () => {
      try {
        const response = await fetch(`${API_URL}/api/v1/auth/github/callback?code=${code}&state=${state}`);
        
        if (!response.ok) {
          const data = await response.json();
          setError(data.message || 'Authentication failed');
          return;
        }

        const data = await response.json();
        
        localStorage.setItem('sf_token', data.token);
        localStorage.setItem('sf_refresh_token', data.refreshToken);
        localStorage.setItem('sf_user', JSON.stringify(data.user));
        localStorage.removeItem('sf_oauth_state');
        
        // Redirect to dashboard
        router.push('/dashboard');
      } catch {
        setError('Network error. Please try again.');
      }
    };

    exchangeCode();
  }, [searchParams, router, API_URL]);

  if (error) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center py-12 px-4">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 flex flex-col items-center gap-4">
            <AlertCircle className="h-12 w-12 text-red-500" />
            <div>
              <h2 className="text-lg font-semibold text-red-900">Authentication Failed</h2>
              <p className="text-red-700 mt-1">{error}</p>
            </div>
          </div>
          <a
            href="/login"
            className="inline-block bg-primary-600 text-white px-6 py-3 rounded-lg hover:bg-primary-700 transition-colors"
          >
            Back to Login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-200px)] flex items-center justify-center py-12 px-4">
      <div className="max-w-md w-full text-center space-y-6">
        <Loader2 className="h-12 w-12 animate-spin text-primary-600 mx-auto" />
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Completing sign in...</h2>
          <p className="text-gray-600 mt-1">Please wait while we authenticate your account.</p>
        </div>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center py-12 px-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary-600" />
      </div>
    }>
      <AuthCallbackContent />
    </Suspense>
  );
}
