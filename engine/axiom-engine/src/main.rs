use serde::{Deserialize, Serialize};
use std::io::{self, Read};

const MAX_FILES: usize = 500;
const MAX_FILE_BYTES: usize = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES: usize = 5 * 1024 * 1024;

#[derive(Debug, Deserialize)]
struct Request {
    files: Vec<SourceFile>,
}

#[derive(Debug, Deserialize)]
struct SourceFile {
    path: String,
    content: String,
}

#[derive(Debug, Serialize, PartialEq)]
struct Finding {
    severity: &'static str,
    rule: &'static str,
    file: Option<String>,
    plain_summary: &'static str,
}

#[derive(Debug, Serialize)]
struct Response {
    passed: bool,
    engine: &'static str,
    findings: Vec<Finding>,
}

fn unsafe_path(path: &str) -> bool {
    let normalized = path.replace('\\', "/");
    normalized.starts_with('/')
        || normalized.split('/').any(|segment| segment == "..")
        || normalized.as_bytes().get(1) == Some(&b':')
}

fn analyze(request: Request) -> Response {
    let mut findings = Vec::new();
    let total_bytes: usize = request.files.iter().map(|file| file.content.len()).sum();
    if request.files.len() > MAX_FILES || total_bytes > MAX_TOTAL_BYTES {
        findings.push(Finding {
            severity: "critical",
            rule: "INPUT_LIMIT_EXCEEDED",
            file: None,
            plain_summary: "Request exceeds the Rust analysis input limit.",
        });
        return Response {
            passed: false,
            engine: "axiom-rust-static-v1",
            findings,
        };
    }

    for file in request.files {
        if unsafe_path(&file.path) {
            findings.push(Finding {
                severity: "critical",
                rule: "UNSAFE_FILE_PATH",
                file: Some(file.path.clone()),
                plain_summary: "Absolute or traversal path rejected.",
            });
            continue;
        }
        if file.content.len() > MAX_FILE_BYTES {
            findings.push(Finding {
                severity: "high",
                rule: "FILE_SIZE_LIMIT",
                file: Some(file.path),
                plain_summary: "File exceeds the 2 MiB Rust analysis limit.",
            });
            continue;
        }
        let checks: [(&str, &str); 4] = [
            ("sk_live_", "STRIPE_LIVE_KEY"),
            ("AKIA", "AWS_ACCESS_KEY"),
            ("-----BEGIN PRIVATE KEY-----", "PRIVATE_KEY"),
            ("ghp_", "GITHUB_TOKEN"),
        ];
        for (needle, rule) in checks {
            if file.content.contains(needle) {
                findings.push(Finding {
                    severity: "critical",
                    rule,
                    file: Some(file.path.clone()),
                    plain_summary: "Potential credential or private key detected; rotate it and use a secret manager.",
                });
            }
        }
    }
    Response {
        passed: findings.is_empty(),
        engine: "axiom-rust-static-v1",
        findings,
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut input = String::new();
    io::stdin()
        .take((MAX_TOTAL_BYTES + 64 * 1024) as u64)
        .read_to_string(&mut input)?;
    let request: Request = serde_json::from_str(&input)?;
    println!("{}", serde_json::to_string(&analyze(request))?);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_directory_traversal_and_windows_paths() {
        assert!(unsafe_path("../secret.env"));
        assert!(unsafe_path(r"src\..\secret.env"));
        assert!(unsafe_path(r"C:\secret.env"));
        assert!(!unsafe_path("src/main.rs"));
    }

    #[test]
    fn detects_a_private_key_marker() {
        let response = analyze(Request {
            files: vec![SourceFile {
                path: "src/key.pem".into(),
                content: "-----BEGIN PRIVATE KEY-----".into(),
            }],
        });
        assert!(!response.passed);
        assert_eq!(response.findings[0].rule, "PRIVATE_KEY");
    }

    #[test]
    fn rejects_oversized_requests_before_scanning() {
        let response = analyze(Request {
            files: vec![SourceFile {
                path: "src/a".into(),
                content: "x".repeat(MAX_TOTAL_BYTES + 1),
            }],
        });
        assert_eq!(response.findings[0].rule, "INPUT_LIMIT_EXCEEDED");
    }
}
