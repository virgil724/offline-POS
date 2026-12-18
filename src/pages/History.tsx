import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Download,
  Edit2,
  Minus,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  deleteTransaction,
  getAllFilteredTransactionsWithItems,
  getFilteredTransactionStats,
  getTransactionById,
  queryTransactions,
  updateTransaction,
  type TransactionQueryFilter,
  type TransactionStats,
} from '../db/transactions';
import { getProductByBarcode } from '../db/products';
import { useProductStore } from '../stores/productStore';
import type { Transaction, TransactionItem } from '../types';
import { formatDate, formatPrice } from '../utils/barcode';
import { exportTransactionsToCSV } from '../utils/csv';
import {
  formatLocalDateInput,
  getPresetDateRange,
  type DateRangePreset,
} from '../utils/dateRange';
import { IconButton } from '../components/ui/IconButton';
import { FormField } from '../components/ui/FormField';

interface TransactionWithItems extends Transaction {
  items?: TransactionItem[];
}

const PAGE_SIZE = 20;

const DATE_PRESETS: Array<{ key: DateRangePreset; label: string }> = [
  { key: 'today', label: '今日' },
  { key: 'yesterday', label: '昨日' },
  { key: 'last7', label: '近 7 天' },
  { key: 'last30', label: '近 30 天' },
  { key: 'all', label: '全部' },
  { key: 'custom', label: '自訂區間' },
];

