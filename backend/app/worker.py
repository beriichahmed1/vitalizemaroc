import asyncio
import base64
import hashlib
import hmac
import json
import logging
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.db import SessionLocal
from app.integrations.spaceseller.client import SpaceSellerClient
from app.integrations.spaceseller.errors import SpaceSellerError
from app.integrations.spaceseller.outbox import next_state, store_error_code
from app.models import Order, SpaceSellerOutbox, TrackingOutbox, WebhookOutbox
from app.orders import finalize_order
from app.settings import get_settings
from app.tracking.capi import TrackingSendError, send_conversion
from app.upsell import EXPIRED, UPSELL_WINDOW_SECONDS

logger = logging.getLogger("vitalize.worker")
MAX_ATTEMPTS = 12


def backoff(attempts: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=min(30 * (2 ** min(attempts, 8)), 21600))


SWEEP_INTERVAL_SECONDS = 60


def finalize_expired_orders(now: datetime | None = None) -> int:
    """Safeguard: finalize every order still waiting on the popup once its hidden window is over.

    Covers customers who closed the page and orders left over from a crash or restart. Each order
    keeps its original items, is marked "expired", and is queued once: rows are locked (skip_locked),
    finalize_order is a no-op for submitted orders, and the outbox tables are unique per order.
    """
    now = now or datetime.now(timezone.utc)
    stale_before = now - timedelta(seconds=UPSELL_WINDOW_SECONDS)
    count = 0
    while True:
        with SessionLocal() as db:
            ids = db.scalars(
                select(Order.id)
                .where(
                    Order.status == "upsell_pending",
                    or_(Order.upsell_expires_at <= now, Order.created_at <= stale_before),
                )
                .order_by(Order.created_at)
                .limit(50)
            ).all()
        if not ids:
            return count
        progressed = False
        for order_id in ids:
            with SessionLocal() as db:
                order = db.scalar(
                    select(Order)
                    .options(selectinload(Order.items))
                    .where(Order.id == order_id, Order.status == "upsell_pending")
                    .with_for_update(skip_locked=True)
                )
                if order is None:
                    continue  # decided meanwhile, or another process holds it
                order.upsell_outcome = EXPIRED
                finalize_order(db, order)
                try:
                    db.commit()
                except IntegrityError:
                    db.rollback()  # another process already queued it: never send twice
                    continue
                count += 1
                progressed = True
        if not progressed:
            return count


async def sweep_stale_upsells_forever() -> None:
    """Run the safeguard at startup, then every minute, independent of the main worker loop."""
    while True:
        try:
            swept = await asyncio.to_thread(finalize_expired_orders)
            if swept:
                logger.info("upsell_sweep finalized=%s", swept)
        except Exception as error:  # keep the loop alive; never log row data
            logger.error("upsell_sweep_failed error=%s", type(error).__name__)
        await asyncio.sleep(SWEEP_INTERVAL_SECONDS)


