// Type declarations for ws module
// These are optional - the full types come from @types/ws when installed

declare module 'ws' {
  import { EventEmitter } from 'events';
  import { IncomingMessage, Server as HttpServer } from 'http';
  import { Server as HttpsServer } from 'https';
  import { Duplex } from 'stream';

  export const OPEN: number;
  export const CLOSED: number;
  export const CONNECTING: number;
  export const CLOSING: number;

  export interface WebSocketServerOptions {
    host?: string;
    port?: number;
    server?: HttpServer | HttpsServer;
    path?: string;
    verifyClient?: (info: { origin: string; req: IncomingMessage; secure: boolean }) => boolean;
    handleProtocols?: (protocols: Set<string>, req: IncomingMessage) => string | false;
    perMessageDeflate?: boolean | object;
    maxPayload?: number;
    skipUTF8Validation?: boolean;
  }

  export class WebSocketServer extends EventEmitter {
    constructor(options?: WebSocketServerOptions);
    close(callback?: () => void): void;
    on(event: 'connection', callback: (ws: WebSocket, req: IncomingMessage) => void): this;
    on(event: 'error', callback: (error: Error) => void): this;
    on(event: 'close' | 'listening', callback: () => void): this;
    clients: Set<WebSocket>;
  }

  export class WebSocket extends EventEmitter {
    static readonly OPEN: number;
    static readonly CLOSED: number;
    static readonly CONNECTING: number;
    static readonly CLOSING: number;

    readyState: number;
    protocol: string;
    url: string;

    constructor(address: string, protocols?: string | string[], options?: object);

    close(code?: number, data?: string | Buffer): void;
    ping(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
    pong(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
    send(data: unknown, cb?: (err?: Error) => void): void;
    send(data: unknown, options: object, cb?: (err?: Error) => void): void;
    terminate(): void;

    on(event: 'open', callback: () => void): this;
    on(event: 'close', callback: (code: number, reason: Buffer) => void): this;
    on(event: 'error', callback: (err: Error) => void): this;
    on(event: 'message', callback: (data: Buffer) => void): this;
    on(event: 'ping' | 'pong', callback: (data: Buffer) => void): this;
    on(event: 'unexpected-response', callback: (req: unknown, res: IncomingMessage) => void): this;
  }

  export { WebSocket as default };
}
