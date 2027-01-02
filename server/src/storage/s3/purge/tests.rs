use sha2::{Digest, Sha256};

use crate::namespace::Namespace;
use crate::oid::Oid;
use crate::storage::s3::tests::{
    Objects, bucket, bucket_holding_content_writes, bucket_refusing_deletes,
    bucket_where_a_claim_arrives_mid_sweep, store,
};
use crate::storage::{LocalStore, PurgeStatus, Store};

const PAYLOAD: &[u8] = b"a credential that was committed by mistake";

fn repo(name: &str) -> Namespace {
    Namespace::new("FerrLabs", name).unwrap()
}

fn oid() -> Oid {
    Oid::parse(&hex::encode(Sha256::digest(PAYLOAD))).unwrap()
}

fn key(prefix: &str) -> String {
    let oid = oid();
    let (first, second) = oid.fanout();
    format!("{prefix}/{first}/{second}/{oid}")
}

fn content() -> String {
    key(".content")
}

async fn push(endpoint: &str, name: &str) {
    let root = tempfile::tempdir().unwrap();
    let staged = root.path().join("staged");
    tokio::fs::write(&staged, PAYLOAD).await.unwrap();
    store(endpoint)
        .store(&repo(name), &oid(), &staged)
        .await
        .unwrap();
}

async fn purge(endpoint: &str, name: &str, dry_run: bool) -> (PurgeStatus, u64) {
    let root = tempfile::tempdir().unwrap();
    let report = Store::bucket(store(endpoint), LocalStore::new(root.path()))
        .purge(&repo(name), &[oid()], dry_run, |_| {})
        .await
        .unwrap();

    (report.objects[0].status, report.objects[0].bytes)
}

fn keys(objects: &Objects) -> Vec<String> {
    let mut keys: Vec<String> = objects.lock().unwrap().keys().cloned().collect();
    keys.sort();
    keys
}

#[tokio::test]
async fn the_last_claim_takes_every_key_about_the_object() {
    let (endpoint, objects) = bucket().await;
    push(&endpoint, "Arena").await;

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(keys(&objects).is_empty(), "{:?}", keys(&objects));
}

#[tokio::test]
async fn an_object_another_repository_claims_keeps_its_bytes() {
    let (endpoint, objects) = bucket().await;
    push(&endpoint, "Arena").await;
    push(&endpoint, "Blastlands").await;

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Unlinked, 0));
    assert!(keys(&objects).contains(&content()));
    assert!(keys(&objects).iter().all(|key| !key.contains("arena")));
    assert!(store(&endpoint).exists(&repo("Blastlands"), &oid()).await);
}

#[tokio::test]
async fn a_marker_older_than_the_claim_index_still_counts() {
    let (endpoint, objects) = bucket().await;
    push(&endpoint, "Arena").await;
    push(&endpoint, "Blastlands").await;
    objects
        .lock()
        .unwrap()
        .retain(|key, _| !key.starts_with(".refs/"));

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Unlinked, 0));
    assert!(keys(&objects).contains(&content()));
}

#[tokio::test]
async fn a_repository_without_a_marker_cannot_take_the_bytes() {
    let (endpoint, objects) = bucket().await;
    push(&endpoint, "Blastlands").await;
    let before = keys(&objects);

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Absent, 0));
    assert_eq!(keys(&objects), before);
}

#[tokio::test]
async fn a_pending_direct_upload_goes_too() {
    let (endpoint, objects) = bucket().await;
    objects
        .lock()
        .unwrap()
        .insert(key(".incoming/ferrlabs/arena"), PAYLOAD.to_vec());

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(keys(&objects).is_empty());
}

#[tokio::test]
async fn a_dry_run_deletes_no_key() {
    let (endpoint, objects) = bucket().await;
    push(&endpoint, "Arena").await;
    let before = keys(&objects);

    let outcome = purge(&endpoint, "Arena", true).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert_eq!(keys(&objects), before);
}

