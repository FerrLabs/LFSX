use super::Cache;
use crate::oid::Oid;

fn oid(seed: u8) -> Oid {
    Oid::parse(&hex::encode([seed; 32])).expect("a digest")
}

fn cache(root: &tempfile::TempDir, ceiling: u64) -> Cache {
    Cache::new(root.path().join("cache"), ceiling).expect("a cache directory")
}

async fn fill(cache: &Cache, oid: &Oid, bytes: &[u8]) {
    let chunk = axum::body::Bytes::copy_from_slice(bytes);
    cache
        .fill(
            oid,
            bytes.len() as u64,
            futures_util::stream::once(async { Ok(chunk) }),
        )
        .await
        .expect("the object is cached");
}

async fn read(file: tokio::fs::File) -> Vec<u8> {
    use tokio::io::AsyncReadExt;

    let mut bytes = Vec::new();
    tokio::io::BufReader::new(file)
        .read_to_end(&mut bytes)
        .await
        .expect("the cached file reads");

    bytes
}

#[tokio::test]
async fn an_object_comes_back_byte_for_byte() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    let payload = b"a mesh nobody wants to fetch twice".repeat(64);

    fill(&cache, &oid(1), &payload).await;
    let cached = cache.open(&oid(1)).await.expect("the object is cached");

    assert_eq!(read(cached).await, payload);
}

#[tokio::test]
async fn an_object_that_was_never_cached_is_a_miss() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);

    assert!(cache.open(&oid(2)).await.is_none());
    assert_eq!(cache.stats().misses, 1);
}

// The one failure a cache must not turn into a corrupt download. Nothing here
// hashes to the object identifier, because what is cached is the stored form,
// so the digest written beside the bytes is the only thing that can catch a
// truncated or rotted entry.
#[tokio::test]
async fn a_corrupted_entry_is_discarded_rather_than_served() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    let payload = b"an asset that will be tampered with".to_vec();

    fill(&cache, &oid(3), &payload).await;
    let path = root.path().join("cache").join(oid(3).to_string());
    tokio::fs::write(&path, b"not what was stored")
        .await
        .unwrap();

    assert!(
        cache.open(&oid(3)).await.is_none(),
        "a cached file that fails its digest must never reach a client"
    );
    assert!(
        !path.exists(),
        "and it must be gone, so the next reader fills it from the bucket again"
    );
}

// A truncated file is what a crash mid-write would leave if the rename were not
// the thing that publishes an entry, so it is worth pinning separately.
#[tokio::test]
async fn a_truncated_entry_is_discarded_too() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);

    fill(&cache, &oid(4), &b"a whole object".repeat(32)).await;
    let path = root.path().join("cache").join(oid(4).to_string());
    tokio::fs::write(&path, b"a whole").await.unwrap();

    assert!(cache.open(&oid(4)).await.is_none());
}

// The ceiling is the promise that this cannot fill the volume the server also
// stages uploads on.
#[tokio::test]
async fn the_ceiling_evicts_what_was_used_longest_ago() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 200);
    let payload = [7u8; 100];

    fill(&cache, &oid(5), &payload).await;
    fill(&cache, &oid(6), &payload).await;

    // Reaching for the older one makes it the recent one, so the next fill has
    // to take the other.
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert!(cache.open(&oid(5)).await.is_some());

    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    fill(&cache, &oid(7), &payload).await;

    assert!(
        cache.open(&oid(5)).await.is_some(),
        "the object somebody just read is the one worth keeping"
    );
    assert!(
        cache.open(&oid(6)).await.is_none(),
        "and the one nobody has touched since it arrived is the one to drop"
    );
    assert!(cache.stats().bytes <= 200);
}

// Two clients racing for the same cold object must produce one fetch, not two.
#[tokio::test]
async fn only_one_caller_fills_an_object() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);

    assert!(cache.claim(&oid(8)));
    assert!(
        !cache.claim(&oid(8)),
        "the second reader leaves the fetch to the first"
    );

    cache.release(&oid(8));
    assert!(
        cache.claim(&oid(8)),
        "and once it is done the object can be filled again"
    );
}

