//! Compact builds accept only the exact archive produced alongside this executable.
//! No path or library name comes from the downloaded zip.
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::Manager;
include!(concat!(env!("OUT_DIR"), "/speech_identity.rs"));
pub(crate) type Archive = zip::ZipArchive<Cursor<Vec<u8>>>;
static CHANGE: Mutex<()> = Mutex::new(());
static CANCEL: AtomicBool = AtomicBool::new(false);
const MISSING: &str =
    "Install the matching speech component in Settings > Models before using offline voices";
const INVALID: &str = "Speech component does not match this build";
const DISK: &str = "Unable to read or write the speech component";

fn folder(cache: &Path) -> PathBuf {
    cache
        .join("speech-components")
        .join("windows-x64")
        .join(env!("CARGO_PKG_VERSION"))
}
fn destination(cache: &Path) -> PathBuf {
    folder(cache).join(format!("{SHA}.zip"))
}

fn verified(reader: impl Read) -> Result<Archive, String> {
    let mut data = Vec::new();
    reader
        .take(SIZE + 1)
        .read_to_end(&mut data)
        .map_err(|_| DISK)?;
    if data.len() as u64 != SIZE || format!("{:x}", Sha256::digest(&data)) != SHA {
        return Err(INVALID.into());
    }
    zip::ZipArchive::new(Cursor::new(data)).map_err(|_| INVALID.into())
}
pub fn open(cache: &Path) -> Result<Archive, String> {
    verified(fs::File::open(destination(cache)).map_err(|_| MISSING)?)
}
pub fn read(zip: &mut Archive, group: &str, name: &str) -> Result<Vec<u8>, String> {
    let mut file = zip
        .by_name(&format!("{group}/{name}"))
        .map_err(|_| INVALID)?;
    let mut data = Vec::new();
    file.read_to_end(&mut data).map_err(|_| INVALID)?;
    Ok(data)
}
fn active() -> Result<(), String> {
    if CANCEL.load(Ordering::Acquire) {
        return Err("Speech installation cancelled".into());
    }
    Ok(())
}

// Probe each provider separately without initializing a model or changing its cache.
fn probe(zip: &mut Archive, dir: &Path) -> Result<(), String> {
    for (group, library, symbol) in [
        ("piper", "onnxruntime.dll", b"OrtGetApiBase\0".as_slice()),
        (
            "kokoro",
            "sherpa-onnx-c-api.dll",
            b"SherpaOnnxCreateOfflineTts\0".as_slice(),
        ),
    ] {
        let path = dir.join(group);
        fs::create_dir(&path).map_err(|_| DISK)?;
        let names = if group == "piper" {
            crate::piper::ORT_LIBS
        } else {
            crate::kokoro::KOKORO_LIBS
        };
        for (name, _) in names {
            fs::write(path.join(name), read(zip, group, name)?).map_err(|_| DISK)?;
        }
        // SAFETY: whole archive authenticated before loading, filenames are
        // compiled in, no symbol is called and no pointer survives this scope.
        unsafe {
            use libloading::os::windows::{
                Library, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32,
            };
            let dll = Library::load_with_flags(
                path.join(library),
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            )
            .map_err(|_| "Speech runtime is incompatible with this system")?;
            dll.get::<*const ()>(symbol).map_err(|_| INVALID)?;
        }
    }
    if read(zip, "espeak", "cmn_dict")?.len() < 1_000_000 {
        return Err(INVALID.into());
    }
    Ok(())
}

fn receive(path: &Path, mut source: impl Read, offset: u64) -> Result<(), String> {
    if offset > SIZE {
        return Err(INVALID.into());
    }
    if let Ok(meta) = fs::symlink_metadata(path) {
        if !meta.file_type().is_file() {
            return Err(DISK.into());
        }
    }
    let mut out = fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(offset == 0)
        .append(offset != 0)
        .open(path)
        .map_err(|_| DISK)?;
    if out.metadata().map_err(|_| DISK)?.len() != offset {
        return Err(INVALID.into());
    }
    let mut written = offset;
    let mut buf = [0; 65536];
    loop {
        active()?;
        let n = source
            .read(&mut buf)
            .map_err(|_| "Speech transfer interrupted")?;
        if n == 0 {
            break;
        }
        written += n as u64;
        if written > SIZE {
            return Err(INVALID.into());
        }
        out.write_all(&buf[..n]).map_err(|_| DISK)?;
    }
    out.sync_all().map_err(|_| DISK)?;
    if written != SIZE {
        return Err("Speech transfer incomplete".into());
    }
    Ok(())
}

