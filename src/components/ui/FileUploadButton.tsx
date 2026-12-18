import { useId, type ChangeEvent, type ReactNode } from 'react';

export interface FileUploadButtonProps {
  label: string;
  icon?: ReactNode;
  accept?: string;
  disabled?: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  className?: string;
}

export function FileUploadButton({
  label,
  icon,
  accept,
  disabled = false,
  onChange,
  className = '',
}: FileUploadButtonProps) {
  const id = useId();

  return (
    <label
      htmlFor={id}
      className={`relative inline-flex items-center gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2 dark:focus-within:ring-offset-gray-900 ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      {icon && (
        <span aria-hidden="true" className="inline-flex items-center justify-center">
          {icon}
        </span>
      )}
      <span>{label}</span>
      <input
        id={id}
        type="file"
        accept={accept}
        onChange={onChange}
        disabled={disabled}
        className="sr-only"
      />
    </label>
  );
}
