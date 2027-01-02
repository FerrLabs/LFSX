# Reclaiming space

Objects are written and never removed on their own. A repository that rewrites history, drops a
branch or replaces a large asset leaves the old blobs behind, and the disk only grows.

The server cannot decide what is still needed: it never sees your Git history. So you tell it.
The [`lfsx`](../cli/) command does it from a clone:

```bash
lfsx --url https://lfs.example.com gc --repo my-org/my-project --dry-run
```

Same command without `--dry-run` to actually free the space.

Whatever the clone does not know about is swept once past the grace period, so `gc` makes the clone
know everything before it builds the keep list:

- It fetches every branch and tag from `origin`, pruning the ones that are gone.
- It fetches the pull and merge request refs (`refs/pull/*`, `refs/merge-requests/*`) into
  `refs/lfsx/`, since a review can stay open longer than the grace period. `--no-review-refs`
  leaves them out, which sweeps objects only an open review still uses.
- It refuses a shallow clone, and a clone whose `remote.origin.fetch` is not a wildcard over
  `refs/heads/*` (a `--single-branch` clone), either of which would retain a fraction of what it
  should.
- `--url` and `--repo` are read from the clone's `lfs.url` (git config, then a committed `.lfsconfig`) when not given, and refused
  when they name another server or repository than the clone does.

Under it is one endpoint, if you would rather call it yourself. `retain` takes the set of object
ids the repository still references and sweeps everything else:

```bash
git lfs ls-files --all --long \
  | cut -d' ' -f1 \
  | jq -Rs '{ oids: (split("\n") - [""]), dry_run: true }' \
  | curl -sS -u "git:$GITHUB_TOKEN" -H 'content-type: application/json' \
      --data @- https://lfs.example.com/my-org/my-project/objects/retain
```

`--all` walks every ref, so the set covers every commit still reachable, which is the point: run
this from a full clone, not a shallow one, or you will retain a fraction of what you should.

