import { AlertCircle, AlertTriangle, Check } from 'lucide-react';

export interface StatusBannerProps {
  message: string | null;
  variant: 'error' | 'success' | 'info';
  icon?: 'alert-circle' | 'alert-triangle' | 'check';
  dark?: boolean;
  className?: string;
  testId?: string;
}

const VARIANT_CLASSES: Record<StatusBannerProps['variant'], string> = {
  error:
    'p-3 text-red-700 bg-red-100 rounded-lg flex items-center gap-2 dark:bg-red-900/30 dark:text-red-300',
  success:
    'p-3 text-green-700 bg-green-100 rounded-lg flex items-center gap-2 dark:bg-green-900/30 dark:text-green-300',
  info:
    'p-3 text-blue-700 bg-blue-100 rounded-lg flex items-center gap-2 dark:bg-blue-900/30 dark:text-blue-300',
};

const DARK_VARIANT_CLASSES: Record<StatusBannerProps['variant'], string> = {
  error:
    'p-4 text-sm text-red-200 bg-red-900/50 border border-red-700 rounded-lg flex items-center justify-center gap-2',
  success:
    'p-4 text-sm text-green-200 bg-green-900/50 border border-green-700 rounded-lg flex items-center justify-center gap-2',
  info:
    'p-4 text-sm text-blue-200 bg-blue-900/50 border border-blue-700 rounded-lg flex items-center justify-center gap-2',
};

export function StatusBanner({
  message,
  variant,
  icon,
  dark = false,
  className = '',
  testId,
}: StatusBannerProps) {
  const isError = variant === 'error';
  const role = isError ? 'alert' : 'status';
  const ariaLive = isError ? 'assertive' : 'polite';

  const resolvedIcon =
    icon ??
    (variant === 'error'
      ? 'alert-circle'
      : variant === 'success'
        ? 'check'
        : 'alert-circle');

  const renderIcon = () => {
    switch (resolvedIcon) {
      case 'alert-triangle':
        return <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />;
      case 'check':
        return <Check className="w-5 h-5 shrink-0" aria-hidden="true" />;
      case 'alert-circle':
      default:
        return <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />;
    }
  };

  const baseClassName = dark
    ? DARK_VARIANT_CLASSES[variant]
    : VARIANT_CLASSES[variant];

  return (
    <div
      role={role}
      aria-live={ariaLive}
      aria-atomic="true"
      data-testid={message ? testId : undefined}
      className={message ? `${baseClassName} ${className}`.trim() : undefined}
    >
      {message && (
        <>
          {renderIcon()}
          <span>{message}</span>
        </>
      )}
    </div>
  );
}
