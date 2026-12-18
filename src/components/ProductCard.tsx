import { Package, QrCode, Trash2 } from 'lucide-react';
import type { Product } from '../types';
import { formatPrice } from '../utils/barcode';
import { IconButton } from './ui/IconButton';

interface ProductCardProps {
  product: Product;
  onClick?: () => void;
  onAddToCart?: () => void;
  onDelete?: () => void;
  variant?: 'list' | 'grid';
  cartQuantity?: number;
}

export function ProductCard({
  product,
  onClick,
  onAddToCart,
  onDelete,
  variant = 'list',
  cartQuantity = 0,
}: ProductCardProps) {
  if (variant === 'grid') {
    const isOutOfStock = product.stock <= 0;
    const inCart = cartQuantity > 0;

    return (
      <button
        type="button"
        onClick={onAddToCart ?? onClick}
        disabled={isOutOfStock}
        data-testid={`product-tile-${product.id}`}
        className={`relative text-left bg-white dark:bg-gray-800 rounded-xl p-2.5 shadow-sm transition-all duration-150 flex flex-col touch-manipulation select-none ${
          inCart
            ? 'border-2 border-blue-600 dark:border-blue-500'
            : 'border border-gray-200 dark:border-gray-700'
        } ${
          isOutOfStock
            ? 'opacity-60 cursor-not-allowed'
            : 'cursor-pointer hover:border-blue-400 active:scale-95'
        }`}
      >
        {/* In-cart quantity badge */}
        {inCart && (
          <span
            data-testid={`cart-badge-${product.id}`}
            className="absolute -top-2 -right-2 min-w-[24px] h-6 px-1.5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shadow-sm z-10"
          >
            {cartQuantity}
          </span>
        )}

        {/* Product thumbnail or placeholder */}
        <div className="w-full aspect-square rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-700/60 mb-2 flex items-center justify-center">
          {product.image ? (
            <img
              src={product.image}
              alt={product.name}
              className={`w-full h-full object-cover ${isOutOfStock ? 'grayscale-[30%]' : ''}`}
            />
          ) : (
            <Package className="w-9 h-9 text-gray-400 dark:text-gray-500" />
          )}
        </div>

        {/* Name */}
        <div className="text-sm font-semibold text-gray-900 dark:text-white truncate w-full">
          {product.name}
        </div>

        {/* Price and remaining stock */}
        <div className="flex items-baseline justify-between gap-1 mt-1 w-full">
          <span className="text-base font-bold text-blue-600 dark:text-blue-400">
            ${formatPrice(product.price)}
          </span>
          <span
            className={`text-xs whitespace-nowrap ${
              isOutOfStock
                ? 'text-red-600 dark:text-red-400 font-semibold'
                : 'text-emerald-700 dark:text-emerald-400 font-medium'
            }`}
          >
            庫存: {product.stock}
          </span>
        </div>
      </button>
    );
  }

  return (
    <div
      className="flex gap-3 p-3 bg-white border border-gray-200 rounded-lg shadow-sm dark:bg-gray-800 dark:border-gray-700"
    >
      {/* Image and info */}
      <div className="relative flex gap-3 flex-grow min-w-0">
        {/* Image */}
        <div className="flex-shrink-0 w-20 h-20 overflow-hidden bg-gray-100 rounded-md">
          {product.image ? (
            <img
              src={product.image}
              alt={product.name}
              className="object-cover w-full h-full"
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full">
              <Package className="w-8 h-8 text-gray-400" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex flex-col flex-grow min-w-0">
          <h3 className="font-medium text-gray-900 truncate dark:text-white">
            {onClick ? (
              <button
                type="button"
                onClick={onClick}
                className="w-full text-left truncate cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded after:content-[''] after:absolute after:inset-0"
              >
                {product.name}
              </button>
            ) : (
              product.name
            )}
          </h3>

          <div className="flex items-center gap-1 mt-1 text-sm text-gray-500">
            <QrCode className="w-3 h-3" aria-hidden="true" />
            <span>{product.barcode}</span>
          </div>

          <div className="flex items-center justify-between mt-auto">
            <span className="text-lg font-bold text-blue-600">
              ${formatPrice(product.price)}
            </span>
            <span className={`text-sm ${product.stock > 0 ? 'text-gray-500' : 'text-red-500'}`}>
              庫存: {product.stock}
            </span>
          </div>
        </div>
      </div>

      {/* Buttons */}
      <div className="flex flex-col justify-between items-end gap-2">
        {onDelete && (
          <IconButton
            label={`刪除 ${product.name}`}
            onClick={onDelete}
            className="p-2 text-red-500 rounded-md hover:bg-red-50 dark:hover:bg-red-900/20"
            icon={<Trash2 className="w-5 h-5" />}
          />
        )}

        {onAddToCart && (
          <button
            type="button"
            onClick={onAddToCart}
            disabled={product.stock <= 0}
            className="px-3 py-1 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            新增
          </button>
        )}
      </div>
    </div>
  );
}