The list is read in one request of up to 64 MiB, about a million object ids. Past that the server
answers `413` without reading it. Releases before the fix for
[#451](https://github.com/FerrLabs/LFSX/issues/451) stopped at 2 MiB, about 31,000 ids, which a
large repository passes long before it runs out of disk.

Every id must be a lowercase hex sha256 digest. One that is not, an uppercase digest included, is
refused with `422` and nothing is swept, since an id the server cannot match would let its object
be collected. The request also takes one of the server's transfer slots until it answers, so on a
saturated server it answers `503` with `Retry-After` like an upload does.

It answers with what it would free, and frees nothing until you drop `dry_run`:

```json
{ "swept": 42, "bytes": 3221225472, "within_grace": 3, "dry_run": true }
```

Two safeguards, because this deletes data. An object is uploaded *before* the commit referencing
it is pushed, so anything touched within `LFSX_GC_GRACE` (two weeks by default, matching git's own
`gc.pruneExpire`) is never taken: that is the `within_grace` count. And a transfer still in
flight is skipped, since staging files are not objects yet.

Objects go, the fanout directories they lived in stay: an inode and a block per prefix, reused by
the next object that hashes into it. Removing them raced every upload: a push creates its fanout
directory, and until the staging file lands that directory is empty, so a collection running
alongside could take it and fail a push on a directory made moments earlier for that push.

An upload streams into a `.part` file next to its destination and is renamed on success. A process
kill or a host crash mid-transfer leaves one behind, and nothing used to reclaim it. The server now
sweeps them at boot (a crash is exactly what strands them) and hourly after that, logging the
count and the bytes it recovered.

`LFSX_STAGING_MAX_AGE` has to stay above the longest transfer you expect to serve: a `.part` file
younger than that is not litter, it is an upload in flight, and removing it would break a client
doing nothing wrong. A day is generous for a multi-gigabyte push on a home upstream.

Both are worth understanding before you shorten the grace period: an empty `oids` set legitimately
means *nothing is referenced any more*, and outside the grace window that sweeps the repository
clean. Run it dry first.

Which is why the two halves ask for different rights. The dry run needs push rights: it is a read
of what collection would free, and any contributor may ask. Collecting for real unlinks objects,
so it needs the level the forge treats as administrative, admin on GitHub and Gitea, Maintainer or
Owner on GitLab, the same level that force-opens a lock. A `$GITHUB_TOKEN` from a routine CI job
will preview collection and be refused the real thing.

## Removing specific objects now

For a leaked secret, a takedown notice or an erasure request, `retain` is the wrong tool: it needs
the list of everything to keep, and the grace period protects exactly the object that has to go.
`purge` takes the ids to remove and ignores the grace period:

```bash
lfsx --url https://lfs.example.com purge --repo my-org/my-project --dry-run <oid>...
```

```bash
curl -sS -u "git:$GITHUB_TOKEN" -H 'content-type: application/json' \
  --data '{ "oids": ["<oid>"], "dry_run": true }' \
  https://lfs.example.com/my-org/my-project/objects/purge
```

```json
{ "objects": [ { "oid": "...", "status": "purged", "bytes": 4096 } ], "dry_run": true }
```

It needs the administrative level, dry run included, takes at most 1000 ids per request, and
refuses the whole request with `422` if one of them is not a lowercase hex sha256 digest. Every
real purge is on the [audit trail](observability.md#audit-trail), one event per object. The id is
on the `oid` line of the pointer file: `git show <commit>:<path>`.

| `status` | Meaning |
|---|---|
| `purged` | the bytes are gone from the store (in a dry run, would be) |
| `unlinked` | this repository no longer holds the object, but the bytes stay because another one does |
| `absent` | this repository does not hold it and there was nothing to remove |
| `failed` | something could not be deleted; the server log says what, and running it again finishes the job |

The response is `200` even when an object `failed`, so read the statuses. `lfsx purge` exits
non-zero on any failure.

Only the named repository is touched. An `unlinked` object is still served to every other
repository holding it: purge it from each one. On a bucket the server log names the claim keys
(`.refs/<oid>/<org>/<repo>`) keeping the bytes. Purging a repository named there clears a leftover
claim even if it no longer lists the object.

What `purge` does not do:

- **It does not block the object.** Anyone with push rights and a local copy can push the same id
  again, including `git lfs push --all` from an old clone. Rewrite the Git history, clean the
  clones and CI caches, and rotate a leaked credential whatever else you do.
- A download already in flight finishes. A pre-signed download URL handed out earlier stays valid
  until it expires (30 minutes): it fails once the bytes are deleted, and keeps working while they
  are `unlinked`. A pre-signed upload URL still accepts its bytes, which amounts to a new push.
- The [read cache](buckets.md#a-local-copy-of-what-the-bucket-serves) is cleared only on the
  replica that answered. Other replicas no longer serve the object for this repository, but keep
  the file, named after the id, in their cache directory until it is evicted: delete it there.
- Bucket versioning, soft delete, replicas, snapshots and backups keep their own copies. A
  versioned bucket only records a delete marker: remove the noncurrent versions of
  `.content/<aa>/<bb>/<oid>` with the provider's tools.
- A `.part` file left by an interrupted upload can be partial or a second name for the whole
  object, so `purged` bytes can stay on disk until `LFSX_STAGING_MAX_AGE` reclaims it.
- A `compress` or `dedupe` running on the same repository skips objects purged under it, but not
  in the instant between that check and its rename: run `purge` again afterwards to check.
- On a bucket, any push of the same object, to the same repository or another one, in the instant
  it is being deleted can be left holding a claim on nothing, the same narrow window
  [collection](buckets.md) has. That repository answers that it already holds the object, so purge
  the id there before pushing it again.

## On a schedule

A scheduled job in the repository's CI keeps the disk from growing without anyone running `gc` by
hand. It needs an admin token (see above), so it cannot use the job's own `GITHUB_TOKEN`: store one
as a secret and pass it as `LFSX_TOKEN`, the only variable `lfsx` reads a token from.

```yaml
name: lfsx gc
on:
  schedule:
    - cron: '0 3 * * 0'
  workflow_dispatch:

jobs:
  gc:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          token: ${{ secrets.LFSX_TOKEN }}
      - run: git config lfs.url https://lfs.example.com/${{ github.repository }}
      - run: npm install -g @ferrlabs/lfsx
      - run: lfsx gc
        env:
          LFSX_TOKEN: ${{ secrets.LFSX_TOKEN }}
```

The `git config lfs.url` step is only needed when the repository has no committed `.lfsconfig`. `fetch-depth: 0` gives the full clone `gc` insists on, and the checkout keeps the wildcard fetch
refspec. Run it with `--dry-run` for a few weeks first and read the report.
