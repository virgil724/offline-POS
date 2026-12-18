import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  History,
  Settings,
  Search,
  Camera,
  ShoppingCart,
  Check,
  AlertCircle,
  Banknote,
  CreditCard,
  X,
} from 'lucide-react';
import { useCartStore } from '../stores/cartStore';
import { useProductStore } from '../stores/productStore';
import { getProductByBarcode } from '../db/products';
import { createTransaction } from '../db/transactions';
import { CartItem } from '../components/CartItem';
import { ProductCard } from '../components/ProductCard';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { IconButton } from '../components/ui/IconButton';
import { FormField } from '../components/ui/FormField';
import type { ScanFeedback } from '../utils/scanner';
import type { Product, Transaction, TransactionItem } from '../types';
import { generateUUID, formatPrice } from '../utils/barcode';
import { loadTwPayAccount, generateBankTransferQR } from '../utils/twpay';

export function Home() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [showCartSheet, setShowCartSheet] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Payment modals
  const [showCashModal, setShowCashModal] = useState(false);
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [cashReceived, setCashReceived] = useState('');
  const [qrCodeData, setQrCodeData] = useState<string | null>(null);
  const [generatingQR, setGeneratingQR] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [customDiscount, setCustomDiscount] = useState('');

  const {
    items,
    removeFromCart,
    updateQuantity,
    clearCart,
    getTotal,
    getItemCount,
    discount,
    getFinalTotal,
    applyRoundDown10,
    applyRoundDown100,
    applyPercentDiscount,
    clearDiscount,
  } = useCartStore();

  const { products, loading, searchProducts } = useProductStore();

  const itemCount = getItemCount();
  const finalTotal = getFinalTotal();

  // Map of productId -> quantity in cart for O(1) lookup on catalog tiles
  const cartQuantityMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.product.id, item.quantity);
    }
    return map;
  }, [items]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (scanFeedbackTimerRef.current) clearTimeout(scanFeedbackTimerRef.current);
    };
  }, []);

  const showFeedback = (type: 'success' | 'error', message: string, duration = 2000) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    if (type === 'success') {
      setError(null);
      setSuccess(message);
    } else {
      setSuccess(null);
      setError(message);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setSuccess(null);
      setError(null);
    }, duration);
  };

  const showScannerFeedback = (type: 'success' | 'error', message: string, duration = 2500) => {
    if (scanFeedbackTimerRef.current) {
      clearTimeout(scanFeedbackTimerRef.current);
    }
    setScanFeedback({ type, message });
    scanFeedbackTimerRef.current = setTimeout(() => {
      setScanFeedback(null);
    }, duration);
  };

  // Wrapper for adding product from catalog tile
  const handleAddProductToCart = (product: Product) => {
    const result = useCartStore.getState().addToCart(product);
    if (result.success) {
      showFeedback('success', result.message);
    } else {
      showFeedback('error', result.message);
    }
  };

  // Wrapper for updateQuantity with feedback
  const handleUpdateQuantity = (productId: string, quantity: number) => {
    const result = updateQuantity(productId, quantity);
    if (result.success && result.limited) {
      showFeedback('error', result.message);
    }
  };

  // Load all products immediately when search is empty, debounce live filtering when typing
  useEffect(() => {
    if (!searchQuery.trim()) {
      searchProducts('');
      return;
    }

    const timeout = setTimeout(() => {
      searchProducts(searchQuery);
    }, 200);
    return () => clearTimeout(timeout);
  }, [searchQuery, searchProducts]);

  // Handle barcode scan (per-barcode cooldown is enforced inside BarcodeScanner)
  const handleBarcodeScan = async (barcode: string) => {
    const product = await getProductByBarcode(barcode);
    if (product) {
      const result = useCartStore.getState().addToCart(product);
      if (result.success) {
        showFeedback('success', result.message);
        showScannerFeedback('success', result.message);
      } else {
        showFeedback('error', result.message);
        showScannerFeedback('error', result.message);
      }
    } else {
      showFeedback('error', '未找到該條碼的商品', 3000);
      showScannerFeedback('error', `未找到條碼 ${barcode} 的商品`, 3000);
    }
  };

  // Handle checkout
  const handleCheckout = async (): Promise<boolean> => {
    if (items.length === 0 || isSubmittingRef.current) return false;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      const transactionItems: TransactionItem[] = items.map((item) => ({
        productId: item.product.id,
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
      }));

      const transaction: Transaction = {
        id: generateUUID(),
        items: transactionItems,
        total: getFinalTotal(),
        originalTotal: getTotal(),
        discountAmount: discount?.amount,
        discountLabel: discount?.label,
        createdAt: new Date().toISOString(),
      };

      await createTransaction(transaction);
      clearCart();
      await useProductStore.getState().refresh();
      setShowDiscountModal(false);
      setShowCartSheet(false);
      setCustomDiscount('');
      showFeedback('success', '交易完成！', 3000);
      return true;
    } catch (err) {
      // 錯誤留在付款視窗內直到重試或關閉，不自動消失
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      setSuccess(null);
      setError('交易失敗，請重試');
      console.error(err);
      return false;
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Handle online payment completion
  const handleOnlinePaymentComplete = async () => {
    if (isSubmittingRef.current) return;
    const succeeded = await handleCheckout();
    if (succeeded) {
      setShowOnlineModal(false);
      setQrCodeData(null);
    }
  };

  // Handle online payment
  const handleOnlinePayment = async () => {
    const account = loadTwPayAccount();

    setError(null);
    setShowOnlineModal(true);

    // If bank account is configured, generate QR code
    if (account && account.bankCode && account.accountNumber) {
      setGeneratingQR(true);
      try {
        const qrData = await generateBankTransferQR(account, getFinalTotal());
        setQrCodeData(qrData);
      } catch (err) {
        console.error('QR generation failed:', err);
        // Continue without QR code
      } finally {
        setGeneratingQR(false);
      }
    }
  };

  // Handle cash payment completion
  const handleCashPayment = async () => {
    if (isSubmittingRef.current) return;

    const received = parseInt(cashReceived, 10);
    const total = Math.round(getFinalTotal() / 100);

    if (isNaN(received) || received < total) {
      showFeedback('error', '收款金額不足');
      return;
    }

    const succeeded = await handleCheckout();
    if (succeeded) {
      setShowCashModal(false);
      setCashReceived('');
    }
  };

  // Calculate change
  const calculateChange = () => {
    const received = parseInt(cashReceived, 10) || 0;
    const total = Math.round(getFinalTotal() / 100);
    return Math.max(0, received - total);
  };

  // Shared cart summary & payment controls for both desktop column and mobile slide-up sheet
  const renderCartSummary = () => (
    <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm dark:bg-gray-800 dark:border-gray-700">
      {/* Original total */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-base font-medium text-gray-700 dark:text-gray-300">
          小計
        </span>
        <span className={`text-xl ${discount ? 'text-gray-500 line-through' : 'text-blue-600 font-bold'}`}>
          ${formatPrice(getTotal())}
        </span>
      </div>

      {/* Discount info */}
      {discount && (
        <div className="flex items-center justify-between mb-2 text-green-600">
          <span className="text-sm">{discount.label}</span>
          <span className="text-sm font-medium">-${formatPrice(discount.amount)}</span>
        </div>
      )}

      {/* Final total */}
      {discount && (
        <div className="flex items-center justify-between mb-3 pt-2 border-t border-gray-200 dark:border-gray-700">
          <span className="text-base font-medium text-gray-900 dark:text-white">
            應收
          </span>
          <span className="text-2xl font-bold text-blue-600">
            ${formatPrice(finalTotal)}
          </span>
        </div>
      )}

      {/* Quick discount buttons */}
      <div className="flex flex-wrap gap-2 mb-3">
        {!discount ? (
          <button
            type="button"
            onClick={() => setShowDiscountModal(true)}
            className="px-3 py-1.5 text-sm bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 dark:bg-purple-900/30 dark:text-purple-400"
          >
            本單折扣
          </button>
        ) : (
          <button
            type="button"
            onClick={clearDiscount}
            className="px-3 py-1.5 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
          >
            清除折扣
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowCashModal(true);
          }}
          className="flex items-center justify-center gap-2 py-3 text-base font-semibold text-white bg-green-600 rounded-xl hover:bg-green-700 active:scale-95 transition-all"
        >
          <Banknote className="w-5 h-5" />
          現金交易
        </button>
        <button
          type="button"
          onClick={handleOnlinePayment}
          className="flex items-center justify-center gap-2 py-3 text-base font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 active:scale-95 transition-all"
        >
          <CreditCard className="w-5 h-5" />
          線上支付
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-gray-200 shadow-sm dark:bg-gray-800 dark:border-gray-700">
        <div className="flex items-center justify-between px-4 py-3 max-w-5xl mx-auto">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-blue-600" />
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              銷售開單
            </h1>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <IconButton
              to="/products"
              label="商品管理"
              className="p-2.5 text-gray-600 hover:bg-gray-100 rounded-xl dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<Package className="w-5 h-5" />}
            />
            <IconButton
              to="/history"
              label="交易記錄"
              className="p-2.5 text-gray-600 hover:bg-gray-100 rounded-xl dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<History className="w-5 h-5" />}
            />
            <IconButton
              to="/settings"
              label="設定"
              className="p-2.5 text-gray-600 hover:bg-gray-100 rounded-xl dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<Settings className="w-5 h-5" />}
            />
          </div>
        </div>
      </header>

      {/* Floating feedback toast (avoids shifting the catalog grid on tap) */}
      {(error || success) && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-md pointer-events-none">
          {error && (
            <div
              role="alert"
              className="p-3 text-sm font-medium text-red-800 bg-red-100/95 border border-red-200 rounded-xl shadow-md backdrop-blur-xs flex items-center gap-2 dark:bg-red-900/90 dark:border-red-800 dark:text-red-100"
            >
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
          )}
          {success && (
            <div
              role="status"
              className="p-3 text-sm font-medium text-emerald-800 bg-emerald-100/95 border border-emerald-200 rounded-xl shadow-md backdrop-blur-xs flex items-center gap-2 dark:bg-emerald-900/90 dark:border-emerald-800 dark:text-emerald-100"
            >
              <Check className="w-5 h-5 shrink-0" />
              <span className="truncate">{success}</span>
            </div>
          )}
        </div>
      )}

      <main className="px-4 py-4 pb-28 lg:pb-6 max-w-5xl mx-auto">
        {/* Search & Scan bar */}
        <div className="flex items-center gap-2 mb-4">
          <FormField label="搜尋商品名稱" hideLabel className="relative flex-grow">
            {(inputProps) => (
              <>
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" aria-hidden="true" />
                <input
                  {...inputProps}
                  type="text"
                  placeholder="搜尋商品名稱..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-11 px-4 pl-10 pr-9 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white shadow-sm"
                />
                {searchQuery && (
                  <IconButton
                    label="清除搜尋"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                    icon={<X className="w-4 h-4" />}
                  />
                )}
              </>
            )}
          </FormField>
          <IconButton
            label="掃描條碼"
            onClick={() => {
              setScanFeedback(null);
              setShowScanner(true);
            }}
            className="h-11 px-3.5 flex items-center justify-center gap-1.5 text-white bg-blue-600 rounded-xl hover:bg-blue-700 active:scale-95 transition-all shadow-sm shrink-0 font-medium touch-manipulation"
            icon={<Camera className="w-5 h-5" />}
          >
            <span>掃描</span>
          </IconButton>
        </div>

        {/* Responsive layout: single catalog column on mobile/tablet, two-column split on lg+ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left column - Tap-to-add catalog grid */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                {searchQuery.trim()
                  ? `搜尋結果 (${products.length})`
                  : `全部商品 (${products.length})`}
              </h2>
            </div>

            {loading ? (
              <div className="py-12 text-center text-gray-500">載入中...</div>
            ) : products.length === 0 ? (
              searchQuery.trim() ? (
                <div className="py-12 text-center text-gray-500 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
                  未找到匹配的商品
                </div>
              ) : (
                <div className="py-12 text-center text-gray-500 bg-white dark:bg-gray-800 rounded-xl border border-dashed border-gray-300 dark:border-gray-700">
                  <Package className="w-12 h-12 mx-auto mb-3 text-gray-400" />
                  <p className="mb-3">尚無商品資料</p>
                  <Link
                    to="/products/new"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    新增商品
                  </Link>
                </div>
              )
            ) : (
              <div
                data-testid="catalog-grid"
                className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 pt-1"
              >
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    variant="grid"
                    cartQuantity={cartQuantityMap.get(product.id) ?? 0}
                    onAddToCart={() => handleAddProductToCart(product)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right column - Desktop Cart (hidden below lg, shown in sticky bar + sheet on mobile) */}
          <div className="hidden lg:block lg:col-span-5 space-y-3 lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900 dark:text-white">
                購物車 ({itemCount})
              </h2>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearCart()}
                  className="text-sm text-red-600 hover:text-red-700"
                >
                  清空
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="py-12 text-center text-gray-400 border-2 border-dashed border-gray-200 rounded-xl dark:border-gray-700">
                <ShoppingCart className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>購物車是空的</p>
              </div>
            ) : (
              <>
                <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                  {items.map((item) => (
                    <CartItem
                      key={item.product.id}
                      item={item}
                      onUpdateQuantity={handleUpdateQuantity}
                      onRemove={removeFromCart}
                    />
                  ))}
                </div>

                {renderCartSummary()}
              </>
            )}
          </div>
        </div>
      </main>

      {/* Sticky Bottom Cart Bar (mobile & tablet below lg) */}
      <div
        data-testid="mobile-cart-bar"
        className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] px-4 py-3 pb-safe flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <ShoppingCart className="w-5 h-5" />
            <span
              data-testid="mobile-cart-count"
              className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center"
            >
              {itemCount}
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs text-gray-500 dark:text-gray-400">合計金額</span>
            <span
              data-testid="mobile-cart-total"
              className="text-xl font-bold text-gray-900 dark:text-white leading-tight truncate"
            >
              ${formatPrice(finalTotal)}
            </span>
          </div>
        </div>
        <button
          type="button"
          data-testid="open-cart-sheet-btn"
          onClick={() => setShowCartSheet(true)}
          className="h-12 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-semibold shadow-sm transition-all flex items-center justify-center shrink-0 touch-manipulation"
        >
          查看購物車
        </button>
      </div>

      {/* Mobile Slide-Up Cart Sheet (below lg) */}
      {showCartSheet && (
        <div
          data-testid="mobile-cart-sheet"
          className="fixed inset-0 z-40 lg:hidden"
        >
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setShowCartSheet(false)}
          />
          <div className="absolute bottom-0 left-0 right-0 bg-gray-50 dark:bg-gray-900 rounded-t-2xl shadow-xl p-4 pb-safe max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  購物車明細 ({itemCount})
                </h3>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearCart()}
                    className="text-sm text-red-600 hover:text-red-700"
                  >
                    清空
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="關閉購物車"
                onClick={() => setShowCartSheet(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-500 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <ShoppingCart className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>購物車是空的</p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto space-y-2 py-3">
                  {items.map((item) => (
                    <CartItem
                      key={item.product.id}
                      item={item}
                      onUpdateQuantity={handleUpdateQuantity}
                      onRemove={removeFromCart}
                    />
                  ))}
                </div>

                <div className="pt-2">
                  {renderCartSummary()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      {showScanner && (
        <BarcodeScanner
          continuous
          onScan={handleBarcodeScan}
          onClose={() => {
            setShowScanner(false);
            setScanFeedback(null);
          }}
          lastScanFeedback={scanFeedback}
          cartItemCount={itemCount}
        />
      )}

      {/* Cash Payment Modal */}
      {showCashModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-md p-6 bg-white rounded-lg shadow-xl dark:bg-gray-800">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                現金交易
              </h2>
              <IconButton
                label="關閉現金交易視窗"
                onClick={() => {
                  setShowCashModal(false);
                  setCashReceived('');
                  setError(null);
                }}
                disabled={isSubmitting}
                className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-gray-400"
                icon={<X className="w-6 h-6" />}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 mb-4 text-sm text-red-700 bg-red-100 rounded-lg flex items-center gap-2 dark:bg-red-900/30 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mb-6 space-y-4">
              <div className="p-4 bg-blue-50 rounded-lg dark:bg-blue-900/20">
                {discount && (
                  <>
                    <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                      原價
                    </div>
                    <div className="text-xl text-gray-500 line-through mb-2">
                      ${formatPrice(getTotal())}
                    </div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm text-green-600 font-medium">{discount.label}</span>
                    </div>
                  </>
                )}
                <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                  {discount ? '應收金額' : '應收金額'}
                </div>
                <div className="text-3xl font-bold text-blue-600">
                  ${formatPrice(getFinalTotal())}
                </div>
              </div>

              <FormField
                label="實收金額"
                type="number"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder="輸入收款金額"
                min="0"
                step="1"
                inputClassName="w-full px-4 py-3 text-xl border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                autoFocus
              />

              {cashReceived && parseInt(cashReceived, 10) > 0 && (
                <div className="p-4 bg-green-50 rounded-lg dark:bg-green-900/20">
                  <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                    找零金額
                  </div>
                  <div className="text-3xl font-bold text-green-600">
                    ${calculateChange()}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowCashModal(false);
                  setCashReceived('');
                  setError(null);
                }}
                disabled={isSubmitting}
                className="flex-1 px-4 py-3 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-gray-700 dark:text-gray-300"
              >
                取消
              </button>
              <button
                onClick={handleCashPayment}
                disabled={isSubmitting || !cashReceived || parseInt(cashReceived, 10) < Math.round(getFinalTotal() / 100)}
                className="flex-1 px-4 py-3 text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? '處理中...' : '完成收款'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Online Payment Modal */}
      {showOnlineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-sm p-6 bg-white rounded-lg shadow-xl dark:bg-gray-800">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                線上支付
              </h2>
              <IconButton
                label="關閉線上支付視窗"
                onClick={() => {
                  setShowOnlineModal(false);
                  setQrCodeData(null);
                  setError(null);
                }}
                disabled={isSubmitting}
                className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-gray-400"
                icon={<X className="w-6 h-6" />}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 mb-4 text-sm text-red-700 bg-red-100 rounded-lg flex items-center gap-2 dark:bg-red-900/30 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mb-6 text-center">
              <div className="mb-4">
                {discount && (
                  <>
                    <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                      原價
                    </div>
                    <div className="text-xl text-gray-500 line-through mb-2">
                      ${formatPrice(getTotal())}
                    </div>
                    <div className="text-sm text-green-600 font-medium mb-1">
                      {discount.label}
                    </div>
                  </>
                )}
                <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                  應付金額
                </div>
                <div className="text-3xl font-bold text-blue-600">
                  ${formatPrice(getFinalTotal())}
                </div>
              </div>

              {generatingQR ? (
                <div className="py-8">
                  <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-600 mx-auto"></div>
                  <p className="mt-4 text-gray-600 dark:text-gray-400">
                    產生 QR 碼中...
                  </p>
                </div>
              ) : qrCodeData ? (
                <div className="space-y-4">
                  <div className="bg-white p-4 rounded-lg inline-block">
                    <img
                      src={qrCodeData}
                      alt="Payment QR Code"
                      className="w-48 h-48"
                    />
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    請掃描 QR 碼進行轉帳
                  </p>
                  <button
                    onClick={handleOnlinePaymentComplete}
                    disabled={isSubmitting}
                    className="w-full px-4 py-3 text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? '處理中...' : '確認已收款'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-gray-600 dark:text-gray-400 py-4">
                    顧客完成線上支付後，點擊確認
                  </p>
                  <button
                    onClick={handleOnlinePaymentComplete}
                    disabled={isSubmitting}
                    className="w-full px-4 py-3 text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? '處理中...' : '確認已收款'}
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => {
                setShowOnlineModal(false);
                setQrCodeData(null);
                setError(null);
              }}
              disabled={isSubmitting}
              className="w-full px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-gray-700 dark:text-gray-300"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-sm p-6 bg-white rounded-lg shadow-xl dark:bg-gray-800">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                選擇折扣
              </h2>
              <IconButton
                label="關閉折扣視窗"
                onClick={() => {
                  setShowDiscountModal(false);
                  setCustomDiscount('');
                }}
                className="p-1 text-gray-500 hover:text-gray-700 dark:text-gray-400"
                icon={<X className="w-6 h-6" />}
              />
            </div>

            {/* Current total */}
            <div className="mb-4 p-3 bg-gray-50 rounded-lg dark:bg-gray-900">
              <div className="text-sm text-gray-600 dark:text-gray-400">原價</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white">
                ${formatPrice(getTotal())}
              </div>
            </div>

            {/* Preset discount buttons */}
            <div className="grid grid-cols-3 gap-2 mb-4">
              {[95, 90, 85, 80, 70, 50].map((percent) => (
                <button
                  key={percent}
                  onClick={() => {
                    applyPercentDiscount(percent);
                    setShowDiscountModal(false);
                    setCustomDiscount('');
                  }}
                  className="py-3 text-sm font-medium bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 dark:bg-purple-900/30 dark:text-purple-400"
                >
                  {percent}折
                </button>
              ))}
            </div>

            {/* Round down options */}
            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                onClick={() => {
                  applyRoundDown10();
                  setShowDiscountModal(false);
                }}
                disabled={getTotal() % 1000 === 0}
                className="py-3 text-sm font-medium bg-orange-100 text-orange-700 rounded-lg hover:bg-orange-200 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-orange-900/30 dark:text-orange-400"
              >
                去個位數
              </button>
              <button
                onClick={() => {
                  applyRoundDown100();
                  setShowDiscountModal(false);
                }}
                disabled={getTotal() % 10000 === 0}
                className="py-3 text-sm font-medium bg-orange-100 text-orange-700 rounded-lg hover:bg-orange-200 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-orange-900/30 dark:text-orange-400"
              >
                去十位數
              </button>
            </div>

            {/* Custom discount input */}
            <FormField
              label="自訂折扣"
              helpText="輸入 1-99 的數字，如 88 表示 88 折"
              className="border-t border-gray-200 dark:border-gray-700 pt-4"
            >
              {(inputProps) => (
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      {...inputProps}
                      type="number"
                      value={customDiscount}
                      onChange={(e) => setCustomDiscount(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const percent = parseInt(customDiscount, 10);
                          if (!isNaN(percent) && percent >= 1 && percent <= 99) {
                            applyPercentDiscount(percent);
                            setShowDiscountModal(false);
                            setCustomDiscount('');
                          }
                        }
                      }}
                      placeholder="輸入如 88"
                      min="1"
                      max="99"
                      className="w-full px-4 py-2.5 text-lg border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                      autoFocus
                    />
                    <span className="absolute right-3 top-3 text-gray-500" aria-hidden="true">折</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const percent = parseInt(customDiscount, 10);
                      if (!isNaN(percent) && percent >= 1 && percent <= 99) {
                        applyPercentDiscount(percent);
                        setShowDiscountModal(false);
                        setCustomDiscount('');
                      }
                    }}
                    disabled={!customDiscount || parseInt(customDiscount, 10) < 1 || parseInt(customDiscount, 10) > 99}
                    className="px-4 py-2.5 text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    套用
                  </button>
                </div>
              )}
            </FormField>

            <button
              onClick={() => {
                setShowDiscountModal(false);
                setCustomDiscount('');
              }}
              className="w-full mt-4 px-4 py-2.5 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
