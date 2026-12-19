"""Rebuild Qdrant chunks JSONL directly from curated BIS master CSVs.

Used when the original frozen `qdrant_chunks.jsonl` is unavailable.
Every chunk is assembled strictly from populated canonical fields in
`data/curated/00_MASTER/` — zero invented text — and follows the exact
16-field contract in `data/curated/QDRANT_READY/PAYLOAD_SCHEMA.csv`.

Usage (from repo root or ingestion/):
    python ingestion/loaders/qdrant/build_chunks_from_masters.py
"""
import csv
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import config  # noqa: E402

MASTER_DIR = os.path.join(config.DATA_DIR, "00_MASTER")

# Internal bookkeeping columns never worth embedding as prose.
SKIP_COLS = {
    "source_file_id", "source_file", "source_sheet", "source_row",
    "record_disposition", "raw_row_json", "raw_is_number_variants",
    "source_product_ids", "source_scope_ids", "source_lab_ids",
    "null_class", "sha256",
}

SOURCES = [
    ("IS_MASTER.csv", "IS_STANDARD", "Standard", "canonical_is_number", "title", "is_id", "canonical_is_number"),
    ("PRODUCT_MASTER.csv", "PRODUCT", "Product", "product_category", "product_name", "", ""),
    ("QCO_MASTER.csv", "QCO", "Quality Control Order", "qco_number", "qco_name", "is_id", "canonical_is_number"),
    ("SCHEME_MASTER.csv", "SCHEME", "Certification Scheme", "scheme_code", "scheme_name", "", ""),
    ("PRODUCT_MANUAL_MASTER.csv", "PRODUCT_MANUAL", "Product Manual", "document_scope", "manual_title", "is_id", "canonical_is_number"),
    ("PRODUCT_MANUAL_REQUIREMENTS.csv", "PRODUCT_MANUAL", "Product Manual > Requirements", "section_category", "manual_title", "is_id", "canonical_is_number"),
    ("PRODUCT_MANUAL_TESTING.csv", "PRODUCT_MANUAL", "Product Manual > Testing", "section_category", "manual_title", "is_id", "canonical_is_number"),
    ("PRODUCT_MANUAL_SAMPLING.csv", "PRODUCT_MANUAL", "Product Manual > Sampling", "section_category", "manual_title", "is_id", "canonical_is_number"),
    ("PRODUCT_MANUAL_MARKING.csv", "PRODUCT_MANUAL", "Product Manual > Marking", "section_category", "manual_title", "is_id", "canonical_is_number"),
    ("PRODUCT_MANUAL_INFRASTRUCTURE.csv", "PRODUCT_MANUAL", "Product Manual > Infrastructure", "section_category", "manual_title", "is_id", "canonical_is_number"),
    ("TEST_MASTER.csv", "TEST_METHOD", "Test Method", "test_parameter", "test_name", "method_standard_is_id", "test_method_standard"),
    ("LAB_MASTER.csv", "LABORATORY", "Recognized Laboratory", "state", "lab_name", "", ""),
    ("LAB_SCOPE.csv", "LABORATORY", "Laboratory Scope", "test_name", "product_name", "is_id", "canonical_is_number"),
    ("DOCUMENT_MASTER.csv", "DOCUMENT", "Official Document", "document_type", "title", "is_id", "canonical_is_number"),
    ("FAQ_MASTER.csv", "FAQ", "FAQ", "faq_category", "question", "", ""),
    ("LEGAL_MASTER.csv", "LEGAL", "Legal Instrument", "legal_instrument_type", "title", "", ""),
    ("NOTIFICATION_MASTER.csv", "NOTIFICATION", "Notification", "notification_category", "title", "", ""),
]

