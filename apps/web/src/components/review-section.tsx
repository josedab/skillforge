'use client';

import { useState } from 'react';
import { Star, ThumbsUp, MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';

interface Review {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  rating: number;
  title?: string;
  content: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: string;
  creatorResponse?: string;
  creatorRespondedAt?: string;
}

interface ReviewSectionProps {
  avgRating: number;
  reviewCount: number;
  reviews?: Review[];
}

const MOCK_REVIEWS: Review[] = [
  {
    id: '1',
    userId: 'user1',
    username: 'devjohn',
    displayName: 'John Developer',
    rating: 5,
    title: 'Exactly what I needed',
    content: 'This skill saved me hours of work. The GitHub integration is seamless and the tools are well-documented. Highly recommend for anyone building agents that need GitHub access.',
    isVerifiedPurchase: true,
    helpfulCount: 24,
    createdAt: '2026-01-20',
  },
  {
    id: '2',
    userId: 'user2',
    username: 'sarah_codes',
    displayName: 'Sarah Chen',
    rating: 4,
    title: 'Great skill, minor issues',
    content: 'Overall excellent integration. The only issue I ran into was rate limiting with large repos. Would love to see caching added in a future version.',
    isVerifiedPurchase: true,
    helpfulCount: 12,
    createdAt: '2026-01-18',
    creatorResponse: 'Thanks for the feedback! We\'re working on improved caching for v1.1.0.',
    creatorRespondedAt: '2026-01-19',
  },
  {
    id: '3',
    userId: 'user3',
    username: 'techie_mike',
    displayName: 'Mike Thompson',
    rating: 5,
    title: 'Best GitHub skill available',
    content: 'Tried several GitHub integrations and this is by far the best. Clean API, great error handling, and excellent support.',
    isVerifiedPurchase: false,
    helpfulCount: 8,
    createdAt: '2026-01-15',
  },
];

const RATING_DISTRIBUTION = [
  { stars: 5, count: 120, percentage: 77 },
  { stars: 4, count: 25, percentage: 16 },
  { stars: 3, count: 8, percentage: 5 },
  { stars: 2, count: 2, percentage: 1 },
  { stars: 1, count: 1, percentage: 1 },
];

export function ReviewSection({ avgRating, reviewCount }: ReviewSectionProps) {
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [newRating, setNewRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewContent, setReviewContent] = useState('');
  const [expandedResponses, setExpandedResponses] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState('helpful');

  const toggleResponse = (reviewId: string) => {
    setExpandedResponses(prev => {
      const next = new Set(prev);
      if (next.has(reviewId)) {
        next.delete(reviewId);
      } else {
        next.add(reviewId);
      }
      return next;
    });
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    // In production, this would submit to the API
    alert(`Review submitted: ${newRating} stars - ${reviewTitle}`);
    setShowReviewForm(false);
    setNewRating(0);
    setReviewTitle('');
    setReviewContent('');
  };

  const renderStars = (rating: number, interactive = false) => {
    return (
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type={interactive ? 'button' : undefined}
            disabled={!interactive}
            onClick={() => interactive && setNewRating(star)}
            onMouseEnter={() => interactive && setHoverRating(star)}
            onMouseLeave={() => interactive && setHoverRating(0)}
            className={interactive ? 'cursor-pointer' : 'cursor-default'}
          >
            <Star
              className={`h-5 w-5 ${
                star <= (interactive ? (hoverRating || newRating) : rating)
                  ? 'fill-yellow-400 text-yellow-400'
                  : 'text-gray-300'
              }`}
            />
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-900">Reviews</h2>
        <button
          onClick={() => setShowReviewForm(!showReviewForm)}
          className="bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700 transition-colors"
        >
          Write a Review
        </button>
      </div>

      {/* Rating Summary */}
      <div className="flex gap-8 mb-8 pb-8 border-b border-gray-200">
        <div className="text-center">
          <div className="text-5xl font-bold text-gray-900 mb-2">{avgRating.toFixed(1)}</div>
          {renderStars(avgRating)}
          <p className="text-sm text-gray-500 mt-2">{reviewCount} reviews</p>
        </div>
        
        <div className="flex-1 space-y-2">
          {RATING_DISTRIBUTION.map((dist) => (
            <div key={dist.stars} className="flex items-center gap-3">
              <span className="text-sm text-gray-600 w-12">{dist.stars} star</span>
              <div className="flex-1 bg-gray-200 rounded-full h-2">
                <div
                  className="bg-yellow-400 h-2 rounded-full"
                  style={{ width: `${dist.percentage}%` }}
                />
              </div>
              <span className="text-sm text-gray-500 w-12">{dist.count}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Review Form */}
      {showReviewForm && (
        <form onSubmit={handleSubmitReview} className="mb-8 p-6 bg-gray-50 rounded-lg">
          <h3 className="font-semibold text-gray-900 mb-4">Write your review</h3>
          
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">Rating</label>
            {renderStars(newRating, true)}
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">Title (optional)</label>
            <input
              type="text"
              value={reviewTitle}
              onChange={(e) => setReviewTitle(e.target.value)}
              placeholder="Summarize your experience"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">Review</label>
            <textarea
              value={reviewContent}
              onChange={(e) => setReviewContent(e.target.value)}
              placeholder="Share your experience with this skill..."
              rows={4}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={newRating === 0 || !reviewContent.trim()}
              className="bg-primary-600 text-white px-6 py-2 rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Submit Review
            </button>
            <button
              type="button"
              onClick={() => setShowReviewForm(false)}
              className="px-6 py-2 text-gray-600 hover:text-gray-900 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Sort Options */}
      <div className="flex items-center gap-4 mb-6">
        <span className="text-sm text-gray-500">Sort by:</span>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="text-sm border border-gray-300 rounded-lg px-3 py-1 focus:ring-2 focus:ring-primary-500 focus:border-transparent"
        >
          <option value="helpful">Most Helpful</option>
          <option value="newest">Newest</option>
          <option value="highest">Highest Rated</option>
          <option value="lowest">Lowest Rated</option>
        </select>
      </div>

      {/* Reviews List */}
      <div className="space-y-6">
        {MOCK_REVIEWS.map((review) => (
          <div key={review.id} className="pb-6 border-b border-gray-100 last:border-0">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="text-primary-600 font-medium">
                    {review.displayName.charAt(0)}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-900">{review.displayName}</span>
                    {review.isVerifiedPurchase && (
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                        Verified
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {renderStars(review.rating)}
                    <span className="text-sm text-gray-500">{review.createdAt}</span>
                  </div>
                </div>
              </div>
            </div>

            {review.title && (
              <h4 className="font-semibold text-gray-900 mb-2">{review.title}</h4>
            )}
            <p className="text-gray-700 mb-3">{review.content}</p>

            {/* Creator Response */}
            {review.creatorResponse && (
              <div className="ml-6 mt-4">
                <button
                  onClick={() => toggleResponse(review.id)}
                  className="flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700"
                >
                  <MessageSquare className="h-4 w-4" />
                  Creator response
                  {expandedResponses.has(review.id) ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {expandedResponses.has(review.id) && (
                  <div className="mt-2 p-4 bg-primary-50 rounded-lg border-l-4 border-primary-500">
                    <p className="text-sm text-gray-700">{review.creatorResponse}</p>
                    <p className="text-xs text-gray-500 mt-2">
                      Responded on {review.creatorRespondedAt}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-4 mt-3">
              <button className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
                <ThumbsUp className="h-4 w-4" />
                Helpful ({review.helpfulCount})
              </button>
              <button className="text-sm text-gray-500 hover:text-gray-700">
                Report
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Load More */}
      {reviewCount > MOCK_REVIEWS.length && (
        <div className="text-center mt-6">
          <button className="text-primary-600 hover:text-primary-700 font-medium">
            Load more reviews
          </button>
        </div>
      )}
    </div>
  );
}
