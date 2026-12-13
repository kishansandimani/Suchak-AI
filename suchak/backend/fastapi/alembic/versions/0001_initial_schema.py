"""Initial SUCHAK PostgreSQL/SQLite schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-12
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "crops",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("slug", sa.String(64), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("kannada_name", sa.String(120), nullable=False),
        sa.Column("category", sa.String(80), nullable=False),
        sa.Column("unit", sa.String(32), nullable=False, server_default="INR/Quintal"),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_table(
        "districts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False, unique=True),
        sa.Column("region", sa.String(120), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
    )
    op.create_table(
        "markets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("apmc_code", sa.String(32), nullable=False, unique=True),
        sa.Column("district_id", sa.Integer(), sa.ForeignKey("districts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("mandi_fee_pct", sa.Float(), nullable=False, server_default="1.5"),
        sa.Column("handling_cost_per_qtl", sa.Float(), nullable=False, server_default="42.0"),
    )
    op.create_table(
        "market_prices",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("crop_id", sa.Integer(), sa.ForeignKey("crops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("market_id", sa.Integer(), sa.ForeignKey("markets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("price_date", sa.Date(), nullable=False),
        sa.Column("min_price", sa.Float(), nullable=False),
        sa.Column("max_price", sa.Float(), nullable=False),
        sa.Column("modal_price", sa.Float(), nullable=False),
        sa.Column("arrivals_qtl", sa.Float(), nullable=False, server_default="0"),
        sa.Column("unit", sa.String(32), nullable=False, server_default="INR/Quintal"),
        sa.Column("source_type", sa.String(64), nullable=False, server_default="reference_benchmark"),
        sa.Column("source_label", sa.String(200), nullable=False, server_default="Karnataka APMC Reference Benchmark"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("crop_id", "market_id", "price_date", name="uq_crop_market_date"),
    )
    op.create_index("ix_crop_market_date", "market_prices", ["crop_id", "market_id", "price_date"])


def downgrade() -> None:
    op.drop_index("ix_crop_market_date", table_name="market_prices")
    op.drop_table("market_prices")
    op.drop_table("markets")
    op.drop_table("districts")
    op.drop_table("crops")
