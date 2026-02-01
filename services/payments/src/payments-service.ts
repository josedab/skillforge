import Stripe from 'stripe';
import { getStripeConfig, isProduction } from '@skillforge/shared/config';

const config = getStripeConfig();

// Validate Stripe configuration in production
if (isProduction() && !config.STRIPE_SECRET_KEY) {
  throw new Error('STRIPE_SECRET_KEY is required in production');
}

const stripeClient = config.STRIPE_SECRET_KEY
  ? new Stripe(config.STRIPE_SECRET_KEY, { apiVersion: '2023-10-16' })
  : null;

export interface CreateCheckoutSessionParams {
  userId: string;
  userEmail: string;
  skillId: string;
  skillName: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CreateSubscriptionParams {
  customerId: string;
  priceId: string;
  skillId: string;
}

export interface WebhookEvent {
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

import { Errors } from '@skillforge/shared/errors';

export class PaymentsService {
  private getStripe(): Stripe {
    if (!stripeClient) {
      throw Errors.serviceUnavailable('Stripe payments not configured');
    }
    return stripeClient;
  }

  /**
   * Create or retrieve a Stripe customer for a user
   */
  async getOrCreateCustomer(userId: string, email: string): Promise<Stripe.Customer> {
    const stripe = this.getStripe();
    
    // Search for existing customer
    const existingCustomers = await stripe.customers.list({
      email,
      limit: 1,
    });

    if (existingCustomers.data.length > 0) {
      return existingCustomers.data[0];
    }

    // Create new customer
    return stripe.customers.create({
      email,
      metadata: {
        userId,
      },
    });
  }

  /**
   * Create a checkout session for purchasing a skill
   */
  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<Stripe.Checkout.Session> {
    const stripe = this.getStripe();
    const customer = await this.getOrCreateCustomer(params.userId, params.userEmail);

    return stripe.checkout.sessions.create({
      customer: customer.id,
      payment_method_types: ['card'],
      line_items: [
        {
          price: params.priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: {
        userId: params.userId,
        skillId: params.skillId,
        skillName: params.skillName,
      },
      subscription_data: {
        metadata: {
          userId: params.userId,
          skillId: params.skillId,
        },
      },
    });
  }

  /**
   * Create a one-time payment checkout session
   */
  async createOneTimeCheckout(params: CreateCheckoutSessionParams): Promise<Stripe.Checkout.Session> {
    const stripe = this.getStripe();
    const customer = await this.getOrCreateCustomer(params.userId, params.userEmail);

    return stripe.checkout.sessions.create({
      customer: customer.id,
      payment_method_types: ['card'],
      line_items: [
        {
          price: params.priceId,
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: {
        userId: params.userId,
        skillId: params.skillId,
        skillName: params.skillName,
      },
    });
  }

  /**
   * Create a billing portal session for subscription management
   */
  async createBillingPortalSession(customerId: string, returnUrl: string): Promise<Stripe.BillingPortal.Session> {
    const stripe = this.getStripe();
    return stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
  }

  /**
   * Cancel a subscription
   */
  async cancelSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    const stripe = this.getStripe();
    return stripe.subscriptions.cancel(subscriptionId);
  }

  /**
   * Get subscription details
   */
  async getSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    const stripe = this.getStripe();
    return stripe.subscriptions.retrieve(subscriptionId);
  }

  /**
   * Verify and construct webhook event
   */
  constructWebhookEvent(payload: string | Buffer, signature: string): Stripe.Event {
    const stripe = this.getStripe();
    if (!config.STRIPE_WEBHOOK_SECRET) {
      throw Errors.serviceUnavailable('Stripe webhook secret not configured');
    }
    return stripe.webhooks.constructEvent(payload, signature, config.STRIPE_WEBHOOK_SECRET);
  }

  /**
   * Handle webhook events
   */
  async handleWebhookEvent(event: Stripe.Event): Promise<{ handled: boolean; action?: string }> {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        // Grant access to the skill
        return { 
          handled: true, 
          action: `purchase_completed:${session.metadata?.skillId}:${session.metadata?.userId}` 
        };
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        // Update subscription status in database
        return { 
          handled: true, 
          action: `subscription_updated:${subscription.id}:${subscription.status}` 
        };
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        // Revoke access to the skill
        return { 
          handled: true, 
          action: `subscription_cancelled:${subscription.id}` 
        };
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        // Record successful payment
        return { 
          handled: true, 
          action: `payment_succeeded:${invoice.id}` 
        };
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        // Handle failed payment (notify user, etc.)
        return { 
          handled: true, 
          action: `payment_failed:${invoice.id}` 
        };
      }

      default:
        return { handled: false };
    }
  }

  /**
   * Create a product and price for a skill
   */
  async createSkillProduct(
    skillId: string,
    skillName: string,
    description: string,
    priceInCents: number,
    recurring: boolean = true
  ): Promise<{ product: Stripe.Product; price: Stripe.Price }> {
    const stripe = this.getStripe();
    
    const product = await stripe.products.create({
      name: skillName,
      description,
      metadata: {
        skillId,
      },
    });

    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: priceInCents,
      currency: 'usd',
      ...(recurring
        ? {
            recurring: {
              interval: 'month',
            },
          }
        : {}),
      metadata: {
        skillId,
      },
    });

    return { product, price };
  }

  /**
   * Calculate creator payout (70% of revenue)
   */
  calculateCreatorPayout(amountInCents: number): { platformFee: number; creatorEarnings: number } {
    const platformFeePercent = 0.30; // 30% platform fee
    const platformFee = Math.round(amountInCents * platformFeePercent);
    const creatorEarnings = amountInCents - platformFee;
    
    return { platformFee, creatorEarnings };
  }

  /**
   * Check if payment service is available
   */
  isAvailable(): boolean {
    return stripeClient !== null;
  }
}

export const paymentsService = new PaymentsService();