export function History() {
  const [transactions, setTransactions] = useState<TransactionWithItems[]>([]);
  const [stats, setStats] = useState<TransactionStats>({ total: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filter state
  const [preset, setPreset] = useState<DateRangePreset>('today');
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Edit modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionWithItems | null>(null);
  const [editItems, setEditItems] = useState<TransactionItem[]>([]);
  const [newBarcode, setNewBarcode] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete confirmation state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // 頁面開著跨過午夜時，讓「今日」等區間跟著換日
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setToday((prev) => (prev.toDateString() === now.toDateString() ? prev : now));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const dateRange = useMemo(
    () => getPresetDateRange(preset, customStartDate, customEndDate, today),
    [preset, customStartDate, customEndDate, today]
  );

  const isCustomRangeInvalid = Boolean(
    preset === 'custom' &&
      customStartDate &&
      customEndDate &&
      customStartDate > customEndDate
  );

  const activeFilter = useMemo<TransactionQueryFilter>(
    () => ({
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      searchQuery: debouncedSearch || undefined,
    }),
    [dateRange.startDate, dateRange.endDate, debouncedSearch]
  );

  const loadFilteredData = useCallback(
    async (filter: TransactionQueryFilter, limitOverride?: number) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const pageSize = limitOverride ?? PAGE_SIZE;
        const [rows, rangeStats] = await Promise.all([
          queryTransactions({ ...filter, page: 1, pageSize }),
          getFilteredTransactionStats(filter),
        ]);

        if (seq !== requestSeqRef.current) return;

        setTransactions(rows);
        setStats(rangeStats);
        setPage(Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        console.error('Failed to load transactions:', err);
        setError('載入交易記錄失敗，請重試');
        setTimeout(() => setError(null), 3000);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    setExpandedId(null);
    loadFilteredData(activeFilter);
  }, [activeFilter, loadFilteredData]);

  const refreshAfterMutation = useCallback(
    async (preserveExpandedId: string | null) => {
      const seq = ++requestSeqRef.current;
      const reloadSize = Math.max(PAGE_SIZE, transactions.length);
      try {
        const [rows, rangeStats] = await Promise.all([
          queryTransactions({ ...activeFilter, page: 1, pageSize: reloadSize }),
          getFilteredTransactionStats(activeFilter),
        ]);

        if (seq !== requestSeqRef.current) return;

        let nextRows: TransactionWithItems[] = rows;
        if (preserveExpandedId && rows.some((r) => r.id === preserveExpandedId)) {
          const full = await getTransactionById(preserveExpandedId);
          if (seq !== requestSeqRef.current) return;
          if (full) {
            nextRows = rows.map((r) =>
              r.id === preserveExpandedId ? { ...r, items: full.items } : r
            );
          }
          setExpandedId(preserveExpandedId);
        } else {
          setExpandedId(null);
        }

        setTransactions(nextRows);
        setStats(rangeStats);
        setPage(Math.max(1, Math.ceil(nextRows.length / PAGE_SIZE)));
      } catch (err) {
        console.error('Failed to refresh transactions:', err);
      }
    },
    [activeFilter, transactions.length]
  );

  const handleSelectPreset = (nextPreset: DateRangePreset) => {
    if (nextPreset === 'custom') {
      if (!customStartDate && !customEndDate) {
        const today = new Date();
        const sevenDaysAgo = new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - 6
        );
        setCustomStartDate(formatLocalDateInput(sevenDaysAgo));
        setCustomEndDate(formatLocalDateInput(today));
      }
      if (preset === 'custom') {
        setShowCustomPicker((prev) => !prev);
      } else {
        setPreset('custom');
        setShowCustomPicker(true);
      }
      return;
    }

    setPreset(nextPreset);
    setShowCustomPicker(false);
  };

  const handleLoadMore = async () => {
    if (loadingMore || transactions.length >= stats.count) return;

    const seq = requestSeqRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const moreRows = await queryTransactions({
        ...activeFilter,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });

      if (seq !== requestSeqRef.current) return;

      setTransactions((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const uniqueNew = moreRows.filter((t) => !existingIds.has(t.id));
        return [...prev, ...uniqueNew];
      });
      setPage(nextPage);
    } catch (err) {
      console.error('Failed to load more transactions:', err);
      setError('載入更多記錄失敗，請重試');
      setTimeout(() => setError(null), 3000);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoadingMore(false);
      }
    }
  };

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
    } else {
      setExpandedId(id);
      const transaction = transactions.find((t) => t.id === id);
      if (transaction && !transaction.items) {
        try {
          const fullTrans = await getTransactionById(id);
          if (fullTrans) {
            setTransactions((prev) =>
              prev.map((t) =>
                t.id === id ? { ...t, items: fullTrans.items } : t
              )
            );
          }
        } catch (err) {
          console.error('Failed to load transaction items:', err);
        }
      }
    }
  };

  // Handle delete transaction
  const handleDelete = async () => {
    if (!deletingId) return;

    const deletedId = deletingId;
    try {
      await deleteTransaction(deletedId);
      await useProductStore.getState().refresh();
      setShowDeleteConfirm(false);
      setDeletingId(null);
      setSuccess('訂單已刪除');
      setTimeout(() => setSuccess(null), 3000);

      await refreshAfterMutation(expandedId === deletedId ? null : expandedId);
    } catch (err) {
      console.error('Failed to delete transaction:', err);
      setError('刪除失敗，請重試');
      setTimeout(() => setError(null), 3000);
    }
  };

  // Open edit modal
  const openEditModal = async (transaction: TransactionWithItems) => {
    let items = transaction.items;
    if (!items) {
      try {
        const fullTrans = await getTransactionById(transaction.id);
        if (fullTrans) {
          items = fullTrans.items;
          setTransactions((prev) =>
            prev.map((t) =>
              t.id === transaction.id ? { ...t, items: fullTrans.items } : t
            )
          );
        }
      } catch (err) {
        console.error('Failed to load transaction items:', err);
      }
    }

    if (items) {
      setEditingTransaction(transaction);
      setEditItems([...items]);
      setShowEditModal(true);
    }
  };

  // Update item quantity in edit mode
  const updateEditItemQuantity = (index: number, delta: number) => {
    setEditItems((prev) => {
      const newItems = [...prev];
      const newQuantity = newItems[index].quantity + delta;
      if (newQuantity <= 0) {
        newItems.splice(index, 1);
      } else {
        newItems[index] = { ...newItems[index], quantity: newQuantity };
      }
      return newItems;
    });
  };

  // Add new item by barcode
  const addItemByBarcode = async () => {
    if (!newBarcode.trim()) return;

    try {
      const product = await getProductByBarcode(newBarcode.trim());
      if (!product) {
        setError('未找到該條碼的商品');
        setTimeout(() => setError(null), 3000);
        return;
      }

      const existingIndex = editItems.findIndex((item) => item.productId === product.id);
      if (existingIndex >= 0) {
        updateEditItemQuantity(existingIndex, 1);
      } else {
        setEditItems((prev) => [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: 1,
          },
        ]);
      }
      setNewBarcode('');
      setSuccess('商品已加入');
      setTimeout(() => setSuccess(null), 2000);
    } catch (err) {
      console.error('Failed to add item:', err);
      setError('添加商品失敗');
      setTimeout(() => setError(null), 3000);
    }
  };

  // Calculate edit subtotal and net total (preserving existing discount)
  const calculateEditSubtotal = () => {
    return editItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  };

  const calculateEditNetTotal = () => {
    const subtotal = calculateEditSubtotal();
    const discountAmount = editingTransaction?.discountAmount ?? 0;
    return discountAmount > 0 ? Math.max(0, subtotal - discountAmount) : subtotal;
  };

  // Save edited transaction
  const saveEdit = async () => {
    if (!editingTransaction || editItems.length === 0) return;

    setSaving(true);
    try {
      const subtotal = calculateEditSubtotal();
      const hasDiscount = (editingTransaction.discountAmount ?? 0) > 0;
      const discountAmount = hasDiscount ? editingTransaction.discountAmount : undefined;
      const discountLabel = hasDiscount ? editingTransaction.discountLabel : undefined;
      const originalTotal =
        hasDiscount || editingTransaction.originalTotal !== undefined
          ? subtotal
          : undefined;
      const netTotal = hasDiscount ? Math.max(0, subtotal - (discountAmount ?? 0)) : subtotal;

      const editedId = editingTransaction.id;

      await updateTransaction({
        ...editingTransaction,
        items: editItems,
        total: netTotal,
        originalTotal,
        discountAmount,
        discountLabel,
      });
      await useProductStore.getState().refresh();

      setShowEditModal(false);
      setEditingTransaction(null);
      setEditItems([]);
      setNewBarcode('');
      setSuccess('訂單已更新');
      setTimeout(() => setSuccess(null), 3000);

      await refreshAfterMutation(editedId);
    } catch (err) {
      console.error('Failed to update transaction:', err);
      setError('更新失敗，請重試');
      setTimeout(() => setError(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  // Handle export to CSV for ALL matching transactions across all pages
  const handleExportCSV = async () => {
    if (exporting || stats.count === 0) return;

    setExporting(true);
    try {
      const fullTransactions = await getAllFilteredTransactionsWithItems(activeFilter);
      if (fullTransactions.length === 0) {
        setError('目前篩選條件沒有可導出的交易');
        setTimeout(() => setError(null), 3000);
        return;
      }
      const filename = `訂單記錄_${dateRange.filenameSuffix}.csv`;
      exportTransactionsToCSV(fullTransactions, filename);
    } catch (err) {
      console.error('Failed to export:', err);
      setError('匯出失敗，請重試');
      setTimeout(() => setError(null), 3000);
    } finally {
      setExporting(false);
    }
  };

  const isDefaultTodayView = preset === 'today' && !debouncedSearch;
  const remainingCount = Math.max(0, stats.count - transactions.length);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm dark:bg-gray-800 dark:border-gray-700">
        <div className="flex items-center gap-3 px-4 h-14 max-w-4xl mx-auto">
          <IconButton
            to="/"
            label="返回銷售開單"
            className="w-11 h-11 -ml-2 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg dark:text-gray-400 dark:hover:bg-gray-700"
            icon={<ArrowLeft className="w-5 h-5" />}
          />
          <div className="flex items-center gap-2">
            <Receipt className="w-6 h-6 text-blue-600" />
            <h1 className="text-lg font-bold text-gray-900 dark:text-white">
              交易記錄
            </h1>
          </div>
        </div>
      </header>

      <main className="px-4 py-4 max-w-4xl mx-auto space-y-4">
        {/* Alerts */}
        {error && (
          <div className="p-3 text-sm text-red-700 bg-red-100 rounded-lg flex items-center gap-2 dark:bg-red-900/30 dark:text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="p-3 text-sm text-green-700 bg-green-100 rounded-lg flex items-center gap-2 dark:bg-green-900/30 dark:text-green-300">
            <Check className="w-5 h-5 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Search & Date-Range Filters */}
        <section className="space-y-3">
          {/* Search Bar */}
          <div className="relative w-full">
            <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="搜尋訂單號或商品名稱..."
              aria-label="搜尋訂單號或商品名稱"
              className="w-full h-11 pl-10 pr-10 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:bg-gray-800 dark:border-gray-700 dark:text-white dark:placeholder:text-gray-500 dark:focus:ring-blue-900/40"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="清除搜尋"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="w-9 h-9 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Preset Pills */}
          <div
            className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
            role="tablist"
            aria-label="日期區間篩選"
          >
            {DATE_PRESETS.map((item) => {
              const isActive = preset === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectPreset(item.key)}
                  className={`shrink-0 h-11 px-4 rounded-full text-sm font-semibold transition-colors touch-manipulation ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Collapsible Custom Date Range Picker */}
          {preset === 'custom' && showCustomPicker && (
            <div className="p-3 bg-white border border-gray-200 rounded-xl dark:bg-gray-800 dark:border-gray-700 space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="history-custom-start"
                    className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1"
                  >
                    開始日期
                  </label>
                  <input
                    id="history-custom-start"
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="history-custom-end"
                    className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1"
                  >
                    結束日期
                  </label>
                  <input
                    id="history-custom-end"
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                  />
                </div>
              </div>
              {isCustomRangeInvalid && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  開始日期不可晚於結束日期
                </p>
              )}
            </div>
          )}
        </section>

        {/* Summary Cards */}
        <section className="grid grid-cols-2 gap-3">
          <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-xs dark:bg-gray-800 dark:border-gray-700">
            <div className="flex items-center gap-1.5 mb-1 text-gray-600 dark:text-gray-400">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-medium">
                {isDefaultTodayView ? '今日營收' : '區間營收'}
              </span>
            </div>
            <p className="text-2xl font-bold text-blue-600 tabular-nums">
              ${formatPrice(stats.total)}
            </p>
          </div>
          <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-xs dark:bg-gray-800 dark:border-gray-700">
            <div className="flex items-center gap-1.5 mb-1 text-gray-600 dark:text-gray-400">
              <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span className="text-xs font-medium">
                {isDefaultTodayView ? '今日訂單' : '區間訂單'}
              </span>
            </div>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {stats.count}
            </p>
          </div>
        </section>

        {/* Transactions List Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              {stats.count > 0
                ? `交易記錄 (已顯示 ${transactions.length} / ${stats.count} 筆)`
                : '交易記錄 (0 筆)'}
            </h2>

            {stats.count > 0 && (
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={exporting}
                className="shrink-0 h-11 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 dark:focus:ring-offset-gray-900 disabled:opacity-50 disabled:cursor-not-allowed touch-manipulation"
              >
                <Download className="w-4 h-4" />
                <span>{exporting ? '匯出中...' : '導出 CSV'}</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="py-12 text-center text-gray-500">載入中...</div>
          ) : transactions.length === 0 ? (
            <div className="py-12 text-center text-gray-500 bg-white border border-gray-200 rounded-xl dark:bg-gray-800 dark:border-gray-700">
              {debouncedSearch
                ? '找不到符合搜尋條件的交易記錄'
                : isDefaultTodayView
                  ? '今日暫無交易記錄'
                  : '此區間暫無交易記錄'}
            </div>
          ) : (
            <div className="space-y-3">
              {transactions.map((transaction) => {
                const isExpanded = expandedId === transaction.id;
                const detailsId = `transaction-details-${transaction.id}`;
                return (
                <article
                  key={transaction.id}
                  className="bg-white border border-gray-200 rounded-xl shadow-xs dark:bg-gray-800 dark:border-gray-700 overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={detailsId}
                    className="w-full p-4 flex items-start justify-between text-left hover:bg-gray-50 dark:hover:bg-gray-700/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 transition-colors"
                    onClick={() => toggleExpand(transaction.id)}
                  >
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                        {formatDate(transaction.createdAt)}
                      </span>
                      <span className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">
                        訂單號: {transaction.id.slice(0, 8)}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-base font-bold text-blue-600 tabular-nums">
                        ${formatPrice(transaction.total)}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {transaction.items
                          ? `${transaction.items.length} 件商品`
                          : '點擊檢視詳情'}
                      </span>
                    </div>
                  </button>

                  {/* Expanded details */}
                  {isExpanded && transaction.items && (
                    <div
                      id={detailsId}
                      className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 p-4 space-y-3"
                    >
                      <div className="space-y-2">
                        <h4 className="text-xs font-medium text-gray-500 dark:text-gray-400">
                          商品明細
                        </h4>
                        {transaction.items.map((item, index) => (
                          <div
                            key={`${item.productId}-${index}`}
                            className="flex items-center justify-between text-sm"
                          >
                            <span className="text-gray-900 dark:text-white">
                              {item.name} x{item.quantity}
                            </span>
                            <span className="text-gray-700 dark:text-gray-300 tabular-nums">
                              ${formatPrice(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {(transaction.discountAmount ?? 0) > 0 && (
                        <div className="flex items-center justify-between text-sm text-emerald-700 dark:text-emerald-400">
                          <span>{transaction.discountLabel || '折扣'}</span>
                          <span className="tabular-nums">
                            -${formatPrice(transaction.discountAmount!)}
                          </span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white">
                          合計
                        </span>
                        <span className="text-base font-bold text-blue-600 tabular-nums">
                          ${formatPrice(transaction.total)}
                        </span>
                      </div>

                      {/* Action buttons */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(transaction);
                          }}
                          className="h-11 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors touch-manipulation"
                        >
                          <Edit2 className="w-4 h-4" />
                          <span>修改</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingId(transaction.id);
                            setShowDeleteConfirm(true);
                          }}
                          className="h-11 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors touch-manipulation"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>刪除</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
                );
              })}
            </div>
          )}

          {/* Load More Control */}
          {!loading && remainingCount > 0 && (
            <div className="pt-1 pb-4">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="w-full h-11 rounded-lg bg-white border border-gray-200 text-sm font-semibold text-gray-900 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-white dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors touch-manipulation"
              >
                {loadingMore ? '載入中...' : `載入更多 (尚餘 ${remainingCount} 筆)`}
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm p-6 bg-white rounded-xl shadow-xl dark:bg-gray-800">
            <h2 className="mb-3 text-lg font-bold text-gray-900 dark:text-white">
              確認刪除
            </h2>
            <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">
              確定要刪除此訂單嗎？刪除後將恢復商品庫存。
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeletingId(null);
                }}
                className="flex-1 h-11 px-4 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="flex-1 h-11 px-4 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                確認刪除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Transaction Modal */}
      {showEditModal && editingTransaction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md p-6 bg-white rounded-xl shadow-xl dark:bg-gray-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                修改訂單
              </h2>
              <IconButton
                label="關閉修改訂單視窗"
                onClick={() => {
                  setShowEditModal(false);
                  setEditingTransaction(null);
                  setEditItems([]);
                  setNewBarcode('');
                }}
                className="p-1 text-gray-500 hover:text-gray-700 dark:text-gray-400"
                icon={<X className="w-6 h-6" />}
              />
            </div>

            {/* Add item by barcode */}
            <FormField label="掃描條碼新增商品" className="mb-4">
              {(inputProps) => (
                <div className="flex gap-2">
                  <input
                    {...inputProps}
                    type="text"
                    value={newBarcode}
                    onChange={(e) => setNewBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        addItemByBarcode();
                      }
                    }}
                    placeholder="輸入條碼..."
                    className="flex-1 h-11 px-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                  />
                  <IconButton
                    label="加入條碼商品"
                    onClick={addItemByBarcode}
                    className="h-11 px-4 text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                    icon={<Plus className="w-5 h-5" />}
                  />
                </div>
              )}
            </FormField>

            {/* Items list */}
            <div className="mb-4">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                商品明細
              </h3>
              {editItems.length === 0 ? (
                <p className="text-gray-500 text-center py-4">
                  沒有商品，請掃描條碼新增
                </p>
              ) : (
                <div className="space-y-2">
                  {editItems.map((item, index) => (
                    <div
                      key={`${item.productId}-${index}`}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg dark:bg-gray-900"
                    >
                      <div className="flex-grow">
                        <p className="text-sm font-medium text-gray-900 dark:text-white">
                          {item.name}
                        </p>
                        <p className="text-xs text-gray-500 tabular-nums">
                          ${formatPrice(item.price)} / 件
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <IconButton
                          label={`減少 ${item.name} 數量`}
                          onClick={() => updateEditItemQuantity(index, -1)}
                          className="w-8 h-8 flex items-center justify-center text-gray-600 bg-gray-200 rounded hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300"
                          icon={<Minus className="w-4 h-4" />}
                        />
                        <span className="w-8 text-center text-sm font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <IconButton
                          label={`增加 ${item.name} 數量`}
                          onClick={() => updateEditItemQuantity(index, 1)}
                          className="w-8 h-8 flex items-center justify-center text-gray-600 bg-gray-200 rounded hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300"
                          icon={<Plus className="w-4 h-4" />}
                        />
                      </div>
                      <div className="ml-3 text-right min-w-[60px]">
                        <p className="text-sm font-medium text-gray-900 dark:text-white tabular-nums">
                          ${formatPrice(item.price * item.quantity)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Total */}
            <div className="p-4 bg-blue-50 rounded-lg dark:bg-blue-900/20 mb-4 space-y-1.5">
              {(editingTransaction.discountAmount ?? 0) > 0 && (
                <>
                  <div className="flex justify-between items-center text-sm text-gray-600 dark:text-gray-400">
                    <span>商品小計</span>
                    <span className="tabular-nums">
                      ${formatPrice(calculateEditSubtotal())}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm text-emerald-700 dark:text-emerald-400">
                    <span>{editingTransaction.discountLabel || '折扣'}</span>
                    <span className="tabular-nums">
                      -${formatPrice(editingTransaction.discountAmount!)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between items-center">
                <span className="text-gray-700 dark:text-gray-300 font-medium">
                  訂單總計
                </span>
                <span className="text-2xl font-bold text-blue-600 tabular-nums">
                  ${formatPrice(calculateEditNetTotal())}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowEditModal(false);
                  setEditingTransaction(null);
                  setEditItems([]);
                  setNewBarcode('');
                }}
                className="flex-1 h-11 px-4 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveEdit}
                disabled={editItems.length === 0 || saving}
                className="flex-1 h-11 px-4 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? '儲存中...' : '儲存修改'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
