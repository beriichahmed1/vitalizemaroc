"""Record the post-order upsell price and outcome on each order.

Revision ID: 0004_upsell_outcome
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_upsell_outcome"
down_revision = "0003_spaceseller"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("upsell_price_mad", sa.Integer(), nullable=True))
    op.add_column("orders", sa.Column("upsell_outcome", sa.String(length=16), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "upsell_outcome")
    op.drop_column("orders", "upsell_price_mad")
