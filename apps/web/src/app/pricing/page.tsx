import Link from 'next/link';
import { Check, Zap, Building2, Shield } from 'lucide-react';

const PLANS = [
  {
    name: 'Free',
    description: 'For hobbyists and personal projects',
    price: 0,
    period: 'forever',
    features: [
      'Unlimited free skill installs',
      'Basic search functionality',
      'Community support',
      'Public skills only',
    ],
    cta: 'Get Started',
    ctaHref: '/signup',
    popular: false,
  },
  {
    name: 'Pro',
    description: 'For professional developers',
    price: 9,
    period: 'per month',
    features: [
      'Everything in Free',
      'Access to paid skills',
      'Priority support',
      'API key management',
      'Analytics dashboard',
      'Publish unlimited skills',
    ],
    cta: 'Start Free Trial',
    ctaHref: '/signup?plan=pro',
    popular: true,
  },
  {
    name: 'Enterprise',
    description: 'For teams and organizations',
    price: 49,
    period: 'per user/month',
    features: [
      'Everything in Pro',
      'Private skill registry',
      'SSO authentication',
      'Advanced security controls',
      'Audit logs',
      'Dedicated support',
      'Custom contracts',
    ],
    cta: 'Contact Sales',
    ctaHref: '/contact?plan=enterprise',
    popular: false,
  },
];

const CREATOR_BENEFITS = [
  {
    title: '70% Revenue Share',
    description: 'Earn 70% of every sale. We handle payments, taxes, and distribution.',
    icon: Zap,
  },
  {
    title: 'Global Distribution',
    description: 'Reach thousands of developers building with Copilot SDK.',
    icon: Building2,
  },
  {
    title: 'Security Scanning',
    description: 'Automated security checks build trust with your users.',
    icon: Shield,
  },
];

export default function PricingPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-16">
      {/* Header */}
      <div className="text-center mb-16">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          Simple, transparent pricing
        </h1>
        <p className="text-xl text-gray-600 max-w-2xl mx-auto">
          Start free and scale as you grow. No hidden fees.
        </p>
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-20">
        {PLANS.map((plan) => (
          <div
            key={plan.name}
            className={`bg-white rounded-2xl border-2 p-8 ${
              plan.popular
                ? 'border-primary-500 shadow-xl relative'
                : 'border-gray-200'
            }`}
          >
            {plan.popular && (
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="bg-primary-600 text-white px-4 py-1 rounded-full text-sm font-medium">
                  Most Popular
                </span>
              </div>
            )}

            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{plan.name}</h2>
              <p className="text-gray-600 mb-4">{plan.description}</p>
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-5xl font-bold text-gray-900">
                  ${plan.price}
                </span>
                <span className="text-gray-500">/{plan.period}</span>
              </div>
            </div>

            <ul className="space-y-4 mb-8">
              {plan.features.map((feature, i) => (
                <li key={i} className="flex items-start gap-3">
                  <Check className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                  <span className="text-gray-700">{feature}</span>
                </li>
              ))}
            </ul>

            <Link
              href={plan.ctaHref}
              className={`block text-center py-3 rounded-lg font-semibold transition-colors ${
                plan.popular
                  ? 'bg-primary-600 text-white hover:bg-primary-700'
                  : 'bg-gray-100 text-gray-900 hover:bg-gray-200'
              }`}
            >
              {plan.cta}
            </Link>
          </div>
        ))}
      </div>

      {/* Creator Section */}
      <div className="bg-gradient-to-r from-gray-900 to-gray-800 rounded-2xl p-12 text-white">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-bold mb-4">For Skill Creators</h2>
          <p className="text-gray-300 max-w-2xl mx-auto">
            Publish your skills and earn revenue. Free to publish, we only take a cut when you make money.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {CREATOR_BENEFITS.map((benefit) => (
            <div key={benefit.title} className="text-center">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-primary-500 rounded-lg mb-4">
                <benefit.icon className="h-6 w-6 text-white" />
              </div>
              <h3 className="text-lg font-semibold mb-2">{benefit.title}</h3>
              <p className="text-gray-400">{benefit.description}</p>
            </div>
          ))}
        </div>

        <div className="text-center mt-10">
          <Link
            href="/docs/creating-skills"
            className="inline-block bg-white text-gray-900 px-8 py-3 rounded-lg font-semibold hover:bg-gray-100 transition-colors"
          >
            Start Creating Skills
          </Link>
        </div>
      </div>

      {/* FAQ */}
      <div className="mt-20">
        <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">
          Frequently Asked Questions
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          <div>
            <h3 className="font-semibold text-gray-900 mb-2">Can I use free skills without an account?</h3>
            <p className="text-gray-600">
              Yes! You can install and use free skills without signing up. An account is only needed for paid skills or to publish your own.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 mb-2">How do creator payouts work?</h3>
            <p className="text-gray-600">
              We handle all payments and pay creators monthly via Stripe. You receive 70% of each sale, minus payment processing fees.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 mb-2">Can I cancel my subscription?</h3>
            <p className="text-gray-600">
              Yes, you can cancel anytime. You&apos;ll retain access until the end of your billing period.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 mb-2">Do you offer refunds?</h3>
            <p className="text-gray-600">
              We offer a 14-day money-back guarantee on all paid plans. Contact support for refund requests.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
