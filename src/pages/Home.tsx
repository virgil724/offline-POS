import { useEffect, useRef, useState } from 'react';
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
import type { Transaction, TransactionItem } from '../types';
import { generateUUID, formatPrice } from '../utils/barcode';
import { loadTwPayAccount, generateBankTransferQR } from '../utils/twpay';

export function Home() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showScanner, setShowScanner] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const processingBarcodeRef = useRef<string | null>(null);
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

  // Wrapper for updateQuantity with feedback
  const handleUpdateQuantity = (productId: string, quantity: number) => {
    const result = updateQuantity(productId, quantity);
    if (result.success) {
      if (result.limited) {
        setError(result.message);
        setTimeout(() => setError(null), 2000);
      }
      // Don't show success for normal updates to avoid too many messages
    }
  };

  const { products, loading, searchProducts } = useProductStore();

  // Handle search - show all products when no search query
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (searchQuery.trim()) {
        searchProducts(searchQuery);
      } else {
        // Load all products when no search query
        searchProducts('');
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  // Handle barcode scan
  const handleBarcodeScan = async (barcode: string) => {
    // Prevent duplicate scans within 2 seconds
    if (processingBarcodeRef.current === barcode) {
      return;
    }
    processingBarcodeRef.current = barcode;

    // Clear the processing flag after 2 seconds
    setTimeout(() => {
      processingBarcodeRef.current = null;
    }, 2000);

    const product = await getProductByBarcode(barcode);
    if (product) {
      const result = useCartStore.getState().addToCart(product);
      if (result.success) {
        setSuccess(result.message);
      } else {
        setError(result.message);
      }
      setTimeout(() => {
        setSuccess(null);
        setError(null);
      }, 2000);
    } else {
      setError('未找到該條碼的商品');
      setTimeout(() => setError(null), 3000);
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
      await useProductStore.getState().refresh();
      clearCart();
      setShowDiscountModal(false);
      setCustomDiscount('');
      setSuccess('交易完成！');
      setTimeout(() => setSuccess(null), 3000);
      return true;
    } catch (err) {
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
      setError('收款金額不足');
      setTimeout(() => setError(null), 2000);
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

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm dark:bg-gray-800 dark:border-gray-700">
        <div className="flex items-center justify-between px-4 py-3 max-w-4xl mx-auto">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-blue-600" />
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              銷售開單
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <IconButton
              to="/products"
              label="商品管理"
              className="p-2 text-gray-600 hover:bg-gray-100 rounded-full dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<Package className="w-5 h-5" />}
            />
            <IconButton
              to="/history"
              label="交易記錄"
              className="p-2 text-gray-600 hover:bg-gray-100 rounded-full dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<History className="w-5 h-5" />}
            />
            <IconButton
              to="/settings"
              label="設定"
              className="p-2 text-gray-600 hover:bg-gray-100 rounded-full dark:text-gray-400 dark:hover:bg-gray-700"
              icon={<Settings className="w-5 h-5" />}
            />
          </div>
        </div>
      </header>

      <main className="px-4 py-4 max-w-4xl mx-auto">
        {/* Alerts */}
        {error && (
          <div className="p-3 mb-4 text-red-700 bg-red-100 rounded-lg flex items-center gap-2 dark:bg-red-900/30 dark:text-red-300">
            <AlertCircle className="w-5 h-5" />
            {error}
          </div>
        )}
        {success && (
          <div className="p-3 mb-4 text-green-700 bg-green-100 rounded-lg flex items-center gap-2 dark:bg-green-900/30 dark:text-green-300">
            <Check className="w-5 h-5" />
            {success}
          </div>
        )}

        {/* Search bar */}
        <div className="flex gap-2 mb-4">
          <FormField label="搜尋商品名稱" hideLabel className="relative flex-grow">
            {(inputProps) => (
              <>
                <Search className="absolute left-3 top-2.5 w-5 h-5 text-gray-400" aria-hidden="true" />
                <input
                  {...inputProps}
                  type="text"
                  placeholder="搜尋商品名稱..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-4 py-2 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                />
              </>
            )}
          </FormField>
          <IconButton
            label="掃描條碼"
            onClick={() => setShowScanner(true)}
            className="flex items-center gap-1 px-4 py-2 text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            icon={<Camera className="w-5 h-5" />}
          >
            <span className="hidden sm:inline">掃描</span>
          </IconButton>
        </div>

        {/* Two column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left column - Product search results */}
          <div className="space-y-3">
            <h2 className="font-semibold text-gray-900 dark:text-white">
              {searchQuery ? `搜尋結果 (${products.length})` : '點擊掃描或搜尋新增商品'}
            </h2>

            {loading ? (
              <div className="py-8 text-center text-gray-500">載入中...</div>
            ) : searchQuery ? (
              products.length === 0 ? (
                <div className="py-8 text-center text-gray-500">
                  未找到匹配的商品
                </div>
              ) : (
                <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onAddToCart={() => {
                        const result = useCartStore.getState().addToCart(product);
                        if (result.success) {
                          setSuccess(result.message);
                        } else {
                          setError(result.message);
                        }
                        setTimeout(() => {
                          setSuccess(null);
                          setError(null);
                        }, 2000);
                      }}
                    />
                  ))}
                </div>
              )
            ) : (
              <div className="py-12 text-center text-gray-400">
                <Package className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p>掃描條碼或搜尋商品名稱<br/>新增到購物車</p>
              </div>
            )}
          </div>

          {/* Right column - Cart */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900 dark:text-white">
                購物車 ({getItemCount()})
              </h2>
              {items.length > 0 && (
                <button
                  onClick={() => clearCart()}
                  className="text-sm text-red-600 hover:text-red-700"
                >
                  清空
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="py-12 text-center text-gray-400 border-2 border-dashed border-gray-200 rounded-lg dark:border-gray-700">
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

                {/* Cart total */}
                <div className="p-4 bg-white border border-gray-200 rounded-lg shadow-sm dark:bg-gray-800 dark:border-gray-700">
                  {/* Original total */}
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-lg font-medium text-gray-700 dark:text-gray-300">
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
                    <div className="flex items-center justify-between mb-4 pt-2 border-t border-gray-200 dark:border-gray-700">
                      <span className="text-lg font-medium text-gray-900 dark:text-white">
                        應收
                      </span>
                      <span className="text-2xl font-bold text-blue-600">
                        ${formatPrice(getFinalTotal())}
                      </span>
                    </div>
                  )}

                  {/* Quick discount buttons */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    {!discount ? (
                      <button
                        onClick={() => setShowDiscountModal(true)}
                        className="px-3 py-1.5 text-sm bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 dark:bg-purple-900/30 dark:text-purple-400"
                      >
                        本單折扣
                      </button>
                    ) : (
                      <button
                        onClick={clearDiscount}
                        className="px-3 py-1.5 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
                      >
                        清除折扣
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => {
                        setError(null);
                        setShowCashModal(true);
                      }}
                      className="flex items-center justify-center gap-2 py-3 text-lg font-semibold text-white bg-green-600 rounded-lg hover:bg-green-700"
                    >
                      <Banknote className="w-5 h-5" />
                      現金交易
                    </button>
                    <button
                      onClick={handleOnlinePayment}
                      className="flex items-center justify-center gap-2 py-3 text-lg font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                    >
                      <CreditCard className="w-5 h-5" />
                      線上支付
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Barcode Scanner Modal */}
      {showScanner && (
        <BarcodeScanner
          onScan={handleBarcodeScan}
          onClose={() => setShowScanner(false)}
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
