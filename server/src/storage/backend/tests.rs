use futures_util::StreamExt;

use super::*;
use crate::storage::crypt::Keyring;
use crate::storage::s3::tests::{bucket, redirecting, store};

fn keyring() -> std::sync::Arc<Keyring> {
    std::sync::Arc::new(Keyring::parse(&hex::encode([7u8; crate::storage::crypt::KEY])).unwrap())
}

fn namespace() -> Namespace {
    Namespace::new("FerrLabs", "Blastlands").unwrap()
}

fn bucket_store(root: &tempfile::TempDir, endpoint: &str) -> Store {
    Store::bucket(store(endpoint), LocalStore::new(root.path()))
}

async fn read_back(store: &Store, ns: &Namespace, oid: &crate::oid::Oid) -> Vec<u8> {
    let object = store.open(ns, oid).await.unwrap();
    let size = object.size();
    let mut chunks = object.stream(0, size).await.unwrap();
    let mut out = Vec::new();

    while let Some(chunk) = chunks.next().await {
        out.extend_from_slice(&chunk.unwrap());
    }

    out
}

#[tokio::test]
async fn an_upload_lands_in_the_bucket_and_reads_back_through_the_same_seam() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = bucket_store(&root, &endpoint);
    let payload = b"an asset that never touches this disk for long".repeat(32);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    let written = store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    assert_eq!(written, payload.len() as u64);
    assert!(store.exists(&namespace(), &oid).await);

    assert_eq!(read_back(&store, &namespace(), &oid).await, payload);
}

// Compression and a bucket are configured independently, and a studio that
// turns both on gets no warning from either. What lands under the digest
// has to be the object, because the only thing that will ever read it back
// is a client that asked for those bytes by that name.
#[tokio::test]
async fn a_bucket_holds_the_object_even_when_the_server_was_told_to_compress() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = Store::bucket(
        store(&endpoint),
        LocalStore::new(root.path()).with_compression(Some(3)),
    );
    let payload = b"a mesh that gives up most of its ground to zstd ".repeat(4096);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    let restored = read_back(&store, &namespace(), &oid).await;

    assert_eq!(
        hex::encode(sha2::Sha256::digest(&restored)),
        oid.as_str(),
        "the client asked for the object named by this digest and has no way to know the \
             server framed it on the way past: {} bytes came back",
        restored.len()
    );
    assert_eq!(restored, payload);
}

#[tokio::test]
async fn the_staging_file_does_not_outlive_the_upload() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = bucket_store(&root, &endpoint);
    let payload = b"an asset passing through".to_vec();
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store
        .write(
            &namespace(),
            &oid,
            None,
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(payload))]),
        )
        .await
        .unwrap();

    let leftovers = crate::storage::tests::staging_files(root.path());
    assert!(
        leftovers.is_empty(),
        "local disk is a write buffer here, and one that is never emptied is a disk that \
         fills: {leftovers:?}"
    );
}

struct Gate {
    objects: std::sync::Mutex<std::collections::HashMap<String, Vec<u8>>>,
    arrived: tokio::sync::Notify,
    released: tokio::sync::Notify,
}

async fn bucket_holding_content_puts() -> (String, std::sync::Arc<Gate>) {
    use axum::http::{Method, StatusCode};
    use axum::response::IntoResponse;

    let gate = std::sync::Arc::new(Gate {
        objects: Default::default(),
        arrived: tokio::sync::Notify::new(),
        released: tokio::sync::Notify::new(),
    });

    let app = axum::Router::new()
        .route(
            "/{*key}",
            axum::routing::any(
                |axum::extract::State(gate): axum::extract::State<std::sync::Arc<Gate>>,
                 axum::extract::Path(key): axum::extract::Path<String>,
                 method: Method,
                 body: axum::body::Body| async move {
                    let key = key.strip_prefix("assets/").unwrap_or(&key).to_owned();

                    if method != Method::PUT {
                        return match gate.objects.lock().unwrap().get(&key) {
                            Some(bytes) => (
                                [(axum::http::header::CONTENT_LENGTH, bytes.len())],
                                bytes.clone(),
                            )
                                .into_response(),
                            None => StatusCode::NOT_FOUND.into_response(),
                        };
                    }

                    if key.starts_with(".content/") {
                        gate.arrived.notify_one();
                        gate.released.notified().await;
                    }

                    let bytes = axum::body::to_bytes(body, usize::MAX).await.unwrap();
                    gate.objects.lock().unwrap().insert(key, bytes.to_vec());

                    StatusCode::OK.into_response()
                },
            ),
        )
        .with_state(gate.clone());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });

    (format!("http://{address}"), gate)
}

