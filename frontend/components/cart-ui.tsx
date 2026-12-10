"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import type { CartLine, Quote } from "@/lib/api";
import { boxesInCart, getMixPack, getProduct, lineLabel, lineTotal, listedProducts } from "@/lib/catalog";
import { boxesLabel, discountPercent, formatMad, tierTotal } from "@/lib/pricing";
import { themeStyle } from "@/lib/product-content";
import { normalizeMoroccanMobile } from "@/lib/phone";
import { useDialog } from "@/components/use-dialog";
import type { CustomerInput, Upsell } from "@/components/store-provider";

const CITIES = [
  "الدار البيضاء", "الرباط", "مراكش", "فاس", "طنجة", "أكادير", "مكناس", "وجدة", "القنيطرة", "تطوان",
  "سلا", "تمارة", "المحمدية", "الجديدة", "بني ملال", "الناظور", "تازة", "خريبكة", "سطات", "العيون",
  "آسفي", "الصويرة", "العرائش", "برشيد", "الخميسات", "الحسيمة", "تيزنيت", "ورزازات",
];

function boxes(quantity: number, sku?: string) {
  const pack = sku ? getMixPack(sku) : undefined;
  if (pack) return `${quantity > 1 ? `${quantity} × ` : ""}${pack.shortLabel} (${pack.boxCount * quantity} boîtes)`;
  return `${quantity} ${quantity > 1 ? "boîtes" : "boîte"}`;
}

type Props = {
  lines: CartLine[];
  quote: Quote | null;
  quoteLoading: boolean;
  quoteError: string;
  cartOpen: boolean;
  checkoutOpen: boolean;
  submitting: boolean;
  deciding: boolean;
  error: string;
  upsell: Upsell | null;
  onCloseCart: () => void;
  onOpenCheckout: () => void;
  onCloseCheckout: () => void;
  onSubmit: (customer: CustomerInput) => void;
  onDecision: (decision: "accept" | "decline") => void;
  onAdd: (sku: string, quantity: number) => void;
  onSetQuantity: (sku: string, quantity: number) => void;
  /** Pack change made inside the COD form (also remembered by the product page). */
  onChoosePack: (sku: string, quantity: number) => void;
  onRemove: (sku: string) => void;
};

export function CartUI(props: Props) {
  return (
    <>
      {props.cartOpen && <CartDrawer {...props} />}
      {props.checkoutOpen && <CheckoutDialog {...props} />}
      {props.upsell && <UpsellDialog {...props} upsell={props.upsell} />}
    </>
  );
}