# Optional flag `--include-directory-rows` also adds FMCS (3,135) & Hallmarking (2,244)
# rows; skipped by default because SQL lookups handle directory queries faster & cheaper.
EXTRA_SOURCES = [
    ("HALLMARKING_MASTER.csv", "HALLMARKING_CENTRE", "Hallmarking Centre", "state", "centre_name", "", ""),
    ("FMCS_MASTER.csv", "FMCS_LICENCE", "FMCS Licence", "country", "manufacturer_name", "is_id", "canonical_is_number"),
]


def _clean(v):
    s = str(v or "").strip()
    if s.upper() in ("", "NULL", "NONE", "NAN", "N/A"):
        return ""
    return " ".join(s.split())


def _label(col):
    return col.replace("_", " ").strip().title()


def build_content(doc_type, row):
    parts = []
    # Put high-signal FAQ Q&A cleanly first
    if doc_type == "FAQ":
        q, a = _clean(row.get("question")), _clean(row.get("answer"))
        if q:
            parts.append("Question: %s" % q)
        if a:
            parts.append("Answer: %s" % a)
    for col, raw in row.items():
        if col in SKIP_COLS or col.endswith("_precision") or col.endswith("_normalized"):
            continue
        if doc_type == "FAQ" and col in ("question", "answer"):
            continue
        val = _clean(raw)
        if not val or val.startswith("{"):
            continue
        parts.append("%s: %s" % (_label(col), val))
    text = " | ".join(parts)
    # Keep chunks crisp for BGE-M3 max sequence length (1024 tokens)
    return text[:3000]


def main(include_directory=False):
    import json

    specs = list(SOURCES) + (EXTRA_SOURCES if include_directory else [])
    os.makedirs(os.path.dirname(config.CHUNKS), exist_ok=True)

    counts = {}
    seq = 0
    with open(config.CHUNKS, "w", encoding="utf-8") as out:
        for fname, doc_type, crumb_root, sec_col, title_col, is_id_col, is_num_col in specs:
            path = os.path.join(MASTER_DIR, fname)
            if not os.path.exists(path):
                print("[build] missing %s - skipped" % fname)
                continue
            written = 0
            with open(path, encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    content = build_content(doc_type, row)
                    if len(content) < 40:
                        continue
                    seq += 1
                    title = _clean(row.get(title_col)) or _clean(row.get("product_name")) or fname
                    section = _clean(row.get(sec_col)) or crumb_root
                    is_id = _clean(row.get(is_id_col)) if is_id_col else ""
                    is_num = _clean(row.get(is_num_col)) if is_num_col else ""
                    doc_id = _clean(row.get("document_id"))
                    clause = _clean(row.get("clause")) or _clean(row.get("clause_reference"))
                    source_url = _clean(row.get("source_url")) or _clean(row.get("url"))
                    version = _clean(row.get("version")) or _clean(row.get("manual_version"))
                    eff_date = (
                        _clean(row.get("effective_date"))
                        or _clean(row.get("publication_date"))
                        or _clean(row.get("notification_date"))
                        or _clean(row.get("revision_date"))
                    )
                    sha = _clean(row.get("sha256"))
                    chunk = {
                        "chunk_id": "CHK-%07d" % seq,
                        "document_id": doc_id,
                        "is_id": is_id,
                        "canonical_is_number": is_num,
                        "document_type": doc_type,
                        "title": title[:300],
                        "section": section[:200],
                        "clause": clause[:120],
                        "page_start": None,
                        "page_end": None,
                        "breadcrumb": ("%s > %s" % (crumb_root, title))[:300],
                        "content": content,
                        "source_url": source_url,
                        "version": version,
                        "effective_date": eff_date,
                        "sha256": sha,
                    }
                    out.write(json.dumps(chunk, ensure_ascii=False) + "\n")
                    written += 1
            counts[fname] = written
            print("  %-38s %6d chunks" % (fname, written))

    print("\n[build] wrote %d chunks -> %s" % (seq, config.CHUNKS))
    return seq


if __name__ == "__main__":
    main(include_directory="--include-directory-rows" in sys.argv[1:])
