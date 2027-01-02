use super::{Backend, Store};
use crate::error::Error;
use crate::namespace::Namespace;
use crate::oid::Oid;
use crate::storage::{PurgeReport, PurgedObject};

impl Store {
    #[tracing::instrument(skip_all, fields(namespace = %ns, dry_run))]
    pub async fn purge(
        &self,
        ns: &Namespace,
        oids: &[Oid],
        dry_run: bool,
        mut settled: impl FnMut(&PurgedObject) + Send,
    ) -> Result<PurgeReport, Error> {
        let mut objects = Vec::with_capacity(oids.len());
        let mut record = |object: PurgedObject| {
            settled(&object);
            objects.push(object);
        };

        match &self.backend {
            Backend::Local(store) => {
                let elsewhere = store.other_repositories(ns).await;

                for oid in oids {
                    let outcome = store.purge(ns, oid, &elsewhere, dry_run).await;
                    record(PurgedObject::settle(oid, outcome));
                }

                if !dry_run {
                    store.forget_capacity().await;
                }
            }
            Backend::Bucket { bucket, cache, .. } => {
                let unindexed = bucket.claims_outside_index(ns).await?;

                for oid in oids {
                    let outcome = async {
                        let mut found = bucket
                            .purge(ns, oid, unindexed.contains(oid), dry_run)
                            .await?;

                        if let Some(cache) = cache
                            && !found.claimed
                        {
                            found.cached = if dry_run {
                                cache.holds(oid).await
                            } else {
                                cache.remove(oid)?
                            };
                        }

                        Ok(found.outcome())
                    }
                    .await;
                    record(PurgedObject::settle(oid, outcome));
                }
            }
        }

        if !dry_run {
            self.usage.forget(ns).await;
        }

        Ok(PurgeReport { objects, dry_run })
    }
}
