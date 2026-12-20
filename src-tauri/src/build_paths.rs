use std::fs;
use std::path::{Path, PathBuf};

// Cargo may use build/<name>-<hash>/out or build/<name>/<hash>/out.
// Search only eSpeak's outputs and never run a cross-compiled tool on the host.
fn dictionaries(root: &Path) -> Option<PathBuf> {
    let mut candidates = vec![];
    for entry in fs::read_dir(root).ok()?.flatten() {
        if entry.file_name() == "espeak-rs-sys" {
            if let Ok(hashes) = fs::read_dir(entry.path()) {
                candidates.extend(hashes.flatten().map(|e| e.path()));
            }
        } else if entry
            .file_name()
            .to_string_lossy()
            .starts_with("espeak-rs-sys-")
        {
            candidates.push(entry.path());
        }
    }
    candidates
        .into_iter()
        .map(|p| p.join("out/share/espeak-ng-data"))
        .filter(|p| p.join("phontab").is_file())
        .max_by_key(|p| {
            fs::metadata(p.join("phontab"))
                .and_then(|m| m.modified())
                .ok()
        })
}

pub fn espeak_paths(out: &Path, host: &str, target: &str) -> Option<(PathBuf, PathBuf)> {
    let build = out.ancestors().find(|p| p.ends_with("build"))?;
    let profile = build.parent()?;
    let target_dir = profile.parent()?;
    let host_build = if target_dir.ends_with(target) {
        target_dir
            .parent()?
            .join(profile.file_name()?)
            .join("build")
    } else {
        build.to_owned()
    };
    let data = dictionaries(build).or_else(|| dictionaries(&host_build))?;
    let compiler_data = if host == target {
        data.clone()
    } else {
        dictionaries(&host_build)?
    };
    Some((data, compiler_data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_and_nested_layouts_keep_compiler_on_host() {
        let root = std::env::temp_dir().join(format!(
            "cup-layout-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        for (layout, app) in [
            ("espeak-rs-sys-abc", "cup-translate-abc"),
            ("espeak-rs-sys/abc", "cup-translate/abc"),
        ] {
            let base = root.join(app);
            let target = base.join("arm/release/build");
            let host = base.join("release/build");
            let out = target.join(app).join("out");
            let install = |build: &Path, name: &str| {
                let path = build.join(name).join("out/share/espeak-ng-data");
                fs::create_dir_all(&path).unwrap();
                fs::write(path.join("phontab"), b"fixture").unwrap();
                path
            };
            install(&target, "other-crate-abc");
            assert_eq!(espeak_paths(&out, "arm", "arm"), None);
            let arm = install(&target, layout);
            assert_eq!(
                espeak_paths(&out, "arm", "arm"),
                Some((arm.clone(), arm.clone()))
            );
            assert_eq!(espeak_paths(&out, "host", "arm"), None);
            let native = install(&host, layout);
            assert_eq!(
                espeak_paths(&out, "host", "arm"),
                Some((arm, native.clone()))
            );
            assert_eq!(
                espeak_paths(&host.join(app).join("out"), "host", "host"),
                Some((native.clone(), native))
            );
        }
        fs::remove_dir_all(root).unwrap();
    }
}
