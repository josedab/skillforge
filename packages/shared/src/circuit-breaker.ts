import { createChildLogger } from './logger';

const logger = createChildLogger('circuit-breaker');

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  /** Number of failures before opening circuit (default: 5) */
  failureThreshold?: number;
  /** Time in ms to wait before trying again (default: 30000) */
  resetTimeout?: number;
  /** Number of successful calls in half-open state to close circuit (default: 2) */
  successThreshold?: number;
  /** Optional name for logging purposes */
  name?: string;
  /** Called when circuit state changes */
  onStateChange?: (from: CircuitBreakerState, to: CircuitBreakerState) => void;
}

export interface CircuitBreakerStats {
  state: CircuitBreakerState;
  failures: number;
  successes: number;
  lastFailure: Date | null;
  lastSuccess: Date | null;
  totalRequests: number;
  totalFailures: number;
  totalSuccesses: number;
}

/**
 * Circuit Breaker pattern implementation for external service calls.
 * Prevents cascade failures by failing fast when a service is unavailable.
 * 
 * @example
 * ```typescript
 * const stripeBreaker = new CircuitBreaker({ name: 'stripe' });
 * 
 * // Wrap API calls
 * const result = await stripeBreaker.execute(() => stripe.customers.create(data));
 * 
 * // Check if circuit allows requests
 * if (!stripeBreaker.isAllowed()) {
 *   return fallbackResponse();
 * }
 * ```
 */
export class CircuitBreaker {
  private state: CircuitBreakerState = 'CLOSED';
  private failures = 0;
  private successes = 0;
  private lastFailure: Date | null = null;
  private lastSuccess: Date | null = null;
  private nextAttempt: Date | null = null;
  
  // Lifetime stats
  private totalRequests = 0;
  private totalFailures = 0;
  private totalSuccesses = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeout: number;
  private readonly successThreshold: number;
  private readonly name: string;
  private readonly onStateChange?: (from: CircuitBreakerState, to: CircuitBreakerState) => void;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeout = options.resetTimeout ?? 30000;
    this.successThreshold = options.successThreshold ?? 2;
    this.name = options.name ?? 'circuit-breaker';
    this.onStateChange = options.onStateChange;
  }

  /**
   * Execute a function with circuit breaker protection.
   * @throws Error if circuit is open or if the function throws
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.totalRequests++;

    if (!this.isAllowed()) {
      throw new CircuitBreakerOpenError(this.name, this.nextAttempt);
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  /**
   * Execute a function with fallback if circuit is open.
   * @returns Result of fn, or fallback if circuit is open
   */
  async executeWithFallback<T>(fn: () => Promise<T>, fallback: T | (() => T | Promise<T>)): Promise<T> {
    this.totalRequests++;

    if (!this.isAllowed()) {
      logger.warn({ circuitBreaker: this.name }, 'Circuit open, using fallback');
      return typeof fallback === 'function' ? (fallback as () => T | Promise<T>)() : fallback;
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      logger.warn({ circuitBreaker: this.name, error }, 'Call failed, using fallback');
      return typeof fallback === 'function' ? (fallback as () => T | Promise<T>)() : fallback;
    }
  }

  /**
   * Check if the circuit allows requests.
   */
  isAllowed(): boolean {
    if (this.state === 'CLOSED') {
      return true;
    }

    if (this.state === 'OPEN') {
      // Check if reset timeout has elapsed
      if (this.nextAttempt && new Date() >= this.nextAttempt) {
        this.transitionTo('HALF_OPEN');
        return true;
      }
      return false;
    }

    // HALF_OPEN: allow limited requests to test if service recovered
    return true;
  }

  /**
   * Get current circuit breaker statistics.
   */
  getStats(): CircuitBreakerStats {
    return {
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      lastFailure: this.lastFailure,
      lastSuccess: this.lastSuccess,
      totalRequests: this.totalRequests,
      totalFailures: this.totalFailures,
      totalSuccesses: this.totalSuccesses,
    };
  }

  /**
   * Get current state.
   */
  getState(): CircuitBreakerState {
    return this.state;
  }

  /**
   * Force circuit to close (for recovery/testing).
   */
  reset(): void {
    this.transitionTo('CLOSED');
    this.failures = 0;
    this.successes = 0;
    this.nextAttempt = null;
  }

  /**
   * Force circuit to open (for maintenance/testing).
   */
  trip(): void {
    this.transitionTo('OPEN');
    this.nextAttempt = new Date(Date.now() + this.resetTimeout);
  }

  private onSuccess(): void {
    this.lastSuccess = new Date();
    this.totalSuccesses++;

    if (this.state === 'HALF_OPEN') {
      this.successes++;
      if (this.successes >= this.successThreshold) {
        this.transitionTo('CLOSED');
        this.failures = 0;
        this.successes = 0;
      }
    } else if (this.state === 'CLOSED') {
      // Reset failures on success in closed state
      this.failures = 0;
    }
  }

  private onFailure(): void {
    this.lastFailure = new Date();
    this.totalFailures++;
    this.failures++;

    if (this.state === 'HALF_OPEN') {
      // Any failure in half-open state reopens circuit
      this.transitionTo('OPEN');
      this.nextAttempt = new Date(Date.now() + this.resetTimeout);
      this.successes = 0;
    } else if (this.state === 'CLOSED' && this.failures >= this.failureThreshold) {
      this.transitionTo('OPEN');
      this.nextAttempt = new Date(Date.now() + this.resetTimeout);
    }
  }

  private transitionTo(newState: CircuitBreakerState): void {
    if (this.state !== newState) {
      const oldState = this.state;
      this.state = newState;
      
      logger.info(
        { circuitBreaker: this.name, from: oldState, to: newState },
        'Circuit breaker state changed'
      );
      
      this.onStateChange?.(oldState, newState);
    }
  }
}

