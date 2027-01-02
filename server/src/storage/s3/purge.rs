use std::collections::HashSet;

use super::collect::Survey;
use super::{S3Store, refs};
use crate::error::Error;
use crate::namespace::Namespace;
use crate::oid::Oid;
use crate::storage::PurgeStatus;

#[derive(Debug, Default)]
pub(crate) struct Found {
    pub held: bool,
    pub claimed: bool,
    pub stored: bool,
    pub cached: bool,
    pub bytes: u64,
}

impl Found {
    pub(crate) fn outcome(&self) -> (PurgeStatus, u64) {
        let status = match (self.claimed, self.held) {
            (false, true) => PurgeStatus::Purged,
            (false, false) if self.stored || self.cached => PurgeStatus::Purged,
            (true, true) => PurgeStatus::Unlinked,
            (true, false) if self.stored => PurgeStatus::Unlinked,
            _ => PurgeStatus::Absent,
        };

        (status, self.bytes)
    }
}

impl S3Store {
    pub(crate) async fn claims_outside_index(&self, ns: &Namespace) -> Result<HashSet<Oid>, Error> {
        if refs::ready(&self.keys).await {
            return Ok(HashSet::new());
        }

        let entries = self.keys.entries("").await?;

        Ok(Survey::of(entries, &Self::own_prefix(ns)).claimed_elsewhere)
    }

    pub(crate) async fn purge(
        &self,
        ns: &Namespace,
        oid: &Oid,
        claimed_outside_index: bool,
        dry_run: bool,
    ) -> Result<Found, Error> {
        let mut found = Found::default();

        let incoming = Self::incoming_key(ns, oid);
        if let Some(size) = self.size_at(&incoming).await? {
            if !dry_run {
                self.keys.delete(&incoming).await?;
            }
            found.stored = true;
            found.bytes += size;
        }

        let marker = Self::marker_key(ns, oid);
        let claim = refs::key(ns, oid);
        found.held = self.size_at(&marker).await?.is_some();

        if !dry_run && (found.held || self.size_at(&claim).await?.is_some()) {
            if found.held {
                self.keys.delete(&marker).await?;
            }
            self.keys.delete(&claim).await?;

            self.refuse_if_pushed_again(ns, oid).await?;
        }

        if !dry_run {
            let sizes = format!("{}.sizes/{oid}.", Self::own_prefix(ns));
            for key in self.keys.keys(&sizes).await? {
                self.keys.delete(&key).await?;
            }
        }

        let holders = refs::other_holders(&self.keys, ns, oid).await?;
        found.claimed = claimed_outside_index || !holders.is_empty();

        let content = Self::content_key(oid);
        if !found.claimed
            && let Some(size) = self.size_at(&content).await?
        {
            if !dry_run {
                self.refuse_if_pushed_again(ns, oid).await?;
                self.keys.delete(&content).await?;
            }
            found.stored = true;
            found.bytes += size;
        }

        if found.outcome().0 == PurgeStatus::Unlinked {
            tracing::info!(%oid, ?holders, "the bytes of a purged object are still claimed");
        }

        Ok(found)
    }

    async fn refuse_if_pushed_again(&self, ns: &Namespace, oid: &Oid) -> Result<(), Error> {
        if self.size_at(&Self::marker_key(ns, oid)).await?.is_none() {
            return Ok(());
        }

        refs::write(&self.keys, ns, oid).await?;

        Err(Error::Storage(std::io::Error::other(
            "the object was pushed again while it was being purged",
        )))
    }

    async fn size_at(&self, key: &str) -> Result<Option<u64>, Error> {
        Ok(self
            .keys
            .entries(key)
            .await?
            .into_iter()
            .find(|entry| entry.key == key)
            .map(|entry| entry.size))
    }
}

#[cfg(test)]
mod tests;
