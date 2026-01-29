import pino, { Logger as PinoLogger } from 'pino';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface LoggerOptions {
  name?: string;
  level?: LogLevel;
  prettyPrint?: boolean;
}

const isDevelopment = process.env.NODE_ENV === 'development';

export function createLogger(options: LoggerOptions = {}): PinoLogger {
  const { name = 'skillforge', level = 'info', prettyPrint = isDevelopment } = options;

  const transport = prettyPrint
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined;

  return pino({
    name,
    level: process.env.LOG_LEVEL || level,
    transport,
    base: {
      env: process.env.NODE_ENV,
    },
    formatters: {
      level: (label) => ({ level: label }),
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

// Default logger instance
export const logger = createLogger();

// Child logger for specific contexts
export function createChildLogger(context: string, meta?: Record<string, unknown>): PinoLogger {
  return logger.child({ context, ...meta });
}

export type Logger = PinoLogger;
