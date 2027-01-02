use crate::storage::PurgeStatus;
use crate::storage::s3::purge::Found;

fn any_found() -> Found {
    Found {
        held: kani::any(),
        claimed: kani::any(),
        stored: kani::any(),
        cached: kani::any(),
        bytes: kani::any(),
    }
}

#[kani::proof]
fn a_bucket_purge_never_calls_bytes_another_repository_claims_purged() {
    let found = any_found();
    kani::assume(found.claimed);

    let (status, _) = found.outcome();

    assert!(status != PurgeStatus::Purged);
}

#[kani::proof]
fn a_bucket_purge_reports_purged_exactly_when_unclaimed_bytes_were_found() {
    let found = any_found();

    let (status, _) = found.outcome();

    let removed_something = found.held || found.stored || found.cached;
    assert_eq!(
        status == PurgeStatus::Purged,
        !found.claimed && removed_something
    );
}

#[kani::proof]
fn a_bucket_purge_reports_unlinked_only_for_a_claimed_object_this_repository_touched() {
    let found = any_found();

    let (status, _) = found.outcome();

    assert_eq!(
        status == PurgeStatus::Unlinked,
        found.claimed && (found.held || found.stored)
    );
}

#[kani::proof]
fn a_bucket_purge_that_found_nothing_is_absent() {
    let found = any_found();
    kani::assume(!found.held && !found.stored && !found.cached);

    let (status, _) = found.outcome();

    assert_eq!(status, PurgeStatus::Absent);
}

#[kani::proof]
fn a_bucket_purge_never_reports_failed_and_passes_the_byte_count_through() {
    let found = any_found();

    let (status, bytes) = found.outcome();

    assert!(status != PurgeStatus::Failed);
    assert_eq!(bytes, found.bytes);
}
