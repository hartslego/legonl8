import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Star, ThumbsUp, Filter, ChevronDown } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import { useLanguage } from '../contexts/LanguageContext';

interface Review {
  id: string;
  order_number: string;
  rating: number;
  title: string;
  content: string;
  helpful_count: number;
  created_at: string;
  language?: string;
  store_response?: string;
  store_response_at?: string;
  product: {
    name: string;
    id: string;
  };
}

interface RatingStats {
  averageRating: number;
  totalReviews: number;
  distribution: { [key: number]: number };
}

const REVIEWS_PER_PAGE = 10;

export function Reviews() {
  const { t } = useLanguage();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [filteredReviews, setFilteredReviews] = useState<Review[]>([]);
  const [stats, setStats] = useState<RatingStats>({
    averageRating: 0,
    totalReviews: 0,
    distribution: {},
  });
  const [loading, setLoading] = useState(true);
  const [filterRating, setFilterRating] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'recent' | 'helpful' | 'rating'>('rating');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    loadReviews();
  }, []);

  useEffect(() => {
    applyFiltersAndSort();
    setCurrentPage(1); // Reset to page 1 when filters change
  }, [reviews, filterRating, sortBy]);

  const loadReviews = async () => {
    const { data: reviewsData } = await supabase
      .from('product_reviews')
      .select(`
        id,
        order_number,
        rating,
        title,
        content,
        helpful_count,
        created_at,
        language,
        store_response,
        store_response_at,
        product:products(id, name)
      `)
      .order('rating', { ascending: false })
      .order('created_at', { ascending: false });

    if (reviewsData) {
      setReviews(reviewsData as any);
      calculateStats(reviewsData);
    }

    setLoading(false);
  };

  const calculateStats = (reviewsData: any[]) => {
    const totalReviews = reviewsData.length;
    const sumRatings = reviewsData.reduce((sum, r) => sum + r.rating, 0);
    const averageRating = totalReviews > 0 ? sumRatings / totalReviews : 0;

    const distribution: { [key: number]: number } = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviewsData.forEach((r) => {
      distribution[r.rating] = (distribution[r.rating] || 0) + 1;
    });

    setStats({ averageRating, totalReviews, distribution });
  };

  const applyFiltersAndSort = () => {
    let filtered = [...reviews];

    if (filterRating !== null) {
      filtered = filtered.filter((r) => r.rating === filterRating);
    }

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'helpful':
          return b.helpful_count - a.helpful_count;
        case 'rating':
          const aLangPriority = a.language === 'nl' ? 0 : (a.language === 'fr' ? 1 : 2);
          const bLangPriority = b.language === 'nl' ? 0 : (b.language === 'fr' ? 1 : 2);
          if (aLangPriority !== bLangPriority) {
            return aLangPriority - bLangPriority;
          }
          if (b.rating !== a.rating) {
            return b.rating - a.rating;
          }
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        case 'recent':
        default:
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
    });

    setFilteredReviews(filtered);
  };

  const handleHelpful = async (reviewId: string) => {
    const review = reviews.find((r) => r.id === reviewId);
    if (!review) return;

    await supabase
      .from('product_reviews')
      .update({ helpful_count: review.helpful_count + 1 })
      .eq('id', reviewId);

    loadReviews();
  };

  const renderStars = (rating: number, size: 'sm' | 'md' | 'lg' = 'md') => {
    const sizeClasses = {
      sm: 'w-4 h-4',
      md: 'w-5 h-5',
      lg: 'w-8 h-8',
    };

    return (
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`${sizeClasses[size]} ${
              star <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'
            }`}
          />
        ))}
      </div>
    );
  };

  const getPercentage = (count: number) => {
    return stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredReviews.length / REVIEWS_PER_PAGE);
  const startIndex = (currentPage - 1) * REVIEWS_PER_PAGE;
  const endIndex = startIndex + REVIEWS_PER_PAGE;
  const currentReviews = filteredReviews.slice(startIndex, endIndex);

  const goToPage = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 font-medium">{t('reviewsPage.loadingReviews')}</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{t('reviewsPage.title')} | NextBricks</title>
        <meta name="description" content={`${t('reviewsPage.basedOn')} ${stats.totalReviews} ${t('reviewsPage.reviewsCount')}. ${t('reviewsPage.averageRating')}: ${stats.averageRating.toFixed(1)}/5.`} />
      </Helmet>

      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-black text-gray-900 mb-4">{t('reviewsPage.title')}</h1>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              {t('reviewsPage.subtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
            <div className="lg:col-span-1">
              <div className="bg-white rounded-2xl luxury-shadow p-8 sticky top-24">
                <div className="text-center mb-6">
                  <div className="text-6xl font-black text-gray-900 mb-2">
                    {stats.averageRating.toFixed(1)}
                  </div>
                  <div className="flex justify-center mb-2">{renderStars(Math.round(stats.averageRating), 'lg')}</div>
                  <p className="text-gray-600 font-medium">
                    {t('reviewsPage.basedOn')} {stats.totalReviews.toLocaleString()} {t('reviewsPage.reviewsCount')}
                  </p>
                </div>

                <div className="space-y-3 mb-6">
                  {[5, 4, 3, 2, 1].map((rating) => {
                    const count = stats.distribution[rating] || 0;
                    const percentage = getPercentage(count);

                    return (
                      <button
                        key={rating}
                        onClick={() => setFilterRating(filterRating === rating ? null : rating)}
                        className={`w-full flex items-center gap-3 p-2 rounded-lg transition-luxury ${
                          filterRating === rating ? 'bg-red-50 border-2 border-red-600' : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-semibold text-gray-700">{rating}</span>
                          <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                        </div>
                        <div className="flex-1">
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-yellow-400 to-yellow-500 transition-all"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                        <span className="text-sm font-medium text-gray-600 min-w-[3rem] text-right">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="border-t pt-6">
                  <button
                    onClick={() => setShowFilters(!showFilters)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 rounded-xl hover:bg-gray-100 transition-luxury"
                  >
                    <div className="flex items-center gap-2">
                      <Filter className="w-5 h-5 text-gray-700" />
                      <span className="font-semibold text-gray-900">{t('reviewsPage.sortBy')}</span>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-gray-600 transition-transform ${
                        showFilters ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showFilters && (
                    <div className="mt-3 space-y-2 animate-fade-in">
                      {[
                        { value: 'recent', label: t('reviewsPage.mostRecent') },
                        { value: 'helpful', label: t('reviewsPage.mostHelpful') },
                        { value: 'rating', label: t('reviewsPage.highestRating') },
                      ].map((option) => (
                        <button
                          key={option.value}
                          onClick={() => setSortBy(option.value as any)}
                          className={`w-full text-left px-4 py-2 rounded-lg transition-luxury ${
                            sortBy === option.value
                              ? 'bg-red-600 text-white font-semibold'
                              : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {filterRating && (
                  <button
                    onClick={() => setFilterRating(null)}
                    className="w-full mt-4 text-sm text-red-600 hover:text-red-700 font-semibold"
                  >
                    {t('reviewsPage.clearFilter')}
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-2">
              {filteredReviews.length === 0 ? (
                <div className="bg-white rounded-2xl luxury-shadow p-12 text-center">
                  <p className="text-gray-600">{t('reviewsPage.noReviewsFound')}</p>
                </div>
              ) : (
                <>
                  <div className="mb-6 text-sm text-gray-600">
                    {t('reviewsPage.showing')} {startIndex + 1}-{Math.min(endIndex, filteredReviews.length)} {t('reviewsPage.of')} {filteredReviews.length} {t('reviewsPage.reviewsCount')}
                  </div>

                  <div className="space-y-6 mb-8">
                    {currentReviews.map((review) => (
                  <div
                    key={review.id}
                    className="bg-white rounded-2xl luxury-shadow p-6 hover:luxury-shadow-lg transition-luxury"
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          {renderStars(review.rating)}
                        </div>
                        <h3 className="text-lg font-bold text-gray-900 mb-1">{review.title}</h3>
                        <p className="text-sm text-gray-600">
                          {t('reviewsPage.order')} <span className="font-mono font-semibold">{review.order_number}</span> •{' '}
                          {new Date(review.created_at).toLocaleDateString('en-GB', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                    </div>

                    <p className="text-gray-700 leading-relaxed mb-4 whitespace-pre-line">{review.content}</p>

                    {review.store_response && (
                      <div className="mb-4 p-4 bg-blue-50 border-l-4 border-blue-600 rounded-r-lg">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-sm font-bold text-blue-900">NextBricks Team</span>
                          <span className="text-xs text-blue-600">
                            {new Date(review.store_response_at!).toLocaleDateString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        <p className="text-sm text-blue-900 leading-relaxed whitespace-pre-line">{review.store_response}</p>
                      </div>
                    )}

                    {review.product && (
                      <div className="mb-4 pb-4 border-b border-gray-100">
                        <p className="text-sm text-gray-500">
                          {t('reviewsPage.product')}: <span className="font-semibold text-gray-700">{review.product.name}</span>
                        </p>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => handleHelpful(review.id)}
                        className="flex items-center gap-2 text-sm text-gray-600 hover:text-red-600 transition-luxury group"
                      >
                        <ThumbsUp className="w-4 h-4 group-hover:scale-110 transition-transform" />
                        <span>
                          {t('reviewsPage.helpful')} ({review.helpful_count})
                        </span>
                      </button>
                    </div>
                  </div>
                    ))}
                  </div>

                  {/* Pagination Controls */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2 mt-8">
                      <button
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage === 1}
                        className="px-4 py-2 rounded-lg font-semibold bg-white luxury-shadow hover:luxury-shadow-lg transition-luxury disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-md"
                      >
                        {t('reviewsPage.previous')}
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                          // Show first page, last page, current page, and pages around current
                          const showPage =
                            page === 1 ||
                            page === totalPages ||
                            (page >= currentPage - 2 && page <= currentPage + 2);

                          if (!showPage) {
                            // Show ellipsis
                            if (page === currentPage - 3 || page === currentPage + 3) {
                              return (
                                <span key={page} className="px-2 text-gray-400">
                                  ...
                                </span>
                              );
                            }
                            return null;
                          }

                          return (
                            <button
                              key={page}
                              onClick={() => goToPage(page)}
                              className={`min-w-[2.5rem] h-10 rounded-lg font-semibold transition-luxury ${
                                currentPage === page
                                  ? 'bg-red-600 text-white luxury-shadow'
                                  : 'bg-white text-gray-700 luxury-shadow hover:luxury-shadow-lg'
                              }`}
                            >
                              {page}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={currentPage === totalPages}
                        className="px-4 py-2 rounded-lg font-semibold bg-white luxury-shadow hover:luxury-shadow-lg transition-luxury disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-md"
                      >
                        {t('reviewsPage.next')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
