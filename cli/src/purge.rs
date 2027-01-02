use anyhow::{Context, Result, bail};
use serde_json::{Value, json};

use crate::client::{Server, split_namespace};

pub fn run(server: &Server, repository: &str, oids: &[String], dry_run: bool) -> Result<Value> {
    let (org, repo) = split_namespace(repository)?;

    let response = server.post(
        &format!("/{org}/{repo}/objects/purge"),
        &json!({ "oids": oids, "dry_run": dry_run }),
    )?;

    let status = response.status();
    if status.as_u16() == 403 {
        bail!(
            "the server answered 403: purging needs the level the forge treats as administrative \
             (admin on GitHub and Gitea, Maintainer or Owner on GitLab), dry run included"
        );
    }
    if status.as_u16() == 422 {
        bail!(
            "the server answered 422: every object id must be a lowercase hex sha256 digest, and \
             one request names at most 1000"
        );
    }
    if !status.is_success() {
        bail!("the server answered {status}");
    }

    response.json().context("the report was not json")
}
