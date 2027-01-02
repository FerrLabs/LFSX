mod client;
mod dedupe;
mod doctor;
mod gc;
mod purge;
mod summary;

use std::path::Path;
use std::time::Duration;

use anyhow::{Context, Result};
use clap::{Parser, Subcommand};

use client::Server;

#[derive(Parser)]
#[command(
    name = "lfsx",
    version,
    about = "Companion for a self-hosted LFSX server"
)]
struct Cli {
    #[arg(long, env = "LFSX_URL")]
    url: Option<String>,

    #[arg(long, env = "LFSX_TOKEN", hide_env_values = true)]
    token: Option<String>,

    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    Doctor {
        #[arg(long)]
        repo: Option<String>,
    },
    Gc {
        #[arg(long)]
        repo: Option<String>,

        #[arg(long)]
        dry_run: bool,

        #[arg(long)]
        no_review_refs: bool,
    },
    Purge {
        #[arg(long)]
        repo: String,

        #[arg(long)]
        dry_run: bool,

        #[arg(required = true)]
        oids: Vec<String>,
    },
    Dedupe {
        #[arg(long)]
        repo: String,

        #[arg(long)]
        dry_run: bool,
    },
    Compress {
        #[arg(long)]
        repo: String,

        #[arg(long)]
        dry_run: bool,
    },
    Verify {
        #[arg(long)]
        repo: String,
    },
}

const DOCTOR_TIMEOUT: Duration = Duration::from_secs(30);

impl Command {
    fn request_timeout(&self) -> Option<Duration> {
        match self {
            Self::Doctor { .. } => Some(DOCTOR_TIMEOUT),
            Self::Gc { .. }
            | Self::Purge { .. }
            | Self::Dedupe { .. }
            | Self::Compress { .. }
            | Self::Verify { .. } => None,
        }
    }
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let url = match &cli.command {
        Command::Gc { .. } => gc::resolve_url(Path::new("."), cli.url.as_deref())?,
        _ => cli.url.clone().context("--url or LFSX_URL is required")?,
    };
    let server = Server::new(&url, cli.token, cli.command.request_timeout())?;

    match cli.command {
        Command::Doctor { repo } => {
            let report = doctor::run(&server, repo.as_deref())?;
            report.print();

            if !report.healthy() {
                std::process::exit(1);
            }
        }
        Command::Gc {
            repo,
            dry_run,
            no_review_refs,
        } => {
            let report = gc::run(&server, repo.as_deref(), dry_run, !no_review_refs)?;
            println!("{}", summary::gc(&report, dry_run));
        }
        Command::Purge {
            repo,
            dry_run,
            oids,
        } => {
            let purged = summary::purge(&purge::run(&server, &repo, &oids, dry_run)?);
            print!("{}", purged.text);

            if !purged.clean {
                std::process::exit(1);
            }
        }
        Command::Dedupe { repo, dry_run } => {
            let report = dedupe::run(&server, &repo, dry_run)?;
            println!("{}", summary::dedupe(&report, dry_run));
        }
        Command::Compress { repo, dry_run } => {
            let report = dedupe::compress(&server, &repo, dry_run)?;
            println!("{}", summary::compress(&report, dry_run));
        }
        Command::Verify { repo } => {
            let audit = summary::verify(&dedupe::verify(&server, &repo)?);
            print!("{}", audit.text);

            if !audit.clean {
                std::process::exit(1);
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests;
