use std::collections::HashSet;

use futures_util::stream;
use sha2::{Digest, Sha256};

use super::*;
use crate::storage::Store;

const PAYLOAD: &[u8] = b"a credential that was committed by mistake";

fn repo(name: &str) -> Namespace {
    Namespace::new("FerrLabs", name).unwrap()
}

fn oid() -> Oid {
    Oid::parse(&hex::encode(Sha256::digest(PAYLOAD))).unwrap()
}

async fn push(store: &LocalStore, name: &str) {
    store
        .write(
            &repo(name),
            &oid(),
            None,
            None,
            stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(PAYLOAD))]),
        )
        .await
        .unwrap();
}

async fn purge(store: &Store, name: &str, dry_run: bool) -> (PurgeStatus, u64) {
    let report = store
        .purge(&repo(name), &[oid()], dry_run, |_| {})
        .await
        .unwrap();
    let object = &report.objects[0];

    (object.status, object.bytes)
}

fn stores(root: &tempfile::TempDir) -> (LocalStore, Store) {
    (
        LocalStore::new(root.path()),
        Store::local(LocalStore::new(root.path())),
    )
}

#[tokio::test]
async fn the_last_link_takes_the_bytes_with_it_however_young() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;

    let outcome = purge(&store, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(!local.exists(&repo("Arena"), &oid()).await);
    assert!(!local.content_path(&oid()).exists());
}

#[tokio::test]
async fn an_object_another_repository_holds_keeps_its_bytes() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    push(&local, "Blastlands").await;

    let outcome = purge(&store, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Unlinked, 0));
    assert!(!local.exists(&repo("Arena"), &oid()).await);
    assert!(local.exists(&repo("Blastlands"), &oid()).await);
    assert!(local.content_path(&oid()).exists());
}

#[tokio::test]
async fn a_repository_that_never_held_an_object_cannot_touch_it() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Blastlands").await;

    let outcome = purge(&store, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Absent, 0));
    assert!(local.exists(&repo("Blastlands"), &oid()).await);
    assert!(local.content_path(&oid()).exists());
}

#[tokio::test]
async fn a_dry_run_says_what_would_happen_and_changes_nothing() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;

    assert_eq!(
        purge(&store, "Arena", true).await,
        (PurgeStatus::Purged, PAYLOAD.len() as u64)
    );

    push(&local, "Blastlands").await;

    assert_eq!(
        purge(&store, "Arena", true).await,
        (PurgeStatus::Unlinked, 0)
    );
    assert!(local.exists(&repo("Arena"), &oid()).await);
    assert!(local.content_path(&oid()).exists());
}

#[tokio::test]
async fn an_object_stored_before_the_shared_store_is_purged() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    std::fs::remove_file(local.content_path(&oid())).unwrap();

    let outcome = purge(&store, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(!local.exists(&repo("Arena"), &oid()).await);
}

#[cfg(unix)]
#[tokio::test]
async fn bytes_that_cannot_be_removed_are_reported_and_a_retry_finishes() {
    use std::os::unix::fs::PermissionsExt;

    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    let fanout = local.content_path(&oid()).parent().unwrap().to_path_buf();
    let mode = |bits| std::fs::Permissions::from_mode(bits);
    std::fs::set_permissions(&fanout, mode(0o555)).unwrap();

    let failed = purge(&store, "Arena", false).await;

    std::fs::set_permissions(&fanout, mode(0o755)).unwrap();
    assert_eq!(failed, (PurgeStatus::Failed, 0));
    assert!(local.content_path(&oid()).exists());

    let retried = purge(&store, "Arena", false).await;

    assert_eq!(retried, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(!local.content_path(&oid()).exists());
}

#[tokio::test]
async fn purging_twice_finds_nothing_the_second_time() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;

    purge(&store, "Arena", false).await;

    assert_eq!(
        purge(&store, "Arena", false).await,
        (PurgeStatus::Absent, 0)
    );
    let retained = HashSet::new();
    let swept = local
        .sweep(&repo("Arena"), &retained, std::time::Duration::ZERO, true)
        .await
        .unwrap();
    assert_eq!(swept.swept, 0);
}

fn copy_of_its_own(local: &LocalStore, name: &str) {
    let path = local.object_path(&repo(name), &oid());
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, PAYLOAD).unwrap();
}

#[tokio::test]
async fn a_repository_left_on_the_old_bytes_by_compression_is_not_called_purged() {
    let root = tempfile::tempdir().unwrap();
    let payload = b"a repetitive secret, ".repeat(512);
    let oid = Oid::parse(&hex::encode(Sha256::digest(&payload))).unwrap();
    let local = LocalStore::new(root.path()).with_compression(Some(3));
    let raw = LocalStore::new(root.path());
    for name in ["Arena", "Blastlands"] {
        raw.write(
            &repo(name),
            &oid,
            None,
            None,
            stream::iter([Ok::<_, std::io::Error>(axum::body::Bytes::from(
                payload.clone(),
            ))]),
        )
        .await
        .unwrap();
    }
    local.compress(&repo("Arena"), false).await.unwrap();

    let report = Store::local(LocalStore::new(root.path()))
        .purge(&repo("Arena"), std::slice::from_ref(&oid), false, |_| {})
        .await
        .unwrap();

    assert_eq!(report.objects[0].status, PurgeStatus::Unlinked);
    assert!(local.exists(&repo("Blastlands"), &oid).await);
    assert!(!local.content_path(&oid).exists());
}

