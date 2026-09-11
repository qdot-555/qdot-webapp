"use client";

import { useState } from "react";
import {
  Banknote,
  CreditCard,
  Landmark,
  Lock,
  Smartphone,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  BANKS,
  EMPTY_PAYMENT,
  PAYMENT_OPTIONS,
  UPI_APPS,
  cardBrand,
  cardDigits,
  cardProblems,
  formatCardNumber,
  isUpiId,
  paymentChoice,
  type PaymentChoice,
  type PaymentDraft,
  type PaymentMethod,
} from "../payment";

/** The icon beside each method, so the list is scannable rather than four lines. */
const ICONS: Record<PaymentMethod, typeof Smartphone> = {
  upi: Smartphone,
  card: CreditCard,
  netbanking: Landmark,
  cod: Banknote,
};

/** A UPI app's mark: its initial in its own brand colour, drawn not fetched. */
const APP_TINTS: Record<string, string> = {
  phonepe: "bg-[#5f259f] text-white",
  gpay: "bg-white text-[#1a73e8] ring-1 ring-border",
  paytm: "bg-[#00baf2] text-white",
  bhim: "bg-[#f26522] text-white",
  amazonpay: "bg-[#232f3e] text-white",
  other: "bg-muted text-muted-foreground",
};

function AppMark({ id, label }: { id: string; label: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-extrabold",
        APP_TINTS[id] ?? "bg-muted text-muted-foreground"
      )}
    >
      {label.slice(0, 1)}
    </span>
  );
}

/** One row of a radio list, drawn the same whether it is a method or an app. */
function Choice({
  name,
  id,
  checked,
  onChoose,
  children,
}: {
  name: string;
  id: string;
  checked: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          "flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors",
          checked ? "border-primary bg-primary/5" : "hover:bg-muted/40"
        )}
      >
        <input
          type="radio"
          name={name}
          id={id}
          checked={checked}
          onChange={onChoose}
          className="h-4 w-4 shrink-0 accent-[var(--primary)]"
        />
        {children}
      </label>
    </li>
  );
}

/** A field with its own message, so a wrong box says what is wrong about it. */
function Field({
  id,
  label,
  problem,
  show,
  children,
}: {
  id: string;
  label: string;
  problem?: string;
  show: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
      {show && problem && (
        <p className="text-xs font-medium text-destructive">{problem}</p>
      )}
    </div>
  );
}

interface PaymentMethodsProps {
  /**
   * Called whenever the choice changes, with null while it is unfinished — which
   * is what keeps "Place order" disabled until the buyer has actually said how
   * they intend to pay.
   */
  onChange: (choice: PaymentChoice | null) => void;
}

/**
 * How the buyer wants to pay, asked the way every Indian shop asks it: the four
 * methods, and then the one question each of them actually needs — which UPI app,
 * which card, which bank.
 *
 * Nothing is charged and no gateway is called. The card boxes exist because a
 * buyer who picks "Card" expects to be asked, and because being asked is what
 * makes the choice specific enough to be worth recording — but only the brand and
 * the last four digits ever leave this component. The number, the name and the CVV
 * live in this component's state and go when the page does; they are never stored,
 * never put on the order and never sent anywhere. The panel says so where the
 * buyer can read it before typing.
 */
