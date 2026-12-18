import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface FormFieldInputProps {
  id: string;
  'aria-describedby'?: string;
  'aria-required'?: true;
}

interface FormFieldBaseProps {
  label: string;
  hideLabel?: boolean;
  required?: boolean;
  helpText?: string;
  className?: string;
  labelClassName?: string;
  helpTextClassName?: string;
}

type FormFieldWithChildrenProps = FormFieldBaseProps & {
  children: (inputProps: FormFieldInputProps) => ReactNode;
};

type FormFieldWithInputProps = FormFieldBaseProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className' | 'required'> & {
    children?: undefined;
    inputClassName?: string;
  };

export type FormFieldProps = FormFieldWithChildrenProps | FormFieldWithInputProps;

export function FormField(props: FormFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;

  const {
    label,
    hideLabel = false,
    required = false,
    helpText,
    className,
    labelClassName = 'block mb-2 text-sm font-medium text-gray-700 dark:text-gray-300',
    helpTextClassName = 'mt-1 text-xs text-gray-500',
  } = props;

  const sharedInputProps: FormFieldInputProps = {
    id,
    'aria-describedby': helpText ? helpId : undefined,
    'aria-required': required ? true : undefined,
  };

  const labelElement = (
    <label htmlFor={id} className={hideLabel ? 'sr-only' : labelClassName}>
      {label}
      {required && !hideLabel && (
        <>
          {' '}
          <span className="text-red-500" aria-hidden="true">
            *
          </span>
        </>
      )}
    </label>
  );

  if (typeof props.children === 'function') {
    return (
      <div className={className}>
        {labelElement}
        {props.children(sharedInputProps)}
        {helpText && (
          <p id={helpId} className={helpTextClassName}>
            {helpText}
          </p>
        )}
      </div>
    );
  }

  const {
    label: _label,
    hideLabel: _hideLabel,
    required: _required,
    helpText: _helpText,
    className: _className,
    labelClassName: _labelClassName,
    helpTextClassName: _helpTextClassName,
    inputClassName,
    children: _children,
    ...inputAttributes
  } = props;

  void _label;
  void _hideLabel;
  void _required;
  void _helpText;
  void _className;
  void _labelClassName;
  void _helpTextClassName;
  void _children;

  return (
    <div className={className}>
      {labelElement}
      <input {...sharedInputProps} {...inputAttributes} className={inputClassName} />
      {helpText && (
        <p id={helpId} className={helpTextClassName}>
          {helpText}
        </p>
      )}
    </div>
  );
}