#[tokio::test]
async fn a_copy_from_before_the_shared_store_is_not_called_purged() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    copy_of_its_own(&local, "Blastlands");

    assert_eq!(
        purge(&store, "Arena", true).await,
        (PurgeStatus::Unlinked, 0)
    );
    assert_eq!(
        purge(&store, "Arena", false).await,
        (PurgeStatus::Unlinked, 0)
    );
    assert!(local.exists(&repo("Blastlands"), &oid()).await);
    assert!(!local.content_path(&oid()).exists());
}

#[tokio::test]
async fn a_leftover_staging_link_does_not_count_as_a_holder() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    let leftover = local
        .object_path(&repo("Arena"), &oid())
        .with_extension("7.part");
    std::fs::hard_link(local.content_path(&oid()), &leftover).unwrap();

    let (status, _) = purge(&store, "Arena", false).await;

    assert_eq!(status, PurgeStatus::Purged);
}

#[tokio::test]
async fn a_stray_file_beside_the_repositories_is_not_a_holder() {
    let root = tempfile::tempdir().unwrap();
    let (local, store) = stores(&root);
    push(&local, "Arena").await;
    std::fs::write(root.path().join("ferrlabs/.DS_Store"), b"finder").unwrap();

    let outcome = purge(&store, "Arena", false).await;

    assert_eq!(outcome, (PurgeStatus::Purged, PAYLOAD.len() as u64));
    assert!(!local.content_path(&oid()).exists());
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Holding {
    None,
    Linked,
    Own,
}

fn place(local: &LocalStore, name: &str, copy: Holding) {
    let path = local.object_path(&repo(name), &oid());
    match copy {
        Holding::None => {}
        Holding::Linked => {
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::hard_link(local.content_path(&oid()), path).unwrap();
        }
        Holding::Own => copy_of_its_own(local, name),
    }
}

fn snapshot(root: &std::path::Path) -> Vec<(std::path::PathBuf, Vec<u8>)> {
    let mut out = Vec::new();
    let mut pending = vec![root.to_path_buf()];
    while let Some(dir) = pending.pop() {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                pending.push(path);
            } else {
                out.push((path.clone(), std::fs::read(&path).unwrap()));
            }
        }
    }
    out.sort();
    out
}

#[tokio::test]
async fn a_local_purge_never_takes_bytes_another_repository_holds_across_every_layout() {
    let copies = [Holding::None, Holding::Linked, Holding::Own];
    for content in [false, true] {
        for ours in copies {
            for theirs in copies {
                if !content && (ours == Holding::Linked || theirs == Holding::Linked) {
                    continue;
                }
                for dry_run in [false, true] {
                    let case = format!("{content} {ours:?} {theirs:?} {dry_run}");
                    let root = tempfile::tempdir().unwrap();
                    let (local, store) = stores(&root);
                    if content {
                        let shared = local.content_path(&oid());
                        std::fs::create_dir_all(shared.parent().unwrap()).unwrap();
                        std::fs::write(shared, PAYLOAD).unwrap();
                    }
                    place(&local, "Arena", ours);
                    place(&local, "Blastlands", theirs);
                    let before = snapshot(root.path());

                    let (status, bytes) = purge(&store, "Arena", dry_run).await;

                    let held_elsewhere = theirs != Holding::None;
                    let held_here = ours != Holding::None;
                    assert_ne!(status, PurgeStatus::Failed, "{case}");
                    if held_elsewhere {
                        assert_ne!(status, PurgeStatus::Purged, "{case}");
                        let path = local.object_path(&repo("Blastlands"), &oid());
                        assert_eq!(std::fs::read(path).unwrap(), PAYLOAD, "{case}");
                    }
                    match status {
                        PurgeStatus::Purged => assert_eq!(bytes, PAYLOAD.len() as u64, "{case}"),
                        _ => assert_eq!(bytes, 0, "{case}"),
                    }
                    if !held_here && !content {
                        assert_eq!(status, PurgeStatus::Absent, "{case}");
                    }
                    if held_here {
                        assert_ne!(status, PurgeStatus::Absent, "{case}");
                    }
                    if dry_run {
                        assert_eq!(snapshot(root.path()), before, "{case}");
                    } else {
                        assert!(
                            !local.object_path(&repo("Arena"), &oid()).exists(),
                            "{case}"
                        );
                        if !held_elsewhere {
                            assert!(!local.content_path(&oid()).exists(), "{case}");
                        }
                    }
                }
            }
        }
    }
}
