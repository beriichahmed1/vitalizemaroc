"""Guard: internal business numbers (costs, fees, margins) never reach the browser or GitHub.

What is checked:
- backend/app/store_config.json and the generated frontend copy contain no cost/fee/margin keys,
  and the frontend copy is exactly the public part of the backend config.
- Every committed file under backend/ and frontend/, and every file the copy script sends to GitHub
  (changed since the base commit, CLAUDE.md excluded), has no cost/fee/margin wording next to an amount.
- If the untracked .internal-numbers.json exists (it does on the owner's machine), none of its numbers
  appear in the frontend copy, nor next to such wording in those files. The numbers themselves are
  never written in this test, so the test can be committed safely.
"""

import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BACKEND_CONFIG = ROOT / "backend/app/store_config.json"
FRONTEND_COPY = ROOT / "frontend/lib/store-config.generated.ts"
INTERNAL_NUMBERS = ROOT / ".internal-numbers.json"
COPY_BASE_COMMIT = "4b8f2bb"
NOT_SENT_TO_GITHUB = {"CLAUDE.md"}

# Same rules as frontend/scripts/sync-config.mjs.
FORBIDDEN_KEY = re.compile(r"cost|margin|marge|profit|cpa|break.?even|service.?fee|internal", re.I)
# Whole words only; CSS "margin:" / "margin-inline" is layout, not money.
WORDS = r"(?:\bcosts?\b|\bcoûts?\b|\bmargins?\b(?!\s*[:\-])|\bmarges?\b|\bprofits?\b|\bcpa\b|break.?even|service.?fee|\bfrais\b|تكلفة|هامش|ربح)"
AMOUNT = r"\d+(?:[.,]\d+)?\s*(?:dh|mad|درهم|%)"
WORD_NEAR_AMOUNT = re.compile(rf"{WORDS}[^\n]{{0,40}}?{AMOUNT}|{AMOUNT}[^\n]{{0,20}}?{WORDS}", re.I)
TEXT_SUFFIXES = {".py", ".ts", ".tsx", ".mjs", ".js", ".json", ".css", ".md", ".toml", ".ini", ".yaml", ".yml", ".example", ".gs", ".sh", ".mako", ".txt"}


def is_dropped_key(key: str) -> bool:
    return key.startswith("_") or key.startswith("internal_")


def public_config(value):
    if isinstance(value, list):
        return [public_config(item) for item in value]
    if isinstance(value, dict):
        return {key: public_config(item) for key, item in value.items() if not is_dropped_key(key)}
    return value


def all_keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from all_keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from all_keys(item)


def all_numbers(value):
    if isinstance(value, bool):
        return
    if isinstance(value, (int, float)):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from all_numbers(item)
    elif isinstance(value, list):
        for item in value:
            yield from all_numbers(item)


def frontend_copy() -> dict:
    text = FRONTEND_COPY.read_text(encoding="utf-8")
    return json.loads(text[text.index("{"): text.rindex("}") + 1])


def internal_numbers() -> set[float]:
    if not INTERNAL_NUMBERS.exists():
        return set()
    return {number for number in all_numbers(json.loads(INTERNAL_NUMBERS.read_text(encoding="utf-8")))}


def git(*args: str) -> list[str] | None:
    try:
        result = subprocess.run(["git", "-C", str(ROOT), "-c", "core.quotepath=off", *args],
                                capture_output=True, text=True, encoding="utf-8", check=True)
    except (OSError, subprocess.CalledProcessError):
        return None
    return [line for line in result.stdout.splitlines() if line.strip()]


def scanned_files() -> list[str]:
    tracked = git("ls-files", "backend", "frontend") or []
    sent = git("diff", "--name-only", "--diff-filter=AM", COPY_BASE_COMMIT, "HEAD") or []  # None outside this repo
    files = {path for path in tracked + sent if path not in NOT_SENT_TO_GITHUB}
    files.discard("backend/tests/test_no_internal_numbers.py")  # this file names the words it looks for
    return sorted(path for path in files if Path(path).suffix in TEXT_SUFFIXES and (ROOT / path).is_file())


def test_config_files_have_no_internal_keys():
    for path in (BACKEND_CONFIG, FRONTEND_COPY):
        config = json.loads(BACKEND_CONFIG.read_text(encoding="utf-8")) if path == BACKEND_CONFIG else frontend_copy()
        leaked = [key for key in all_keys(config) if FORBIDDEN_KEY.search(key)]
        assert leaked == [], f"{path.name} has internal keys: {leaked}"


def test_frontend_copy_is_exactly_the_public_part_of_the_config():
    backend = json.loads(BACKEND_CONFIG.read_text(encoding="utf-8"))
    copy = frontend_copy()
    assert copy == public_config(backend), "run `npm run sync-config` in frontend/"
    assert not [key for key in all_keys(copy) if is_dropped_key(key)]


def test_no_internal_number_in_frontend_copy():
    secret = internal_numbers()
    if not secret:
        pytest.skip(".internal-numbers.json not present (only on the owner's machine)")
    leaked = sorted(set(all_numbers(frontend_copy())) & secret)
    assert leaked == [], "internal numbers found in the browser bundle config"


def test_no_cost_or_fee_amounts_in_committed_or_github_files():
    assert scanned_files(), "nothing scanned: git not available?"
    secret = internal_numbers()
    secret_near_word = [
        re.compile(rf"{WORDS}[^\n]{{0,60}}?(?<![\d.]){int(n) if float(n).is_integer() else n}(?![\d.])"
                   rf"|(?<![\d.]){int(n) if float(n).is_integer() else n}(?![\d.])[^\n]{{0,30}}?{WORDS}", re.I)
        for n in secret
    ]
    problems = []
    for path in scanned_files():
        for number, line in enumerate((ROOT / path).read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
            if WORD_NEAR_AMOUNT.search(line) or any(pattern.search(line) for pattern in secret_near_word):
                problems.append(f"{path}:{number}")  # never print the line: it may hold the number
    assert problems == [], f"cost/fee/margin amounts found in: {problems}"


# --- the guard itself must catch leaks (made-up numbers, never the real ones) -----------------

@pytest.mark.parametrize("line", ["Product cost: 47 MAD", "CPA target 33 DH", "Profit Margin: 41%", "frais de service 71 DH", "تكلفة المنتج 47 درهم"])
def test_guard_catches_cost_wording_next_to_an_amount(line):
    assert WORD_NEAR_AMOUNT.search(line)


@pytest.mark.parametrize("line", ["margin: 0 auto; width: 100%", "margin-inline: 5%", "delivery_fee_mad: 30", "What the same boxes cost bought one by one"])
def test_guard_ignores_layout_and_customer_prices(line):
    assert not WORD_NEAR_AMOUNT.search(line)


def test_public_config_drops_internal_and_note_keys():
    config = {"_readme": "x", "internal_delivery_cost_mad": 71, "products": {"a": {"unit_price_mad": 10, "internal_x": 1}}}
    assert public_config(config) == {"products": {"a": {"unit_price_mad": 10}}}
