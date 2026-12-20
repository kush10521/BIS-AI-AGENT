"""Build rich, relationship-joined Qdrant chunks JSONL from curated BIS CSVs.

Every chunk is assembled strictly from populated canonical fields in
`data/curated/00_MASTER/` enriched with linked records from
`data/curated/90_RELATIONSHIPS/` — zero invented text — following the exact
16-field contract in `data/curated/QDRANT_READY/PAYLOAD_SCHEMA.csv`.

Includes (by default):
  - All core BIS master & manual tables (4,977 base records)
  - Hallmarking centres (2,244) + joined scope items
  - FMCS foreign manufacturers / licences (3,135)
  - Joined relationships on Standards, Products, QCOs, Labs, and Hallmarking Centres

Usage:
    python ingestion/loaders/qdrant/build_chunks_from_masters.py
    python ingestion/loaders/qdrant/build_chunks_from_masters.py --no-directory-rows
"""
from collections import defaultdict
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import config  # noqa: E402

MASTER_DIR = os.path.join(config.DATA_DIR, "00_MASTER")
REL_DIR = os.path.join(config.DATA_DIR, "90_RELATIONSHIPS")

# Internal bookkeeping columns never worth embedding as prose.
SKIP_COLS = {
    "source_file_id", "source_file", "source_sheet", "source_row",
    "record_disposition", "raw_row_json", "raw_is_number_variants",
    "source_product_ids", "source_scope_ids", "source_lab_ids",
    "null_class", "sha256",
}

