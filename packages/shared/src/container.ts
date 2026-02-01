/**
 * Lightweight Dependency Injection Container
 * Provides service registration, resolution, and lifecycle management.
 */

type Factory<T> = (container: Container) => T;

interface ServiceDescriptor<T> {
  factory: Factory<T>;
  singleton: boolean;
  instance?: T;
}

/**
 * Simple DI container supporting both singleton and transient lifetimes.
 * 
 * @example
 * ```typescript
 * const container = new Container();
 * 
 * // Register singleton
 * container.registerSingleton('prisma', () => new PrismaClient());
 * 
 * // Register factory (creates new instance each time)
 * container.registerFactory('logger', () => createLogger());
 * 
 * // Register with dependencies
 * container.registerSingleton('userRepo', (c) => 
 *   new UserRepository(c.resolve('prisma'))
 * );
 * 
 * // Resolve
 * const userRepo = container.resolve<IUserRepository>('userRepo');
 * ```
 */
export class Container {
  private services = new Map<string | symbol, ServiceDescriptor<unknown>>();

  /**
   * Register a singleton service (one instance shared across all resolves).
   */
  registerSingleton<T>(key: string | symbol, factory: Factory<T>): this {
    this.services.set(key, { factory, singleton: true });
    return this;
  }

  /**
   * Register a factory service (new instance created on each resolve).
   */
  registerFactory<T>(key: string | symbol, factory: Factory<T>): this {
    this.services.set(key, { factory, singleton: false });
    return this;
  }

  /**
   * Register an already-created instance as a singleton.
   */
  registerInstance<T>(key: string | symbol, instance: T): this {
    this.services.set(key, {
      factory: () => instance,
      singleton: true,
      instance,
    });
    return this;
  }

  /**
   * Resolve a registered service by key.
   * @throws Error if service is not registered
   */
  resolve<T>(key: string | symbol): T {
    const descriptor = this.services.get(key);
    if (!descriptor) {
      throw new Error(`Service not registered: ${String(key)}`);
    }

    if (descriptor.singleton) {
      if (!descriptor.instance) {
        descriptor.instance = descriptor.factory(this);
      }
      return descriptor.instance as T;
    }

    return descriptor.factory(this) as T;
  }

  /**
   * Check if a service is registered.
   */
  has(key: string | symbol): boolean {
    return this.services.has(key);
  }

  /**
   * Clear all singleton instances (useful for testing).
   */
  clearInstances(): void {
    for (const descriptor of this.services.values()) {
      descriptor.instance = undefined;
    }
  }

  /**
   * Remove a specific registration.
   */
  unregister(key: string | symbol): boolean {
    return this.services.delete(key);
  }

  /**
   * Create a child container that inherits registrations but can override them.
   */
  createChild(): Container {
    const child = new Container();
    for (const [key, descriptor] of this.services) {
      child.services.set(key, { ...descriptor, instance: undefined });
    }
    return child;
  }
}

/**
 * Service registration keys (use symbols for type safety).
 */
export const ServiceKeys = {
  // Infrastructure
  Prisma: Symbol('Prisma'),
  Logger: Symbol('Logger'),
  
  // Repositories
  SkillRepository: Symbol('SkillRepository'),
  UserRepository: Symbol('UserRepository'),
  
  // Services
  AuthService: Symbol('AuthService'),
  RegistryService: Symbol('RegistryService'),
  SearchService: Symbol('SearchService'),
  PaymentsService: Symbol('PaymentsService'),
  AnalyticsService: Symbol('AnalyticsService'),
  AIGenerationService: Symbol('AIGenerationService'),
  SecurityScanner: Symbol('SecurityScanner'),
  TrustScoreService: Symbol('TrustScoreService'),
  CollaborationService: Symbol('CollaborationService'),
} as const;

/**
 * Global application container.
 * Initialize once at application startup.
 */
let globalContainer: Container | null = null;

export function getContainer(): Container {
  if (!globalContainer) {
    throw new Error('Container not initialized. Call initializeContainer() first.');
  }
  return globalContainer;
}

export function initializeContainer(container: Container): void {
  globalContainer = container;
}

export function resetContainer(): void {
  globalContainer = null;
}

/**
 * Helper to create typed service accessor.
 */
export function createServiceAccessor<T>(key: symbol): () => T {
  return () => getContainer().resolve<T>(key);
}