fn resume_offset(status: u16, range: Option<&str>, offset: u64) -> Result<u64, String> {
    match status {
        200 => Ok(0),
        206 if offset > 0
            && offset < SIZE
            && range == Some(format!("bytes {offset}-{}/{SIZE}", SIZE - 1).as_str()) =>
        {
            Ok(offset)
        }
        _ => Err("Invalid speech download response".into()),
    }
}

fn download(path: &Path) -> Result<(), String> {
    use reqwest::header::{CONTENT_RANGE, RANGE};
    if !matches!(
        crate::config::get_str("privacy_mode").as_deref(),
        None | Some("standard")
    ) {
        return Err("Use offline import in device-only mode".into());
    }
    let offset = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    if offset == SIZE {
        return Ok(());
    }
    let url = format!(
        "https://github.com/charonwwang/cup-translate/releases/download/v{0}/cup-translate_{0}_windows_x64_speech.zip",
        env!("CARGO_PKG_VERSION")
    );
    let client = reqwest::blocking::Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|_| "Cannot initialize downloader")?;
    let mut request = client.get(url);
    if offset > 0 && offset < SIZE {
        request = request.header(RANGE, format!("bytes={offset}-"));
    }
    let response = request.send().map_err(|_| "Speech download failed")?;
    let start = resume_offset(
        response.status().as_u16(),
        response
            .headers()
            .get(CONTENT_RANGE)
            .and_then(|v| v.to_str().ok()),
        offset,
    )?;
    receive(path, response, start)
}

