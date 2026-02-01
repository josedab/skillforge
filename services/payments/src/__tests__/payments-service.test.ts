import { describe, it, expect, vi, beforeEach } from 'vitest';
import Stripe from 'stripe';

// Mock Stripe
vi.mock('stripe', () => {
  const mockStripe = {
    customers: {
      list: vi.fn(),
      create: vi.fn(),
    },
    checkout: {
      sessions: {
        create: vi.fn(),
      },
    },
    billingPortal: {
      sessions: {
        create: vi.fn(),
      },
    },
    subscriptions: {
      cancel: vi.fn(),
      retrieve: vi.fn(),
    },
    webhooks: {
      constructEvent: vi.fn(),
    },
    products: {
      create: vi.fn(),
    },
    prices: {
      create: vi.fn(),
    },
  };

  return {
    default: vi.fn(() => mockStripe),
  };
});

// Import after mocking
import { PaymentsService } from '../payments-service';

describe('PaymentsService', () => {
  let service: PaymentsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PaymentsService();
  });

  describe('calculateCreatorPayout', () => {
    it('should calculate 70/30 split correctly', () => {
      const result = service.calculateCreatorPayout(10000); // $100.00
      
      expect(result.platformFee).toBe(3000); // $30.00
      expect(result.creatorEarnings).toBe(7000); // $70.00
    });

    it('should handle small amounts', () => {
      const result = service.calculateCreatorPayout(100); // $1.00
      
      expect(result.platformFee).toBe(30); // $0.30
      expect(result.creatorEarnings).toBe(70); // $0.70
    });

    it('should round platform fee correctly', () => {
      const result = service.calculateCreatorPayout(999); // $9.99
      
      // 30% of 999 = 299.7, rounded to 300
      expect(result.platformFee).toBe(300);
      expect(result.creatorEarnings).toBe(699);
    });

    it('should handle zero amount', () => {
      const result = service.calculateCreatorPayout(0);
      
      expect(result.platformFee).toBe(0);
      expect(result.creatorEarnings).toBe(0);
    });

    it('should maintain fee + earnings equals original amount', () => {
      const amounts = [100, 999, 1000, 2999, 5000, 10000, 99999];
      
      for (const amount of amounts) {
        const result = service.calculateCreatorPayout(amount);
        expect(result.platformFee + result.creatorEarnings).toBe(amount);
      }
    });
  });

  describe('handleWebhookEvent', () => {
    it('should handle checkout.session.completed event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_123',
            metadata: {
              skillId: 'skill_123',
              userId: 'user_123',
            },
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('purchase_completed:skill_123:user_123');
    });

    it('should handle customer.subscription.created event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'customer.subscription.created',
        data: {
          object: {
            id: 'sub_123',
            status: 'active',
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('subscription_updated:sub_123:active');
    });

    it('should handle customer.subscription.updated event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_456',
            status: 'past_due',
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('subscription_updated:sub_456:past_due');
    });

    it('should handle customer.subscription.deleted event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'customer.subscription.deleted',
        data: {
          object: {
            id: 'sub_789',
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('subscription_cancelled:sub_789');
    });

    it('should handle invoice.payment_succeeded event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            id: 'in_123',
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('payment_succeeded:in_123');
    });

    it('should handle invoice.payment_failed event', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: 'in_456',
          },
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(true);
      expect(result.action).toBe('payment_failed:in_456');
    });

    it('should return handled: false for unknown events', async () => {
      const mockEvent = {
        id: 'evt_123',
        type: 'unknown.event',
        data: {
          object: {},
        },
        object: 'event',
        api_version: '2023-10-16',
        created: Date.now(),
        livemode: false,
        pending_webhooks: 0,
        request: null,
      } as unknown as Stripe.Event;

      const result = await service.handleWebhookEvent(mockEvent);

      expect(result.handled).toBe(false);
      expect(result.action).toBeUndefined();
    });
  });
});
