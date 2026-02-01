import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CircuitBreaker,
  CircuitBreakerOpenError,
  circuitBreakers,
} from '../circuit-breaker';

describe('CircuitBreaker', () => {
  let breaker: CircuitBreaker;

  beforeEach(() => {
    breaker = new CircuitBreaker({
      name: 'test',
      failureThreshold: 3,
      resetTimeout: 1000,
      successThreshold: 2,
    });
  });

  describe('initial state', () => {
    it('starts in CLOSED state', () => {
      expect(breaker.getState()).toBe('CLOSED');
    });

    it('allows requests in CLOSED state', () => {
      expect(breaker.isAllowed()).toBe(true);
    });

    it('has zero stats initially', () => {
      const stats = breaker.getStats();
      expect(stats.failures).toBe(0);
      expect(stats.successes).toBe(0);
      expect(stats.totalRequests).toBe(0);
    });
  });

  describe('execute', () => {
    it('returns function result on success', async () => {
      const result = await breaker.execute(async () => 'success');
      expect(result).toBe('success');
    });

    it('increments success counters', async () => {
      await breaker.execute(async () => 'ok');
      
      const stats = breaker.getStats();
      expect(stats.totalRequests).toBe(1);
      expect(stats.totalSuccesses).toBe(1);
      expect(stats.lastSuccess).toBeInstanceOf(Date);
    });

    it('propagates errors and increments failure counters', async () => {
      const error = new Error('test error');
      
      await expect(breaker.execute(async () => { throw error; }))
        .rejects.toThrow('test error');
      
      const stats = breaker.getStats();
      expect(stats.failures).toBe(1);
      expect(stats.totalFailures).toBe(1);
    });
  });

  describe('state transitions', () => {
    it('opens after reaching failure threshold', async () => {
      // Cause 3 failures
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error('fail'); }))
          .rejects.toThrow();
      }

      expect(breaker.getState()).toBe('OPEN');
      expect(breaker.isAllowed()).toBe(false);
    });

    it('throws CircuitBreakerOpenError when open', async () => {
      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }

      await expect(breaker.execute(async () => 'should not run'))
        .rejects.toBeInstanceOf(CircuitBreakerOpenError);
    });

    it('transitions to HALF_OPEN after timeout', async () => {
      vi.useFakeTimers();

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }
      expect(breaker.getState()).toBe('OPEN');

      // Fast forward past reset timeout
      vi.advanceTimersByTime(1100);

      // isAllowed() triggers the transition
      expect(breaker.isAllowed()).toBe(true);
      expect(breaker.getState()).toBe('HALF_OPEN');

      vi.useRealTimers();
    });

    it('closes after success threshold in HALF_OPEN', async () => {
      vi.useFakeTimers();

      // Open circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }

      // Wait for HALF_OPEN (call isAllowed to trigger transition)
      vi.advanceTimersByTime(1100);
      breaker.isAllowed(); // Trigger state transition
      expect(breaker.getState()).toBe('HALF_OPEN');

      // Two successes close the circuit
      await breaker.execute(async () => 'ok');
      expect(breaker.getState()).toBe('HALF_OPEN');
      
      await breaker.execute(async () => 'ok');
      expect(breaker.getState()).toBe('CLOSED');

      vi.useRealTimers();
    });

    it('reopens on failure in HALF_OPEN', async () => {
      vi.useFakeTimers();

      // Open circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }

      // Wait for HALF_OPEN (call isAllowed to trigger transition)
      vi.advanceTimersByTime(1100);
      breaker.isAllowed(); // Trigger state transition
      expect(breaker.getState()).toBe('HALF_OPEN');

      // Single failure reopens
      await expect(breaker.execute(async () => { throw new Error(); }))
        .rejects.toThrow();
      
      expect(breaker.getState()).toBe('OPEN');

      vi.useRealTimers();
    });
  });

  describe('executeWithFallback', () => {
    it('returns result on success', async () => {
      const result = await breaker.executeWithFallback(
        async () => 'success',
        'fallback'
      );
      expect(result).toBe('success');
    });

    it('returns fallback value when circuit is open', async () => {
      // Open circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }

      const result = await breaker.executeWithFallback(
        async () => 'should not run',
        'fallback'
      );
      expect(result).toBe('fallback');
    });

    it('returns fallback value on failure', async () => {
      const result = await breaker.executeWithFallback(
        async () => { throw new Error('fail'); },
        'fallback'
      );
      expect(result).toBe('fallback');
    });

    it('calls fallback function when provided', async () => {
      // Open circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }

      const fallbackFn = vi.fn().mockReturnValue('computed fallback');
      const result = await breaker.executeWithFallback(
        async () => 'should not run',
        fallbackFn
      );

      expect(result).toBe('computed fallback');
      expect(fallbackFn).toHaveBeenCalled();
    });
  });

  describe('manual controls', () => {
    it('reset closes the circuit', async () => {
      // Open circuit
      for (let i = 0; i < 3; i++) {
        await expect(breaker.execute(async () => { throw new Error(); }))
          .rejects.toThrow();
      }
      expect(breaker.getState()).toBe('OPEN');

      breaker.reset();

      expect(breaker.getState()).toBe('CLOSED');
      expect(breaker.getStats().failures).toBe(0);
    });

    it('trip opens the circuit', () => {
      breaker.trip();
      expect(breaker.getState()).toBe('OPEN');
      expect(breaker.isAllowed()).toBe(false);
    });
  });

  describe('state change callback', () => {
    it('calls onStateChange when state changes', async () => {
      const onStateChange = vi.fn();
      const breaker = new CircuitBreaker({
        failureThreshold: 2,
        onStateChange,
      });

      await expect(breaker.execute(async () => { throw new Error(); })).rejects.toThrow();
      await expect(breaker.execute(async () => { throw new Error(); })).rejects.toThrow();

      expect(onStateChange).toHaveBeenCalledWith('CLOSED', 'OPEN');
    });
  });
});

describe('CircuitBreakerOpenError', () => {
  it('has correct name and message', () => {
    const error = new CircuitBreakerOpenError('stripe', new Date());
    
    expect(error.name).toBe('CircuitBreakerOpenError');
    expect(error.message).toBe('Circuit breaker "stripe" is open');
    expect(error.circuitName).toBe('stripe');
  });
});

describe('circuitBreakers registry', () => {
  it('returns same breaker for same name', () => {
    const breaker1 = circuitBreakers.getBreaker('test-service');
    const breaker2 = circuitBreakers.getBreaker('test-service');
    
    expect(breaker1).toBe(breaker2);
  });

  it('creates different breakers for different names', () => {
    const breaker1 = circuitBreakers.getBreaker('service-a');
    const breaker2 = circuitBreakers.getBreaker('service-b');
    
    expect(breaker1).not.toBe(breaker2);
  });

  it('getAllStats returns stats for all breakers', () => {
    circuitBreakers.getBreaker('stats-test-1');
    circuitBreakers.getBreaker('stats-test-2');
    
    const allStats = circuitBreakers.getAllStats();
    
    expect(allStats['stats-test-1']).toBeDefined();
    expect(allStats['stats-test-2']).toBeDefined();
  });
});
