import { useState, useEffect, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Tag,
  CheckCircle,
  Truck,
  ShoppingBag,
} from "lucide-react";

import { Swiper, SwiperSlide } from "swiper/react";
import { Pagination } from "swiper/modules";

import { getFoodsByBranch, getPopularFoods, applyFoodDiscount, hasFoodDiscount } from "../services/foodsService";
import { socket } from "../services/socket";
import { useCart } from "../context/CartContext";
import { useFavorites } from "../context/FavoritesContext";
import { useFulfillment } from "../context/FulfillmentContext";
import FoodCard from "../components/FoodCard";
import SEOHead from "../components/SEOHead";
import { trackSearch } from "../utils/marketingTracker";

import "swiper/css";
import "swiper/css/pagination";

export const Menu = () => {
  const { isPickup, selectedBranch, selfPickupEnabled, openFulfillmentModal } = useFulfillment();
  const [foods, setFoods] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get("category") || "All";
  const searchQuery = searchParams.get("search") || "";

  useEffect(() => {
    if (searchQuery.trim()) {
      trackSearch(searchQuery.trim());
    }
  }, [searchQuery]);

  const activeFilter = searchParams.get("filter");
  const popularOnly = activeFilter === "popular";

  // 💡 Standard Coupon Auto-Catch Logic (QR Code Scan)
  const [appliedPromo, setAppliedPromo] = useState("");
  const [showPromoBanner, setShowPromoBanner] = useState(false);

  useEffect(() => {
    const promoFromUrl = searchParams.get("promo");
    if (promoFromUrl) {
      const cleanCode = promoFromUrl.trim().toUpperCase();
      localStorage.setItem("scanned_promo", cleanCode);
      setAppliedPromo(cleanCode);
      setShowPromoBanner(true);

      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("promo");
      setSearchParams(nextParams, { replace: true });
    } else {
      const savedPromo = localStorage.getItem("scanned_promo");
      if (savedPromo) {
        setAppliedPromo(savedPromo);
      }
    }
  }, [searchParams, setSearchParams]);

  const handleCategoryChange = (catName) => {
    const next = { category: catName };
    if (activeFilter) next.filter = activeFilter;
    setSearchParams(next);
  };

  const [sortBy, setSortBy] = useState("featured");

  const tabsRef = useRef(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  const { addToCart } = useCart();
  const { isFavorite, toggleFavorite } = useFavorites();

  useEffect(() => {
    let isMounted = true;

    const fetchMenuFoods = (showLoader = true) => {
      if (showLoader) setLoading(true);
      if (popularOnly) {
        getPopularFoods(100)
          .then((data) => {
            if (isMounted) setFoods(Array.isArray(data) ? data : []);
          })
          .catch(() => {
            if (isMounted) setFoods([]);
          })
          .finally(() => {
            if (isMounted) setLoading(false);
          });
      } else {
        const branchIdToFetch = isPickup && selectedBranch ? (selectedBranch.id || selectedBranch._id || null) : null;
        getFoodsByBranch(branchIdToFetch)
          .then((data) => {
            if (isMounted) setFoods(Array.isArray(data) ? data : []);
          })
          .catch(() => {
            if (isMounted) setFoods([]);
          })
          .finally(() => {
            if (isMounted) setLoading(false);
          });
      }
    };

    fetchMenuFoods(true);

    // ⚡ Real-Time WebSocket Listeners for instant zero-refresh menu updates
    const handleMenuSync = () => {
      fetchMenuFoods(false);
    };

    socket.on("foods_updated", handleMenuSync);
    socket.on("categories_updated", handleMenuSync);

    return () => {
      isMounted = false;
      socket.off("foods_updated", handleMenuSync);
      socket.off("categories_updated", handleMenuSync);
    };
  }, [popularOnly, isPickup, selectedBranch]);

  const categories = useMemo(() => {
    if (!Array.isArray(foods) || foods.length === 0) return ["All"];

    const categoryMap = new Map();

    foods.forEach((item) => {
      if (item && item.category?.trim() && item.isActive !== false) {
        const catName = item.category.trim();
        const lowerName = catName.toLowerCase();
        const orderVal = typeof item.categoryOrder === "number" ? item.categoryOrder : 999;

        if (!categoryMap.has(lowerName)) {
          categoryMap.set(lowerName, { name: catName, order: orderVal });
        } else {
          if (orderVal < categoryMap.get(lowerName).order) {
            categoryMap.set(lowerName, { name: catName, order: orderVal });
          }
        }
      }
    });

    const sortedCats = Array.from(categoryMap.values())
      .sort((a, b) => a.order - b.order)
      .map((item) => item.name);

    return ["All", ...sortedCats];
  }, [foods]);

  const checkScroll = () => {
    if (tabsRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = tabsRef.current;
      setShowLeftArrow(scrollLeft > 5);
      setShowRightArrow(scrollLeft + clientWidth < scrollWidth - 5);
    }
  };

  useEffect(() => {
    checkScroll();
    window.addEventListener("resize", checkScroll);
    return () => window.removeEventListener("resize", checkScroll);
  }, [foods, categories]);

  const scroll = (direction) => {
    if (tabsRef.current) {
      const scrollAmount = 200;
      tabsRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  // 🎯 Clean and accurate price calculation logic
  const getEffectivePrice = (food) => {
    if (!food) return 0;

    let basePrice = Number(food.price) || 0;

    const variationsList = Array.isArray(food.variations)
      ? food.variations
      : Array.isArray(food.variants)
      ? food.variants
      : [];

    if (variationsList.length > 0) {
      const validVarPrices = variationsList
        .map((v) => Number(v.price))
        .filter((p) => !isNaN(p) && p > 0);

      if (validVarPrices.length > 0) {
        const minVarPrice = Math.min(...validVarPrices);
        if (basePrice === 0 || minVarPrice < basePrice) {
          basePrice = minVarPrice;
        }
      }
    }

    // 🎯 Apply discount accurately without double application
    const hasDiscount = hasFoodDiscount(food) && (!food.offerType || food.offerType === "none");
    if (hasDiscount && typeof applyFoodDiscount === "function") {
      const discounted = applyFoodDiscount(basePrice, food);
      if (!isNaN(discounted) && discounted >= 0) return Number(discounted);
    }

    return basePrice;
  };

 const filteredFoods = useMemo(() => {
   if (!Array.isArray(foods)) return [];
   const query = searchQuery.trim().toLowerCase();

   const matched = foods.filter((food) => {
     if (!food || food.isActive === false) return false;
     // ১. ক্যাটাগরি ফিল্টার
     const matchesCategory =
       activeCategory.trim().toLowerCase() === "all" ||
       (food.category && food.category.trim().toLowerCase() === activeCategory.trim().toLowerCase());

     // ২. সার্চ কোয়েরি ফিল্টার (খাবারের নাম, বিবরণ বা ক্যাটাগরির সাথে মেলাবে)
     const matchesSearch =
       !query ||
       food.name?.toLowerCase().includes(query) ||
       food.description?.toLowerCase().includes(query) ||
       food.category?.toLowerCase().includes(query);

     return matchesCategory && matchesSearch;
   });

   return [...matched].sort((a, b) => {
     const availA = a.isAvailable !== false ? 1 : 0;
     const availB = b.isAvailable !== false ? 1 : 0;
     if (availA !== availB) return availB - availA; // Available (1) before Sold Out (0)

     const priceA = getEffectivePrice(a);
     const priceB = getEffectivePrice(b);
     const ratingA = Number(a?.rating) || 0;
     const ratingB = Number(b?.rating) || 0;

     if (sortBy === "price-low") return priceA - priceB;
     if (sortBy === "price-high") return priceB - priceA;
     if (sortBy === "rating") return ratingB - ratingA;

     return 0;
   });
 }, [foods, activeCategory, searchQuery, sortBy]);

  const containerVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.05,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, scale: 0.95 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.4 } },
  };

  return (
    <div className="site-container relative py-8">
      <SEOHead
        title={activeCategory !== "All" ? `${activeCategory} Menu` : "Menu"}
        description="Browse our full menu of signature dishes, combos, and seasonal specials. Order online for fast delivery or self-pickup."
      />
      {/* 🎯 Menu Fulfillment Status Header Bar */}
      {/* 🎯 Order Fulfillment Mode Banner (Shown when Self-Pickup is enabled by Super Admin) */}
      {selfPickupEnabled && (
      <div className="mb-6 p-4 rounded-2xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-white shadow-sm shrink-0 bg-primary-500">
            {isPickup ? <ShoppingBag className="w-4 h-4" /> : <Truck className="w-4 h-4" />}
          </div>
          <div>
            <span className="font-extrabold text-xs sm:text-sm text-neutral-800 dark:text-white">
              {isPickup ? `Viewing Menu for 🛍️ ${selectedBranch?.name || "Self-Pickup Branch"}` : "Viewing Menu for 🚚 Home Delivery"}
            </span>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              {isPickup
                ? `Collect directly from ${selectedBranch?.address || selectedBranch?.name || "our branch outlet"} with ৳0 delivery fee.`
                : "Standard delivery rates & regions apply at checkout."}
            </p>
          </div>
        </div>

        <button
          onClick={openFulfillmentModal}
          className="px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-800 font-extrabold text-neutral-700 dark:text-neutral-200 transition-all cursor-pointer shrink-0 text-xs shadow-2xs"
        >
          {isPickup ? "Change Branch / Mode" : "Switch to Self-Pickup"}
        </button>
      </div>
      )}

      {/* 💡 Standard Coupon Alert Banner (QR Code Scan Toast) */}
      {showPromoBanner && appliedPromo && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-emerald-600 dark:text-emerald-400"
        >
          <div className="flex items-center gap-3">
            <CheckCircle className="w-5 h-5 shrink-0 text-emerald-500" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold">Promo Code Active: </span>
              <span className="font-mono font-extrabold bg-emerald-500/20 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-300">
                {appliedPromo}
              </span>
              <span className="ml-2 text-neutral-600 dark:text-neutral-400">
                Add your favorite items to cart & proceed to checkout to claim discount!
              </span>
            </div>
          </div>
          <button
            onClick={() => setShowPromoBanner(false)}
            className="text-xs font-bold text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
          >
            ✕
          </button>
        </motion.div>
      )}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8 pb-4 border-b border-neutral-100 dark:border-neutral-800/40 w-full overflow-hidden">
        <div className="text-center md:text-left min-w-0">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-neutral-800 dark:text-neutral-100 tracking-tight truncate">
            {popularOnly ? "Popular Items" : "Our Menu Categories"}
          </h2>
          <div className="h-1 w-16 bg-primary-500 mx-auto md:mx-0 mt-2 rounded-full" />
          {popularOnly && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2.5">
              Our team's picks and what customers order most.{" "}
              <Link to="/menu" className="text-primary-500 font-semibold hover:underline">
                View the full menu
              </Link>
            </p>
          )}
        </div>

        {/* 💡 Active Promo Badge Indicator */}
        {appliedPromo && !showPromoBanner && (
          <div className="inline-flex items-center gap-1.5 self-center md:self-auto px-3 py-1.5 rounded-full bg-primary-500/10 border border-primary-500/20 text-primary-500 text-xs font-bold">
            <Tag className="w-3.5 h-3.5" />
            Promo Code: <span className="font-mono">{appliedPromo}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between mb-8 pb-4 border-b border-neutral-200/50 dark:border-neutral-800/60">
        <div className="relative flex items-center max-w-full lg:max-w-[70%] xl:max-w-[75%] flex-grow group">
          {categories.length > 8 && showLeftArrow && (
            <button
              onClick={() => scroll("left")}
              className="absolute left-0 z-10 p-1.5 rounded-xl bg-white/90 dark:bg-neutral-900/90 border border-neutral-200/50 dark:border-neutral-800/60 text-neutral-600 dark:text-neutral-300 shadow-md hover:text-primary-500 transition-all backdrop-blur-sm cursor-pointer"
              aria-label="Scroll Left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <div
            ref={tabsRef}
            onScroll={checkScroll}
            className="flex items-center gap-1.5 overflow-x-auto pb-2 lg:pb-0 scrollbar-none w-full scroll-smooth px-1"
          >
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => handleCategoryChange(cat)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-300 shrink-0 cursor-pointer ${
                  activeCategory.trim().toLowerCase() === cat.trim().toLowerCase()
                    ? "bg-primary-500 text-white shadow-md shadow-primary-500/20"
                    : "bg-white dark:bg-neutral-900 border border-neutral-200/50 dark:border-neutral-800/60 text-neutral-600 dark:text-neutral-300 hover:text-primary-500"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {categories.length > 8 && showRightArrow && (
            <button
              onClick={() => scroll("right")}
              className="absolute right-0 z-10 p-1.5 rounded-xl bg-white/90 dark:bg-neutral-900/90 border border-neutral-200/50 dark:border-neutral-800/60 text-neutral-600 dark:text-neutral-300 shadow-md hover:text-primary-500 transition-all backdrop-blur-sm cursor-pointer"
              aria-label="Scroll Right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-end">
          <div className="relative flex items-center gap-2 bg-white dark:bg-neutral-900 border border-neutral-200/50 dark:border-neutral-800/60 rounded-xl px-2.5 py-1.5 text-xs text-neutral-600 dark:text-neutral-300">
            <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-transparent border-none outline-none cursor-pointer pr-1 font-semibold focus:ring-0 text-neutral-700 dark:text-neutral-200"
            >
              <option value="featured" className="dark:bg-neutral-900">Featured</option>
              <option value="price-low" className="dark:bg-neutral-900">Price: Low to High</option>
              <option value="price-high" className="dark:bg-neutral-900">Price: High to Low</option>
              <option value="rating" className="dark:bg-neutral-900">Highest Rated</option>
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-6 4xl:grid-cols-6 gap-6 py-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
            <div
              key={n}
              className="h-72 rounded-none bg-neutral-100 dark:bg-neutral-900 animate-pulse border border-neutral-200/60 dark:border-neutral-800/60"
            />
          ))}
        </div>
      ) : filteredFoods.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-neutral-500 dark:text-neutral-400 text-lg font-medium">
            No dishes match your filters.
          </p>
        </div>
      ) : (
        <>
          <div className="sm:hidden px-2">
            <Swiper
              key={`${activeCategory}-${sortBy}`}
              modules={[Pagination]}
              slidesPerView={1.15}
              spaceBetween={16}
              pagination={{ clickable: true }}
              className="!pb-8"
            >
              {filteredFoods.map((food) => (
                <SwiperSlide key={food.id || food._id}>
                  <FoodCard
                    food={food}
                    favorited={isFavorite(food.id || food._id)}
                    onToggleFavorite={toggleFavorite}
                    onAddToCart={addToCart}
                  />
                </SwiperSlide>
              ))}
            </Swiper>
          </div>

          <motion.div
            key={`${activeCategory}-${sortBy}`}
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-6 4xl:grid-cols-6 gap-6"
          >
            {filteredFoods.map((food) => (
              <FoodCard
                key={food.id || food._id}
                food={food}
                favorited={isFavorite(food.id || food._id)}
                onToggleFavorite={toggleFavorite}
                onAddToCart={addToCart}
                variants={itemVariants}
              />
            ))}
          </motion.div>
        </>
      )}
    </div>
  );
};

export default Menu;