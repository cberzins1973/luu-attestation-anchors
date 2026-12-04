# luu-attestation-anchors

Daily Merkle roots of the sealed record kept by [Leadership Under Uncertainty](https://leadershipunderuncertainty.org), a research programme on how AI systems make and revise judgments. Each file publishes the root of one day's tree of record fingerprints, for the programme as a whole (`daily-seals/YYYY-MM-DD.json`) or for one scope (`daily-seals/<scope>/YYYY-MM-DD.json`). The files carry roots and tree shapes only. No record content is published here.

The contents of this repository are dedicated to the public domain under [CC0 1.0](LICENSE).

## Check that a record is included

A proof document names a record, the fingerprints that join it to a daily root, and the file and commit in this repository where that root was published. To check one with Node 18 or later and no other dependencies:

```bash
node examples/verify-inclusion.mjs record-and-proof.json
```

The script re-hashes the record, folds the proof to a root, fetches the published file from this repository at the named commit, and asks GitHub whether that commit is on `main` and when it was pushed. It takes the repository name from its own source, never from the file it is checking. Example proof documents, and the same check running in a browser, are at <https://leadershipunderuncertainty.org/credibility#offline>.

## Tree versions

Each file states how its tree was built in `verification.treeVersion`. A file without that field is a version 1 tree.

**Version 1** covers every seal published before the change. A leaf is a record's fingerprint. Each pair of fingerprints is sorted as hex text, joined and hashed with SHA-256, and an odd last node is paired with itself. Version 1 files are never rebuilt, and their proofs are always checked by these rules.

**Version 2** follows RFC 6962, the construction used by Certificate Transparency logs. A leaf is the SHA-256 of the byte `00` followed by the 32 bytes of a record's fingerprint. A node is the SHA-256 of the byte `01` followed by its left child and then its right child. Pairs are not sorted and no node is paired with itself. A tree of n leaves splits at the largest power of two below n. A proof names the leaf's index and the tree size, which together decide the order in which each step is hashed. These files say `"pairHashingOrder": "rfc6962"`.

`verify-inclusion.mjs` reads the version from the proof document and requires the published file to state the same one. A version 1 proof offered for a version 2 root does not verify. For a version 2 proof the script also requires the tree size in the proof to equal the `leafCount` in the published file.

## Walk the chain

Each file names the root of the seal before it in the same scope. Newer seals also declare, in a `chain` block, how many days between the two had no seal, and no seal is ever back-dated to fill a missing day. The walk also reports a version 1 tree made after a version 2 tree in the same chain as a break. To confirm that every link resolves to a root published here:

```bash
node examples/walk-chain.mjs daily-seals/
```

See [examples/README.md](examples/README.md) for scope sub-chains and sample output.

## Judgment chain heads

Each public judgment keeps two chains of records: one state per day and one record per change. A record is only fixed from outside once its fingerprint is published here, and the daily root is pushed at 23:59 UTC. So the first state and every new change also publish, as soon as they are recorded, the newest fingerprint of each chain, in `judgment-heads/<judgment>/<time>.json` (format `luu-judgment-head/1`). From GitHub's push time for that commit, the record at that position cannot be replaced without the replacement showing. Each file names where to check it, and the daily files from format 1.1 on also list, under `judgmentHeads`, the newest judgment record of each chain the day's tree contains.

Files from format 1.1 (14 October 2026) name their header `about` and their count `summary.recordsSealed`, since a tree holds judgments and other records as well as forecasts, and give the proof endpoint as a full address. Earlier files keep `_meta` and `summary.forecastsSealed`. Nothing published is rewritten.

Programme-wide files from format 1.2 (November 2026) add `summary.recordsByKind`: how many leaves of each kind the tree holds, with the formula baseline forecasts (a fixed blend of market price and base rate, no model involved) counted apart from judgments. The counts always add up to `summary.recordsSealed`.

## Signatures

Once the programme switches signing on, each daily file has a detached signature file beside it: `YYYY-MM-DD.sig.json` (format `luu-anchor-signature/2`). It holds one signature per signing key, each over the exact bytes of the daily file, and each with its algorithm, its public key and that key's SHA-256 fingerprint. The programme signs with a hash-based key (SLH-DSA, the FIPS 205 standard), which rests on hashing, as the fingerprints do, and may add an Ed25519 signature for readers whose tools cannot check SLH-DSA yet. Every signature in the file must verify. To check one:

```bash
node examples/verify-signature.mjs daily-seals/2026-12-15.json <published fingerprint> [<second fingerprint>]
```

Checking the SLH-DSA signature needs Node 24 or later. On an older Node the script checks the Ed25519 signature, says that the other was not checked, and does not report success.

Any key verifies its own signatures, so compare each fingerprint with the ones the programme publishes on its credibility page. A signature shows that a file came from the programme and gives no evidence of when the file was made.

## A second clock: Bitcoin timestamps

From December 2026, each daily file is also submitted to the public OpenTimestamps calendars as it is published. A few hours later, when a calendar's transaction is in a Bitcoin block, the completed proof is published at `timestamps/<path of the daily file>.ots`, for example `timestamps/daily-seals/2026-11-12.json.ots`. To check one, put the daily file and its proof side by side and run the reference client:

```bash
ots verify 2026-11-12.json.ots
```

or drop both files on <https://opentimestamps.org>. The proof shows that the daily file's exact bytes existed no later than that block. For a daily file published before December 2026 the proof was made afterwards, so its block is later than the file's GitHub date and GitHub's record remains the evidence for the earlier day. Its date is set by the Bitcoin network, so it holds even if this repository or the account that owns it disappears.

## What the files can and cannot show

- **Membership only.** A proof shows that a record's fingerprint is one of the leaves under a published root.
- **Not position or count, in version 1 seals.** In a version 1 tree each pair of fingerprints is sorted before it is hashed, and leaves are hashed the same way as the nodes above them, so a proof binds neither where a record sits in the tree nor how many records the tree holds. Comparing the proof's length with the published depth is the check that construction allows.
- **Position, in version 2 seals.** A version 2 proof verifies at one leaf index only, and a leaf cannot be presented as an inner node or the reverse. The proof is also checked against the published `leafCount`. A proof made for a tree of another size fails whenever that size would give the leaf a different path, and for the last leaf every other size does. A proof for an earlier leaf says nothing about the leaves to its right, so a single proof does not establish the count.
- **Self-asserted dates.** Commits are unsigned, and the dates inside the files and commits are the programme's own. From format 1.2 the files themselves can carry a signature (see Signatures), which names their origin but not their date.
- **Outside clocks.** GitHub's record of when a commit was pushed is a time the programme does not control. Where a Bitcoin timestamp has been published for a file, it is a second one, independent of GitHub. Both are upper bounds: a record existed no later than the push, or the block, that fixed its root.
- **Counts are statements.** `leafCount` and `summary.recordsByKind` are the programme's own account of what a tree holds. In neither version does a single proof establish the count, and no proof shows what kinds the other leaves are, so the counts show what was published, not that nothing was left out.
- **Late publication.** The repository was created on 31 May 2026. Files dated January to April 2026 were first committed on 28 July 2026, so for those days the outside clock can only date the record to late July.