#[tokio::test]
async fn a_dropped_request_does_not_cancel_the_push_to_the_bucket() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, gate) = bucket_holding_content_puts().await;
    let store = bucket_store(&root, &endpoint);
    let payload = b"an asset whose client gave up waiting".repeat(64);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    let ns = namespace();
    let write = store.write(
        &ns,
        &oid,
        Some(payload.len() as u64),
        None,
        futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
            payload.clone(),
        ))]),
    );

    tokio::select! {
        written = write => panic!("the write finished while its content PUT was held: {written:?}"),
        () = gate.arrived.notified() => {}
    }

    gate.released.notify_one();

    let (first, second) = oid.fanout();
    let marker = format!(
        "{}/{}/{first}/{second}/{oid}",
        ns.stored_org(),
        ns.stored_repo()
    );

    tokio::time::timeout(std::time::Duration::from_secs(5), async {
        while !gate.objects.lock().unwrap().contains_key(&marker)
            || !crate::storage::tests::staging_files(root.path()).is_empty()
        {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    })
    .await
    .expect("the push was cancelled with the request, leaving its staging file behind");

    assert_eq!(
        gate.objects
            .lock()
            .unwrap()
            .get(&format!(".content/{first}/{second}/{oid}")),
        Some(&payload)
    );
}

#[tokio::test]
async fn a_bucket_reports_no_capacity_rather_than_an_empty_one() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;

    assert!(
        bucket_store(&root, &endpoint).capacity().await.is_none(),
        "zero would be read as an empty store by every dashboard that averages it"
    );
    assert!(
        Store::local(LocalStore::new(root.path()))
            .capacity()
            .await
            .is_some()
    );
}

#[tokio::test]
async fn the_maintenance_commands_say_they_do_not_apply_rather_than_lying() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = bucket_store(&root, &endpoint);
    let ns = namespace();

    for outcome in [
        store.dedupe(&ns, true).await.err(),
        store.compress(&ns, true).await.err(),
        store.verify(&ns).await.err(),
    ] {
        assert!(
            matches!(outcome, Some(Error::Unsupported(_))),
            "an operator running one of these against a bucket has to be told it did nothing, \
             not handed an empty report that reads like success: {outcome:?}"
        );
    }

    // Collection is the one that no longer belongs in that list.
    assert!(
        store
            .sweep(&ns, &std::collections::HashSet::new(), Duration::ZERO, true)
            .await
            .is_ok(),
        "collection is implemented for a bucket and must not answer Unsupported"
    );
}

// The bug this guards. A pre-signed download hands the client the bucket key
// itself, which is only the object while nothing framed it on the way in.
// `presigned_upload` has refused to sign an upload under a key since
// encryption landed, for exactly this reason; the download side had no such
// guard and handed out frames.
//
// Asserted against what is actually in the bucket rather than against the
// flag, so this fails if framing ever stops happening and the guard becomes
// theatre.
#[tokio::test]
async fn a_download_is_never_redirected_to_a_frame() {
    for label in ["compressed", "encrypted"] {
        let root = tempfile::tempdir().unwrap();
        let (endpoint, objects) = bucket().await;
        let staging = match label {
            "compressed" => LocalStore::new(root.path()).with_compression(Some(3)),
            _ => LocalStore::new(root.path()).with_encryption(Some(keyring())),
        };
        let store = Store::bucket(redirecting(&endpoint), staging);

        let payload = b"a scene file that compresses and must still come back whole ".repeat(512);
        let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

        store
            .write(
                &namespace(),
                &oid,
                Some(payload.len() as u64),
                None,
                futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                    payload.clone(),
                ))]),
            )
            .await
            .unwrap();

        let stored = objects
            .lock()
            .unwrap()
            .values()
            .find(|object| !object.is_empty())
            .cloned()
            .unwrap();

        assert_ne!(
            stored, payload,
            "{label}: the bucket holds a frame, which is the premise of the rest of this test"
        );
        assert_eq!(
            store.redirect(&oid),
            None,
            "{label}: a client sent to the bucket would hash {} bytes of frame and reject the \
             object it asked for",
            stored.len()
        );
        assert_eq!(
            read_back(&store, &namespace(), &oid).await,
            payload,
            "{label}: giving up the redirect is only correct because the streamed path decodes"
        );
    }
}

// And the guard does not quietly disable the feature it protects. With no
// codec configured the bucket holds the object itself, so the redirect is
// exactly what the operator asked for.
#[tokio::test]
async fn a_bucket_holding_the_object_itself_still_redirects() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = Store::bucket(redirecting(&endpoint), LocalStore::new(root.path()));

    let payload = b"an object stored as it arrived".repeat(32);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    assert!(store.redirect(&oid).is_some());
}