CORE_SOURCES = [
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

DIRECTORY_SOURCES = [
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


def _add_unique(bucket, key, val):
    v = _clean(val)
    if not v:
        return
    lst = bucket[key]
    if v not in lst:
        lst.append(v)


def _read_rel(filename):
    path = os.path.join(REL_DIR, filename)
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def load_relationship_indexes():
    """Build lightweight in-memory join maps from 90_RELATIONSHIPS/ CSVs."""
    idx = {
        "is_products": defaultdict(list),
        "is_qcos": defaultdict(list),
        "is_schemes": defaultdict(list),
        "is_tests": defaultdict(list),
        "is_labs": defaultdict(list),
        "is_manuals": defaultdict(list),
        "is_related": defaultdict(list),
        "prod_is": defaultdict(list),
        "prod_qcos": defaultdict(list),
        "prod_schemes": defaultdict(list),
        "qco_is": defaultdict(list),
        "qco_products": defaultdict(list),
        "qco_schemes": defaultdict(list),
        "lab_is": defaultdict(list),
        "lab_tests": defaultdict(list),
        "hm_scope": defaultdict(list),
    }

    for r in _read_rel("IS_PRODUCT_MAPPING.csv"):
        is_id, pid = _clean(r.get("is_id")), _clean(r.get("product_id"))
        if is_id:
            _add_unique(idx["is_products"], is_id, r.get("product_name"))
        if pid:
            _add_unique(idx["prod_is"], pid, r.get("canonical_is_number"))

    for r in _read_rel("IS_QCO_MAPPING.csv"):
        is_id, qid = _clean(r.get("is_id")), _clean(r.get("qco_id"))
        if is_id:
            _add_unique(idx["is_qcos"], is_id, r.get("qco_number"))
        if qid:
            _add_unique(idx["qco_is"], qid, r.get("canonical_is_number"))

    for r in _read_rel("IS_SCHEME_MAPPING.csv"):
        is_id = _clean(r.get("is_id"))
        if is_id:
            _add_unique(idx["is_schemes"], is_id, r.get("scheme_name"))

    for r in _read_rel("IS_TEST_MAPPING.csv"):
        is_id = _clean(r.get("is_id"))
        if is_id:
            _add_unique(idx["is_tests"], is_id, r.get("test_name"))

    for r in _read_rel("IS_LAB_TEST_MAPPING.csv"):
        is_id, lid = _clean(r.get("is_id")), _clean(r.get("lab_id"))
        if is_id:
            _add_unique(idx["is_labs"], is_id, r.get("lab_name"))
        if lid:
            _add_unique(idx["lab_is"], lid, r.get("canonical_is_number"))
            _add_unique(idx["lab_tests"], lid, r.get("test_name"))

    for r in _read_rel("IS_PRODUCT_MANUAL_MAPPING.csv"):
        is_id = _clean(r.get("is_id"))
        if is_id:
            _add_unique(idx["is_manuals"], is_id, r.get("manual_title"))

    for r in _read_rel("IS_RELATED_IS.csv"):
        is_id = _clean(r.get("is_id"))
        if is_id:
            _add_unique(idx["is_related"], is_id, r.get("related_canonical_is_number"))

    for r in _read_rel("QCO_PRODUCT_MAPPING.csv"):
        qid, pid = _clean(r.get("qco_id")), _clean(r.get("product_id"))
        if qid:
            _add_unique(idx["qco_products"], qid, r.get("product_name"))
        if pid:
            _add_unique(idx["prod_qcos"], pid, r.get("qco_number"))

    for r in _read_rel("QCO_SCHEME_MAPPING.csv"):
        qid = _clean(r.get("qco_id"))
        if qid:
            _add_unique(idx["qco_schemes"], qid, r.get("scheme_name"))

    for r in _read_rel("SCHEME_PRODUCT_MAPPING.csv"):
        pid = _clean(r.get("product_id"))
        if pid:
            _add_unique(idx["prod_schemes"], pid, r.get("scheme_name"))

    for r in _read_rel("HALLMARKING_CENTRE_SCOPE.csv"):
        cid = _clean(r.get("centre_id"))
        if cid:
            _add_unique(idx["hm_scope"], cid, r.get("scope_item"))

    return idx


def _fmt_rel(label, items, cap=12):
    if not items:
        return ""
    head = items[:cap]
    extra = len(items) - len(head)
    text = ", ".join(head)
    if extra > 0:
        text += " (+%d more)" % extra
    return "%s: %s" % (label, text)


def relationship_parts(doc_type, row, rel):
    """Return high-signal joined relationship snippets for a record."""
    extra = []
    if doc_type == "IS_STANDARD":
        key = _clean(row.get("is_id"))
        extra = [
            _fmt_rel("Linked Products", rel["is_products"].get(key), 12),
            _fmt_rel("Linked QCOs", rel["is_qcos"].get(key), 8),
            _fmt_rel("Linked Schemes", rel["is_schemes"].get(key), 8),
            _fmt_rel("Required Tests", rel["is_tests"].get(key), 18),
            _fmt_rel("Recognized Labs", rel["is_labs"].get(key), 10),
            _fmt_rel("Product Manuals", rel["is_manuals"].get(key), 4),
            _fmt_rel("Related Standards", rel["is_related"].get(key), 10),
        ]
    elif doc_type == "PRODUCT":
        key = _clean(row.get("product_id"))
        extra = [
            _fmt_rel("Applicable Standards", rel["prod_is"].get(key), 12),
            _fmt_rel("Linked QCOs", rel["prod_qcos"].get(key), 8),
            _fmt_rel("Linked Schemes", rel["prod_schemes"].get(key), 8),
        ]
    elif doc_type == "QCO":
        key = _clean(row.get("qco_id"))
        extra = [
            _fmt_rel("Covered Standards", rel["qco_is"].get(key), 15),
            _fmt_rel("Covered Products", rel["qco_products"].get(key), 15),
            _fmt_rel("Schemes", rel["qco_schemes"].get(key), 8),
        ]
    elif doc_type == "LABORATORY":
        key = _clean(row.get("lab_id"))
        extra = [
            _fmt_rel("Covered Standards", rel["lab_is"].get(key), 15),
            _fmt_rel("Covered Tests", rel["lab_tests"].get(key), 15),
        ]
    elif doc_type == "HALLMARKING_CENTRE":
        key = _clean(row.get("hm_id"))
        extra = [_fmt_rel("Hallmarking Scope", rel["hm_scope"].get(key), 12)]
    return [x for x in extra if x]


def build_content(doc_type, row, rel):
    parts = []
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
    parts.extend(relationship_parts(doc_type, row, rel))
    # Cap comfortably inside BGE-M3's 1024-token window
    return " | ".join(parts)[:3200]


def main(include_directory=True):
    specs = list(CORE_SOURCES) + (DIRECTORY_SOURCES if include_directory else [])
    rel = load_relationship_indexes()
    os.makedirs(os.path.dirname(config.CHUNKS), exist_ok=True)

    counts = {}
    seq = 0
    enriched = 0
    with open(config.CHUNKS, "w", encoding="utf-8") as out:
        for fname, doc_type, crumb_root, sec_col, title_col, is_id_col, is_num_col in specs:
            path = os.path.join(MASTER_DIR, fname)
            if not os.path.exists(path):
                print("[build] missing %s - skipped" % fname)
                continue
            written = 0
            with open(path, encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    if relationship_parts(doc_type, row, rel):
                        enriched += 1
                    content = build_content(doc_type, row, rel)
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

    print("\n[build] wrote %d chunks (%d enriched with relationships) -> %s"
          % (seq, enriched, config.CHUNKS))
    return seq


if __name__ == "__main__":
    main(include_directory="--no-directory-rows" not in sys.argv[1:])
