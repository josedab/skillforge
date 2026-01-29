import { getConfig } from './config';

export class ApiClient {
  private baseUrl: string;
  private authToken?: string;
  private apiKey?: string;

  constructor() {
    const config = getConfig();
    this.baseUrl = config.apiUrl;
    this.authToken = config.authToken;
    this.apiKey = config.apiKey;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.authToken) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    } else if (this.apiKey) {
      headers['X-API-Key'] = this.apiKey;
    }

    return headers;
  }

  async get<T>(path: string): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' })) as { error?: { message?: string }; message?: string };
      throw new Error(error.error?.message || error.message || 'Request failed');
    }

    return response.json() as Promise<T>;
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' })) as { error?: { message?: string }; message?: string };
      throw new Error(error.error?.message || error.message || 'Request failed');
    }

    return response.json() as Promise<T>;
  }

  async download(url: string): Promise<Buffer> {
    const response = await fetch(url, {
      headers: this.getHeaders(),
    });

    if (!response.ok) {
      throw new Error('Download failed');
    }

    return Buffer.from(await response.arrayBuffer());
  }
}

export const api = new ApiClient();
