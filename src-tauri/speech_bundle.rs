//! Generate an optional transport archive from exactly the files used by the full build.
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Cursor, Write},
    path::{Path, PathBuf},
};
use zip::{write::SimpleFileOptions, ZipWriter};

pub struct SpeechBundle {
    zip: Option<ZipWriter<Cursor<Vec<u8>>>>,
    expanded: u64,
}

impl SpeechBundle {
    pub fn new(target: &str) -> Self {
        let compact = std::env::var_os("CARGO_FEATURE_COMPACT_SPEECH").is_some();
        if compact {
            assert_eq!(
                target, "x86_64-pc-windows-msvc",
                "Compact speech requires Windows x64"
            );
        }
        Self {
            zip: compact.then(|| ZipWriter::new(Cursor::new(Vec::new()))),
            expanded: 0,
        }
    }

    fn write(&mut self, name: &str, bytes: &[u8]) {
        let zip = self.zip.as_mut().unwrap();
        let opt = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .last_modified_time(zip::DateTime::default());
        zip.start_file(name, opt).unwrap();
        zip.write_all(bytes).unwrap();
    }

    pub fn add(&mut self, code: &mut String, group: &str, name: &str, path: &Path) {
        if self.zip.is_some() {
            let bytes = fs::read(path).unwrap();
            self.expanded += bytes.len() as u64;
            self.write(&format!("{group}/{name}"), &bytes);
            // Preserve the trusted file list even when bytes are optional.
            code.push_str(&format!("({name:?}, &[]),\n"));
        } else {
            code.push_str(&format!("({name:?}, include_bytes!({path:?})),\n"));
        }
    }

    pub fn finish(mut self) {
        if self.zip.is_none() {
            return;
        }
        let manifest = serde_json::json!({
            "version":env!("CARGO_PKG_VERSION"),"target":"x86_64-pc-windows-msvc",
            "piper":"1.24.2","sherpa":"1.13.8","expanded":self.expanded
        });
        self.write("manifest.json", manifest.to_string().as_bytes());
        let bytes = self.zip.take().unwrap().finish().unwrap().into_inner();
        let digest = format!("{:x}", Sha256::digest(&bytes));
        let out = PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
        fs::write(out.join("speech.zip"), &bytes).unwrap();
        fs::write(
            out.join("speech_identity.rs"),
            format!(
                "const SHA: &str = {digest:?}; const SIZE: u64 = {}; const EXPANDED: u64 = {};",
                bytes.len(),
                self.expanded
            ),
        )
        .unwrap();
    }
}