// An object nothing could keep must not be fetched at all: filling it would
// evict every other entry and then itself, and the next download would do it
// again.
#[tokio::test]
async fn an_object_larger_than_the_ceiling_is_not_worth_caching() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 100);

    assert!(cache.fits(100));
    assert!(!cache.fits(101));
}

// A body that stops early without an error would otherwise be cached as a whole
// object whose digest matches its own truncation.
#[tokio::test]
async fn a_short_body_is_refused_rather_than_cached() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    let chunk = axum::body::Bytes::from_static(b"only half of it");

    let filled = cache
        .fill(
            &oid(9),
            1024,
            futures_util::stream::once(async { Ok(chunk) }),
        )
        .await;

    assert!(filled.is_err());
    assert!(cache.open(&oid(9)).await.is_none());
    assert_eq!(cache.stats().bytes, 0);
}

fn incoming(root: &tempfile::TempDir) -> Vec<String> {
    std::fs::read_dir(root.path().join("cache"))
        .unwrap()
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| name.starts_with(".incoming-"))
        .collect()
}

#[tokio::test]
async fn a_failed_fill_leaves_no_incoming_file() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    let blocker = root.path().join("cache").join(oid(10).to_string());
    std::fs::create_dir_all(&blocker).unwrap();
    std::fs::write(blocker.join("occupied"), b"x").unwrap();

    let chunk = axum::body::Bytes::from_static(b"payload");
    let filled = cache
        .fill(&oid(10), 7, futures_util::stream::once(async { Ok(chunk) }))
        .await;

    assert!(filled.is_err());
    assert!(incoming(&root).is_empty());
}

#[tokio::test]
async fn a_leftover_incoming_file_is_swept_at_startup() {
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("cache");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join(format!(".incoming-{}", oid(11))), b"half").unwrap();

    let cache = cache(&root, 1 << 20);

    assert!(incoming(&root).is_empty());
    assert_eq!(cache.stats().bytes, 0);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn touching_never_exposes_a_truncated_digest() {
    let root = tempfile::tempdir().unwrap();
    let cache = std::sync::Arc::new(cache(&root, 1 << 20));
    fill(&cache, &oid(12), b"a pack").await;
    let digest = root.path().join("cache").join(format!("{}.b3", oid(12)));
    let expected = std::fs::read_to_string(&digest).unwrap();

    let toucher = {
        let cache = cache.clone();
        tokio::spawn(async move {
            for _ in 0..500 {
                cache.touch(&oid(12)).await;
            }
        })
    };
    while !toucher.is_finished() {
        let seen = std::fs::read_to_string(&digest).unwrap();
        assert_eq!(seen, expected);
    }
    toucher.await.unwrap();
}

#[tokio::test]
async fn touching_moves_the_recency_signal_forward() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    fill(&cache, &oid(13), b"a pack").await;
    let digest = root.path().join("cache").join(format!("{}.b3", oid(13)));
    let past = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    std::fs::File::options()
        .write(true)
        .open(&digest)
        .unwrap()
        .set_modified(past)
        .unwrap();

    cache.touch(&oid(13)).await;

    assert!(std::fs::metadata(&digest).unwrap().modified().unwrap() > past);
}

#[tokio::test]
async fn fills_never_exceed_the_bound() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);

    let held: Vec<_> = std::iter::from_fn(|| cache.fill_slot()).collect();
    assert_eq!(held.len(), super::FILL_LIMIT);

    drop(held);
    assert!(cache.fill_slot().is_some());
}

#[tokio::test]
async fn a_removed_object_leaves_the_directory_and_the_byte_count() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    fill(&cache, &oid(3), b"gone on request").await;

    assert!(cache.remove(&oid(3)).unwrap());

    assert!(cache.open(&oid(3)).await.is_none());
    assert_eq!(cache.stats().bytes, 0);
    assert!(!cache.remove(&oid(3)).unwrap());
}

#[tokio::test]
async fn an_object_removed_while_it_is_being_filled_does_not_come_back() {
    let root = tempfile::tempdir().unwrap();
    let cache = cache(&root, 1 << 20);
    assert!(cache.claim(&oid(4)));

    cache.remove(&oid(4)).unwrap();
    fill(&cache, &oid(4), b"arrived after the purge").await;
    cache.release(&oid(4));

    assert!(cache.open(&oid(4)).await.is_none());
    assert_eq!(cache.stats().bytes, 0);
}
