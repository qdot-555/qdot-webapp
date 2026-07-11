"use client";

import type { ComponentProps } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";

type ButtonProps = ComponentProps<typeof Button>;

export interface MutationButtonProps extends Omit<ButtonProps, "loading"> {
  /** React Query mutation — uses isPending when provided. */
  mutation?: Pick<UseMutationResult<unknown, unknown, unknown, unknown>, "isPending">;
  /** Imperative / RHF busy flag when not using mutation. */
  isPending?: boolean;
  loadingText?: string;
}

/**
 * Thin Button wrapper that always wires loading + aria-busy from a mutation or flag.
 */
export function MutationButton({
  mutation,
  isPending,
  loadingText,
  disabled,
  children,
  ...props
}: MutationButtonProps) {
  const loading = Boolean(mutation?.isPending ?? isPending);

  return (
    <Button loading={loading} loadingText={loadingText} disabled={disabled || loading} {...props}>
      {children}
    </Button>
  );
}
