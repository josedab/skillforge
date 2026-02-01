'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from './api';
import type {
  Skill,
  SkillsListResponse,
  SearchResponse,
  CategoriesResponse,
  TrendingResponse,
  User,
  DashboardStats,
  UserSkill,
  ReviewsResponse,
  ApiKey,
} from './types';

// Generic fetch hook
function useFetch<T>(
  fetchFn: () => Promise<{ data?: T; error?: string }>,
  deps: unknown[] = []
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchFn();
    if (result.error) {
      setError(result.error);
    } else if (result.data) {
      setData(result.data);
    }
    setLoading(false);
  }, deps);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

// Skills hooks
export function useSkills(params: {
  page?: number;
  limit?: number;
  category?: string;
  sort?: string;
} = {}) {
  const queryParams = new URLSearchParams();
  if (params.page) queryParams.set('page', params.page.toString());
  if (params.limit) queryParams.set('limit', params.limit.toString());
  if (params.category && params.category !== 'All') {
    queryParams.set('category', params.category.toUpperCase().replace(' ', '_'));
  }
  if (params.sort) queryParams.set('sort', params.sort);

  return useFetch<SkillsListResponse>(
    () => api.get(`/api/v1/skills?${queryParams.toString()}`),
    [params.page, params.limit, params.category, params.sort]
  );
}

export function useSkill(name: string) {
  return useFetch<Skill>(
    () => api.get(`/api/v1/skills/${encodeURIComponent(name)}`),
    [name]
  );
}

export function useSearchSkills(params: {
  q: string;
  category?: string;
  priceType?: 'all' | 'free' | 'paid';
  sort?: string;
  page?: number;
  limit?: number;
}) {
  const queryParams = new URLSearchParams();
  queryParams.set('q', params.q);
  if (params.category && params.category !== 'All') {
    queryParams.set('category', params.category.toUpperCase().replace(' ', '_'));
  }
  if (params.priceType && params.priceType !== 'all') {
    queryParams.set('priceType', params.priceType);
  }
  if (params.sort) queryParams.set('sort', params.sort);
  if (params.page) queryParams.set('page', params.page.toString());
  if (params.limit) queryParams.set('limit', params.limit.toString());

  return useFetch<SearchResponse>(
    () => api.get(`/api/v1/search?${queryParams.toString()}`),
    [params.q, params.category, params.priceType, params.sort, params.page]
  );
}

export function useCategories() {
  return useFetch<CategoriesResponse>(
    () => api.get('/api/v1/search/categories'),
    []
  );
}

export function useTrendingSkills(limit: number = 10, period: 'day' | 'week' | 'month' = 'week') {
  return useFetch<TrendingResponse>(
    () => api.get(`/api/v1/search/trending?limit=${limit}&period=${period}`),
    [limit, period]
  );
}

// Reviews hooks
export function useSkillReviews(skillName: string, page: number = 1) {
  return useFetch<ReviewsResponse>(
    () => api.get(`/api/v1/skills/${encodeURIComponent(skillName)}/reviews?page=${page}`),
    [skillName, page]
  );
}

// User/Dashboard hooks
export function useCurrentUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem('sf_user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  return { user, loading };
}

export function useDashboardStats() {
  const token = typeof window !== 'undefined' ? localStorage.getItem('sf_token') : null;
  
  return useFetch<DashboardStats>(
    async () => {
      if (!token) return { error: 'Not authenticated' };
      return api.get('/api/v1/users/me/stats', token);
    },
    [token]
  );
}

export function useUserSkills() {
  const token = typeof window !== 'undefined' ? localStorage.getItem('sf_token') : null;
  
  return useFetch<{ skills: UserSkill[] }>(
    async () => {
      if (!token) return { error: 'Not authenticated' };
      return api.get('/api/v1/users/me/skills', token);
    },
    [token]
  );
}

export function useApiKeys() {
  const token = typeof window !== 'undefined' ? localStorage.getItem('sf_token') : null;
  
  return useFetch<{ apiKeys: ApiKey[] }>(
    async () => {
      if (!token) return { error: 'Not authenticated' };
      return api.get('/api/v1/auth/api-keys', token);
    },
    [token]
  );
}

// Auth functions (not hooks, called directly)
export async function login(email: string, password: string) {
  const result = await api.post<{ user: User; accessToken: string; refreshToken: string }>(
    '/api/v1/auth/login',
    { email, password }
  );
  
  if (result.data) {
    localStorage.setItem('sf_token', result.data.accessToken);
    localStorage.setItem('sf_refresh_token', result.data.refreshToken);
    localStorage.setItem('sf_user', JSON.stringify(result.data.user));
  }
  
  return result;
}

export async function register(data: {
  email: string;
  password: string;
  username: string;
  displayName: string;
}) {
  const result = await api.post<{ user: User; accessToken: string; refreshToken: string }>(
    '/api/v1/auth/register',
    data
  );
  
  if (result.data) {
    localStorage.setItem('sf_token', result.data.accessToken);
    localStorage.setItem('sf_refresh_token', result.data.refreshToken);
    localStorage.setItem('sf_user', JSON.stringify(result.data.user));
  }
  
  return result;
}

export function logout() {
  localStorage.removeItem('sf_token');
  localStorage.removeItem('sf_refresh_token');
  localStorage.removeItem('sf_user');
}

export async function createApiKey(name: string, scopes: string[] = ['read']) {
  const token = localStorage.getItem('sf_token');
  if (!token) return { error: 'Not authenticated' };
  
  return api.post<{ apiKey: ApiKey; secretKey: string }>(
    '/api/v1/auth/api-keys',
    { name, scopes },
    token
  );
}

export async function revokeApiKey(keyId: string) {
  const token = localStorage.getItem('sf_token');
  if (!token) return { error: 'Not authenticated' };
  
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/v1/auth/api-keys/${keyId}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  
  if (!response.ok) {
    return { error: 'Failed to revoke API key' };
  }
  return { data: { success: true } };
}
