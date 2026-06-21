import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export type PasswordRules = {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
};

export const passwordRules: PasswordRules = {
  minLength: false,
  hasUpper: false,
  hasLower: false,
  hasNumber: false,
};

export const evaluatePassword = (value: string): PasswordRules => {
  return {
    minLength: value.length >= 8,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
  };
};

export const passwordRulesMet = (rules: PasswordRules): boolean => {
  return rules.minLength && rules.hasUpper && rules.hasLower && rules.hasNumber;
};

export const strongPasswordValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = (control.value ?? '') as string;
  if (!value) return null;

  const rules = evaluatePassword(value);
  return passwordRulesMet(rules) ? null : { strongPassword: true };
};

export const matchFieldValidator = (otherField: string): ValidatorFn => {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.parent) return null;
    const other = control.parent.get(otherField);
    if (!other) return null;
    if ((other.value ?? '') !== (control.value ?? '')) {
      return { mismatch: true };
    }
    return null;
  };
};
