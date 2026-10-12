"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type ToastVariant = "success" | "error" | "info";

type ToastItem = {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
};

type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
};

type ConfirmOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive";
};

type ConfirmState = ConfirmOptions & {
  open: boolean;
};

type FeedbackContextValue = {
  toast: (input: ToastInput) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const toastStyles: Record<ToastVariant, { wrapper: string; icon: typeof CheckCircle2 }> = {
  success: {
    wrapper: "border-emerald-500/30 bg-emerald-500/10 text-foreground",
    icon: CheckCircle2,
  },
  error: {
    wrapper: "border-destructive/40 bg-destructive/10 text-foreground",
    icon: XCircle,
  },
  info: {
    wrapper: "border-sky-500/30 bg-sky-500/10 text-foreground",
    icon: Info,
  },
};

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [portalReady, setPortalReady] = useState(false);
  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);
  const toastIdRef = useRef(1);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant = "info" }: ToastInput) => {
      const id = toastIdRef.current++;
      setToasts((current) => [...current, { id, title, description, variant }]);

      window.setTimeout(() => {
        dismissToast(id);
      }, 4000);
    },
    [dismissToast],
  );

  const closeConfirm = useCallback((value: boolean) => {
    confirmResolverRef.current?.(value);
    confirmResolverRef.current = null;
    setConfirmState(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    setConfirmState({ open: true, ...options });
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
    });
  }, []);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {portalReady
        ? createPortal(
            <>
              <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-3">
                {toasts.map((item) => {
                  const style = toastStyles[item.variant];
                  const Icon = style.icon;

                  return (
                    <div key={item.id} className={cn("pointer-events-auto rounded-xl border px-4 py-3 shadow-lg backdrop-blur-sm", "bg-card/95 text-card-foreground", style.wrapper)}>
                      <div className="flex items-start gap-3">
                        <Icon className="mt-0.5 size-4 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold">{item.title}</div>
                          {item.description ? <div className="mt-1 text-sm text-muted-foreground">{item.description}</div> : null}
                        </div>
                        <button type="button" className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" onClick={() => dismissToast(item.id)} aria-label="Dismiss notification">
                          <X className="size-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {confirmState?.open ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
                  <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
                    <div className="flex items-start gap-3">
                      <div className="rounded-full bg-destructive/10 p-2 text-destructive">
                        <AlertTriangle className="size-5" />
                      </div>
                      <div className="flex-1">
                        <div className="text-lg font-semibold text-foreground">{confirmState.title}</div>
                        <div className="mt-2 text-sm text-muted-foreground">{confirmState.description}</div>
                      </div>
                    </div>
                    <div className="mt-6 flex justify-end gap-2">
                      <Button type="button" variant="outline" onClick={() => closeConfirm(false)}>
                        {confirmState.cancelLabel ?? "Cancel"}
                      </Button>
                      <Button type="button" variant={confirmState.variant === "destructive" ? "destructive" : "default"} onClick={() => closeConfirm(true)}>
                        {confirmState.confirmLabel ?? "Confirm"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}
            </>,
            document.body,
          )
        : null}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const context = useContext(FeedbackContext);

  if (!context) {
    throw new Error("useFeedback must be used within a FeedbackProvider");
  }

  return context;
}