/** Product image; a mix pack shows its two products side by side. */
function Thumb({ sku, className }: { sku?: string; className: string }) {
  const thumbs = sku ? lineLabel(sku).thumbs : [];
  const style = thumbs.length === 1
    ? { backgroundImage: `url(${thumbs[0]})`, backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center" }
    : thumbs.length > 1
      ? { backgroundImage: thumbs.map((src) => `url(${src})`).join(", "), backgroundSize: "50% auto", backgroundRepeat: "no-repeat", backgroundPosition: "left center, right center" }
      : undefined;
  return (
    <div className={className} role="img" aria-label="صورة المنتج" style={style}>
      {thumbs.length ? null : "صورة"}
    </div>
  );
}
function CartDrawer(props: Props) {
  const active = props.cartOpen && !props.checkoutOpen && !props.upsell;
  const ref = useDialog<HTMLElement>(active, props.onCloseCart);
  const { quote } = props;
  const inCart = boxesInCart(props.lines);
  const crossSells = listedProducts.filter((product) => !inCart.has(product.sku));
  const count = props.lines.reduce((sum, line) => sum + line.quantity, 0);
  const canCheckout = Boolean(quote?.checkout_ready) && !props.quoteLoading && !props.quoteError;

  return (
    <div className="overlay center" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) props.onCloseCart();
    }}>
      <aside className="drawer cart-modal" role="dialog" aria-modal="true" aria-labelledby="cart-title" ref={ref} tabIndex={-1}>
        <div className="drawer-head">
          <h2 id="cart-title">السلة ({count})</h2>
          <button className="icon-button" onClick={props.onCloseCart} aria-label="إغلاق السلة">×</button>
        </div>

        {!props.lines.length ? (
          <p className="muted">السلة خاوية دابا.</p>
        ) : (
          <>
            {props.lines.map((line) => {
              const label = lineLabel(line.sku);
              const row = quote?.lines.find((item) => item.sku === line.sku);
              return (
                <div className="line-item" key={line.sku}>
                  <Thumb sku={line.sku} className="thumb" />
                  <div className="line-info">
                    <strong dir="ltr" className="fr-line">{label.nameFr}</strong>
                    <div className="muted small">{boxes(line.quantity, line.sku)}</div>
                    <div className="price small">{row ? formatMad(row.offer_total_mad) : "..."}</div>
                    {row && row.savings_mad > 0 && <div className="saving-chip">وفرتي {formatMad(row.savings_mad)}</div>}
                    <button className="text-button" onClick={() => props.onRemove(line.sku)}>حيد المنتج</button>
                  </div>
                  <div className="qty-controls">
                    <button onClick={() => props.onSetQuantity(line.sku, line.quantity - 1)} aria-label="نقص الكمية">−</button>
                    <span aria-live="polite">{line.quantity}</span>
                    <button onClick={() => props.onSetQuantity(line.sku, line.quantity + 1)} aria-label="زيد الكمية">+</button>
                  </div>
                </div>
              );
            })}

            {crossSells.length > 0 && (
              <section className="cross-sells" aria-labelledby="cross-title">
                <h3 id="cross-title">كمّل الروتين ديالك</h3>
                <p className="muted small">إضافة منتج كتبدل مجموع العرض؛ الثمن النهائي كيتحسب ف السلة.</p>
                {crossSells.map((product) => (
                  <div className="cross-item" key={product.sku}>
                    <Thumb sku={product.sku} className="thumb" />
                    <div className="line-info">
                      <strong dir="ltr" className="fr-line">{product.nameFr}</strong>
                      <div className="muted small">{formatMad(product.unitPrice)}</div>
                    </div>
                    <button className="button secondary" onClick={() => props.onAdd(product.sku, 1)}>زيد</button>
                  </div>
                ))}
              </section>
            )}

            <div className="totals">
              {quote && quote.quantity_offer_savings_mad > 0 && (
                <div className="total-row saving-row"><span>مجموع التوفير</span><strong>{formatMad(quote.quantity_offer_savings_mad)}</strong></div>
              )}
              <div className="total-row"><span>مجموع المنتجات</span><strong>{formatMad(quote?.merchandise_total_mad ?? null)}</strong></div>
              <div className="total-row"><span>التوصيل</span><strong>{quote?.delivery_fee_mad == null ? "كيتم التأكيد" : quote.delivery_fee_mad === 0 ? "مجاني" : formatMad(quote.delivery_fee_mad)}</strong></div>
              <div className="total-row grand"><span>المجموع</span><strong>{formatMad(quote?.total_mad ?? null)}</strong></div>
            </div>
            <div className="notice">الدفع نقداً عند الاستلام. ما كتخلص والو دابا.</div>
            {props.quoteError && <p className="form-error" role="alert">{props.quoteError}</p>}
            <button className="button full cta" disabled={!canCheckout} onClick={props.onOpenCheckout}>
              {props.quoteLoading ? "كنحسبو الثمن..." : quote && !quote.checkout_ready ? "الطلب غير متاح مؤقتاً" : "كمل الطلب"}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}

type Errors = Partial<Record<"name" | "phone" | "city", string>>;

/** True when the quote was computed for exactly these cart lines (not a stale one). */
export function quoteMatches(quote: Quote, lines: CartLine[]) {
  return (
    quote.lines.length === lines.length &&
    lines.every((line) => quote.lines.some((row) => row.sku === line.sku && row.quantity === line.quantity))
  );
}

const FORM_PACK_SIZES = [1, 2, 3];
const formPackLabel = (count: number) => (count === 2 ? "علبتين" : boxesLabel(count));

/** What the customer typed in the COD form, kept for this tab until an order is saved. */
export const CHECKOUT_DRAFT_KEY = "vitalize-checkout-draft";
const EMPTY_DRAFT: CustomerInput = { name: "", phone: "", city: "" };

function readDraft(): CustomerInput {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY) || "null");
    if (saved && typeof saved === "object") {
      return {
        name: typeof saved.name === "string" ? saved.name : "",
        phone: typeof saved.phone === "string" ? saved.phone : "",
        city: typeof saved.city === "string" ? saved.city : "",
      };
    }
  } catch {
    // Unreadable draft: start empty.
  }
  return EMPTY_DRAFT;
}

