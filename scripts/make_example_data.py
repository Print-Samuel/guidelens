"""Generate the small synthetic example genome and target (deterministic, no real data).

The genome is random sequence with a few planted near-copies of a designed site, so the
off-target search has something to find: one copy with 2 mismatches near the PAM-distal end,
one with 1 mismatch in the seed, and an exact second copy for a multi-copy guide.
"""
import random
from pathlib import Path

rng = random.Random(2026)
BASES = "ACGT"
COMP = str.maketrans("ACGT", "TGCA")


def rand(n):
    return "".join(rng.choice(BASES) for _ in range(n))


def rc(s):
    return s.translate(COMP)[::-1]


def mutate(site, positions):
    s = list(site)
    for p in positions:
        s[p] = rng.choice([b for b in BASES if b != s[p]])
    return "".join(s)


# a unique, well-designed protospacer + PAM that sits in the target region of chr1
unique = "GACCTGATCGGATACCTGAC" + "TGG"
# a second guide that is present twice (multi-copy)
multi = "GTCAAGCTAGCTAGGATCCA" + "AGG"

chr1 = rand(1000) + rand(60) + unique + rand(60) + multi + rand(60) + rand(3000)
chr2 = (rand(4000) + mutate(unique[:20], [1, 4]) + "CGG"          # 2 mismatches, PAM-distal
        + rand(500) + rc(mutate(unique[:20], [18]) + "AGG")        # 1 mismatch in the seed, minus strand
        + rand(500) + multi + rand(2000))

out = Path(__file__).resolve().parent.parent / "data"
out.mkdir(exist_ok=True)
with open(out / "example_genome.fa", "w") as fh:
    for name, seq in (("chr1", chr1), ("chr2", chr2)):
        fh.write(f">{name} synthetic\n")
        for i in range(0, len(seq), 70):
            fh.write(seq[i:i + 70] + "\n")
print("chr1 target region:", f"chr1:1000-{1000 + 60 + 23 + 60 + 23 + 60}", "unique site at", 1060 + 1)
