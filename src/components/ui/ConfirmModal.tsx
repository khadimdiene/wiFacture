"use client";

import * as React from "react";
import { AlertTriangle, Info, Trash2 } from "lucide-react";

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "info";
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  variant = "danger",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!isOpen) return null;

  const colors = {
    danger: { bg: "bg-red-100 ring-8 ring-red-50", text: "text-red-600", btn: "bg-red-600 hover:bg-red-700 text-white", Icon: Trash2 },
    warning: { bg: "bg-amber-100 ring-8 ring-amber-50", text: "text-amber-700", btn: "bg-amber-500 hover:bg-amber-600 text-white", Icon: AlertTriangle },
    info: { bg: "bg-sky-100 ring-8 ring-sky-50", text: "text-sky-700", btn: "bg-sky-700 hover:bg-sky-800 text-white", Icon: Info },
  }[variant];

  return (
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-ink/50" onClick={onCancel} />
      <div className="pb-safe relative z-[201] w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 sm:m-4">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className={`w-14 h-14 rounded-full ${colors.bg} ${colors.text} flex items-center justify-center`}>
            {React.createElement(colors.Icon, { className: "h-7 w-7", "aria-hidden": true })}
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
            <p className="text-sm text-gray-500 mt-2 leading-relaxed">{message}</p>
          </div>
          <div className="flex flex-col-reverse sm:flex-row w-full gap-2 mt-2">
            <button
              onClick={onCancel}
              className="flex-1 px-4 py-3 text-sm font-semibold text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50 transition-all duration-200 active:scale-[0.98]"
            >
              {cancelLabel}
            </button>
            <button
              onClick={onConfirm}
              className={`flex-1 px-4 py-3 text-sm font-semibold rounded-xl transition-all duration-200 active:scale-[0.98] ${colors.btn}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