def deliver_one_sheet() -> bool:
    settings = get_settings()
    if not settings.google_sheets_webhook_url or not settings.google_sheets_hmac_secret:
        return False

    with SessionLocal() as db:
        event = db.scalar(
            select(WebhookOutbox)
            .where(WebhookOutbox.state == "pending", WebhookOutbox.next_attempt_at <= datetime.now(timezone.utc))
            .order_by(WebhookOutbox.id)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if not event:
            return False
        event_id, payload, order_id = event.id, event.payload, event.order_id
        event.attempts += 1
        # Push the next attempt out so a crash mid-request cannot cause a hot retry loop.
        event.next_attempt_at = backoff(event.attempts)
        db.commit()

    raw_payload = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    signature = hmac.new(settings.google_sheets_hmac_secret.encode("utf-8"), raw_payload, hashlib.sha256).hexdigest()
    envelope = {"payload_b64": base64.b64encode(raw_payload).decode("ascii"), "signature_hex": signature}

    try:
        response = httpx.post(settings.google_sheets_webhook_url, json=envelope, timeout=20.0, follow_redirects=True)
        response.raise_for_status()
        result = response.json()
        if not isinstance(result, dict) or result.get("ok") is not True or result.get("order_id") != order_id:
            raise ValueError("webhook_rejected")
    except (httpx.HTTPError, ValueError):
        with SessionLocal() as db:
            event = db.get(WebhookOutbox, event_id)
            if event:
                event.state = "pending" if event.attempts < MAX_ATTEMPTS else "failed"
                event.last_error_code = "webhook_delivery_failed"
                db.commit()
        return False

    with SessionLocal() as db:
        event = db.get(WebhookOutbox, event_id)
        if event:
            event.state = "delivered"
            event.delivered_at = datetime.now(timezone.utc)
            event.last_error_code = None
            db.commit()
    return True


def scrub_tracking_context_if_done(db, order_id: str) -> None:
    open_rows = db.scalar(
        select(TrackingOutbox.id).where(TrackingOutbox.order_id == order_id, TrackingOutbox.state == "pending").limit(1)
    )
    if open_rows is None:
        order = db.get(Order, order_id)
        if order is not None:
            order.tracking_context = None


def deliver_one_tracking() -> bool:
    settings = get_settings()
    with SessionLocal() as db:
        row = db.scalar(
            select(TrackingOutbox)
            .where(TrackingOutbox.state == "pending", TrackingOutbox.next_attempt_at <= datetime.now(timezone.utc))
            .order_by(TrackingOutbox.id)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if not row:
            return False
        row_id, platform, order_id = row.id, row.platform, row.order_id
        row.attempts += 1
        row.next_attempt_at = backoff(row.attempts)
        db.commit()

    error_code = None
    permanent = False
    with SessionLocal() as db:
        order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == order_id))
        if order is None:
            error_code, permanent = "order_missing", True
        else:
            try:
                send_conversion(platform, order, settings)
            except TrackingSendError as error:
                error_code, permanent = error.code, error.permanent

    with SessionLocal() as db:
        row = db.get(TrackingOutbox, row_id)
        if row:
            if error_code is None:
                row.state, row.delivered_at, row.last_error_code = "delivered", datetime.now(timezone.utc), None
            else:
                row.last_error_code = error_code[:80]
                row.state = "failed" if permanent or row.attempts >= MAX_ATTEMPTS else "pending"
            db.flush()
            scrub_tracking_context_if_done(db, order_id)
            db.commit()
    return error_code is None


def deliver_one_spaceseller() -> bool:
    """Ship one queued lead to SpaceSeller. Mirrors deliver_one_tracking."""
    settings = get_settings()
    if not settings.spaceseller_configured:
        return False

    with SessionLocal() as db:
        row = db.scalar(
            select(SpaceSellerOutbox)
            .where(
                SpaceSellerOutbox.state == "pending",
                SpaceSellerOutbox.next_attempt_at <= datetime.now(timezone.utc),
            )
            .order_by(SpaceSellerOutbox.id)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if not row:
            return False
        row_id, order_id = row.id, row.order_id
        row.attempts += 1
        # Push the next attempt out so a crash mid-request cannot cause a hot retry loop.
        row.next_attempt_at = backoff(row.attempts)
        db.commit()

    error_code = None
    permanent = False
    space_seller_id = None
    with SessionLocal() as db:
        order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == order_id))
        if order is None:
            error_code, permanent = "order_missing", True
        else:
            # A duplicate (409) surfaces as a successful submission, not an error.
            try:
                with SpaceSellerClient(settings) as client:
                    submission = client.push_lead(order)
                space_seller_id = submission.space_seller_id
            except SpaceSellerError as error:
                error_code, permanent = error.code, error.permanent

    with SessionLocal() as db:
        row = db.get(SpaceSellerOutbox, row_id)
        if row:
            row.state = next_state(row.attempts, succeeded=error_code is None, permanent=permanent)
            row.last_error_code = store_error_code(error_code)
            if row.state == "delivered":
                row.delivered_at = datetime.now(timezone.utc)
                row.space_seller_id = space_seller_id
            db.commit()
    return error_code is None


async def run() -> None:
    while True:
        for task in (finalize_expired_orders, deliver_one_sheet, deliver_one_tracking, deliver_one_spaceseller):
            try:
                await asyncio.to_thread(task)
            except Exception as error:  # keep the loop alive; never log row data
                logger.error("worker_task_failed task=%s error=%s", task.__name__, type(error).__name__)
        await asyncio.sleep(2)


if __name__ == "__main__":
    logging.basicConfig(level=get_settings().log_level)
    asyncio.run(run())
