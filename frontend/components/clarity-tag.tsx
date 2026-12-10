"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { CONSENT_EVENT, getConsent } from "@/lib/tracking/consent";

/** Microsoft Clarity project (public id, same kind of value as a pixel id). */
const CLARITY_PROJECT_ID = "zr0jlp0hqk";

/**
 * Microsoft Clarity (session recordings / heatmaps).
 * Mounted only on the product pages (which also host the cart and the COD form) and on the
 * thank-you page. Like the Meta Pixel it loads only after the visitor accepts tracking, and
 * only after the page is interactive (async), so it cannot slow the LCP or shift the layout.
 * Kept separate from lib/tracking so the Pixel and its events are untouched.
 */
export function ClarityTag() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const sync = () => setAllowed(getConsent() === "granted");
    sync();
    window.addEventListener(CONSENT_EVENT, sync);
    return () => window.removeEventListener(CONSENT_EVENT, sync);
  }, []);

  if (!allowed) return null;
  return (
    <Script id="ms-clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){
  c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
  t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
  y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window, document, "clarity", "script", "${CLARITY_PROJECT_ID}");`}
    </Script>
  );
}
