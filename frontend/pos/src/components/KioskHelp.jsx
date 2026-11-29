
import { useRef } from "react";

export default function KioskHelp() {
  const dialogRef = useRef(null);

  const topics = [
    {
      title: "How do I add products?",
      answer:
        "Browse the product catalog, select your product, and add it to your cart.",
    },
    {
      title: "How do I change or remove items?",
      answer:
        "Open your cart. Use the quantity buttons to change quantities or select Remove to remove an item.",
    },
    {
      title: "How do I complete checkout?",
      answer:
        "Open your cart, review your items and total, and select Checkout. Choose an available payment method and follow the instructions.",
    },
    {
      title: "What payment methods are available?",
      answer:
        "Available methods may include cash, credit or debit card, student voucher, and campus card.",
    },
    {
      title: "How do I pause a transaction?",
      answer:
        "Open your cart, enter your account password, and select Pause Transaction.",
    },
    {
      title: "How do I resume a transaction?",
      answer:
        "Log in to the same account, make sure your active cart is empty, enter your password, and select Resume Transaction.",
    },
    {
      title: "What if I need assistance?",
      answer:
        "Ask a nearby staff member for assistance with payment issues, product questions, or technical problems.",
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="h-12 rounded-lg bg-blue-900 px-5 text-sm font-bold text-white hover:bg-blue-800"
      >
        ? Help
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="kiosk-help-title"
        className="fixed inset-0 m-auto max-h-[85vh] w-[92%] max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl backdrop:bg-black/50"
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2
            id="kiosk-help-title"
            className="text-2xl font-bold text-blue-900"
          >
            Kiosk Help Center
          </h2>

          <button
            type="button"
            aria-label="Close help"
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg bg-slate-100 px-4 py-2 font-bold"
          >
            X
          </button>
        </div>

        <p className="mb-5 text-sm text-slate-600">
          Find answers to common self-checkout questions.
        </p>

        <div className="space-y-3">
          {topics.map((topic) => (
            <details
              key={topic.title}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
            >
              <summary className="cursor-pointer font-semibold text-blue-900">
                {topic.title}
              </summary>

              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                {topic.answer}
              </p>
            </details>
          ))}
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="mt-6 w-full rounded-lg bg-blue-900 px-5 py-3 font-bold text-white hover:bg-blue-800"
        >
          Return to Shopping
        </button>
      </dialog>
    </>
  );
}
