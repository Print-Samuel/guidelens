# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Minimal FASTA reading and sequence helpers (standard library only)."""
from __future__ import annotations

import gzip
import re
from pathlib import Path
from typing import Iterator, Tuple, Union

_COMP = str.maketrans("ACGTN", "TGCAN")
_CLEAN = str.maketrans({chr(i): "N" for i in range(256) if chr(i) not in "ACGT"})
_REGION = re.compile(r"^([^:\s]+):([\d,]+)-([\d,]+)$")


def revcomp(seq: str) -> str:
    """Reverse complement of an upper-case ACGTN sequence."""
    return seq.translate(_COMP)[::-1]


def _open(path: Union[str, Path]):
    p = str(path)
    return gzip.open(p, "rt") if p.endswith(".gz") else open(p, "r")


def read_fasta(path: Union[str, Path]) -> Iterator[Tuple[str, str]]:
    """Yield (name, sequence) per record. The name is the first word of the header; the
    sequence is upper-case with every non-ACGT character turned into N."""
    name = None
    chunks = []
    with _open(path) as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            if line.startswith(">"):
                if name is not None:
                    yield name, "".join(chunks).upper().translate(_CLEAN)
                header = line[1:].strip()
                name = header.split()[0] if header else ""
                chunks = []
            elif name is not None:
                chunks.append(line)
        if name is not None:
            yield name, "".join(chunks).upper().translate(_CLEAN)


def parse_region(text: str) -> Tuple[str, int, int]:
    """Parse 'Chr1:1000-2000' (1-based, inclusive) into (name, start, end)."""
    m = _REGION.match(text.strip())
    if not m:
        raise ValueError(f"invalid region {text!r}: expected NAME:START-END, e.g. Chr1:1000-2000")
    start, end = int(m.group(2).replace(",", "")), int(m.group(3).replace(",", ""))
    if start < 1 or start > end:
        raise ValueError(f"invalid region {text!r}: start ({start}) must be >= 1 and <= end ({end})")
    return m.group(1), start, end


def extract_region(path: Union[str, Path], name: str, start: int, end: int) -> str:
    """Return the 1-based inclusive region of one FASTA record."""
    for rec_name, seq in read_fasta(path):
        if rec_name == name:
            if end > len(seq):
                raise ValueError(f"region {name}:{start}-{end} runs past the end of {name} ({len(seq)} bp)")
            return seq[start - 1:end]
    raise ValueError(f"sequence {name!r} not found in {path}")