#[tokio::test]
async fn a_raw_object_is_served_from_the_cache_once_it_has_been_copied_there() {
    let root = tempfile::tempdir().unwrap();
    let cache_dir = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let cache = crate::storage::cache::Cache::new(cache_dir.path().to_path_buf(), 1 << 20).unwrap();
    let store = bucket_store(&root, &endpoint).with_cache(Some(cache));
    let payload = b"a raw asset small enough for the cache ".repeat(16);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    let cold = store.open(&namespace(), &oid).await.unwrap();
    assert!(
        matches!(cold, Object::Remote { .. }),
        "nothing is cached yet, so the first read comes from the bucket"
    );

    let copied = cache_dir.path().join(oid.as_str());
    for _ in 0..200 {
        if copied.exists() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert!(
        copied.exists(),
        "the copy is filled in behind the first read"
    );

    let warm = store.open(&namespace(), &oid).await.unwrap();
    assert!(
        matches!(warm, Object::Raw { .. }),
        "a raw object that is cached streams like a plain local file"
    );
    assert_eq!(read_back(&store, &namespace(), &oid).await, payload);
}

#[tokio::test]
async fn without_a_cache_a_raw_object_is_always_read_from_the_bucket() {
    let root = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let store = bucket_store(&root, &endpoint);
    let payload = b"a raw asset that nobody caches ".repeat(16);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    for _ in 0..2 {
        let object = store.open(&namespace(), &oid).await.unwrap();
        assert!(matches!(object, Object::Remote { .. }));
    }
    assert_eq!(read_back(&store, &namespace(), &oid).await, payload);
}

#[tokio::test]
async fn a_compressed_write_leaves_the_cached_usage_equal_to_the_measured_one() {
    let root = tempfile::tempdir().unwrap();
    let store = Store::local(LocalStore::new(root.path()).with_compression(Some(3)));
    let payload = b"a mesh that gives up most of its ground to zstd ".repeat(4096);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();

    store.usage_of(&namespace()).await;
    store
        .write(
            &namespace(),
            &oid,
            Some(payload.len() as u64),
            None,
            futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();

    let cached = store.usage_of(&namespace()).await;
    store.usage.forget(&namespace()).await;
    let measured = store.usage_of(&namespace()).await;

    assert_eq!(cached, measured);
    assert!(measured.1 < payload.len() as u64);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn concurrent_saves_of_one_meta_file_leave_one_of_them_whole() {
    let root = tempfile::tempdir().unwrap();
    let store = std::sync::Arc::new(Store::local(LocalStore::new(root.path())));
    let payloads: Vec<Vec<u8>> = (0..16u8).map(|n| vec![n; 256 * 1024]).collect();

    let saves = payloads.iter().cloned().map(|payload| {
        let store = store.clone();
        tokio::spawn(async move { store.write_meta("access.json", payload).await })
    });
    for save in futures_util::future::join_all(saves).await {
        save.unwrap().unwrap();
    }

    let kept = store.read_meta("access.json").await.unwrap().unwrap();
    assert!(payloads.contains(&kept));
}

#[tokio::test]
async fn a_meta_file_is_created_once_and_the_second_creation_loses() {
    let root = tempfile::tempdir().unwrap();
    let store = Store::local(LocalStore::new(root.path()));

    assert!(store.create_meta("session.key", vec![1]).await.unwrap());
    assert!(!store.create_meta("session.key", vec![2]).await.unwrap());
    assert_eq!(store.read_meta("session.key").await.unwrap(), Some(vec![1]));
}

#[tokio::test]
async fn purging_the_last_claim_empties_the_read_cache() {
    let root = tempfile::tempdir().unwrap();
    let cache_dir = tempfile::tempdir().unwrap();
    let (endpoint, _objects) = bucket().await;
    let cache = crate::storage::cache::Cache::new(cache_dir.path().to_path_buf(), 1 << 20).unwrap();
    let store = bucket_store(&root, &endpoint).with_cache(Some(cache));
    let payload = b"a secret that a runner already pulled ".repeat(16);
    let oid = crate::oid::Oid::parse(&hex::encode(sha2::Sha256::digest(&payload))).unwrap();
    let other = Namespace::new("FerrLabs", "Arena").unwrap();
    for ns in [&namespace(), &other] {
        store
            .write(
                ns,
                &oid,
                None,
                None,
                futures_util::stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                    payload.clone(),
                ))]),
            )
            .await
            .unwrap();
    }
    let copied = cache_dir.path().join(oid.as_str());
    store.open(&namespace(), &oid).await.unwrap();
    for _ in 0..200 {
        if copied.exists() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert!(copied.exists());

    store
        .purge(&namespace(), std::slice::from_ref(&oid), false, |_| {})
        .await
        .unwrap();
    assert!(
        copied.exists(),
        "another repository still serves this object"
    );

    store
        .purge(&other, std::slice::from_ref(&oid), false, |_| {})
        .await
        .unwrap();
    assert!(!copied.exists());
    assert!(!cache_dir.path().join(format!("{oid}.b3")).exists());
}
