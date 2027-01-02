use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tokio::fs;

use super::LocalStore;
use crate::error::Error;
use crate::namespace::Namespace;
use crate::oid::Oid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PurgeStatus {
    Purged,
    Unlinked,
    Absent,
    Failed,
}

#[derive(Debug, Serialize)]
pub struct PurgedObject {
    pub oid: String,
    pub status: PurgeStatus,
    pub bytes: u64,
}

#[derive(Debug, Serialize)]
pub struct PurgeReport {
    pub objects: Vec<PurgedObject>,
    pub dry_run: bool,
}

impl PurgedObject {
    pub(super) fn settle(oid: &Oid, outcome: Result<(PurgeStatus, u64), Error>) -> Self {
        let (status, bytes) = outcome.unwrap_or_else(|error| {
            tracing::error!(%error, %oid, "an object could not be purged");
            (PurgeStatus::Failed, 0)
        });

        Self {
            oid: oid.to_string(),
            status,
            bytes,
        }
    }
}

impl LocalStore {
    pub(super) async fn purge(
        &self,
        ns: &Namespace,
        oid: &Oid,
        elsewhere: &[PathBuf],
        dry_run: bool,
    ) -> Result<(PurgeStatus, u64), Error> {
        let path = self.object_path(ns, oid);
        let content = self.content_path(oid);
        let held = size_at(&path).await?;

        if held.is_some() && !dry_run {
            remove_if_present(&path).await?;
        }

        let holders = held_by_any(elsewhere, oid).await?;
        let kept = match held {
            Some(_) => (PurgeStatus::Unlinked, 0),
            None => (PurgeStatus::Absent, 0),
        };

        if holders && (dry_run || self.referenced_elsewhere(oid, elsewhere, 0).await) {
            return Ok(kept);
        }

        let shared = size_at(&content).await?;
        let removed = match shared {
            Some(_) if !dry_run => remove_if_present(&content).await?,
            shared => shared.is_some(),
        };

        if holders {
            return Ok(kept);
        }

        Ok(match (removed, shared, held) {
            (true, Some(size), _) | (false, _, Some(size)) => (PurgeStatus::Purged, size),
            _ => (PurgeStatus::Absent, 0),
        })
    }
}

async fn held_by_any(repositories: &[PathBuf], oid: &Oid) -> Result<bool, Error> {
    let (first, second) = oid.fanout();

    for repository in repositories {
        let candidate = repository.join(first).join(second).join(oid.as_str());
        if size_at(&candidate).await?.is_some() {
            return Ok(true);
        }
    }

    Ok(false)
}

async fn size_at(path: &Path) -> Result<Option<u64>, Error> {
    match fs::metadata(path).await {
        Ok(metadata) => Ok(Some(metadata.len())),
        Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
            Ok(None)
        }
        Err(error) => Err(error.into()),
    }
}

async fn remove_if_present(path: &Path) -> Result<bool, Error> {
    match fs::remove_file(path).await {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
mod tests;