struct Stage(PathBuf);
impl Drop for Stage {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn install(cache: &Path, local: Option<&Path>) -> Result<(), String> {
    let dir = folder(cache);
    fs::create_dir_all(&dir).map_err(|_| DISK)?;
    if open(cache).is_ok() {
        return Ok(());
    }
    if fs2::available_space(&dir).map_err(|_| DISK)? < SIZE + EXPANDED {
        return Err("Insufficient space for speech component".into());
    }
    let tmp = dir.join(format!(
        "stage-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    fs::create_dir(&tmp).map_err(|_| DISK)?;
    let stage = Stage(tmp);
    let file = if let Some(path) = local {
        let input = fs::File::open(path).map_err(|_| DISK)?;
        if input.metadata().map_err(|_| DISK)?.len() != SIZE {
            return Err(INVALID.into());
        }
        let file = stage.0.join("import.zip");
        receive(&file, input, 0)?;
        file
    } else {
        let file = dir.join(format!("{SHA}.part"));
        download(&file)?;
        file
    };
    active()?;
    let mut zip = verified(fs::File::open(&file).map_err(|_| DISK)?).inspect_err(|_| {
        let _ = fs::remove_file(&file);
    })?;
    probe(&mut zip, &stage.0)?;
    active()?;
    // Commit on the same volume. Older versions have distinct paths and
    // remain usable if the application is rolled back.
    fs::rename(file, destination(cache)).map_err(|_| DISK.to_owned())
}

fn remove(cache: &Path) -> Result<(), String> {
    for path in [
        destination(cache),
        folder(cache).join(format!("{SHA}.part")),
    ] {
        match fs::remove_file(path) {
            Ok(()) => (),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(_) => return Err(DISK.into()),
        }
    }
    Ok(())
}

fn cache(window: &tauri::Window) -> Result<PathBuf, String> {
    if window.label() != "config" {
        return Err("Settings window required".into());
    }
    window
        .app_handle()
        .path_resolver()
        .app_cache_dir()
        .ok_or(DISK.into())
}
#[tauri::command]
pub async fn speech_component_status(window: tauri::Window) -> Result<serde_json::Value, String> {
    let cache = cache(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        serde_json::json!({
            "compact":true,"installed":open(&cache).is_ok(),"bytes":SIZE,"required":SIZE+EXPANDED,
            "target":"Windows x64","version":env!("CARGO_PKG_VERSION"),"sha256":SHA
        })
    })
    .await
    .map_err(|_| DISK.to_owned())
}
#[tauri::command]
pub async fn speech_component_change(
    window: tauri::Window,
    action: String,
    accepted: bool,
) -> Result<(), String> {
    let root = cache(&window)?;
    if !accepted {
        return Err("Review the speech component before continuing".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = CHANGE
            .try_lock()
            .map_err(|_| "Speech installation is busy")?;
        CANCEL.store(false, Ordering::Release);
        match action.as_str() {
            "download" => install(&root, None),
            "import" => {
                let path = tauri::api::dialog::blocking::FileDialogBuilder::new()
                    .add_filter("Speech component", &["zip"])
                    .pick_file()
                    .ok_or("No archive selected")?;
                install(&root, Some(&path))
            }
            "remove" => remove(&root),
            _ => Err("Unknown speech action".into()),
        }
    })
    .await
    .map_err(|_| DISK.to_owned())?
}
#[tauri::command]
pub fn speech_component_cancel(window: tauri::Window) -> Result<(), String> {
    cache(&window)?;
    CANCEL.store(true, Ordering::Release);
    Ok(())
}

#[cfg(test)]
fn fixture() -> PathBuf {
    Path::new(env!("OUT_DIR")).join("speech.zip")
}
#[cfg(test)]
pub fn install_test_fixture(cache: &Path) {
    install(cache, Some(&fixture())).unwrap();
}
#[cfg(test)]
pub fn test_archive() -> Archive {
    verified(fs::File::open(fixture()).unwrap()).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ranges_require_correct_start_end_and_total() {
        let range = format!("bytes 32-{}/{SIZE}", SIZE - 1);
        assert_eq!(resume_offset(206, Some(&range), 32), Ok(32));
        assert_eq!(resume_offset(200, None, 32), Ok(0));
        assert!(resume_offset(206, Some(&range), 31).is_err());
        assert!(resume_offset(206, None, 32).is_err());
        assert!(resume_offset(206, Some("bytes 32-49/50"), 32).is_err());
        assert!(resume_offset(416, None, SIZE).is_err());
    }
    #[test]
    fn offline_import_resume_reject_corruption_and_preserve_previous_version() {
        let dir = std::env::temp_dir().join(format!(
            "cup-speech-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let root = Stage(dir);
        let cache = &root.0;
        let old = cache.join("previous-version.zip");
        fs::write(&old, b"keep").unwrap();
        let mut bytes = fs::read(fixture()).unwrap();
        let part = cache.join("resume.part");
        assert!(receive(&part, &bytes[..1024], 0).is_err());
        assert!(receive(&part, &bytes[1024..], 999).is_err());
        receive(&part, &bytes[1024..], 1024).unwrap();
        let mut zip = verified(fs::File::open(&part).unwrap()).unwrap();
        let manifest: serde_json::Value =
            serde_json::from_reader(zip.by_name("manifest.json").unwrap()).unwrap();
        assert_eq!(manifest["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(manifest["target"], "x86_64-pc-windows-msvc");
        let mut total = 0;
        for i in 0..zip.len() {
            let f = zip.by_index(i).unwrap();
            if f.name().unwrap() != "manifest.json" {
                total += f.size();
            }
        }
        assert_eq!(total, EXPANDED);
        assert_ne!(
            Sha256::digest(read(&mut zip, "piper", "onnxruntime.dll").unwrap()),
            Sha256::digest(read(&mut zip, "kokoro", "onnxruntime.dll").unwrap())
        );
        bytes[100] ^= 1;
        let broken = cache.join("broken.zip");
        fs::write(&broken, &bytes).unwrap();
        assert!(install(cache, Some(&broken)).is_err());
        assert!(!destination(cache).exists());
        CANCEL.store(true, Ordering::Release);
        assert!(install(cache, Some(&part)).is_err());
        CANCEL.store(false, Ordering::Release);
        assert!(!destination(cache).exists());
        install(cache, Some(&part)).unwrap();
        assert!(open(cache).is_ok());
        install(cache, Some(&part)).unwrap();
        assert_eq!(fs::read(&old).unwrap(), b"keep");
        assert_eq!(fs::read_dir(folder(cache)).unwrap().count(), 1);
        fs::write(destination(cache), b"truncated").unwrap();
        assert!(open(cache).is_err());
        install(cache, Some(&part)).unwrap();
        assert!(open(cache).is_ok());
        fs::write(folder(cache).join(format!("{SHA}.part")), b"partial").unwrap();
        remove(cache).unwrap();
        remove(cache).unwrap();
        assert!(open(cache).is_err());
        assert_eq!(fs::read(old).unwrap(), b"keep");
        assert_eq!(fs::read_dir(folder(cache)).unwrap().count(), 0);
    }
}