function validate(values: CustomerInput): Errors {
  const errors: Errors = {};
  if (values.name.trim().length < 2) errors.name = "كتب الاسم الكامل.";
  if (!normalizeMoroccanMobile(values.phone)) errors.phone = "رقم الهاتف ماشي صحيح. دخل رقم مغربي كيبدا بـ 06 أو 07.";
  if (values.city.trim().length < 2) errors.city = "كتب المدينة.";
  return errors;
}

function CheckoutDialog(props: Props) {
  const active = props.checkoutOpen && !props.upsell;
  const ref = useDialog<HTMLElement>(active, props.onCloseCheckout);
  // Restored when the form is reopened (closing with × or a tap outside no longer loses it).
  const [values, setValues] = useState<CustomerInput>(readDraft);
  const [errors, setErrors] = useState<Errors>({});
  // After a pack change the summary updates at once from the same price table as the product
  // page; the server quote then confirms it, and only a confirmed quote can be submitted.
  const fresh = Boolean(props.quote && !props.quoteLoading && quoteMatches(props.quote, props.lines));
  const rows = fresh && props.quote
    ? props.quote.lines.map((row) => ({ sku: row.sku, quantity: row.quantity, total: row.offer_total_mad }))
    : props.lines.map((line) => ({ sku: line.sku, quantity: line.quantity, total: lineTotal(line.sku, line.quantity) }));
  const delivery = props.quote?.delivery_fee_mad ?? null;
  const grandTotal = fresh && props.quote
    ? props.quote.total_mad
    : delivery == null ? null : rows.reduce((sum, row) => sum + row.total, 0) + delivery;
  // Products in the cart that can switch pack here (mix packs keep their fixed content).
  const pickable = props.lines.filter((line) => !getMixPack(line.sku) && getProduct(line.sku));

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(values));
    } catch {
      // Storage unavailable (private mode): the form still works, it just is not restored.
    }
  }, [values]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (props.submitting) return;
    const found = validate(values);
    setErrors(found);
    const first = (["name", "phone", "city"] as const).find((field) => found[field]);
    if (first) {
      (event.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }
    props.onSubmit({
      name: values.name.trim(),
      phone: normalizeMoroccanMobile(values.phone) ?? values.phone,
      city: values.city.trim(),
    });
  };

  const field = (name: keyof CustomerInput) => ({
    name,
    value: values[name],
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  return (
    <div className="overlay center" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) props.onCloseCheckout();
    }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-title" ref={ref} tabIndex={-1}>
        <div className="drawer-head">
          <h2 id="checkout-title">أكمل الطلب فـ 3 معلومات</h2>
          <button className="icon-button" onClick={props.onCloseCheckout} aria-label="إغلاق">×</button>
        </div>
        {pickable.map((line) => {
          const product = getProduct(line.sku)!;
          return (
            <fieldset className="pack-picker" key={line.sku}>
              <legend>شحال من علبة؟{pickable.length > 1 && <span dir="ltr" className="muted small"> · {product.nameFr}</span>}</legend>
              <div className="form-packs" role="radiogroup" aria-label={`عدد العلب ${product.nameFr}`}>
                {FORM_PACK_SIZES.filter((count) => count <= product.tiers.length).map((count) => {
                  const checked = line.quantity === count;
                  return (
                    <button key={count} type="button" role="radio" aria-checked={checked} className={`form-pack ${checked ? "selected" : ""}`} disabled={props.submitting} onClick={() => props.onChoosePack(line.sku, count)}>
                      <span>{formPackLabel(count)}</span>
                      <strong>{formatMad(tierTotal(product.tiers, count))}</strong>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        <div className="panel summary">
          {rows.map((row) => (
            <div className="total-row" key={row.sku}><span className="co-row"><Thumb sku={row.sku} className="thumb sm" /><span><strong dir="ltr" className="fr-line">{lineLabel(row.sku).nameFr}</strong><small className="muted">{boxes(row.quantity, row.sku)}</small></span></span><strong>{formatMad(row.total)}</strong></div>
          ))}
          {fresh && props.quote && props.quote.quantity_offer_savings_mad > 0 && (
            <div className="total-row saving-row"><span>مجموع التوفير</span><strong>{formatMad(props.quote.quantity_offer_savings_mad)}</strong></div>
          )}
          <div className="total-row"><span>التوصيل</span><strong>{props.quote?.delivery_fee_mad === 0 ? "مجاني" : formatMad(props.quote?.delivery_fee_mad ?? null)}</strong></div>
          <div className="total-row grand"><span>المجموع عند الاستلام</span><strong>{formatMad(grandTotal)}</strong></div>
        </div>

        <form onSubmit={submit} noValidate>
          <label className="form-field">الاسم الكامل
            <input {...field("name")} required maxLength={160} autoComplete="name" enterKeyHint="next" />
            <span className="form-error" id="name-error" role="alert">{errors.name}</span>
          </label>
          <label className="form-field">رقم الهاتف
            <input {...field("phone")} required type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78" enterKeyHint="next" />
            <span className="form-error" id="phone-error" role="alert">{errors.phone}</span>
          </label>
          <label className="form-field">المدينة
            <input {...field("city")} required maxLength={120} list="ma-cities" autoComplete="address-level2" enterKeyHint="done" />
            <datalist id="ma-cities">{CITIES.map((city) => <option key={city} value={city} />)}</datalist>
            <span className="form-error" id="city-error" role="alert">{errors.city}</span>
          </label>
          {props.error && <p className="form-error" role="alert">{props.error}</p>}
          <button className="button full cta" disabled={props.submitting || !fresh || !props.quote?.checkout_ready}>
            {props.submitting ? "كنسجلو الطلب..." : `أكد الطلب — ${formatMad(grandTotal)}`}
          </button>
          <p className="muted small center-text">الدفع نقداً عند الاستلام. المعلومات كتستعمل غير لمعالجة الطلب والتوصيل. <Link href="/policies/privacy" target="_blank">سياسة الخصوصية</Link></p>
        </form>
      </section>
    </div>
  );
}

/** Post-order popup. The order is already saved; no timer: two clear choices, Escape/× = "no". */
function UpsellDialog(props: Props & { upsell: Upsell }) {
  const ref = useDialog<HTMLElement>(true, () => props.onDecision("decline"));
  const product = getProduct(props.upsell.sku);
  const { price_mad: price, regular_price_mad: regular } = props.upsell;
  const percent = discountPercent(regular, price);

  return (
    <div className="overlay center">
      <section className="dialog upsell themed" style={themeStyle(props.upsell.sku)} role="dialog" aria-modal="true" aria-labelledby="upsell-title" ref={ref} tabIndex={-1}>
        <div className="upsell-confirmed">✓ طلبك تسجل — المنتج ديالك مضمون بثمنو العادي</div>
        <p className="muted small">اختياري: تقدر تزيد علبة لنفس الطلب · الدفع عند الاستلام · التوصيل شامل</p>
        <div className="upsell-offer">
          <Thumb sku={product?.sku} className="product-art upsell-art" />
          <div>
            <h2 id="upsell-title">زيد علبة <span dir="ltr">{product?.nameEn ?? ""}</span> بـ {formatMad(price)}</h2>
            <p className="upsell-name"><span dir="ltr">{product?.nameFr}</span></p>
            <p className="upsell-price">
              {regular > price && <s>{formatMad(regular)}</s>} <strong>{formatMad(price)}</strong>
              {percent > 0 && <span className="saving-chip" dir="ltr">-{percent}%</span>}
            </p>
          </div>
        </div>
        <p className="muted small">كتزاد لنفس الطلب بلا مصاريف توصيل إضافية، وكتخلص كلشي عند الاستلام.</p>
        {props.error && <p className="form-error" role="alert">{props.error}</p>}
        <button className="button full cta upsell-yes" disabled={props.deciding} onClick={() => props.onDecision("accept")}>
          زيد علبة — {formatMad(price)}
        </button>
        <button className="button secondary full upsell-no" disabled={props.deciding} onClick={() => props.onDecision("decline")}>
          لا، شكرا
        </button>
      </section>
    </div>
  );
}
