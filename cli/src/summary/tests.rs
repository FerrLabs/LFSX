use serde_json::json;

use super::*;

#[test]
fn compression_that_saved_space_reports_the_share_saved() {
    let line = compress(
        &json!({ "compressed": 3, "before": 1000, "after": 250, "already": 1, "left_alone": 2 }),
        false,
    );

    assert!(line.starts_with("compressed 3 objects"), "{line}");
    assert!(line.contains("(75% smaller)"), "{line}");
    assert!(
        line.contains("1 already compressed, 2 left as they were"),
        "{line}"
    );
}

#[test]
fn compression_that_grew_the_objects_reports_nothing_saved_instead_of_overflowing() {
    let line = compress(&json!({ "before": 100, "after": 120 }), true);

    assert!(line.starts_with("would compress"), "{line}");
    assert!(line.contains("(0% smaller)"), "{line}");
}

#[test]
fn compression_of_nothing_reports_nothing_saved() {
    let line = compress(&json!({}), false);

    assert!(line.contains("(0% smaller)"), "{line}");
}

#[test]
fn collection_mentions_what_the_grace_period_kept_only_when_it_kept_something() {
    let quiet = gc(&json!({ "swept": 4, "bytes": 1_073_741_824u64 }), false);
    let kept = gc(&json!({ "swept": 4, "within_grace": 2 }), true);

    assert_eq!(quiet, "freed 4 objects, 1.0 GiB");
    assert!(kept.starts_with("would free 4 objects"), "{kept}");
    assert!(
        kept.ends_with(", 2 left alone inside the grace period"),
        "{kept}"
    );
}

#[test]
fn deduplication_points_at_the_log_when_objects_were_refused() {
    let line = dedupe(&json!({ "adopted": 5, "linked": 3, "refused": 1 }), false);

    assert!(
        line.starts_with("moved 5 objects into the shared store, linked 3, freed"),
        "{line}"
    );
    assert!(line.ends_with(", 1 refused, see the server log"), "{line}");
}

#[test]
fn an_audit_is_clean_only_when_everything_was_read_and_nothing_was_wrong() {
    assert!(verify(&json!({ "checked": 10 })).clean);

    for report in [
        json!({ "corrupt": ["abc"] }),
        json!({ "unreadable": ["abc"] }),
        json!({ "incomplete": true }),
    ] {
        assert!(!verify(&report).clean, "{report}");
    }
}

#[test]
fn an_audit_lists_each_bad_object_under_its_kind() {
    let audit = verify(&json!({ "checked": 2, "corrupt": ["aaa"], "unreadable": ["bbb"] }));

    assert!(audit.text.contains("corrupt:\n  aaa\n"), "{}", audit.text);
    assert!(
        audit.text.contains("unreadable:\n  bbb\n"),
        "{}",
        audit.text
    );
}

#[test]
fn a_purge_with_a_failed_object_is_not_clean() {
    let report = purge(&serde_json::json!({
        "objects": [
            { "oid": "aa", "status": "purged", "bytes": 1 },
            { "oid": "bb", "status": "failed", "bytes": 0 },
        ],
        "dry_run": false,
    }));

    assert!(!report.clean);
    assert!(report.text.contains("aa: purged"), "{}", report.text);
    assert!(report.text.contains("bb: failed"), "{}", report.text);
}

#[test]
fn a_purge_dry_run_does_not_claim_anything_happened() {
    let report = purge(&serde_json::json!({
        "objects": [{ "oid": "aa", "status": "unlinked", "bytes": 0 }],
        "dry_run": true,
    }));

    assert!(report.clean);
    assert!(
        report.text.contains("aa: would be unlinked"),
        "{}",
        report.text
    );
}

#[test]
fn a_purge_summary_is_clean_exactly_when_no_object_failed_and_a_dry_run_never_claims_a_deletion() {
    let statuses = [
        Some("purged"),
        Some("unlinked"),
        Some("absent"),
        Some("failed"),
        Some("exploded"),
        None,
    ];
    let mut cases = vec![vec![]];
    for _ in 0..3 {
        let longer: Vec<Vec<Option<&str>>> = cases
            .iter()
            .filter(|case| case.len() == cases.last().map_or(0, Vec::len))
            .flat_map(|case| {
                statuses.iter().map(move |status| {
                    let mut next = case.clone();
                    next.push(*status);
                    next
                })
            })
            .collect();
        cases.extend(longer);
    }
    assert_eq!(cases.len(), 1 + 6 + 36 + 216);

    for case in &cases {
        for dry_run in [false, true] {
            let objects: Vec<_> = case
                .iter()
                .enumerate()
                .map(|(index, status)| match status {
                    Some(status) => {
                        json!({ "oid": format!("o{index}"), "status": status, "bytes": 1 })
                    }
                    None => json!({ "oid": format!("o{index}"), "bytes": 1 }),
                })
                .collect();
            let report = purge(&json!({ "objects": objects, "dry_run": dry_run }));

            let expected_clean = case
                .iter()
                .all(|status| matches!(status, Some("purged" | "unlinked" | "absent")));
            assert_eq!(report.clean, expected_clean, "{case:?} {dry_run}");
            assert_eq!(report.text.lines().count(), case.len(), "{case:?}");

            for (index, (line, status)) in report.text.lines().zip(case).enumerate() {
                assert!(line.starts_with(&format!("o{index}: ")), "{line}");
                let failed = line.contains("failed");
                assert_eq!(
                    failed,
                    !matches!(status, Some("purged" | "unlinked" | "absent")),
                    "{line}"
                );
                if dry_run {
                    assert!(
                        !line.ends_with(": purged") && !line.contains(": unlinked"),
                        "{line}"
                    );
                }
            }
        }
    }
}