#[tokio::test]
async fn a_refused_delete_is_reported_and_a_retry_finishes_the_job() {
    for prefix in [".content/", ".refs/", "ferrlabs/arena/"] {
        let (endpoint, objects, refused) = bucket_refusing_deletes().await;
        push(&endpoint, "Arena").await;
        *refused.lock().unwrap() = Some(prefix.to_owned());

        let failed = purge(&endpoint, "Arena", false).await;

        assert_eq!(failed, (PurgeStatus::Failed, 0), "{prefix}");
        assert!(keys(&objects).contains(&content()), "{prefix}");

        *refused.lock().unwrap() = None;
        let (status, _) = purge(&endpoint, "Arena", false).await;

        assert_eq!(status, PurgeStatus::Purged, "{prefix}");
        assert!(keys(&objects).is_empty(), "{prefix}: {:?}", keys(&objects));
    }
}

async fn assert_the_claim_survived(endpoint: &str, objects: &Objects) {
    assert!(
        keys(objects).contains(&claim("arena")),
        "{:?}",
        keys(objects)
    );

    push(endpoint, "Blastlands").await;
    let (status, _) = purge(endpoint, "Blastlands", false).await;

    assert_eq!(status, PurgeStatus::Unlinked);
    assert!(keys(objects).contains(&content()));
}

fn claim(repo: &str) -> String {
    format!(".refs/{}/ferrlabs/{repo}", oid())
}

#[tokio::test]
async fn a_purge_during_a_push_leaves_the_push_its_claim() {
    let (endpoint, objects, gate) = bucket_holding_content_writes().await;
    let pushing = tokio::spawn({
        let endpoint = endpoint.clone();
        async move { push(&endpoint, "Arena").await }
    });
    gate.arrived.notified().await;

    purge(&endpoint, "Arena", false).await;
    gate.released.notify_one();
    pushing.await.unwrap();

    gate.released.notify_one();
    assert_the_claim_survived(&endpoint, &objects).await;
}

#[tokio::test]
async fn a_purge_during_an_adoption_leaves_it_its_claim() {
    let (endpoint, objects, gate) = bucket_holding_content_writes().await;
    let adopting = tokio::spawn({
        let endpoint = endpoint.clone();
        async move {
            store(&endpoint)
                .adopt(&repo("Arena"), &oid(), PAYLOAD.len() as u64)
                .await
        }
    });
    gate.arrived.notified().await;

    purge(&endpoint, "Arena", false).await;
    gate.released.notify_one();
    adopting.await.unwrap().unwrap();

    gate.released.notify_one();
    assert_the_claim_survived(&endpoint, &objects).await;
}

#[tokio::test]
async fn a_marker_that_reappears_mid_purge_keeps_its_claim_and_the_bytes() {
    let (endpoint, objects) = bucket_where_a_claim_arrives_mid_sweep(&key("ferrlabs/arena")).await;
    objects
        .lock()
        .unwrap()
        .extend([(claim("arena"), Vec::new()), (content(), PAYLOAD.to_vec())]);

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Failed, 0));
    assert!(keys(&objects).contains(&claim("arena")));
    assert!(keys(&objects).contains(&content()));

    let (status, _) = purge(&endpoint, "Arena", false).await;

    assert_eq!(status, PurgeStatus::Purged);
    assert!(keys(&objects).is_empty(), "{:?}", keys(&objects));
}

#[tokio::test]
async fn a_marker_that_appears_before_the_bytes_go_keeps_them() {
    let (endpoint, objects) = bucket_where_a_claim_arrives_mid_sweep(&key("ferrlabs/arena")).await;
    objects.lock().unwrap().extend([
        (
            format!("ferrlabs/arena/.sizes/{}.{}", oid(), PAYLOAD.len()),
            Vec::new(),
        ),
        (content(), PAYLOAD.to_vec()),
    ]);

    let outcome = purge(&endpoint, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Failed, 0));
    assert!(keys(&objects).contains(&claim("arena")));
    assert!(keys(&objects).contains(&content()));
}
