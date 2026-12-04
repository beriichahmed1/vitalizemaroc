"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { useStore } from "@/components/store-provider";
import { getProduct, mixPacksWith } from "@/lib/catalog";
import { productContent, themeStyle } from "@/lib/product-content";
import { whatsappUrl } from "@/lib/site";
import { DEFAULT_PACK_SIZE, formatMad, formatPerUnit, savingsVsSingles, tierTotal } from "@/lib/pricing";

export function AddToCartButton({
  sku,
  quantity = 1,
  className = "button",
  children,
}: {
  sku: string;
  quantity?: number;
  className?: string;
  children: ReactNode;
}) {
  const store = useStore();
  return (
    <button className={className} onClick={() => store.add(sku, quantity)}>
      {children}
    </button>
  );
}

export function ProductPurchase({ sku }: { sku: string }) {
  const product = getProduct(sku);
  const store = useStore();
  const [quantity, setQuantity] = useState(DEFAULT_PACK_SIZE);
  // null = one of the product's own packs (quantity above); otherwise the selected mix pack sku.
  const [mixSku, setMixSku] = useState<string | null>(null);
  const [stickyVisible, setStickyVisible] = useState(false);
  const ctaRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const node = ctaRef.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setStickyVisible(!entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (!product) return null;
  const content = productContent[product.sku];
  const waUrl = whatsappUrl(`السلام، بغيت نستفسر على ${product.nameAr}`);
  const mixes = mixPacksWith(product.sku);
  const selectedMix = mixes.find((pack) => pack.sku === mixSku) ?? null;
  const total = selectedMix ? selectedMix.price : tierTotal(product.tiers, quantity);
  const addSelection = () => (selectedMix ? store.add(selectedMix.sku, 1) : store.add(sku, quantity));
  const selectTier = (count: number) => {
    setMixSku(null);
    setQuantity(count);
  };

  return (
    <div className="themed" style={themeStyle(sku)}>
      <div className="quantity-options" role="radiogroup" aria-label="اختار الكمية">
        {product.tiers.map((tierPrice, index) => {
          const count = index + 1;
          const saving = savingsVsSingles(product.unitPrice, product.tiers, count);
          return (
            <label key={count} className={`quantity-option ${!selectedMix && quantity === count ? "selected" : ""}`}>
              <span className="option-main">
                <input type="radio" name={`quantity-${sku}`} checked={!selectedMix && quantity === count} onChange={() => selectTier(count)} />
                <span>
                  <strong>{count === 1 ? "قطعة وحدة" : count === 2 ? "قطعتين" : "3 قطع"}</strong>
                  <small className="muted">
                    {formatPerUnit(tierPrice, count)}
                    {content?.unitDuration ? ` · تكفيك ${count === 1 ? "شهر" : count === 2 ? "شهرين" : "3 شهور"}` : ""}
                  </small>
                </span>
              </span>
              <span className="option-price">
                <strong>{formatMad(tierPrice)}</strong>
                {saving > 0 && <small className="saving-chip">وفّر {formatMad(saving)}</small>}
                {count === 3 && <small className="best-chip">أحسن قيمة</small>}
              </span>
            </label>
          );
        })}
        {mixes.length > 0 && <p className="muted small mix-divider">ولا خود باك ميكس (Gummies + Immunity):</p>}
        {mixes.map((pack) => (
          <label key={pack.sku} className={`quantity-option ${selectedMix?.sku === pack.sku ? "selected" : ""}`}>
            <span className="option-main">
              <input type="radio" name={`quantity-${sku}`} checked={selectedMix?.sku === pack.sku} onChange={() => setMixSku(pack.sku)} />
              <span>
                <strong dir="ltr">Pack Mix · {pack.shortLabel}</strong>
                <small className="muted">{pack.boxCount} علب · {formatPerUnit(pack.price, pack.boxCount)}</small>
              </span>
            </span>
            <span className="option-price">
              <strong>{formatMad(pack.price)}</strong>
              {pack.regularPrice > pack.price && <small className="saving-chip">وفّر {formatMad(pack.regularPrice - pack.price)}</small>}
            </span>
          </label>
        ))}
      </div>
      <button ref={ctaRef} className="button full cta" onClick={addSelection}>
        اطلب الآن والدفع عند الاستلام — {formatMad(total)}
      </button>
      <ul className="order-assurances">
        <li>🚚 Livraison incluse dans le prix · التوصيل شامل فالثمن</li>
        <li>🔍 Vérification avant paiement · الفحص قبل الدفع</li>
        <li>📞 Confirmation par téléphone · غنتصلو بيك لتأكيد الطلب</li>
      </ul>
      {waUrl && <a className="button secondary full" href={waUrl} target="_blank" rel="noopener noreferrer">سولنا فالواتساب قبل ما تطلب</a>}

      {stickyVisible && (
        <div className="sticky-buy" role="region" aria-label="شراء سريع">
          <div>
            <strong>{formatMad(total)}</strong>
            <small className="muted"> · {selectedMix ? selectedMix.shortLabel : `${quantity} ${quantity === 1 ? "قطعة" : "قطع"}`}</small>
          </div>
          <button className="button cta" onClick={addSelection}>اطلب الآن</button>
        </div>
      )}
    </div>
  );
}