/**
 * Error thrown when circuit breaker is open.
 */
export class CircuitBreakerOpenError extends Error {
  constructor(
    public readonly circuitName: string,
    public readonly retryAfter: Date | null
  ) {
    super(`Circuit breaker "${circuitName}" is open`);
    this.name = 'CircuitBreakerOpenError';
  }
}

/**
 * Registry of named circuit breakers for external services.
 */
class CircuitBreakerRegistry {
  private breakers = new Map<string, CircuitBreaker>();

  /**
   * Get or create a circuit breaker for a service.
   */
  getBreaker(name: string, options?: Omit<CircuitBreakerOptions, 'name'>): CircuitBreaker {
    let breaker = this.breakers.get(name);
    if (!breaker) {
      breaker = new CircuitBreaker({ ...options, name });
      this.breakers.set(name, breaker);
    }
    return breaker;
  }

  /**
   * Get all circuit breakers and their stats.
   */
  getAllStats(): Record<string, CircuitBreakerStats> {
    const stats: Record<string, CircuitBreakerStats> = {};
    for (const [name, breaker] of this.breakers) {
      stats[name] = breaker.getStats();
    }
    return stats;
  }

  /**
   * Reset all circuit breakers.
   */
  resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
  }
}

/**
 * Global circuit breaker registry.
 */
export const circuitBreakers = new CircuitBreakerRegistry();

/**
 * Pre-configured circuit breakers for common external services.
 */
export const externalServices = {
  stripe: circuitBreakers.getBreaker('stripe', { failureThreshold: 3, resetTimeout: 60000 }),
  meilisearch: circuitBreakers.getBreaker('meilisearch', { failureThreshold: 5, resetTimeout: 30000 }),
  openai: circuitBreakers.getBreaker('openai', { failureThreshold: 3, resetTimeout: 45000 }),
  anthropic: circuitBreakers.getBreaker('anthropic', { failureThreshold: 3, resetTimeout: 45000 }),
  github: circuitBreakers.getBreaker('github', { failureThreshold: 5, resetTimeout: 30000 }),
};