export default function PaymentMethods({ onChange }: PaymentMethodsProps) {
  const [draft, setDraft] = useState<PaymentDraft>(EMPTY_PAYMENT);
  /** Card messages stay quiet until a box has been used and left alone. */
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  /**
   * One way in, so every change reports the choice it results in. Done here in the
   * handler rather than in an effect: the new value is already known, and an effect
   * would only tell the parent the same thing a render later.
   */
  function update(next: Partial<PaymentDraft>) {
    const merged = { ...draft, ...next };
    setDraft(merged);
    onChange(paymentChoice(merged));
  }

  const setCard = (next: Partial<PaymentDraft["card"]>) =>
    update({ card: { ...draft.card, ...next } });

  const problems = cardProblems(draft.card);
  const brand = cardBrand(draft.card.number);
  const upiIdWrong = draft.upiId.trim().length > 0 && !isUpiId(draft.upiId);

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="sr-only">Payment method</legend>
        <ul className="space-y-2">
          {PAYMENT_OPTIONS.map((option) => {
            const Icon = ICONS[option.value];
            const chosen = draft.method === option.value;
            return (
              <li key={option.value}>
                <Choice
                  name="payment-method"
                  id={`payment-${option.value}`}
                  checked={chosen}
                  onChoose={() => update({ method: option.value })}
                >
                  <Icon
                    className="h-5 w-5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {option.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {option.hint}
                    </span>
                  </span>
                </Choice>

                {/* The follow-up question, under the method it belongs to, so the
                    answer is beside what it answers. */}
                {chosen && option.value === "upi" && (
                  <div className="mt-2 ml-4 space-y-2 border-l pl-4">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Which app will you pay from?
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {UPI_APPS.map((app) => (
                        <Choice
                          key={app.id}
                          name="upi-app"
                          id={`upi-${app.id}`}
                          checked={draft.upiApp === app.id}
                          onChoose={() => update({ upiApp: app.id })}
                        >
                          <AppMark id={app.id} label={app.label} />
                          <span className="text-sm font-medium">{app.label}</span>
                        </Choice>
                      ))}
                      <Choice
                        name="upi-app"
                        id="upi-id-choice"
                        checked={draft.upiApp === "id"}
                        onChoose={() => update({ upiApp: "id" })}
                      >
                        <AppMark id="other" label="@" />
                        <span className="text-sm font-medium">
                          Use a UPI ID instead
                        </span>
                      </Choice>
                    </ul>

                    {draft.upiApp === "id" && (
                      <Field
                        id="upi-id"
                        label="UPI ID"
                        problem="Looks like name@bank — check it over"
                        show={upiIdWrong}
                      >
                        <Input
                          id="upi-id"
                          value={draft.upiId}
                          onChange={(e) => update({ upiId: e.target.value })}
                          placeholder="yourname@okhdfcbank"
                          autoComplete="off"
                          spellCheck={false}
                          className="h-9 max-w-xs"
                        />
                      </Field>
                    )}
                  </div>
                )}

                {chosen && option.value === "card" && (
                  <div className="mt-2 ml-4 space-y-3 border-l pl-4">
                    <Field
                      id="card-number"
                      label="Card number"
                      problem={problems.number}
                      show={!!touched["number"]}
                    >
                      <div className="relative max-w-sm">
                        <Input
                          id="card-number"
                          value={formatCardNumber(draft.card.number)}
                          onChange={(e) =>
                            setCard({ number: cardDigits(e.target.value).slice(0, 19) })
                          }
                          onBlur={() =>
                            setTouched((was) => ({ ...was, number: true }))
                          }
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="1234 5678 9012 3456"
                          className="h-9 pr-20"
                        />
                        {cardDigits(draft.card.number).length >= 2 && (
                          <span className="absolute top-1/2 right-2 -translate-y-1/2 text-[0.6875rem] font-bold tracking-wide text-muted-foreground uppercase">
                            {brand}
                          </span>
                        )}
                      </div>
                    </Field>

                    <Field
                      id="card-name"
                      label="Name on the card"
                      problem={problems.name}
                      show={!!touched["name"]}
                    >
                      <Input
                        id="card-name"
                        value={draft.card.name}
                        onChange={(e) => setCard({ name: e.target.value })}
                        onBlur={() => setTouched((was) => ({ ...was, name: true }))}
                        autoComplete="off"
                        placeholder="As printed on the card"
                        className="h-9 max-w-sm"
                      />
                    </Field>

                    <div className="flex flex-wrap gap-3">
                      <Field
                        id="card-expiry"
                        label="Valid through"
                        problem={problems.expiry}
                        show={!!touched["expiry"]}
                      >
                        <Input
                          id="card-expiry"
                          value={draft.card.expiry}
                          onChange={(e) => {
                            const digits = cardDigits(e.target.value).slice(0, 4);
                            setCard({
                              // The slash is put in as they type, so nobody has to
                              // guess whether it belongs there.
                              expiry:
                                digits.length > 2
                                  ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                                  : digits,
                            });
                          }}
                          onBlur={() =>
                            setTouched((was) => ({ ...was, expiry: true }))
                          }
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="MM/YY"
                          className="h-9 w-28"
                        />
                      </Field>

                      <Field
                        id="card-cvv"
                        label="CVV"
                        problem={problems.cvv}
                        show={!!touched["cvv"]}
                      >
                        <Input
                          id="card-cvv"
                          value={draft.card.cvv}
                          onChange={(e) =>
                            setCard({ cvv: cardDigits(e.target.value).slice(0, 4) })
                          }
                          onBlur={() => setTouched((was) => ({ ...was, cvv: true }))}
                          inputMode="numeric"
                          autoComplete="off"
                          type="password"
                          placeholder="•••"
                          className="h-9 w-24"
                        />
                      </Field>
                    </div>

                    {/* Where a buyer will read it: before they type the number. */}
                    <p className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-2.5 text-xs leading-relaxed text-muted-foreground">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>
                        These boxes are checked and then forgotten. Nothing is
                        charged, the number and CVV are not saved or sent anywhere,
                        and the order keeps only{" "}
                        <span className="font-semibold text-foreground">
                          {brand} ending{" "}
                          {cardDigits(draft.card.number).slice(-4) || "••••"}
                        </span>{" "}
                        so you can tell which card you meant.
                      </span>
                    </p>
                  </div>
                )}

                {chosen && option.value === "netbanking" && (
                  <div className="mt-2 ml-4 space-y-1.5 border-l pl-4">
                    <Label htmlFor="bank" className="text-xs">
                      Which bank?
                    </Label>
                    <Select
                      value={draft.bank}
                      onValueChange={(value) => update({ bank: value })}
                    >
                      <SelectTrigger id="bank" className="h-9 max-w-xs">
                        <SelectValue placeholder="Choose your bank" />
                      </SelectTrigger>
                      <SelectContent>
                        {BANKS.map((bank) => (
                          <SelectItem key={bank} value={bank}>
                            {bank}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {chosen && option.value === "cod" && (
                  <p className="mt-2 ml-4 border-l pl-4 text-xs leading-relaxed text-muted-foreground">
                    Keep the amount ready when it arrives. There is nothing else to
                    fill in.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
    </div>
  );
}
