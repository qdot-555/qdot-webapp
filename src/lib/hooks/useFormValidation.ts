/**
 * Custom hook for form validation with real-time feedback
 * Provides field-level validation state, touched tracking, and error management
 */

import { useState, useCallback, useMemo } from "react";
import type { ValidationResult } from "@/lib/validations/form-validation";

export type ValidatorFn<T> = (value: T, allValues?: Record<string, unknown>) => ValidationResult;

export interface FieldConfig<T = string> {
  validator: ValidatorFn<T>;
  /** Validates when any of these fields change (for cross-field validation) */
  dependsOn?: string[];
}

export interface UseFormValidationOptions<T extends Record<string, unknown>> {
  initialValues: T;
  validators: Partial<Record<keyof T, FieldConfig>>;
  /** Validate on change (default: true) */
  validateOnChange?: boolean;
  /** Validate on blur (default: true) */
  validateOnBlur?: boolean;
}

export interface FieldState {
  error?: string;
  touched: boolean;
  valid: boolean;
}

export function useFormValidation<T extends Record<string, unknown>>({
  initialValues,
  validators,
  validateOnChange = true,
  validateOnBlur = true,
}: UseFormValidationOptions<T>) {
  const [values, setValues] = useState<T>(initialValues);
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});

  // Validate a single field
  const validateField = useCallback(
    (fieldName: keyof T, value: unknown, allValues?: T): ValidationResult => {
      const config = validators[fieldName];
      if (!config) return { valid: true };
      
      const result = config.validator(value as string, allValues as Record<string, unknown>);
      return result;
    },
    [validators]
  );

  // Update field value and optionally validate
  const setValue = useCallback(
    (fieldName: keyof T, value: unknown) => {
      setValues((prev) => {
        const newValues = { ...prev, [fieldName]: value };
        
        if (validateOnChange && touched[fieldName]) {
          const result = validateField(fieldName, value, newValues);
          setErrors((prevErrors) => ({
            ...prevErrors,
            [fieldName]: result.message,
          }));

          // Check for dependent field validation
          Object.entries(validators).forEach(([key, config]) => {
            if (config?.dependsOn?.includes(fieldName as string) && touched[key as keyof T]) {
              const depResult = validateField(key as keyof T, newValues[key as keyof T], newValues);
              setErrors((prevErrors) => ({
                ...prevErrors,
                [key]: depResult.message,
              }));
            }
          });
        }
        
        return newValues;
      });
    },
    [validateField, validateOnChange, touched, validators]
  );

  // Handle field blur
  const handleBlur = useCallback(
    (fieldName: keyof T) => {
      setTouched((prev) => ({ ...prev, [fieldName]: true }));
      
      if (validateOnBlur) {
        const result = validateField(fieldName, values[fieldName], values);
        setErrors((prev) => ({ ...prev, [fieldName]: result.message }));
      }
    },
    [validateField, validateOnBlur, values]
  );

  // Validate all fields at once (for form submission)
  const validateAll = useCallback((): boolean => {
    const newErrors: Partial<Record<keyof T, string>> = {};
    const newTouched: Partial<Record<keyof T, boolean>> = {};
    let isValid = true;

    Object.keys(validators).forEach((key) => {
      const fieldName = key as keyof T;
      newTouched[fieldName] = true;
      const result = validateField(fieldName, values[fieldName], values);
      if (!result.valid) {
        newErrors[fieldName] = result.message;
        isValid = false;
      }
    });

    setTouched((prev) => ({ ...prev, ...newTouched }));
    setErrors(newErrors);
    return isValid;
  }, [validators, validateField, values]);

  // Get field state for a specific field
  const getFieldState = useCallback(
    (fieldName: keyof T): FieldState => ({
      error: errors[fieldName],
      touched: !!touched[fieldName],
      valid: !errors[fieldName],
    }),
    [errors, touched]
  );

  // Get the first field with an error (for focus management)
  const firstErrorField = useMemo(() => {
    const fieldNames = Object.keys(validators) as (keyof T)[];
    return fieldNames.find((name) => errors[name] && touched[name]);
  }, [errors, touched, validators]);

  // Reset form to initial values
  const reset = useCallback(() => {
    setValues(initialValues);
    setTouched({});
    setErrors({});
  }, [initialValues]);

  // Check if form has any errors
  const hasErrors = useMemo(
    () => Object.values(errors).some((error) => !!error),
    [errors]
  );

  // Check if all required fields are touched
  const isComplete = useMemo(() => {
    return Object.keys(validators).every((key) => touched[key as keyof T]);
  }, [validators, touched]);

  return {
    values,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    validateField,
    getFieldState,
    firstErrorField,
    reset,
    hasErrors,
    isComplete,
    setValues,
    setErrors,
  };
}

