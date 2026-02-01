import { describe, it, expect, beforeEach } from 'vitest';
import {
  Container,
  ServiceKeys,
  initializeContainer,
  getContainer,
  resetContainer,
} from '../container';

describe('Container', () => {
  let container: Container;

  beforeEach(() => {
    container = new Container();
  });

  describe('registerSingleton', () => {
    it('creates only one instance', () => {
      let callCount = 0;
      container.registerSingleton('test', () => {
        callCount++;
        return { id: callCount };
      });

      const first = container.resolve('test');
      const second = container.resolve('test');

      expect(first).toBe(second);
      expect(callCount).toBe(1);
    });

    it('supports chaining', () => {
      const result = container
        .registerSingleton('a', () => 1)
        .registerSingleton('b', () => 2);

      expect(result).toBe(container);
    });
  });

  describe('registerFactory', () => {
    it('creates new instance each time', () => {
      let callCount = 0;
      container.registerFactory('test', () => {
        callCount++;
        return { id: callCount };
      });

      const first = container.resolve<{ id: number }>('test');
      const second = container.resolve<{ id: number }>('test');

      expect(first.id).toBe(1);
      expect(second.id).toBe(2);
      expect(callCount).toBe(2);
    });
  });

  describe('registerInstance', () => {
    it('stores the instance directly', () => {
      const instance = { existing: true };
      container.registerInstance('test', instance);

      const resolved = container.resolve('test');
      expect(resolved).toBe(instance);
    });
  });

  describe('resolve', () => {
    it('throws for unregistered service', () => {
      expect(() => container.resolve('unknown')).toThrow('Service not registered: unknown');
    });

    it('passes container to factory', () => {
      container.registerSingleton('dep', () => 'dependency');
      container.registerSingleton('service', (c) => ({
        dep: c.resolve('dep'),
      }));

      const service = container.resolve<{ dep: string }>('service');
      expect(service.dep).toBe('dependency');
    });

    it('supports symbols as keys', () => {
      const key = Symbol('test');
      container.registerSingleton(key, () => 'value');

      expect(container.resolve(key)).toBe('value');
    });
  });

  describe('has', () => {
    it('returns true for registered service', () => {
      container.registerSingleton('test', () => 'value');
      expect(container.has('test')).toBe(true);
    });

    it('returns false for unregistered service', () => {
      expect(container.has('unknown')).toBe(false);
    });
  });

  describe('clearInstances', () => {
    it('clears singleton instances but keeps registrations', () => {
      let callCount = 0;
      container.registerSingleton('test', () => ++callCount);

      container.resolve('test'); // First call: callCount = 1
      container.clearInstances();
      const result = container.resolve('test'); // Second call: callCount = 2

      expect(result).toBe(2);
    });
  });

  describe('unregister', () => {
    it('removes the registration', () => {
      container.registerSingleton('test', () => 'value');
      container.unregister('test');

      expect(container.has('test')).toBe(false);
    });
  });

  describe('createChild', () => {
    it('inherits parent registrations', () => {
      container.registerSingleton('parent', () => 'parent-value');
      const child = container.createChild();

      expect(child.resolve('parent')).toBe('parent-value');
    });

    it('can override parent registrations', () => {
      container.registerSingleton('test', () => 'parent');
      const child = container.createChild();
      child.registerSingleton('test', () => 'child');

      expect(container.resolve('test')).toBe('parent');
      expect(child.resolve('test')).toBe('child');
    });

    it('does not share singleton instances with parent', () => {
      let callCount = 0;
      container.registerSingleton('test', () => ++callCount);
      
      const parentInstance = container.resolve('test');
      const child = container.createChild();
      const childInstance = child.resolve('test');

      expect(parentInstance).not.toBe(childInstance);
    });
  });
});

describe('Global container', () => {
  beforeEach(() => {
    resetContainer();
  });

  it('throws when not initialized', () => {
    expect(() => getContainer()).toThrow('Container not initialized');
  });

  it('returns container after initialization', () => {
    const container = new Container();
    initializeContainer(container);

    expect(getContainer()).toBe(container);
  });
});

describe('ServiceKeys', () => {
  it('provides unique symbols for services', () => {
    expect(ServiceKeys.Prisma).not.toBe(ServiceKeys.Logger);
    expect(typeof ServiceKeys.Prisma).toBe('symbol');
  });
});
