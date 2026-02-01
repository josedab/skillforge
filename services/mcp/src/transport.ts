/**
 * MCP Transport Layer
 * Implements HTTP (SSE), WebSocket, and STDIO transports
 */

import { EventEmitter } from 'events';
import WebSocket from 'ws';
import { v4 as uuidv4 } from 'uuid';
import { createChildLogger } from '@skillforge/shared/logger';
import type { JsonRpcRequest, JsonRpcResponse } from './types';

const logger = createChildLogger('mcp-transport');

export interface TransportOptions {
  timeout?: number;
  reconnect?: boolean;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
}

export interface Transport extends EventEmitter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  send(request: JsonRpcRequest): Promise<JsonRpcResponse>;
  isConnected(): boolean;
}

// ============================================================================
// HTTP Transport with Server-Sent Events
// ============================================================================

export class HTTPTransport extends EventEmitter implements Transport {
  private baseUrl: string;
  private options: TransportOptions;
  private connected = false;
  private eventSource?: EventSource;
  private pendingRequests: Map<string | number, {
    resolve: (value: JsonRpcResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }> = new Map();

  constructor(baseUrl: string, options: TransportOptions = {}) {
    super();
    this.baseUrl = baseUrl;
    this.options = {
      timeout: options.timeout || 30000,
      reconnect: options.reconnect ?? true,
      reconnectInterval: options.reconnectInterval || 5000,
      maxReconnectAttempts: options.maxReconnectAttempts || 5,
    };
  }

  async connect(): Promise<void> {
    logger.info({ url: this.baseUrl }, 'Connecting HTTP transport');

    // Establish SSE connection for server-initiated messages
    if (typeof EventSource !== 'undefined') {
      this.eventSource = new EventSource(`${this.baseUrl}/mcp/events`);
      
      this.eventSource.onopen = () => {
        logger.debug('SSE connection established');
      };

      this.eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleServerMessage(data);
        } catch (error) {
          logger.error({ error }, 'Failed to parse SSE message');
        }
      };

      this.eventSource.onerror = () => {
        logger.warn('SSE connection error');
        this.emit('error', new Error('SSE connection error'));
      };
    }

    this.connected = true;
    this.emit('connect');
  }

  async disconnect(): Promise<void> {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = undefined;
    }

    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Transport disconnected'));
      this.pendingRequests.delete(id);
    }

    this.connected = false;
    this.emit('disconnect');
    logger.info('HTTP transport disconnected');
  }

  async send(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    if (!this.connected) {
      throw new Error('Transport not connected');
    }

    const requestId = request.id ?? uuidv4();
    const requestWithId = { ...request, id: requestId };

    return new Promise<JsonRpcResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error(`Request timeout: ${request.method}`));
      }, this.options.timeout!);

      this.pendingRequests.set(requestId, { resolve, reject, timeout });

      this.sendHTTPRequest(requestWithId).catch((error) => {
        clearTimeout(timeout);
        this.pendingRequests.delete(requestId);
        reject(error);
      });
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  private async sendHTTPRequest(request: JsonRpcRequest): Promise<void> {
    const response = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const jsonResponse = await response.json() as JsonRpcResponse;
    this.handleResponse(jsonResponse);
  }

  private handleResponse(response: JsonRpcResponse): void {
    if (response.id === undefined) {
      // This is a notification from server
      this.handleServerMessage(response);
      return;
    }

    const pending = this.pendingRequests.get(response.id);
    if (pending) {
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(response.id);
      pending.resolve(response);
    }
  }

  private handleServerMessage(message: JsonRpcResponse | JsonRpcRequest): void {
    // Handle notifications and server-initiated requests
    if ('method' in message) {
      this.emit('notification', message);
    }
  }
}

// ============================================================================
// WebSocket Transport
// ============================================================================

export class WebSocketTransport extends EventEmitter implements Transport {
  private url: string;
  private options: TransportOptions;
  private ws?: WebSocket;
  private connected = false;
  private reconnectAttempts = 0;
  private pendingRequests: Map<string | number, {
    resolve: (value: JsonRpcResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }> = new Map();

  constructor(url: string, options: TransportOptions = {}) {
    super();
    this.url = url;
    this.options = {
      timeout: options.timeout || 30000,
      reconnect: options.reconnect ?? true,
      reconnectInterval: options.reconnectInterval || 5000,
      maxReconnectAttempts: options.maxReconnectAttempts || 5,
    };
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      logger.info({ url: this.url }, 'Connecting WebSocket transport');

      this.ws = new WebSocket(this.url);

      this.ws.on('open', () => {
        this.connected = true;
        this.reconnectAttempts = 0;
        this.emit('connect');
        resolve();
      });

      this.ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleMessage(message);
        } catch (error) {
          logger.error({ error }, 'Failed to parse WebSocket message');
        }
      });

      this.ws.on('close', () => {
        this.connected = false;
        this.emit('disconnect');
        
        if (this.options.reconnect && this.reconnectAttempts < this.options.maxReconnectAttempts!) {
          this.scheduleReconnect();
        }
      });

      this.ws.on('error', (error) => {
        logger.error({ error }, 'WebSocket error');
        this.emit('error', error);
        if (!this.connected) {
          reject(error);
        }
      });
    });
  }

  async disconnect(): Promise<void> {
    this.options.reconnect = false; // Prevent reconnection

    if (this.ws) {
      this.ws.close();
      this.ws = undefined;
    }

    // Reject all pending requests
    for (const [id, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Transport disconnected'));
      this.pendingRequests.delete(id);
    }

    this.connected = false;
    this.emit('disconnect');
    logger.info('WebSocket transport disconnected');
  }

  async send(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    if (!this.connected || !this.ws) {
      throw new Error('Transport not connected');
    }

    const requestId = request.id ?? uuidv4();
    const requestWithId = { ...request, id: requestId };

    return new Promise<JsonRpcResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error(`Request timeout: ${request.method}`));
      }, this.options.timeout!);

      this.pendingRequests.set(requestId, { resolve, reject, timeout });

      try {
        this.ws!.send(JSON.stringify(requestWithId));
      } catch (error) {
        clearTimeout(timeout);
        this.pendingRequests.delete(requestId);
        reject(error);
      }
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  private handleMessage(message: JsonRpcResponse | JsonRpcRequest): void {
    if ('method' in message) {
      // This is a notification or request from server
      this.emit('notification', message);
      return;
    }

    if (message.id === undefined) {
      return;
    }

    const pending = this.pendingRequests.get(message.id);
    if (pending) {
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(message.id);
      pending.resolve(message);
    }
  }

  private scheduleReconnect(): void {
    this.reconnectAttempts++;
    logger.info(
      { attempt: this.reconnectAttempts, max: this.options.maxReconnectAttempts },
      'Scheduling WebSocket reconnect'
    );

    setTimeout(async () => {
      try {
        await this.connect();
      } catch (error) {
        logger.error({ error }, 'Reconnection failed');
      }
    }, this.options.reconnectInterval);
  }
}

// ============================================================================
// Transport Factory
// ============================================================================

export type TransportType = 'http' | 'websocket' | 'stdio';

export function createTransport(
  type: TransportType,
  endpoint: string,
  options?: TransportOptions
): Transport {
  switch (type) {
    case 'http':
      return new HTTPTransport(endpoint, options);
    case 'websocket':
      return new WebSocketTransport(endpoint, options);
    case 'stdio':
      throw new Error('STDIO transport requires process handle - use createSTDIOTransport');
    default:
      throw new Error(`Unknown transport type: ${type}`);
  }
}
